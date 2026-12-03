# ScholarSuite — Development continuation report

Date: 30 November 2026

## Changes completed in this development pass

### Automated backups and restoration
- Added a script lock so overlapping scheduled backup executions do not run concurrently.
- Added per-school failure isolation: one failed tenant no longer prevents later allow-listed tenants from being processed.
- Added record-count and SHA-256 integrity metadata to scheduled JSON exports.
- Added restore-time record-count and digest validation before any Firestore writes.
- Added an optional retention job controlled by `BACKUP_RETENTION_DAYS`; deletion is disabled by default (`0`).
- Kept restoration merge-only; no automatic document deletion is performed.
- Fixed browser restore compatibility for schema v1 and v2, including the `lessonNotes` key used by scheduled Firestore exports.

### Reseller and subscription safeguards
- Hardened commission arithmetic with BigInt integer calculations and a safe-range check.
- Preserved pending-verification payment submissions and client-side read-only subscription status.
- Did not invent payment-gateway activation, reseller approval, payout, or settlement functionality. Those actions must be performed by a trusted server-side verifier/operator.

### Cross-device synchronisation
- Fixed initial cloud loading so every mapped collection is initialised as an empty array before cloud records are read. Empty cloud collections now clear local demo seed data rather than leaving stale demo records in a real school's workspace.
- Updated Firestore fallback read rules so authorised school admins can read the question collection needed by the admin sync listener.
- Kept full-school real-time listeners limited to owner, school admin and principal roles.
- Explicitly documented that teacher, student and parent role-specific initial loaders/listeners are not yet enabled.

## Verification performed
- `node --check`: `app.js`, `firebase-adapter.js`, `cloud-services.js`, `sw.js` — passed.
- Apps Script source syntax checked by copying `.gs` sources to temporary `.js` files and running `node --check` — passed.
- JSON parse checks: `appsscript.json`, `firestore.indexes.json`, `manifest.webmanifest` — passed.
- Static assertions: schema compatibility, digest and retention hooks, empty-tenant cache clearing, and admin question read rule — passed.
- Commission calculation test cases: ₦1,000.00 equivalent minor units at 10% = correct; large integer calculation and invalid input checks — passed.

## Not verified / still required before production
- No live Firebase project or Google Drive folder was connected, so scheduled triggers, OAuth/IAM, backup creation, restore, and two-device sync were not live-tested.
- Firestore rules were syntax-reviewed but not run through the Firebase Emulator rules test suite.
- Payment gateway webhooks, reseller identity approval, attribution, reversals, commission settlement and payouts remain unimplemented/unconfigured.
- Concurrent edit handling remains last-write-wins; high-risk marks, payment and examination records need revision/conflict controls.
- Teacher/student/parent sync requires narrowly constrained queries and matching rule tests.
- Apps Script and Google Drive quotas apply; zero-cost unlimited operation cannot be guaranteed.

This report distinguishes code-level checks from external integration tests. The package is an improved development build, not a claim of production certification.