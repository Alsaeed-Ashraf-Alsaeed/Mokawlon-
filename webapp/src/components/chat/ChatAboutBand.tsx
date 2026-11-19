// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE ROOM'S TOP CARD (the app's ChatAboutBand, chat_about.dart; the owner, 12, 13 and 17 Nov 2026): what the conversation is
 * about — «بخصوص المشروع: …» and its kin — opening the advert's page; under it, on a project, the OFFER row («عرضي على هذا
 * المشروع», «العرض المقبول», «عرض المقاول», with the hire's «مقبول - جارٍ · السعر المتفق عليه …» in it), or once the pair has a
 * hire the MILESTONES row («المراحل», the one at hand, «طلب بانتظارك» while the hire is under way) opening «مراحل المشروع». Drawn
 * from the thread the room already reads (`bandView`): no read of its own.
 *
 * A calm glassy card pinned above the conversation (backdrop-blur), its rows cross-fading in place when their words change
 * (opacity only; none under reduced motion). The app's card (deal_strip.dart `_Card`) holds three things, a hairline between
 * them: what the conversation is about (`band`; none for the pair's general chat), what became of the advert (`children`: the
 * room's closed line, 0447), and the property or good deal (`deal`: `DealBands`), which slides in when its first read lands and
 * out when it has nothing to say. The card draws nothing at all when it has none of the three.
 */
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AppLink as Link } from "@/components/nav/AppLink";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { ADVERT_GONE, CHAT_MILESTONES_WAITING, type BandView } from "@/lib/models/chatAbout";
import { MILESTONE_AMBER_GROUND, MILESTONE_AMBER_INK, MILESTONE_GREEN } from "@/components/milestones/MilestoneButton";

type Mark = "request" | "property" | "listing" | "sponsoredAd" | "quote" | "hired" | "flag";

const PATHS: Record<Mark, string> = {
  request: "M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17M8.5 11h7M8.5 14.5h7M8.5 18h4",
  property: "M3 10.5 12 4l9 6.5M5.5 9v11h13V9M10 20v-5h4v5",
  listing: "M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12v8h13v-8",
  sponsoredAd: "M4 10v4h3l6 4V6L7 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11",
  quote: "M6 3.5h9l4 4v13H6zM15 3.5v4h4M9.5 12h6M9.5 15.5h6",
  hired: "M3 12.5 7 9l3.5 1.5L14 8l7 4.5M7 9l-2 5 4.5 4 2-1.5 2 1.5 3.5-3M10.5 10.5 13 13",
  flag: "M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11",
};

function RowMark({ name }: { name: Mark }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px] shrink-0 text-accent" fill="none" stroke="currentColor"
      strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The chevron where a row opens something; in RTL it points left, the way the page opens. */
function Chevron() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0 text-ink-faint transition-transform duration-[var(--duration-fast)] group-hover:-translate-x-0.5">
      <path d="M14.5 6 8.5 12l6 6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Words that cross-fade in place when they change. */
function Fading({ text, className, testid }: { text: string; className: string; testid?: string }) {
  const reduced = useReducedMotion() ?? false;
  return (
    <span className="relative block min-w-0 flex-1">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={text}
          data-band={testid}
          className={`block truncate ${className}`}
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0 }}
          transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
        >
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

const ROW = "group flex w-full flex-col gap-1 px-4 py-2.5 text-start transition-colors duration-[var(--duration-fast)]";

/** One row: a link where it opens a page, a quiet block where it opens nothing. */
function Row({ href, label, children }: { href: string | null; label: string; children: ReactNode }) {
  return href !== null ? (
    <Link href={href} spinner={false} aria-label={label} className={`${ROW} hover:bg-accent-soft/60 focus-visible:bg-accent-soft/60 focus-visible:outline-none`}>
      {children}
    </Link>
  ) : (
    <div className={ROW}>{children}</div>
  );
}

export function ChatAboutBand({ band, deal = null, children = null }: { band: BandView | null; deal?: ReactNode; children?: ReactNode }) {
  const [goneSaid, setGoneSaid] = useState(false);
  const reduced = useReducedMotion() ?? false;
  if (band === null && !children && !deal) return null;
  const about = band?.about ?? null;
  const second = band?.second ?? null;
  return (
    <section
      aria-label={about?.line}
      data-chat-about=""
      className="sticky top-0 z-10 mx-3 mt-3 overflow-hidden rounded-2xl border border-white/60 bg-surface/75 shadow-[0_1px_2px_rgba(16,40,27,0.06),0_8px_24px_rgba(16,40,27,0.07)] backdrop-blur-md supports-[backdrop-filter]:bg-surface/60"
    >
      {about === null ? null : about.gone ? (
        // Gone: the tap says so, as the app's snack bar does, and opens nothing.
        <button type="button" onClick={() => setGoneSaid(true)} className={`${ROW} hover:bg-accent-soft/40`}>
          <span className="flex items-center gap-2.5">
            <RowMark name={about.kind} />
            <Fading text={about.line} className="text-[13px] font-semibold text-ink" testid="about" />
          </span>
          {goneSaid && <span role="status" className="ps-7 text-xs text-ink-muted">{ADVERT_GONE}</span>}
        </button>
      ) : (
        <Row href={about.href} label={about.line}>
          <span className="flex items-center gap-2.5">
            <RowMark name={about.kind} />
            <Fading text={about.line} className="text-[13px] font-semibold text-ink" testid="about" />
            {about.href !== null && <Chevron />}
          </span>
        </Row>
      )}
      {second && <div aria-hidden="true" className="mx-4 h-px bg-accent/15" />}
      {second?.row === "milestones" && (
        <Row href={second.href} label={`${second.title}: ${second.line}`}>
          <span className="flex items-center gap-2.5">
            <RowMark name="flag" />
            <span className="flex-1 truncate text-[13px] font-semibold text-ink">{second.title}</span>
            <Chevron />
          </span>
          <span className="flex items-center gap-2 ps-7">
            <Fading text={second.line} className="text-xs text-ink-muted" testid="milestones" />
            <AnimatePresence initial={false}>
              {second.waiting && (
                <motion.span
                  key="waiting"
                  data-band="waiting"
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: seconds(MEDIUM), ease: EASE.pop }}
                  className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                  style={{ color: MILESTONE_AMBER_INK, background: MILESTONE_AMBER_GROUND }}
                >
                  {CHAT_MILESTONES_WAITING}
                </motion.span>
              )}
            </AnimatePresence>
          </span>
        </Row>
      )}
      {second?.row === "offer" && (
        <Row href={second.href} label={second.hire ? `${second.label}: ${second.hire}` : second.label}>
          <span className="flex items-center gap-2.5">
            <RowMark name={second.hire ? "hired" : "quote"} />
            <Fading text={second.label} className="text-[13px] font-semibold text-ink" testid="offer" />
            {second.href !== null && <Chevron />}
          </span>
          {second.hire && (
            <span className="flex items-center gap-2 ps-7" style={{ color: MILESTONE_GREEN }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[15px] shrink-0"><circle cx="12" cy="12" r="10" fill="currentColor" /><path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></svg>
              <Fading text={second.hire} className="text-xs font-bold" testid="hire" />
            </span>
          )}
        </Row>
      )}
      {children && (
        <>
          {band !== null && <div aria-hidden="true" className="mx-4 h-px bg-accent/15" />}
          {children}
        </>
      )}
      <AnimatePresence initial={false}>
        {deal && (
          <motion.div
            key="deal"
            data-chat-deal=""
            initial={reduced ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -6 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
          >
            {(band !== null || !!children) && <div aria-hidden="true" className="mx-4 h-px bg-accent/15" />}
            {deal}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
