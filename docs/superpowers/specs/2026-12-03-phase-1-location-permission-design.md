# Phase 1 Location Permission and Attendance Cleanup Design

## Intent

Make Attendance completely independent of location while requesting Android foreground location permission once during the first ready/active application launch. The permission mechanism must be reusable by OnDuty in Phase 2 without coupling permission checks to GPS acquisition.

## Scope

- Add a centralized `PermissionsAndroid` foreground-location permission utility.
- Add a non-blocking first-launch prompt orchestrator using AsyncStorage only as the initial-attempt sentinel.
- Remove location acquisition, watching, geocoding, display, errors, and payload data from self and delegated Attendance punches.
- Derive Oracle Attendance source markers on the backend and ignore legacy location payload fields.
- Preserve OnDuty behavior, shared location acquisition utilities, background tracking, schemas, dependencies, and unrelated dirty-tree changes.

## Approach

The selected approach separates permission status/request operations from all location acquisition. Fine and coarse permission are checked independently; request results map to `precise`, `approximate`, `denied`, or `blocked`, with one shared in-flight request preventing overlapping Android dialogs. The initial-launch coordinator checks the OS first, consults and writes the AsyncStorage attempt sentinel before requesting, and silently returns on storage or permission exceptions.

Attendance submits identity/business fields only. A small payload builder makes that contract directly testable. The backend derives `Captured via Mobile` for self-service punches and `By HOD/Admin` for delegated/manual punches; latitude, longitude, address, and legacy `location` fields from older clients remain tolerated but ignored. Repository tracing found only the two mobile Attendance callers and the Express Attendance routes; no other in-repository consumer supplies meaningful IPADD content.

## Alternatives Considered

- Reuse `CustomLocation.js` directly: rejected because it mixes permission requests with GPS acquisition paths and risks startup location access.
- Implement permission flow in native Kotlin: rejected because `PermissionsAndroid` already provides the required foreground runtime mechanism and OnDuty is JavaScript-driven.
- Continue accepting client `location` as IPADD: rejected because it preserves location-shaped payload processing and lets clients override the legacy transaction marker.

## Constraints and Risks

- Android runtime permission status cannot reliably distinguish a prior permanent denial from a first denial using `check()` alone; the request result supplies `never_ask_again`/blocked status for the active request. Phase 2 will use that result for Settings behavior.
- Existing/external consumers not present in the repository cannot be runtime-confirmed without prohibited production access. The endpoint remains backward-compatible at the HTTP layer by accepting and ignoring extra fields.
- Fresh-install, denial, and GPS-disabled behavior require emulator or authorized physical-device evidence; unavailable cases will be marked unverified.

