import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { prisma_Connector } from '../config/prismaConfig.js';
import { requestOndutyOut } from './onDutyService.js';
import { validateOndutyOutLocation } from './ondutyLocationValidation.js';

const originalFindUnique = prisma_Connector.onduty.findUnique;
const originalTransaction = prisma_Connector.$transaction;

afterEach(() => {
  prisma_Connector.onduty.findUnique = originalFindUnique;
  prisma_Connector.$transaction = originalTransaction;
});

test('checkout location accepts numeric and numeric-string coordinates within inclusive limits', () => {
  assert.ok(validateOndutyOutLocation({ out_latitude: 0, out_longtiude: 0 }));
  assert.deepEqual(
    validateOndutyOutLocation({ out_latitude: -90, out_longtiude: 180 }),
    {
      outLatitude: '-90',
      outLongtiude: '180',
      outAddress: null,
      outLocation: null,
    },
  );
  assert.deepEqual(
    validateOndutyOutLocation({ outLatitude: '90', outLongtiude: '-180' }),
    {
      outLatitude: '90',
      outLongtiude: '-180',
      outAddress: null,
      outLocation: null,
    },
  );
});

test('checkout location rejects missing, empty, null, non-numeric and out-of-range coordinates', () => {
  const invalidPairs = [
    [{}, null],
    [{ out_latitude: 1 }, null],
    [{ out_longtiude: 1 }, null],
    [{ out_latitude: null, out_longtiude: 1 }, null],
    [{ out_latitude: '', out_longtiude: 1 }, null],
    [{ out_latitude: '   ', out_longtiude: 1 }, null],
    [{ out_latitude: 'NaN', out_longtiude: 1 }, null],
    [{ out_latitude: 'north', out_longtiude: 1 }, null],
    [{ out_latitude: 91, out_longtiude: 1 }, null],
    [{ out_latitude: 1, out_longtiude: -181 }, null],
    [{ out_latitude: Infinity, out_longtiude: 1 }, null],
  ];

  for (const [coordinates, expected] of invalidPairs) {
    assert.equal(validateOndutyOutLocation(coordinates), expected);
  }
});

test('checkout API rejects invalid coordinates before reading or writing a record', async () => {
  let reads = 0;
  let transactions = 0;
  prisma_Connector.onduty.findUnique = async () => {
    reads += 1;
    return { docId: 'PSS/OND-1', idCard: 'EMP-1', compCode: 'PSS', inOut: 'IN' };
  };
  prisma_Connector.$transaction = async () => {
    transactions += 1;
    throw new Error('transaction should not be reached');
  };

  const response = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await requestOndutyOut({
    headers: { compcode: 'PSS', idcard: 'EMP-1' },
    body: { docid: 'PSS/OND-1', out_latitude: null, out_longtiude: '' },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /latitude and longitude are required/i);
  assert.equal(reads, 0);
  assert.equal(transactions, 0);
});
