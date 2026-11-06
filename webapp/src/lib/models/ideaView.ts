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
 *    included. `null` on Postgres.
 *  - `reportKey`: the maker's phone, which the report menu writes by.
 *
 * ## What only a Postgres page carries
 *
 *  - `bookKey`: the photo as SaveToIdeabook saves it on the new backend (W-4c), N3's item:
 *    what the page draws of it and its own id as the live link (`portfolioId`). No maker id:
 *    C8 names the maker by slug and name, and the book's copy needs neither. `null` on
 *    Firestore, and on a photo whose picture N1 and N3 do not take (`isIdeabookPicture`).
 *    The page hands the sheet whichever one the build's sign-in saves with.
 *  - `apiReportKey`: what the report menu names on the new backend (W-10a): the maker's address,
 *    which the menu turns into their account (C2) only when a report or a block needs it, as the
 *    app's photo page looks the account up — not on every photo opened — and the photo's own id,
 *    the portfolio row O1 files as the content, and the summary it files with it: the title, else
 *    the note's first 200 characters, cut between characters (the Firebase half's cut counts UTF-16
 *    units, and an emoji across the cut reached Postgres as U+FFFD). `null` for a maker with no
 *    address (nobody to look up, so no menu, as the app hides its own) and on Firestore.
 */
import type { IdeaPhoto } from "./idea";
import type { IdeabookPhotoDraft } from "../api/ideabooks";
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
  /** The project's every picture, the cover first (PORTFOLIO-GALLERY, 0365): `[imageUrl]` on Firestore, where a
   *  project is one picture, and for a one-picture project on Postgres. */
  photos: string[];
  title: string;
  note: string;
  maker: { name: string; imageUrl: string; verified: boolean; href: string; place: string | null };
  trades: string[];
  /** Firestore only: the photo SaveToIdeabook writes. */
  saveKey: IdeaPhoto | null;
  /** Postgres only: the photo SaveToIdeabook saves through N3. */
  bookKey: IdeabookPhotoDraft | null;
  /** Firestore only: what the report menu writes by. */
  reportKey: { makerPhone: string; photoId: string } | null;
  /** Postgres only: what the new backend's report menu names, the maker by address. */
  apiReportKey: { makerSlug: string; photoId: string; summary: string } | null;
}

/** The name a maker without one reads by, on Postgres. */
export const NO_MAKER = "مقاول";

/** The first `n` characters of `s`, counted as Postgres counts a text's length (code points, not UTF-16 units). */
const upTo = (s: string, n: number): string => Array.from(s).slice(0, n).join("");

/**
 * A picture N1 asks by (`?image=`) and N3 saves (an item's imageUrl and contractorImageUrl): `https://` and something
 * after it, at most 800 characters by code point, as the API's schema counts them. The app's `_isPicture`
 * (ideabooks_api.dart), condition for condition, and neither trims: a stored address with a space before it is not one.
 */
export function isIdeabookPicture(url: string): boolean {
  const length = Array.from(url).length;
  return url.startsWith("https://") && length > "https://".length && length <= 800;
}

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
    photos: [p.imageUrl],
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
    bookKey: null,
    reportKey: { makerPhone: p.contractorPhone, photoId: p.id },
    apiReportKey: null,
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
  p: CorePhoto & { photos?: string[] }, names: { trades: string[]; place: string | null },
): IdeaDetailView {
  return {
    canonicalPath: `/ideas/${encodeURIComponent(p.id)}`,
    imageUrl: p.imageUrl,
    // C8 answers the album (0365); the cover alone when it is not there.
    photos: p.photos && p.photos.length > 0 ? p.photos : [p.imageUrl],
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
    // What the page draws, as the book's copy: the maker's name as stored (a book's tile
    // falls back to «مقاول» itself), the place and trade labels shown here. The photo's
    // own words are the item's photoNote (0150: `.note -> photo_note`); its `note` is the
    // saver's, and a new save has none. Each text is cut to its column's cap (0150), by
    // character as the column counts, as the app's sheet cuts them: N3 refuses a longer one,
    // and a refusal is the whole book's. A portfolio title may run to 200 and an item's 120.
    // The pictures go as N3 takes them, as the app's ideabookDraftOf sends them: a photo whose
    // own is not one has no save (the app saves no book holding it), and a maker's that is not
    // one goes as none, which N3 stores as '' on a new photo — the only kind sent whole here.
    bookKey: !isIdeabookPicture(p.imageUrl) ? null : {
      imageUrl: p.imageUrl,
      title: upTo(p.title, 120),
      photoNote: upTo(p.note, 2000),
      contractorName: upTo(p.contractorName, 120),
      contractorImageUrl: isIdeabookPicture(p.contractorImageUrl) ? p.contractorImageUrl : null,
      contractorLocation: upTo(names.place ?? "", 60),
      contractorVerified: p.contractorVerified,
      trades: names.trades.slice(0, 20).map((t) => upTo(t, 80)),
      portfolioId: p.id,
    },
    reportKey: null,
    apiReportKey: p.contractorSlug
      ? { makerSlug: p.contractorSlug, photoId: p.id, summary: p.title || upTo(p.note, 200) }
      : null,
  };
}
