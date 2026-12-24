import test from 'node:test';
import assert from 'node:assert/strict';
import { parseManualPunchTime } from './attendancePunchTime.js';

test('parseManualPunchTime interprets timezone-less timestamps as IST', () => {
  assert.deepEqual(parseManualPunchTime('2026-12-24T23:15:00'), {
    ok: true,
    time: '23:15:00',
  });
});

test('parseManualPunchTime formats Date instants in IST', () => {
  assert.deepEqual(parseManualPunchTime(new Date('2026-12-24T18:30:00.000Z')), {
    ok: true,
    time: '00:00:00',
  });
});

test('parseManualPunchTime preserves strict time-only inputs and rejects invalid timestamps', () => {
  assert.deepEqual(parseManualPunchTime('09:35'), { ok: true, time: '09:35:00' });
  assert.equal(parseManualPunchTime('2026-02-30T10:00:00').ok, false);
});
