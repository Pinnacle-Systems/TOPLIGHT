export const ATTENDANCE_SOURCE_MARKER = Object.freeze({
  MOBILE: 'Captured via Mobile',
  DELEGATED: 'By HOD/Admin',
});

export function getAttendanceSourceMarker({ delegated = false, manual = false } = {}) {
  const isManual =
    manual === true ||
    manual === 1 ||
    String(manual).trim().toLowerCase() === 'true';

  return delegated || isManual
    ? ATTENDANCE_SOURCE_MARKER.DELEGATED
    : ATTENDANCE_SOURCE_MARKER.MOBILE;
}
