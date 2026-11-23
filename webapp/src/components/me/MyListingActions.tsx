// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { useRouter } from "next/navigation";
import { RUN_ENDED_NOTICE } from "@/lib/models/listing";
import { loadMyListingEngine } from "./myListingChoice";
import { RUN_FAILED, type MyListingEngine, type MyListingResult, type MyListingRow } from "./myListingEngine";
import { requireNafath } from "@/components/me/nafath/requireNafath";

/**
 * What a seller may do to their own listing without an admin.
 *
 * Pause, mark sold, edit, delete. Each maps to one of the rules' disjoint
 * update clauses, and the two that are not a content edit deliberately do NOT
 * re-enter review — marking a load of cement sold must not need a moderator.
 *
 * Editing does re-enter review, and the button says so, because a seller who
 * expects an instant change and gets a queue will think it is broken. What each
 * write is, is the build's engine's (`./myListingChoice`): Firebase's document,
 * or the new backend's availability route and withdrawal (W-2g).
 */
export function MyListingActions({ listing }: { listing: MyListingRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(write: (engine: MyListingEngine) => Promise<MyListingResult>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const done = await write(await loadMyListingEngine());
      if (done.ok) router.refresh();
      else {
        setError(done.message);
        if (done.reload) router.refresh();
      }
    } catch {
      setError(RUN_FAILED);
    } finally {
      setBusy(false);
    }
  }

  const sold = listing.dealStatus === "sold";

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span
        className={`rounded-full px-2.5 py-1 text-xs ${
          listing.sellerStatus.tone === "live"
            ? "bg-accent/10 text-accent"
            : listing.sellerStatus.tone === "rejected"
              ? "bg-red-50 text-red-700"
              : "bg-tint text-ink-muted"
        }`}
      >
        {listing.sellerStatus.label}
      </span>

      <Link
        href={`/me/goods/new?edit=${encodeURIComponent(listing.id)}`}
        className="btn btn-outline px-3 py-1.5 text-xs"
      >
        تعديل
      </Link>

      <button
        type="button"
        disabled={busy}
        className="btn btn-outline px-3 py-1.5 text-xs"
        onClick={async () => {
          // Taken back from sold, it is on sale again: Nafath first (requireNafath; 0498). Marking it sold is never asked.
          if (sold && !(await requireNafath())) return;
          await run((engine) => engine.setAvailability(listing.id, { dealStatus: sold ? "available" : "sold" }));
        }}
      >
        {sold ? "إعادة العرض" : "تعليم كمباع"}
      </button>

      {/* Not over a run that has ended, sold or not: «إعادة التشغيل» cannot bring it back — the API refuses it
          (`run_ended`), where the worker's sweep once undid it within the interval, a loop rev11 measured — and pausing
          it hides nothing. The notice says what does (rev22's F1: a sold listing past its run kept the switch). */}
      {!listing.sellerStatus.runOver && (
        <button
          type="button"
          disabled={busy}
          className="btn btn-outline px-3 py-1.5 text-xs"
          onClick={async () => {
            // Switched back on, it is shown again: Nafath first (requireNafath; 0498). A pause is never asked.
            if (!listing.isActive && !(await requireNafath())) return;
            await run((engine) => engine.setAvailability(listing.id, { isActive: !listing.isActive }));
          }}
        >
          {listing.isActive ? "إيقاف مؤقت" : "إعادة التشغيل"}
        </button>
      )}

      <button
        type="button"
        disabled={busy}
        className="btn btn-outline px-3 py-1.5 text-xs text-red-700"
        onClick={() => {
          if (!confirm("حذف هذا العرض نهائياً؟")) return;
          run((engine) => engine.remove(listing.id));
        }}
      >
        حذف
      </button>

      {listing.status === "rejected" && listing.reviewNote && (
        <p className="w-full text-xs text-red-700">سبب الرفض: {listing.reviewNote}</p>
      )}
      {/* Still approved and still in this list, but on no board: without this the seller cannot find it anywhere.
          The app's sentence under the same card (my_listings_page.dart), without its day count (RUN_ENDED_NOTICE). */}
      {listing.sellerStatus.runEnded && <p className="w-full text-xs text-amber-800">{RUN_ENDED_NOTICE}</p>}
      {error && <p className="w-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
