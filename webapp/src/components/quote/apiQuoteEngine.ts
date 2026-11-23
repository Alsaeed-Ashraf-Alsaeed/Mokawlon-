// منصة مقاولون — the public funnel's sign-in on the new backend (W-2l): the session is the API's cookie, verified on the server,
// so there is nothing for the browser to correct; the code and a new number's account are the sign-in's own (A1-A3, W-1's
// apiEngine: the account made as a customer, with the texts' acceptance the form asks for). An account on the new backend is the
// project's customer: the API files the project under the signed-in account, so no name is asked of a number that already has one.
// The code goes by WhatsApp or, picked as on /login, by a text message Firebase sends (owner, 7 Nov, first-hand: "app sender for the
// whatsapp and firebase for sms"), both the sign-in's own engine's. The project is NOT sent here (0511): the funnel draws the one
// project form after the sign-in, and its engine sends ONE D3 with the full brief.
import { apiEngine } from "@/components/auth/apiEngine";
import { PUBLISH_FAILED, type QuoteAccount, type QuoteEngine } from "./quoteEngine";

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

  sms: true,

  send: (phone, channel) => apiEngine.send(phone, channel),

  async verify(phone, code, channel) {
    const done = await apiEngine.verify(phone, code, channel);
    if (done.ok === "wall") return done;
    if (!done.ok) return done;
    return { ok: true, ...SIGNED_IN };
  },

  async register(ticket, name) {
    return apiEngine.register ? apiEngine.register(ticket, name, "customer") : { ok: false, message: PUBLISH_FAILED };
  },

  // The account was made at the wall (`register`): the API files a project under it.
  async makeAccount() {
    return { ok: true };
  },
};
