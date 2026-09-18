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
 * it, in the WhatsApp and call buttons — never the publisher's login number (core's I2).
 *
 * THE LOGIN NUMBER IS AN OPEN QUESTION, NOT A DECISION MADE HERE. The live page ships the
 * publisher's LOGIN number (the publisher link and the report menu), and F7 (17 September
 * 2026) answered "shown until the advertiser turns it off", with the switches to be built
 * with the account screens. Core's I2 publishes no publisher at all, so a Postgres page
 * shows the typed contact number and no login number and no publisher card. That differs
 * from F7's default, and is put to the owner as BC in `docs/YOUR-STEPS.md` rather than
 * settled by inheritance in either direction.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `publisher`: the publisher's card and its phone address. On Postgres there is none.
 *  - `reportKey`: the publisher's phone, which the report menu writes Firestore by.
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
  /** The advertiser's published number for the call and WhatsApp buttons, `''` when none. */
  contactPhone: string;
  /** Firestore only: the publisher's card. */
  publisher: { name: string; imageUrl: string; href: string } | null;
  /** Firestore only: what the report menu writes by. */
  reportKey: { publisherPhone: string; adId: string } | null;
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
    contactPhone: d.contactPhone,
    publisher: null,
    reportKey: null,
  };
}
