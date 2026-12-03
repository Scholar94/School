# Security and limitations

- Firestore rules are a security boundary, but must be tested in the Firebase Emulator Suite and then in a dedicated staging project before production.
- Teacher access depends on assignedClasses being provisioned correctly in each membership document and on records having consistent className, teacherUid, authUid and parentUids fields. Until identity-linking and query behaviour are tested, student/parent portals must remain preview-only.
- Question-bank reads are staff-only in the provided rules. Examination delivery needs a separate server-controlled question delivery mechanism that never exposes answer keys to student clients.
- The Google Apps Script gateway verifies Firebase ID tokens and explicit active membership, but Apps Script quotas, request-size limits and Drive quota apply. It is not an unlimited free storage service.
- Drive file IDs are not public download links. Access should remain private and be delivered through an authenticated, authorised application workflow.
- Local browser backup is not a server backup. The Firestore JSON export is role-scoped and is not a consistent point-in-time managed export.
- Scheduled managed Firestore export/restore requires additional Google Cloud infrastructure and may require billing. No credit-card-free guarantee is made for that capability.
- Payment gateways, SMS, WhatsApp, transactional email and AI providers are optional integrations and may incur charges.
- Browser-only CBT anti-cheating measures are deterrents and cannot guarantee that cheating is impossible.
- This project is not production-ready until the final implementation/verification checklist is complete.