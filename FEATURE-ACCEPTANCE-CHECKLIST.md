# Feature acceptance checklist vs the master prompt
Legend: ✅ working and browser-tested · 🟡 partial / engine only / untested · ❌ not built

| § | Area | Status | Notes |
|---|---|---|---|
| 4 | Multi-school isolation | ✅ UI+rules written 🟡 rules unrun | Tenant ids on every doc; rules unverified |
| 5 | Owner panel | ✅ | No usage/storage monitoring, platform settings/versions |
| 5 | Resellers | ✅ | Custom sales page is generic + reseller name |
| 6 | Packages, trial, expiry, grace, custom features/limits, renewal | ✅ | Count limits UI-only; no payment gateway |
| 7 | School administration | ✅ | |
| 7/27 | CSV import/export | ✅ | Import students, questions, scores, staff invitations and subject allocations |
| 8 | Teacher workflows | ✅ | Lesson notes, scores, remarks, homework and staff attendance |
| 9 | Student portal | ✅ | Results, attendance, homework, notes, receipts, ID card, exams |
| 10 | Parent portal | ✅ | Linked children only; parent-teacher messaging not built |
| 11 | CBT | ✅ core 🟡 | No equation editor or instant server marking |
| 12 | Result engine | ✅ | Configurable scheme, positions, locking, printable card |
| 13 | ID cards + QR attendance | ✅ | Camera scan untested |
| 14 | Finance | ✅ | Fee structures, bills, discounts, instalments, payments, receipts, expenses, reports |
| 15 | Timetable/calendar | ✅ | Clash detection, print |
| 16 | Library | ✅ | Catalogue, copies, borrow/return, fines and reports |
| 17 | Notifications | ✅ | In-app only |
| 18 | Analytics | ✅ | SVG charts, filters, CSV, print |
| 19 | Drive upload | 🟡 | Client + gateway code complete; only tested against stand-in |
| 20 | AI-ready layer | 🟡 | Core only, no UI |
| 21 | PWA | 🟡 | Manifest, icons, SW, install prompt (untested) |
| 22 | Roles/permissions | ✅ engine ✅ rules 🟡 | Custom roles narrow built-in roles |
| 23 | Security | 🟡 | See SECURITY-AND-LIMITATIONS.md |
| 24 | Backups/recovery | 🟡 | In-app backup + two-person merge restore; scheduled export unverified |
| 25 | UI/i18n | 🟡 | Light/dark, branding colour, locale formats; no translations |
| 26 | Search | 🟡 | Client-side global search with pagination |
| 30 | Browser testing | ✅ Chromium only | Real Firebase, Drive, rules emulator, Safari/Firefox blocked |