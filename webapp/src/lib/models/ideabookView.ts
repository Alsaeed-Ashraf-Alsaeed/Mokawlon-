// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * What the two ideabook pages draw, from either backend (W-4b): `/me/ideabooks`, one card a book, and
 * `/me/ideabooks/[id]`, one tile a photo. The pages read Firestore in a Firebase build and the visitor's own rows on the
 * new backend (core's N1 and N2, in their transaction); the views below are the one shape both reads are drawn from, so
 * the markup cannot tell which backend it is on.
 *
 * A photo's `key` is what the owner's controls name it by when it is taken out: the stored item's id on Firestore
 * (`itemFromJson`'s, the image URL for older items), the image URL on the new backend — UNIQUE (book_id, image_url) is
 * what a book holds a picture once by.
 */
import { coverUrl, photoIdFor, type Ideabook as FirestoreBook } from "./idea";
import { NO_MAKER, tileFromIdea, type IdeaTileView } from "./ideaView";
import type { Ideabook as CoreBook, IdeabookSummary } from "../../../../backend/core/src/ideabooks.ts";

export interface ShelfCardView { id: string; title: string; cover: string | null; count: number }
export interface BookPhotoView { key: string; tile: IdeaTileView }
export interface BookView { id: string; title: string; photos: BookPhotoView[] }

export const shelfCardFromFirestore = (b: FirestoreBook): ShelfCardView =>
  ({ id: b.id, title: b.title, cover: coverUrl(b) || null, count: b.items.length });

export const shelfCardFromCore = (s: IdeabookSummary): ShelfCardView =>
  ({ id: s.id, title: s.title, cover: s.coverUrl, count: s.photos });

export const bookFromFirestore = (b: FirestoreBook): BookView =>
  ({ id: b.id, title: b.title, photos: b.items.map((it) => ({ key: it.id, tile: tileFromIdea(it.photo) })) });

/**
 * A book on the new backend. A photo opens at its work's id while the portfolio row exists, and at its image URL — the
 * address a Firestore tile always opened at, which `/ideas/[id]` also answers — once the row is gone. Either way the
 * picture stays in the book (the copy is the point of saving it), and a work the contractor has taken down is 404 at
 * either address, as the Firestore page was for a deleted project.
 */
export const bookFromCore = (b: CoreBook): BookView => ({
  id: b.id,
  title: b.title,
  photos: b.photos.map((p) => ({
    key: p.imageUrl,
    tile: {
      href: `/ideas/${p.portfolioId ? encodeURIComponent(p.portfolioId) : photoIdFor(p.imageUrl)}`,
      imageUrl: p.imageUrl,
      title: p.title,
      maker: p.contractorName.trim() || NO_MAKER,
      verified: p.contractorVerified,
    },
  })),
});
