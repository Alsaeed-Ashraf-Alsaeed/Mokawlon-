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
 * ## Removing a photo re-reads the raw document first
 *
 * Two things force that, and the second is the important one.
 *
 * `arrayRemove` is out because the array holds objects with nested `photo`
 * maps and it matches by deep equality — one differing space and the removal
 * silently does nothing.
 *
 * And the array cannot be rebuilt from the PARSED book, because this site's
 * `IdeaItem` does not carry every field the app writes: the Dart's
 * `IdeaItem.toJson` stores a per-photo `note` that `itemFromJson` here drops.
 * Rebuilding from the parsed copy would therefore delete every note in the book
 * as a side effect of removing one photo — silently, and only for people who
 * use both front ends. So this reads the stored array, filters it, and writes
 * back exactly what was there minus one entry; a field this build has never
 * heard of survives untouched.
 *
 * One extra read per removal, and worth it: the alternative is a data loss
 * nobody would attribute to this button.
 *
 * `updatedAt` moves on every write, because `myIdeabooks` sorts on it — a book
 * you just edited that stays at the bottom of the list reads as a write that
 * did not land.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { deleteDoc, doc, getDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { riyadhStamp } from "@/lib/models/askedService";
import { photoIdFor, type Ideabook } from "@/lib/models/idea";

/**
 * A stored item's id, derived exactly as `itemFromJson` derives it.
 *
 * Older items have no `id` of their own and are identified by their image URL,
 * which is why this cannot simply read `raw.id`.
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

/** `Ideabook.cleanTitle` in the Dart — same ceiling, same collapse. */
const cleanTitle = (raw: string): string =>
  raw.replace(/\s+/g, " ").trim().slice(0, 60);

export function MyIdeabookActions({
  phone,
  book,
  /** When set, this control also offers "remove this photo from the book". */
  removePhotoId,
  compact = false,
}: {
  phone: string;
  book: Ideabook;
  removePhotoId?: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ref = doc(db, "users", phone, "ideabooks", book.id);

  async function rename() {
    const next = cleanTitle(
      window.prompt("اسم الدفتر", book.title || "") ?? "",
    );
    if (!next || next === book.title) return;
    setBusy(true);
    setError(null);
    try {
      await updateDoc(ref, { title: next, updatedAt: riyadhStamp() });
      router.refresh();
    } catch {
      setError("تعذر إعادة التسمية");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const n = book.items.length;
    if (
      !window.confirm(
        n > 0
          ? `سيُحذف الدفتر و${n} صورة محفوظة فيه. لا يمكن التراجع. متابعة؟`
          : "سيُحذف الدفتر نهائياً. متابعة؟",
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteDoc(ref);
      router.refresh();
    } catch {
      setError("تعذر حذف الدفتر");
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto() {
    if (!removePhotoId) return;
    setBusy(true);
    setError(null);
    try {
      // The STORED array, not the parsed one — see the note at the top.
      const snap = await getDoc(ref);
      const stored = snap.data()?.items;
      if (!Array.isArray(stored)) {
        setError("تعذر قراءة الدفتر");
        return;
      }
      const items = stored.filter((raw) => idOf(raw) !== removePhotoId);
      // Nothing matched: the photo is already gone, and writing the array back
      // unchanged would only move `updatedAt` for no reason.
      if (items.length === stored.length) return;
      await updateDoc(ref, { items, updatedAt: riyadhStamp() });
      router.refresh();
    } catch {
      setError("تعذر إزالة الصورة");
    } finally {
      setBusy(false);
    }
  }

  const action =
    "text-sm font-semibold transition-opacity duration-fast hover:opacity-75 disabled:opacity-40";

  if (removePhotoId) {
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
