// Android captures one fresh fix per punch. Server allows extra time for photo
// upload and modest client clock skew; it never looks up an older tracking fix.
export const ONDUTY_LOCATION_POLICY = Object.freeze({
  maxAccuracyMetres: 100,
  maxUploadFixAgeMs: 120000,
  maxFutureClockSkewMs: 10000,
});

export const ONDUTY_LOCATION_ERROR = 'Could not fetch location. Onduty is not saved.';

function finiteNumber(value) {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) return null;
    value = Number(trimmed);
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function validCoordinatePair(latitude, longitude) {
  return Number.isFinite(latitude) && Number.isFinite(longitude) &&
    latitude >= -90 && latitude <= 90 &&
    longitude >= -180 && longitude <= 180 &&
    !(latitude === 0 && longitude === 0);
}

export function validLocationAddress(value) {
  if (typeof value !== 'string') return false;
  const address = value.trim();
  if (!address || !/[\p{L}]/u.test(address)) return false;
  if (/^(unknown(?: location)?|location unavailable|location disabled|location permission not granted|location retrieved on submission|gps coordinates ready|captured via mobile|null|undefined|n\/a|not available)$/i.test(address)) return false;
  return !/^near\s+[-+]?\d+(?:\.\d+)?\s*,\s*[-+]?\d+(?:\.\d+)?$/i.test(address);
}

function matchesCoordinateFallback(value, latitude, longitude) {
  if (typeof value !== 'string') return false;
  const match = /^near\s+([-+]?(?:\d+(?:\.\d*)?|\.\d+))\s*,\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+))$/i.exec(value.trim());
  if (!match) return false;

  const roundingTolerance = 0.000051;
  return Math.abs(Number(match[1]) - latitude) <= roundingTolerance &&
    Math.abs(Number(match[2]) - longitude) <= roundingTolerance;
}

// The old API uses snake_case; canonicalize accepted aliases before persistence.
// When both aliases exist and conflict, reject the request rather than choosing
// an unchecked value that buildPrismaData may prioritize.
function readNumberAlias(primary, alternate) {
  if (primary == null) return finiteNumber(alternate);
  const first = finiteNumber(primary);
  if (alternate != null && (first === null || first !== finiteNumber(alternate))) return null;
  return first;
}

export function validateOndutyInLocation(body, now = Date.now()) {
  if (!body || typeof body !== 'object') return null;

  const latitude = readNumberAlias(body.in_latitude, body.inLatitude);
  const longitude = readNumberAlias(body.in_longtiude, body.inLongtiude);
  const accuracy = finiteNumber(body.location_accuracy);
  const timestamp = finiteNumber(body.location_timestamp);
  const address = body.in_address ?? body.inAddress;

  if (!validCoordinatePair(latitude, longitude) ||
      accuracy === null || accuracy < 0 || accuracy > ONDUTY_LOCATION_POLICY.maxAccuracyMetres ||
      timestamp === null || !Number.isSafeInteger(timestamp) || timestamp <= 0 ||
      timestamp > now + ONDUTY_LOCATION_POLICY.maxFutureClockSkewMs ||
      now - timestamp > ONDUTY_LOCATION_POLICY.maxUploadFixAgeMs ||
      (!validLocationAddress(address) && !matchesCoordinateFallback(address, latitude, longitude))) return null;

  const fullAddress = address.trim();
  // All supplied address aliases must agree with the resolved address.
  for (const alias of [body.in_address, body.inAddress, body.in_location, body.inLocation]) {
    if (alias != null && (typeof alias !== 'string' || alias.trim() !== fullAddress)) return null;
  }

  return {
    inLatitude: String(latitude),
    inLongtiude: String(longitude),
    inAddress: fullAddress,
    // Prisma MySQL's default String column is VARCHAR(191); the full address
    // is preserved in the existing Text field and the legacy label is bounded.
    inLocation: Array.from(fullAddress).slice(0, 191).join(''),
  };
}

export function validateOndutyOutLocation(body, now = Date.now()) {
  if (!body || typeof body !== 'object') return null;

  const latitude = readNumberAlias(body.out_latitude, body.outLatitude);
  const longitude = readNumberAlias(body.out_longtiude, body.outLongtiude);
  const accuracy = finiteNumber(body.location_accuracy);
  const timestamp = finiteNumber(body.location_timestamp);
  if (!validCoordinatePair(latitude, longitude) ||
      accuracy === null || accuracy < 0 || accuracy > ONDUTY_LOCATION_POLICY.maxAccuracyMetres ||
      timestamp === null || !Number.isSafeInteger(timestamp) || timestamp <= 0 ||
      timestamp > now + ONDUTY_LOCATION_POLICY.maxFutureClockSkewMs ||
      now - timestamp > ONDUTY_LOCATION_POLICY.maxUploadFixAgeMs) return null;

  const address = [body.out_address, body.outAddress, body.out_location, body.outLocation]
    .find(validLocationAddress);
  const fullAddress = address ? address.trim() : null;

  return {
    outLatitude: String(latitude),
    outLongtiude: String(longitude),
    outAddress: fullAddress,
    outLocation: fullAddress ? Array.from(fullAddress).slice(0, 191).join('') : null,
  };
}

// For historical map points, null/empty values must never become zero via Number(null).
export function validStoredCoordinatePair(latitude, longitude) {
  return validCoordinatePair(finiteNumber(latitude), finiteNumber(longitude));
}

// Reached may include a legacy OUT location; preserve it only when the
// coordinate pair and resolved address are valid.
export function readOptionalOndutyOutLocation(body) {
  const latitude = readNumberAlias(body.out_latitude, body.outLatitude);
  const longitude = readNumberAlias(body.out_longtiude, body.outLongtiude);
  if (!validCoordinatePair(latitude, longitude)) return null;

  const address = [body.out_address, body.outAddress, body.out_location, body.outLocation]
    .find(validLocationAddress);
  if (!address) return null;
  const fullAddress = address.trim();
  
  return {
    outLatitude: String(latitude),
    outLongtiude: String(longitude),
    outAddress: fullAddress,
    outLocation: Array.from(fullAddress).slice(0, 191).join(''),
  };
}
