// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The seller's controls under one of their own listings: edit, mark sold or
 * back on sale, delete.
 *
 * `isAvailable` is the app's `updateGoodAvailability` — a merging write of the
 * one field, so a listing marked sold keeps its photos, its price and its
 * position rather than vanishing. Deleting is the `goods` rule's
 * `isOwner(phone) || isModerator()`; the moderator half is why the app draws
 * the same control on a reported listing.
 */
import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter } from "next/navigation";
import { deleteDoc, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { GoodModel } from "@/lib/models/good";

export function MyGoodActions({
  phone,
  good,
}: {
  phone: string;
  good: GoodModel;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ref = doc(db, "users", phone, "goods", good.date);

  async function setAvailable(isAvailable: boolean) {
    setBusy(true);
    setError(null);
    try {
      await setDoc(ref, { isAvailable }, { merge: true });
      router.refresh();
    } catch {
      setError("تعذر تحديث الإعلان");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("سيتم حذف الإعلان نهائيًا ولا يمكن التراجع. متابعة؟")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteDoc(ref);
      router.refresh();
    } catch {
      setError("تعذر حذف الإعلان");
    } finally {
      setBusy(false);
    }
  }

  const btn =
    "rounded-full border border-line bg-card px-3.5 py-1.5 text-xs font-medium text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent disabled:opacity-50";

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Link
        href={`/me/goods/new?edit=${encodeURIComponent(good.date)}`}
        className={btn}
      >
        تعديل
      </Link>
      <button
        type="button"
        disabled={busy}
        className={btn}
        onClick={() => setAvailable(!good.isAvailable)}
      >
        {good.isAvailable ? "تعليم كمباع" : "إعادة العرض"}
      </button>
      <button
        type="button"
        disabled={busy}
        className={`${btn} text-red-700`}
        onClick={remove}
      >
        حذف
      </button>
      {!good.isAvailable && (
        <span className="text-xs text-ink-faint">غير متاح حالياً</span>
      )}
      {error && <span className="text-xs text-red-700">{error}</span>}
    </div>
  );
}
