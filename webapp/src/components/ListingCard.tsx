// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { CardLink } from "@/components/nav/CardLink";
import { safeImageUrl } from "@/lib/safe";
import { parseStamp } from "@/lib/models/askedService";
import { agoLabel } from "@/lib/models/time";
import { DEAL_STATUS_LABEL } from "@/lib/models/listing";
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
 *
 * The photo's chips sit where the app's card has them (listing_card.dart's `_cover`): at the start, the offer and then
 * where the deal stands — «محجوز» on every board, «متاح» only where the caller asks for it (`showAvailable`: a person's
 * public lists, where each ad shows its status; the owner, 12 Nov 2026: «with the status of all the listings»); at the
 * end, the type, in the photo's bottom corner. «تم البيع», which no board shows, keeps the other bottom corner. Each chip
 * names its part (`data-card-*`), which is how the board-diff tool reads it (`diffBoards.ts`'s MARKETPLACE_BOARD).
 */
export function ListingCard({
  listing,
  index = 0,
  showAvailable = false,
}: {
  listing: ListingCardView;
  index?: number;
  /** Draw «متاح» on an available listing too (the app's `showAvailable`): a person's public lists only. */
  showAvailable?: boolean;
}) {
  const meta = cardMetaLine(listing);
  const posted = agoLabel(parseStamp(listing.postedAt));
  // "" when the listing names no offer or no type, or one the catalogue does not know: then no chip at all, rather
  // than an empty pill on the photo.
  const offer = cardOfferLabel(listing);
  const type = cardTypeLabel(listing);
  const reserved = listing.dealStatus === "reserved";
  const available = showAvailable && listing.dealStatus === "available";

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
          {(offer || reserved || available) && (
            <div className="absolute inset-x-3 top-3 flex flex-wrap items-center gap-1.5">
              {offer && (
                <span data-card-offer="" className="rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-accent shadow-sm">
                  {offer}
                </span>
              )}
              {available && (
                <span data-card-deal="available" className="rounded-full bg-accent/92 px-2.5 py-1 text-xs font-bold text-white shadow-sm">
                  {DEAL_STATUS_LABEL.available}
                </span>
              )}
              {reserved && (
                <span data-card-deal="reserved" className="rounded-full bg-[#B8860B]/92 px-2.5 py-1 text-xs font-bold text-white shadow-sm">
                  {DEAL_STATUS_LABEL.reserved}
                </span>
              )}
            </div>
          )}
          {type && (
            <span data-card-type="" className="absolute bottom-3 end-3 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
              {type}
            </span>
          )}
          {listing.dealStatus === "sold" && (
            <span data-card-deal="sold" className="absolute bottom-3 start-3 rounded-full bg-ink/85 px-2.5 py-1 text-xs text-white">
              {DEAL_STATUS_LABEL.sold}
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
