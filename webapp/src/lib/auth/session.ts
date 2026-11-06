// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Sign-in, ported from
 * `mobile-app/lib/data/web_services/users_firestore/session.dart` (the app's Firebase build, removed in API-ONLY f4894927).
 *
 * `verifyOtp` mints a custom token whose uid is the phone number. Exchanging it
 * here is what finally gives Firestore an identity its rules can check.
 *
 * The uid being a phone number is not a weakness: a client never *claims* a
 * uid, it presents a token signed with the project's private key, which lives
 * in Google's IAM and never in the browser. A token that is unsigned, or signed
 * by anyone else, is refused by Firebase.
 *
 * The token is a bearer credential, so it is exchanged and dropped. Nothing
 * here writes it to storage or to a log.
 */
import { signInWithCustomToken, signOut as fbSignOut } from "firebase/auth";
import { auth } from "@/lib/firebase/client";

/**
 * Compares two phone numbers by digits alone.
 *
 * The uid is `+` followed by digits, while callers hold the number in whatever
 * shape the form collected it. A `+` of difference must not quietly turn the
 * ownership check below into a no-op.
 */
const sameNumber = (a: string, b: string): boolean =>
  a.replace(/\D/g, "") === b.replace(/\D/g, "");

/**
 * Exchanges `token` for a Firebase session, then mints the server-side session
 * cookie that Server Components read.
 *
 * `expectedUid` is the number the user just proved they control. It is checked
 * against the resulting session because a leftover session from a previous user
 * would otherwise satisfy "someone is signed in" and log this one in as them.
 *
 * Returns whether a session now exists. A null token counts as failure: the
 * server reports `success` even when the mint failed, and a verification
 * without a credential is not a login.
 */
export async function signIn(
  token: string | null | undefined,
  expectedUid: string,
): Promise<boolean> {
  if (!token) return false;

  try {
    const credential = await signInWithCustomToken(auth, token);
    const user = credential.user;
    if (!user || !sameNumber(user.uid, expectedUid)) {
      await fbSignOut(auth).catch(() => {});
      return false;
    }

    // The server cookie is what lets a Server Component know who is asking.
    // Without it the browser is signed in but every server render is anonymous.
    const idToken = await user.getIdToken();
    const res = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
    });
    if (!res.ok) {
      await fbSignOut(auth).catch(() => {});
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

/** Clears both the Firebase session and the server cookie. */
export async function signOut(): Promise<void> {
  await Promise.allSettled([
    fbSignOut(auth),
    fetch("/api/session", { method: "DELETE" }),
  ]);
}

/** The signed-in phone number, or null. This is the uid, so it is what
 *  `request.auth.uid` carries in a security rule. */
export const currentPhone = (): string | null => auth.currentUser?.uid ?? null;
