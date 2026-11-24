// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
 * The reads and writes are the build's engine's (`ideabookSave/saveSheetChoice.ts`,
 * W-4c): Firebase's writes the whole book document, as this file did, with its
 * reasons; the new backend's asks N1 with the photo's picture and saves through
 * N2/N3. The sheet, its words and its caps are the same in both.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MAX_IDEABOOK_ITEMS } from "@/lib/models/idea";
import { loadSaveSheetEngine } from "./ideabookSave/saveSheetChoice";
import { SAVE_TO_IDEABOOK, SaveToIdeabookButton } from "./SaveToIdeabookButton";
import { MAX_BOOKS, SHELF_FULL_SAID, type PhotoToSave, type Refusal, type ShelfBook } from "./ideabookSave/saveSheetEngine";
import { sayAlert } from "@/components/properties/sayToast";

/** `isString('title', 60)`. */
const MAX_TITLE = 60;

/**
 * The two sentences the APP says over a refused save, word for word, as its alert toast (save_to_ideabook_sheet.dart, `showAlertToast`, four seconds):
 *
 *  - «الدفتر ممتلئ — الحد 60 صورة», when a save into a book was refused AND the book is really full (`!saved && mounted && book.isFull`: the second
 *    review of fixI, 24 Nov 2026: a save is also refused where the shelf is not this account's, and a toast that says the book is full over a book that
 *    is not is a false one). The site decides it the same way and at the same moment: `book_full` comes only from the engine's own read of the book,
 *    just before the write (the app's `book.isFull`), and a book that already holds the photo is never «full» (the press takes it out). It is never
 *    said for the sheet's cached count, nor for a refusal of another kind.
 *  - «وصلت إلى الحد الأقصى 20 دفاتر», when a new book is asked of a full shelf (`_createAndSave`: `Ideabooks.instance.isFull`), before anything is sent.
 */
const APP_SAID = {
  book_full: `الدفتر ممتلئ — الحد ${MAX_IDEABOOK_ITEMS} صورة`,
  shelf_full: SHELF_FULL_SAID,
} as const;

/**
 * The sheet's own lines, which the app has no twin of: its books are on the phone first and a failed mirror is sent again later, so a save
 * never fails there. The site's save IS the server's, so one that did not land is said, inline and in these words as before: never in the
 * app's «full» sentence.
 */
const SITE_SAID = {
  not_saved: "تعذر حفظ الصورة",
  not_created: "تعذر إنشاء الدفتر",
} as const;

export function SaveToIdeabookLive({ photo, say = sayAlert }: { photo: PhotoToSave; say?: (message: string) => unknown }) {
  const router = useRouter();
  // Null until the engine says whether anybody is signed in: the button waits for it, as it waited for the session.
  const [who, setWho] = useState<boolean | null>(null);

  const [books, setBooks] = useState<ShelfBook[] | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void loadSaveSheetEngine()
      .then((engine) => engine.signedIn())
      .then((on) => {
        if (live) setWho(on);
      }, () => {
        if (live) setWho(false);
      });
    return () => {
      live = false;
    };
  }, []);

  // The books, read once when the sheet is first opened — not on page load, so
  // a visitor who never saves anything pays nothing.
  useEffect(() => {
    if (!open || !who || books !== null) return;
    let live = true;
    loadSaveSheetEngine()
      .then((engine) => engine.shelf(photo))
      .then((shelf) => {
        if (live) setBooks(shelf);
      })
      .catch(() => {
        if (live) setBooks([]);
      });
    return () => {
      live = false;
    };
  }, [open, who, books, photo]);

  if (!who) return null;

  /** A refusal: the app's two sentences as its alert toast (nothing inline beside them: an earlier line of the site's own is cleared first, the
   *  round 18 review's L2), the site's own two inline. */
  function refuse(why: Refusal) {
    if (why === "book_full" || why === "shelf_full") {
      setError(null);
      say(APP_SAID[why]);
    } else setError(SITE_SAID[why]);
  }

  async function toggleIn(book: ShelfBook) {
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadSaveSheetEngine()).toggle(book, photo);
      if (!done.ok) {
        refuse(done.why);
        return;
      }
      setSaved(done.saved ? book.title : null);
      // Re-read on next open rather than patching the local copy: another tab
      // or the phone may have changed the same book.
      setBooks(null);
      router.refresh();
    } catch {
      setError(SITE_SAID.not_saved);
    } finally {
      setBusy(false);
    }
  }

  async function createBook(e: React.FormEvent) {
    e.preventDefault();
    const name = title.trim().slice(0, MAX_TITLE);
    if (!name || busy) return;
    if ((books?.length ?? 0) >= MAX_BOOKS) {
      refuse("shelf_full");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadSaveSheetEngine()).create(name, photo);
      if (!done.ok) {
        refuse(done.why);
        return;
      }
      setSaved(name);
      setTitle("");
      setBooks(null);
      router.refresh();
    } catch {
      setError(SITE_SAID.not_created);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <SaveToIdeabookButton label={saved ? `محفوظ في ${saved}` : SAVE_TO_IDEABOOK} onPress={() => setOpen(true)} />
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
            const inBook = b.holds;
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
                    {inBook ? "محفوظ ✓" : `${b.count}`}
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
