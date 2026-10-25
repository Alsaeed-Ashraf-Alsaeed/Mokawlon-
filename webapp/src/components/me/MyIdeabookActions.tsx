// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The owner's controls on one دفتر أفكار: rename, delete, and take a photo
 * back out.
 *
 * The app has had all three since `ideabook_page.dart` shipped its overflow
 * menu. The site had none of them: a book could be created (by saving a photo
 * into it) and then never renamed, never emptied and never removed — so a book
 * made by a mis-tap was permanent, and «دفتر بدون اسم» stayed that way forever.
 *
 * Each control asks the build's engine (`./ideabooks/ideabookChoice`, loaded only when one is pressed): Firebase's
 * writes the book's document as these controls did, and the new backend's goes through N2–N4. Why a removal reads the
 * book first is said in each engine.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { loadIdeabookEngine } from "./ideabooks/ideabookChoice";
import { NOT_DROPPED, NOT_REMOVED, NOT_RENAMED, type Done } from "./ideabooks/ideabookEngine";

/** `Ideabook.cleanTitle` in the Dart — same ceiling, same collapse. */
const cleanTitle = (raw: string): string =>
  raw.replace(/\s+/g, " ").trim().slice(0, 60);

export function MyIdeabookActions({
  owner,
  bookId,
  title,
  count,
  /** When set, this control also offers "remove this photo from the book". */
  removeKey,
  compact = false,
}: {
  /** The Firestore path's phone in a Firebase build; the new backend's engine ignores it. */
  owner: string;
  bookId: string;
  title: string;
  /** How many photos the book holds, for the delete's confirmation. */
  count: number;
  removeKey?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** One control's run: the page re-read when it is done, its sentence when not — `failed` for an engine that did not
   *  load. */
  async function run(act: () => Promise<Done>, failed: string) {
    setBusy(true);
    setError(null);
    try {
      const done = await act();
      if (done.ok) router.refresh();
      else setError(done.message);
    } catch {
      setError(failed);
    } finally {
      setBusy(false);
    }
  }

  async function rename() {
    const next = cleanTitle(window.prompt("اسم الدفتر", title || "") ?? "");
    if (!next || next === title) return;
    await run(async () => (await loadIdeabookEngine()).rename(owner, bookId, next), NOT_RENAMED);
  }

  async function remove() {
    if (
      !window.confirm(
        count > 0
          ? `سيُحذف الدفتر و${count} صورة محفوظة فيه. لا يمكن التراجع. متابعة؟`
          : "سيُحذف الدفتر نهائياً. متابعة؟",
      )
    ) {
      return;
    }
    await run(async () => (await loadIdeabookEngine()).drop(owner, bookId), NOT_DROPPED);
  }

  async function removePhoto() {
    if (!removeKey) return;
    await run(async () => (await loadIdeabookEngine()).removePhoto(owner, bookId, removeKey), NOT_REMOVED);
  }

  const action =
    "text-sm font-semibold transition-opacity duration-fast hover:opacity-75 disabled:opacity-40";

  if (removeKey) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={removePhoto}
        title="إزالة من الدفتر"
        aria-label="إزالة من الدفتر"
        className="absolute end-2 top-2 grid size-8 place-items-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity duration-fast group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-40"
      >
        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    );
  }

  return (
    <div className={`flex flex-wrap items-center gap-4 ${compact ? "" : "mt-3"}`}>
      <button
        type="button"
        disabled={busy}
        onClick={rename}
        className={`${action} text-accent`}
      >
        إعادة تسمية
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={remove}
        className={`${action} text-red-700`}
      >
        حذف الدفتر
      </button>
      {error && (
        <span role="alert" className="text-sm text-red-600">
          {error}
        </span>
      )}
    </div>
  );
}
