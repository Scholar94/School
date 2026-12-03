# ScholarSuite deployment guide

## 1. Prepare source
1. Extract the project ZIP.
2. Create a GitHub repository and upload the project files.
3. Do not commit service-account credentials or private keys.
4. If using GitHub Pages, enable Pages for the selected branch and directory. Use HTTPS.

## 2. Firebase project
1. Create a Firebase project without enabling billing if the Spark plan is sufficient.
2. Enable Email/Password Authentication.
3. Create Firestore.
4. Deploy firestore.rules and firestore.indexes.json.
5. Create the first administrator in Authentication.
6. Create a school document and membership as described in README.
7. Configure web app values and school ID in app settings, connect, and sign in.
8. Test a read and controlled write with non-production test records.

## 3. Drive integration
Deploy google-apps-script/Code.gs as a Web App. Configure Script Properties and authorised Drive scopes. Set the deployed HTTPS /exec URL in app settings. Test with a non-sensitive file and verify authorisation checks.

## 4. PWA
Deploy on HTTPS. Test install and offline behaviour on target browsers and devices.

## 5. Before production
Run Firebase Emulator tests, test upload endpoint security, configure monitoring and backup restore drills, verify privacy notices, and use synthetic student records until sign-off. Do not enable public registration or reseller sales until provisioning, licensing, payment, support and recovery workflows are implemented.