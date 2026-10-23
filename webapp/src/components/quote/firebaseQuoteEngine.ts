// منصة مقاولون — Firebase's request-for-quote flow: the form's own calls, moved word for word (W-2l). The WhatsApp code
// through the Cloud Functions (`@/lib/auth/otp`), its custom token exchanged for the session (`@/lib/auth/session`),
// the account read from `users/{phone}`, the warning's one bounded read, and the request — with the account behind it
// when there is none yet — written with the client SDK, the photos uploaded then, once the bucket will take them.
import { collection, doc, getDoc, getDocs, limit as fbLimit, orderBy, query, setDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "@/lib/firebase/client";
import { requestOtp, verifyOtp } from "@/lib/auth/otp";
import { signIn } from "@/lib/auth/session";
import { askedServiceFromJson, isOpen as requestIsOpen, MAX_REQUEST_IMAGES, riyadhStamp } from "@/lib/models/askedService";
import { uploadPublicImage } from "@/lib/uploadImage";
import { keepDigits } from "@/lib/digits";
import type { QuoteAccount, QuoteEngine } from "./quoteEngine";

const MAX_TRADES = 5;

/** Collapses whitespace so a retyped duplicate compares equal to the original.
 *  Narrower than the app's `normalizeArabic` fold, which is not ported: this
 *  catches the case that actually happens — the same request posted twice. */
const collapse = (s: string): string => s.trim().replace(/\s+/g, " ");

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

  async send(phone) {
    try {
      const result = await requestOtp(phone);
      if (!result.success) return { ok: false, message: result.message };
      return { ok: true };
    } catch {
      // `endpoint()` throws when the OTP URL is not configured. That is a
      // deployment fault, not something the visitor did, so it gets the generic
      // copy rather than the developer's message.
      return { ok: false, message: "تعذر إرسال الكود، برجاء المحاولة لاحقاً" };
    }
  },

  async verify(phone, code) {
    const result = await verifyOtp(phone, code);
    if (!result.success) return { ok: false, message: result.message };
    // A verification with no credential is not a login — see `signIn`.
    if (!(await signIn(result.token, phone))) {
      return { ok: false, message: "تعذر إتمام تسجيل الدخول، برجاء المحاولة مرة أخرى" };
    }
    return { ok: true, ...(await accountOf(phone)) };
  },

  // Firebase's verify never answers a wall: the account is written with the request.
  async register() {
    return { ok: false, message: "تعذر إتمام الطلب، برجاء المحاولة مرة أخرى" };
  },

  // A warning, never a block. Two live projects collect two split sets of
  // offers and every contractor who bids on both has wasted an evening — but
  // a customer may legitimately want two similar projects (two villas on the
  // same plan), and this form is in no position to tell that from a double
  // submit. Ten is enough to catch "I posted this last week and forgot"
  // without paging a whole history.
  async similarOpen(details, phone) {
    const typed = collapse(details);
    if (!typed) return false;
    const recent = await getDocs(
      query(collection(db, "users", phone, "askedServices"), orderBy("date", "desc"), fbLimit(10)),
    );
    // Through the model, like `me/RequestForm.tsx`, so the two forms cannot
    // drift on what "open" means.
    return recent.docs.some((d) => {
      const parsed = askedServiceFromJson(d.data() as Record<string, unknown>, { id: d.id });
      return requestIsOpen(parsed) && collapse(parsed.serviceDetails) === typed;
    });
  },

  /**
   * Writes the request, and the account behind it when there is not one yet. A failure is reported as one — never as
   * success: a customer who is told their request is live when the write was rejected waits for offers that will never
   * come — and the form words it by where it happened.
   */
  async publish(f, who) {
    try {
      const requests = collection(db, "users", who.phone, "askedServices");
      // Only when there is no account. A contractor who posts a request from here
      // already has a profile, and merging a name and city into it would quietly
      // rewrite the one they published.
      if (!who.hasAccount) {
        await setDoc(doc(db, "users", who.phone), {
          phone: who.phone,
          name: who.name,
          location: f.city,
          wasCustomer: true,
          date: riyadhStamp(),
          imageUrl: "",
          aboutMe: "",
          isAvailable: true,
          services: [],
        });
      }

      // The staged photos go up now, with the session the bucket requires. In
      // display order, one at a time — six 8 MB uploads in parallel on a mobile
      // link is how a form times out.
      const uploaded: string[] = [];
      for (const file of f.photos.slice(0, MAX_REQUEST_IMAGES)) {
        const { url } = await uploadPublicImage(file);
        uploaded.push(url);
      }

      const stamp = riyadhStamp();
      // Field for field with `AskedService.toJson`. `isOpen` and `status` say the
      // same thing in two vocabularies and are written together, because every
      // build before the lifecycle — and both feed filters — read the boolean.
      await setDoc(doc(requests, stamp), {
        customerName: who.name,
        customerImageUrl: "",
        customerPhone: who.phone,
        serviceDetails: f.details.trim(),
        date: stamp,
        location: f.city,
        isOpen: true,
        status: "open",
        completedAt: "",
        applicationsCount: 0,
        views: 0,
        services: f.services.slice(0, MAX_TRADES),
        budgetMin: f.budgetMin,
        budgetMax: f.budgetMax,
        images: uploaded,
        inspirationImages: [] as string[],
        isUrgent: f.isUrgent,
        locationUrl: "",
        // The funnel does not ask the catalogue's questions — it is four screens
        // on purpose, and lengthening it is the one thing the completion figures
        // in this file's header rule out. But the fields are written empty rather
        // than left absent, because Firestore does not index a missing field: a
        // request published here with no `projectType` key at all would be
        // invisible to the board facet the moment one ships, and invisible
        // silently. The customer is offered the full brief straight after this.
        projectType: "",
        contractScope: "",
        specs: {} as Record<string, unknown>,
      });
      // Written open, and announced by `onAskedServiceCreated` as it lands: nobody reviews it first.
      return { ok: true, enrich: `/me/requests/${encodeURIComponent(stamp)}/edit?enrich=1`, pending: false };
    } catch {
      return { ok: false };
    }
  },
};
