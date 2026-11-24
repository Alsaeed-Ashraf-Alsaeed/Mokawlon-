// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What this browser keeps for a person, forgotten when they are signed out of it: the offer drafts (the offer plan, §14.8), so
 * the next person to sign in on this device finds none of them. The app's `resetToGuest` does it with `QuoteDrafts.forgetAll`
 * — the local half of a sign-out, whether the person pressed «خروج» or the API ended the session.
 *
 * The unsent hearts go too (`forgetAllMarks`: the contractors a visitor pressed and the list did not take, kept under their account for the
 * next read; the round 17 review's L6), when it is the person who leaves: «خروج» and a deleted account. A sign-in the API ended
 * (`SignInEnded`) keeps them (`presses: false`): that person did not leave, and the same account's next sign-in sends them, as the app's
 * marks are sent; another account never does (they are scoped by the account's id).
 *
 * The model is loaded when a sign-out happens, not with the page: the account menu sits in every page's header, and the
 * offer sheet's model is not its to carry. A browser that refuses its storage keeps nothing to forget.
 */
import { signInChangedHands } from "@/lib/auth/signedInMark";

export async function forgetOnSignOut(options: { presses?: boolean } = {}): Promise<void> {
  // The person leaves: what waits to be sent as them is not sent as whoever signs in next (`signInHands`). Not when the API ended the session.
  if (options.presses !== false) signInChangedHands();
  try {
    const { forgetAllQuoteDrafts } = await import("@/components/quote/quoteSheetModel");
    forgetAllQuoteDrafts();
  } catch {
    // A chunk that did not load is a draft left, not a sign-out refused.
  }
  if (options.presses === false) return;
  try {
    const { CONTRACTOR_MARKS_KEY, forgetAllMarks } = await import("@/lib/savedPending");
    forgetAllMarks([CONTRACTOR_MARKS_KEY]);
  } catch {
    // The same: a press left, not a sign-out refused.
  }
}
