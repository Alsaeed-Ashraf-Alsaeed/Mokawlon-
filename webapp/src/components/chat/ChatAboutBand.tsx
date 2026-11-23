// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * THE ROOM'S TOP CARD (the app's ChatAboutBand, chat_about.dart; the owner, 12, 13 and 17 Nov 2026): what the conversation is
 * about — «بخصوص المشروع: …» and its kin — opening the advert's page; under it, on a project, the OFFER row («عرضي على هذا
 * المشروع», «العرض المقبول», «عرض المقاول», with the hire's «مقبول - جارٍ · السعر المتفق عليه …» in it), or once the pair has a
 * hire the MILESTONES row («المراحل», the one at hand, «طلب بانتظارك» while the hire is under way) opening «مراحل المشروع», and
 * while that hire is under way its PERIOD under it («مدة التنفيذ: من … إلى …», 0503), with why its dates moved where the offer was
 * accepted after its start; that row opens nothing. Drawn from the thread the room already reads (`bandView`): no read on opening.
 *
 * Every row opens something, with its chevron, as the app's three taps are always set. The first row and the offer row read what
 * they are about first (the app's `_openAdvert` and `_openOffer`; `RowOpener`): one or two reads on the tap, a spinner in the
 * chevron's place while they are out, then the page — or «لم يعد هذا العنصر متاحا» in the site's toast for a SnackBar's four
 * seconds, and the room stays. A gone advert's row too: its owner's own read may find it. Each row is still a link, so a click the
 * browser keeps (a new tab, a new window) opens its page as it is. The milestones row opens its page straight away.
 *
 * A calm glassy card pinned above the conversation (backdrop-blur), its rows cross-fading in place when their words change
 * (opacity only; none under reduced motion). The app's card (deal_strip.dart `_Card`) holds three things, a hairline between
 * them: what the conversation is about (`band`; none for the pair's general chat), what became of the advert (`children`: the
 * room's closed line, 0447), and the property or good deal (`deal`: `DealBands`), which slides in when its first read lands and
 * out when it has nothing to say. The card draws nothing at all when it has none of the three.
 */
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Spinner } from "@/components/Busy";
import { AppLink as Link } from "@/components/nav/AppLink";
import { toast } from "@/components/ui/toastStore";
import { firstThatOpens } from "@/lib/api/chatTargets";
import { EASE, MEDIUM, seconds } from "@/lib/motion";
import { CHAT_MILESTONES_WAITING, type BandView } from "@/lib/models/chatAbout";
import { MILESTONE_AMBER_GROUND, MILESTONE_AMBER_INK, MILESTONE_GREEN } from "@/components/milestones/MilestoneButton";
import { STEP_SAID_MS } from "./chatRoomEngine";
import { RowOpener, keptByBrowser, type OpenRow } from "./rowOpener";

type Mark = "request" | "property" | "listing" | "sponsoredAd" | "quote" | "hired" | "flag" | "period";

const PATHS: Record<Mark, string> = {
  request: "M9 4h6v3H9zM7 5.5H5.5v15h13v-15H17M8.5 11h7M8.5 14.5h7M8.5 18h4",
  property: "M3 10.5 12 4l9 6.5M5.5 9v11h13V9M10 20v-5h4v5",
  listing: "M4 9.5 5.5 4h13L20 9.5M4 9.5h16M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M5.5 12v8h13v-8",
  sponsoredAd: "M4 10v4h3l6 4V6L7 10zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11",
  quote: "M6 3.5h9l4 4v13H6zM15 3.5v4h4M9.5 12h6M9.5 15.5h6",
  hired: "M3 12.5 7 9l3.5 1.5L14 8l7 4.5M7 9l-2 5 4.5 4 2-1.5 2 1.5 3.5-3M10.5 10.5 13 13",
  flag: "M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11",
  period: "M4.5 6.5h15v13h-15zM4.5 10.5h15M8.5 4v4M15.5 4v4M8 14h3M8 17h6",
};

function RowMark({ name }: { name: Mark }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[18px] shrink-0 text-accent" fill="none" stroke="currentColor"
      strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The chevron where a row opens something; in RTL it points left, the way the page opens. While the row's read is out, a spinner
 *  stands in its place. */
function Chevron({ reading = false }: { reading?: boolean }) {
  if (reading) return <Spinner className="size-4 shrink-0 text-ink-faint" />;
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

/** One row, a link to its page. With `onOpen`, a plain click reads first (`RowOpener`); a click the browser keeps opens the link. */
export function Row({ href, label, onOpen, reading = false, children }: {
  href: string; label: string; onOpen?: () => void; reading?: boolean; children: ReactNode;
}) {
  return (
    <Link
      href={href}
      spinner={false}
      aria-label={label}
      aria-busy={reading || undefined}
      onClick={onOpen && ((e) => {
        if (keptByBrowser(e)) return;
        e.preventDefault();
        onOpen();
      })}
      className={`${ROW} hover:bg-accent-soft/60 focus-visible:bg-accent-soft/60 focus-visible:outline-none active:bg-accent-soft/80`}
    >
      {children}
    </Link>
  );
}

/** The top card's two reading rows, one opener for both: which is reading, and the tap, with this render's router. */
function useRowOpener() {
  const router = useRouter();
  const [reading, setReading] = useState<ReadonlySet<OpenRow>>(() => new Set());
  const [opener] = useState(() => new RowOpener(setReading));
  const open = (row: OpenRow, reads: Parameters<RowOpener["open"]>[1]) => void opener.open(row, reads, {
    read: (r) => firstThatOpens(r),
    go: (href) => router.push(href),
    say: (text) => toast(text, { tone: "error", duration: STEP_SAID_MS }),
  });
  return { reading, open };
}

export function ChatAboutBand({ band, deal = null, children = null }: { band: BandView | null; deal?: ReactNode; children?: ReactNode }) {
  const reduced = useReducedMotion() ?? false;
  const { reading, open } = useRowOpener();
  if (band === null && !children && !deal) return null;
  const about = band?.about ?? null;
  const second = band?.second ?? null;
  return (
    <section
      aria-label={about?.line}
      data-chat-about=""
      className="sticky top-0 z-10 mx-3 mt-3 overflow-hidden rounded-2xl border border-white/60 bg-surface/75 shadow-[0_1px_2px_rgba(16,40,27,0.06),0_8px_24px_rgba(16,40,27,0.07)] backdrop-blur-md supports-[backdrop-filter]:bg-surface/60"
    >
      {about !== null && (
        <Row href={about.href} label={about.line} onOpen={() => open("about", about.reads)} reading={reading.has("about")}>
          <span className="flex items-center gap-2.5">
            <RowMark name={about.kind} />
            <Fading text={about.line} className="text-[13px] font-semibold text-ink" testid="about" />
            <Chevron reading={reading.has("about")} />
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
      {second?.row === "milestones" && (
        // The hire's period (0503): no link, no chevron — the app's `onTap: null`. Its words cross-fade when a read moves them; the
        // row itself fades in when a read first brings a period (opacity only; none under reduced motion).
        <AnimatePresence initial={false}>
          {second.period && (
            <motion.div
              key="period"
              data-band="period-row"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: reduced ? 0 : seconds(MEDIUM) } }}
              transition={{ duration: reduced ? 0 : seconds(MEDIUM), ease: EASE.enter }}
            >
              <div aria-hidden="true" className="mx-4 h-px bg-accent/15" />
              <div className="flex flex-col gap-1 px-4 py-2.5">
                <span className="flex items-center gap-2.5">
                  <RowMark name="period" />
                  <Fading text={second.period.line} className="text-[13px] font-semibold text-ink" testid="period" />
                </span>
                {second.period.moved !== "" && (
                  <span className="line-clamp-2 ps-7 text-[11.5px] leading-snug" style={{ color: MILESTONE_AMBER_INK }} data-band="period-moved">
                    {second.period.moved}
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
      {second?.row === "offer" && (
        <Row
          href={second.href}
          label={second.hire ? `${second.label}: ${second.hire}` : second.label}
          onOpen={() => open("offer", second.reads)}
          reading={reading.has("offer")}
        >
          <span className="flex items-center gap-2.5">
            <RowMark name={second.hire ? "hired" : "quote"} />
            <Fading text={second.label} className="text-[13px] font-semibold text-ink" testid="offer" />
            <Chevron reading={reading.has("offer")} />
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
