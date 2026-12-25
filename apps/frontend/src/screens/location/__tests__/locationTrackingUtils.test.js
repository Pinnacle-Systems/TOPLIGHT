import {
    getLocationCaptureTimestamp,
    getLocationStatus,
    hasActiveOnDutySession,
    isValidLocationPoint,
    LIVE_LOCATION_STALE_MS,
} from '../locationTrackingUtils';

describe('locationTrackingUtils', () => {
    test('rejects missing, (0, 0), and out-of-range coordinates', () => {
        expect(isValidLocationPoint(null)).toBe(false);
        expect(isValidLocationPoint({ latitude: 0, longitude: 0 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 91, longitude: 77 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 12.9716, longitude: 77.5946 })).toBe(true);
    });

    test('accepts a zero in either coordinate when the pair is not (0, 0)', () => {
        expect(isValidLocationPoint({ latitude: 0, longitude: 77 })).toBe(true);
        expect(isValidLocationPoint({ latitude: 12, longitude: 0 })).toBe(true);
    });

    test('rejects empty, non-numeric, NaN, and infinite coordinates', () => {
        expect(isValidLocationPoint({ latitude: null, longitude: 77 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 12, longitude: undefined })).toBe(false);
        expect(isValidLocationPoint({ latitude: '', longitude: 77 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 'north', longitude: 77 })).toBe(false);
        expect(isValidLocationPoint({ latitude: NaN, longitude: 77 })).toBe(false);
        expect(isValidLocationPoint({ latitude: 12, longitude: Infinity })).toBe(false);
    });

    test('normalizes seconds and milliseconds capture timestamps', () => {
        expect(getLocationCaptureTimestamp({ timestamp: 1700000000 })).toBe(1700000000000);
        expect(getLocationCaptureTimestamp({ timeStamp: 1700000000123 })).toBe(1700000000123);
        expect(getLocationCaptureTimestamp({ createdAt: 1700000000123 })).toBeNull();
    });

    test('parses timezone-less timestamp strings as IST', () => {
        expect(getLocationCaptureTimestamp({ timestamp: '2026-12-24T23:59:00' }))
            .toBe(Date.parse('2026-12-24T18:29:00.000Z'));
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

    test('keeps duty status based on the active session, independent of location age', () => {
        expect(hasActiveOnDutySession({
            isLive: true,
            timestamp: Date.now() - 20 * 60 * 1000,
        })).toBe(true);
        expect(hasActiveOnDutySession({ isLive: false, timestamp: Date.now() })).toBe(false);
    });

    test('reports unavailable when no valid GPS location exists', () => {
        expect(getLocationStatus(null)).toBe('unavailable');
        expect(getLocationStatus({ latitude: 0, longitude: 0, timestamp: Date.now() })).toBe('unavailable');
        expect(getLocationStatus({ latitude: 12.9716, longitude: 77.5946 })).toBe('unavailable');
    });

    test('does not mark a future capture timestamp as live', () => {
        const now = 1700000000000;
        expect(getLocationStatus({
            latitude: 12.9716,
            longitude: 77.5946,
            timestamp: now + 1,
        }, now)).toBe('unavailable');
    });
});
