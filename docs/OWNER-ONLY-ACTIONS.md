# Actions only the software owner can perform
1. Create a Firebase project; enable Email/Password auth and email templates (Spark plan is sufficient for the core app).
2. Create `platformOwners/{your-uid}` in the Firestore console.
3. Deploy rules and indexes; run `npm run test:rules` first (needs Java + Firebase emulator).
4. Create the Apps Script project, set Script Properties (`ROOT_FOLDER_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID`, optional quota keys), authorise Drive scopes once, deploy as Web App (Execute as: Me).
5. Generate and store the QR signing secret in Script Properties (never in browser code).
6. Create the daily backup trigger (`BackupScheduler.gs`). Managed Firestore exports need Google Cloud billing; the JSON scheduler is a lower-assurance alternative.
7. Choose and contract any payment gateway, email, SMS or WhatsApp provider (optional; may incur charges).
8. Host over HTTPS (GitHub Pages or similar) so PWA install works.