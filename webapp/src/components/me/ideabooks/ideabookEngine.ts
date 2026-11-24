// منصة مقاولون — the owner's controls on one دفتر أفكار, as an engine per build (W-4b): rename, delete, and take a
// photo back out; and, from the shelf, a new empty book («دفتر جديد»). Firebase's writes the book's document; the new
// backend's goes through N2–N4.

/** What a control shows after it ran: nothing, or its sentence. */
export type Done = { ok: true } | { ok: false; message: string };

export interface IdeabookEngine {
  /** The book's new title (already cleaned). `owner` is the Firestore path's phone; the new backend's ignores it. */
  rename(owner: string, bookId: string, title: string): Promise<Done>;
  /** The book and every photo in it. */
  drop(owner: string, bookId: string): Promise<Done>;
  /** One photo out, named by its key (`BookPhotoView.key`); a photo already gone is done. */
  removePhoto(owner: string, bookId: string, key: string): Promise<Done>;
  /** A new EMPTY book named `title` (already cleaned) at `id`, the id the prompt minted when it opened (as the app mints one in `createBook`): the
   *  shelf page's «دفتر جديد». Asked again at the same id after an answer was lost it is the same book, never a second one (N3 at one id replaces).
   *  A twenty-first book is refused with the app's own sentence (`SHELF_FULL_SAID`), any other failure with `NOT_CREATED`. */
  create(owner: string, title: string, id: string): Promise<Done>;
}

// The controls' own sentences, as they were (MyIdeabookActions); the new backend's refusals are told in the same words,
// as Firebase's failures were.
export const NOT_RENAMED = "تعذر إعادة التسمية";
export const NOT_DROPPED = "تعذر حذف الدفتر";
export const NOT_REMOVED = "تعذر إزالة الصورة";
export const NOT_READ = "تعذر قراءة الدفتر";
/** The save sheet's own line for a book that was not made (`SITE_SAID.not_created`): the app has no twin of it (its books are on the phone first). */
export const NOT_CREATED = "تعذر إنشاء الدفتر";
