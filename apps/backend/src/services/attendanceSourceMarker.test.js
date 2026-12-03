import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTENDANCE_SOURCE_MARKER,
  getAttendanceSourceMarker,
} from './attendanceSourceMarker.js';

test('self-service mobile punch uses the legacy mobile marker', () => {
  assert.equal(
    getAttendanceSourceMarker({ delegated: false, manual: false }),
    ATTENDANCE_SOURCE_MARKER.MOBILE,
  );
});

test('delegated punch retains the HOD/Admin source marker', () => {
  assert.equal(
    getAttendanceSourceMarker({ delegated: true, manual: false }),
    ATTENDANCE_SOURCE_MARKER.DELEGATED,
  );
});

test('manual punch retains the HOD/Admin source marker', () => {
  assert.equal(
    getAttendanceSourceMarker({ delegated: false, manual: true }),
    ATTENDANCE_SOURCE_MARKER.DELEGATED,
  );
});

test('legacy client location content cannot override the derived marker', () => {
  assert.equal(
    getAttendanceSourceMarker({
      delegated: false,
      manual: false,
      location: 'Meaningful value from an older client',
      latitude: 12.9,
      longitude: 80.2,
    }),
    ATTENDANCE_SOURCE_MARKER.MOBILE,
  );
});
