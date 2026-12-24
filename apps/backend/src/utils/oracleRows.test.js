import test from 'node:test';
import assert from 'node:assert/strict';
import { mapOracleRows } from './oracleRows.js';

test('mapOracleRows maps rows using metaData column names', () => {
  const result = {
    metaData: [{ name: 'IDCARD' }, { name: 'FNAME' }, { name: 'COMPCODE' }],
    rows: [
      ['100003', 'ARAVIND', 'TLT'],
      ['100004', 'RAJU', 'PSS'],
    ],
  };

  assert.deepEqual(mapOracleRows(result), [
    { IDCARD: '100003', FNAME: 'ARAVIND', COMPCODE: 'TLT' },
    { IDCARD: '100004', FNAME: 'RAJU', COMPCODE: 'PSS' },
  ]);
});

test('mapOracleRows returns empty array for empty or missing result fields', () => {
  assert.deepEqual(mapOracleRows(null), []);
  assert.deepEqual(mapOracleRows(undefined), []);
  assert.deepEqual(mapOracleRows({}), []);
  assert.deepEqual(mapOracleRows({ rows: [], metaData: [{ name: 'ID' }] }), []);
  assert.deepEqual(mapOracleRows({ rows: [['1']], metaData: null }), []);
});
