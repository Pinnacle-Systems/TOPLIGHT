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

export function locationFailure(kind = 'location') {
    return Object.assign(new Error(kind === 'permission' || kind === 'blocked' ? PERMISSION_ERROR : LOCATION_ERROR), { kind });
}

export function validAddress(value) {
    return typeof value === 'string' && value.trim().length > 0 &&
        !/^(unknown(?: location)?|location unavailable|location disabled|location permission not granted|location retrieved on submission|gps coordinates ready|captured via mobile|null|undefined|n\/a)$/i.test(value.trim()) &&
        !/^near\s+[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d+(?:\.\d+)?$/i.test(value.trim());
}

export function validateOndutyFix(fix, now = Date.now()) {
    const { latitude, longitude, accuracy, timestamp } = fix || {};
    return [latitude, longitude, accuracy, timestamp].every(Number.isFinite) &&
        Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 &&
        !(latitude === 0 && longitude === 0) && accuracy >= 0 &&
        accuracy <= ONDUTY_LOCATION_POLICY.maxAccuracyMetres &&
        timestamp > 0 && timestamp <= now && now - timestamp <= ONDUTY_LOCATION_POLICY.maxAgeMs;
}

function ensureActive(signal) {
    if (signal.aborted || AppState.currentState !== 'active') throw locationFailure('cancelled');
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
export async function fetchFreshOndutyLocation({ signal, onStage }) {
    onStage('Checking location permission...');
    ensureActive(signal);
    let permission = await checkForegroundLocationPermission();
    ensureActive(signal);
    if (!permission.precise) {
        permission = await requestForegroundLocationPermission();
        ensureActive(signal);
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
    if (!validateOndutyFix(fix)) throw locationFailure();
    onStage('Resolving address...');
    const address = await bounded(native.getAddressFromCoords(fix.latitude, fix.longitude),
        ONDUTY_LOCATION_POLICY.geocodeTimeoutMs, signal);
    ensureActive(signal);
    if (!validAddress(address) || !validateOndutyFix(fix)) throw locationFailure();
    const latestPermission = await checkForegroundLocationPermission();
    ensureActive(signal);
    if (!latestPermission.precise) throw locationFailure('permission');
    return { ...fix, address: address.trim() };
}
