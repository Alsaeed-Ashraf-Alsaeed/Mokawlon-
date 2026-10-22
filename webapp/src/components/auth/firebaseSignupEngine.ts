// منصة مقاولون — the signup form on Firebase: the Cloud Functions send and check the WhatsApp code, the custom
// token becomes the Firebase session, and the account is the `users` document, written only once the number is
// proven. Moved here unchanged from SignupForm when the form learned to run either sign-in (W-1e), with its own
// wording, which is not the sign-in form's (`./firebaseEngine`).
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import { riyadhStamp } from "@/lib/models/askedService";
import { welcome } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";
import type { SignupEngine } from "./signupEngine";

/** The OTP screen's wording. Anything unlisted falls through to the generic
 *  message — never to "wrong code", which would burn the attempt cap. */
export const SIGNUP_OTP_COPY: Record<string, string> = {
  wrong_code: "الكود الذي أدخلته خاطئ",
  expired: "انتهت صلاحية الكود, برجاء طلب كود جديد",
  too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد",
  no_pending_code: "لا يوجد كود فعال, برجاء طلب كود جديد",
};

export const SIGNUP_OTP_FALLBACK = "تعذر التحقق من الكود حالياً، برجاء المحاولة بعد قليل";

/**
 * The order matters and is the app's: collect the form, send the code, verify
 * it, sign in, *then* write the document. The account is only created once the
 * number is proven, so a half-finished signup leaves nothing behind.
 *
 * The document written is exactly `UserModel.toJson()` at signup, and what it
 * **omits** is as load-bearing as what it includes: `verificationStatus`,
 * `verifiedAt`, `verificationNote`, `commulativeRating`, `ratingCount`,
 * `ratingScore`, `criteriaAvg`, `assessments` and `comments` are all absent.
 * Sending even `commulativeRating: null` makes the rules' `serverOwnedOnCreate`
 * deny the create outright.
 */
export const firebaseSignupEngine: SignupEngine = {
  async send(phone) {
    try {
      // NOT checked here, deliberately. The existence check used to run before
      // the code was sent, which made this form a public oracle: type any
      // number, signed out, and learn whether that person has an account —
      // including customers, who appear in no directory. It runs after the
      // code is verified instead (`finish`), where only the number's owner
      // can ask. The cost is one WhatsApp code sent to somebody who already
      // has an account; `requestOtp` meters that per number and per address.
      const result = await requestOtp(phone);
      return result.success ? { ok: true } : { ok: false, message: result.message };
    } catch {
      return { ok: false, message: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت" };
    }
  },

  async finish(phone, code, profile) {
    const contractor = profile.kind === "contractor";
    try {
      const result = await verifyOtp(phone, code);
      if (!result.success) {
        return { ok: false, message: SIGNUP_OTP_COPY[result.errorCode ?? ""] ?? SIGNUP_OTP_FALLBACK };
      }
      // The session has to exist before the write: `allow create: if
      // isOwner(phone)` means an unauthenticated create is refused.
      if (!(await signIn(result.token, phone))) {
        return { ok: false, message: "تعذر إنشاء الجلسة، برجاء المحاولة مرة أخرى" };
      }

      // The number is proven: now it is the owner asking, and the answer is
      // theirs to have. An existing account is signed in, not overwritten.
      const existing = await getDoc(doc(db, "users", phone));
      if (existing.exists()) return { ok: true };

      await setDoc(doc(db, "users", phone), {
        name: profile.name.trim(),
        location: profile.city.trim(),
        // `date` is the directory's sort key — `orderBy("date","desc")` in
        // every listing, and the pagination cursor — so the format is not
        // cosmetic. `riyadhStamp` is what the app writes and what
        // `QuoteRequestForm` writes when it creates a user; the UTC ISO string
        // that used to be here sorted a web signup three hours down a
        // newest-first list it should have been heading.
        date: riyadhStamp(),
        serial: contractor && profile.isCompany ? profile.serial.trim() : "",
        services: contractor ? profile.services : [],
        phone,
        stars: "",
        wasCustomer: !contractor,
        jobsDone: [],
        imageUrl: "",
        hourlyRate: "",
        goods: [],
        aboutMe: "",
        projects: [],
        isAvailable: true,
        quoteResponses: 0,
        quoteResponseMinutes: 0,
      });

      // The one event a user receives about their own action, and it earns
      // that: it is what proves notifications work at all. Written to their own
      // inbox — `firestore.rules` admits it under `isOwner` — so it is waiting
      // in the bell whether they carry on here or open the app next, and it
      // reaches their phone the moment they grant permission there.
      void notify(phone, welcome({ name: profile.name.trim(), isCustomer: !contractor }));

      return { ok: true };
    } catch {
      return { ok: false, message: "تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى" };
    }
  },
};
