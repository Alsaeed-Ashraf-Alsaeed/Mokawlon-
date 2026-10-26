// منصة مقاولون — the save sheet on a gallery photo on the new backend (W-4c), through the door (one refresh on a lapsed
// token or an ended sign-in, W-2z).
//
// The shelf is N1 asked with the photo's picture, so each book says whether it holds it (holds) without reading every
// book. N3 replaces a book's photos whole, so a save reads the book first (N2) and sends back its pictures in order,
// each alone, by its URL — a picture already in the book keeps its row (0336), with everything it was saved with — and
// the new photo whole, as the page drew it. A new book's id is minted here, as N3 takes the client's.
import { putIdeabook, readIdeabook, readMyIdeabooks } from "@/lib/api/ideabooks";
import { MAX_IDEABOOK_ITEMS } from "@/lib/models/idea";
import type { SaveSheetEngine } from "./saveSheetEngine";

export const apiSaveSheetEngine: SaveSheetEngine = {
  // The gate drew the button by the API's sign-in mark; a mark that outlived its session is told by the door.
  async signedIn() {
    return true;
  },

  async shelf(photo) {
    if (photo.from !== "api") return [];
    const r = await readMyIdeabooks(photo.draft.imageUrl);
    if (!r.ok) return [];
    return r.data.items.map((b) => ({ id: b.id, title: b.title, count: b.photos, holds: b.holds === true }));
  },

  async toggle(shelved, photo) {
    if (photo.from !== "api") return { ok: false, why: "not_saved" };
    const book = await readIdeabook(shelved.id);
    if (!book.ok) return { ok: false, why: "not_saved" };
    const kept = book.data.photos.filter((p) => p.imageUrl !== photo.draft.imageUrl).map((p) => ({ imageUrl: p.imageUrl }));
    const holds = kept.length < book.data.photos.length;
    if (!holds && kept.length >= MAX_IDEABOOK_ITEMS) return { ok: false, why: "book_full" };
    const saved = await putIdeabook(shelved.id, book.data.title, holds ? kept : [...kept, photo.draft]);
    return saved.ok ? { ok: true, saved: !holds } : { ok: false, why: "not_saved" };
  },

  async create(title, photo) {
    if (photo.from !== "api") return { ok: false, why: "not_created" };
    const r = await putIdeabook(crypto.randomUUID(), title, [photo.draft]);
    if (r.ok) return { ok: true };
    return { ok: false, why: r.status === 422 ? "shelf_full" : "not_created" };
  },
};
