const {
  buildEmployeeAttendancePunchPayload,
  buildSelfAttendancePunchPayload,
} = require('../attendancePunchPayload');

const expectNoLocationFields = (payload) => {
  expect(payload).not.toHaveProperty('latitude');
  expect(payload).not.toHaveProperty('longitude');
  expect(payload).not.toHaveProperty('location');
  expect(payload).not.toHaveProperty('address');
};

describe('attendance punch payloads', () => {
  test('self punch sends employee name without any location data', () => {
    const payload = buildSelfAttendancePunchPayload({
      IDCARD: 'EMP001',
      EMPNAME: 'Anita Rao',
      latitude: 12.9,
      location: 'old screen state',
    });

    expect(payload).toEqual({ empname: 'Anita Rao' });
    expectNoLocationFields(payload);
  });

  test('self punch retains the userName fallback without location data', () => {
    const payload = buildSelfAttendancePunchPayload({ userName: 'Fallback Name' });

    expect(payload).toEqual({ empname: 'Fallback Name' });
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

    expect(payload).toEqual({
      idcard: 'EMP002',
      compcode: 'TLT',
      empname: 'Kumar S',
      manual: true,
    });
    expectNoLocationFields(payload);
  });
});
