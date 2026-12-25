import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOnDutyPunchLocations,
  mergeLocationHistoryRecords,
  sortHistoryPoints,
} from './locationHistoryUtils.js';

test('mergeLocationHistoryRecords maps archived fields and removes DB duplicates', () => {
  const archived = [{
    id: 12,
    user_id: 'EMP1',
    comp_code: 'TLT',
    doc_id: 'TRIP1',
    latitude: 13.08,
    longitude: 80.27,
    time_stamp: '1796900000000',
    created_at: '2026-12-10T03:00:00.000Z',
  }];
  const database = [{
    id: 12,
    userId: 'EMP1',
    compCode: 'TLT',
    docId: 'TRIP1',
    latitude: 13.08,
    longitude: 80.27,
    timeStamp: 1796900000000,
    createdAt: new Date('2026-12-10T03:00:00.000Z'),
  }];

  const records = mergeLocationHistoryRecords(archived, database, {
    allowedUserIds: ['EMP1'],
    compCode: 'tlt',
  });

  assert.equal(records.length, 1);
  assert.equal(records[0].userId, 'EMP1');
  assert.equal(records[0].docId, 'TRIP1');
  assert.equal(records[0].timeStamp, '1796900000000');
});

test('mergeLocationHistoryRecords excludes other employees and companies', () => {
  const records = mergeLocationHistoryRecords([
    {
      id: 1, user_id: 'EMP1', comp_code: 'TLT', doc_id: 'TRIP1',
      latitude: 13, longitude: 80,
    },
    {
      id: 2, user_id: 'EMP2', comp_code: 'TLT', doc_id: 'TRIP2',
      latitude: 13, longitude: 80,
    },
    {
      id: 3, user_id: 'EMP3', comp_code: 'TLT', doc_id: 'TRIP3',
      latitude: 13, longitude: 80,
    },
    {
      id: 4, user_id: 'EMP1', comp_code: 'OTHER', doc_id: 'TRIP4',
      latitude: 13, longitude: 80,
    },
  ], [], { allowedUserIds: ['EMP1', 'EMP2'], compCode: 'TLT' });

  assert.deepEqual(records.map(record => record.id), [1, 2]);
});

test('mergeLocationHistoryRecords returns normalized MySQL-only points when archive is absent', () => {
  const records = mergeLocationHistoryRecords([], [{
    id: 7,
    userId: 'EMP1',
    compCode: 'TLT',
    docId: 'TRIP7',
    latitude: 13.08,
    longitude: 80.27,
    timeStamp: 1796900000000,
  }], { allowedUserIds: ['EMP1'], compCode: 'TLT' });

  assert.equal(records.length, 1);
  assert.equal(records[0].docId, 'TRIP7');
});

test('mergeLocationHistoryRecords filters archive rows by the selected IST day', () => {
  const range = {
    startOfDay: new Date('2026-12-09T18:30:00.000Z'),
    endExclusive: new Date('2026-12-10T18:30:00.000Z'),
  };
  const records = mergeLocationHistoryRecords([
    {
      id: 1, user_id: 'EMP1', comp_code: 'TLT', doc_id: 'TRIP1',
      latitude: 13, longitude: 80, created_at: '2026-12-09T18:29:59.999Z',
    },
    {
      id: 2, user_id: 'EMP1', comp_code: 'TLT', doc_id: 'TRIP1',
      latitude: 13, longitude: 80, created_at: '2026-12-09T18:30:00.000Z',
    },
    {
      id: 3, user_id: 'EMP1', comp_code: 'TLT', doc_id: 'TRIP1',
      latitude: 13, longitude: 80, created_at: '2026-12-10T18:29:59.999Z',
    },
    {
      id: 4, user_id: 'EMP1', comp_code: 'TLT', doc_id: 'TRIP1',
      latitude: 13, longitude: 80, created_at: '2026-12-10T18:30:00.000Z',
    },
  ], [], {
    allowedUserIds: ['EMP1'],
    compCode: 'TLT',
    ...range,
  });

  assert.deepEqual(records.map(record => record.id), [2, 3]);
});

test('mergeLocationHistoryRecords interprets timezone-less archive timestamps as IST', () => {
  const records = mergeLocationHistoryRecords([{
    id: 5,
    user_id: 'EMP1',
    comp_code: 'TLT',
    doc_id: 'TRIP1',
    latitude: 13,
    longitude: 80,
    created_at: '2026-12-10 23:45:00',
  }], [], {
    allowedUserIds: ['EMP1'],
    compCode: 'TLT',
    startOfDay: new Date('2026-12-09T18:30:00.000Z'),
    endExclusive: new Date('2026-12-10T18:30:00.000Z'),
  });

  assert.deepEqual(records.map(record => record.id), [5]);
});

test('sortHistoryPoints orders points chronologically without mutating input', () => {
  const later = { timestamp: 200 };
  const earlier = { timestamp: 100 };
  const points = [later, earlier];

  assert.deepEqual(sortHistoryPoints(points), [earlier, later]);
  assert.deepEqual(points, [later, earlier]);
});

test('sortHistoryPoints interprets timezone-less timestamp strings as IST', () => {
  const points = [
    { createdAt: '2026-12-25T00:15:00' },
    { createdAt: '2026-12-24T23:45:00' },
  ];

  assert.deepEqual(sortHistoryPoints(points), [points[1], points[0]]);
});

test('buildOnDutyPunchLocations exposes check-in and check-out locations separately', () => {
  assert.deepEqual(buildOnDutyPunchLocations([{
    docId: 'TRIP1',
    inAddress: 'Check-in address',
    inLocation: 'Check-in label',
    outAddress: 'Check-out address',
    outLocation: 'Check-out label',
    inOut: 'OUT',
    outTime: '15:25:00',
  }]), {
    TRIP1: {
      checkInLocation: 'Check-in address',
      checkOutLocation: 'Check-out address',
      isCheckedOut: true,
    },
  });
});

test('buildOnDutyPunchLocations falls back to coordinates when an address is absent', () => {
  assert.deepEqual(buildOnDutyPunchLocations([{
    docId: 'TRIP2',
    inLatitude: 11.0168,
    inLongtiude: 76.9558,
    outLatitude: 0,
    outLongtiude: 77,
  }]), {
    TRIP2: {
      checkInLocation: 'Near 11.0168, 76.9558',
      checkOutLocation: 'Near 0.0000, 77.0000',
      isCheckedOut: false,
    },
  });
});
