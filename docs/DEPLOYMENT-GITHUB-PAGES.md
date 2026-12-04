# Production deployment: GitHub Pages

ScholarSuite is a static browser application. GitHub Pages can host the frontend, but it does not run the optional Express server in `server.js`.

## 1. Add the three GitHub Actions secrets

In the repository, open **Settings → Secrets and variables → Actions → New repository secret**. Add:

| Secret name | Value |
|---|---|
| `FIREBASE_API_KEY` | Firebase Console → Project settings → General → Your apps → Web app config → apiKey |
| `FIREBASE_PROJECT_ID` | The Firebase project ID used by this installation |
| `DRIVE_UPLOAD_URL` | The deployed Google Apps Script Web App URL ending in `/exec` |

The deployment workflow generates `firebase-config.js` during the GitHub Actions build. That generated file is not committed to the repository. Firebase web API keys identify the web project; Firestore rules and Authentication settings provide access control. Never put service-account JSON, private keys, or QR HMAC secrets in browser configuration or Git.

The Drive URL must be the ScholarSuite Apps Script gateway deployed from `google-apps-script/Code.gs`, configured as **Execute as: Me** and **Who has access: Anyone**. Do not use a URL from another application unless you have confirmed that it is this app's compatible gateway.

## 2. Enable GitHub Pages

Open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. The workflow `.github/workflows/deploy-pages.yml` deploys the `main` branch automatically and can also be started from **Actions → Deploy ScholarSuite to GitHub Pages → Run workflow**.

Expected site address: https://scholar94.github.io/School/

## 3. Configure Firebase

In Firebase Console for the same project:

1. Enable **Authentication → Sign-in method → Email/Password**.
2. Under **Authentication → Settings → Authorized domains**, add `scholar94.github.io`.
3. Create the Firestore database in the intended region.
4. Deploy the repository's rules and indexes from a trusted local terminal with Firebase CLI:
   ```bash
   firebase login
   firebase use YOUR_FIREBASE_PROJECT_ID
   firebase deploy --only firestore:rules,firestore:indexes
   ```
5. Create the document `platformOwners/YOUR_AUTH_UID` in the Firestore console for the first platform owner. Use the UID from Firebase Authentication. Do not make this document writable by ordinary users.

## 4. Configure Google Drive uploads

Deploy `google-apps-script/Code.gs` as a Web App, execute as the script owner, allow access to anyone, and complete the one-time Google authorization. Set the Script Properties documented in the Apps Script source and create the root Drive folder. Add the resulting `/exec` URL as the `DRIVE_UPLOAD_URL` repository secret.

Use a dedicated Google account for the gateway if appropriate. Files will consume that account's Drive storage and Apps Script quotas. Test uploads with a non-admin school account before onboarding real schools.

## 5. Verify after deployment

- Open the Pages URL in a private/incognito browser window.
- Confirm the sign-in screen appears (not a setup-required screen).
- Test registration, email verification, sign-in, password reset, and sign-out.
- Test school registration and owner approval with separate test accounts.
- Test a small image and PDF upload, preview, download, and delete using a test school.
- Confirm tenant boundaries by attempting to access another test school's records.
- Install the PWA on a phone and verify the app opens from its home-screen icon.
- Check browser DevTools Console and Network for failed Firebase, Firestore, or Apps Script requests.

## Important production cautions

The CI browser suite uses a fake Firebase service, and Firestore rules tests use the emulator. Passing CI does not prove that your live Firebase project, Apps Script deployment, Drive permissions, email delivery, or quotas are configured correctly. Complete the live smoke tests above before using real student or financial records.

GitHub Pages hosts only the static frontend. It does not provide the Express server, server-side secrets, scheduled jobs, or a trusted backend. The Firebase web config is visible to browsers by design; enforce authorization in Firestore rules. Keep all server-only secrets in Apps Script properties or another trusted backend.
