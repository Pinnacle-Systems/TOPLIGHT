import { normalizePrismaLocation } from './prismaFieldMapper.js';
import { validStoredCoordinatePair } from '../services/ondutyLocationValidation.js';
import { parseIstDateTime } from './istDateTime.js';

function getInstantTimestamp(value) {
  if (typeof value === 'number' || typeof value === 'bigint') {
    return Number(value);
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number(value);
  }

  try {
    return parseIstDateTime(value).getTime();
  } catch (error) {
    if (error instanceof RangeError) return Number.NaN;
    throw error;
  }
}

export function mergeLocationHistoryRecords(archivedRecords, databaseRecords, {
  allowedUserIds,
  compCode,
  startOfDay,
  endExclusive,
}) {
  const allowedIds = new Set(allowedUserIds.map(String));
  const normalizedCompCode = String(compCode).trim().toUpperCase();
  const startTime = startOfDay?.getTime();
  const endTime = endExclusive?.getTime();
  const seen = new Set();
  const merged = [];

  for (const record of [...archivedRecords, ...databaseRecords]) {
    const location = normalizePrismaLocation(record);
    const userId = String(location.userId || '');
    const recordCompCode = String(location.compCode || '').trim().toUpperCase();
    const recordedAt = location.createdAt != null
      ? getInstantTimestamp(location.createdAt)
      : getInstantTimestamp(location.timeStamp ?? location.timestamp);
    const hasDateRange = Number.isFinite(startTime) && Number.isFinite(endTime);
    if (
      !allowedIds.has(userId) ||
      recordCompCode !== normalizedCompCode ||
      !location.docId ||
      !validStoredCoordinatePair(location.latitude, location.longitude) ||
      (
        hasDateRange &&
        (!Number.isFinite(recordedAt) || recordedAt < startTime || recordedAt >= endTime)
      )
    ) {
      continue;
    }

    const identity = location.id != null
      ? `id:${String(location.id)}`
      : [
          userId,
          String(location.docId),
          String(location.timeStamp ?? location.timestamp ?? location.createdAt ?? ''),
          String(location.latitude),
          String(location.longitude),
        ].join('|');
    if (seen.has(identity)) continue;
    seen.add(identity);
    merged.push(location);
  }

  return merged;
}

export function sortHistoryPoints(points) {
  const timestamp = (point) => {
    const capturedAt = point.timestamp ?? point.timeStamp;
    if (capturedAt != null) {
      const capturedTimestamp = getInstantTimestamp(capturedAt);
      if (Number.isFinite(capturedTimestamp)) return capturedTimestamp;
    }

    if (point.createdAt == null) return Number.POSITIVE_INFINITY;
    const createdAt = getInstantTimestamp(point.createdAt);
    return Number.isFinite(createdAt) ? createdAt : Number.POSITIVE_INFINITY;
  };

  return [...points].sort((left, right) => timestamp(left) - timestamp(right));
}

function punchLocationLabel(address, location, latitude, longitude) {
  const text = [address, location].find(value => typeof value === 'string' && value.trim());
  if (text) return text.trim();
  if (!validStoredCoordinatePair(latitude, longitude)) return null;
  return `Near ${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}`;
}

export function buildOnDutyPunchLocations(trips) {
  return Object.fromEntries(
    trips
      .filter(trip => trip.docId)
      .map(trip => {
        const outTime = String(trip.outTime ?? '').trim().toLowerCase();
        return [
          String(trip.docId),
          {
            checkInLocation: punchLocationLabel(
              trip.inAddress,
              trip.inLocation,
              trip.inLatitude,
              trip.inLongtiude,
            ),
            checkOutLocation: punchLocationLabel(
              trip.outAddress,
              trip.outLocation,
              trip.outLatitude,
              trip.outLongtiude,
            ),
            isCheckedOut: String(trip.inOut || '').toUpperCase() === 'OUT' ||
              (outTime !== '' && outTime !== 'null' && outTime !== 'undefined'),
          },
        ];
      }),
  );
}
