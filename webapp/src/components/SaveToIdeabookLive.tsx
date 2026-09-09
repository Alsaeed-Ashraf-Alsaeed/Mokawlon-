// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * "احفظ في دفتر أفكار" — saving a gallery photo, and creating the book to put
 * it in.
 *
 * `/me/ideabooks` listed books and `/me/ideabooks/[id]` opened one, but nothing
 * on the site could make a book or put a photo in one: the empty state pointed
 * at `/ideas`, which is a browse surface with no save control on it. Both
 * halves are here.
 *
 * ## Why the whole book is written, not one array element
 *
 * Firestore cannot edit one element of an array in place, and every mutation
 * the UI offers — save, unsave, note, rename — changes `items`. The book is
 * small by construction (60 items, the cap the rules enforce and the reason a
 * book stays clear of the 1 MB document ceiling), so this is one small write
 * either way. `IdeabooksFirestore.save` does exactly the same thing.
 *
 * ## Photos are embedded, not referenced
 *
 * Unlike the shortlists, a book carries the photo itself — so it survives the
 * contractor editing or deleting the project it was saved from. That is what
 * makes a book a record of what somebody is planning rather than a list of
 * links that rot.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { collection, doc, getDocs, limit as fbLimit, query, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { useSession } from "@/lib/auth/useSession";
import {
  MAX_IDEABOOK_ITEMS,
  ideabookFromJson,
  photoIdFor,
  type Ideabook,
  type IdeaPhoto,
} from "@/lib/models/idea";

/** `kMaxIdeabooks`. */
const MAX_BOOKS = 20;
/** `isString('title', 60)`. */
const MAX_TITLE = 60;

const stamp = (): string =>
  new Date().toISOString().replace("T", " ").replace("Z", "");

export function SaveToIdeabookLive({ photo }: { photo: IdeaPhoto }) {
  const router = useRouter();
  const { phone, loading } = useSession();

  const [books, setBooks] = useState<Ideabook[] | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  // The books, read once when the sheet is first opened — not on page load, so
  // a visitor who never saves anything pays nothing.
  //
  // Capped at MAX_BOOKS, which is also what this component enforces on create,
  // so the cap bounds the read without ever truncating a list somebody
  // legitimately built. The cap is client-side on both front ends — nothing in
  // `firestore.rules` bounds the collection — so an unlimited query here is
  // billable without limit. `ideabooks_firestore.dart:39` caps the same read at
  // `kMaxIdeabooks`, which is the same 20.
  useEffect(() => {
    if (!open || !phone || books !== null) return;
    let live = true;
    getDocs(
      query(collection(db, "users", phone, "ideabooks"), fbLimit(MAX_BOOKS)),
    )
      .then((snap) => {
        if (!live) return;
        setBooks(
          snap.docs
            .map((d) => ideabookFromJson(d.data() as Record<string, unknown>, d.id))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        );
      })
      .catch(() => {
        if (live) setBooks([]);
      });
    return () => {
      live = false;
    };
  }, [open, phone, books]);

  if (loading || !phone) return null;

  const itemId = photoIdFor(photo.imageUrl);

  async function writeBook(book: Ideabook, items: Ideabook["items"]) {
    if (!phone) return;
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

  async function toggleIn(book: Ideabook) {
    setBusy(true);
    setError(null);
    try {
      const already = book.items.some((it) => it.id === itemId);
      if (already) {
        await writeBook(
          book,
          book.items.filter((it) => it.id !== itemId),
        );
        setSaved(null);
      } else {
        if (book.items.length >= MAX_IDEABOOK_ITEMS) {
          setError(`وصل الدفتر إلى الحد الأقصى ${MAX_IDEABOOK_ITEMS} صورة`);
          return;
        }
        await writeBook(book, [
          ...book.items,
          { id: itemId, savedAt: stamp(), photo },
        ]);
        setSaved(book.title);
      }
      // Re-read on next open rather than patching the local copy: another tab
      // or the phone may have changed the same book.
      setBooks(null);
      router.refresh();
    } catch {
      setError("تعذر حفظ الصورة");
    } finally {
      setBusy(false);
    }
  }

  async function createBook(e: React.FormEvent) {
    e.preventDefault();
    const name = title.trim().slice(0, MAX_TITLE);
    if (!phone || !name || busy) return;
    if ((books?.length ?? 0) >= MAX_BOOKS) {
      setError(`وصلت إلى الحد الأقصى ${MAX_BOOKS} دفاتر`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const id = doc(collection(db, "users", phone, "ideabooks")).id;
      const now = stamp();
      await setDoc(doc(db, "users", phone, "ideabooks", id), {
        title: name,
        createdAt: now,
        updatedAt: now,
        items: [{ id: itemId, savedAt: now, photo }],
      });
      setSaved(name);
      setTitle("");
      setBooks(null);
      router.refresh();
    } catch {
      setError("تعذر إنشاء الدفتر");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-outline w-full"
      >
        {saved ? `محفوظ في ${saved}` : "احفظ في دفتر أفكار"}
      </button>
    );
  }

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-bold">احفظ في دفتر</h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-ink-faint"
        >
          إغلاق
        </button>
      </div>

      {books === null ? (
        <p className="mt-4 text-sm text-ink-faint">جارٍ التحميل…</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-1.5">
          {books.map((b) => {
            const inBook = b.items.some((it) => it.id === itemId);
            return (
              <li key={b.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleIn(b)}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start text-sm transition-colors duration-fast disabled:opacity-50 ${
                    inBook
                      ? "border-accent/40 bg-accent-soft text-accent"
                      : "border-line bg-card hover:border-accent/40"
                  }`}
                >
                  <span className="truncate font-medium">{b.title}</span>
                  <span className="shrink-0 text-xs tabular-nums text-ink-faint">
                    {inBook ? "محفوظ ✓" : `${b.items.length}`}
                  </span>
                </button>
              </li>
            );
          })}
          {books.length === 0 && (
            <li className="text-sm text-ink-faint">لا توجد دفاتر بعد.</li>
          )}
        </ul>
      )}

      <form onSubmit={createBook} className="mt-4 flex gap-2">
        <label className="sr-only" htmlFor="new-book">
          اسم الدفتر الجديد
        </label>
        <input
          id="new-book"
          value={title}
          maxLength={MAX_TITLE}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="دفتر جديد — مثال: مجالس"
          className="min-w-0 flex-1 rounded-xl border border-line bg-card px-4 py-2.5 text-sm outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="btn btn-primary shrink-0 px-4 py-2.5 text-sm disabled:opacity-50"
        >
          إنشاء
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
