// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { CardLink } from "@/components/nav/CardLink";
import { safeImageUrl } from "@/lib/safe";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import {
  type ListingCardView,
  cardMetaLine,
  cardOfferLabel,
  cardPriceLabel,
  cardTypeLabel,
} from "@/lib/models/listingCard";

/**
 * One listing on the board.
 *
 * Replaces `GoodCard`, which showed a name, a city, a relative time and a
 * price that was whatever text the seller typed. What a buyer scanning a board
 * actually compares — how much of it there is, what condition it is in,
 * whether it can be delivered — had nowhere to come from.
 *
 * `cardMetaLine` is a hand-picked handful, not a walk of the catalogue: the card
 * has one line for it and the detail page is where every answer is replayed.
 *
 * It takes a `ListingCardView`, not a `Listing` (6a): both databases map into that
 * shape, and it is the card's whole public surface (see `listingCard.ts`).
 */
export function ListingCard({
  listing,
  index = 0,
}: {
  listing: ListingCardView;
  index?: number;
}) {
  const meta = cardMetaLine(listing);
  const posted = agoLabel(parseStamp(listing.postedAt));
  // "" when the listing names no offer or no type, or one the catalogue does not know: then no chip at all, rather
  // than an empty pill on the photo.
  const offer = cardOfferLabel(listing);
  const type = cardTypeLabel(listing);

  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      <CardLink
        href={listing.href}
        className="panel lift flex h-full flex-col overflow-hidden"
      >
        <div className="relative aspect-[4/3] bg-tint">
          {listing.coverImage ? (
            <Image
              src={safeImageUrl(listing.coverImage)}
              alt=""
              fill
              sizes="(min-width: 1024px) 25vw, 50vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-ink-faint">
              بدون صورة
            </div>
          )}

          {/* A scrim under the chips: white-on-photo and dark-on-photo both
              fail on a stranger's snapshot of a pallet against a white wall. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/45 to-transparent"
          />
          {offer && (
            <span className="absolute start-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-accent">
              {offer}
            </span>
          )}
          {type && (
            <span className="absolute end-3 top-3 rounded-full bg-black/45 px-2.5 py-1 text-xs text-white">
              {type}
            </span>
          )}
          {listing.dealStatus === "sold" && (
            <span className="absolute bottom-3 start-3 rounded-full bg-ink/85 px-2.5 py-1 text-xs text-white">
              تم البيع
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col p-4">
          <h3 className="line-clamp-2 text-[16px] font-bold leading-snug text-ink">
            {listing.title || "بدون عنوان"}
          </h3>

          {meta && (
            <p className="mt-1.5 truncate text-[13px] text-ink-muted">{meta}</p>
          )}

          <div className="mt-auto flex items-end justify-between gap-3 pt-3">
            <p className="font-bold text-accent">{cardPriceLabel(listing)}</p>
            <p className="shrink-0 text-xs text-ink-faint">
              {listing.city}
              {posted ? ` · ${posted}` : ""}
            </p>
          </div>
        </div>
      </CardLink>
    </li>
  );
}
