/**
 * Mints a local session cookie for a chosen phone, so the signed-in pages can
 * be screenshotted. Uses the project's own service account exactly as
 * /api/session does: custom token -> ID token -> session cookie. Read-only:
 * nothing here writes to Firestore.
 */
import fs from "node:fs";
import path from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const root = process.argv[2];
const uid = process.argv[3];

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);

// Same "\n" unescaping the app does in lib/firebase/admin.ts — shells turn the
// literal backslash-n inside the private key into two characters, and cert()
// rejects it with an opaque OpenSSL error otherwise.
const svc = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
if (typeof svc.private_key === "string") {
  svc.private_key = svc.private_key.replace(/\\n/g, "\n");
}
initializeApp({ credential: cert(svc) });

const custom = await getAuth().createCustomToken(uid);

const res = await fetch(
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${env.NEXT_PUBLIC_FIREBASE_API_KEY}`,
  {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  },
);
const body = await res.json();
if (!body.idToken) {
  console.error("exchange failed:", JSON.stringify(body).slice(0, 300));
  process.exit(1);
}

const cookie = await getAuth().createSessionCookie(body.idToken, {
  expiresIn: 60 * 60 * 1000,
});
console.log(cookie);
