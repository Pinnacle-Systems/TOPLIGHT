const IST_OFFSET_MS = 330 * 60 * 1000;
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATE_PREFIX_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:$|[T ])/;
const TIMEZONE_SUFFIX_PATTERN = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const DATE_TIME_PATTERN =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?$/i;

function isValidDateOnly(value) {
    const match = String(value).match(DATE_ONLY_PATTERN);
    if (!match) return false;
    const [, yearValue, monthValue, dayValue] = match;
    const year = Number(yearValue);
    const month = Number(monthValue);
    const day = Number(dayValue);
    if (month < 1 || month > 12 || day < 1) return false;
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= daysInMonth[month - 1];
}

function parseIstDateTime(value) {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (isValidDateOnly(trimmed)) return new Date(`${trimmed}T00:00:00+05:30`);
        const localDateTime = trimmed.match(DATE_TIME_PATTERN);
        if (localDateTime) {
            const [, date, hour, minute, second = '00', fraction = '0', zone] = localDateTime;
            if (!isValidDateOnly(date) || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) {
                return null;
            }
            if (zone && zone.toUpperCase() !== 'Z') {
                const offset = zone.match(/^([+-])(\d{2}):?(\d{2})$/);
                if (
                    Number(offset[2]) > 14 ||
                    Number(offset[3]) > 59 ||
                    (Number(offset[2]) === 14 && Number(offset[3]) !== 0)
                ) {
                    return null;
                }
            }
            const timezone = zone
                ? zone.toUpperCase() === 'Z'
                    ? 'Z'
                    : zone.includes(':')
                        ? zone
                        : `${zone.slice(0, 3)}:${zone.slice(3)}`
                : '+05:30';
            return new Date(`${date}T${hour}:${minute}:${second}.${fraction.padEnd(3, '0')}${timezone}`);
        }
        return null;
    }

    const instant = value instanceof Date
        ? new Date(value.getTime())
        : typeof value === 'number'
            ? new Date(value)
            : null;
    if (!instant) return null;
    return Number.isNaN(instant.getTime()) ? null : instant;
}

function getIstParts(value) {
    const instant = parseIstDateTime(value);
    if (!instant) return null;
    const ist = new Date(instant.getTime() + IST_OFFSET_MS);
    return {
        year: ist.getUTCFullYear(),
        month: ist.getUTCMonth() + 1,
        day: ist.getUTCDate(),
        hour: ist.getUTCHours(),
        minute: ist.getUTCMinutes(),
        second: ist.getUTCSeconds(),
        millisecond: ist.getUTCMilliseconds(),
    };
}

function formatIstDate(parts) {
    if (!parts) return null;
    const month = String(parts.month).padStart(2, '0');
    const day = String(parts.day).padStart(2, '0');
    return `${parts.year}-${month}-${day}`;
}

export function formatDateOnly(value) {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (isValidDateOnly(trimmed)) return trimmed;
    }

    return formatIstDate(getIstParts(value));
}

export function formatDateInIST(value) {
    if (value == null || value === '') return null;

    if (typeof value === 'string') {
        const trimmed = value.trim();
        const datePrefix = trimmed.match(DATE_PREFIX_PATTERN)?.[1];
        if (datePrefix && !TIMEZONE_SUFFIX_PATTERN.test(trimmed)) {
            return isValidDateOnly(datePrefix) ? datePrefix : null;
        }
    }

    return formatIstDate(getIstParts(value));
}

export function formatDateTimeInIST(value) {
    const parts = getIstParts(value);
    if (!parts) return null;
    const pad = (part, width = 2) => String(part).padStart(width, '0');
    return `${formatIstDate(parts)}T${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}` +
        `.${pad(parts.millisecond, 3)}+05:30`;
}

export function getCurrentIstDateString(now = new Date()) {
    return formatDateInIST(now);
}

export function getIstDatePickerValue(dateString) {
    if (!isValidDateOnly(dateString)) return null;
    return new Date(`${dateString}T12:00:00+05:30`);
}

export function getCurrentIstDatePickerValue(now = new Date()) {
    const dateString = getCurrentIstDateString(now);
    if (!dateString) return new Date(now);
    return getIstDatePickerValue(dateString);
}

export function getCurrentIstDateTimePickerValue(now = new Date()) {
    const dateTime = formatDateTimeInIST(now);
    return dateTime ? new Date(dateTime) : new Date(now);
}
