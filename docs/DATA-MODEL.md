# Firestore data model

All school data lives under `schools/{schoolId}/…` and every document carries `tenantId == schoolId` (enforced by `firestore.rules`).
Money is stored as integers in minor units (`amountMinor`, `netMinor`). Timestamps used for critical decisions are server-set.

| Path | Purpose | Written by |
|---|---|---|
| `platformOwners/{uid}` | Marks platform owners (created manually in the console) | Owner only (console) |
| `platform/**`, `resellers/{id}`, `platformAudit/{id}` | Owner/reseller control data; audit is append-only | Platform owner |
| `schools/{id}` | Profile, branding, status, subscription, resellerId | Admin (profile fields only); owner (status/subscription) |
| `…/members/{uid}` | role, active, assignedClasses, permissions | School admin |
| `…/sessions, classes, subjects, departments, assignments, timetable, events, feeStructures, roles, gradingScales` | Configuration | School admin |
| `…/students, teachers, parents, parentInvites` | People records (students are archived, never deleted) | School admin |
| `…/lessonNotes` | 18-field notes; status draft→submitted→approved/rejected/revision-requested; revisions[] | Author / reviewers |
| `…/scores` | Assessment scores with `locked`, `history[]` | Assigned teacher while unlocked; principal reopens |
| `…/remarks, homework, submissions` | Feedback and assignments | Teacher / student |
| `…/questions, exams, attempts` | CBT. Students cannot read questions; attempts accept only answers/events/submittedAt | Teacher / student |
| `…/attendance` | Per student per day, QR or manual | Assigned teacher / receptionist |
| `…/bills, payments, expenses` | Finance. Payments are append-only | Finance roles |
| `…/books, loans` | Library | Librarian |
| `…/notifications, files, auditLogs` | Communication, Drive metadata (incl. sha256), append-only audit | Members per rules |
| `…/backups, restoreJobs` | Backup index (server-written); restores need two people | Server / admins |

Indexes: `firestore.indexes.json` (18 composite indexes). Deploy with `firebase deploy --only firestore:rules,firestore:indexes`.