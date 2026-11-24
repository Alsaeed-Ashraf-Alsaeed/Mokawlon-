// منصة مقاولون — the owner's controls on a دفتر أفكار on the new backend (W-4b), through the door (one refresh on a
// lapsed token or an ended sign-in, W-2z).
//
// N3 replaces a book's photos whole, so a rename and a removal read the book first (N2) and send back its pictures in
// order. Each picture is sent alone, by its URL: a picture already in the book keeps its row (0336), with its saved
// date, the migrated texts, its live links and every field this site does not draw — what Firebase's removal kept by
// re-reading the stored array rather than rebuilding it from the parsed copy.
import { deleteIdeabook, putIdeabook, readIdeabook } from "@/lib/api/ideabooks";
import { SHELF_FULL_SAID } from "@/components/ideabookSave/saveSheetEngine";
import { NOT_CREATED, NOT_DROPPED, NOT_READ, NOT_REMOVED, NOT_RENAMED, type Done, type IdeabookEngine } from "./ideabookEngine";

const OK: Done = { ok: true };

export const apiIdeabookEngine: IdeabookEngine = {
  async rename(_owner, bookId, title) {
    const book = await readIdeabook(bookId);
    if (!book.ok) return { ok: false, message: NOT_RENAMED };
    const saved = await putIdeabook(bookId, title, book.data.photos.map((p) => ({ imageUrl: p.imageUrl })));
    return saved.ok ? OK : { ok: false, message: NOT_RENAMED };
  },

  // A book already gone is gone: 404 is what N4 answers for it, as Firestore's delete of a missing document succeeds.
  async drop(_owner, bookId) {
    const r = await deleteIdeabook(bookId);
    return r.ok || r.status === 404 ? OK : { ok: false, message: NOT_DROPPED };
  },

  // N3 at the id the prompt minted, with no photos (`items: []`): the app's `createBook` with no photo. The server's twenty-first (422 `shelf_full`)
  // is the app's sentence; anything else is not made. The same id again (a retry after a lost answer) replaces the same book.
  async create(_owner, title, id) {
    const made = await putIdeabook(id, title, []);
    if (made.ok) return OK;
    return { ok: false, message: made.status === 422 ? SHELF_FULL_SAID : NOT_CREATED };
  },

  async removePhoto(_owner, bookId, key) {
    const book = await readIdeabook(bookId);
    if (!book.ok) return { ok: false, message: NOT_READ };
    const rest = book.data.photos.filter((p) => p.imageUrl !== key);
    // Nothing matched: the photo is already gone, and a replace would only move the book's updated time.
    if (rest.length === book.data.photos.length) return OK;
    const saved = await putIdeabook(bookId, book.data.title, rest.map((p) => ({ imageUrl: p.imageUrl })));
    return saved.ok ? OK : { ok: false, message: NOT_REMOVED };
  },
};
