# Actions only the software owner can perform
1. Create a Firebase project; enable Email/Password auth and email templates (Spark plan is sufficient for the core app).
2. Create `platformOwners/{your-uid}` in the Firestore console.
3. Validate rules (`npm run test:rules`, needs Java + Firebase Emulator) and deploy `firestore.rules` + `firestore.indexes.json`.
4. Deploy `google-apps-script/Code.gs` as an Apps Script Web App (*Execute as: Me*, *Anyone*), set Script Properties (`ROOT_FOLDER_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID`, and `ALLOWED_PARENT_ORIGINS` as a comma-separated list of exact HTTPS origins hosting the ScholarSuite app, e.g. `https://scholar94.github.io`; plus optional quota keys), authorize Drive scopes once, confirm uploaded JPEG/PNG files have matching signatures, and set the resulting `/exec` URL as `driveUploadUrl` in `firebase-config.js`.
5. Optionally configure `QR_HMAC_SECRET` in Script Properties (never in browser code).
6. Set up the daily backup trigger (`BackupScheduler.gs`). Managed Firestore exports need Google Cloud billing.
7. Contract any optional external payment gateway, SMS, WhatsApp, email, or third-party AI API if desired.
8. Serve over HTTPS so PWA installation works on desktop and mobile devices.
