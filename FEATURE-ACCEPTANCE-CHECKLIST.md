# Feature acceptance checklist vs the master prompt
Legend: ✅ working and browser-tested · 🟡 partial / engine only / environment-blocked · ❌ not built

| § | Area | Status | Notes |
|---|---|---|---|
| 4 | Multi-school isolation | ✅ UI+rules written 🟡 rules emulator blocked | Tenant ids on every doc; rules/indexes updated; emulator unrun here (Java missing) |
| 5 | Owner panel | ✅ | School approvals, plans/packages, announcements, support requests, resellers |
| 5 | Resellers | ✅ | Commission tracking, sales attribution, referral capture, reseller dashboard |
| 6 | Packages, trial, expiry, grace, custom features/limits, renewal | ✅ | Feature gating + custom limits UI + rules copies |
| 7 | School administration | ✅ | Sessions, classes, subjects, staff profiles & branding |
| 7/27 | CSV import/export | ✅ | Students, questions, scores, staff invitations, subject allocations |
| 8 | Teacher workflows | ✅ | Lesson notes (with Drive attachment), scores, remarks, homework, staff attendance |
| 9 | Student portal | ✅ | Results, attendance, homework (+ Drive upload), notes, receipts, ID card, exams |
| 10 | Parent portal | ✅ | Linked children portal view |
| 11 | CBT | ✅ core 🟡 | MCQ, True/False, Matching, Fill, Essay, Drive diagram images, key isolation; instant server marking not built |
| 12 | Result engine | ✅ | Configurable scheme, positions, locking, printable card with Drive logo & student photo |
| 13 | ID cards + QR attendance | ✅ | Opaque QR IDs, SVG print, scan check-in/duplicate rejection; live camera scan requires hardware |
| 14 | Finance | ✅ | Fee structures, discounts, bills, payments, receipts, expenses, financial Drive documents |
| 15 | Timetable/calendar | ✅ | Clash detection (`teacherUid` normalized), events, print |
| 16 | Library | ✅ | Catalogue, copies, borrow/return, overdue fines billed to Finance |
| 17 | Notifications | ✅ | Role/targeted in-app notices |
| 18 | Analytics | ✅ | SVG charts, filters, term comparison, CSV, print |
| 19 | Drive upload | ✅ (local gateway stand-in) 🟡 live GAS | Centralized `app/upload.js`, folder hierarchy (`SCHOOLS/{schoolId}/...`), SHA-256 deduplication, inline preview modal, metadata edit, protected blob images (`data-drive-img`), and `local-fallback` IDB storage; live Apps Script deployment required |
| 20 | AI-ready layer | 🟡 | Core helper + draft prompt suggestions; requires external AI gateway configuration |
| 21 | PWA | 🟡 | Manifest, icons, defensive SW registration, offline IDB outbox/sync tested in Chromium; live install/push untested |
| 22 | Roles/permissions | ✅ engine ✅ rules 🟡 | Role hierarchy + narrowed custom roles |
| 23 | Security | 🟡 | See SECURITY-AND-LIMITATIONS.md; Firestore emulator tests require local Java |
| 24 | Backups/recovery | ✅ in-app 🟡 scheduled | Checksummed backup export, two-person restore, audit log table/filter, data export |
| 25 | UI/i18n | ✅ | Light/dark theme persistence, live branding color, locale formatting, responsive layouts (Desktop/Tablet/Mobile) |
| 26 | Search | ✅ | Global client-side search across records |
| 30 | Browser testing | ✅ Chromium only | Unit suite (46/46) + Chromium E2E suite passed against local Express + `tests/fake-firebase.mjs`; real Firebase/Drive/Safari/Firefox untested here |