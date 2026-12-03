# ScholarSuite browser test report

Date: 27 November 2026

## Test environment

- Browser automation: Playwright with system Chromium was attempted against the local development server.
- The browser runtime rejected navigation with `net::ERR_BLOCKED_BY_ADMINISTRATOR` for localhost/127.0.0.1 and `file://`, so a fresh end-to-end browser run of the modified build could not be completed in this environment.
- Static JavaScript syntax checks (`node --check`) passed for `app.js` and `firebase-adapter.js`.

## Previously recorded preview smoke tests

The earlier preview build's report recorded successful navigation through 22 modules, teacher remarks, payment entry and a mobile navigation toggle, with zero uncaught page errors. That report predates the current Firebase and Drive adapter changes and is not evidence that the current cloud integrations work.

## Not tested / blocked

- Current modified build full browser interaction suite.
- Firebase sign-in against a real project.
- Firestore read/write and security rules against the Firebase Emulator or production.
- Cross-school isolation with real member accounts.
- Google Apps Script deployment, CORS, Drive upload and membership rejection.
- PWA installation from a public HTTPS domain.
- Automated backup and restore.

## Release decision

**Not approved for production or real student data.** Complete the blocked tests with owner-provided Firebase and Google accounts, and resolve every security/functional finding before commercial deployment.