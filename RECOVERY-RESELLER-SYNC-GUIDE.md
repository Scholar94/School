# ScholarSuite — Backup, Subscription, Reseller and Synchronisation Runbook

## 1. Automated backups

The project includes `google-apps-script/BackupScheduler.gs`. It creates a separate JSON backup per school tenant in a protected Google Drive folder. It includes the supported school collections, tenant ID, timestamp, collection list and record-count integrity metadata. It does not combine schools into one file. Each backup contains a record count and SHA-256 digest; the restore function validates both before writing.

### One-time setup
1. Create a dedicated Google Drive folder for backups. Restrict access to the platform operator and approved recovery administrators; do not share it with school users.
2. Create/open a Google Apps Script project and add `BackupScheduler.gs`.
3. In **Project Settings → Script Properties**, set `FIREBASE_PROJECT_ID`, `BACKUP_FOLDER_ID`, and `TENANT_IDS` (comma-separated school IDs). Keep this allow-list controlled by the platform operator.
4. Enable the Cloud Firestore API. The Google account deploying the script must have the minimum Firestore IAM permissions needed to read the listed school collections and restore documents, plus access to the backup Drive folder.
5. Run `installDailyBackupTrigger()` once and approve the requested OAuth scopes. The script timezone is `Africa/Lagos`; the trigger runs approximately 02:00 local time.
6. Run `runDailyTenantBackups()` manually once. Confirm one JSON file per tenant appears in the protected folder and inspect its `integrity.recordCount`.
7. Review Apps Script **Executions** after each scheduled run. The script records a per-tenant success/failure summary and uses a lock to prevent overlapping runs. Set an operational alert/owner review process for failed runs; Apps Script does not provide a guaranteed backup SLA.
8. Optional retention: set `BACKUP_RETENTION_DAYS` to a positive integer and schedule `pruneOldScholarSuiteBackups` separately. A value of `0` (default) disables deletion. Test the retention policy and confirm legal/contractual retention requirements before enabling it.

### Restore procedure
1. Stop or pause writes to the affected school during the recovery window.
2. Identify the exact tenant and backup file ID. Check the JSON `tenantId`, `createdAt`, `schemaVersion`, and `integrity.recordCount` before proceeding.
3. Run `restoreTenantBackupFromDrive(fileId, exactTenantId)` manually as the authorised recovery operator.
4. This is a **merge restore**: it writes backed-up documents but never deletes documents absent from the backup. It is safer for partial recovery, but it is not a point-in-time database rollback. For a full replacement, use a separately reviewed maintenance procedure and take a fresh pre-restore backup first.
5. Verify student counts, score totals, payment ledger entries, attendance, and sample records with the school administrator. Record the restore result and operator in the incident log.

## 2. Subscription and payment controls

- A school administrator may submit a manual subscription payment reference. It is stored as `pending_verification`; the client cannot activate or extend its own subscription.
- The platform owner must verify payment through the provider's independent transaction dashboard and then update the subscription through an authorised owner workflow.
- Duplicate references are rejected within the school billing collection.
- Do not treat a screenshot or client-submitted reference as proof of settlement.
- No payment gateway, webhook, automated reconciliation, refund or chargeback flow is included in this release.

## 3. Reseller safeguards

- A reseller record must be created and approved by the platform owner. The reseller signs up with the registered email and verifies it.
- The reseller view is restricted to school names/status and recorded commission summaries; it must not expose student or school operational records.
- Referral attribution and commission calculations are not proof of payment. Record sales only after independent payment verification.
- Commission payout, reversals, tax handling and settlement require a separately authorised process; they are not automated by this app.

## 4. Cross-device synchronisation

- The current real-time tenant listener is intended only for school owner/admin/principal roles.
- Teacher, student and parent listeners remain disabled until constrained queries and matching security-rule tests are added.
- Conflict resolution is currently last-write-wins. Avoid simultaneous edits to sensitive marks, payments and examination records until revision/conflict controls are added.

## 5. Validation checklist

- [ ] Run scheduled backup manually for two test tenants and verify files remain separate.
- [ ] Confirm a user from tenant A cannot read tenant B data.
- [ ] Restore a test backup into a staging tenant and verify record counts and sample financial records.
- [ ] Submit the same payment reference twice; the second submission must be rejected.
- [ ] Verify school clients cannot write an active subscription status or alter commission ledger records.
- [ ] Open two authenticated admin browsers for the same tenant; create a harmless test record in one and verify it appears in the other.
- [ ] Verify an unauthorised user and a teacher account cannot start the full-school listener.
- [ ] Verify Drive backup folder permissions and Apps Script execution history.

## 6. No-cost deployment note

The additions use Firebase/Firestore, Apps Script and Drive APIs, but free quotas and service limits apply. Google may require a billing-enabled Cloud project for some API/IAM configurations. The project cannot guarantee that every school can run unlimited backups, file storage or concurrent live listeners at zero cost. Check the current quotas before onboarding paying schools.