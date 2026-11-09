// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «سحب العرض» on a quote in «عروضي», as the app's my_offers_page.dart offers it: on a pending quote only (`canWithdraw`),
 * asked first in the app's dialog's words, then D14 by the project's id. Done, «تم سحب عرضك» and the list drawn again
 * from the server; refused, the API's sentence for its code (`apiMessage`, as the app's cubit raises it: a quote the
 * customer has decided on, one withdrawn too often inside the hour).
 *
 * Mounted on every row that carries its project's id, not only a pending one: the list drawn again shows the quote
 * withdrawn, and the line that says so stays where the button was.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { withdrawMyQuote } from "@/lib/api/quotes";
import { apiMessage } from "@/lib/api/messages";
import { WITHDRAW_COPY, canWithdraw } from "@/lib/models/withdrawOffer";

export function WithdrawMyOffer({ requestId, status }: { requestId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  async function withdraw() {
    if (busy || !window.confirm(WITHDRAW_COPY.body)) return;
    setBusy(true);
    try {
      const sent = await withdrawMyQuote(requestId);
      if (sent.ok) {
        setSaid({ ok: true, text: WITHDRAW_COPY.done });
        router.refresh();
      } else setSaid({ ok: false, text: apiMessage(sent.error) });
    } catch {
      setSaid({ ok: false, text: WITHDRAW_COPY.failed });
    } finally {
      setBusy(false);
    }
  }

  // Refused, the button stays beside the reason, as the app's stays under its toast: the quote is still the reader's.
  const offered = !said?.ok && canWithdraw(status);
  if (!said && !offered) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      {said && (
        <p role="status" className={`text-sm ${said.ok ? "text-accent" : "text-red-700"}`}>
          {said.text}
        </p>
      )}
      {offered && (
        <button
          type="button"
          onClick={() => void withdraw()}
          disabled={busy}
          className="ms-auto text-sm font-semibold text-red-700 hover:underline disabled:opacity-50"
        >
          {WITHDRAW_COPY.action}
        </button>
      )}
    </div>
  );
}
