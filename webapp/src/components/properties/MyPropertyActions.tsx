// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The owner's controls under one of their own listings: pause/resume, mark
 * the deal, delete. Exactly the writes `firestore.rules` lets an owner make
 * without re-entering review (`isActive`/`dealStatus`), plus the delete.
 * Editing — which DOES re-enter review — lives on the /me/properties/new
 * composer via `?edit=`.
 */
import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter } from "next/navigation";
import { deleteDoc, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import {
  DEAL_STATUS_LABEL,
  type Property,
  type PropertyDealStatus,
} from "@/lib/models/property";

export function MyPropertyActions({ property }: { property: Property }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function write(data: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await updateDoc(doc(db, "properties", property.id), data);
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
      await deleteDoc(doc(db, "properties", property.id));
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
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href={`/me/properties/new?edit=${encodeURIComponent(property.id)}`}
        className={btn}
      >
        تعديل (يعيد المراجعة)
      </Link>
      {property.status === "approved" && (
        <>
          <button
            type="button"
            disabled={busy}
            className={btn}
            onClick={() => write({ isActive: !property.isActive })}
          >
            {property.isActive ? "إيقاف مؤقت" : "إعادة التشغيل"}
          </button>
          <select
            disabled={busy}
            className={btn}
            value={property.dealStatus}
            aria-label="حالة الصفقة"
            onChange={(e) =>
              write({ dealStatus: e.target.value as PropertyDealStatus })
            }
          >
            {(
              Object.keys(DEAL_STATUS_LABEL) as PropertyDealStatus[]
            ).map((s) => (
              <option key={s} value={s}>
                {DEAL_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </>
      )}
      <button
        type="button"
        disabled={busy}
        className={`${btn} text-red-700`}
        onClick={remove}
      >
        حذف
      </button>
      <span className="text-xs text-ink-faint">{property.views} مشاهدة</span>
      {error && <span className="text-xs text-red-700">{error}</span>}
    </div>
  );
}
