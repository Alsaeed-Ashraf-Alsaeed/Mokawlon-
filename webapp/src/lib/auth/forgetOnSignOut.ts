// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What this browser keeps for a person, forgotten when they are signed out of it: the offer drafts (the offer plan, §14.8), so
 * the next person to sign in on this device finds none of them. The app's `resetToGuest` does it with `QuoteDrafts.forgetAll`
 * — the local half of a sign-out, whether the person pressed «خروج» or the API ended the session.
 *
 * The model is loaded when a sign-out happens, not with the page: the account menu sits in every page's header, and the
 * offer sheet's model is not its to carry. A browser that refuses its storage keeps nothing to forget.
 */
export async function forgetOnSignOut(): Promise<void> {
  try {
    const { forgetAllQuoteDrafts } = await import("@/components/quote/quoteSheetModel");
    forgetAllQuoteDrafts();
  } catch {
    // A chunk that did not load is a draft left, not a sign-out refused.
  }
}
