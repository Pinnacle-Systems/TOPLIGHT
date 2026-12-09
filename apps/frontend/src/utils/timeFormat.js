import moment from 'moment';

const EMPTY_TIME_TOKENS = new Set(['--:--', '-', 'null', 'undefined']);

/**
 * Formats 24-hour, 12-hour, or ISO time strings to display `hh:mm AM/PM`.
 */
export function formatTimeIST(value) {
    if (!value) return '--:--';
    const str = String(value).trim();
    if (!str || EMPTY_TIME_TOKENS.has(str)) return '--:--';
    if (/am|pm/i.test(str)) return str.toUpperCase();

    const colonMatch = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (colonMatch) {
        let hour = parseInt(colonMatch[1], 10);
        const mins = colonMatch[2];
        if (!Number.isNaN(hour)) {
            const ampm = hour >= 12 ? 'PM' : 'AM';
            hour = hour % 12 || 12;
            return `${String(hour).padStart(2, '0')}:${mins} ${ampm}`;
        }
    }

    const parsed = moment(str, [
        'HH:mm:ss',
        'HH:mm',
        'H:m:s',
        'H:m',
        'YYYY-MM-DD HH:mm:ss',
        'YYYY-MM-DDTHH:mm:ss',
        moment.ISO_8601,
    ]);
    return parsed.isValid() ? parsed.format('hh:mm A') : str;
}

/**
 * Formats a duration (`HH:mm:ss`, `HH:mm`, seconds, or pre-formatted label) cleanly.
 */
export function formatHumanDuration(value, totalPunches = 1, options = {}) {
    const {
        zeroLabel = '0m',
        noPunchLabel = '--',
        includeSecondsWhenMinutes = false,
    } = options;

    if (value == null) {
        return totalPunches === 0 ? noPunchLabel : zeroLabel;
    }

    let totalSeconds = 0;
    if (typeof value === 'number') {
        totalSeconds = value;
    } else if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed || EMPTY_TIME_TOKENS.has(trimmed)) {
            return totalPunches === 0 ? noPunchLabel : zeroLabel;
        }
        if (/[hm]/i.test(trimmed) && !trimmed.includes(':')) {
            return trimmed;
        }
        const parts = trimmed.split(':').map(Number);
        if (parts.some(Number.isNaN)) {
            return trimmed;
        }
        if (parts.length === 3) {
            totalSeconds = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
        } else if (parts.length === 2) {
            totalSeconds = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60;
        } else {
            totalSeconds = Number(trimmed) || 0;
        }
    }

    if (totalSeconds <= 0) {
        return totalPunches === 0 ? noPunchLabel : zeroLabel;
    }

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) {
        return includeSecondsWhenMinutes ? `${minutes}m ${seconds}s` : `${minutes}m`;
    }
    return `${seconds}s`;
}
