import Image from "next/image";
import { Stars } from "@/components/Stars";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import type { Review } from "@/lib/models/review";
import { safeImageUrl } from "@/lib/safe";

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
export function Reviews({ reviews }: { reviews: Review[] }) {
  if (reviews.length === 0) {
    return (
      <p className="text-sm text-ink-faint">
        لا توجد تقييمات بعد — كن أول من يقيّم بعد إتمام مشروع.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {reviews.map((r) => {
        const when = agoLabel(parseStamp(r.date));
        return (
          <li key={r.id} className="rounded-card border border-line/70 p-3">
            <div className="flex items-center gap-2.5">
              <Image
                src={safeImageUrl(r.raterImageUrl)}
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-full bg-tint object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">
                  {r.raterName || "عميل"}
                </p>
                <div className="mt-0.5 flex items-center gap-2">
                  <Stars value={r.rate} size={14} />
                  {when && <span className="text-xs text-ink-faint">{when}</span>}
                </div>
              </div>
            </div>

            {r.body && (
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                {r.body}
              </p>
            )}

            {r.reply && (
              <div className="ms-4 mt-2 rounded-card bg-tint/60 p-2.5">
                <p className="text-xs font-semibold text-accent">رد المقاول</p>
                <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                  {r.reply}
                </p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
