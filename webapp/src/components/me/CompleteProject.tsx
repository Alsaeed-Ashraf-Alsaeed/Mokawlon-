// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «تأكيد إنجاز المشروع» — the exit from `inProgress`.
 *
 * The site could put a project INTO `inProgress` (`OffersList` writes it the
 * moment an offer is accepted) and had nothing anywhere that took it out
 * again: no write in `webapp/src` ever set `completed`. A customer who hired
 * on the site was stuck on «قيد التنفيذ» for good, the contractor's
 * «أعمال منجزة» never grew for work done through the browser, and neither
 * party got the notice the app has always sent. Ported from
 * `completeAskedServiceFromCubit` in `user_cubit.dart`, in the order that
 * function commits things and for the same reasons.
 *
 * The writes are the build's engine's (`offers/offersChoice.ts`, W-2o): on
 * Firebase the status, the job credit and the notice; on the new backend the
 * API's D6, which credits the job and tells the hire itself (0256, 0300) and
 * refuses a plan still unpaid or unaccepted by name.
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { loadOffersEngine } from "@/components/offers/offersChoice";

export function CompleteProject({
  customerPhone,
  customerName,
  serviceDate,
  serviceDetails,
  contractorPhone,
}: {
  customerPhone: string;
  customerName: string;
  /** The project's own id: Firebase's document (its date), or the new backend's. */
  serviceDate: string;
  serviceDetails: string;
  /** The approved offer's contractor. Empty when no offer was accepted. */
  contractorPhone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function complete() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const done = await (await loadOffersEngine()).complete(
        { customerPhone, id: serviceDate, customerName }, serviceDetails, contractorPhone,
      );
      if (!done.ok) {
        setError(done.message);
        setBusy(false);
        // A project already finished in another tab, or not under way: read again (the W-2o review's N2).
        router.refresh();
        return;
      }
      router.refresh();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError("تعذر تأكيد الإنجاز، برجاء المحاولة مرة أخرى");
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <div className="mt-6">
        <button
          type="button"
          onClick={() => setAsking(true)}
          className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white"
        >
          تأكيد إنجاز المشروع
        </button>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-xl border border-black/10 p-4">
      <p className="text-sm">
        هل أنجز المقاول العمل؟ سيُغلق المشروع ويُضاف إلى أعماله المنجزة، ولا
        يمكن التراجع عن ذلك.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={complete}
          className="rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? "جارٍ التأكيد…" : "نعم، تم الإنجاز"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setAsking(false)}
          className="rounded-xl border border-black/10 px-4 py-2.5 text-sm"
        >
          إلغاء
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
