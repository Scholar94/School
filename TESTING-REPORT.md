# Testing report (v0.8.0)

## What was actually run
| Suite | Command | Result |
|---|---|---|
| Unit tests (core logic, Firestore data layer, QR encoder) | `npm test` | **43 passed, 0 failed** |
| QR decoding proof (OpenCV decodes the JS encoder's output, 8 payloads, versions 1-10) | `python3 tests/qr_verify.py` | **8 / 8 decoded** |
| Browser acceptance (Chromium/Playwright, real UI + REST client) | `npm run test:e2e` | **164 passed, 0 failed** |
| Firestore rules emulator tests | `npm run test:rules` | **19 tests written, NOT RUN** (no emulator/network here) |

## Limits of these results (read before relying on them)
- The browser suite uses **tests/fake-firebase.mjs**, a local stand-in for Firebase Auth/Firestore REST and the Drive gateway. It does **not** enforce Firestore security rules and is not Google's service. It proves the application logic, UI and request shapes; it does not prove your live project is secure or that real Firebase accepts every request exactly as the stand-in does.
- **Security rules are unverified.** Cross-school access, unauthorised score edits, unauthorised document access and package/suspension enforcement are therefore **BLOCKED (not verified) at rules level**. UI-level restrictions are verified.
- **Google Drive: BLOCKED.** The Apps Script gateway (`Code.gs`) has only been syntax-checked and exercised through the stand-in. It has never run against real Drive/Firebase.
- **Real email delivery (verification/reset), payment gateways, SMS: BLOCKED** (require your accounts).
- **PWA install, offline behaviour, background sync, iPhone Add to Home Screen: NOT TESTED.** Offline draft storage exists in `core/offline.js` but is **not wired into the screens**.
- **Camera QR scanning: NOT TESTED** (needs a real camera and browser support). Scanner/typed-code scanning is tested.
- Chromium only. Safari and Firefox were not tested. Screen sizes tested: 1280x800, 820x1180, 412x915, 390x844.
- Timer expiry auto-submit was not exercised end to end (it needs a real wait); resume, autosave, manual submit and attempt limits were. Offline sync was tested by switching Chromium offline and back (draft lesson note); scores-sheet offline saving uses the same code path but was not separately tested.

## Browser checks performed (all passed)
- A1 login screen renders
- A2 weak password rejected
- A3 register admin account
- A4 unverified login blocked
- A5 invalid password message
- A6 password reset message (no account enumeration)
- A6b reset email requested from backend
- B1 register school -> pending
- B2 school doc has tenantId + pending status
- B3 owner sees owner nav only
- B4 owner approves school with package
- B5 trial subscription + audit entry written
- C1 admin dashboard loads
- C2 session, class and subject created
- C3 invalid session rejected
- C4 configurable assessment structure (not hard-coded 100)
- C5 scheme restored to 100
- C6 register a student
- C7 duplicate admission number prevented atomically
- C8 CSV import preview catches duplicate + unknown class, imports valid row
- C9 student search filters
- C10 CSV export downloads
- D1 admin creates teacher invitation
- D2 wrong invitation code rejected
- D3 teacher joins with invitation
- D4 invitation marked used
- D5 teacher nav hides admin sections
- D6 teacher cannot open /setup by URL (falls back)
- D7 teacher sees assigned-class students, no add form
- E1 teacher loads assigned class sheet
- E2 score above maximum rejected
- E3 enter scores; server-side totals saved and shown
- E4 grades computed from school scheme
- E5 teacher has no publish/lock button
- E6 admin publishes and locks results
- E7 locked scores cannot be edited in the UI
- E8 results compile positions from locked scores
- E9 report card renders for printing
- E10 reopening records reason in history
- F1 audit log entries recorded
- H1 settings saved, brand colour applied live
- H2 insecure logo URL and invalid time zone rejected
- H3 settings persisted on the school record
- I1 lesson scheduled
- I2 teacher/class clash detected
- I3 calendar event added
- I4 printable timetable
- J1 fee structure created (minor units)
- J2 class billed with 10% scholarship (exact: 85,500.45 each)
- J3 re-billing creates no duplicates
- J4 payment recorded; balance exactly 35,500.45
- J5 duplicate payment reference rejected
- J6 overpayment rejected
- J7 receipt generated
- J8 expense recorded
- J9 over-precise amount rejected
- K1 ID card issued with opaque QR id
- K2 QR payload is random id only (no personal data)
- K3 printable ID card with QR image
- K4 QR scan marks attendance
- K5 second scan same day is a duplicate
- K6 unknown card rejected
- K7 class register with absence reason
- K8 absence report
- K9 staff register
- K10 visitor check-in
- L1 book added with copies and issued
- L2 borrowing limit and unknown borrower enforced
- L3 return restores availability
- M1 notice sent to student and parent roles
- N0 results re-published for portals
- N1 student portal shows published results
- N2 student sees notice
- N3 student sees fee receipt and attendance
- N4 student digital ID card with QR
- N5 parent sees linked child only (no homework submission form)
- N6 student cannot reach staff sections
- O1 teacher creates MCQ, true/false and essay questions
- O2 unapproved questions cannot be used in an exam
- O3 reviewer approves questions
- O3b teacher has no approve control
- O4 exam built; student paper has no answers; key stored separately
- O5 student starts exam, answers all types, timer shown
- O6 autosave: answers survive a reload and exam resumes
- O7 focus loss events recorded
- O8 submit; second attempt blocked
- O9 objective auto-marked (2/2), essay marked manually, final 5
- O10 teacher sees focus-loss count
- O11 results published; student sees 5/7
- O12 student browser never requested the question bank or answer key
- P1 incomplete lesson note cannot be submitted
- P2 complete 18-field lesson note submitted
- P3 reviewer approves; teacher sees approved
- P4 approved note visible to student
- P5 lesson note printable
- Q1 teacher assigns, student submits
- Q2 teacher marks (max enforced), publishes model answer
- Q3 student sees score, feedback and model answer
- R1 teacher writes remark
- R2 unapproved remark hidden from student
- R3 principal approves; student sees remark
- R4 report card compiles
- S1 analytics charts render; CSV export
- S2 analytics filters apply
- T1 upload through gateway without Google sign-in; metadata saved with hash
- T2 duplicate file detected
- T3 invalid type and oversize files rejected before upload
- T4 download through gateway
- T5 storage usage shown
- T6 delete through gateway
- U0 extra class for restore test
- U1 backup downloads with checksum
- U2 restore dry run shows 1 missing class; request created
- U3 tampered backup rejected
- U4 backup from another school rejected
- U5 requester cannot approve own restore
- U6 second administrator approves; missing class restored, nothing overwritten
- U7 data-subject export
- W1 global search across students and payments
- Y1 dark theme toggles and persists
- V1 reseller created with commission
- V2 school assigned to reseller
- V3 sale recorded; duplicate reference rejected
- V4 reseller signs in: earnings 12.5% = 25,000.00, only own schools, no owner/school menus
- V5 owner announcement reaches school dashboard
- V6 support request sent and resolved
- V7 package change hides finance/library and copies features for rules enforcement
- V8 suspended school is locked out; reactivation restores access
- V9 referral code captured at registration; confirmed school deletion
- V10 audit trail covers owner actions
- AA1 matching and image questions created
- AA2 insecure image URL rejected
- AA3 reviewer approves new questions
- AA4 exam built; student paper shows matching sides but not the correct pairing
- AA5 student answers matching (dropdowns), image, MCQ, true/false and essay; all counted as answered
- AA6 matching and image auto-marked (5), essay 4 manual, final 9/10 published
- AB0 extra subject and class
- AB1 department with head
- AB2 class teacher assigned
- AB3 subject allocated; duplicate allocation rejected
- AB4 bulk allocation CSV validated and imported
- AB5 allocated subject loads for its teacher
- AB6 teacher cannot score a subject not allocated to them
- AB7 allocation restored
- AC1 bulk score CSV fills the sheet (out-of-range and unknown rows skipped), then saved
- AC2 bulk invitations validated; code list downloaded
- AD1 lesson draft saved offline, synced automatically when back online
- AE1 custom role (narrowed subject teacher) created and assigned
- AE2 custom role removes permissions in the UI
- AE3 duplicate role name rejected; role can be removed
- AF1 overdue return charges 3 days x 50.00 and posts a Library fine bill
- AG1 student photo (https only) and profile saved
- AG2 class teacher records behavioural ratings; principal approves
- AG3 report card has photo, attendance, ratings, grade key, promotion status, comments and signature areas
- AH1 promotion preview from published results; only ticked students move; history recorded
- AH2 graduation (manual selection when no results)
- AH3 class move, withdrawal, repeat-withdraw blocked, reinstatement
- AH4 full student history shown
- AH5 printable admission form (filled and blank)
- AH6 students are archived, never deleted
- G desktop 1280x800: no overflow, no console errors
- G tablet 820x1180: no overflow, no console errors
- G android 412x915: no overflow, no console errors
- G iphone 390x844: no overflow, no console errors

## Defects found by testing and fixed
1. Platform owner saw every school menu -> owner navigation restricted.
2. Renaming an assessment component changed its key (would orphan scores) -> keys immutable.
3. Native range validation masked the app's score message -> custom validation on the sheet.
4. **Homework marking never worked** (compared the wrong teacher field) -> fixed.
5. Remarks form silently blocked by its own required "general" option -> fixed.
6. Principals could approve restores in core but could not reach the screen -> navigation fixed.
7. Resellers who registered after a sale could not see it (sale tied to a not-yet-existing login) -> sales now tied to the reseller record; rules updated.
8. Storage figure showed "0.00 MB" for small files -> shows B/KB/MB.
9. Retention-check timestamp-0 bug (found earlier by unit tests).
10. Exam navigator did not show the current question as answered until you moved on -> updates immediately.
11. Duplicate subject allocation showed a generic error under rapid clicks -> clear message.
