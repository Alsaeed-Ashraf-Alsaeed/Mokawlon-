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

/**
 * App Check, which is what turns "the rules say who may write this" into "and
 * the caller is our app".
 *
 * ## What it is for here
 *
 * `firestore.rules` authenticates a USER — `request.auth.uid` comes from a
 * token Firebase signed — and that is the whole of it. Nothing anywhere
 * establishes that the caller is this website or the phone app rather than a
 * script holding the same public config, and the public config ships to every
 * visitor by design. Every per-address ceiling in `functions/index.js` says as
 * much out loud: `callerIp` "throttles rather than authorises", and the note
 * above it names App Check as the thing that would make it a guarantee.
 *
 * ## Why it is opt-in rather than simply on
 *
 * A provider that is not registered in the Firebase console does not fail
 * quietly — it fails every attestation, and once enforcement is switched on at
 * the project the whole product stops working at once for everybody. So the
 * key comes from the environment and the whole block is skipped when it is
 * absent: an unconfigured deploy behaves exactly as it did before this
 * existed.
 *
 * The rollout is: set the key here and in the app, watch the **unverified**
 * counts in the console fall to nothing, and only then turn enforcement on.
 * Turning enforcement on first is how you take the site down.
 *
 * `isTokenAutoRefreshEnabled` because a token lives about an hour and a
 * contractor leaves the tab open for longer than that.
 */
function startAppCheck(app: FirebaseApp): void {
  const siteKey = process.env.NEXT_PUBLIC_APPCHECK_SITE_KEY;
  if (!siteKey || typeof window === "undefined") return;

  // Imported lazily and deliberately: the App Check bundle and the reCAPTCHA
  // script it loads are dead weight on a deploy that has no key, and this
  // module is imported by every client component in the product.
  void import("firebase/app-check").then(
    ({ initializeAppCheck, ReCaptchaEnterpriseProvider }) => {
      try {
        initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(siteKey),
          isTokenAutoRefreshEnabled: true,
        });
      } catch {
        // Already initialised on a re-render, or the provider refused. Neither
        // is worth breaking a page over: with enforcement off the request
        // still succeeds, and with it on the failure belongs in the console's
        // metrics rather than in a user's face.
      }
    },
    () => {},
  );
}

startAppCheck(firebaseApp);

export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);
export const storage: FirebaseStorage = getStorage(firebaseApp);
