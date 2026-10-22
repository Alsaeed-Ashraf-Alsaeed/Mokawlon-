// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

import { cookies } from "next/headers";
import { adminAuth } from "@/lib/firebase/admin";
import { SESSION_COOKIE } from "@/app/api/session/route";
import { refuseFirebaseIdentity } from "./signInMode";

/**
 * Who is asking, on the server.
 *
 * Returns the caller's phone number — which is their Firebase uid, and so the
 * same value `request.auth.uid` carries in a security rule — or null when the
 * request is anonymous.
 *
 * Verified on every call rather than cached. A revoked session must stop
 * working immediately, and a moderator page that trusts a stale decode is a
 * privilege-escalation bug rather than a slow page.
 *
 * Refused while visitors sign in on the new backend (`MOKAWLON_SIGN_IN=api`), as are the two
 * below: a page that still asks this is not wired to the new sign-in yet, and fails by name
 * (`refuseFirebaseIdentity` in `./signInMode`) instead of sending its visitor to /login.
 */
export async function currentPhone(): Promise<string | null> {
  refuseFirebaseIdentity(process.env, "currentPhone()");
  const jar = await cookies();
  const cookie = jar.get(SESSION_COOKIE)?.value;
  if (!cookie) return null;

  try {
    const decoded = await adminAuth().verifySessionCookie(cookie, true);
    return decoded.uid;
  } catch {
    // Expired, revoked, or forged. All three are "not signed in".
    return null;
  }
}

/** Throws unless someone is signed in. For server actions and route handlers. */
export async function requirePhone(): Promise<string> {
  refuseFirebaseIdentity(process.env, "requirePhone()");
  const phone = await currentPhone();
  if (!phone) throw new Error("unauthenticated");
  return phone;
}

/**
 * Who is asking, and whether they have passed the second factor.
 *
 * `elevated` is the `modUntil` claim `elevateModerator` writes after checking a
 * TOTP code, read back out of the session cookie. It is the same value
 * `isModerator()` in `firestore.rules` tests, and it has to be checked here
 * separately for the reason that runs through this whole side of the codebase:
 * **the Admin SDK ignores the rules**, so every guard the rules apply for the
 * phone app is ours to make again on the server.
 *
 * A moderator whose phone number was taken over has a valid session and a
 * `false` here. That is the entire point of it.
 *
 * The claim rides in the cookie, and `createSessionCookie` bakes claims in at
 * mint time — so a browser that elevates must re-mint the cookie
 * (`getIdToken(true)`, then POST `/api/session`) or this keeps reporting the
 * state at sign-in. `ElevateForm` does exactly that.
 */
export async function currentSession(): Promise<{
  phone: string | null;
  elevated: boolean;
}> {
  refuseFirebaseIdentity(process.env, "currentSession()");
  const jar = await cookies();
  const cookie = jar.get(SESSION_COOKIE)?.value;
  if (!cookie) return { phone: null, elevated: false };

  try {
    const decoded = await adminAuth().verifySessionCookie(cookie, true);
    const until = decoded.modUntil;
    return {
      phone: decoded.uid,
      elevated: typeof until === "number" && until * 1000 > Date.now(),
    };
  } catch {
    return { phone: null, elevated: false };
  }
}
