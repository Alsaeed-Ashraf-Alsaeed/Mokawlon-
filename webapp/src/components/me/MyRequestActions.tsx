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
  deleteWarning, editLabel, ownerMayEdit, ownerMayToggleOpen,
} from "@/lib/models/myProject";
import { EASE, FAST, MEDIUM, seconds } from "@/lib/motion";
import { loadRequestEngine } from "./requestChoice";
import { requireNafath } from "@/components/me/nafath/requireNafath";

/**
 * The end of a «مشاريعي» card's bottom row (design D, cab3fd12): «تعديل» in sight («تعديل وإعادة الإرسال» on a refused
 * project alone, the one an edit sends back for review), the rest under «إجراءات» — «إغلاق المشروع» or «إعادة فتح المشروع»
 * where the app's ownerMayToggleOpen allows it, and «حذف» — with the project's other pages (`children`) beside them. Closing asks «إغلاق المشروع؟» first and
 * deleting asks «حذف المشروع», each in a sheet that rises from the card; every write is the build's engine's, and the
 * page reads again after it (`router.refresh()`), as the app's list does. «تعديل» only while the app's ownerMayEdit
 * allows it (E-a): not once an offer is accepted.
 */
export function MyRequestActions({
  phone,
  date,
  status,
  cancelled = false,
  applicationsCount,
  children,
}: {
  phone: string;
  /** The project's own id (the document's on Firebase, the row's on the new backend). */
  date: string;
  status: AskedServiceStatus;
  /** «إلغاء المشروع» (0390): a cancelled project reopens no more. */
  cancelled?: boolean;
  applicationsCount: number;
  /** The project's other pages, drawn in the menu. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState<"close" | "delete" | null>(null);
  const [said, setSaid] = useState<{ text: string; ok: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const project = { phone, id: date };
  const closed = status === "closed";
  const locked = status === "inProgress" || status === "completed" || cancelled;
  const toggles = ownerMayToggleOpen(status, cancelled) && !locked;
  // E-a (the owner, 19 Nov 2026): no edit once an offer is accepted — in progress, completed, cancelled; D4 refuses it.
  const mayEdit = ownerMayEdit(status, cancelled);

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

  function choose(what: "toggle" | "delete") {
    setMenu(false);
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

  // A phone's finger gets 44px on both: «تعديل» is 44px tall below sm (36px from sm up), and «إجراءات» keeps its 36px
  // circle with a hit area 4px past each edge, which the 4px between them stops at «تعديل»'s edge.
  return (
    <div ref={box} className="relative flex shrink-0 items-center gap-1">
      {mayEdit && (
        <Link
          href={`/me/requests/${requestSlugFor(date)}/edit`}
          className="inline-flex items-center rounded-lg px-2.5 py-2 text-[13px] font-bold text-accent transition-colors duration-fast hover:bg-accent-soft max-sm:min-h-11"
        >
          {editLabel(status)}
        </Link>
      )}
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

      <AnimatePresence>
        {menu && (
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
            <button type="button" role="menuitem" onClick={() => choose("delete")} className="block w-full rounded-lg px-3 py-2 text-start text-[13px] font-medium text-[#B3261E] max-sm:min-h-11 transition-colors duration-fast hover:bg-[#B3261E]/[0.06]">
              حذف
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

      {/* The app's toasts, as a website's: a line that rises over the row and goes. Read out as it appears. */}
      <span role="status" aria-live="polite" className="sr-only">{said?.text ?? ""}</span>
      <AnimatePresence>
        {said && !asking && (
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
