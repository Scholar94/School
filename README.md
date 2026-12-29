# ScholarSuite Education ERP (v0.9.0)

ScholarSuite is an offline-capable, multi-tenant Education ERP built with dependency-free ES modules (`app/`, `core/`), Firebase Authentication & Firestore REST API, and an owner-hosted Google Apps Script Drive gateway (`google-apps-script/Code.gs`). Read `KNOWN-LIMITATIONS.md`, `SECURITY-AND-LIMITATIONS.md`, and `TESTING-REPORT.md` before deploying to production.

## Modules & Capabilities
- **Authentication & Multi-School Onboarding**: email verification, password policy, password reset, pending school registration, owner approval, staff/student/parent invitations, single-use parent link codes (`PAR-*`).
- **Centralized Google Drive Storage (`app/upload.js` + `google-apps-script/Code.gs`)**: zero Google OAuth prompts for school users; Firebase ID token verification; structured `SCHOOLS/{schoolId}/...` hierarchy across school logo, student/teacher photos, lesson notes, homework, student submissions, CBT diagrams & exam reference materials, financial documents, results, certificates, and Documents vault; drag-and-drop, progress/cancel/retry, SHA-256 deduplication, inline modal preview (images & PDF), metadata editing, protected blob caching, and automatic `local-fallback` storage in IndexedDB when Drive quota/rate limits hit.
- **Academics & Assessment**: session/term calendars, classes with arms/streams & capacities, subjects & codes, departments, teaching allocations, teacher-scoped score entry with immutable component keys, bulk CSV import/export, audited result locking/reopening, compiled class & subject positions, term progression, and printable report cards with Drive photos & logos.
- **CBT & Homework**: question bank (MCQ, true/false, fill, short answer, matching, essay, diagram uploads, edit/delete, search/filter, approval workflow), practice quizzes, exam reference materials, autosave, focus-loss logging, detailed student answer inspection in marking, analytics, and homework worksheets + student Drive submissions.
- **Operations & Portals**: finance (fee structures, bulk & individual billing with instalments, scholarships, verified payments, receipts, expenses, financial report CSV/print, financial Drive docs), attendance (registers, QR ID cards & revocation, camera/scanner check-in, visitor log, history CSV reports), library (catalog, copies, `borrowerUid`-linked loans, fines), notices & parent-school messaging, clash-checked class & teacher timetables, client-side analytics + term comparison, backups/two-person merge restore & audit logs, platform owner management & reseller tracking.

## Architecture
- `index.html`, `styles.css`, `app/` (`api.js`, `main.js`, `state.js`, `upload.js`, `offline.js`, `idb.js`, `views*.js`), `core/` (pure domain logic), `server.js` (Express static host on port 3000 with `/health` and SPA fallback).
- `firestore.rules`, `firestore.indexes.json`, `google-apps-script/` (`Code.gs`, `BackupScheduler.gs`), `docs/`, `templates/`.

## Run locally
1. Copy `firebase-config.example.js` to `firebase-config.js` with your Firebase web configuration (or keep the configured project settings) and set `driveUploadUrl` to your deployed Apps Script `/exec` URL. In Apps Script Script Properties, set `ALLOWED_PARENT_ORIGINS` to the exact HTTPS origin(s) of this app (comma-separated; no paths or wildcards), otherwise the gateway intentionally refuses to send a response.
2. Deploy rules and indexes: `firebase deploy --only firestore:rules,firestore:indexes`.
3. Create `platformOwners/{your-uid}` in Firestore.
4. Start the server: `npm install && npm start` (runs on port `3000`).

## Tests
- `npm test` — Node unit tests covering permissions, tenancy, finance, CBT, QR, storage hierarchy, report cards, and timetable clashes.
- `npm run test:e2e` — Browser suite against `tests/fake-firebase.mjs` (local stand-in, not live Firebase).
- `npm run test:rules` — Firestore rules emulator tests (requires Java + Firebase Emulator Suite).

Deployment: `docs/DEPLOYMENT-GITHUB-PAGES.md` · Owner setup: `docs/OWNER-ONLY-ACTIONS.md` · Free-tier limits: `docs/FREE-TIER-AND-LIMITS.md` · Privacy: `docs/PRIVACY-AND-DATA-PROTECTION.md`.
