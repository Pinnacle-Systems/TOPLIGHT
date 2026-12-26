const mockNative = {
    requestFreshOndutyLocation: jest.fn(),
    cancelFreshOndutyLocation: jest.fn(),
    getAddressFromCoords: jest.fn(),
};
const mockCheckPermission = jest.fn();
const mockIsLocationServiceEnabled = jest.fn();

jest.mock('react-native', () => ({
    AppState: { currentState: 'active' },
    NativeModules: { LocationTracker: mockNative },
}));

jest.mock('../ForegroundLocationPermission', () => ({
    checkForegroundLocationPermission: mockCheckPermission,
    requestForegroundLocationPermission: jest.fn(),
    LOCATION_PERMISSION_LEVEL: { APPROXIMATE: 'approximate' },
}));

jest.mock('../CustomLocation', () => ({
    isLocationServiceEnabled: mockIsLocationServiceEnabled,
}));

const {
    fetchFreshOndutyLocation,
    getOndutyFixFailureCode,
    locationFailure,
    LOCATION_ERROR,
    LOCATION_ERROR_MESSAGES,
    validateOndutyFix,
    validAddress,
} = require('../OndutyLiveLocation');

describe('OndutyLiveLocation', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockCheckPermission.mockResolvedValue({ precise: true });
        mockIsLocationServiceEnabled.mockResolvedValue(true);
        mockNative.requestFreshOndutyLocation.mockResolvedValue({
            latitude: 12.34567,
            longitude: 77.12345,
            accuracy: 25,
            timestamp: Date.now(),
        });
    });

    test('uses a coordinate fallback when reverse geocoding fails', async () => {
        mockNative.getAddressFromCoords.mockRejectedValue(new Error('Geocoder unavailable'));

        await expect(fetchFreshOndutyLocation({
            signal: new AbortController().signal,
            onStage: jest.fn(),
        })).resolves.toMatchObject({
            address: 'Near 12.3457, 77.1235',
        });
    });

    test('accepts only a coordinate fallback that matches the GPS fix', () => {
        const fix = { latitude: 12.34567, longitude: 77.12345 };

        expect(validAddress('Near 12.3457, 77.1235', fix)).toBe(true);
        expect(validAddress('Near 12.3457, 77.1236', fix)).toBe(false);
        expect(validAddress('Near 12.3457, 77.1235')).toBe(false);
        expect(validAddress('123 Main Street')).toBe(true);
        expect(validAddress('123456')).toBe(false);
    });

    test('allows modest future clock skew up to 10s and rejects larger skew', () => {
        const now = 1_700_000_000_000;
        const baseFix = { latitude: 12.34567, longitude: 77.12345, accuracy: 25 };

        expect(validateOndutyFix({ ...baseFix, timestamp: now + 5000 }, now)).toBe(true);
        expect(validateOndutyFix({ ...baseFix, timestamp: now + 10000 }, now)).toBe(true);
        expect(getOndutyFixFailureCode({ ...baseFix, timestamp: now + 10001 }, now)).toBe('LOCATION_CLOCK_SKEW');
        expect(validateOndutyFix({ ...baseFix, timestamp: now + 10001 }, now)).toBe(false);
    });

    test('returns specific failure codes for stale, inaccurate, and invalid fixes', () => {
        const now = 1_700_000_000_000;
        const baseFix = { latitude: 12.34567, longitude: 77.12345, accuracy: 25, timestamp: now };

        expect(getOndutyFixFailureCode({ ...baseFix, timestamp: now - 60001 }, now)).toBe('LOCATION_STALE');
        expect(getOndutyFixFailureCode({ ...baseFix, accuracy: 101 }, now)).toBe('LOCATION_INACCURATE');
        expect(getOndutyFixFailureCode({ ...baseFix, latitude: 0, longitude: 0 }, now)).toBe('LOCATION_INVALID');
        expect(locationFailure('location', 'LOCATION_TIMEOUT').message).toBe(LOCATION_ERROR_MESSAGES.LOCATION_TIMEOUT);
        expect(locationFailure('location', 'UNKNOWN_CODE').message).toBe(LOCATION_ERROR);
    });

    test('rejects with LOCATION_STALE when fetched fix is outdated', async () => {
        mockNative.requestFreshOndutyLocation.mockResolvedValue({
            latitude: 12.34567,
            longitude: 77.12345,
            accuracy: 25,
            timestamp: Date.now() - 65000,
        });

        await expect(fetchFreshOndutyLocation({
            signal: new AbortController().signal,
            onStage: jest.fn(),
        })).rejects.toMatchObject({
            kind: 'location',
            code: 'LOCATION_STALE',
        });
    });

    test('accepts a fetched fix slightly ahead of device clock within skew policy', async () => {
        mockNative.requestFreshOndutyLocation.mockResolvedValue({
            latitude: 12.34567,
            longitude: 77.12345,
            accuracy: 25,
            timestamp: Date.now() + 4000,
        });
        mockNative.getAddressFromCoords.mockResolvedValue('123 Main Street');

        await expect(fetchFreshOndutyLocation({
            signal: new AbortController().signal,
            onStage: jest.fn(),
        })).resolves.toMatchObject({
            address: '123 Main Street',
        });
    });
});
