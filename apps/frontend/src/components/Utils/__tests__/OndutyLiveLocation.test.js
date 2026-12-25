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

const { fetchFreshOndutyLocation, validAddress } = require('../OndutyLiveLocation');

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
});
