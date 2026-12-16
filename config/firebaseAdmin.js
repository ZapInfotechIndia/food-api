import admin from 'firebase-admin';
import fs from 'node:fs';
import path from 'node:path';

const serviceAccountPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    path.resolve('config/serviceAccountKey.json');

const serviceAccount = JSON.parse(
    fs.readFileSync(serviceAccountPath, 'utf8'),
);

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
    });
}

export const firebaseAuth = admin.auth();

export const firebaseMessaging = admin.messaging();

export default admin;