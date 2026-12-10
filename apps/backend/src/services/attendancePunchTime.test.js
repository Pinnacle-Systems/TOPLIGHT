import assert from "node:assert/strict";
import test from "node:test";
import { parseManualPunchTime, resolvePunchTime } from "./attendancePunchTime.js";

test("parseManualPunchTime parses 24h and 12h strings and rejects invalid values", () => {
  assert.deepEqual(parseManualPunchTime("09:30"), { ok: true, time: "09:30:00" });
  assert.deepEqual(parseManualPunchTime("9:05:12"), { ok: true, time: "09:05:12" });
  assert.deepEqual(parseManualPunchTime("05:45 PM"), { ok: true, time: "17:45:00" });
  assert.deepEqual(parseManualPunchTime("12:15 AM"), { ok: true, time: "00:15:00" });

  assert.equal(parseManualPunchTime("25:00").ok, false);
  assert.equal(parseManualPunchTime("12:90").ok, false);
  assert.equal(parseManualPunchTime("13:00 PM").ok, false);
  assert.equal(parseManualPunchTime("invalid").ok, false);
});

test("resolvePunchTime ignores manual time when allowManual is false", () => {
  const fixedNow = new Date("2026-12-09T04:00:00.000Z"); // 09:30:00 IST
  const result = resolvePunchTime({
    rawTime: "18:00:00",
    allowManual: false,
    now: fixedNow,
  });

  assert.deepEqual(result, { ok: true, time: "09:30:00" });
});

test("resolvePunchTime accepts valid manual time and falls back to server IST when omitted", () => {
  const fixedNow = new Date("2026-12-09T04:00:00.000Z"); // 09:30:00 IST

  assert.deepEqual(
    resolvePunchTime({ rawTime: "08:45:00", allowManual: true, now: fixedNow }),
    { ok: true, time: "08:45:00" },
  );
  assert.deepEqual(
    resolvePunchTime({ rawTime: undefined, allowManual: true, now: fixedNow }),
    { ok: true, time: "09:30:00" },
  );
});

test("resolvePunchTime blocks punch out earlier than last punch in and handles same-minute sequential punches", () => {
  const earlier = resolvePunchTime({
    rawTime: "09:00:00",
    allowManual: true,
    lastPunch: { inout: 1, atttime: "10:30:00" },
    actionType: "OUT",
  });
  assert.equal(earlier.ok, false);
  assert.equal(earlier.statusCode, 400);
  assert.match(earlier.error, /cannot be earlier than last punch in \(10:30 AM\)/);

  const sameMinute = resolvePunchTime({
    rawTime: "10:30:00",
    allowManual: true,
    lastPunch: { inout: 1, atttime: "10:30:25" },
    actionType: "OUT",
  });
  assert.deepEqual(sameMinute, { ok: true, time: "10:30:26" });
});
