# ScholarSuite international-readiness implementation status

**Repository:** https://github.com/Scholar94/School  
**Execution branch:** `codex/international-readiness-phase-1`  
**Baseline:** `main` is retained; changes are additive and must be reviewed before merge.

## Delivery rule

Do not label the platform production-ready because source code exists or a mock test passes. Each capability needs implementation evidence, automated tests, staging evidence, operational documentation, and an owner action where credentials or external approvals are required. Never silently discard user data or claim a live integration was tested unless it was actually exercised.

## Phase 1 — protect user data and establish a verifiable foundation

- [x] Create a separate implementation branch; preserve `main`.
- [x] Preserve permanently rejected or repeatedly failing offline writes in a recoverable failed-sync queue.
- [x] Expose failed-operation listing and explicit retry methods to the app layer.
- [x] Add unit tests for permanent failure retention, transient retry, retry exhaustion, and manual recovery.
- [x] Add a bounded timeout to the optional school-Drive connection status check so Settings can still render when that connector is slow or unavailable.
- [x] Run the full Node unit-test suite successfully on commit `d6bd53fadbaf0fc2ec4efdc8cfd3a809ea11e710` (GitHub Actions run 134).
- [x] Run Firestore security-rule tests successfully in Firebase Emulator Suite on the same commit (GitHub Actions run 134).
- [ ] Complete browser acceptance tests. The run is still executing; do not treat the previous 152/164 result as resolved until the current run finishes and every failure is investigated.
- [ ] Add CI checks for syntax, tests, rules, accessibility, dependency audit, and build artifacts. Baseline server-header tests have been added; CI execution is pending.
- [ ] Validate tenant isolation, role scope, school status, subscription expiry, and privileged writes against deployed rules.

## Phase 2 — security and privacy

- [ ] Threat-model authentication, tenant boundaries, privilege escalation, invitations, file access, exports, backups, and platform-owner functions.
- [ ] Move privileged CBT timing, attempt creation, marking, score publication, payment confirmation, subscription activation, and audit writes to trusted server-side functions.
- [x] Add baseline HTTP security headers to the Express server (content-type sniffing, framing denial, referrer policy, permissions policy, same-origin resource policy, and production HSTS).
- [x] Add automated HTTP tests for the baseline headers and production-only HSTS (covered by the passing Node unit-test suite on commit `d6bd53fadbaf0fc2ec4efdc8cfd3a809ea11e710`).
- [ ] Add rate limiting, abuse protection, idempotency keys, replay protection, session revocation, nonce/hash-based CSP, secret management, and security event monitoring.
- [x] Harden the central Apps Script gateway response with an exact configured parent-origin allowlist, per-request nonce validation, and client-side source-window checks; document the required `ALLOWED_PARENT_ORIGINS` property.
- [ ] Add automated tests for Apps Script origin rejection and gateway replay/forgery handling.
- [x] The central Drive client checks that gateway messages originate from its own request iframe and match the per-request nonce. The Apps Script response now targets only an exact origin listed in `ALLOWED_PARENT_ORIGINS`; configure that property before redeploying the gateway.
- [ ] Add data inventory, lawful-basis/consent records where required, retention schedules, export, correction, deletion/anonymisation, and breach response procedures.
- [ ] Verify applicable Nigeria NDPA obligations and assess GDPR/FERPA/COPPA applicability with qualified counsel; do not claim certification by documentation alone.

## Phase 3 — CBT and question bank, including image questions

- [x] Add multiple protected image attachments to question stems and picture attachments to each multiple-choice answer option; preserve these fields in generated exam papers and resolve protected images in the student exam view.
- [x] Reject duplicate MCQ option text so answer-to-picture associations remain deterministic after option shuffling.
- [x] Correct uploaded-image filename-to-alt-text cleanup so file extensions are removed consistently.
- [ ] Add image assets to explanations and shared passages.
- [x] Add protected image thumbnails and a modal preview to the question-media editor.
- [x] Add edit-time removal, reordering, and alternative-text controls for saved question and option images; extract pure media helpers and cover them with unit tests.
- [ ] Store media metadata: storage provider, stable file/document ID, MIME type, byte size, dimensions, checksum, alt text, caption, ownership, and tenant ID. Avoid fragile expiring URLs.
- [x] Restrict question-image uploads in the client to JPEG/PNG MIME types and support editing/removal/reordering/alt text.
- [x] Add Apps Script server-side JPEG/PNG signature checks and enforce the configured upload-size cap.
- [ ] Add automated gateway tests for malformed image signatures, cross-origin requests, and full upload/preview/replace workflows.
- [ ] Render image questions on desktop, tablet, and mobile; preserve images during navigation, saving, resuming, shuffling, printing, and review.
- [ ] Add responsive sizing, tap-to-zoom/lightbox, keyboard-operable zoom, loading placeholders, broken-image recovery, descriptive alt text, and captions.
- [ ] Add safe mathematical notation (MathJax/KaTeX), chemistry notation, tables, code snippets, and physics diagrams.
- [x] Enforce published exam windows, assigned-class access, server-timestamped attempt starts, server-time answer deadlines, and server-timestamped submission; prevent student edits after submission.
- [x] Serialize client-side CBT autosave and final submission writes to prevent overlapping writes for one active attempt.
- [ ] Enforce attempt-count limits and idempotent start/submission with a trusted server transaction; complete autosave/reconnect, audit, trusted marking, moderation, and immutable result publication. The current rules still do not enforce maxAttempts; client-side checks are not a security boundary.
- [ ] Test image-only stems, images in options, multiple images, large images, offline/reconnect, deleted media, permission denial, and cross-tenant media access.

## Phase 4 — academic, LMS, and school operations

- [ ] Complete admissions, enrolment, student records, staff HR, timetable, attendance, discipline, transport, hostel, inventory, procurement, library, certificates, alumni, and communications.
- [ ] Complete curriculum mapping, lesson planning, assignments, submissions, rubrics, moderation, gradebooks, report cards, transcripts, promotion, graduation, and audit trails.
- [ ] Add LMS learning paths, content delivery, discussions, quizzes, teacher feedback, parent visibility controls, and learning progress.
- [ ] Add configurable grading and assessment policies for Nigeria and other supported jurisdictions without hard-coding one country's system.

## Phase 5 — finance, SaaS, and integrations

- [ ] Complete fee billing, invoices, receipts, discounts, scholarships, arrears, refunds, reconciliation, cashbook, budgeting, payroll, accounting exports, and immutable financial audit trails.
- [ ] Integrate payment gateways through verified server-side webhooks, idempotency, reconciliation, and test/live environment separation. Never activate subscriptions based on client assertions.
- [ ] Complete SaaS tenant provisioning, packages, entitlements, usage metering, quotas, reseller attribution, commissions, settlement, support, and platform audit.
- [ ] Add opt-in integrations for email, SMS, WhatsApp, Google Workspace/Drive, calendars, and APIs with delivery status and retry handling.

## Phase 6 — internationalisation, accessibility, and performance

- [ ] Add translation dictionaries, locale-aware dates/numbers/currency, time zones, calendars, RTL layout, and per-school configuration.
- [ ] Target WCAG 2.2 AA: keyboard access, visible focus, contrast, semantic structure, labels, error messaging, screen-reader announcements, reduced motion, and accessible charts.
- [ ] Add query pagination, indexes, bounded listeners, caching, background jobs, bulk imports/exports, and load tests with documented capacity targets.
- [ ] Define and test backup frequency, RPO/RTO, encryption, retention, restore drills, and disaster-recovery runbooks.

## Phase 7 — release and operations

- [ ] Add unit, integration, emulator, end-to-end, cross-browser, mobile, accessibility, security, load, backup/restore, and migration tests.
- [ ] Add CI/CD, staging gates, release notes, rollback procedures, monitoring, alerting, error reporting, and operational dashboards.
- [ ] Publish administrator, teacher, parent, student, developer, security, privacy, and deployment documentation.
- [ ] Run a pilot with real schools and obtain acceptance sign-off before production launch.

## Current change detail

The previous offline queue removed operations after a permanent server rejection or five failed attempts. It now moves those records to `outbox-failed`, retaining their payload, path, retry count, and last error. The app layer exposes counts, inspection, and explicit retry. This is a data-preservation improvement, not a complete conflict-resolution system. Existing last-write-wins behaviour still needs a versioned concurrency strategy.

## Release blockers still known

- Firestore rules and integrations have not been verified against a live staging tenant in this execution.
- Apps Script/Drive deployment, secrets, and exact origin allow-list require owner configuration.
- Payment, messaging, and other third-party services require provider accounts and credentials.
- CBT stem and option image attachments are now wired into the existing question form and student exam renderer. Still required: end-to-end browser validation, review/marking rendering, remove/reorder/alt-text controls, file permission tests, and live Drive staging validation.
- No production, compliance, or capacity certification is claimed.


## Latest CBT image work

- Question authoring now accepts multiple protected image files for the question stem.
- Multiple-choice options can each carry a protected image attachment.
- Exam paper snapshots retain the stem and option media metadata.
- Student CBT rendering resolves protected media using the existing authenticated Drive-file loader and uses responsive, lazy-loaded image elements with alternative text.
- MCQ authoring rejects duplicate option text, avoiding ambiguous option-to-image mapping after shuffle.
- The central Drive iframe message listener verifies `event.source` is the exact request iframe in addition to validating the unpredictable request nonce. The Apps Script response targets only an exact origin listed in `ALLOWED_PARENT_ORIGINS`.
- Uploaded filename-derived alternative text now strips the extension correctly.
- Existing single-image question records remain supported for backward compatibility.
- These changes are source-level implementation only until the browser acceptance workflow and live tenant media permissions pass.


## Latest CBT security refinement

- Student attempt updates now require a live student membership, an answer map and events list, and the existing server-authoritative exam deadline.
- A student submission timestamp must equal Firestore `request.time` (use `serverTimestamp()`); a client-supplied wall-clock timestamp is rejected.
- Start time and all marking/result fields remain outside the student's writable field set. The rule test now covers fake submission timestamps, immutable start time, valid server-timestamped submission, and rejection of post-submission edits.
- This is a rules-level hardening step only. It does not solve the remaining max-attempt/idempotency requirement, which needs a trusted transactional backend.
- The rules emulator test now also checks that teachers cannot create student attempts, students cannot start an exam for an unassigned class, and students cannot create attempts under another student's identity. CI is being used to verify these cases.
- Added focused CBT domain tests for paper filtering/reproducibility, automatic and manual marking, negative-mark floor behaviour, exam windows, attempt limits in the client domain helper, and integrity-event reporting.
- Simplified Firestore millisecond comparisons to the documented `Timestamp.toMillis()` API after the emulator exposed an evaluation error in the previous timestamp arithmetic.
- CBT autosave and final submission writes are now serialized per active attempt. Final submission waits for any in-flight autosave, then writes the latest answer/event snapshot, preventing an older autosave from racing after submission. This improves client write ordering but does not replace server-side idempotency or recovery.
