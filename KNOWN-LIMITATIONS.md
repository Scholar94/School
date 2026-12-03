# Known limitations (honest list)
**Platform/stack**
- Built as dependency-free ES modules, not React + Vite + Tailwind (npm was unreachable where this was built; the prompt says React is preferred). Charts are hand-written SVG, not Chart.js. No Lucide icons.
- Firestore rules and the Apps Script gateway are unverified against real Google services (see TESTING-REPORT.md). Package feature limits, school status and subscription expiry are enforced in rules; count limits (students/teachers) are enforced in the UI only.
- Only English (Nigeria/UK/US formats). No translations. No custom-role editor screen (the permission engine supports custom roles).

**Not built as screens (engine exists or not at all)**
- Report cards print through the browser (Print to PDF); the student photograph and school logo are https URLs, not uploaded files.
- CBT: no equation editor (math is plain text; images/diagrams are https URLs). Marking is staff-triggered, not instant; instant server marking needs server code.
- Offline: lesson-note drafts and score sheets are queued in IndexedDB and synced when online (last write wins). Other forms, and all reading, need a connection. Background Sync registration is not wired (sync runs when the page is open).
- Custom roles can only narrow a built-in role in the interface; Firestore rules still enforce the built-in role as the ceiling.
- Subject-level teacher scoping is enforced in the interface; Firestore rules enforce class-level scope only.
- Payment-gateway and email/SMS/WhatsApp interfaces; AI assistance screens; automated retention purge and erasure workflow; rate limiting; parent-teacher messaging; per-school usage monitoring and storage consumption for the owner; platform-wide settings/branding editor; non-Drive alternative storage adapter wiring.
- Library borrowing history per student is staff-only. Fines are posted to finance only when the returning user has finance access.
- QR codes are opaque random IDs looked up in Firestore (revocable), not signed tokens.
- Global search is client-side over capped loads (500 students, 300 other records), not indexed full-text.