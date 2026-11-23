// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «سحب العرض», as the app offers it (my_offers_page.dart's `_withdraw`, and applications_section.dart's `_withdrawMine`
 * on «عرضي على هذا المشروع»): on a pending quote only (`canWithdraw`) — on the quote's page, only while its project is
 * open (`open`) — asked first in the app's own dialog («سحب العرض», its sentence, «إلغاء» and the red «سحب العرض»),
 * then D14 by the project's id. Done, «تم سحب عرضك» and the page drawn again from the server; refused, the API's
 * sentence for its code (`apiMessage`: a quote the customer has decided on, one withdrawn too often inside the hour);
 * a send that broke, the app's «تعذر سحب العرض، حاول مرة أخرى».
 *
 * Mounted wherever the quote is drawn, not only while it waits: drawn again, the quote reads withdrawn, and the line
 * that says so stays where the button was — on «عروضي»; on the quote's page the bar goes (a withdrawn quote is closed for
 * good: no edit, no other quote, no withdrawal), and the toast says it. Two looks: a row's quiet link («عروضي»), and the quote page's bar button
 * beside «تعديل عرضك». The dialog is the browser's own modal (`showModal`): the top layer, above the bar's blur, with
 * Escape and a press outside it as «إلغاء».
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MotionConfig, motion } from "motion/react";
import { withdrawMyQuote } from "@/lib/api/quotes";
import { apiMessage } from "@/lib/api/messages";
import { Spinner } from "@/components/Busy";
import { toast } from "@/components/ui/toastStore";
import { WITHDRAW_COPY, canWithdraw } from "@/lib/models/withdrawOffer";

export type WithdrawLook = "row" | "bar";

export function WithdrawMyOffer({
  requestId,
  status,
  open = true,
  look = "row",
}: {
  requestId: string;
  status: string;
  /** Whether the project still takes offers: the quote's page offers a withdrawal only then (the app's bar door). */
  open?: boolean;
  look?: WithdrawLook;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  async function withdraw() {
    if (busy) return;
    setAsking(false);
    setBusy(true);
    try {
      const sent = await withdrawMyQuote(requestId);
      if (sent.ok) {
        setSaid({ ok: true, text: WITHDRAW_COPY.done });
        // On the quote's page the bar has no door left once the quote reads withdrawn (it is closed for good, 0510) and goes
        // with its line: the app's toast says it where nothing is unmounted.
        if (look === "bar") toast(WITHDRAW_COPY.done);
        router.refresh();
      } else setSaid({ ok: false, text: apiMessage(sent.error) });
    } catch {
      setSaid({ ok: false, text: WITHDRAW_COPY.failed });
    } finally {
      setBusy(false);
    }
  }

  // Refused, the button stays beside the reason, as the app's stays under its toast: the quote is still the reader's.
  const offered = !said?.ok && canWithdraw(status) && open;
  if (!said && !offered) return null;

  const line = said && (
    <p
      role="status"
      className={
        look === "bar"
          ? `inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold rise-in ${
              said.ok ? "bg-accent-soft text-accent" : "bg-red-50 text-red-700"
            }`
          : `text-sm ${said.ok ? "text-accent" : "text-red-700"}`
      }
    >
      {said.ok && look === "bar" && <Tick />}
      {said.text}
    </p>
  );

  const button = offered && (
    <button
      type="button"
      onClick={() => setAsking(true)}
      disabled={busy}
      aria-busy={busy}
      className={
        look === "bar"
          ? "inline-flex h-12 w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-red-200 bg-white/70 px-4 text-sm font-bold text-red-700 transition-[transform,scale,background-color,border-color] duration-[var(--duration-fast)] hover:border-red-300 hover:bg-red-50 active:scale-[0.97] disabled:opacity-60"
          : "-my-3 ms-auto inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-red-700 transition-opacity duration-fast hover:underline active:opacity-60 disabled:opacity-50"
      }
    >
      {busy ? <Spinner className="size-4" /> : look === "bar" && <UndoIcon />}
      {WITHDRAW_COPY.action}
    </button>
  );

  return (
    <div
      className={
        look === "bar"
          ? "flex flex-[2] flex-col items-stretch justify-center gap-2"
          : "mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
      }
    >
      {look === "bar" ? (
        <>
          {button}
          {line}
        </>
      ) : (
        <>
          {line}
          {button}
        </>
      )}
      {asking && <WithdrawDialog onConfirm={() => void withdraw()} onCancel={() => setAsking(false)} />}
    </div>
  );
}

/** The app's AlertDialog: the title, its sentence, «إلغاء» and the red «سحب العرض». Opened modal by its ref; Escape (the
 *  dialog's `cancel`) and a press on the backdrop are «إلغاء». */
export function WithdrawDialog({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open && typeof el.showModal === "function") el.showModal();
      }}
      aria-labelledby="withdraw-offer-title"
      aria-describedby="withdraw-offer-body"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] overflow-visible bg-transparent p-0 text-ink backdrop:bg-deep/40 backdrop:backdrop-blur-[2px]"
    >
      <MotionConfig reducedMotion="user">
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 32 }}
          className="rounded-panel border border-card-edge bg-card p-6 shadow-float"
        >
          <h2 id="withdraw-offer-title" className="text-h3 font-extrabold">
            {WITHDRAW_COPY.title}
          </h2>
          <p id="withdraw-offer-body" className="mt-3 text-[15px] leading-relaxed text-ink-muted">
            {WITHDRAW_COPY.body}
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              autoFocus
              onClick={onCancel}
              className="btn btn-quiet px-5 py-2.5 text-sm"
            >
              {WITHDRAW_COPY.cancel}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="btn bg-red-700 px-5 py-2.5 text-sm text-white shadow-soft hover:bg-red-800"
            >
              {WITHDRAW_COPY.confirm}
            </button>
          </div>
        </motion.div>
      </MotionConfig>
    </dialog>
  );
}

function UndoIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 fill-none stroke-current stroke-2 rtl:-scale-x-100">
      <path d="M9 14 4 9l5-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Tick() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 fill-none stroke-current stroke-[2.5]">
      <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
