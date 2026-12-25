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
});
export const PERMISSION_ERROR = 'Could not fetch location. Please provide permission to access location.';
export const LOCATION_ERROR = 'Could not fetch location. Onduty is not saved.';
const native = NativeModules.LocationTracker;
const COORDINATE_FALLBACK = /^near\s+([-+]?(?:\d+(?:\.\d*)?|\.\d+))\s*,\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+))$/i;
const COORDINATE_ROUNDING_TOLERANCE = 0.000051;

export function locationFailure(kind = 'location') {
    return Object.assign(new Error(kind === 'permission' || kind === 'blocked' ? PERMISSION_ERROR : LOCATION_ERROR), { kind });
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

export function validateOndutyFix(fix, now = Date.now(), allowZeroCoordinates = false) {
    const { latitude, longitude, accuracy, timestamp } = fix || {};
    return [latitude, longitude, accuracy, timestamp].every(Number.isFinite) &&
        Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
        (allowZeroCoordinates || !(latitude === 0 && longitude === 0)) && accuracy >= 0 &&
        accuracy <= ONDUTY_LOCATION_POLICY.maxAccuracyMetres &&
        timestamp > 0 && timestamp <= now && now - timestamp <= ONDUTY_LOCATION_POLICY.maxAgeMs;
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
            finish(reject, locationFailure());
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
        if (actual.precise || actual.level === LOCATION_PERMISSION_LEVEL.APPROXIMATE) {
            permission = actual;
        } else if (permission.precise || permission.level === LOCATION_PERMISSION_LEVEL.APPROXIMATE) {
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
        throw locationFailure();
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
    if (!validateOndutyFix(fix, Date.now(), allowZeroCoordinates)) throw locationFailure();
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
    if (!validateOndutyFix(fix, Date.now(), allowZeroCoordinates)) throw locationFailure();
    const latestPermission = await checkForegroundLocationPermission();
    ensureActive(signal);
    if (!latestPermission.precise) throw locationFailure('permission');
    return { ...fix, address: address.trim() };
}
