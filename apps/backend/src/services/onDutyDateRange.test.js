import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOnDutyDateWhere } from './onDutyService.js';
import { getIstDateRange } from '../utils/istDateRange.js';

test('OnDuty date filters use IST day bounds for document and creation dates', () => {
  const { startOfDay, endExclusive } = getIstDateRange('2026-12-25');
  const where = buildOnDutyDateWhere({
    gte: startOfDay,
    lt: endExclusive,
  });

  assert.deepEqual(
    where.OR.map(condition => condition.doc_date || condition.created_at),
    [
      {
        gte: new Date('2026-12-24T18:30:00.000Z'),
        lt: new Date('2026-12-25T18:30:00.000Z'),
      },
      {
        gte: new Date('2026-12-24T18:30:00.000Z'),
        lt: new Date('2026-12-25T18:30:00.000Z'),
      },
    ],
  );
});
