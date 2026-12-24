import { getConnection as getOracleConnection } from '../constants/dbConnection.js';
import { logServiceError } from '../utils/logger.js';
import { formatIstDateTime, parseIstDateTime } from '../utils/istDateTime.js';
import { prisma_Connector } from '../config/prismaConfig.js';

const RETRY_MS = 5 * 60 * 1000;
const RESPONSE_WAIT_MS = 5000;
const RECOVERY_POLL_MS = 30 * 1000;

const INSERTED_FIELDS = [
  'IDCARD',
  'EMPNAME',
  'HOD',
  'HR',
  'USERID',
  'OTHERS',
  'GROUP_TYPE',
  'PHOTO',
  'IN_LOCATION',
  'IN_TIME',
  'IN_LATITUDE',
  'IN_LONGTIUDE',
  'VECHILENO',
  'BUNK',
  'START_KM',
  'SVECHILEKM',
  'CATEGORY',
  'CREATE_FLAG',
  'TO_ONDUTY',
  'CREATEDAT',
];

const EXISTING_DOCUMENT_SQL = `
  SELECT
    IDCARD, EMPNAME, HOD, HR, USERID, OTHERS, GROUP_TYPE, PHOTO,
    IN_LOCATION, IN_TIME, IN_LATITUDE, IN_LONGTIUDE,
    VECHILENO, BUNK, START_KM, SVECHILEKM, CATEGORY, CREATE_FLAG, TO_ONDUTY,
    TO_CHAR(CREATEDAT, 'YYYY-MM-DD HH24:MI:SS')
  FROM ONDUTY
  WHERE DOCID = :DOCID AND COMPCODE = :COMPCODE
`;

const LOCK_DOCUMENT_SQL = `
  SELECT id
  FROM on_duty
  WHERE doc_id = ? AND comp_code = ?
  FOR UPDATE
`;

function isSameOracleValue(actual, expected) {
  if (expected == null || expected === '') return actual == null || actual === '';
  if (typeof expected === 'number') return Number(actual) === expected;
  return String(actual ?? '').replace(/\s+$/, '') === String(expected).replace(/\s+$/, '');
}

function assertExistingDocumentMatches(rows, job) {
  if (!rows?.length) return false;

  const docId = job.binds.DOCID;
  if (rows.length !== 1) {
    const error = new Error(`Oracle OnDuty document collision for ${docId}: multiple rows match DOCID and COMPCODE`);
    error.code = 'ONDUTY_DOCUMENT_CONFLICT';
    throw error;
  }

  const row = rows[0];
  // Approval, checkout, and UPDATEDAT can legitimately change after the IN insert.
  const mismatches = INSERTED_FIELDS.filter((field, index) =>
    !isSameOracleValue(row[index], job.binds[field])
  );
  if (mismatches.length) {
    const error = new Error(
      `Oracle OnDuty document collision for ${docId}: existing data differs in ${mismatches.join(', ')}`
    );
    error.code = 'ONDUTY_DOCUMENT_CONFLICT';
    throw error;
  }
  return true;
}

async function findExistingDocument(connection, job) {
  const result = await connection.execute(EXISTING_DOCUMENT_SQL, {
    DOCID: job.binds.DOCID,
    COMPCODE: job.binds.COMPCODE,
  });
  return assertExistingDocumentMatches(result.rows, job);
}

async function closeConnection(connection, context, logError) {
  if (!connection) return;
  try {
    await connection.close();
  } catch (error) {
    logError(context, error);
  }
}

export async function enqueueOndutyOracleWrite(tx, { kind, sql, binds, updatedAt }) {
  if (!binds?.DOCID || !binds?.COMPCODE) {
    throw new Error('Oracle OnDuty outbox requires DOCID and COMPCODE');
  }
  const payload = {
    sql,
    binds,
    updatedAt: updatedAt ? formatIstDateTime(updatedAt) : null,
  };
  const entry = await tx.onduty_oracle_sync_outbox.create({
    data: {
      doc_id: binds.DOCID,
      comp_code: binds.COMPCODE,
      kind,
      payload,
    },
    select: { id: true },
  });
  return entry.id;
}

export function createOndutyOracleSync({
  getConnection = getOracleConnection,
  logError = logServiceError,
  prisma = prisma_Connector,
  retryMs = RETRY_MS,
  responseWaitMs = RESPONSE_WAIT_MS,
  recoveryPollMs = RECOVERY_POLL_MS,
} = {}) {
  const queues = new Map();
  let recoveryTimer = null;
  let recoveryRunning = false;

  async function writeOracle(job, checkHealth = false) {
    let connection;
    try {
      connection = await getConnection();
      if (checkHealth) await connection.execute('SELECT 1 FROM DUAL');
      if (job.kind === 'IN' && await findExistingDocument(connection, job)) return;

      const result = await connection.execute(job.sql, job.binds);
      if (result?.rowsAffected !== 1) throw new Error('Oracle OnDuty write did not affect exactly one row');
      await connection.commit();
    } catch (error) {
      if (connection) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          logError('OndutyOracleSync:rollback', rollbackError);
        }
      }

      if (job.kind === 'IN' && error.errorNum === 1 && connection) {
        await closeConnection(connection, 'OndutyOracleSync:close', logError);
        connection = null;
        const verificationConnection = await getConnection();
        try {
          if (await findExistingDocument(verificationConnection, job)) return;
        } finally {
          await closeConnection(verificationConnection, 'OndutyOracleSync:close', logError);
        }
      }
      throw error;
    } finally {
      await closeConnection(connection, 'OndutyOracleSync:close', logError);
    }
  }

  async function processOutboxEntry(outboxId, checkHealth = false) {
    let outcome = 'synced';
    await prisma.$transaction(async tx => {
      let entry = await tx.onduty_oracle_sync_outbox.findUnique({
        where: { id: outboxId },
      });
      if (!entry || entry.status !== 'pending') return;
      if (entry.next_retry_at > new Date()) {
        outcome = 'deferred';
        return;
      }

      const lockedRows = await tx.$queryRawUnsafe(
        LOCK_DOCUMENT_SQL,
        entry.doc_id,
        entry.comp_code,
      );
      if (!lockedRows?.length) {
        throw new Error(`Cannot sync Oracle OnDuty document ${entry.doc_id}: local OnDuty row was not found`);
      }

      entry = await tx.onduty_oracle_sync_outbox.findUnique({
        where: { id: outboxId },
      });
      if (!entry || entry.status !== 'pending') return;

      const earlierPendingEntry = await tx.onduty_oracle_sync_outbox.findFirst({
        where: {
          doc_id: entry.doc_id,
          comp_code: entry.comp_code,
          status: { in: ['pending', 'conflict'] },
          id: { lt: entry.id },
        },
        select: { id: true },
      });
      if (earlierPendingEntry) {
        outcome = 'deferred';
        return;
      }

      const payload = entry.payload;
      if (!payload?.sql || !payload?.binds) {
        throw new Error(`Oracle OnDuty outbox entry ${entry.id} has no valid payload`);
      }
      await writeOracle({ kind: entry.kind, sql: payload.sql, binds: payload.binds }, checkHealth);

      if (entry.kind !== 'IN' && payload.updatedAt) {
        await tx.on_duty.updateMany({
          where: {
            doc_id: entry.doc_id,
            comp_code: entry.comp_code,
            updated_at: parseIstDateTime(payload.updatedAt),
          },
          data: { update: 1 },
        });
      }

      const completed = await tx.onduty_oracle_sync_outbox.updateMany({
        where: { id: entry.id, status: 'pending' },
        data: {
          status: 'synced',
          payload: null,
          last_error: null,
          synced_at: new Date(),
        },
      });
      if (completed.count !== 1) {
        throw new Error(`Oracle OnDuty outbox entry ${entry.id} could not be marked synced`);
      }
    }, { maxWait: 15000, timeout: 60000 });
    return outcome;
  }

  async function recordRetry(outboxId, error) {
    try {
      await prisma.onduty_oracle_sync_outbox.updateMany({
        where: { id: outboxId, status: 'pending' },
        data: {
          attempt_count: { increment: 1 },
          next_retry_at: new Date(Date.now() + retryMs),
          last_error: String(error?.message || error).slice(0, 4000),
        },
      });
    } catch (recordError) {
      logError('OndutyOracleSync:recordRetry', recordError);
    }
  }

  async function recordConflict(outboxId, error) {
    try {
      const result = await prisma.onduty_oracle_sync_outbox.updateMany({
        where: { id: outboxId, status: 'pending' },
        data: {
          status: 'conflict',
          attempt_count: { increment: 1 },
          last_error: String(error?.message || error).slice(0, 4000),
        },
      });
      if (result.count !== 1) {
        logError(
          'OndutyOracleSync:recordConflict',
          new Error(`Oracle OnDuty conflict for outbox entry ${outboxId} could not be recorded`)
        );
      }
    } catch (recordError) {
      logError('OndutyOracleSync:recordConflict', recordError);
    }
  }

  function scheduleRetry(state) {
    if (state.timer) return;
    state.timer = setTimeout(() => {
      state.timer = null;
      void drain(state, true);
    }, retryMs);
    state.timer.unref?.();
  }

  async function drain(state, healthFirst = false) {
    if (state.running || state.timer) return;
    state.running = true;
    try {
      while (state.jobs.length) {
        const job = state.jobs[0];
        try {
          let outcome;
          if (healthFirst) {
            outcome = await processOutboxEntry(job.outboxId, true);
          } else {
            try {
              outcome = await processOutboxEntry(job.outboxId);
            } catch (error) {
              if (error.code === 'ONDUTY_DOCUMENT_CONFLICT') throw error;
              logError('OndutyOracleSync:initialWrite', error);
              outcome = await processOutboxEntry(job.outboxId, true);
            }
          }

          if (outcome !== 'synced') {
            job.settle('pending');
            scheduleRetry(state);
            return;
          }
        } catch (error) {
          if (error.code === 'ONDUTY_DOCUMENT_CONFLICT') {
            await recordConflict(job.outboxId, error);
            logError('OndutyOracleSync:conflict', error);
            job.settle('conflict');
            state.jobs.shift();
            healthFirst = false;
            continue;
          }
          await recordRetry(job.outboxId, error);
          logError('OndutyOracleSync:retryPending', error);
          console.warn('[OndutyOracleSync] Oracle sync pending', {
            docId: job.docId,
            kind: job.kind,
            retryInMs: retryMs,
          });
          job.settle('pending');
          scheduleRetry(state);
          return;
        }

        state.jobs.shift();
        job.settle('synced');
        healthFirst = false;
      }
    } finally {
      state.running = false;
      if (!state.jobs.length && !state.timer) queues.delete(state.key);
    }
  }

  async function submitOndutyOracleWrite({ outboxId, docId, compCode, kind }) {
    const key = JSON.stringify([compCode, docId]);
    let state = queues.get(key);
    if (!state) {
      state = { key, jobs: [], running: false, timer: null };
      queues.set(key, state);
    }

    let job = state.jobs.find(pending => pending.outboxId === outboxId);
    if (!job) {
      let settle;
      const completed = new Promise(resolve => { settle = resolve; });
      job = { outboxId, docId, compCode, kind, settle, completed };
      state.jobs.push(job);
    }
    if (!state.running && !state.timer) void drain(state);

    let timer;
    try {
      return await Promise.race([
        job.completed,
        new Promise(resolve => { timer = setTimeout(() => resolve('pending'), responseWaitMs); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function recoverPending() {
    if (recoveryRunning) return;
    recoveryRunning = true;
    try {
      const pendingEntries = await prisma.onduty_oracle_sync_outbox.findMany({
        where: { status: 'pending', next_retry_at: { lte: new Date() } },
        orderBy: { id: 'asc' },
        take: 100,
        select: { id: true, doc_id: true, comp_code: true, kind: true },
      });
      for (const entry of pendingEntries) {
        void submitOndutyOracleWrite({
          outboxId: entry.id,
          docId: entry.doc_id,
          compCode: entry.comp_code,
          kind: entry.kind,
        });
      }
    } catch (error) {
      logError('OndutyOracleSync:recoverPending', error);
    } finally {
      recoveryRunning = false;
    }
  }

  function startOndutyOracleSyncWorker() {
    if (recoveryTimer) return;
    void recoverPending();
    recoveryTimer = setInterval(() => void recoverPending(), recoveryPollMs);
    recoveryTimer.unref?.();
  }

  return { submitOndutyOracleWrite, startOndutyOracleSyncWorker, recoverPending };
}

const sync = createOndutyOracleSync();
export const submitOndutyOracleWrite = sync.submitOndutyOracleWrite;
export const startOndutyOracleSyncWorker = sync.startOndutyOracleSyncWorker;
