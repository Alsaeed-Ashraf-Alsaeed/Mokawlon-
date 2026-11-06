// منصة مقاولون — the save sheet on a gallery photo on Firebase (W-4c): its reads and writes, moved here word for word
// from SaveToIdeabookLive.tsx, with the sheet's reasons for them. The books are `users/{phone}/ideabooks/{id}`, each
// one document carrying its photos.
//
// Why the whole book is written, not one array element: Firestore cannot edit one element of an array in place, and
// every mutation the UI offers — save, unsave, note, rename — changes `items`. The book is small by construction (60
// items, the cap the rules enforce and the reason a book stays clear of the 1 MB document ceiling), so this is one
// small write either way. `IdeabooksFirestore.save` does exactly the same thing.
//
// Photos are embedded, not referenced: unlike the shortlists, a book carries the photo itself — so it survives the
// contractor editing or deleting the project it was saved from.
import { onAuthStateChanged, type User } from "firebase/auth";
import { collection, doc, getDocs, limit as fbLimit, query, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";
import { MAX_IDEABOOK_ITEMS, ideabookFromJson, photoIdFor, type Ideabook } from "@/lib/models/idea";
import { MAX_BOOKS, type SaveSheetEngine } from "./saveSheetEngine";

/** The signed-in account once Firebase has restored it, as the sheet's session hook read it. */
const signedIn = (): Promise<User | null> =>
  new Promise((resolve) => {
    const off = onAuthStateChanged(auth, (user) => {
      off();
      resolve(user);
    });
  });

const stamp = (): string =>
  new Date().toISOString().replace("T", " ").replace("Z", "");

async function writeBook(phone: string, book: Ideabook, items: Ideabook["items"]) {
  await setDoc(doc(db, "users", phone, "ideabooks", book.id), {
    title: book.title,
    createdAt: book.createdAt,
    updatedAt: stamp(),
    items: items.map((it) => ({
      id: it.id,
      savedAt: it.savedAt,
      photo: it.photo,
    })),
  });
}

export const firebaseSaveSheetEngine: SaveSheetEngine = {
  async signedIn() {
    return ((await signedIn())?.uid ?? null) !== null;
  },

  // Capped at MAX_BOOKS, which is also what the sheet enforces on create, so the cap bounds the read without ever
  // truncating a list somebody legitimately built. The cap is client-side on both front ends — nothing in
  // `firestore.rules` bounds the collection — so an unlimited query here is billable without limit.
  // `ideabooks_firestore.dart:39` capped the same read at `kMaxIdeabooks`, the same 20 (the app's Firebase build, removed in API-ONLY f4894927).
  async shelf(photo) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone || photo.from !== "firestore") return [];
    const itemId = photoIdFor(photo.photo.imageUrl);
    try {
      const snap = await getDocs(query(collection(db, "users", phone, "ideabooks"), fbLimit(MAX_BOOKS)));
      return snap.docs
        .map((d) => ideabookFromJson(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((b) => ({ id: b.id, title: b.title, count: b.items.length, holds: b.items.some((it) => it.id === itemId), raw: b }));
    } catch {
      return [];
    }
  },

  async toggle(shelved, photo) {
    const phone = (await signedIn())?.uid ?? null;
    const book = shelved.raw as Ideabook | undefined;
    if (!phone || !book || photo.from !== "firestore") return { ok: false, why: "not_saved" };
    const itemId = photoIdFor(photo.photo.imageUrl);
    try {
      const already = book.items.some((it) => it.id === itemId);
      if (already) {
        await writeBook(phone, book, book.items.filter((it) => it.id !== itemId));
        return { ok: true, saved: false };
      }
      if (book.items.length >= MAX_IDEABOOK_ITEMS) return { ok: false, why: "book_full" };
      await writeBook(phone, book, [...book.items, { id: itemId, savedAt: stamp(), photo: photo.photo }]);
      return { ok: true, saved: true };
    } catch {
      return { ok: false, why: "not_saved" };
    }
  },

  async create(title, photo) {
    const phone = (await signedIn())?.uid ?? null;
    if (!phone || photo.from !== "firestore") return { ok: false, why: "not_created" };
    try {
      const id = doc(collection(db, "users", phone, "ideabooks")).id;
      const now = stamp();
      await setDoc(doc(db, "users", phone, "ideabooks", id), {
        title,
        createdAt: now,
        updatedAt: now,
        items: [{ id: photoIdFor(photo.photo.imageUrl), savedAt: now, photo: photo.photo }],
      });
      return { ok: true };
    } catch {
      return { ok: false, why: "not_created" };
    }
  },
};
