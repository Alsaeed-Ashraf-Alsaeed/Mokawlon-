// منصة مقاولون — the request-for-quote flow on the new backend (W-2l). The session is the API's cookie, verified on the
// server, so there is nothing for the browser to correct; the code and a new number's account are the sign-in's own
// (A1-A3, W-1's apiEngine: the account made as a customer, with the texts' acceptance the form asks for); and the request
// is the project composer's (W-2k): its photos re-encoded and put to the store once the number is proven, its draft
// requestDraftToApi's, sent to D3 and born pending. An account on the new backend is the request's customer: the API
// files the request under the signed-in account, so no name is asked of a number that already has one. The code goes
// by WhatsApp or, picked as on /login, by a text message Firebase sends (owner, 7 Nov, first-hand: "app sender for the
// whatsapp and firebase for sms"), both the sign-in's own engine's.
import { apiEngine } from "@/components/auth/apiEngine";
import { apiRequestEngine, requestBody, requestMessage } from "@/components/me/apiRequestEngine";
import { postRequest } from "@/lib/api/requests";
import { MAX_REQUEST_IMAGES } from "@/lib/models/askedService";
import { uploadFailureLine } from "@/lib/uploadRefused";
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

  similarOpen: (details) => apiRequestEngine.similarOpen(details, null),

  async publish(f) {
    try {
      // In display order, one at a time, as Firebase's flow sends them.
      const photos: { url: string; uploadId: string | null }[] = [];
      for (const file of f.photos.slice(0, MAX_REQUEST_IMAGES)) {
        try {
          photos.push(await apiRequestEngine.upload(file));
        } catch (e) {
          return { ok: false, message: uploadFailureLine(e) };
        }
      }
      const drafted = await requestBody({
        typeKey: "", scope: "", specs: {}, city: f.city, locationUrl: "", lat: null, lng: null, budgetMin: String(f.budgetMin),
        budgetMax: String(f.budgetMax), services: f.services, isUrgent: f.isUrgent, details: f.details, photos,
      });
      if (!drafted.ok) return drafted;
      const sent = await postRequest(drafted.body);
      if (!sent.ok) return { ok: false, message: requestMessage(sent.error) };
      // The full brief is the project's edit with ?enrich=1, by its id on the new backend (W-2m). D3 files a project
      // pending: a moderator opens it, and the database announces it to contractors then (0264).
      return {
        ok: true,
        enrich: `/me/requests/${encodeURIComponent(sent.data.id)}/edit?enrich=1`,
        pending: sent.data.status === "pending",
      };
    } catch {
      return { ok: false };
    }
  },
};
