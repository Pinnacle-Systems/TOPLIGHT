import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateOndutyInLocation,
  validateOndutyOutLocation,
} from './ondutyLocationValidation.js';

const now = 1_800_000_000_000;
const coordinates = { latitude: '12.34567', longitude: '77.12345' };

function validBody(address) {
  return {
    in_latitude: coordinates.latitude,
    in_longtiude: coordinates.longitude,
    location_accuracy: '25',
    location_timestamp: String(now - 1000),
    in_address: address,
    in_location: address,
  };
}

test('accepts the coordinate fallback only when it matches the fresh fix', () => {
  const fallback = 'Near 12.3457, 77.1235';
  assert.deepEqual(validateOndutyInLocation(validBody(fallback), now), {
    inLatitude: coordinates.latitude,
    inLongtiude: coordinates.longitude,
    inAddress: fallback,
    inLocation: fallback,
  });

  assert.equal(validateOndutyInLocation(validBody('Near 12.3457, 77.1236'), now), null);
});

test('continues to reject unresolved location placeholders', () => {
  assert.equal(validateOndutyInLocation(validBody('Location unavailable'), now), null);
});

function validOutBody(latitude, longitude) {
  return {
    out_latitude: latitude,
    out_longtiude: longitude,
    location_accuracy: '25',
    location_timestamp: String(now - 1000),
  };
}

test('rejects numeric zero pairs for OnDuty OUT while accepting zero in only one coordinate', () => {
  for (const [latitude, longitude] of [
    [0, 0],
    ['0.0', '-0'],
    ['+0e0', '0.000'],
  ]) {
    assert.equal(validateOndutyOutLocation(validOutBody(latitude, longitude), now), null);
  }

  assert.deepEqual(validateOndutyOutLocation(validOutBody(0, 77), now), {
    outLatitude: '0',
    outLongtiude: '77',
    outAddress: null,
    outLocation: null,
  });
  assert.deepEqual(validateOndutyOutLocation(validOutBody(11.0168, 76.9558), now), {
    outLatitude: '11.0168',
    outLongtiude: '76.9558',
    outAddress: null,
    outLocation: null,
  });
});

test('rejects out-of-range and non-numeric OnDuty OUT coordinates', () => {
  for (const [latitude, longitude] of [
    [91, 76],
    [11, 181],
    [null, 77],
    [undefined, 77],
    [11, null],
    [11, undefined],
    ['', 77],
    [11, ''],
    ['   ', 77],
    [11, '   '],
    ['not-a-number', 77],
    [11, 'not-a-number'],
    ['NaN', 77],
    [11, 'NaN'],
    ['Infinity', 77],
    [11, 'Infinity'],
    ['-Infinity', 77],
    [11, '-Infinity'],
    [NaN, 77],
    [11, NaN],
    [Infinity, 77],
    [11, Infinity],
    [11, -Infinity],
  ]) {
    assert.equal(
      validateOndutyOutLocation(validOutBody(latitude, longitude), now),
      null,
      `expected (${String(latitude)}, ${String(longitude)}) to be rejected`,
    );
  }
});

test('requires an accurate, fresh server-validated fix for OnDuty OUT', () => {
  const body = validOutBody(11.0168, 76.9558);
  assert.equal(validateOndutyOutLocation({ ...body, location_accuracy: undefined }, now), null);
  assert.equal(validateOndutyOutLocation({ ...body, location_accuracy: '100.1' }, now), null);
  assert.equal(validateOndutyOutLocation({ ...body, location_timestamp: undefined }, now), null);
  assert.equal(validateOndutyOutLocation({ ...body, location_timestamp: String(now - 120001) }, now), null);
  assert.equal(validateOndutyOutLocation({ ...body, location_timestamp: String(now + 10001) }, now), null);
  assert.deepEqual(validateOndutyOutLocation(body, now), {
    outLatitude: '11.0168',
    outLongtiude: '76.9558',
    outAddress: null,
    outLocation: null,
  });
});
