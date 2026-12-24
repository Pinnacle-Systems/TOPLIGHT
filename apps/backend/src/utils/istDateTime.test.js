import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatIstDateTime,
  parseIstDateTime,
  serializeIstDateValues,
} from './istDateTime.js';

test('parses timezone-less date-times as IST without server-local parsing', () => {
  assert.equal(
    parseIstDateTime('2026-12-25 00:15:30').toISOString(),
    '2026-12-24T18:45:30.000Z',
  );
});

test('preserves explicit offsets and date-only inputs as IST midnight', () => {
  assert.equal(
    parseIstDateTime('2026-12-25T00:15:30+05:30').toISOString(),
    '2026-12-24T18:45:30.000Z',
  );
  assert.equal(
    parseIstDateTime('2026-12-25').toISOString(),
    '2026-12-24T18:30:00.000Z',
  );
});

test('rejects invalid dates and times rather than falling back to server timezone', () => {
  assert.throws(() => parseIstDateTime('2026-02-30T10:00:00'), RangeError);
  assert.throws(() => parseIstDateTime('2026-12-25T24:00:00'), RangeError);
  assert.throws(() => parseIstDateTime('2026-12-25 10:00:00 PST'), RangeError);
});

test('formats and serializes instants with an explicit IST offset', () => {
  const instant = new Date('2026-12-24T18:45:30.123Z');
  assert.equal(formatIstDateTime(instant), '2026-12-25T00:15:30.123+05:30');
  assert.deepEqual(
    serializeIstDateValues({ createdAt: instant, rows: [{ updatedAt: instant }] }),
    {
      createdAt: '2026-12-25T00:15:30.123+05:30',
      rows: [{ updatedAt: '2026-12-25T00:15:30.123+05:30' }],
    },
  );
});
