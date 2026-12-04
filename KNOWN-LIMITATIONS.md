# Known limitations (honest list)

**Platform & Verification Boundaries**
- Built as dependency-free ES modules (`app/`, `core/`) served via `server.js` on port 3000 rather than a bundled React/Vite/Tailwind rewrite. Charts are hand-written SVG.
- **Firestore security rules (`npm run test:rules`)** could not be executed in an environment without Java (`java` binary missing) and live Firebase network access. Package feature gating, school status, subscription expiry, role scopes, parent link codes, `parentMessages`, and module Drive uploads are enforced in `firestore.rules` by inspection and must be validated in the Firebase Emulator Suite before production launch.
- **Live Google Apps Script & Google Drive (`Code.gs`)**: verified locally against the `/drive` endpoint in `tests/fake-firebase.mjs`; not yet executed against a live Google account/Drive folder until the owner deploys `Code.gs` and configures `driveUploadUrl`.
- Count limits (max students/teachers) are enforced in the browser UI; rules enforce feature flags, subscription status, and expiry.

**Functional Scope & Optional Integrations**
- **UI & Languages**: English locale/number/date formatting (`en-NG`, `en-GB`, `en-US`) and custom school branding (`primary`, `secondary`, `logoFileId`, `motto`) are implemented; multi-language UI translation dictionaries are not included.
- **CBT**: no WYSIWYG mathematical equation editor; marking of objective & essay questions is staff-triggered in the browser rather than instant server-side grading on Cloud Functions. Browser tab-focus monitoring cannot observe activity outside the browser window.
- **Offline Sync**: lesson-note drafts and score sheets queue in IndexedDB and flush automatically when connectivity returns (last write wins). Other screens require connectivity; Background Sync service-worker events are not used.
- **Drive Fallback Storage**: when the Drive gateway reports a quota/rate limit error, `app/upload.js` automatically saves a `local-fallback` copy in browser IndexedDB (`pendingDriveSync: true`). That fallback copy is accessible from the uploading browser only until synced/re-uploaded.
- **Optional Paid Services**: payment gateways, transactional email/SMS/WhatsApp providers, external LLM/AI APIs (`core/ai.js` currently runs an optional local template draft helper requiring teacher review), and managed Google Cloud scheduled Firestore exports are optional external integrations.
- **Custom Roles & Subject Scoping**: custom roles narrow a built-in role in the UI while Firestore rules enforce the built-in role as the upper ceiling. Subject-level teacher scoping is enforced in the UI while Firestore rules enforce class-level scope.
- **Search**: global search operates client-side over capped query loads (up to 500 students / 300 records per collection), not an external full-text search index.
