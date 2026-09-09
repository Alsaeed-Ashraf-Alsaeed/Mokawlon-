// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useState } from "react";
import { arrayUnion, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import {
  MAX_QUOTE_PRICE,
  clampRoundNote,
  standingPrice,
  type Application,
  type RoundKind,
} from "@/lib/models/application";
import { riyadhStamp } from "@/lib/models/askedService";
import {
  counterOfferProposed,
  counterOfferSettled,
} from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";

/**
 * The contractor's half of a negotiation, on the site.
 *
 * The customer could counter from `/me/requests/[date]` and the contractor
 * could only answer in the app — so a negotiation started on the site had no
 * second half there. This is the mirror of the accept / decline / counter row
 * on `applications_section.dart`.
 *
 * **Accepting is not approving.** It re-files the contractor's own offer at the
 * standing price and attaches an `accepted` round; `status` is untouched, so
 * the customer still has to approve. That is what keeps the never-self-approve
 * clause in `firestore.rules` exactly as written — and it is why this writes
 * `price` while `CounterOfferForm` (the customer's) deliberately does not: the
 * stored offer is the contractor's, and only they may move its number.
 */
export function ContractorRoundActions({
  customerPhone,
  serviceDate,
  offer,
  onDone,
}: {
  customerPhone: string;
  serviceDate: string;
  offer: Application;
  onDone: () => void;
}) {
  const [countering, setCountering] = useState(false);
  const [price, setPrice] = useState(
    standingPrice(offer) > 0 ? String(standingPrice(offer)) : "",
  );
  // A counter that can only move the price is half a counter: «أقبل بالسعر
  // لكن أحتاج أسبوعين إضافيين» is the commonest shape a real negotiation
  // takes, and without this the only way to say it was to reject and re-quote.
  const [days, setDays] = useState(
    offer.durationDays > 0 ? String(offer.durationDays) : "",
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ref = doc(
    db,
    "users", customerPhone,
    "askedServices", serviceDate,
    "applications", offer.contractorPhone,
  );

  async function file(kind: RoundKind, amount: number, withDays = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await setDoc(
        ref,
        {
          rounds: arrayUnion({
            by: "contractor",
            kind,
            price: amount,
            durationDays: withDays ? Number(days || 0) : 0,
            note: clampRoundNote(note),
            at: riyadhStamp(),
          }),
          negotiation:
            kind === "accepted"
              ? "agreed"
              : kind === "declined"
                ? "declined"
                : "countered",
          // Only on a move that names a number, and only from this side — the
          // stored offer is the contractor's own.
          ...(amount > 0 ? { price: amount } : {}),
        },
        { merge: true },
      );
      // The customer is the side that now owes a reply — or the side whose
      // number was just taken or refused. The three kinds map onto two events
      // exactly as `fileQuoteRound` in `user_cubit.dart` maps them.
      void notify(
        customerPhone,
        kind === "counter"
          ? counterOfferProposed({
              byName: offer.contractorName,
              byPhone: offer.contractorPhone,
              customerPhone,
              serviceDate,
              price: amount,
            })
          : counterOfferSettled({
              accepted: kind === "accepted",
              byName: offer.contractorName,
              byPhone: offer.contractorPhone,
              customerPhone,
              serviceDate,
            }),
      );

      setCountering(false);
      setNote("");
      onDone();
    } catch {
      setError("تعذر إرسال ردك، حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-xl border border-white/20 bg-white/10 px-3.5 py-2.5 text-sm text-white outline-none focus:border-white/60";

  if (countering) {
    return (
      <div className="mt-3 rounded-xl border border-white/20 p-4">
        <p className="text-sm font-bold text-white">اقترح سعراً آخر</p>
        {error && <p className="mt-2 text-sm text-red-200">{error}</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-[9rem_9rem_1fr]">
          <input
            className={input}
            dir="ltr"
            inputMode="numeric"
            value={price}
            disabled={busy}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d]/g, ""))}
            aria-label="السعر الذي تقترحه"
          />
          <input
            className={input}
            dir="ltr"
            inputMode="numeric"
            value={days}
            disabled={busy}
            onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, ""))}
            placeholder="المدة بالأيام (اختياري)"
            aria-label="مدة التنفيذ بالأيام"
          />
          <input
            className={input}
            value={note}
            disabled={busy}
            maxLength={280}
            placeholder="سبب مختصر (اختياري)"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const n = Number(price || 0);
              if (!Number.isFinite(n) || n <= 0 || n > MAX_QUOTE_PRICE) {
                setError("اكتب سعرًا صحيحًا بالأرقام");
                return;
              }
              void file("counter", n, true);
            }}
            className="rounded-xl bg-white px-5 py-2 text-sm font-bold text-accent"
          >
            {busy ? "جارٍ الإرسال…" : "إرسال"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setCountering(false)}
            className="text-sm text-white/80 underline"
          >
            إلغاء
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      {error && <p className="w-full text-sm text-red-200">{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={() => void file("accepted", standingPrice(offer))}
        className="rounded-xl bg-white px-5 py-2 text-sm font-bold text-accent disabled:opacity-60"
      >
        أوافق على {standingPrice(offer).toLocaleString("en-US")} ريال
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => setCountering(true)}
        className="text-sm text-white underline"
      >
        اقترح سعراً آخر
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void file("declined", 0)}
        className="text-sm text-white/80 underline"
      >
        لا أستطيع
      </button>
    </div>
  );
}
