import { formatDateTimeInIST } from '../../utils/istDateUtils';

export const LIVE_LOCATION_STALE_MS = 5 * 60 * 1000;

export const hasActiveOnDutySession = employee => employee?.isLive === true;

export const isValidLocationPoint = point =>
    Number.isFinite(Number(point?.latitude)) &&
    Number.isFinite(Number(point?.longitude)) &&
    Math.abs(Number(point.latitude)) <= 90 &&
    Math.abs(Number(point.longitude)) <= 180 &&
    Number(point.latitude) !== 0 &&
    Number(point.longitude) !== 0;

export const getLocationCaptureTimestamp = point => {
    const raw =
        point?.timeStamp ??
        point?.timestamp ??
        null;
    if (raw == null || raw === '') return null;

    const numeric = Number(raw);
    if (Number.isFinite(numeric) && numeric > 0) {
        if (numeric < 100000000000) return numeric * 1000;
        return numeric;
    }

    const istDateTime = formatDateTimeInIST(raw);
    const parsed = istDateTime ? Date.parse(istDateTime) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
};

export const getLocationStatus = (
    point,
    now = Date.now(),
    staleAfterMs = LIVE_LOCATION_STALE_MS,
) => {
    if (!isValidLocationPoint(point)) return 'unavailable';

    const captureTimestamp = getLocationCaptureTimestamp(point);
    if (!captureTimestamp || captureTimestamp > now) return 'unavailable';

    return now - captureTimestamp <= staleAfterMs ? 'live' : 'last-recorded';
};
