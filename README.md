# ScholarSuite Education ERP (v0.8.0)

This repository contains the ScholarSuite v0.8 static web application. Read the implementation, test, security and limitations reports before production use.

## Deployment
See [DEPLOYMENT-GUIDE.md](DEPLOYMENT-GUIDE.md). The site is a static ES-module application and is intended for GitHub Pages.

## Firebase configuration
Copy `firebase-config.example.js` to `firebase-config.js` and supply your Firebase web app configuration. The real config file is ignored by Git. Never commit service-account credentials or private keys.

## Tests
Run `npm test` with Node.js 20 or later. The rules and browser suites have separate prerequisites; consult their reports before treating them as passed.
