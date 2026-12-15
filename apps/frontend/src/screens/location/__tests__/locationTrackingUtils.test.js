import {
    getLocationCaptureTimestamp,
    getLocationStatus,
    isValidLocationPoint,
    LIVE_LOCATION_STALE_MS,
} from '../locationTrackingUtils';

describe('locationTrackingUtils', () => {
    test('rejects missing, zero, and out-of-range coordinates', () => {
        expect(isValidLocationPoint(null)).toBe(false);
        expect(isValidLocationPoint({ latitude: 0, longitude: 0 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 91, longitude: 77 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 12.9716, longitude: 77.5946 })).toBe(true);
    });

    test('normalizes seconds and milliseconds capture timestamps', () => {
        expect(getLocationCaptureTimestamp({ timestamp: 1700000000 })).toBe(1700000000000);
        expect(getLocationCaptureTimestamp({ timeStamp: 1700000000123 })).toBe(1700000000123);
    });

    test('shows live only while capture is within the freshness threshold', () => {
        const now = 1700000000000;
        expect(getLocationStatus({ latitude: 12.9716, longitude: 77.5946, timestamp: now - 1000 }, now))
            .toBe('live');
        expect(getLocationStatus({
            latitude: 12.9716,
            longitude: 77.5946,
            timestamp: now - LIVE_LOCATION_STALE_MS - 1,
        }, now)).toBe('last-recorded');
    });

    test('reports unavailable when no valid GPS location exists', () => {
        expect(getLocationStatus(null)).toBe('unavailable');
        expect(getLocationStatus({ latitude: 0, longitude: 0, timestamp: Date.now() })).toBe('unavailable');
    });
});
