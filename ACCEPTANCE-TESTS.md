# Acceptance tests

## Static checks performed
- JavaScript syntax check: app.js — pass.
- JavaScript syntax check: firebase-adapter.js — pass.
- Google Apps Script JavaScript syntax check — pass.

## Browser checks
- Playwright/Chromium launch was attempted against a local HTTP server.
- Navigation was blocked by the runtime (ERR_BLOCKED_BY_ADMINISTRATOR).
- Therefore no browser workflow is marked as passed in this verification pass.

## Required before release
- Test all role-based workflows in Firebase Emulator Suite.
- Test cross-tenant read/write attempts for every collection.
- Test students cannot read question answer keys or other students' data.
- Test parents can only read linked children.
- Test teacher assigned-class restrictions and locked score behaviour.
- Test append-only audit log behaviour.
- Test Drive upload with valid and invalid Firebase tokens, inactive membership, disallowed roles, MIME types and oversized files.
- Test mobile PWA installation on real Android and iOS devices.
- Run backup/restore drills against a disposable staging project.
- Record browser version, test data, evidence, and pass/fail outcomes.