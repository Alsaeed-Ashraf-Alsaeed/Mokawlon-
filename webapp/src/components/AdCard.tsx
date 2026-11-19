// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { Morph } from "@/components/motion/Morph";
import { AD_STATUS_LABEL, type AdStatus } from "@/lib/models/sponsoredAd";
import type { AdCardView } from "@/lib/models/adCard";
import { agoLabel } from "@/lib/models/time";
import { safeImageUrl } from "@/lib/safe";

/**
 * One sponsored placement.
 *
 * Redesigned from the thumbnail row it started as: a paid slot at the top of
 * the homepage was rendering smaller than an ordinary contractor card, which
 * inverts what the placement is sold on. The photo leads at full card width and
 * the ممول tag sits on it — labelled advertising is both an ad standard and the
 * thing that makes the slot worth buying.
 *
 * ## Height
 *
 * Cut by about 30%, in step with `sponsored_card.dart`, and by the same means:
 * the chrome went, not the picture. The publisher and the kind moved down onto
 * the photo over a gradient scrim, which is where the ممول tag already was, and
 * the two-line `details` extract went with them — the full text is one click
 * away on the ad's own page and this card's only job is to earn that click.
 * What is left under the photo is the headline and the ask.
 *
 * It still stands comfortably taller than a `ContractorCard`, which is the
 * invariant this card exists to hold: an ad that renders smaller than the free
 * listing beside it is not the slot anybody paid for.
 *
 * Ads without a photo keep the same shape on a brand-tinted ground, so a mixed
 * row still aligns.
 *
 * It takes an `AdCardView` (9a), which both databases map into — never the Firestore
 * document, which carries the publisher's login number. `status` is the owner's own view
 * on «إعلاناتي», and absent on every public surface.
 */
export function AdCard({
  ad,
  index = 0,
  status,
  statusLabel,
}: {
  ad: AdCardView;
  index?: number;
  status?: AdStatus;
  /** The owner's reading in place of the status's own word: paused, its run ended, days left (myAdStanding). */
  statusLabel?: string;
}) {
  const posted = agoLabel(ad.postedAt);

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={ad.href}
        className="panel lift group/ad flex h-full flex-col overflow-hidden"
      >
        <div className="relative">
          {ad.coverImage ? (
            // The photo flies to the advert's first photo on its page (`Morph`, by the address both draw).
            <Morph of={ad.href}>
              <Image
                src={safeImageUrl(ad.coverImage)}
                alt=""
                width={640}
                height={256}
                className="aspect-[16/10] w-full bg-tint object-cover transition-transform duration-slow group-hover/ad:scale-[1.04]"
              />
            </Morph>
          ) : (
            <div
              aria-hidden="true"
              className="grid aspect-[16/10] w-full place-items-center bg-[radial-gradient(80%_120%_at_50%_0%,var(--color-tint),transparent)] text-accent/50"
            >
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 11l18-5v12L3 14v-3z" />
                <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
              </svg>
            </div>
          )}

          <span className="absolute start-3 top-3 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
            ممول
          </span>

          {/* Who is speaking, on the photo rather than under it. The scrim is
              what makes white text safe over somebody else's photograph — and
              over the tinted empty state, which is pale for the same reason. */}
          <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 via-black/35 to-transparent px-4 pb-3 pt-9">
            <p className="truncate text-sm font-semibold text-white">
              {ad.publisher}
            </p>
            <p className="truncate text-xs text-white/85">
              {ad.kindLabel}
              {posted && <> · {posted}</>}
            </p>
          </div>

          {status && (
            <span
              className={`absolute end-3 top-3 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-sm ${
                status === "approved"
                  ? "bg-accent text-white"
                  : status === "rejected"
                    ? "bg-black/45 text-white"
                    : "bg-white/85 text-accent"
              }`}
            >
              {statusLabel ?? AD_STATUS_LABEL[status]}
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-5">
          <h3 className="line-clamp-2 text-[16px] font-bold leading-snug">{ad.title}</h3>

          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line/60 pt-4 text-sm">
            {ad.price && <span className="text-lg font-extrabold text-accent">{ad.price}</span>}
            {ad.place && <span className="text-xs text-ink-faint">{ad.place}</span>}
            {ad.trades.map((t) => (
              <span key={t} className="rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent">
                {t}
              </span>
            ))}
          </div>
        </div>
      </CardLink>
    </li>
  );
}
