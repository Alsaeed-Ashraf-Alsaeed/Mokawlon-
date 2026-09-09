// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { Stars } from "@/components/Stars";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import type { Review } from "@/lib/models/review";
import { safeImageUrl } from "@/lib/safe";
import { ReviewReply } from "@/components/ReviewReply";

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
 */
export function Reviews({
  reviews,
  subjectPhone,
  subjectName,
}: {
  reviews: Review[];
  subjectPhone: string;
  /** The reviewed contractor's name — carried down so a reply can say who it
   *  is from without a second read. */
  subjectName: string;
}) {
  if (reviews.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-ink-faint">
        لا توجد تقييمات بعد — كن أول من يقيّم بعد إتمام مشروع.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-4">
      {reviews.map((r) => {
        const when = agoLabel(parseStamp(r.date));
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
            ) : (
              // The right of reply, offered only to the reviewed party — and
              // only while it is unused, because the rules allow exactly one.
              <ReviewReply
                subjectPhone={subjectPhone}
                subjectName={subjectName}
                reviewId={r.id}
                raterPhone={r.raterPhone}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
