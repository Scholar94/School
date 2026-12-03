# ScholarSuite Education ERP (v0.7.0)

Status: feature-complete for the core school workflows listed in FEATURE-ACCEPTANCE-CHECKLIST.md; several master-prompt items remain unbuilt or unverified: read KNOWN-LIMITATIONS.md and TESTING-REPORT.md before any commercial use.

## Modules (browser-tested)
Account registration with email verification, sign-in, password reset, session refresh; school registration (pending) and owner approval with package/trial; role-aware navigation; school setup (session, classes, subjects, configurable assessment structure); students (add, duplicate prevention, CSV import with preview, CSV export, search); staff invitations and join; teacher-scoped score entry with validation; publish/lock and audited reopen; class results with positions; printable report card; subscription state display and student limits.

## Architecture
No build step. Plain ES modules served as static files (free hosting on GitHub Pages).
- `core/` pure, unit-tested business logic (permissions, tenant, money, assessment, subscription, CBT engine, CSV, finance, QR, library, notifications, lesson notes, homework, report cards, storage, offline, analytics, restore, AI layer, auth).
- `app/` browser app: `api.js` (Firebase Auth + Firestore REST), `main.js` (shell, auth, routing), `views.js` (screens).
- `firestore.rules`, `firestore.indexes.json`, `google-apps-script/` (Drive gateway, backups), `docs/`, `templates/`.
- `legacy/` the original demo, kept for reference only.

## Run locally
1. `cp firebase-config.example.js firebase-config.js` and fill in your Firebase web config (Email/Password auth enabled, Firestore created).
2. Deploy rules and indexes: `firebase deploy --only firestore:rules,firestore:indexes`.
3. Create `platformOwners/{your-uid}` in the Firestore console.
4. `npm run serve` and open http://localhost:8080 (HTTPS is required in production for PWA install).

## Tests
- `npm test` unit tests (Node 20+, no install).
- `npm run test:e2e` browser suite (Python + Playwright + Node); uses a local fake backend, not real Firebase.
- `npm install` then `npm run test:rules` Firestore rules tests (needs the emulator; **not yet run by the author**).

Owner-only setup actions: docs/OWNER-ONLY-ACTIONS.md. Free-tier limits: docs/FREE-TIER-AND-LIMITS.md. Privacy: docs/PRIVACY-AND-DATA-PROTECTION.md.