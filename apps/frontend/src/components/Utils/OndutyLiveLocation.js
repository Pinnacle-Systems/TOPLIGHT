import { AppState, NativeModules } from 'react-native';
import {
    checkForegroundLocationPermission,
    requestForegroundLocationPermission,
    LOCATION_PERMISSION_LEVEL,
} from './ForegroundLocationPermission';
import { isLocationServiceEnabled } from './CustomLocation';

// Initial policy for manual verification. Timestamp is the provider fix time.
export const ONDUTY_LOCATION_POLICY = Object.freeze({
    acquisitionTimeoutMs: 25000,
    geocodeTimeoutMs: 15000,
    maxAccuracyMetres: 100,
    maxAgeMs: 60000,
    maxFutureClockSkewMs: 10000,
});
export const PERMISSION_ERROR = 'Could not fetch location. Please provide permission to access location.';
export const LOCATION_ERROR = 'Could not fetch location. Onduty is not saved.';
export const LOCATION_ERROR_MESSAGES = Object.freeze({
    LOCATION_TIMEOUT: 'Timed out waiting for a fresh GPS fix. Move to an open area or check GPS and retry. Onduty is not saved.',
    LOCATION_BUSY: 'A location request is already running. Please wait a moment and retry. Onduty is not saved.',
    LOCATION_INACCURATE: 'GPS signal is too weak (over 100m accuracy). Please retry. Onduty is not saved.',
    LOCATION_CLOCK_SKEW: 'GPS timestamp is invalid or ahead of device clock. Check automatic date/time and retry. Onduty is not saved.',
    LOCATION_STALE: 'GPS location is outdated. Please retry in an open area. Onduty is not saved.',
    LOCATION_MODULE_MISSING: 'Location module is unavailable. Please rebuild or restart the app. Onduty is not saved.',
    LOCATION_INVALID: LOCATION_ERROR,
    LOCATION_ERROR: LOCATION_ERROR,
});
const native = NativeModules.LocationTracker;
const COORDINATE_FALLBACK = /^near\s+([-+]?(?:\d+(?:\.\d*)?|\.\d+))\s*,\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+))$/i;
const COORDINATE_ROUNDING_TOLERANCE = 0.000051;

export function locationFailure(kind = 'location', code) {
    const isPermission = kind === 'permission' || kind === 'blocked';
    const message = isPermission
        ? PERMISSION_ERROR
        : (LOCATION_ERROR_MESSAGES[code] || LOCATION_ERROR);
    return Object.assign(new Error(message), { kind, ...(code ? { code } : {}) });
}

export function validAddress(value, fix) {
    if (typeof value !== 'string' || !value.trim() ||
        /^(unknown(?: location)?|location unavailable|location disabled|location permission not granted|location retrieved on submission|gps coordinates ready|captured via mobile|null|undefined|n\/a)$/i.test(value.trim())) {
        return false;
    }

    const address = value.trim();
    const coordinateMatch = COORDINATE_FALLBACK.exec(address);
    if (!coordinateMatch) return /[\p{L}]/u.test(address);
    if (!fix || !Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) return false;

    return Math.abs(Number(coordinateMatch[1]) - fix.latitude) <= COORDINATE_ROUNDING_TOLERANCE &&
        Math.abs(Number(coordinateMatch[2]) - fix.longitude) <= COORDINATE_ROUNDING_TOLERANCE;
}

function coordinateFallbackAddress(fix) {
    return `Near ${fix.latitude.toFixed(4)}, ${fix.longitude.toFixed(4)}`;
}

export function getOndutyFixFailureCode(fix, now = Date.now(), allowZeroCoordinates = false) {
    const { latitude, longitude, accuracy, timestamp } = fix || {};
    if (![latitude, longitude, accuracy, timestamp].every(Number.isFinite) ||
        Math.abs(latitude) > 90 || Math.abs(longitude) > 180 ||
        (!allowZeroCoordinates && latitude === 0 && longitude === 0)) {
        return 'LOCATION_INVALID';
    }
    if (accuracy < 0 || accuracy > ONDUTY_LOCATION_POLICY.maxAccuracyMetres) {
        return 'LOCATION_INACCURATE';
    }
    if (timestamp <= 0 || timestamp > now + ONDUTY_LOCATION_POLICY.maxFutureClockSkewMs) {
        return 'LOCATION_CLOCK_SKEW';
    }
    if (now - timestamp > ONDUTY_LOCATION_POLICY.maxAgeMs) {
        return 'LOCATION_STALE';
    }
    return null;
}

export function validateOndutyFix(fix, now = Date.now(), allowZeroCoordinates = false) {
    return getOndutyFixFailureCode(fix, now, allowZeroCoordinates) === null;
}

function ensureActive(signal) {
    if (signal.aborted || AppState.currentState !== 'active') throw locationFailure('cancelled');
}

// Android may deliver the permission result before AppState emits 'active'.
// This short, event-driven wait belongs only to the currently explicit punch
// attempt; it does not start a new location request on app resume.
function waitForPermissionDialogReturn(signal) {
    if (signal.aborted) return Promise.reject(locationFailure('cancelled'));
    if (AppState.currentState === 'active') return Promise.resolve();

    return new Promise((resolve, reject) => {
        let done = false;
        let timer;
        let subscription;
        const finish = (error) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            subscription?.remove();
            signal.removeEventListener('abort', onAbort);
            if (error) reject(error);
            else resolve();
        };
        const onAbort = () => finish(locationFailure('cancelled'));
        subscription = AppState.addEventListener('change', state => {
            if (state === 'active') finish();
        });
        signal.addEventListener('abort', onAbort);
        timer = setTimeout(onAbort, 3000);

        // Recheck after registering the listener to avoid losing an event
        // that arrived between the initial check and subscription.
        if (signal.aborted) onAbort();
        else if (AppState.currentState === 'active') finish();
    });
}

function bounded(promise, ms, signal, cancel = () => {}) {
    return new Promise((resolve, reject) => {
        let done = false;
        let timer;
        const finish = (fn, value) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            signal.removeEventListener('abort', onAbort);
            fn(value);
        };
        const onAbort = () => {
            try { cancel(); } catch {}
            finish(reject, locationFailure('cancelled'));
        };
        signal.addEventListener('abort', onAbort);
        timer = setTimeout(() => {
            try { cancel(); } catch {}
            finish(reject, locationFailure('location', 'LOCATION_TIMEOUT'));
        }, ms);
        Promise.resolve(promise).then(value => finish(resolve, value), error => finish(reject, error));
        if (signal.aborted) onAbort();
    });
}

let nextRequest = 0;
export async function fetchFreshOndutyLocation({ signal, onStage, allowZeroCoordinates = false }) {
    onStage('Checking location permission...');
    ensureActive(signal);
    let permission = await checkForegroundLocationPermission();
    ensureActive(signal);
    if (!permission.precise) {
        permission = await requestForegroundLocationPermission();
        await waitForPermissionDialogReturn(signal);
        ensureActive(signal);
        // Read actual permission state again after the OS dialog returns.
        // Retain the request's BLOCKED result when no permission was granted.
        const actual = await checkForegroundLocationPermission();
        ensureActive(signal);
        if (actual.precise || actual.level === LOCATION_PERMISSION_LEVEL.APPROXIMATE ||
            permission.precise || permission.level === LOCATION_PERMISSION_LEVEL.APPROXIMATE) {
            permission = actual;
        }
    }
    if (!permission.precise) {
        throw locationFailure(permission.level === LOCATION_PERMISSION_LEVEL.BLOCKED ||
            permission.level === LOCATION_PERMISSION_LEVEL.APPROXIMATE ? 'blocked' : 'permission');
    }

    onStage('Checking device location...');
    const enabled = await isLocationServiceEnabled();
    ensureActive(signal);
    if (enabled === false) throw locationFailure('gps-disabled');
    if (!native?.requestFreshOndutyLocation || !native?.cancelFreshOndutyLocation || !native?.getAddressFromCoords) {
        throw locationFailure('location', 'LOCATION_MODULE_MISSING');
    }

    onStage('Fetching location...');
    const id = String(++nextRequest);
    let fix;
    try {
        fix = await bounded(
            native.requestFreshOndutyLocation(id, ONDUTY_LOCATION_POLICY.acquisitionTimeoutMs, ONDUTY_LOCATION_POLICY.maxAccuracyMetres),
            ONDUTY_LOCATION_POLICY.acquisitionTimeoutMs + 1000, signal,
            () => native.cancelFreshOndutyLocation(id),
        );
    } catch (error) {
        if (error?.code === 'PERMISSION_DENIED') throw locationFailure('permission');
        throw error;
    }
    ensureActive(signal);
    const fixErrorCode = getOndutyFixFailureCode(fix, Date.now(), allowZeroCoordinates);
    if (fixErrorCode) throw locationFailure('location', fixErrorCode);
    onStage('Resolving address...');
    let address;
    try {
        address = await bounded(native.getAddressFromCoords(fix.latitude, fix.longitude),
            ONDUTY_LOCATION_POLICY.geocodeTimeoutMs, signal);
    } catch {
        ensureActive(signal);
    }
    ensureActive(signal);
    if (!validAddress(address, fix)) address = coordinateFallbackAddress(fix);
    const postGeocodeErrorCode = getOndutyFixFailureCode(fix, Date.now(), allowZeroCoordinates);
    if (postGeocodeErrorCode) throw locationFailure('location', postGeocodeErrorCode);
    const latestPermission = await checkForegroundLocationPermission();
    ensureActive(signal);
    if (!latestPermission.precise) throw locationFailure('permission');
    return { ...fix, address: address.trim() };
}
