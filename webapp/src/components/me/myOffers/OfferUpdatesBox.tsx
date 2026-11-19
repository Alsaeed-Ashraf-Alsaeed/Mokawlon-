// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What happened on the offer since it was sent — the customer's new price or duration, an answered price, the site visit
 * — and whose answer each waits on, on the card and not only on the offer's own page (the owner, 18 Nov 2026; the app's
 * OfferUpdatesBox, offer_updates.dart): one tinted line each, the move owed by the contractor first and in amber, with
 * its «بانتظار ردك» tag filled. Nothing at all when there are none. Pure markup.
 */
import type { OfferUpdate, OfferUpdateTone } from "@/lib/models/myOffers";
import { OfferIcon } from "./icons";

/** offer_updates.dart's inks and grounds: amber #B07A05 on #FFF6E0, the accent on its 8% tint, black54 on #F4F5F6. */
const INK: Record<OfferUpdateTone, string> = {
  owed: "text-[#B07A05]",
  good: "text-accent",
  plain: "text-ink-muted",
};
const GROUND: Record<OfferUpdateTone, string> = {
  owed: "bg-[#FFF6E0] ring-1 ring-[#B07A05]/15",
  good: "bg-accent/[0.08]",
  plain: "bg-[#F4F5F6]",
};

export function OfferUpdatesBox({ offerKey, updates }: { offerKey: string; updates: readonly OfferUpdate[] }) {
  if (updates.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1.5">
      {updates.map((u) => (
        <li
          key={u.what}
          data-update={`${offerKey}:${u.what}`}
          data-tone={u.tone}
          className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 ${GROUND[u.tone]}`}
        >
          <OfferIcon name={u.icon} className={`mt-0.5 size-4 ${INK[u.tone]}`} />
          <div className="min-w-0 flex-1">
            <p className={`text-[13px] font-bold leading-snug ${INK[u.tone]}`}>{u.title}</p>
            {u.detail !== "" && (
              <p dir="rtl" className="mt-0.5 text-[12.5px] leading-relaxed text-ink tabular-nums">
                {u.detail}
              </p>
            )}
          </div>
          {u.tag !== "" && (
            <span
              data-tag={`${offerKey}:${u.what}`}
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                u.tone === "owed" ? "bg-[#B07A05] text-white shadow-[0_2px_8px_rgba(176,122,5,0.35)]" : "bg-white text-ink-muted ring-1 ring-black/5"
              }`}
            >
              {u.tag}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
