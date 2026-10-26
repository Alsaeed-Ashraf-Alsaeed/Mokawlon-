// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { Stars } from "@/components/Stars";
import { agoLabel } from "@/lib/models/time";
import type { ReviewView } from "@/lib/models/contractorDetail";
import { safeImageUrl } from "@/lib/safe";
import { ReviewReply } from "@/components/ReviewReply";
import type { ReplySubject } from "@/components/reviewReply/replyEngine";

/**
 * The written reviews on a profile, matching the app's `_reviewsSection`.
 *
 * Rendered on the server with everything else — reviews are the second thing a
 * customer reads after the rating, and the one part of a profile written by
 * someone other than its owner, which is exactly what a crawler should see.
 *
 * The contractor's reply renders indented under the review it answers. It is a
 * right of reply, not a thread — the rules cap it at one — so the layout does
 * not pretend otherwise.
 *
 * It takes `ReviewView`s (8c), which both databases map into. The reply widget is the
 * build's (W-6b): on Firebase it writes Firestore keyed by the contractor's phone and tells
 * the reviewer by theirs, so it renders only when the page hands it `replyAs` by phone (a
 * Firestore page) and the review carries its reviewer's key; on the new backend it answers
 * through F3 by the review's id, so a Postgres page hands it the contractor's account and no
 * phone reaches the client component.
 */
export function Reviews({
  reviews,
  replyAs,
}: {
  reviews: ReviewView[];
  /** The reviewed contractor, as the build's reply widget addresses them: by phone, with the
   *  name a notice carries, on a Firestore page; by account on a Postgres page in a build for
   *  the new backend. None where the page has no such key. */
  replyAs: ReplySubject | null;
}) {
  if (reviews.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-ink-faint">
        لا توجد تقييمات بعد — كن أول من يقيّم بعد قبول عرضه على مشروعك.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {reviews.map((r) => {
        const when = agoLabel(r.when);
        return (
          <li key={r.id} className="card p-5">
            <div className="flex items-center gap-3">
              <Image
                src={safeImageUrl(r.raterImageUrl)}
                alt=""
                width={36}
                height={36}
                className="size-11 shrink-0 rounded-full bg-tint object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">
                  {r.raterName || "عميل"}
                </p>
                <div className="mt-0.5 flex items-center gap-2">
                  <Stars value={r.rate} size={14} />
                  {when && <span className="text-xs text-ink-faint">{when}</span>}
                </div>
              </div>
            </div>

            {r.body && (
              <p className="mt-3 whitespace-pre-line leading-relaxed text-ink-muted">
                {r.body}
              </p>
            )}

            {r.reply ? (
              <div className="ms-6 mt-4 rounded-2xl border-s-2 border-accent/30 bg-accent-soft/60 p-4">
                <p className="text-xs font-bold text-accent">رد المقاول</p>
                <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                  {r.reply}
                </p>
              </div>
            ) : replyAs && (replyAs.from === "api" || r.raterKey !== null) ? (
              // The right of reply, offered only to the reviewed party — and
              // only while it is unused, because both stores allow exactly one.
              <ReviewReply subject={replyAs} review={{ id: r.id, raterKey: r.raterKey }} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
