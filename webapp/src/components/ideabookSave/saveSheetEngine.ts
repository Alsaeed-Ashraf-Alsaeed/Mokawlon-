// منصة مقاولون — what the save sheet on a gallery photo («احفظ في دفتر أفكار») asks of the sign-in the build runs
// (W-4c): who is signed in, the shelf with whether each book holds the photo, putting the photo in a book or taking it
// out, and a new book holding it. Firebase's engine makes the sheet's own reads and writes; the new backend's asks
// N1–N3. Chosen by saveSheetChoice.ts.
import type { IdeaPhoto } from "@/lib/models/idea";
import type { IdeabookPhotoDraft } from "@/lib/api/ideabooks";

/** The photo as the build's engine saves it: Firestore's whole photo, or the new backend's draft (N3's item). */
export type PhotoToSave = { from: "firestore"; photo: IdeaPhoto } | { from: "api"; draft: IdeabookPhotoDraft };

/** A book on the sheet. `raw` is the engine's own: Firebase's whole book, which its write puts back. */
export interface ShelfBook { id: string; title: string; count: number; holds: boolean; raw?: unknown }

/** Why a write did not land; the sheet says each in its own words. */
export type Refusal = "book_full" | "shelf_full" | "not_saved" | "not_created";

export interface SaveSheetEngine {
  /** Whether somebody is signed in to save for: the sheet's button is drawn only then. */
  signedIn(): Promise<boolean>;
  /** The visitor's books, most recently touched first, each saying whether it holds the photo. A read that fails is no
   *  books, as it was. */
  shelf(photo: PhotoToSave): Promise<ShelfBook[]>;
  /** The photo into the book, or out of it when the book holds it; answers which it now is. */
  toggle(book: ShelfBook, photo: PhotoToSave): Promise<{ ok: true; saved: boolean } | { ok: false; why: Refusal }>;
  /** A new book named `title` (already cleaned) holding the photo. The sheet refuses a twenty-first before asking. */
  create(title: string, photo: PhotoToSave): Promise<{ ok: true } | { ok: false; why: Refusal }>;
}

/** `kMaxIdeabooks`: twenty books a shelf, the app's cap and the trigger's. */
export const MAX_BOOKS = 20;

/** What the app says, as its alert toast, over a new book asked of a full shelf (`showAlertToast('وصلت إلى الحد الأقصى $kMaxIdeabooks دفاتر')`,
 *  save_to_ideabook_sheet.dart `_createAndSave` and ideabooks_page.dart `_create`): the save sheet's door and the shelf page's «دفتر جديد» say it. */
export const SHELF_FULL_SAID = `وصلت إلى الحد الأقصى ${MAX_BOOKS} دفاتر`;
