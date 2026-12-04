# Firestore data model

All school data lives under `schools/{schoolId}/...` and every tenant document carries `tenantId == schoolId` (enforced by `firestore.rules`).
Money values are integer minor units (`amountMinor`, `netMinor`, `fineMinor`).

| Path | Purpose | Written by |
|---|---|---|
| `platformOwners/{uid}` | Marks platform owners (created manually in console) | Owner only (console) |
| `platform/config`, `resellers/{id}`, `resellerSales/{id}`, `announcements/{id}`, `platformAudit/{id}` | Platform configuration, resellers, sales, announcements, audit trail | Platform owner |
| `supportRequests/{id}` | School admin support tickets & owner resolution | School members / Owner |
| `schools/{id}` | School profile (`logoFileId`, `branding.primary/secondary`, `policies`, `assessmentScheme`), status, subscription, resellerId | Admin (profile only); Owner (status/subscription/direct create) |
| `.../members/{uid}` | `role`, `customRole`, `active`, `assignedClasses`, `linkedStudentIds`, `lastInviteCode` | School admin; parent/student claiming `parentInvites` |
| `.../sessions, classes, subjects, departments, assignments, timetable, events, feeStructures, roles, gradingScales` | Academic structure & schedules | School admin |
| `.../students, teachers, parents, invites, parentInvites` | People directories (`photoFileId` / `photoUrl`), single-use join & parent link codes (students archived, never deleted) | School admin; invite claimant |
| `.../lessonNotes` | 18-field notes, optional Drive `attachmentFileId`, workflow status, `reviews[]`, `revisions[]` | Author / reviewers |
| `.../scores` | Assessment scores (`scores`, `total`, `percent`, `grade`, `locked`, `history[]`) | Assigned teacher while unlocked; principal/admin lock & reopen |
| `.../remarks, homework, modelAnswers, submissions` | Remarks + traits ratings; homework + Drive attachments; student submissions (`attachmentFileId`) | Teacher / student |
| `.../questions, exams, exams/{id}/paper/main, examKeys, attempts, attemptResults` | CBT (`imageFileId`, `materialFileId`, `isPractice`). Answer keys isolated in `examKeys` | Teacher / student |
| `.../attendance, qrIds, visitors` | Daily class/staff registers, QR scans, visitor log | Teacher / receptionist / admin |
| `.../bills, payments, expenses` | Finance (`instalments`, append-only verified payments, expenses) | Finance roles |
| `.../books, copies, loans` | Library catalog & loans (`borrowerUid` links loans to portals) | Librarian |
| `.../notifications, parentMessages, files, auditLogs` | Notices, parent-school threads, Drive metadata (`sha256`, `folderPath`, `storage`), append-only audit | Members per rules |
| `.../backups, restoreJobs` | Scheduled backup metadata; two-person merge restore jobs | Server / admins |

Indexes: `firestore.indexes.json`. Deploy with `firebase deploy --only firestore:rules,firestore:indexes`.
