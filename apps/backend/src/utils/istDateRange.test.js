import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getCurrentIstDateRange,
  getCurrentIstDateString,
  getIstDateRange,
} from './istDateRange.js';

test('getCurrentIstDateString changes date at the IST midnight boundary', () => {
  assert.equal(getCurrentIstDateString(new Date('2026-12-24T18:29:59.999Z')), '2026-12-24');
  assert.equal(getCurrentIstDateString(new Date('2026-12-24T18:30:00.000Z')), '2026-12-25');
});

test('getCurrentIstDateRange keeps the date and bounds aligned across IST midnight', () => {
  const beforeMidnight = getCurrentIstDateRange(new Date('2026-12-24T18:29:59.999Z'));
  const afterMidnight = getCurrentIstDateRange(new Date('2026-12-24T18:30:00.000Z'));

  assert.equal(beforeMidnight.date, '2026-12-24');
  assert.equal(beforeMidnight.endExclusive.toISOString(), '2026-12-24T18:30:00.000Z');
  assert.equal(afterMidnight.date, '2026-12-25');
  assert.equal(afterMidnight.startOfDay.toISOString(), '2026-12-24T18:30:00.000Z');
});

test('getIstDateRange returns exclusive instant bounds for one IST calendar day', () => {
  const { startOfDay, endExclusive } = getIstDateRange('2026-12-10');

  assert.equal(startOfDay.toISOString(), '2026-12-09T18:30:00.000Z');
  assert.equal(endExclusive.toISOString(), '2026-12-10T18:30:00.000Z');
});

test('getIstDateRange rejects malformed and impossible dates', () => {
  assert.throws(() => getIstDateRange('10-12-2026'), RangeError);
  assert.throws(() => getIstDateRange('2026-02-29'), RangeError);
});

test('getIstDateRange handles leap days and a second calendar date', () => {
  const { startOfDay, endExclusive } = getIstDateRange('2024-02-29');

  assert.equal(startOfDay.toISOString(), '2024-02-28T18:30:00.000Z');
  assert.equal(endExclusive.toISOString(), '2024-02-29T18:30:00.000Z');
});

test('getIstDateRange handles the year-end boundary', () => {
  const { startOfDay, endExclusive } = getIstDateRange('2026-12-31');

  assert.equal(startOfDay.toISOString(), '2026-12-30T18:30:00.000Z');
  assert.equal(endExclusive.toISOString(), '2026-12-31T18:30:00.000Z');
});
