import { getConnection } from '../constants/dbConnection.js';
import { logServiceError } from '../utils/logger.js';
import { prisma_Connector } from '../config/prismaConfig.js';

const RETRY_MS = 5 * 60 * 1000;
const RESPONSE_WAIT_MS = 5000;
const queues = new Map();

// Process-local FIFO per document. Intentionally not durable across restarts.
async function write(job, checkHealth = false) {
  let connection;
  try {
    connection = await getConnection();
    if (checkHealth) await connection.execute('SELECT 1 FROM DUAL');
    if (job.kind === 'IN') {
      // A previous commit may have succeeded even when its response was lost.
      const existing = await connection.execute(
        'SELECT IDCARD FROM ONDUTY WHERE DOCID = :DOCID AND COMPCODE = :COMPCODE',
        { DOCID: job.binds.DOCID, COMPCODE: job.binds.COMPCODE }
      );
      if (existing.rows?.length) {
        if (existing.rows.length !== 1 || String(existing.rows[0][0]) !== String(job.binds.IDCARD)) {
          throw new Error('Oracle OnDuty document collision');
        }
        return;
      }
    }
    const result = await connection.execute(job.sql, job.binds);
    if (result?.rowsAffected !== 1) throw new Error('Oracle OnDuty write did not affect exactly one row');
    await connection.commit();
  } catch (error) {
    try { await connection?.rollback(); } catch {}
    throw error;
  } finally {
    try { await connection?.close(); } catch {}
  }
}

function scheduleRetry(state) {
  if (state.timer) return;
  state.timer = setTimeout(() => {
    state.timer = null;
    void drain(state, true);
  }, RETRY_MS);
  state.timer.unref?.();
}

async function drain(state, healthFirst = false) {
  if (state.running || state.timer) return;
  state.running = true;
  try {
    while (state.jobs.length) {
      const job = state.jobs[0];
      try {
        if (healthFirst) {
          await write(job, true);
        } else {
          try {
            await write(job);
          } catch (error) {
            logServiceError('OndutyOracleSync:initialWrite', error);
            // Fresh connection and health check; retry once if healthy.
            await write(job, true);
          }
        }
      } catch (error) {
        logServiceError('OndutyOracleSync:retryPending', error);
        console.warn('[OndutyOracleSync] Oracle sync pending', {
          docId: job.binds.DOCID, kind: job.kind, retryInMs: RETRY_MS,
        });
        job.settle('pending');
        scheduleRetry(state);
        return;
      }
      state.jobs.shift();
      if (job.kind !== 'IN' && state.jobs.length === 0) {
        try {
          // Do not mark an older revision as the newest synced.
          await prisma_Connector.onduty.updateMany({
            where: { docId: job.binds.DOCID, compCode: job.binds.COMPCODE,
              updatedAt: job.updatedAt },
            data: { update: 1 },
          });
        } catch (error) {
          logServiceError('OndutyOracleSync:markSynced', error);
        }
      }
      job.settle('synced');
      healthFirst = false;
    }
  } finally {
    state.running = false;
    if (!state.jobs.length && !state.timer) queues.delete(state.key);
  }
}

// Try immediately, without holding an accepted MySQL punch indefinitely.
export async function submitOndutyOracleWrite({ kind, sql, binds, updatedAt }) {
  const key = JSON.stringify([binds.COMPCODE, binds.DOCID]);
  let state = queues.get(key);
  if (!state) {
    state = { key, jobs: [], running: false, timer: null };
    queues.set(key, state);
  }
  let settle;
  const completed = new Promise(resolve => { settle = resolve; });
  state.jobs.push({ kind, sql, binds: { ...binds }, updatedAt, settle });
  if (!state.running && !state.timer) void drain(state);
  let timer;
  try {
    return await Promise.race([
      completed,
      new Promise(resolve => { timer = setTimeout(() => resolve('pending'), RESPONSE_WAIT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
