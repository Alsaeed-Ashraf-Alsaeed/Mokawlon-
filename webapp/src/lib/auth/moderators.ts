// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Who may moderate — the FIRST of two factors.
 *
 * ## This list exists in FOUR places and they must not drift
 *
 *   firestore.rules               `isModerator()`
 *   storage.rules                 `verificationDocs/` read
 *   backend/functions/index.js            `MODERATOR_PHONES`
 *   here
 *
 * A fifth was the app's `Moderators.phones` (mobile-app/lib/data.dart). It defines no moderator any more: the app
 * has one build, the new backend's, and draws الإدارة from B1's standing — the database's own list (0346) — so its
 * copy of these numbers feeds only the support sheet (rev22's API-ONLY A-6, 24554e0c). The new backend's moderators
 * are that database list, not this one.
 *
 * A sixth used to be listed — `firestore.rules.previous`, a tracked copy of the
 * permissive ruleset kept to roll back to. It was deleted on purpose; see
 * `backend/rules-tests/README.md`. Do not go looking for it, and do not recreate it to
 * satisfy this comment.
 *
 * ## And being on it is no longer sufficient
 *
 * A uid here is a phone number, and the only proof of a phone number in this
 * product is a code sent to it — so this list plus a SIM was the entire admin
 * surface. `isModerator()` in `firestore.rules` now also requires a live
 * `modUntil` claim, written by `elevateModerator` after checking a TOTP code
 * against a secret held in `serverConfig`, which no client may read.
 *
 * This function is unchanged and still answers the first question only. The
 * second is `elevated` from `currentSession()` in `@/lib/auth/server`, and
 * **every caller on this side needs both** — the Admin SDK bypasses the rules,
 * so nothing else will check it for us.
 *
 * The app decides whether a control is drawn; the rules decide whether the
 * write lands. Adding a moderator to one and not the others produces a button
 * that fails, or a permission nobody can use.
 *
 * ## Why a list in a bundle is not the security boundary
 *
 * This ships to every visitor and is trivially readable, exactly as the Dart
 * one ships inside a binary. That is fine, and it is fine for the same reason:
 * knowing *who* a moderator is does not let you act as one. `request.auth.uid`
 * is what the rules check, and a uid comes from a token signed with the
 * project's private key.
 *
 * So this is used for two things and never a third: deciding what to draw, and
 * — critically — gating the **server-side** reads on `/admin`. The Admin SDK
 * bypasses `firestore.rules` entirely, so `allow read: if isModerator()` on
 * `reports` and `verificationRequests` protects the phone app and protects
 * nothing here. On this side that check is ours to make, and if it is missing
 * the moderation queues become world-readable.
 */

export const MODERATOR_PHONES: readonly string[] = [
  "+966559020008",
  "+966539783865",
  // The owner's second number — see the note in `backend/functions/index.js`.
  "+393802027466",
];

/** Compared by digits: a uid is `+966…` while a stored phone may not be, and a
 *  `+` of difference must not silently deny a real moderator. */
export function isModerator(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const digits = phone.replace(/\D/g, "");
  return MODERATOR_PHONES.some((m) => m.replace(/\D/g, "") === digits);
}
