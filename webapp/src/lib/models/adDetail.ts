// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A sponsored advert's own page, as both databases give it (9b) — the ads twin of
 * `listingDetail.ts` and `requestDetail.ts`, whose headers argue the shape.
 *
 * The page took the whole Firestore `SponsoredAd` and the PUBLISHER's user document: the
 * publisher card linked `/contractor/<publisher's phone>`, fell back to that number for a
 * name, and the report menu was keyed by it — a prop crossing into a client component, so
 * in the page source. Core's I2 has no publisher at all (`ads.ts`: an advertiser is
 * identified by the advert, never by an account). So both databases map INTO this shape,
 * the page reads nothing else, and the key list is pinned, literally, in `ad-card.test.ts`.
 *
 * ## The one number the page carries
 *
 * `contactPhone`: the number the advertiser typed into the advert so that people would ring
 * it — never the publisher's login number. FIRESTORE ONLY since 10 Nov 2026: the owner decided
 * that contact is through the app only, so core's I2 carries no number and `adDetailFromCore`
 * sets `""`. And THE PAGE DRAWS IT NOWHERE since W-P of the closed-chats plan (13 Nov 2026), on
 * either build: no call and no WhatsApp button, «مراسلة» by the advert instead, as the app's.
 *
 * NO LOGIN NUMBER AND NO PUBLISHER, BY OWNER DECISION (BC, 19 September 2026). The live page
 * ships the publisher's LOGIN number (the publisher link and the report menu), and F7 (17
 * September) answered "shown until the advertiser turns it off". Asked whether the new page
 * should show it too, the owner answered "keep": the typed contact number, and no login
 * number, no name and no publisher card. F7's switches still come with the account screens.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `publisher`: the publisher's card and its phone address. On Postgres there is none.
 *  - `reportKey`: the publisher's phone, which the report menu writes Firestore by.
 *
 * ## What only a Postgres page carries
 *
 *  - `advertKey`: the advert's id on the new backend, which the page asks the advert's owner-only read by (I9), so that
 *    its publisher is shown no way to reach themselves (PRE-2, the owner's rule of 2 Nov 2026). An advert's id, never a
 *    person's, as the listing's and the property's pages carry theirs. `null` on Firestore.
 *
 * ## What neither carries
 *
 * The maps link core's I2 publishes: the Firestore page never showed one, and a page does
 * not gain a field because the other database offers it.
 */
import { AD_KIND_LABEL, type SponsoredAd } from "./sponsoredAd";
import { parseStamp } from "./askedService";
import type { UserModel } from "./user";
import { adPriceOf, kindLabelOf, stampOf } from "./adCard";
import type { AdDetail as CoreDetail } from "../../../../backend/core/src/ads.ts";

export interface AdDetailView {
  /** The page's own path, which is also its canonical URL. */
  canonicalPath: string;
  title: string;
  details: string;
  kindLabel: string;
  postedAt: Date | null;
  price: string | null;
  place: string | null;
  trades: string[];
  images: string[];
  /** The advertiser's published number (Firestore only), `''` when none. The page draws it nowhere (W-P). */
  contactPhone: string;
  /** Firestore only: the publisher's card. */
  publisher: { name: string; imageUrl: string; href: string } | null;
  /** Firestore only: what the report menu writes by. */
  reportKey: { publisherPhone: string; adId: string } | null;
  /** Postgres only: the advert's id, what its owner-only read is asked by (PRE-2). */
  advertKey: string | null;
}

const given = (s: string | null | undefined): string | null =>
  (s === null || s === undefined || s.trim() === "" ? null : s.trim());

/** A Firestore advert, as the live page showed it, with its publisher when they are a contractor. */
export function detailFromAd(a: SponsoredAd, publisher: UserModel | null): AdDetailView {
  return {
    canonicalPath: `/ads/${encodeURIComponent(a.id)}`,
    title: a.title,
    details: a.details,
    kindLabel: AD_KIND_LABEL[a.kind],
    postedAt: parseStamp(a.date),
    price: given(a.price),
    place: given(a.location),
    trades: a.services,
    images: a.images,
    contactPhone: a.contactPhone,
    publisher: publisher
      ? {
          name: publisher.name || a.publisherName || publisher.phone,
          imageUrl: publisher.imageUrl,
          href: `/contractor/${encodeURIComponent(publisher.phone)}`,
        }
      : null,
    reportKey: a.publisherPhone ? { publisherPhone: a.publisherPhone, adId: a.id } : null,
    advertKey: null,
  };
}

/**
 * A Postgres advert (core's I2), as its page: with its trade labels and its place.
 *
 * Reads only what the page shows. I2 also carries the ids, the place ids, the typed
 * district, the expiry, the cover (the gallery has it) and the maps link; none is copied.
 * The link is the SLUG, the id when a row has none.
 */
export function adDetailFromCore(d: CoreDetail, names: { trades: string[]; place: string | null }): AdDetailView {
  return {
    canonicalPath: `/ads/${encodeURIComponent(d.slug ?? d.id)}`,
    title: d.title,
    details: d.details,
    kindLabel: kindLabelOf(d.kind),
    postedAt: stampOf(d.postedAt),
    price: adPriceOf(d.price, d.priceText),
    place: names.place,
    trades: names.trades,
    images: d.images,
    // Core's I2 has no number since the owner's decision of 10 Nov ("the contact should be through the app only"), and
    // the page's call and WhatsApp buttons are drawn only for a non-empty number: on this backend they never are.
    contactPhone: "",
    publisher: null,
    reportKey: null,
    advertKey: d.id,
  };
}
