// Copy to firebase-config.js and fill from Firebase Console > Project settings > Your apps.
// This web config identifies your project; it is NOT a service-account credential. Security comes from Firestore rules.
window.SS_CONFIG = {
  apiKey: 'YOUR_FIREBASE_WEB_API_KEY',
  projectId: 'YOUR_PROJECT_ID',
  driveUploadUrl: 'YOUR_DEPLOYED_APPS_SCRIPT_WEB_APP_URL'
  // Emulator use only: identityBase: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1',
  // secureTokenBase: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1',
  // firestoreBase: 'http://127.0.0.1:8080/v1/projects/YOUR_PROJECT_ID/databases/(default)/documents'
};