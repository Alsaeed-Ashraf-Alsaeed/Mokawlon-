// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The browser-side Firebase app.
 *
 * Config values are the same ones `mobile-app/lib/firebase_options.dart` holds
 * for the `web` platform. They are public by design — a Firebase web config is
 * shipped to every visitor and is not a secret — but they live in
 * `NEXT_PUBLIC_*` env vars anyway so that a staging project can be pointed at
 * without editing code.
 *
 * What actually protects the data is `firestore.rules`, not this config.
 */
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getStorage, type FirebaseStorage } from "firebase/storage";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

/**
 * Next renders modules more than once per process, and `initializeApp` throws
 * on a duplicate name, so reuse whatever is already there.
 */
export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(config);

export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);
export const storage: FirebaseStorage = getStorage(firebaseApp);
