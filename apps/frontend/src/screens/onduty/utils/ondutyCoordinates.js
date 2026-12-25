function parseCoordinate(value) {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
            return null;
        }
        value = Number(trimmed);
    }

    return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function hasValidOndutyCoordinates(latitude, longitude) {
    const parsedLatitude = parseCoordinate(latitude);
    const parsedLongitude = parseCoordinate(longitude);
    return parsedLatitude !== null &&
        parsedLongitude !== null &&
        parsedLatitude >= -90 &&
        parsedLatitude <= 90 &&
        parsedLongitude >= -180 &&
        parsedLongitude <= 180;
}

export function hasValidOndutyOutCoordinates(latitude, longitude) {
    return hasValidOndutyCoordinates(latitude, longitude) &&
        !(Number(latitude) === 0 && Number(longitude) === 0);
}

export function isFreshOndutyLocationUpdate(location, now = Date.now()) {
    if (!hasValidOndutyCoordinates(location?.latitude, location?.longitude)) return false;
    const rawAccuracy = location?.accuracy;
    if (
        rawAccuracy == null ||
        (typeof rawAccuracy !== 'number' && typeof rawAccuracy !== 'string') ||
        (typeof rawAccuracy === 'string' && !rawAccuracy.trim())
    ) return false;
    const accuracy = Number(location?.accuracy);
    if (!Number.isFinite(accuracy) || accuracy < 0) return false;
    const rawTimestamp = location?.timestamp;
    if (
        rawTimestamp == null ||
        (typeof rawTimestamp !== 'number' && typeof rawTimestamp !== 'string') ||
        (typeof rawTimestamp === 'string' && !rawTimestamp.trim())
    ) return false;
    const timestamp = Number(rawTimestamp);
    const age = now - timestamp;
    return Number.isFinite(timestamp) && age >= -10000 && age <= 120000;
}
