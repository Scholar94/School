# ScholarSuite — final implementation and verification status

Date: 27 November 2026

## Work completed in this pass

- Hardened the Google Apps Script membership check: a missing `active` field is no longer treated as an active membership. Membership must explicitly be `active: true`.
- Reworked Firestore rules to separate administrator, teacher, finance, student and parent access; introduced class-assignment checks for teacher access to student academic records; restricted question-bank reads to staff; and kept audit logs append-only.
- Added validated JSON local-backup restore. The user must confirm replacement; malformed or incomplete backups are rejected. Restore is explicitly local-only and never silently overwrites Firestore.
- Added a school-administrator-only Firestore data export action. It requires Firebase sign-in and active membership and downloads the collections readable by the account.
- Updated the manual backup/restore documentation and release blockers.

## Checks actually performed

- `node --check app.js` — PASS.
- `node --check firebase-adapter.js` — PASS.
- `node --check` on the Google Apps Script source via stdin — PASS.
- Attempted Chromium/Playwright navigation against a local HTTP server. Browser navigation was blocked by the execution environment (`ERR_BLOCKED_BY_ADMINISTRATOR`), so this pass did not produce a valid end-to-end browser test. No browser pass is claimed.

## Not possible to complete or verify without owner infrastructure

1. Firebase project creation/configuration and Authentication provider activation.
2. Provisioning the first school owner and membership document.
3. Deploying Firestore rules/indexes to the real project and testing them in the Firebase Emulator or live project.
4. Deploying Apps Script as an owner-authorised Web App, setting Script Properties and approving Drive scopes.
5. Testing actual Drive uploads, file permissions, quota handling and school-folder isolation.
6. Live multi-device synchronisation and production user/parent/student identity linking.
7. Scheduled, managed Firestore backups and point-in-time restoration. Firebase's managed scheduled export is not available as a no-cost Spark-only feature; it generally requires Google Cloud billing, a Cloud Storage bucket and a scheduled backend. Do not represent the local JSON export as an automated Firestore backup.
8. Production subscription billing, reseller payouts and commission settlement. The app has no payment processor configured; payment settlement requires a provider and account.
9. Production-grade audit coverage for every mutation and end-to-end security tests across all roles.

## Release decision

**NOT PRODUCTION READY.** The deliverable is a development build with local-preview workflows and integration code. Do not load real student, health, safeguarding or financial records or resell as a production-ready hosted service until the blockers above are completed and independently tested.

## Backup semantics

- Local JSON backup: browser-local records only.
- Firestore export action: reads collections available to the signed-in role and downloads a JSON export; it is not a point-in-time database export and does not include data the role cannot read.
- Local restore: replaces the current browser's local dataset after schema validation and confirmation.
- There is intentionally no one-click destructive Firestore restore. A safe restore needs a tested import process, explicit school-owner authorisation, conflict policy, dry-run, backup-before-restore and a verified rollback path.