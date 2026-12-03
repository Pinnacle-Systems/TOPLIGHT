// Loads the data exported from the old `mobile_tl` MySQL dump into the current database.
//
//   pnpm --filter backend run seed:legacy
//
// - Uses Prisma model / field names (see schema.prisma), with the dump's original ids so that
//   foreign keys (categories, role names, user idCards) line up.
// - Safe to re-run: rows whose primary / unique key already exists are skipped, never overwritten.
// - Run `prisma migrate deploy` first; the tables must already exist.

import { PrismaClient } from '../src/generated/prisma/index.js';
import { legacyTables } from './legacySeedData.js';

const prisma = new PrismaClient();

// Dump datetimes are UTC ("2026-10-31 11:58:44.369").
const toDate = (value) => new Date(`${value.replace(' ', 'T')}Z`);

const buildRecord = (table, row) => {
  const dates = new Set(table.dates ?? []);
  const booleans = new Set(table.booleans ?? []);

  return Object.fromEntries(
    table.columns.map((column, index) => {
      const value = row[index];
      if (value === null || value === undefined) return [column, null];
      if (dates.has(column)) return [column, toDate(value)];
      if (booleans.has(column)) return [column, Boolean(value)];
      return [column, value];
    }),
  );
};

async function main() {
  for (const table of legacyTables) {
    const data = table.rows.map((row) => buildRecord(table, row));
    const { count } = await prisma[table.model].createMany({ data, skipDuplicates: true });
    console.log(`${table.model}: inserted ${count} of ${data.length} (${data.length - count} already present)`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
