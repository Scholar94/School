# ScholarSuite deployment guide

## 1. Prepare source & host
1. Host the project files (or run `npm install && npm start` behind HTTPS on port `3000`).
2. Never commit service-account credentials or private keys.
3. Configure `firebase-config.js` (`window.SS_CONFIG`) with your Firebase web config and deployed Apps Script `/exec` `driveUploadUrl`. Ensure HTTPS is active so PWA installation and secure cookies/service worker caching work.

## 2. Firebase project
1. Create a Firebase project (Spark free tier is sufficient for core features).
2. Enable **Email/Password** Authentication.
3. Create Cloud Firestore.
4. Validate and deploy rules and indexes:
   ```bash
   npm run test:rules
   firebase deploy --only firestore:rules,firestore:indexes
   ```
5. Create `platformOwners/{your-uid}` in Firestore for the platform owner account.

## 3. Centralized Google Drive gateway (`google-apps-script/Code.gs`)
1. Open [script.google.com](https://script.google.com) under the platform owner's Google account and paste `google-apps-script/Code.gs`, `BackupScheduler.gs`, and `appsscript.json`.
2. Set Script Properties: `ROOT_FOLDER_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_PROJECT_ID` (and optional `QR_HMAC_SECRET`, `MAX_UPLOAD_MB`).
3. Authorize Drive scopes once and deploy as a **Web App** (*Execute as: Me*, *Who has access: Anyone*).
4. Copy the HTTPS `/exec` URL into `window.SS_CONFIG.driveUploadUrl` in `firebase-config.js`.
5. Test an upload, preview, download, and delete inside the app's **Documents** view; verify the file appears under `SCHOOLS/{schoolId}/...` in Drive without prompting the user for Google sign-in.

## 4. PWA & Browser Verification
1. Verify HTTPS loading, `manifest.webmanifest`, and `sw.js` cache registration.
2. Run `npm test` and browser verification before enabling public registration or reseller sign-ups.
