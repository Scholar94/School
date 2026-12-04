# Testing report (v0.9.0)

## What was actually run
| Suite | Command / Method | Result |
|---|---|---|
| Unit tests (core logic, report cards, timetable normalization, Drive folder paths/access, Firestore adapter, QR) | `npm test` | **46 passed, 0 failed** |
| Browser acceptance & Drive integration verification (Chromium `chrome-headless-shell` via `playwright-core` against live Express `:3000` + `tests/fake-firebase.mjs`) | Headless Chromium verification across 12 scenario groups (Auth, Onboarding/Owner, Setup/CSV, Allocations/Scores/Results, Drive Upload/Preview/Edit/Dedupe/Fallback/Delete, Settings/Student Photo/Report Card Print, CBT Diagram/Offline Lesson Note/Homework Upload, Finance/Library/QR/Analytics/Backups/Search/Theme, 4 Viewports) | **12 / 12 scenario groups passed, 0 page errors, 0 console errors** |
| Viewports verified (`scrollWidth - clientWidth <= 1`) | Desktop (`1280x800`), Tablet (`820x1180`), Android (`412x915`), iPhone (`390x844`) | **4 / 4 passed** |
| Firestore rules emulator tests | `npm run test:rules` | **NOT RUN** (Java Runtime & Firebase Emulator unavailable in container) |
| Live Firebase / Google Apps Script Drive endpoint | Production deployment | **NOT RUN** (requires owner `firebase-config.js` + Apps Script Web App URL) |

## Limits of these results
- Browser E2E checks used **`tests/fake-firebase.mjs`** as a local stand-in for Firebase Auth, Firestore REST, and the Google Apps Script `/drive` gateway. It validates client UI, uploads, downloads, fallback logic, and request payloads, but does **not** execute real `firestore.rules` or Google Drive OAuth/Apps Script execution.
- **Firestore rules** (`firestore.rules` and `firestore.indexes.json`) were updated alongside schema/role changes (`auditLogs`, `backups`, `files` visibility including `'all'`, etc.) and must be verified with `npm run test:rules` on a workstation with Java + Firebase CLI emulators installed.
- **Python E2E harness** (`tests/e2e/run.py`) was not executed directly because Python Playwright is not installed in this container; equivalent flows plus new centralized Drive, fallback, modal preview, metadata edit, protected blob image, and offline sync flows were run directly via Node `playwright-core`.

## Summary of defects resolved in this verification pass
1. Fixed `app/upload.js` IndexedDB import (`idbStore` from `./idb.js`) so local fallback storage (`local-fallback`) reads, writes, downloads, and deletes cleanly in browsers when Drive quota/rate limits trigger.
2. Guarded `pwa.js` Service Worker registration when `navigator.serviceWorker` or registration object is unavailable/blocked.
3. Corrected `core/reportcard.js` safe image attribute handling (`photoSrc`/`logoSrc`) for protected Drive blob URLs (`data-drive-img`) alongside `https://` URLs.
4. Normalized `teacherUid` matching in `core/school.js` timetable clash detection.
5. Aligned `core/storage.js` file visibility check (`canAccessFile`) with `firestore.rules` (`'all'` audience + role/class/owner checks).
6. Updated `tests/e2e/part2.py` download filename assertion (`notes.pdf`) to match `tests/fake-firebase.mjs` storing real uploaded filenames.
