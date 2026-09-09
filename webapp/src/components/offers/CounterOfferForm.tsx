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
} from "@/lib/models/application";
import { riyadhStamp } from "@/lib/models/askedService";
import { counterOfferProposed } from "@/lib/notifications/events";
import { notify } from "@/lib/notifications/send";

/**
 * The customer putting a number back to a contractor.
 *
 * **A round never changes `status`.** That is the whole safety argument: the
 * never-self-approve clause in `firestore.rules` stays exactly as written,
 * `onApplicationApproved` sees nothing, and «قبلت العرض» keeps meaning the one
 * thing it has always meant — the approval batch in `OffersList`.
 *
 * `arrayUnion` rather than a read-modify-write: it appends without a billed
 * read and cannot lose a round the contractor filed in the same second, which a
 * read-modify-write silently would.
 *
 * The price is NOT written here. The stored offer belongs to the contractor,
 * and a customer's counter is a proposal against it, not an edit of it — the
 * Dart's `appendQuoteRound` draws the same line.
 */
export function CounterOfferForm({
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
  const [open, setOpen] = useState(false);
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

  async function send() {
    if (busy) return;
    const n = Number(price || 0);
    if (!Number.isFinite(n) || n <= 0 || n > MAX_QUOTE_PRICE) {
      setError("اكتب سعرًا صحيحًا بالأرقام");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await setDoc(
        doc(
          db,
          "users", customerPhone,
          "askedServices", serviceDate,
          "applications", offer.contractorPhone,
        ),
        {
          rounds: arrayUnion({
            by: "customer",
            kind: "counter",
            price: n,
            durationDays: Number(days || 0),
            note: clampRoundNote(note),
            at: riyadhStamp(),
          }),
          negotiation: "countered",
        },
        { merge: true },
      );
      // A counter is a question with a number in it, and the side that now owes
      // a reply is the contractor. Same event, same copy, as `fileQuoteRound`
      // in `user_cubit.dart`.
      void notify(
        offer.contractorPhone,
        counterOfferProposed({
          byName: offer.customerName,
          byPhone: customerPhone,
          customerPhone,
          serviceDate,
          price: n,
        }),
      );

      setOpen(false);
      setNote("");
      onDone();
    } catch {
      setError("تعذر إرسال السعر، حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-sm font-medium text-accent underline"
      >
        {offer.rounds.length > 0 ? "ردّ على السعر" : "قدّم سعراً مقابلاً"}
      </button>
    );
  }

  const input =
    "w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent";

  return (
    <div className="mt-3 rounded-xl border border-line p-4">
      <p className="text-sm font-bold text-ink">سعر مقابل</p>
      <p className="mt-1 text-sm text-ink-faint">
        يُسجَّل على العرض نفسه، فيبقى للطرفين سجل واحد لما اتُّفق عليه بدل رسائل
        متفرقة.
      </p>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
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
          onClick={send}
          disabled={busy}
          className="btn btn-primary px-5 py-2 text-sm"
        >
          {busy ? "جارٍ الإرسال…" : "إرسال"}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={busy}
          className="text-sm text-ink-muted underline"
        >
          إلغاء
        </button>
      </div>
    </div>
  );
}
