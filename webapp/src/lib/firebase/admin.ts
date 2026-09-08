// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * The server-side Firebase app, used by Server Components and route handlers
 * to render public pages.
 *
 * ## Read this before using it
 *
 * The Admin SDK **ignores `firestore.rules` entirely**. Every filter the rules
 * apply for the phone app — blocked users, unverified contractors, reported or
 * hidden content — is not applied here. Nothing stops a query written on this
 * client from publishing, on a page Google will index, exactly what the app
 * deliberately hides.
 *
 * So: never hand a raw collection query straight to a public page. Read through
 * the helpers in `src/lib/data/*`, which carry the visibility filters the rules
 * would otherwise have enforced, and add a filter there rather than at the call
 * site — one place to audit beats forty.
 *
 * Anything acting *as a signed-in user* belongs on the client SDK instead,
 * where the rules still apply.
 */
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getAuth, type Auth } from "firebase-admin/auth";

const APP_NAME = "mokawlon-admin";

function credentials() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT is not set. Server-rendered pages cannot read " +
        "Firestore without it. Add the service-account JSON to .env.local " +
        "locally and to the Vercel project's environment variables in " +
        "production — see webapp/README.md.",
    );
  }

  // Vercel's env editor keeps the JSON on one line, and shells commonly turn
  // the literal "\n" inside the private key back into two characters. Undo
  // that here or `cert()` rejects the key with an opaque OpenSSL error.
  const parsed = JSON.parse(raw) as { private_key?: string; [k: string]: unknown };
  if (typeof parsed.private_key === "string") {
    parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
  }
  return cert(parsed as Parameters<typeof cert>[0]);
}

function adminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  return initializeApp({ credential: credentials() }, APP_NAME);
}

export const adminDb = (): Firestore => getFirestore(adminApp());
export const adminAuth = (): Auth => getAuth(adminApp());
