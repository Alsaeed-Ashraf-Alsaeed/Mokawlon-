// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «مراحل المشروع» in the browser (the app's ProjectMilestonesPage): the page the server drew, then every step through the API —
 * each answering the page as it now stands, drawn as it comes (MilestonesPageEngine: one step at a time, a read older than a
 * step's answer dropped, a refusal said in a line and the page read again). It reads again, quietly, each time it is shown again
 * (the tab back, a back-forward return, a return inside the site: useReadsAgainWhenShown), as the app's page does when shown
 * again or when a push is heard — every step tells the other side (0481), whose page this is too.
 *
 * Its clock: the first render uses the server's moment, so the server's HTML and the browser's first render say the same
 * «منذ …»; the browser's own clock takes over after it, and again each time the page is drawn anew — every step's answer, every
 * read, the page shown again — as the app's build takes DateTime.now() each time it draws. «Today» is Riyadh's (riyadhDay).
 */
import { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import {
  milestonesPageView, riyadhDay, type MilestoneAction, type MilestoneCardView, type MilestonesPage,
} from "@/lib/models/projectMilestones";
import { EASE, SLOW, seconds } from "@/lib/motion";
import { useConfirmStep } from "./ConfirmStep";
import { MilestoneSheet } from "./MilestoneSheet";
import { MilestonesBoard } from "./MilestonesBoard";
import {
  MilestonesPageEngine, milestonesDoors, pressAdd, pressClosing, pressMilestone, type MilestonesSheet, type MilestonesState,
  type Presses,
} from "./MilestonesPageEngine";
import { ReasonSheet } from "./ReasonSheet";

export interface MilestonesPageViewProps {
  /** The project chat whose hire this is. */
  chatId: string;
  /** The page as the server read it. */
  initial: MilestonesPage;
  /** The other one of the two, as the chat names them. */
  otherName: string;
  /** The price the customer accepted, for the foot; null with none. */
  agreedPrice: number | null;
  /** The server's moment (ISO), the first render's clock. */
  now: string;
}

/** Which sheet is open, kept while it slides away. */
type Sheet = MilestonesSheet;

/** How long a refusal's line stays. */
const NOTICE_MS = 4500;

export function MilestonesPageView({ chatId, initial, otherName, agreedPrice, now: serverNow }: MilestonesPageViewProps) {
  const [state, setState] = useState<MilestonesState>(() => ({ page: initial, busy: null, landed: null, notice: null }));
  const [now, setNow] = useState(() => new Date(serverNow));
  // Every change the engine makes is a page drawn anew, and takes the clock with it (one render: React batches the two).
  const [engine] = useState(() => new MilestonesPageEngine(initial, milestonesDoors(chatId), (next) => {
    setState(next);
    setNow(new Date());
  }));
  const [sheet, setSheet] = useState<{ sheet: Sheet; open: boolean; n: number } | null>(null);
  const [heard, setHeard] = useState(0);
  const [confirm, question] = useConfirmStep();

  // The browser's clock, once the server's has drawn the first render.
  useEffect(() => { setNow(new Date()); }, []);
  useReadsAgainWhenShown(() => {
    setNow(new Date());
    void engine.read();
  });
  // A refusal's line goes after a while; a new one replaces it.
  useEffect(() => {
    const n = state.notice?.n;
    if (n === undefined) return;
    const t = window.setTimeout(() => setHeard(n), NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [state.notice?.n]);

  const today = riyadhDay(now);
  const view = milestonesPageView(state.page, { otherName, projectTitle: "", agreedPrice, today, now });
  const busy = state.busy !== null;

  const open = (s: Sheet) => setSheet((was) => ({ sheet: s, open: true, n: (was?.n ?? 0) + 1 }));
  const close = () => setSheet((was) => (was ? { ...was, open: false } : was));
  const milestone = (id: string) => state.page.milestones.find((m) => m.id === id) ?? null;

  const presses: Presses = { engine, busy: () => engine.current.busy !== null, confirm, open, otherName, page: () => engine.current.page };
  function onAction(item: MilestoneCardView, a: MilestoneAction) {
    const m = milestone(item.id);
    if (m) void pressMilestone(m, a, presses);
  }
  function onClosing(a: MilestoneAction) {
    const ask = state.page.closing;
    if (ask) void pressClosing(ask, a, presses);
  }

  const s = sheet?.sheet;
  const notice = state.notice !== null && state.notice.n !== heard ? state.notice : null;
  return (
    <MotionConfig reducedMotion="user">
      <MilestonesBoard
        view={view}
        busy={state.busy}
        landed={state.landed}
        onAdd={() => pressAdd(presses)}
        onAction={onAction}
        onClosing={onClosing}
      />

      <MilestoneSheet
        key={`sheet-${s?.kind === "reason" ? 0 : sheet?.n ?? 0}`}
        open={sheet?.open === true && s?.kind !== "reason"}
        mode={s?.kind === "edit" ? (s.m.state === "proposed" ? "revise" : "change") : "add"}
        otherName={otherName}
        initial={s?.kind === "edit" ? s.m.values : null}
        today={today}
        onSubmit={(values) => (s?.kind === "edit" ? engine.change(s.m, values) : engine.propose(values))}
        onClose={close}
      />
      <ReasonSheet
        key={`reason-${s?.kind === "reason" ? sheet?.n ?? 0 : 0}`}
        open={sheet?.open === true && s?.kind === "reason"}
        heading={s?.kind === "reason" ? s.heading : ""}
        otherName={otherName}
        onSubmit={(reason) => (s?.kind === "reason" ? engine.refuse(s.target, s.ask, reason) : Promise.resolve(null))}
        onClose={close}
      />
      {question}

      {/* A refusal, said in a line (the app's snack bar). */}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[65] flex justify-center px-4" role="status" aria-live="polite">
        <AnimatePresence>
          {notice && (
            <motion.div
              key={notice.n}
              className="pointer-events-auto max-w-md rounded-2xl bg-deep/95 px-4 py-3 text-[0.9rem] font-semibold leading-relaxed text-white shadow-[var(--shadow-float)] backdrop-blur-md"
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ type: "spring", duration: seconds(SLOW), bounce: 0.2, opacity: { ease: EASE.enter } }}
              onClick={() => setHeard(notice.n)}
            >
              {notice.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
