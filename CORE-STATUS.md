# Core engine status (v0.2.0)
Run npm test (Node 20+, no install needed). 38 unit tests; 12 emulator rule tests are written but NOT run.
Modules: permissions, tenant, money, assessment, subscription, cbt, csv, auth, school, platform, finance, qr, library, notifications, lessonnote, homework, reportcard, storage, offline outbox, analytics, restore and ai.
Tested with a MOCKED network only. Not yet tested against a live Firebase project, Drive, or a browser.
Not yet wired into the UI in the earliest demo version.

## v0.5 additions
- firestore.rules rewritten for the new models; firestore.indexes.json has 18 indexes. Rules pass a bracket-balance check only; they are NOT validated by the Firebase compiler or emulator.
- tests/rules/rules.test.mjs: 12 emulator tests. Unrun.
- google-apps-script/Code.gs v2: quota per school, SHA-256 integrity check, hierarchical folders, configurable size limit, extension/MIME match. Syntax-checked only.
- PWA: PNG + maskable icons, manifest, versioned service worker, pwa.js (install prompt, iOS hint, user-approved update, background sync hook). Not tested in a browser.