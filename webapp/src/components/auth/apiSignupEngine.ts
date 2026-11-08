// منصة مقاولون — the signup form on the new backend, step for step the app's API build's signup (55b:
// otp_page.dart after the code, AuthCubit.completeApiSignUp): A1 sends the code with no question asked first;
// A2 checks it and is the first to say whether the number has an account. A number that has one is signed in
// to it and told so; nothing is created. A new one gets its account from the form: A3 with the name, the role and
// the acceptance of the terms and the privacy policy the form asked for (by the versions this site shows), then its
// city (B2) and, for a contractor, its trades (B3), each resolved through the API's catalogue.
//
// The code goes by WhatsApp or, when the person picks «أو عبر رسالة نصية», by a text message Firebase sends (owner,
// 7 Nov, first-hand: "app sender for the whatsapp and firebase for sms"), as on /login and the app's welcome screen:
// both through the sign-in's own engine (apiEngine), so the SMS half is fetched only when it is used, and its proof
// answers as A2 does — signed in, or the wall's ticket A3 spends.
import { register } from "@/lib/api/auth";
import { apiMessage } from "@/lib/api/messages";
import { LEGAL_VERSIONS } from "@/lib/legalVersions";
import { cityIdFor, prefetchCatalogues, tradeIdsFor } from "@/lib/api/catalogues";
import { patchMyCity, putMyTrades } from "@/lib/api/me";
import { apiEngine } from "./apiEngine";
import type { SignupEngine } from "./signupEngine";

/** The app's toast when a signup's number already has an account (otp_page.dart), shown before going on. */
export const ALREADY_REGISTERED_SIGNED_IN = "هذا الرقم مستخدم مسبقاً، تم تسجيل دخولك";

export const apiSignupEngine: SignupEngine = {
  sms: true,

  send: (phone, channel) => apiEngine.send(phone, channel),

  // The catalogues the profile is resolved through, fetched while the code travels, so the signup does not
  // wait for them after A3.
  prepare() {
    prefetchCatalogues();
  },

  async finish(phone, code, profile, channel) {
    const v = await apiEngine.verify(phone, code, channel);
    if (v.ok === false) return v;
    if (v.ok === true) return { ok: true, notice: ALREADY_REGISTERED_SIGNED_IN };

    const r = await register(v.ticket, profile.name, profile.kind, LEGAL_VERSIONS);
    if (!r.ok) return { ok: false, message: apiMessage(r.error) };

    // From here the account EXISTS and the cookies are set, so a refusal of the writes below is not a failed
    // signup: the ticket is spent, and a retry would meet «انتهت صلاحية التسجيل» for an account that is there.
    // They are best effort, as the app's are, and each its own: a city refused says nothing about the trades.
    // A word the catalogue does not know is not sent. The commercial register number goes nowhere: the new
    // backend has no field for it, and the app's API build does not send it either.
    try {
      const cityId = await cityIdFor(profile.city);
      if (cityId !== null) await patchMyCity(cityId);
    } catch {
      // the profile page is where a missing city is set later
    }
    if (profile.kind === "contractor") {
      try {
        const tradeIds = await tradeIdsFor(profile.services);
        if (tradeIds.length > 0) await putMyTrades(tradeIds);
      } catch {
        // and the trades
      }
    }
    return { ok: true };
  },
};
