// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { CardLink } from "@/components/nav/CardLink";
import Image from "next/image";
import { Morph } from "@/components/motion/Morph";
import {
  DEAL_STATUS_LABEL,
  formatMetaLine,
  cardOfferLabel,
  priceLabel,
  priceUnitLabel,
  typeLabel,
  type OwnerStatus,
} from "@/lib/models/property";
import { VERIFIED_AD, type PropertyCardView } from "@/lib/models/propertyCard";
import { safeImageUrl } from "@/lib/safe";

/**
 * One property listing.
 *
 * ## What changed for the web
 *
 * The card this replaces was the phone's: a 144px photo, 14px of padding, an
 * 11px meta line and a 10px licence line. At the phone's one-column width that
 * is a dense, correct card. Dropped into a three-up grid on a 1440px display it
 * became a small object with a lot of air around it — the listing that is now
 * the product's centre of gravity, rendered smaller than the nav above it.
 *
 * So: a 4:3 photo rather than a fixed 144px strip, because a property is judged
 * on its picture and 4:3 is the ratio phone cameras actually produce; a real
 * price row with the figure at heading scale; and the location moved onto its
 * own line with a pin, where it is read, instead of squeezed against the price.
 *
 * The invariants it still holds, all of them load-bearing: the offer chip on
 * the photo, the type on its other corner, and the REGA licence number at the
 * foot — the regulation requires the number displayed *with* the ad, not merely
 * stored, and 'wanted' posts carry none so the line collapses.
 *
 * The photo's chips sit where the app's card has them (property_card.dart's `_cover`), as the goods card's do: at the
 * top, the offer and then where the deal stands; the type in the photo's bottom corner. Each chip names its part
 * (`data-card-*`), which is how the board-diff tool reads it (`diffBoards.ts`'s PROPERTY_BOARD).
 *
 * It takes a `PropertyCardView`, not a `Property`: both databases map into that
 * shape, and it is the card's whole public surface (see `propertyCard.ts`). The
 * author's own «عقاراتي» passes `status` beside it, drawn in the deal's place; a public surface passes none.
 *
 * Where the deal stands, on a public surface: «محجوز» on every board, and «متاح» where
 * the caller asks for it (`showAvailable`: a person's public lists, where each ad shows
 * its status; property_card.dart draws it «where «محجوز» shows», the owner, 12 Nov 2026:
 * «with the status of all the listings»). Both in the app's colours, white on #B8860B
 * and on the accent, at .92, beside the offer.
 */
export function PropertyCard({
  property,
  index = 0,
  status,
  showAvailable = false,
}: {
  property: PropertyCardView;
  index?: number;
  status?: OwnerStatus;
  /** Draw «متاح» on an available ad too (the app's `showAvailable`): a person's public lists only. */
  showAvailable?: boolean;
}) {
  const p = property;
  const meta = formatMetaLine(p);
  const offer = cardOfferLabel(p);
  const deal = status
    ? null
    : p.dealStatus === "reserved"
      ? "reserved"
      : showAvailable && p.dealStatus === "available"
        ? "available"
        : null;

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={p.href}
        className="panel lift group/prop flex h-full flex-col overflow-hidden"
      >
        <div className="relative overflow-hidden">
          {p.coverImage ? (
            // The photo flies to the advert's first photo on its page, and back (`Morph`, by the address both draw: the
            // card's href is the page's canonical path on both backends).
            <Morph of={p.href}>
              <Image
                src={safeImageUrl(p.coverImage)}
                alt=""
                width={720}
                height={540}
                className="aspect-[4/3] w-full bg-tint object-cover transition-transform duration-slow group-hover/prop:scale-[1.04]"
              />
            </Morph>
          ) : (
            <div
              aria-hidden="true"
              className="grid aspect-[4/3] w-full place-items-center bg-[radial-gradient(80%_120%_at_50%_0%,var(--color-tint),transparent)] text-accent/50"
            >
              <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 21h18" />
                <path d="M5 21V7l7-4 7 4v14" />
                <path d="M9 21v-6h6v6" />
              </svg>
            </div>
          )}

          {/* A scrim under the corner chips: white-on-photo and dark-on-photo
              both fail on somebody else's snapshot of a white wall at noon. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-black/35 to-transparent"
          />

          {/* The top row, as the app's card and the goods card draw it: the offer, then «متاح»/«محجوز» — or, on
              «عقاراتي», the ad's own status in the deal's place. It wraps rather than running past the photo. */}
          {(offer !== null || deal || status) && (
            <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-1.5">
              {offer !== null && (
                <span data-card-offer="" className="rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-accent shadow-sm backdrop-blur-sm">
                  {offer}
                </span>
              )}
              {deal && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold text-white shadow-sm backdrop-blur-sm ${
                    deal === "reserved" ? "bg-[#B8860B]/92" : "bg-accent/92"
                  }`}
                  data-card-deal={deal}
                >
                  {DEAL_STATUS_LABEL[deal]}
                </span>
              )}
              {status && (
                <span
                  data-card-status=""
                  className={`rounded-full px-3 py-1 text-xs font-semibold shadow-sm backdrop-blur-sm ${
                    status.tone === "live"
                      ? "bg-accent text-white"
                      : status.tone === "rejected"
                        ? "bg-black/55 text-white"
                        : "bg-white/90 text-accent"
                  }`}
                >
                  {status.label}
                </span>
              )}
            </div>
          )}
          {/* The type in the photo's bottom corner, as the app's card has it (black at .55). */}
          <span data-card-type="" className="absolute bottom-3 end-3 rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white backdrop-blur-sm">
            {typeLabel(p)}
          </span>
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-5">
          <h3 className="line-clamp-2 text-[17px] font-bold leading-snug">{p.title}</h3>

          {meta && (
            <p className="mt-2 line-clamp-1 text-sm text-ink-muted">{meta}</p>
          )}

          <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-faint">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
              <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" />
              <circle cx="12" cy="10" r="2.4" />
            </svg>
            <span className="truncate">
              {p.district ? `${p.city ?? ""} · ${p.district}` : (p.city ?? "")}
            </span>
          </p>

          <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t border-line/60 pt-4">
            <span className="text-xl font-extrabold text-accent">{priceLabel(p)}</span>
            {p.price !== null && p.price > 0 && (
              <span className="text-xs text-ink-faint">{priceUnitLabel(p)}</span>
            )}
          </div>

          {/* The REGA advertising licence, as the app's card reads it since 18 Nov 2026: «إعلان موثّق · ترخيص …»
              beside the verified mark (the owner: «licence number should be seen in the properties … as REGA
              said»). The ad licence is the one number a viewer reads; every other licence is a badge. */}
          {p.adLicenseNumber && (
            <p className="mt-2 flex min-w-0 items-center gap-1 text-[11px] font-semibold text-accent">
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
                <path d="M12 1.8l2.6 1.9 3.2-.1 1 3.1 2.6 1.9-1 3.1 1 3.1-2.6 1.9-1 3.1-3.2-.1L12 22.2l-2.6-1.9-3.2.1-1-3.1-2.6-1.9 1-3.1-1-3.1 2.6-1.9 1-3.1 3.2.1L12 1.8zm-1.2 13.6l5.6-5.6-1.4-1.4-4.2 4.2-2.1-2.1-1.4 1.4 3.5 3.5z" />
              </svg>
              <span className="min-w-0 truncate">
                {VERIFIED_AD} · ترخيص <span dir="ltr">{p.adLicenseNumber}</span>
              </span>
            </p>
          )}
        </div>
      </CardLink>
    </li>
  );
}
