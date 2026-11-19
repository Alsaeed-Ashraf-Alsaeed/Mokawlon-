// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A sponsored advert as a card (9a) — the ads twin of `listingCard.ts` and
 * `contractorCard.ts`, whose headers argue the shape.
 *
 * The card took the whole Firestore `SponsoredAd`, which carries the PUBLISHER's login
 * number and the advert's contact number. Neither was drawn on the card, and both reached
 * whatever rendered it. Core's I1 carries neither, and no publisher at all: an advertiser is
 * identified to a reader by the advert, never by an account (`ads.ts`). So both databases
 * map INTO this shape and nothing else reaches a card; the key list is pinned, literally, in
 * `ad-card.test.ts`.
 *
 * ## Where a Postgres card says something different, on purpose
 *
 *  - WHO IS SPEAKING: a Firestore card names the publisher; a Postgres card says «أحد
 *    المستخدمين», the Firestore card's own words for a publisher with no name.
 *  - THE PLACE: the catalogue's city name, where Firestore printed the typed location. An
 *    advert whose location never resolved to a city shows none.
 *  - THE ORDER of the home strip: core shows every live advert in turn, an hour's window of
 *    the set in id order (AD-STRIP, 0372); Firestore ordered by date alone.
 */
import { AD_KIND_LABEL, type AdKind, type SponsoredAd } from "./sponsoredAd";
import { parseStamp } from "./askedService";
import type { AdCard as CoreCard } from "../../../../backend/core/src/ads.ts";
import type { MyAd } from "../../../../backend/core/src/ad-write.ts";

export interface AdCardView {
  /** The advert's page, which is also the card's React key. */
  href: string;
  title: string;
  coverImage: string | null;
  /** Who is speaking, on the photo. */
  publisher: string;
  /** «يقدم خدمة» or «يبحث عن», as the kind reads (the app's SponsoredAdKind.label). */
  kindLabel: string;
  postedAt: Date | null;
  /** The price as the advertiser wrote it, or `null` when none was given. */
  price: string | null;
  /** The place as a person reads it, or `null`. */
  place: string | null;
  /** Up to the two trades the card shows. */
  trades: string[];
}

const given = (s: string | null | undefined): string | null =>
  (s === null || s === undefined || s.trim() === "" ? null : s.trim());

/** The Postgres card's words for its speaker, the Firestore card's for a nameless one. */
export const NO_PUBLISHER = "أحد المستخدمين";

/** A Firestore advert, as the live card showed it. */
export function cardFromAd(a: SponsoredAd): AdCardView {
  return {
    href: `/ads/${encodeURIComponent(a.id)}`,
    title: a.title,
    coverImage: a.images[0] ?? null,
    publisher: a.publisherName || NO_PUBLISHER,
    kindLabel: AD_KIND_LABEL[a.kind],
    postedAt: parseStamp(a.date),
    price: given(a.price),
    place: given(a.location),
    trades: a.services.slice(0, 2),
  };
}

/** Core's kind, which is free text in the table, as a label; anything unknown is an offer. */
export function kindLabelOf(kind: string | null): string {
  return AD_KIND_LABEL[(kind === "seeking" ? "seeking" : "offering") as AdKind];
}

/** An advert's posting time as core sends it, or `null`. */
export function stampOf(raw: string): Date | null {
  if (!raw) return null;
  const d = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * The price label: the advertiser's words (the ETL keeps them verbatim as `price_text`, and
 * the number is derived from them), then the number, then none.
 */
export function adPriceOf(price: number | null, priceText: string): string | null {
  const words = given(priceText);
  if (words) return words;
  return price !== null && price > 0 ? Math.trunc(price).toLocaleString("en-US") : null;
}

/**
 * One of the publisher's own adverts on the new backend (core's I8, W-5a), as a card: what a Postgres card draws, from
 * the row the publisher's list reads. It links by the slug, the public address, which answers the page while the
 * advert is live and is not found while it is not (pending, refused, paused, past its run): never a redirect, so a
 * prefetch of it settles.
 */
export function adCardFromMine(m: MyAd, names: { trades: string[]; place: string | null }): AdCardView {
  return {
    href: `/ads/${encodeURIComponent(m.slug)}`,
    title: m.title,
    coverImage: m.photos[0]?.url ?? null,
    publisher: NO_PUBLISHER,
    kindLabel: kindLabelOf(m.kind),
    postedAt: stampOf(m.postedAt),
    price: adPriceOf(m.price, m.priceText),
    place: names.place,
    trades: names.trades.slice(0, 2),
  };
}

/** A Postgres advert (core's I1), as a card: with its trade labels and its place. */
export function adCardFromCore(c: CoreCard, names: { trades: string[]; place: string | null }): AdCardView {
  return {
    href: `/ads/${encodeURIComponent(c.slug ?? c.id)}`,
    title: c.title,
    coverImage: c.coverImage,
    publisher: NO_PUBLISHER,
    kindLabel: kindLabelOf(c.kind),
    postedAt: stampOf(c.postedAt),
    price: adPriceOf(c.price, c.priceText),
    place: names.place,
    trades: names.trades.slice(0, 2),
  };
}
