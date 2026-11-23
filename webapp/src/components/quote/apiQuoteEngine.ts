// منصة مقاولون — the public funnel's session on the new backend (W-2l): the session is the API's cookie, verified on the server, so there is nothing
// for the browser to correct, and an account on the new backend is the project's customer — the API files the project under the signed-in account, so no
// name is asked of a number that already has one. The sign-in is `PhoneOtpFlow`'s (the code by WhatsApp or SMS, a new number's wall made as a customer),
// and the project is NOT sent here (0511): the funnel draws the one project form after the sign-in, whose engine sends ONE D3 with the full brief.
import type { QuoteAccount, QuoteEngine } from "./quoteEngine";

/** A proven number on the new backend: its account is there, and the API knows its name. */
const SIGNED_IN: QuoteAccount = { name: "", exists: true, needsName: false };

export const apiQuoteEngine: QuoteEngine = {
  watchSession(sessionPhone, set) {
    set(sessionPhone);
    return () => {};
  },

  async account() {
    return SIGNED_IN;
  },

  // The account was made at the wall (`register`): the API files a project under it.
  async makeAccount() {
    return { ok: true };
  },
};
