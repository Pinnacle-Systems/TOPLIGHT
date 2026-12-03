export const buildSelfAttendancePunchPayload = (user) => ({
  empname: user?.EMPNAME || user?.userName,
});

export const buildEmployeeAttendancePunchPayload = ({ idcard, compcode, empname }) => ({
  idcard,
  compcode,
  empname,
  manual: true,
});
