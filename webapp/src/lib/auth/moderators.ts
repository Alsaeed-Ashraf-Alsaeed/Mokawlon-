// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Who may moderate.
 *
 * ## This list now exists in FOUR places and they must not drift
 *
 *   mobile-app/lib/data.dart      `Moderators.phones`
 *   firestore.rules               `isModerator()`
 *   firestore.rules.previous      `isModerator()` (kept for rollback)
 *   here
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
  // The owner's second number — see the note in `functions/index.js`.
  "+393802027466",
];

/** Compared by digits: a uid is `+966…` while a stored phone may not be, and a
 *  `+` of difference must not silently deny a real moderator. */
export function isModerator(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const digits = phone.replace(/\D/g, "");
  return MODERATOR_PHONES.some((m) => m.replace(/\D/g, "") === digits);
}
