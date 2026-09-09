// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import {
  MAX_QUOTE_ROUNDS,
  awaitingRoundFrom,
  hasNegotiation,
  type Application,
  type QuoteRound,
} from "@/lib/models/application";

/**
 * The rounds of one negotiation, oldest first.
 *
 * The mirror of `mobile-app/lib/ui/widgets/quotes/negotiation_thread.dart`. It
 * exists because the haggling was happening in the chat, where it is a scroll
 * of sentences neither side can point at afterwards — and the number that ends
 * up in the payment plan is the one both sides have to have agreed on.
 *
 * Read-only: the actions live with the caller, which owns the write.
 */
export function NegotiationThread({
  offer,
  viewerIsCustomer,
}: {
  offer: Application;
  viewerIsCustomer: boolean;
}) {
  if (!hasNegotiation(offer)) return null;

  const owed = awaitingRoundFrom(offer);
  const owedByMe = owed !== null && (owed === "customer") === viewerIsCustomer;

  return (
    <div className="mt-3 rounded-xl bg-surface px-4 py-3">
      <p className="text-sm font-bold text-ink-muted">
        التفاوض — {offer.rounds.length} من {MAX_QUOTE_ROUNDS}
      </p>
      <ol className="mt-2 space-y-2">
        {offer.rounds.map((r, i) => (
          <li key={`${r.at}-${i}`}>
            <Row round={r} viewerIsCustomer={viewerIsCustomer} />
          </li>
        ))}
      </ol>
      {owed && (
        <p className="mt-2 text-sm text-ink-faint">
          {owedByMe ? "بانتظار ردك" : "بانتظار رد الطرف الآخر"}
        </p>
      )}
    </div>
  );
}

function Row({
  round,
  viewerIsCustomer,
}: {
  round: QuoteRound;
  viewerIsCustomer: boolean;
}) {
  const mine = (round.by === "customer") === viewerIsCustomer;
  const who = mine ? "أنت" : round.by === "customer" ? "العميل" : "المقاول";
  const tone =
    round.kind === "accepted"
      ? "text-accent"
      : round.kind === "declined"
        ? "text-red-700"
        : "text-ink-muted";

  return (
    <div className="flex flex-wrap items-baseline gap-2 text-sm">
      <span className="font-bold text-ink">{who}</span>
      {round.price > 0 && (
        <span className={`font-bold tabular-nums ${tone}`}>
          {round.price.toLocaleString("en-US")} ريال
        </span>
      )}
      {round.durationDays > 0 && (
        <span className="text-ink-faint">{round.durationDays} يوم</span>
      )}
      {round.kind === "accepted" && <span className={tone}>وافق</span>}
      {round.kind === "declined" && <span className={tone}>لم يوافق</span>}
      {round.note && <span className="w-full text-ink-muted">{round.note}</span>}
    </div>
  );
}
