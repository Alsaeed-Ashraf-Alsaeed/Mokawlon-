// منصة مقاولون — the review form on a contractor's page on Firebase (W-6a): its reads and write, moved here word for
// word from ReviewFormLive.tsx, with the form's reasons for them.
//
// THE ID IS THE DEDUPE. A review is written at `{raterPhone}|{projectDate}`, built the same way here, in
// `reviews_firestore.dart` (the app's Firebase build, removed in API-ONLY f4894927) and in the `reviewIdIsMine` rule — which reconstructs it from `request.auth.uid` and refuses
// anything else. So authorship is unforgeable without a `split()`, and one review per job is enforced by the database
// rather than by a scan the client hopes is complete.
//
// WHAT MAY BE REVIEWED AT ALL. `firestore.rules` only lets the document exist when a hire record covers the project it
// names (`hiredTogether`). `users/{me}/hires/{subject}` is readable by its owner and written by nobody —
// `onApplicationApproved` puts it there from the approval, which is a fact the customer cannot author. The form is
// drawn only for the projects that record actually covers, so it is never offered and then refused.
import { onAuthStateChanged, type User } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { MAX_BODY, MAX_PROJECTS, type ReviewFormEngine } from "./reviewFormEngine";

/** The signed-in phone once Firebase has restored the session, as the form's session hook read it: the uid. */
const signedIn = (): Promise<string | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user: User | null) => {
      off();
      resolve(user?.uid ?? null);
    });
  });

const stamp = (): string =>
  new Date().toISOString().replace("T", " ").replace("Z", "");

export const firebaseReviewFormEngine: ReviewFormEngine = {
  // The hire record, then which of its projects are still unreviewed. One read for the hire; nothing further when
  // there is none, which is the common case.
  async open(subject) {
    if (subject.from !== "firestore") return [];
    const phone = await signedIn();
    // No session, or your own profile: nothing to load and nothing to draw.
    if (!phone || phone === subject.phone) return [];
    try {
      const hire = await getDoc(doc(db, "users", phone, "hires", subject.phone));
      if (!hire.exists()) return [];
      const raw = hire.get("serviceDates");
      const dates: string[] = Array.isArray(raw)
        ? raw.filter((d): d is string => typeof d === "string" && d !== "")
        : // Older records carry a single `serviceDate` pointer and no list.
          [String(hire.get("serviceDate") ?? "")].filter(Boolean);

      const wanted = dates.slice(0, MAX_PROJECTS);
      // Reviews are addressed by known id, so this is a direct read per project rather than a scan of the reviews
      // list — which would be wrong the moment that list is paginated.
      const already = await Promise.all(
        wanted.map((d) =>
          getDoc(doc(db, "users", subject.phone, "reviews", `${phone}|${d}`))
            .then((s) => s.exists())
            .catch(() => true),
        ),
      );
      return wanted.filter((_, i) => !already[i]).map((d) => ({ id: d, label: `مشروع ${d.slice(0, 10)}` }));
    } catch {
      // A refused or failed read draws no form, which is the safe direction.
      return [];
    }
  },

  async file(subject, projectDate, rate, body, criteria) {
    const phone = await signedIn();
    if (subject.from !== "firestore" || !phone) return { ok: false, message: FILE_FAILED };
    try {
      // The rater's own name and photo ride along, so a profile can render a page of reviews without a user read per
      // row.
      let raterName = "";
      let raterImageUrl = "";
      try {
        const me = await getDoc(doc(db, "users", phone));
        raterName = String(me.get("name") ?? me.get("userName") ?? "");
        raterImageUrl = String(me.get("imageUrl") ?? "");
      } catch {
        // The card falls back to "عميل".
      }

      await setDoc(doc(db, "users", subject.phone, "reviews", `${phone}|${projectDate}`), {
        raterPhone: phone,
        subjectPhone: subject.phone,
        projectDate,
        rate,
        body: body.trim().slice(0, MAX_BODY),
        raterName,
        raterImageUrl,
        date: stamp(),
        // The app's RateModel writes its criteria by name when any is scored; the rules take a map of at most eight.
        ...(Object.keys(criteria).length > 0 ? { criteria } : {}),
        // `reply` and `replyDate` are deliberately absent: the right of reply belongs to the reviewed party, and the
        // create rule refuses a review that pre-fills words they never said.
      });
      return { ok: true };
    } catch {
      // `create` is only evaluated when the document is absent, so a refusal for somebody who holds a hire means it
      // is already there.
      return { ok: false, message: FILE_FAILED };
    }
  },
};

/** The form's one sentence for a write Firestore refused. */
export const FILE_FAILED = "تعذر حفظ التقييم. ربما قيّمت هذا المشروع من قبل — التقييم مرة واحدة لكل مشروع.";
