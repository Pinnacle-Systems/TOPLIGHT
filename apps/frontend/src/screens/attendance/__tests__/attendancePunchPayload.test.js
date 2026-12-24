const {
  buildEmployeeAttendancePunchPayload,
  buildSelfAttendancePunchPayload,
  formatPunchTime24,
} = require('../attendancePunchPayload');

const expectNoLocationFields = (payload) => {
  expect(payload).not.toHaveProperty('latitude');
  expect(payload).not.toHaveProperty('longitude');
  expect(payload).not.toHaveProperty('location');
  expect(payload).not.toHaveProperty('address');
};

describe('attendance punch payloads', () => {
  test('formats Date picker values using IST rather than the device timezone', () => {
    expect(formatPunchTime24(new Date('2026-12-09T09:35:12+05:30'))).toBe('09:35:12');
  });

  test('self punch sends employee name without any location data', () => {
    const payload = buildSelfAttendancePunchPayload({
      IDCARD: 'EMP001',
      EMPNAME: 'Anita Rao',
      latitude: 12.9,
      location: 'old screen state',
    });

    expect(payload).toMatchObject({ empname: 'Anita Rao', self: true });
    expectNoLocationFields(payload);
  });

  test('self punch retains the userName fallback without location data', () => {
    const payload = buildSelfAttendancePunchPayload({ userName: 'Fallback Name' });

    expect(payload).toMatchObject({ empname: 'Fallback Name', self: true });
    expectNoLocationFields(payload);
  });

  test('delegated punch sends target identity and manual flag without placeholder location data', () => {
    const payload = buildEmployeeAttendancePunchPayload({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      latitude: '0',
      longitude: '0',
      location: 'By HOD/Admin',
    });

    expect(payload).toMatchObject({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      manual: true,
      self: false,
      HREMPLOYMASTID: null,
    });
    expectNoLocationFields(payload);
  });

  test('delegated punch includes formatted 24h atttime when punchTime is a Date or time string', () => {
    const pickedDate = new Date('2026-12-09T09:35:12+05:30');
    const payloadFromDate = buildEmployeeAttendancePunchPayload({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      punchTime: pickedDate,
    });
    expect(payloadFromDate).toMatchObject({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      manual: true,
      self: false,
      HREMPLOYMASTID: null,
      atttime: '09:35:12',
    });
    expectNoLocationFields(payloadFromDate);

    const payloadFrom12h = buildEmployeeAttendancePunchPayload({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      punchTime: '06:15 PM',
    });
    expect(payloadFrom12h).toMatchObject({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      manual: true,
      self: false,
      HREMPLOYMASTID: null,
      atttime: '18:15:00',
    });
  });
});
