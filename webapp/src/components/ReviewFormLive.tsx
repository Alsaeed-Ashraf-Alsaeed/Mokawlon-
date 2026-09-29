// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Filing a review — the write behind "كن أول من يقيّم بعد قبول عرضه على مشروعك" (from the hire,
 * finished or not: the owner's decision AI; until H6-2's fix the line said «بعد إتمام مشروع»).
 *
 * The site rendered reviews and printed that invitation under an empty list,
 * while offering no way to accept it. This is the missing half.
 *
 * ## Why the eligibility check is here and not on the server
 *
 * `/contractor/[address]` is `revalidate = 3600` and reads no cookies, which is
 * what keeps the page a shared static render on the surface crawlers hit
 * hardest. Reading the session on the server to decide whether to draw this
 * form would make the whole profile dynamic — the exact regression `lib/data/
 * cached.ts` documents, where `/contractors` measured 1.46s and 15 Firestore
 * reads per request against 4.6ms cached. So the gate runs in the browser, for
 * a signed-in viewer only, and costs one document read plus one per project.
 *
 * ## The id is the dedupe
 *
 * A review is written at `{raterPhone}|{projectDate}`, built the same way here,
 * in `reviews_firestore.dart` and in the `reviewIdIsMine` rule — which
 * reconstructs it from `request.auth.uid` and refuses anything else. So
 * authorship is unforgeable without a `split()`, and one review per job is
 * enforced by the database rather than by a scan the client hopes is complete.
 *
 * ## What may be reviewed at all
 *
 * `firestore.rules` only lets the document exist when a hire record covers the
 * project it names (`hiredTogether`). `users/{me}/hires/{subject}` is readable
 * by its owner and written by nobody — `onApplicationApproved` puts it there
 * from the approval, which is a fact the customer cannot author. This form is
 * drawn only for the projects that record actually covers, so it is never
 * offered and then refused.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";

/** `firestore.rules`: `isString('body', 400)`. */
const MAX_BODY = 400;

/** How many projects one pair can have open for review at once. A hire record
 *  holding more than this is a pair who have worked together a lot; the oldest
 *  are reachable from the app. Bounds the reads this component makes. */
const MAX_PROJECTS = 10;

const stamp = (): string =>
  new Date().toISOString().replace("T", " ").replace("Z", "");

export function ReviewFormLive({
  subjectPhone,
  subjectName,
}: {
  subjectPhone: string;
  subjectName: string;
}) {
  const router = useRouter();
  const { phone, loading } = useSession();

  const [projects, setProjects] = useState<string[] | null>(null);
  const [projectDate, setProjectDate] = useState("");
  const [rate, setRate] = useState(5);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // The hire record, then which of its projects are still unreviewed. One read
  // for the hire; nothing further when there is none, which is the common case.
  useEffect(() => {
    // No session, or your own profile: nothing to load and nothing to draw.
    // `projects` stays null, which renders exactly the same as an empty list —
    // so there is no state to set here, and none of the reads below are made.
    if (!phone || phone === subjectPhone) return;
    let live = true;
    (async () => {
      try {
        const hire = await getDoc(
          doc(db, "users", phone, "hires", subjectPhone),
        );
        if (!live) return;
        if (!hire.exists()) {
          setProjects([]);
          return;
        }
        const raw = hire.get("serviceDates");
        const dates: string[] = Array.isArray(raw)
          ? raw.filter((d): d is string => typeof d === "string" && d !== "")
          : // Older records carry a single `serviceDate` pointer and no list.
            [String(hire.get("serviceDate") ?? "")].filter(Boolean);

        const wanted = dates.slice(0, MAX_PROJECTS);
        // Reviews are addressed by known id, so this is a direct read per
        // project rather than a scan of the reviews list — which would be wrong
        // the moment that list is paginated.
        const already = await Promise.all(
          wanted.map((d) =>
            getDoc(doc(db, "users", subjectPhone, "reviews", `${phone}|${d}`))
              .then((s) => s.exists())
              .catch(() => true),
          ),
        );
        if (!live) return;
        const open = wanted.filter((_, i) => !already[i]);
        setProjects(open);
        setProjectDate(open[0] ?? "");
      } catch {
        // A refused or failed read draws no form, which is the safe direction.
        if (live) setProjects([]);
      }
    })();
    return () => {
      live = false;
    };
  }, [phone, subjectPhone]);

  if (loading || projects === null || projects.length === 0) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!phone || !projectDate || busy) return;
    setBusy(true);
    setError(null);
    try {
      // The rater's own name and photo ride along, so a profile can render a
      // page of reviews without a user read per row.
      let raterName = "";
      let raterImageUrl = "";
      try {
        const me = await getDoc(doc(db, "users", phone));
        raterName = String(me.get("name") ?? me.get("userName") ?? "");
        raterImageUrl = String(me.get("imageUrl") ?? "");
      } catch {
        // The card falls back to "عميل".
      }

      await setDoc(
        doc(db, "users", subjectPhone, "reviews", `${phone}|${projectDate}`),
        {
          raterPhone: phone,
          subjectPhone,
          projectDate,
          rate,
          body: body.trim().slice(0, MAX_BODY),
          raterName,
          raterImageUrl,
          date: stamp(),
          // `reply` and `replyDate` are deliberately absent: the right of reply
          // belongs to the reviewed party, and the create rule refuses a review
          // that pre-fills words they never said.
        },
      );
      setDone(true);
      router.refresh();
    } catch {
      // `create` is only evaluated when the document is absent, so a refusal
      // for somebody who holds a hire means it is already there.
      setError(
        "تعذر حفظ التقييم. ربما قيّمت هذا المشروع من قبل — التقييم مرة واحدة لكل مشروع.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p
        role="status"
        className="rounded-2xl bg-accent-soft px-5 py-4 text-sm text-accent"
      >
        شكراً لك — نُشر تقييمك. لا يمكن حذفه أو تعديله بعد النشر.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="card mb-6 p-6">
      <h3 className="font-bold">قيّم {subjectName}</h3>
      <p className="mt-1 text-sm text-ink-faint">
        عملتما معاً، فيمكنك التقييم. مرة واحدة لكل مشروع، ولا يمكن حذفه بعد
        نشره.
      </p>

      {projects.length > 1 && (
        <div className="mt-4">
          <label
            className="block text-sm font-medium text-ink-muted"
            htmlFor="review-project"
          >
            المشروع
          </label>
          <select
            id="review-project"
            value={projectDate}
            onChange={(e) => setProjectDate(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
          >
            {projects.map((d) => (
              <option key={d} value={d}>
                مشروع {d.slice(0, 10)}
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset className="mt-4">
        <legend className="text-sm font-medium text-ink-muted">التقييم</legend>
        <div className="mt-2 flex flex-row-reverse justify-end gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} من ٥`}
              aria-pressed={rate === n}
              onClick={() => setRate(n)}
              className={`size-10 rounded-full text-lg transition-colors duration-fast ${
                n <= rate ? "bg-accent text-white" : "bg-black/5 text-ink-faint"
              }`}
            >
              ★
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-4">
        <label
          className="block text-sm font-medium text-ink-muted"
          htmlFor="review-body"
        >
          ما الذي يجب أن يعرفه غيرك؟ (اختياري)
        </label>
        <textarea
          id="review-body"
          rows={4}
          maxLength={MAX_BODY}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="جودة التنفيذ، الالتزام بالموعد، التعامل…"
          className="mt-1.5 w-full resize-y rounded-xl border border-line bg-card px-4 py-3 text-[15px] outline-none focus:border-accent"
        />
        <p className="mt-1 text-xs text-ink-faint">
          {body.length} / {MAX_BODY}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !projectDate}
        className="btn btn-primary mt-5 px-6 disabled:opacity-50"
      >
        {busy ? "…" : "انشر التقييم"}
      </button>
    </form>
  );
}
