# Acceptance report — requested enhancements

| Area | Implemented in source | Verified in this environment | Production status |
|---|---|---|---|
| Scheduled tenant backups | Apps Script daily trigger, tenant allow-list, per-tenant JSON exports, SHA-256 digest, record count, overlap lock, per-tenant failure reporting and optional retention job | Static syntax and configuration review only | Requires project IDs, Drive folder, IAM grants, trigger authorisation and live run |
| Backup restoration | Tenant/schema validation, record-count and SHA-256 validation, merge restore, write count and failure status | Static review only | Must be exercised in a staging Firebase project |
| Subscription records | Pending payment-reference submission, duplicate-reference guard, read-only subscription state for clients | Static review only | No gateway webhook / server-side activation configured |
| Reseller workflow | Pending reseller lead record and integer commission calculator | Static review only | Platform approval, referral attribution, settlement and payout workflow still require trusted backend |
| Cross-device sync | Firestore realtime listeners for owner/admin/principal; local view refresh; empty remote collections clear stale local seed data; admin read rules aligned for listener collections | Static review only | Requires Firebase config, active users, deployed rules and two-device test |
| Role-specific sync | Deliberately blocked for broad teacher/student/parent listeners | Security constraint documented | Must add constrained listeners before enabling those roles |

No live Firebase project, Drive folder, payment gateway, or second authenticated device was available in this development environment. Therefore no live integration or production acceptance test is claimed. Teacher/student/parent live sync remains intentionally disabled until constrained query listeners and a role-specific initial loader are implemented; simultaneous edits remain last-write-wins.