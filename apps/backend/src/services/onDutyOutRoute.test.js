import test from 'node:test';
import assert from 'node:assert/strict';
import { requestOndutyOut } from './onDutyService.js';

test('OnDuty OUT route rejects a zero coordinate pair before persistence', async () => {
  const response = {
    statusCode: 200,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return body;
    },
  };

  await requestOndutyOut({
    headers: { compcode: 'TLT', idcard: 'employee-id' },
    body: {
      docid: 'TLT/OND-001000',
      out_latitude: '0.000',
      out_longtiude: '-0',
      location_accuracy: '5',
      location_timestamp: String(Date.now()),
    },
  }, response);

  assert.equal(response.statusCode, 400);
  assert.match(response.body.message, /valid, fresh GPS fix/i);
});
