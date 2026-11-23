// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE «+» BESIDE THE CAMERA (P1; the app's chatPlanPlus and showChatPlanSheet, milestone_chat_cards.dart): on a project's chat whose
 * hire is under way only (the room's `plansLive`). A press reads the hire's page first (RoomSteps.plus); while a close is asked the
 * room says whose close waits and nothing opens; else this popover rises with a soft spring: the project's title, «إضافة مرحلة»,
 * the close («هل تم إنجاز المشروع؟») in red, and «تراجع». Escape, the «+» again (turned to ×) and a press outside close it; a press outside closes it and
 * nothing else, as the app's sheet's barrier takes that tap (`swallowTap`). Transform and opacity only; a fade under reduced motion.
 */
import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { EASE, FAST, SLOW, seconds } from "@/lib/motion";
import { PLAN_ADD, PLAN_CLOSE, PLAN_PLUS_TIP, planAddSub, planCloseSub } from "@/lib/models/chatAbout";
import { BACK_LABEL } from "@/lib/models/projectMilestones";
import { MILESTONE_RED } from "./MilestoneButton";
import { swallowTap } from "./swallowTap";

export interface MilestoneMenuProps {
  /** The menu is open (the page was read and no close waits). */
  open: boolean;
  /** The «+»'s own read is out: its spinner. */
  reading: boolean;
  /** Some step is out in the room: the «+» waits. */
  waiting: boolean;
  otherName: string;
  projectTitle: string;
  onPlus: () => void;
  onChoose: (choice: "add" | "close" | null) => void;
}

export function MilestoneMenu({ open, reading, waiting, otherName, projectTitle, onPlus, onChoose }: MilestoneMenuProps) {
  const reduced = useReducedMotion() ?? false;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Heard first (capture), so nothing under the press can keep it from closing the menu; the press's own click is then taken.
    const away = (e: PointerEvent) => {
      if (!box.current || box.current.contains(e.target as Node)) return;
      if (e.button === 0) {
        e.preventDefault();
        swallowTap(document);
      }
      onChoose(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onChoose(null); };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", esc); };
  }, [open, onChoose]);
  const row = "flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-start transition-colors duration-[var(--duration-fast)]";
  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        data-plan-plus=""
        title={PLAN_PLUS_TIP}
        aria-label={PLAN_PLUS_TIP}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-busy={reading || undefined}
        disabled={waiting}
        // Open, the «+» is the menu's ×: it closes, and reads nothing.
        onClick={open ? () => onChoose(null) : onPlus}
        className="grid size-11 place-items-center rounded-full bg-accent-soft text-accent transition-[transform,scale,background-color] duration-[var(--duration-fast)] hover:bg-tint active:scale-95 disabled:opacity-50"
      >
        {reading ? (
          <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
        ) : (
          <motion.svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" animate={{ rotate: open && !reduced ? 45 : 0 }}
            transition={{ duration: seconds(FAST), ease: EASE.emphasized }}>
            <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
          </motion.svg>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={PLAN_PLUS_TIP}
            className="absolute bottom-[calc(100%+0.6rem)] start-0 z-30 w-[min(20rem,calc(100vw-2.5rem))] origin-bottom-right rounded-2xl border border-white/60 bg-surface/90 p-2 shadow-[var(--shadow-float)] backdrop-blur-md"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
            transition={reduced ? { duration: seconds(FAST) } : { type: "spring", duration: seconds(SLOW), bounce: 0.22 }}
          >
            {projectTitle.trim() !== "" && <p className="line-clamp-2 px-2.5 pb-1 pt-1.5 text-[13px] font-bold text-ink-muted">{projectTitle.trim()}</p>}
            <button type="button" role="menuitem" onClick={() => onChoose("add")} className={`${row} hover:bg-accent-soft/70`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11" /></svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-accent">{PLAN_ADD}</span>
                <span className="block text-xs text-ink-muted">{planAddSub(otherName)}</span>
              </span>
            </button>
            <button type="button" role="menuitem" onClick={() => onChoose("close")} className={`${row} hover:bg-[#c62828]/[0.06]`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-full" style={{ color: MILESTONE_RED, background: "rgba(198,40,40,0.1)" }}>
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v5m0 3.5v.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold" style={{ color: MILESTONE_RED }}>{PLAN_CLOSE}</span>
                <span className="block text-xs text-ink-muted">{planCloseSub(otherName)}</span>
              </span>
            </button>
            {/* «تراجع», as the cancel dialogs say: «إلغاء» under the red close read as «إلغاء المشروع». */}
            <button type="button" role="menuitem" onClick={() => onChoose(null)} className="mt-1 w-full rounded-xl py-2 text-sm font-semibold text-accent hover:bg-accent-soft/60">
              {BACK_LABEL}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
