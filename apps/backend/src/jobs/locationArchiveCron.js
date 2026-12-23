import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import nodeCron from 'node-cron';
import { gzipSync, gunzipSync } from 'fflate';
import { PrismaClient } from '../generated/prisma/index.js';
import FileHandlerAndWrite from '../utils/fileHandler.js';
import formatDateToOracle from '../utils/oracleDateFormat.js';

const ARCHIVE_LOCK_NAME = 'toplight-location-archive';
let archiveRunInProgress = false;

function serializeLocationRecords(records) {
  return JSON.stringify(records, (_key, value) => (
    typeof value === 'bigint' ? value.toString() : value
  ));
}

export async function verifyLocationArchive(archivePath, expectedRecords) {
  const fileStats = await fs.promises.stat(archivePath);
  if (!fileStats.isFile()) {
    throw new Error(`Archive path is not a file: ${archivePath}`);
  }

  const compressedData = await fs.promises.readFile(archivePath);
  const archiveData = JSON.parse(
    Buffer.from(gunzipSync(compressedData)).toString('utf8'),
  );
  if (!Array.isArray(archiveData)) {
    throw new Error('Location archive must contain a JSON array.');
  }
  if (archiveData.length !== expectedRecords.length) {
    throw new Error(
      `Location archive count mismatch: expected ${expectedRecords.length}, found ${archiveData.length}.`,
    );
  }

  const expectedIds = expectedRecords.map((record) => record.id);
  const archivedIds = archiveData.map((record) => record?.id);
  if (JSON.stringify(archivedIds) !== JSON.stringify(expectedIds)) {
    throw new Error('Location archive record IDs do not match the fetched records.');
  }
  const expectedArchiveData = JSON.parse(serializeLocationRecords(expectedRecords));
  if (JSON.stringify(archiveData) !== JSON.stringify(expectedArchiveData)) {
    throw new Error('Location archive contents do not match the fetched records.');
  }

  return archiveData;
}

export async function archiveAndPurgeLocations(prisma, {
  dirPath,
  currentDate,
  startOfDay,
  endOfDay,
  archiveWriter = (archivePath, records) => fs.promises.writeFile(
    archivePath,
    gzipSync(Buffer.from(serializeLocationRecords(records)), { level: 9 }),
    { flag: 'wx' },
  ),
}) {
  return prisma.$transaction(async (tx) => {
    let lockAcquired = false;
    let temporaryArchivePath;
    let stage = 'acquiring the archive lock';

    try {
      const lockResult = await tx.$queryRaw`SELECT GET_LOCK(${ARCHIVE_LOCK_NAME}, 0) AS acquired`;
      if (Number(lockResult?.[0]?.acquired) !== 1) {
        console.log('[Cron:LocationArchive] Another archive run holds the database lock; skipping.');
        return { status: 'locked' };
      }
      lockAcquired = true;

      stage = 'fetching eligible records';
      const records = await tx.location.findMany({
        where: { created_at: { gte: startOfDay, lte: endOfDay } },
        orderBy: { id: 'asc' },
      });
      if (records.length === 0) {
        console.log('[Cron:LocationArchive] No eligible location records found.');
        return { status: 'empty', count: 0 };
      }

      const archivePath = path.join(dirPath, `${currentDate}.text.gz`);
      try {
        await fs.promises.access(archivePath, fs.constants.F_OK);
        console.warn(`[Cron:LocationArchive] Archive already exists; preserving it and skipping purge: ${archivePath}`);
        return { status: 'archive-exists', count: records.length };
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }

      temporaryArchivePath = path.join(
        dirPath,
        `.${currentDate}.${randomUUID()}.tmp.gz`,
      );
      stage = 'creating the archive';
      await archiveWriter(temporaryArchivePath, records);

      stage = 'verifying the archive';
      await verifyLocationArchive(temporaryArchivePath, records);

      stage = 'publishing the verified archive';
      try {
        await fs.promises.link(temporaryArchivePath, archivePath);
      } catch (error) {
        if (error.code === 'EEXIST') {
          console.warn(`[Cron:LocationArchive] Another run published the archive; preserving it and skipping purge: ${archivePath}`);
          return { status: 'archive-exists', count: records.length };
        }
        throw error;
      }

      try {
        await verifyLocationArchive(archivePath, records);
      } catch (error) {
        await fs.promises.unlink(archivePath);
        throw error;
      }
      console.log(`[Cron:LocationArchive] Archive created and verified: ${records.length} records at ${archivePath}.`);

      await fs.promises.unlink(temporaryArchivePath);
      temporaryArchivePath = undefined;

      stage = 'deleting verified record IDs';
      const recordIds = records.map((record) => record.id);
      const deletion = await tx.location.deleteMany({
        where: { id: { in: recordIds } },
      });
      if (deletion.count !== recordIds.length) {
        throw new Error(
          `Location deletion count mismatch: expected ${recordIds.length}, deleted ${deletion.count}.`,
        );
      }

      console.log(`[Cron:LocationArchive] Deleted ${deletion.count} verified archived location records.`);
      return { status: 'completed', count: deletion.count };
    } catch (error) {
      console.error(`[Cron:LocationArchive] Failed while ${stage}; no unverified records were purged:`, error);
      throw error;
    } finally {
      if (temporaryArchivePath) {
        try {
          await fs.promises.unlink(temporaryArchivePath);
        } catch (error) {
          if (error.code !== 'ENOENT') {
            console.error('[Cron:LocationArchive] Failed to remove temporary archive:', error);
          }
        }
      }
      if (lockAcquired) {
        try {
          await tx.$queryRaw`SELECT RELEASE_LOCK(${ARCHIVE_LOCK_NAME}) AS released`;
        } catch (error) {
          console.error('[Cron:LocationArchive] Failed to release database archive lock:', error);
          throw error;
        }
      }
    }
  }, {
    maxWait: 10000,
    timeout: 600000,
    isolationLevel: 'Serializable',
  });
}

/**
 * Nightly cron job running at 23:50.
 * Exports daily employee GPS tracking records into a compressed GZIP archive (.text.gz)
 * and purges only records contained in the verified archive.
 */
export function scheduleLocationArchiveCron() {
  nodeCron.schedule('50 23 * * *', async () => {
    if (archiveRunInProgress) {
      console.log('[Cron:LocationArchive] A location archive run is already in progress; skipping.');
      return;
    }
    archiveRunInProgress = true;
    let prisma;

    try {
      prisma = new PrismaClient();
      const today = new Date();
      const startOfDay = new Date(today);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(today);
      endOfDay.setHours(23, 59, 59, 999);
      const currentDate = formatDateToOracle(today).split(' ')[0];

      console.log(`[Cron:LocationArchive] Starting nightly archive for ${currentDate}...`);
      await FileHandlerAndWrite((dirPath) => archiveAndPurgeLocations(prisma, {
        dirPath,
        currentDate,
        startOfDay,
        endOfDay,
      }));
    } catch (error) {
      console.error('[Cron:LocationArchive] Error in location archive cron job:', error);
    } finally {
      if (prisma) {
        try {
          await prisma.$disconnect();
        } catch (error) {
          console.error('[Cron:LocationArchive] Error disconnecting Prisma:', error);
        }
      }
      archiveRunInProgress = false;
    }
  }, { noOverlap: true });

  console.log('[Cron] Location archive cron job registered (runs daily at 23:50).');
}

export default scheduleLocationArchiveCron;
