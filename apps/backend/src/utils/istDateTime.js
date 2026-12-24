const IST_OFFSET_MS = 330 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/i;
const DATE_TIME_FIELDS = new Set([
  'createdat',
  'created_at',
  'createdon',
  'created_on',
  'docdate',
  'doc_date',
  'modifiedat',
  'modified_at',
  'modifiedon',
  'modified_on',
  'updatedat',
  'updated_at',
  'updatedon',
  'updated_on',
]);

function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

function parseDateTimeParts(value) {
  const dateOnly = value.match(DATE_ONLY_PATTERN);
  if (dateOnly) {
    const [, yearValue, monthValue, dayValue] = dateOnly;
    const year = Number(yearValue);
    const month = Number(monthValue);
    const day = Number(dayValue);
    if (!isValidCalendarDate(year, month, day)) return null;
    return `${value}T00:00:00.000+05:30`;
  }

  const match = value.match(DATE_TIME_PATTERN);
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '00', fraction = '0', zone] = match;
  if (
    !isValidCalendarDate(Number(year), Number(month), Number(day)) ||
    Number(hour) > 23 ||
    Number(minute) > 59 ||
    Number(second) > 59
  ) {
    return null;
  }

  const milliseconds = fraction.padEnd(3, '0');
  const timezone = zone || '+05:30';
  const offset = timezone.match(/^([+-])(\d{2}):(\d{2})$/);
  if (offset && (Number(offset[2]) > 14 || Number(offset[3]) > 59 ||
      (Number(offset[2]) === 14 && Number(offset[3]) !== 0))) {
    return null;
  }
  return `${year}-${month}-${day}T${hour}:${minute}:${second}.${milliseconds}${timezone}`;
}

export function parseIstDateTime(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) throw new RangeError('Date-time value is invalid.');
    return new Date(value.getTime());
  }
  if (typeof value !== 'string' || !value.trim()) {
    throw new RangeError('Date-time value must be a valid IST date or timestamp.');
  }

  const normalized = parseDateTimeParts(value.trim());
  if (!normalized) throw new RangeError('Date-time value must be a valid IST date or timestamp.');
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError('Date-time value must be a valid IST date or timestamp.');
  }
  return parsed;
}

export function formatIstDateTime(value) {
  const instant = value instanceof Date ? value : parseIstDateTime(value);
  if (Number.isNaN(instant.getTime())) throw new RangeError('Date-time value is invalid.');

  const ist = new Date(instant.getTime() + IST_OFFSET_MS);
  const pad = (part, width = 2) => String(part).padStart(width, '0');
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}` +
    `T${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}:${pad(ist.getUTCSeconds())}` +
    `.${pad(ist.getUTCMilliseconds(), 3)}+05:30`;
}

export function serializeIstDateValues(value, fieldName = '') {
  if (value instanceof Date) return formatIstDateTime(value);
  if (typeof value === 'string' && DATE_TIME_FIELDS.has(fieldName.toLowerCase())) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    if (value) return formatIstDateTime(value);
  }
  if (Array.isArray(value)) return value.map((entry) => serializeIstDateValues(entry));
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, serializeIstDateValues(entry, key)]),
  );
}
