import {initializeApp, getApps, cert} from 'firebase-admin/app';
import {getMessaging} from 'firebase-admin/messaging';
import fs from 'fs';

const serviceAccountPath =
  process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
  './config/serviceAccountKey.json';

const serviceAccount = JSON.parse(
  fs.readFileSync(serviceAccountPath, 'utf8'),
);

const firebaseApp = getApps().length
  ? getApps()[0]
  : initializeApp({
      credential: cert(serviceAccount),
    });

export const firebaseMessaging = getMessaging(firebaseApp);

export default firebaseApp;
