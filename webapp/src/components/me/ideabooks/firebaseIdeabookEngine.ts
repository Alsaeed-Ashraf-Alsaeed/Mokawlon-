// منصة مقاولون — the owner's controls on a دفتر أفكار in a Firebase build (W-4b): the writes MyIdeabookActions made,
// moved here word for word.
//
// ## Removing a photo re-reads the raw document first
//
// Two things force that, and the second is the important one.
//
// `arrayRemove` is out because the array holds objects with nested `photo` maps and it matches by deep equality — one
// differing space and the removal silently does nothing.
//
// And the array cannot be rebuilt from the PARSED book, because this site's `IdeaItem` does not carry every field the
// app writes: the Dart's `IdeaItem.toJson` stores a per-photo `note` that `itemFromJson` here drops. Rebuilding from
// the parsed copy would therefore delete every note in the book as a side effect of removing one photo — silently, and
// only for people who use both front ends. So this reads the stored array, filters it, and writes back exactly what
// was there minus one entry; a field this build has never heard of survives untouched.
//
// One extra read per removal, and worth it: the alternative is a data loss nobody would attribute to this button.
//
// `updatedAt` moves on every write, because `myIdeabooks` sorts on it — a book you just edited that stays at the bottom
// of the list reads as a write that did not land.
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { riyadhStamp } from "@/lib/models/askedService";
import { photoIdFor } from "@/lib/models/idea";
import { NOT_CREATED, NOT_DROPPED, NOT_READ, NOT_REMOVED, NOT_RENAMED, type Done, type IdeabookEngine } from "./ideabookEngine";

/**
 * A stored item's id, derived exactly as `itemFromJson` derives it.
 *
 * Older items have no `id` of their own and are identified by their image URL, which is why this cannot simply read
 * `raw.id`.
 */
function idOf(raw: unknown): string {
  if (typeof raw !== "object" || raw === null) return "";
  const e = raw as Record<string, unknown>;
  const nested =
    typeof e.photo === "object" && e.photo !== null
      ? (e.photo as Record<string, unknown>)
      : e;
  const id = typeof e.id === "string" ? e.id : "";
  const imageUrl = typeof nested.imageUrl === "string" ? nested.imageUrl : "";
  return id || photoIdFor(imageUrl);
}

const OK: Done = { ok: true };
const ref = (owner: string, bookId: string) => doc(db, "users", owner, "ideabooks", bookId);

export const firebaseIdeabookEngine: IdeabookEngine = {
  async rename(owner, bookId, title) {
    try {
      await updateDoc(ref(owner, bookId), { title, updatedAt: riyadhStamp() });
      return OK;
    } catch {
      return { ok: false, message: NOT_RENAMED };
    }
  },

  async drop(owner, bookId) {
    try {
      await deleteDoc(ref(owner, bookId));
      return OK;
    } catch {
      return { ok: false, message: NOT_DROPPED };
    }
  },

  // A document at the id the prompt minted, with no items, as the save sheet makes one with its photo (`firebaseSaveSheetEngine.create`): both stamps one
  // moment; the same id again replaces it, never a second book. The shelf's twenty-book cap is the page's (it asks nothing of a full shelf); nothing in the
  // rules bounds the collection.
  async create(owner, title, id) {
    try {
      const at = riyadhStamp();
      await setDoc(ref(owner, id), { title, createdAt: at, updatedAt: at, items: [] });
      return OK;
    } catch {
      return { ok: false, message: NOT_CREATED };
    }
  },

  async removePhoto(owner, bookId, key) {
    try {
      // The STORED array, not the parsed one — see the note at the top.
      const snap = await getDoc(ref(owner, bookId));
      const stored = snap.data()?.items;
      if (!Array.isArray(stored)) return { ok: false, message: NOT_READ };
      const items = stored.filter((raw) => idOf(raw) !== key);
      // Nothing matched: the photo is already gone, and writing the array back unchanged would only move `updatedAt`
      // for no reason.
      if (items.length === stored.length) return OK;
      await updateDoc(ref(owner, bookId), { items, updatedAt: riyadhStamp() });
      return OK;
    } catch {
      return { ok: false, message: NOT_REMOVED };
    }
  },
};
