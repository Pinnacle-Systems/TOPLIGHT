import formatDateToOracle from './oracleDateFormat.js';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getCurrentIstDateString(now = new Date()) {
  const formattedDate = formatDateToOracle(now);
  if (!formattedDate) {
    throw new Error('Unable to determine the current IST date.');
  }
  return formattedDate.slice(0, 10);
}

export function getIstDateRange(dateString) {
  if (typeof dateString !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    throw new RangeError('Date must use YYYY-MM-DD format.');
  }

  const [year, month, day] = dateString.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    throw new RangeError('The requested date is invalid.');
  }

  const startOfDay = new Date(utcDate.getTime() - IST_OFFSET_MS);
  // Prisma DateTime stores instants, so IST calendar boundaries are represented as instants here.
  return {
    date: dateString,
    startOfDay,
    endExclusive: new Date(startOfDay.getTime() + DAY_MS),
  };
}

export function getCurrentIstDateRange(now = new Date()) {
  return getIstDateRange(getCurrentIstDateString(now));
}
