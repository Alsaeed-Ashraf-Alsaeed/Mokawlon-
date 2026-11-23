// منصة مقاولون — Firebase's funnel session: the account read from `users/{phone}` and written when there is none yet (W-2l). The sign-in is
// `PhoneOtpFlow`'s (the site's one, whose Firebase engine sends the code through the Cloud Functions and exchanges its token), and the project is
// not written here (0511): the funnel draws the one project form after the sign-in, whose own request engine writes it.
import { doc, getDoc, setDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "@/lib/firebase/client";
import { riyadhStamp } from "@/lib/models/askedService";
import { keepDigits } from "@/lib/digits";
import type { QuoteAccount, QuoteEngine } from "./quoteEngine";

/** One read, doing three jobs: whether to ask for a name, whether an account has to be created, and what name to file
 *  the request under for somebody who already has one. */
async function accountOf(phone: string): Promise<QuoteAccount> {
  const snap = await getDoc(doc(db, "users", phone));
  const existingName = snap.exists() ? String(snap.data()?.name ?? "").trim() : "";
  return { name: existingName, exists: snap.exists(), needsName: !existingName };
}

export const firebaseQuoteEngine: QuoteEngine = {
  watchSession(sessionPhone, set) {
    return onAuthStateChanged(auth, (user) => {
      // A uid that disagrees with the cookie is a half-swapped session, not a
      // login. Treat it as nobody rather than guessing which one is current.
      const ok =
        user !== null &&
        sessionPhone !== null &&
        keepDigits(user.uid) === keepDigits(sessionPhone);
      set(ok ? sessionPhone : null);
    });
  },

  account: accountOf,

  /**
   * The account a project is filed under, written when there is none yet. Only then: a contractor who posts a request from here
   * already has a profile, and merging a name into it would quietly rewrite the one they published. The city is none yet — the
   * brief is asked after the sign-in, and the project carries its own.
   */
  async makeAccount(who) {
    if (who.hasAccount) return { ok: true };
    try {
      await setDoc(doc(db, "users", who.phone), {
        phone: who.phone,
        name: who.name,
        location: "",
        wasCustomer: true,
        date: riyadhStamp(),
        imageUrl: "",
        aboutMe: "",
        isAvailable: true,
        services: [],
      });
      return { ok: true };
    } catch {
      return { ok: false, message: "تعذر إتمام الطلب، برجاء المحاولة مرة أخرى" };
    }
  },
};
