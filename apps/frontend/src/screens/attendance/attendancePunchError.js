export function getAttendancePunchErrorMessage(error, isDebug) {
  const responseMessage = error?.data?.message;
  const status = error?.status;
  const isClientRejection = typeof status === 'number' && status >= 400 && status < 500;

  if (typeof responseMessage === 'string' && responseMessage.trim()
      && (isDebug || isClientRejection)) {
    return responseMessage;
  }

  return error?.message || 'Could not record punch.';
}
