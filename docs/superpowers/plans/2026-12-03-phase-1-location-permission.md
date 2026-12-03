# Phase 1 Location Permission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove all Attendance location dependencies and add a reusable, non-blocking first-launch Android foreground-location permission flow.

**Architecture:** A centralized permission module maps Android fine/coarse permission state and serializes requests without acquiring location. App startup invokes a once-per-install coordinator only while active and after interactions. Attendance uses location-free payload builders, while the backend derives fixed Oracle source markers.

**Tech Stack:** React Native 0.87, `PermissionsAndroid`, `AppState`, `InteractionManager`, AsyncStorage, Jest, Node test runner, Express/Oracle service code.

**Spec:** `docs/superpowers/specs/2026-12-03-phase-1-location-permission-design.md`

## Global Constraints

- Work only on `LocationFetchRewrite`; do not create another branch.
- Implement Phase 1 only; do not change OnDuty acquisition/submission or background tracking.
- Preserve all pre-existing uncommitted changes and temporary debug logs.
- Do not access production systems, change schemas, upgrade dependencies, merge, deploy, or stage unrelated work.
- Never acquire GPS coordinates, reverse geocode, or start tracking during initial permission flow.

## Review Focus

- Concurrent startup/OnDuty permission calls must produce one Android dialog.
- Approximate-only grants must not be reported as precise.
- Storage write failure must not cause a native prompt that can repeat on every launch.
- Legacy Attendance location fields must not override Oracle IPADD.
- Delegated Attendance punches must retain their distinct HOD/Admin source marker.

---

### Task 1: Foreground Permission Utility and First-Launch Coordinator

**Files:**
- Create: `apps/frontend/src/components/Utils/ForegroundLocationPermission.js`
- Create: `apps/frontend/src/components/Utils/__tests__/ForegroundLocationPermission.test.js`
- Modify: `apps/frontend/App.jsx`
- Create: `apps/frontend/jest.config.js`

**Interfaces:**
- Produces: `checkForegroundLocationPermission()`, `requestForegroundLocationPermission()`, `requestInitialForegroundLocationPermission()`, and `LOCATION_PERMISSION_LEVEL` values `precise`, `approximate`, `denied`, `blocked`, `unavailable`.
- Consumes: Android `PermissionsAndroid`, `Platform`, AsyncStorage, and App active/ready lifecycle.

- [ ] Write tests for fine/coarse status mapping, denial, blocked result, serialized concurrent requests, existing grants, one-time startup attempt, storage failures, and request exceptions.
- [ ] Run Jest and verify failures occur because the permission module does not exist.
- [ ] Implement the minimal permission and initial-attempt APIs without importing or calling location acquisition code.
- [ ] Run Jest and verify all permission tests pass.
- [ ] Integrate the initial flow into `App.jsx` behind active AppState and `InteractionManager.runAfterInteractions`, without awaiting it in render/authentication paths.

### Task 2: Attendance Frontend Location Removal

**Files:**
- Create: `apps/frontend/src/screens/attendance/attendancePunchPayload.js`
- Create: `apps/frontend/src/screens/attendance/__tests__/attendancePunchPayload.test.js`
- Modify: `apps/frontend/src/screens/attendance/AttendanceScreen.jsx`
- Modify: `apps/frontend/src/screens/attendance/EmployeeAttendanceList.jsx`

**Interfaces:**
- Produces: `buildSelfAttendancePunchPayload(user)` and `buildEmployeeAttendancePunchPayload({ idcard, compcode, empname })`, neither containing location-shaped keys.
- Consumes: Existing RTK Attendance punch mutations.

- [ ] Write tests proving self and delegated payloads contain required business fields and omit latitude, longitude, location, and address.
- [ ] Run Jest and verify failures occur because the payload builders do not exist.
- [ ] Implement payload builders and use them in both Attendance punch flows.
- [ ] Remove Attendance watcher/geocoder/acquisition state, effects, UI, loading/error copy, imports, and styles while retaining the pre-existing temporary debug log.
- [ ] Run payload and permission tests and verify they pass.

### Task 3: Backend Oracle Attendance Marker

**Files:**
- Create: `apps/backend/src/services/attendanceSourceMarker.js`
- Create: `apps/backend/src/services/attendanceSourceMarker.test.js`
- Modify: `apps/backend/src/services/attendanceService.js`

**Interfaces:**
- Produces: `getAttendanceSourceMarker({ delegated, manual })` returning `Captured via Mobile` or `By HOD/Admin`.
- Consumes: Delegation result from `resolvePunchTarget` and legacy request bodies whose extra fields are ignored.

- [ ] Write Node tests proving self, delegated, and manual marker behavior and that caller-supplied location input is not part of the interface.
- [ ] Run Node tests and verify failure occurs because the marker module does not exist.
- [ ] Implement marker derivation and pass the derived IPADD value into `insertPunchRow`; stop destructuring location/coordinates from Attendance bodies.
- [ ] Run backend marker tests and verify they pass.

### Task 4: Phase 1 Verification and Report Evidence

**Files:**
- Modify only related test/docs files if verification finds a Phase 1 defect.

**Interfaces:**
- Consumes: Tasks 1-3 outputs.
- Produces: automated, source-level, build, emulator, and unverified physical-device evidence for the Phase 1 report.

- [ ] Run focused frontend/backend tests, case-sensitive import audit, and `git diff --check`.
- [ ] Build the Android release and record the exact result; do not misreport the known Hermes environment failure if it recurs.
- [ ] Detect an authorized emulator without clearing a physical device; run fresh-install/permission scenarios only when safely identifiable.
- [ ] Audit Attendance and startup code for prohibited acquisition/geocoding/tracking calls and audit Attendance payload/API/backend fields.
- [ ] Review the final diff against Phase 1 requirements and confirm unrelated dirty-tree changes remain unstaged.

