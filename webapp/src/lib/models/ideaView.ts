// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A portfolio photograph as the gallery's tile and as its own page (10) — the ideas twin of
 * `contractorCard.ts` and `contractorDetail.ts`, whose headers argue the shape.
 *
 * Both took the Firestore `IdeaPhoto`, which is derived from a contractor's user document and
 * carries `contractorPhone`: the tile fell back to it for a name, the page linked
 * `/contractor/<phone>` twice, the report menu was keyed by it, and the save-to-ideabook
 * button, a CLIENT component, took the whole photo, so the number was in the page source.
 * Core's C7/C8 name the maker by slug and name only. So both databases map INTO these
 * shapes and the pages read nothing else; the key lists are pinned, literally, in
 * `idea-view.test.ts`.
 *
 * ## Where Postgres says something different, on purpose
 *
 *  - THE ADDRESS is the photograph's id. Firestore's was the image URL, percent-encoded,
 *    which embeds the storage host and breaks by itself the day storage moves (C8). The
 *    old address redirects permanently to the new one.
 *  - A maker with no name reads «مقاول», never a number.
 *  - THE PLACE is the photograph's own city when it names one, else its maker's (0203's
 *    override), by the catalogue's name; Firestore printed the maker's typed location.
 *  - The gallery shows core's page of 50, newest first, where Firestore swept up to 60.
 *
 * ## What only a Firestore page carries, until the write flip
 *
 *  - `saveKey`: the photo as SaveToIdeabook writes it into an ideabook, maker's phone
 *    included. `null` on Postgres, so the button is not drawn.
 *  - `reportKey`: the maker's phone, which the report menu writes by.
 */
import type { IdeaPhoto } from "./idea";
import type { IdeaPhoto as CorePhoto } from "../../../../backend/core/src/ideas.ts";
import type { PortfolioItem as CoreWork } from "../../../../backend/core/src/contractor-reviews.ts";

export interface IdeaTileView {
  /** The photograph's page, which is also the tile's React key. */
  href: string;
  imageUrl: string;
  title: string;
  /** Who made it: a name, never a number. */
  maker: string;
  verified: boolean;
}

export interface IdeaDetailView {
  canonicalPath: string;
  imageUrl: string;
  title: string;
  note: string;
  maker: { name: string; imageUrl: string; verified: boolean; href: string; place: string | null };
  trades: string[];
  /** Firestore only: the photo SaveToIdeabook writes. */
  saveKey: IdeaPhoto | null;
  /** Firestore only: what the report menu writes by. */
  reportKey: { makerPhone: string; photoId: string } | null;
}

/** The name a maker without one reads by, on Postgres. */
export const NO_MAKER = "مقاول";

/** A Firestore photo, as the live tile showed it. */
export function tileFromIdea(p: IdeaPhoto): IdeaTileView {
  return {
    href: `/ideas/${p.id}`,
    imageUrl: p.imageUrl,
    title: p.title,
    maker: p.contractorName || p.contractorPhone,
    verified: p.contractorVerified,
  };
}

/** A Firestore photo, as the live page showed it. */
export function detailFromIdea(p: IdeaPhoto): IdeaDetailView {
  return {
    canonicalPath: `/ideas/${p.id}`,
    imageUrl: p.imageUrl,
    title: p.title,
    note: p.note,
    maker: {
      name: p.contractorName || p.contractorPhone,
      imageUrl: p.contractorImageUrl,
      verified: p.contractorVerified,
      href: `/contractor/${encodeURIComponent(p.contractorPhone)}`,
      place: p.contractorLocation ? p.contractorLocation : null,
    },
    trades: p.trades,
    saveKey: p,
    reportKey: { makerPhone: p.contractorPhone, photoId: p.id },
  };
}

/** A Postgres photo (core's C7/C8), as a tile. */
export function ideaTileFromCore(p: CorePhoto): IdeaTileView {
  return {
    href: `/ideas/${encodeURIComponent(p.id)}`,
    imageUrl: p.imageUrl,
    title: p.title,
    maker: p.contractorName.trim() || NO_MAKER,
    verified: p.contractorVerified,
  };
}

/**
 * One of the same maker's other works (core's C4), as a tile. C4 carries no maker, because
 * every row is the one contractor's; the page hands it over.
 */
export function workTileFromCore(w: CoreWork, maker: { name: string; verified: boolean }): IdeaTileView {
  return {
    href: `/ideas/${encodeURIComponent(w.id)}`,
    imageUrl: w.imageUrl,
    title: w.title,
    maker: maker.name.trim() || NO_MAKER,
    verified: maker.verified,
  };
}

/** A Postgres photo (core's C8), as its page: with its trade labels and its place. */
export function ideaDetailFromCore(
  p: CorePhoto, names: { trades: string[]; place: string | null },
): IdeaDetailView {
  return {
    canonicalPath: `/ideas/${encodeURIComponent(p.id)}`,
    imageUrl: p.imageUrl,
    title: p.title,
    note: p.note,
    maker: {
      name: p.contractorName.trim() || NO_MAKER,
      imageUrl: p.contractorImageUrl,
      verified: p.contractorVerified,
      // A maker with no slug has no page to link to, and links to the directory instead.
      href: p.contractorSlug ? `/contractor/${encodeURIComponent(p.contractorSlug)}` : "/contractors",
      place: names.place,
    },
    trades: names.trades,
    saveKey: null,
    reportKey: null,
  };
}
