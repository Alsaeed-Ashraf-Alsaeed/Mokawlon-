// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { NAFATH_COOKIE } from "@/lib/nafath";
import { signInFrom } from "@/lib/auth/signInMode";

/**
 * Turns a Firebase ID token into an HTTP-only session cookie, and back again.
 *
 * The browser holds its own Firebase session in IndexedDB, but a Server
 * Component cannot read that — it only sees cookies. Without this exchange
 * every server render is anonymous, which means no personalised SSR and no
 * server-side authorisation check on `/admin`.
 *
 * The cookie is HTTP-only so that a script injected into the page cannot read
 * it, `secure` outside development so it never crosses plain HTTP, and
 * `sameSite: lax` so it is not sent on cross-site POSTs — the cheapest CSRF
 * defence available, and enough here because every mutation goes to Firestore
 * with its own credential rather than to a cookie-authenticated endpoint.
 */

export const runtime = "nodejs";

/** Firebase caps session cookies at 14 days. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export const SESSION_COOKIE = "mokawlon_session";

/**
 * A companion cookie holding nothing but the signed-in phone number, readable
 * by client JavaScript.
 *
 * It carries **no authority**. Authority lives entirely in {@link
 * SESSION_COOKIE}, which is HTTP-only and verified server-side on every use;
 * forging this one gets you a header that says "حسابي" and a `/me` page that
 * still 307s you to sign in.
 *
 * It exists for weight. Without it the header has to ask Firebase Auth who is
 * signed in, which pulls the Firebase SDK — 668 KB — into every page including
 * the static, server-rendered ones that never touch Firestore.
 */
export const UID_COOKIE = "mokawlon_uid";

/**
 * The same arrangement for the النفاذ badge — see `NAFATH_COOKIE` in
 * `@/lib/nafath` for why the header cannot read it from Firestore, and why
 * forging it buys nothing but the absence of a red dot.
 *
 * Costs exactly one document read, at sign-in, on a path that has already spent
 * two round trips verifying a token. A read on every page render would not have
 * been worth a dot.
 */

export async function POST(request: Request) {
  // While visitors sign in on the new backend (`MOKAWLON_SIGN_IN=api`) no Firebase session is
  // minted: a `mokawlon_session` would open nothing there (the proxy's gate reads `mk_at`), and
  // the server doors that read it refuse (`refuseFirebaseIdentity`). Refused before the body is
  // read or the Admin SDK is asked. DELETE stays: clearing a Firebase cookie left from before is
  // harmless in either mode.
  if (signInFrom(process.env) === "api") {
    return NextResponse.json({ error: "firebase_sign_in_off" }, { status: 409 });
  }

  let idToken: unknown;
  try {
    ({ idToken } = (await request.json()) as { idToken?: unknown });
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  if (typeof idToken !== "string" || !idToken) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  try {
    // Verify before minting. `checkRevoked` costs a lookup but means a session
    // cookie is never issued off a token whose user was just deleted.
    const decoded = await adminAuth().verifyIdToken(idToken, true);

    // The uid is the phone number. Anything else means the token was minted by
    // something other than `verifyOtp`, which should be impossible — refuse
    // rather than trust it.
    if (!/^\+\d{8,15}$/.test(decoded.uid)) {
      return NextResponse.json({ error: "unexpected_uid" }, { status: 403 });
    }

    const sessionCookie = await adminAuth().createSessionCookie(idToken, {
      expiresIn: MAX_AGE_MS,
    });

    const jar = await cookies();
    const options = {
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax" as const,
      path: "/",
      maxAge: MAX_AGE_MS / 1000,
    };

    jar.set(SESSION_COOKIE, sessionCookie, { ...options, httpOnly: true });
    // Deliberately readable: it is display state, not a credential.
    jar.set(UID_COOKIE, decoded.uid, { ...options, httpOnly: false });

    // A failed read leaves the cookie unset, and unset means "unknown" rather
    // than "unverified" — so a Firestore hiccup cannot put a red dot on an
    // account that has done nothing wrong. Sign-in must not fail over a dot.
    try {
      const snap = await adminDb().collection("users").doc(decoded.uid).get();
      const verified = snap.data()?.nafathVerified === true;
      jar.set(NAFATH_COOKIE, verified ? "1" : "0", {
        ...options,
        httpOnly: false,
      });
    } catch (e) {
      console.error("nafath badge cookie", e);
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "invalid_token" }, { status: 401 });
  }
}

export async function DELETE(request: Request) {
  // Same-origin only. `SameSite=Lax` already keeps the cookie off a cross-site
  // request, and a `DELETE` needs a CORS preflight, so this is belt on top of
  // braces — but it is a state-changing endpoint, and the check is one header.
  // `Sec-Fetch-Site` is absent on very old browsers; absent is allowed.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "cross_site" }, { status: 403 });
  }
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(UID_COOKIE);
  jar.delete(NAFATH_COOKIE);
  return NextResponse.json({ ok: true });
}
