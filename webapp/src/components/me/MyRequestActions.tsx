// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { requestSlugFor, type AskedServiceStatus } from "@/lib/models/askedService";
import {
  CLOSED_SAID, CLOSE_PROJECT_EXPLAINED, CLOSE_PROJECT_QUESTION, DELETED_SAID, DELETE_CONFIRM, DELETE_TITLE, REOPENED_SAID,
  EDIT_AND_RESEND, deleteWarning, ownerMayEdit, ownerMayToggleOpen, workUnderWay,
} from "@/lib/models/myProject";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { hiredContractor } from "@/lib/api/offers";
import {
  CANCEL_PROJECT_BACK, CANCEL_PROJECT_BUTTON, CANCEL_PROJECT_DONE, cancelAnswer, cancelSteps, sendCancel,
} from "@/components/me/CancelProject";
import { loadRequestEngine } from "./requestChoice";
import { requireNafath } from "@/components/me/nafath/requireNafath";

/**
 * The end of a «مشاريعي» card's bottom row (design D, cab3fd12): «عدّل وأعد الإرسال» in sight on a project a moderator refused
 * (the app's `kEditAndResendLabel`, 0511: the one edit there is makes a NEW project for review and deletes this one), the rest
 * under «إجراءات» — «إغلاق المشروع» or «إعادة فتح المشروع»
 * where the app's ownerMayToggleOpen allows it, and «حذف» — with the project's other pages (`children`) beside them. Closing
 * asks «إغلاق المشروع؟» first and deleting asks «حذف المشروع», each in a sheet that rises from the card; every write is the
 * build's engine's, and the page reads again after it (`router.refresh()`), as the app's list does. The edit only while the
 * app's ownerMayEdit allows it (0511, E-a): a refused or taken-down project, never once an offer is accepted. A taken-down
 * project's card is `TakenDownCard`, whose one action is the same edit.
 *
 * While the work is under way the menu's last row is «إلغاء المشروع» in place of «حذف», which the server refuses for a hired
 * project (`request_hired`; the owner, 22 Nov 2026, «3-fix it»; the app's b061ffde3). It is the project page's cancel: its two
 * steps (`cancelSteps`, here in the card's own sheet, as close and delete are), the first naming the hired contractor — which the
 * row does not carry, so it is read once, on the tap (`hiredContractor`; «المقاول» if that read fails) — then the cancel door
 * (D6's twin, `sendCancel`), «تم إلغاء المشروع», and the list read again: the card then shows «ملغي» with «حذف» back in its menu.
 * A refusal says its own words, and the card stays as it was.
 */
export function MyRequestActions({
  phone,
  date,
  status,
  cancelled = false,
  applicationsCount,
  takenDown = false,
  children,
}: {
  phone: string;
  /** The project's own id (the document's on Firebase, the row's on the new backend). */
  date: string;
  status: AskedServiceStatus;
  /** «إلغاء المشروع» (0390): a cancelled project reopens no more. */
  cancelled?: boolean;
  applicationsCount: number;
  /** A report's takedown hid it (0384): READ-ONLY, with «عدّل وأعد الإرسال» alone (0511) — no menu, so no close, reopen, delete or
   *  cancel is drawn, and the engine is told so for each (`project.takenDown`). «مشاريعي» draws such a row as `TakenDownCard`; this is
   *  the same rule for any other caller. */
  takenDown?: boolean;
  /** The project's other pages, drawn in the menu. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<"close" | "delete" | null>(null);
  // «إلغاء المشروع»'s two steps (0: none asked), and the contractor the first names ('' until read: «المقاول»).
  const [cancelStep, setCancelStep] = useState<0 | 1 | 2>(0);
  const [hired, setHired] = useState("");
  const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // The cancel's last «نعم» is answered ONCE. The sheet that closes on it keeps its button while it leaves (MEDIUM), and that
  // button's closure still holds the step it was drawn at, so a second tap of a double tap would send the cancel again (and a
  // refusal of the second would overwrite «تم إلغاء المشروع»). Held until the question is asked again (`askCancel`), not only
  // while the send is out, so an answer that lands before the sheet has gone is not answered a second time either.
  const cancelSent = useRef(false);
  // The same for «إغلاق المشروع؟» and «حذف المشروع», whose «نعم» is that stale button too: answered once per question, held until
  // the menu asks it again (`choose`).
  const asked = useRef(false);
  const project = { phone, id: date, takenDown };
  const closed = status === "closed";
  const locked = status === "inProgress" || status === "completed" || cancelled;
  // The menu's last row: «إلغاء المشروع» while the work is under way, else «حذف».
  const underWay = workUnderWay(status);
  const toggles = ownerMayToggleOpen(status, cancelled) && !locked;
  // 0511 (the owner, 23 Nov 2026): only a project a moderator refused is edited, and (E-a, 19 Nov) never once an offer is accepted.
  const mayEdit = ownerMayEdit(status, cancelled, takenDown);

  // The menu closes on a press outside it and on Escape, as a website's menu does.
  useEffect(() => {
    if (!menu) return;
    const away = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setMenu(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);

  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 2600);
    return () => clearTimeout(t);
  }, [said]);

  async function setOpen(open: boolean) {
    if (!open) {
      if (asked.current) return;
      asked.current = true;
    }
    setAsking(null);
    // A reopen publishes the project again: Nafath first (requireNafath; 0498). A close is never asked.
    if (open && !(await requireNafath())) return;
    setBusy(true);
    try {
      const done = await (await loadRequestEngine()).setOpen(project, open);
      if (!done.ok) {
        setSaid({ text: done.message, ok: false });
        return;
      }
      setSaid({ text: open ? REOPENED_SAID : CLOSED_SAID, ok: true });
      router.refresh();
    } catch {
      setSaid({ text: "تعذر تحديث حالة الطلب، حاول مرة أخرى", ok: false });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (asked.current) return;
    asked.current = true;
    setAsking(null);
    setBusy(true);
    try {
      const done = await (await loadRequestEngine()).withdraw(project);
      if (!done.ok) {
        setSaid({ text: done.message, ok: false });
        return;
      }
      setSaid({ text: DELETED_SAID, ok: true });
      router.refresh();
    } catch {
      setSaid({ text: "تعذر حذف المشروع، حاول مرة أخرى", ok: false });
    } finally {
      setBusy(false);
    }
  }

  /** The tap on «إلغاء المشروع»: the hired contractor read once for the first step's warning, the card waiting meanwhile. */
  async function askCancel() {
    // Read-only (0384, 0511): nothing is asked of the offers, and no cancel is started, for a taken-down project.
    if (takenDown) return;
    cancelSent.current = false;
    setBusy(true);
    const name = await hiredContractor(date);
    setHired(name);
    setBusy(false);
    setCancelStep(1);
  }

  /** An answer at a step (`cancelAnswer`): the first's yes goes on to the second and sends nothing; only the second's yes sends
   *  the cancel; «تراجع» at either closes the sheet and sends nothing. */
  async function answerCancel(yes: boolean) {
    if (cancelStep === 0 || cancelSent.current) return;
    const answer = cancelAnswer(cancelStep, yes);
    setCancelStep(answer.send ? 0 : answer.next);
    if (!answer.send) return;
    cancelSent.current = true;
    setBusy(true);
    try {
      const done = await sendCancel(date, { takenDown });
      if (!done.ok) {
        // A refusal in its own words; the card stays as it was.
        setSaid({ text: done.message, ok: false });
        return;
      }
      setSaid({ text: CANCEL_PROJECT_DONE, ok: true });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function choose(what: "toggle" | "delete" | "cancel") {
    setMenu(false);
    // A question asked afresh has not been answered yet (`asked`).
    asked.current = false;
    if (what === "cancel") {
      void askCancel();
      return;
    }
    // Closing asks first: it takes the project out of every contractor's feed. Reopening does not.
    if (what === "toggle") {
      if (closed) void setOpen(true);
      else setAsking("close");
    } else {
      setAsking("delete");
    }
  }

  const pop = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: -6, scale: 0.97 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: -4, scale: 0.98 } };

  // A phone's finger gets 44px on both: the edit is 44px tall below sm (36px from sm up), and «إجراءات» keeps its 36px
  // circle with a hit area 4px past each edge, which the 4px between them stops at the edit's edge.
  return (
    <div ref={box} className="relative flex shrink-0 items-center gap-1">
      {mayEdit && (
        <Link
          href={`/me/requests/${requestSlugFor(date)}/edit`}
          className="inline-flex items-center rounded-lg px-2.5 py-2 text-[13px] font-bold text-accent transition-colors duration-fast hover:bg-accent-soft max-sm:min-h-11"
        >
          {EDIT_AND_RESEND}
        </Link>
      )}
      {!takenDown && (
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label="إجراءات"
        title="إجراءات"
        disabled={busy}
        onClick={() => setMenu((m) => !m)}
        className="relative grid size-9 place-items-center rounded-full text-ink-muted transition-colors duration-fast before:absolute before:-inset-1 before:content-[''] hover:bg-ground hover:text-ink disabled:opacity-40"
      >
        {busy ? (
          <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-accent/25 border-t-accent" />
        ) : (
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="5.5" r="1.7" /><circle cx="12" cy="12" r="1.7" /><circle cx="12" cy="18.5" r="1.7" />
          </svg>
        )}
      </button>
      )}

      <AnimatePresence>
        {menu && !takenDown && (
          <motion.div
            role="menu"
            {...pop}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className="absolute bottom-full end-0 z-30 mb-1 w-52 origin-bottom rounded-2xl border border-line/70 bg-card/95 p-1.5 shadow-xl backdrop-blur-md"
          >
            {children}
            {toggles && (
              <button type="button" role="menuitem" onClick={() => choose("toggle")} className="block w-full rounded-lg px-3 py-2 text-start text-[13px] font-medium text-ink max-sm:min-h-11 transition-colors duration-fast hover:bg-ground">
                {closed ? "إعادة فتح المشروع" : "إغلاق المشروع"}
              </button>
            )}
            {/* While the work is under way «إلغاء المشروع» stands where «حذف» was: the server refuses a hired project's delete. */}
            <button
              type="button"
              role="menuitem"
              onClick={() => choose(underWay ? "cancel" : "delete")}
              className="block w-full rounded-lg px-3 py-2 text-start text-[13px] font-medium text-[#B3261E] max-sm:min-h-11 transition-colors duration-fast hover:bg-[#B3261E]/[0.06]"
            >
              {underWay ? CANCEL_PROJECT_BUTTON : "حذف"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {asking && (
          <motion.div
            key={asking}
            role="alertdialog"
            aria-modal="false"
            aria-label={asking === "close" ? CLOSE_PROJECT_QUESTION : DELETE_TITLE}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
            className="absolute bottom-full end-0 z-30 mb-1 w-[min(20rem,calc(100vw-3rem))] rounded-2xl bg-deep/95 p-4 text-center text-white shadow-2xl backdrop-blur-md"
          >
            <p className="text-[14px] font-bold">{asking === "close" ? CLOSE_PROJECT_QUESTION : DELETE_TITLE}</p>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/75">
              {asking === "close" ? CLOSE_PROJECT_EXPLAINED : deleteWarning(applicationsCount)}
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <button
                type="button"
                autoFocus
                onClick={() => (asking === "close" ? setOpen(false) : remove())}
                className={`rounded-xl px-5 py-2 text-[13px] font-bold max-sm:min-h-11 transition-transform duration-fast active:scale-95 ${asking === "delete" ? "bg-[#B3261E] text-white" : "bg-white text-deep"}`}
              >
                {asking === "close" ? "نعم" : DELETE_CONFIRM}
              </button>
              <button
                type="button"
                onClick={() => setAsking(null)}
                className="rounded-xl bg-white/10 px-5 py-2 text-[13px] font-bold text-white max-sm:min-h-11 transition-colors duration-fast hover:bg-white/20"
              >
                {asking === "close" ? "لا" : "إلغاء"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* «إلغاء المشروع»'s two steps (`cancelSteps`), in the sheet close and delete use: the first in red, naming the hired
          contractor, with the note under it; the second the last word. «تراجع» at either sends nothing. */}
      <AnimatePresence mode="wait">
        {cancelStep !== 0 && (() => {
          const step = cancelSteps(hired)[cancelStep - 1];
          return (
            <motion.div
              key={`cancel-${step.step}`}
              role="alertdialog"
              aria-modal="false"
              aria-label={step.title}
              data-cancel-step={step.step}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
              className="absolute bottom-full end-0 z-30 mb-1 w-[min(20rem,calc(100vw-3rem))] rounded-2xl bg-deep/95 p-4 text-center text-white shadow-2xl backdrop-blur-md"
            >
              <p className="text-[14px] font-bold">{step.title}</p>
              <p className={`mt-1.5 text-[12.5px] leading-relaxed ${step.step === 1 ? "font-semibold text-[#FFB4AB]" : "text-white/75"}`}>{step.body}</p>
              {step.note && <p className="mt-1.5 text-[12px] leading-relaxed text-white/60">{step.note}</p>}
              <div className="mt-4 flex justify-center gap-3">
                <button
                  type="button"
                  autoFocus
                  onClick={() => void answerCancel(true)}
                  className="rounded-xl bg-[#B3261E] px-5 py-2 text-[13px] font-bold text-white max-sm:min-h-11 transition-transform duration-fast active:scale-95"
                >
                  {step.yes}
                </button>
                <button
                  type="button"
                  onClick={() => void answerCancel(false)}
                  className="rounded-xl bg-white/10 px-5 py-2 text-[13px] font-bold text-white max-sm:min-h-11 transition-colors duration-fast hover:bg-white/20"
                >
                  {CANCEL_PROJECT_BACK}
                </button>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* The app's toasts, as a website's: a line that rises over the row and goes. Read out as it appears. */}
      <span role="status" aria-live="polite" className="sr-only">{said?.text ?? ""}</span>
      <AnimatePresence>
        {said && !asking && cancelStep === 0 && (
          <motion.span
            aria-hidden="true"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: seconds(FAST), ease: EASE.enter }}
            className={`pointer-events-none absolute bottom-full end-0 z-30 mb-1 w-max max-w-[16rem] rounded-xl px-3 py-2 text-[12px] font-semibold text-white shadow-lg ${said.ok ? "bg-accent" : "bg-[#B3261E]"}`}
          >
            {said.text}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
