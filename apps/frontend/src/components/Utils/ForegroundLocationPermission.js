import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform } from 'react-native';

export const INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY =
  '@toplight/initial-location-permission-attempted';

export const LOCATION_PERMISSION_LEVEL = Object.freeze({
  PRECISE: 'precise',
  APPROXIMATE: 'approximate',
  DENIED: 'denied',
  BLOCKED: 'blocked',
  UNAVAILABLE: 'unavailable',
});

const resultForLevel = (level, error) => ({
  level,
  granted:
    level === LOCATION_PERMISSION_LEVEL.PRECISE ||
    level === LOCATION_PERMISSION_LEVEL.APPROXIMATE,
  precise: level === LOCATION_PERMISSION_LEVEL.PRECISE,
  canRequest: level === LOCATION_PERMISSION_LEVEL.DENIED,
  ...(error ? { error: error?.message || String(error) } : {}),
});

const unavailableResult = () => resultForLevel(LOCATION_PERMISSION_LEVEL.UNAVAILABLE);
const deniedResult = (error) => resultForLevel(LOCATION_PERMISSION_LEVEL.DENIED, error);

const mapRequestResults = (results) => {
  const fineResult = results?.[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
  const coarseResult = results?.[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION];

  if (fineResult === PermissionsAndroid.RESULTS.GRANTED) {
    return resultForLevel(LOCATION_PERMISSION_LEVEL.PRECISE);
  }
  if (coarseResult === PermissionsAndroid.RESULTS.GRANTED) {
    return resultForLevel(LOCATION_PERMISSION_LEVEL.APPROXIMATE);
  }
  if (
    fineResult === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ||
    coarseResult === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
  ) {
    return resultForLevel(LOCATION_PERMISSION_LEVEL.BLOCKED);
  }
  return deniedResult();
};

export async function checkForegroundLocationPermission() {
  if (Platform.OS !== 'android') return unavailableResult();

  try {
    const [fineGranted, coarseGranted] = await Promise.all([
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION),
      PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION),
    ]);

    if (fineGranted) return resultForLevel(LOCATION_PERMISSION_LEVEL.PRECISE);
    if (coarseGranted) return resultForLevel(LOCATION_PERMISSION_LEVEL.APPROXIMATE);
    return deniedResult();
  } catch (error) {
    return deniedResult(error);
  }
}

let permissionRequestInFlight = null;

export function requestForegroundLocationPermission() {
  if (Platform.OS !== 'android') return Promise.resolve(unavailableResult());
  if (permissionRequestInFlight) return permissionRequestInFlight;

  permissionRequestInFlight = (async () => {
    try {
      const results = await PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
      ]);
      return mapRequestResults(results);
    } catch (error) {
      return deniedResult(error);
    }
  })().finally(() => {
    permissionRequestInFlight = null;
  });

  return permissionRequestInFlight;
}

let initialPermissionFlowInFlight = null;

export function requestInitialForegroundLocationPermission({
  shouldRequest = () => true,
} = {}) {
  if (initialPermissionFlowInFlight) return initialPermissionFlowInFlight;

  initialPermissionFlowInFlight = (async () => {
    const currentStatus = await checkForegroundLocationPermission();
    if (currentStatus.granted || currentStatus.level === LOCATION_PERMISSION_LEVEL.UNAVAILABLE) {
      return { ...currentStatus, initialPrompt: 'already-granted' };
    }
    if (currentStatus.error) {
      return { ...currentStatus, initialPrompt: 'check-error' };
    }

    let attempted;
    try {
      attempted = await AsyncStorage.getItem(INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY);
    } catch (error) {
      return { ...deniedResult(error), initialPrompt: 'storage-error' };
    }

    if (attempted === 'true') {
      return { ...currentStatus, initialPrompt: 'already-attempted' };
    }

    if (!shouldRequest()) {
      return { ...currentStatus, initialPrompt: 'deferred-inactive' };
    }

    try {
      await AsyncStorage.setItem(INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY, 'true');
    } catch (error) {
      return { ...deniedResult(error), initialPrompt: 'storage-error' };
    }

    if (!shouldRequest()) {
      try {
        await AsyncStorage.removeItem(INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY);
      } catch (error) {
        return { ...deniedResult(error), initialPrompt: 'storage-error' };
      }
      return { ...currentStatus, initialPrompt: 'deferred-inactive' };
    }

    const requestStatus = await requestForegroundLocationPermission();
    return { ...requestStatus, initialPrompt: 'requested' };
  })().finally(() => {
    initialPermissionFlowInFlight = null;
  });

  return initialPermissionFlowInFlight;
}

export async function clearStoragePreservingInitialLocationPermission() {
  const keys = await AsyncStorage.getAllKeys();
  const removableKeys = keys.filter(
    key => key !== INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY,
  );

  if (removableKeys.length > 0) {
    await AsyncStorage.multiRemove(removableKeys);
  }
}
