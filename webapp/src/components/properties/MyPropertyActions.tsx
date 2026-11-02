// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * The owner's controls under one of their own listings: pause/resume, mark
 * the deal, delete — the writes an owner makes without re-entering review,
 * plus the delete. What each writes is the build's engine's
 * (`./myPropertyChoice`): Firebase's document, or the new backend's flags route
 * and withdrawal (W-2f). Editing — which DOES re-enter review — lives on the
 * /me/properties/new composer via `?edit=`.
 */
import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter } from "next/navigation";
import { DEAL_STATUS_LABEL, type PropertyDealStatus } from "@/lib/models/property";
import type { PropertyFlags } from "@/lib/api/properties";
import { loadMyPropertyEngine } from "./myPropertyChoice";
import { REMOVE_FAILED, UPDATE_FAILED, type MyPropertyRow } from "./myPropertyEngine";

export function MyPropertyActions({ property }: { property: MyPropertyRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function write(flags: PropertyFlags) {
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadMyPropertyEngine()).setFlags(property.id, flags);
      if (done.ok) router.refresh();
      else {
        setError(done.message);
        if (done.reload) router.refresh();
      }
    } catch {
      setError(UPDATE_FAILED);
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
      const done = await (await loadMyPropertyEngine()).remove(property.id);
      if (done.ok) router.refresh();
      else setError(done.message);
    } catch {
      setError(REMOVE_FAILED);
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
          {/* Not over a lapsed licence or an ended run: «إعادة التشغيل» cannot bring it back, and on the new backend
              the worker's sweep switches a lapsed ad off again within the interval (rev11, PILL-SIBLINGS). */}
          {!property.runOver && (
            <button
              type="button"
              disabled={busy}
              className={btn}
              onClick={() => write({ isActive: !property.isActive })}
            >
              {property.isActive ? "إيقاف مؤقت" : "إعادة التشغيل"}
            </button>
          )}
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
      {property.views !== null && <span className="text-xs text-ink-faint">{property.views} مشاهدة</span>}
      {error && <span className="text-xs text-red-700">{error}</span>}
    </div>
  );
}
