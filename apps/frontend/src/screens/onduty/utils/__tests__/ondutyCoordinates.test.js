import {
    hasValidOndutyCoordinates,
    hasValidOndutyOutCoordinates,
    isFreshOndutyLocationUpdate,
} from '../ondutyCoordinates';

describe('hasValidOndutyCoordinates', () => {
    it.each([
        [0, 0],
        [-90, 180],
        [90, -180],
        ['12.5', '-45.25'],
    ])('accepts valid coordinates %s, %s', (latitude, longitude) => {
        expect(hasValidOndutyCoordinates(latitude, longitude)).toBe(true);
    });

    it.each([
        [null, 1],
        [1, null],
        ['', 1],
        [1, ''],
        ['   ', 1],
        ['NaN', 1],
        ['north', 1],
        [NaN, 1],
        [1, Infinity],
        [-90.01, 0],
        [0, 180.01],
    ])('rejects invalid coordinates %s, %s', (latitude, longitude) => {
        expect(hasValidOndutyCoordinates(latitude, longitude)).toBe(false);
    });

    it('recognizes fresh valid fixes for warning recovery', () => {
        expect(isFreshOndutyLocationUpdate({
            latitude: 0,
            longitude: 0,
            accuracy: 5,
            timestamp: 99000,
        }, 100000)).toBe(true);
    });

    it.each([
        [{ latitude: null, longitude: 1, accuracy: 5, timestamp: 99000 }, 100000],
        [{ latitude: 1, longitude: 1, accuracy: 5, timestamp: null }, 100000],
        [{ latitude: 1, longitude: 1, accuracy: 5, timestamp: '' }, 100000],
        [{ latitude: 1, longitude: 1, accuracy: null, timestamp: 99000 }, 100000],
        [{ latitude: 91, longitude: 1, accuracy: 5, timestamp: 99000 }, 100000],
        [{ latitude: 1, longitude: 1, accuracy: 5, timestamp: 1 }, 200000],
        [{ latitude: 1, longitude: 1, accuracy: 5, timestamp: 110001 }, 100000],
    ])('does not treat invalid or stale fixes as recovery: %j', (location, now) => {
        expect(isFreshOndutyLocationUpdate(location, now)).toBe(false);
    });
});

describe('hasValidOndutyOutCoordinates', () => {
    it.each([
        [0, 0],
        [91, 76],
        [11, 181],
        [null, 1],
        [1, null],
        [undefined, 1],
        [1, undefined],
        ['', 1],
        [1, ''],
        ['   ', 1],
        ['north', 1],
        ['NaN', 1],
        [1, 'NaN'],
        [NaN, 1],
        [1, NaN],
        [Infinity, 1],
        [1, Infinity],
        [1, -Infinity],
    ])('rejects invalid OUT coordinates %s, %s', (latitude, longitude) => {
        expect(hasValidOndutyOutCoordinates(latitude, longitude)).toBe(false);
    });

    it.each([
        [0, 77],
        [11.0168, 76.9558],
        [-90, 180],
        [90, -180],
    ])('accepts valid OUT coordinates %s, %s', (latitude, longitude) => {
        expect(hasValidOndutyOutCoordinates(latitude, longitude)).toBe(true);
    });
});
