# Backup and recovery
- **In-app export**: **Backups & data** > **Download backup** downloads a SHA-256 verified JSON snapshot (up to 5,000 records per collection). Store copies off-device.
- **Scheduled server backups & audit trail**: **Backups & data** displays scheduled server backup records (`schools/{sid}/backups` written by `BackupScheduler.gs`) alongside a filterable school audit log viewer.
- **Two-person merge restore**: upload and verify a backup checksum, run the dry-run diff, and submit a restore request; a different administrator must upload the matching backup file to approve and merge missing records only (never overwriting existing records).
- **Automated / managed**: `BackupScheduler.gs` automates Apps Script Drive backups; Google Cloud managed Firestore exports require a Blaze/billing account.
