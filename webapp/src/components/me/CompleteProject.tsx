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
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { arrayUnion, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { notify } from "@/lib/notifications/send";
import { projectCompleted } from "@/lib/notifications/events";
import { riyadhStamp } from "@/lib/models/askedService";

export function CompleteProject({
  customerPhone,
  customerName,
  serviceDate,
  serviceDetails,
  contractorPhone,
}: {
  customerPhone: string;
  customerName: string;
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
      const completedAt = riyadhStamp();

      // The status write is the record, and it goes first and alone. The two
      // follow-ons below are best-effort: a completed project whose job count
      // lagged is recoverable, while a «تعذر» message over a completion that
      // actually committed is a lie the customer cannot check.
      await setDoc(
        doc(db, "users", customerPhone, "askedServices", serviceDate),
        { status: "completed", isOpen: false, completedAt },
        { merge: true },
      );

      if (contractorPhone) {
        // The same stable id the app writes — `{customerPhone}|{serviceDate}`
        // — so a project finished through the app and the site counts once,
        // not twice. `firestore.rules` proves the hire before allowing this,
        // and the customer who accepted the offer holds exactly that record.
        try {
          await setDoc(
            doc(db, "users", contractorPhone),
            {
              // Field for field what `recordCompletedJob` writes in Dart —
              // `id`, `title`, `completedAt`. A different key here would be
              // two shapes for one record, and whichever stack read the other's
              // would render a blank entry.
              jobsDone: arrayUnion({
                id: `${customerPhone}|${serviceDate}`,
                title: serviceDetails.slice(0, 60),
                completedAt,
              }),
            },
            { merge: true },
          );
        } catch {
          // A count that lagged is repaired by the next completion; a thrown
          // error here would strand a project that is already finished.
        }
        void notify(
          contractorPhone,
          projectCompleted({ customerName, customerPhone, serviceDate }),
        );
      }

      router.refresh();
    } catch {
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
