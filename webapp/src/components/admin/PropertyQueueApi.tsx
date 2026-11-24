// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * Reviewing property advertisements on the new backend (W-12e): PropertyQueue's rows, compliance facts, reasons and
 * run, the decision sent to the API's G14 by the moderator's own sign-in, which tells the owner in the same
 * transaction. What each answer means is decided in `lib/models/propertyQueueApi.ts`; this file draws it.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { AnimatePresence } from "motion/react";
import { EmptyState } from "@/components/layout/EmptyState";
import { OfficialBadge } from "@/components/badges/OfficialBadge";
import { VERIFIED_BY_REGA, drawLicenceBadges } from "@/components/properties/PropertyLiveParts";
import { apiPost } from "@/lib/api/client";
import { apiMessage } from "@/lib/api/messages";
import { loadPlaceNames, type PlaceNames } from "@/lib/api/placeNames";
import { toast } from "@/components/ui/toastStore";
import { beginNav, endNav } from "@/lib/navProgress";
import { PROPERTY_DURATION_DAYS, PROPERTY_REJECT_REASONS } from "@/lib/generated/propertySchema";
import { NOTE_MAX } from "@/lib/models/adminDecision";
import {
  PROPERTY_QUEUE_COPY as COPY, RUN_OPTIONS, licenceLine, propertyDecisionAnswered, propertyDecisionBody, queueAdLicenceLive,
  queueCheckText, queueLicenceBadges, type PropertyRowApi,
} from "@/lib/models/propertyQueueApi";
import {
  DEFAULT_QUEUE_FILTER, QUEUE_FILTER_COPY as FILTER_COPY, QUEUE_PROBLEM_COPY, clearedFilter, filterProblem, moreThanShown, narrows,
  queueCountNote, queueFilterHref, withQuery, withSort, type PropertyQueueFilter, type PropertyQueueSort,
} from "@/lib/models/propertyQueueFilter";
import { safeImageUrl } from "@/lib/safe";
import { SavedLocationMap } from "@/components/map/SavedLocationMap";
import { withLeft } from "./LeftRow";
import { useQueueReadsAgain } from "./useQueueReadsAgain";
import { PropertyQueueFilterBar } from "./PropertyQueueFilterBar";
import { PropertyQueueFilterSheet } from "./PropertyQueueFilterSheet";

/** The site's progress bar, run for as long as `on`: drawn as an element, so the queue's own function holds no effect. */
function HoldsProgress({ on }: { on: boolean }) {
  useEffect(() => {
    if (!on) return;
    beginNav();
    return endNav;
  }, [on]);
  return null;
}

/**
 * «قيد المراجعة»: the bar (search, «تصفية», the order), the count line, then the rows as the server answered the bar's
 * question. The question is the page's address (`queueFilterHref`): every change of it is ONE navigation and one read —
 * the app's one read per submitted search, applied filter or chosen order — and the bar stays through a read, an empty
 * answer and a refusal, so the question can always be changed.
 */
export function PropertyQueueApi({
  initial,
  filter: asked = DEFAULT_QUEUE_FILTER,
  total = null,
  totalCapped = false,
  refused = false,
}: {
  initial: PropertyRowApi[];
  /** What the address asked. */
  filter?: PropertyQueueFilter;
  /** How many pending rows match (at most a thousand), as the server counted at the read; null from a read that counted none. */
  total?: number | null;
  /** The count is «more than a thousand». */
  totalCapped?: boolean;
  /** The address asked what the server would refuse: nothing was read. */
  refused?: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  // The page's list, taken again whenever the page is read again: state seeded once from it drew the first read after
  // every re-read, a request sent again among it (rev11's QB-b).
  const [read, setRead] = useState(initial);
  if (read !== initial) {
    setRead(initial);
    setRows(initial);
  }
  // After a decision the page is read again, so the copy Next's router keeps holds it: Back restores that copy whichever
  // link left the list, the shell's included (rev11's QB-a). Nothing is decided on this list until the new read is drawn,
  // or a read taken before the second decision would draw its row again, live.
  const [reading, startReading] = useTransition();
  const readAgain = () => startReading(() => router.refresh());
  // The question as the moderator last put it (the app's `_filter`), which the address catches up with when the server answers;
  // and the search box's text, asked only when submitted.
  const [wanted, setWanted] = useState(asked);
  const [typed, setTyped] = useState(asked.q);
  const [seen, setSeen] = useState(queueFilterHref(asked));
  const answeredFor = queueFilterHref(asked);
  if (seen !== answeredFor) {
    setSeen(answeredFor);
    // An answer to another question than the last one put (Back, a link): the bar shows what the page is.
    if (answeredFor !== queueFilterHref(wanted)) {
      setWanted(asked);
      setTyped(asked.q);
    }
  }
  // A question changed is one navigation and one read, in the same transition the page's re-reads run in: its answer replaces the
  // list, and nothing is decided, or read again, on the list it is about to replace. `asking` tells it from a quiet re-read, which
  // dims nothing.
  const [asking, setAsking] = useState(false);
  if (asking && !reading) setAsking(false);
  const navigating = asking && reading;
  const held = busy !== null || reading;
  // How many questions have been put on this page. A decision still out when one is put was made on a list that is about to be
  // replaced: the sentence that takes its row's place would be drawn into the answer to the new question (round 16 Q's review, L8).
  const questionsPut = useRef(0);
  // The page shown again (the tab back in view, Back to it) reads «قيد المراجعة» again: an item sent back appears without a pull.
  useQueueReadsAgain(held, readAgain);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [runDays, setRunDays] = useState<Record<string, number>>({});
  // Per row: a message above a tall list is off-screen.
  const [error, setError] = useState<{ id: string; message: string; at?: number; done?: boolean } | null>(null);

  async function decide(id: string, status: "approved" | "rejected") {
    if (held) return;
    setBusy(id);
    setError(null);
    const putBefore = questionsPut.current;
    try {
      const body = propertyDecisionBody(status, notes[id] ?? "", runDays[id] ?? PROPERTY_DURATION_DAYS);
      const out = propertyDecisionAnswered(await apiPost(`/admin/properties/${encodeURIComponent(id)}/decision`, body), status);
      if (out.kind === "stepUp") {
        router.refresh();
        return;
      }
      if (out.kind === "decided" || out.kind === "gone") {
        setRows((r) => r.filter((x) => x.id !== id));
        readAgain();
      }
      // The app says every outcome of a decision as a toast, which belongs to no list (`_decide`: showDoneToast, showAlertToast for a row
      // already gone and for a failure); the site draws it where the decided card stood, so it belongs to the list the decision was made
      // on. A question put since the press has another list coming, and a sentence at the old row's place would land in the wrong one:
      // it is said as the app says it, a toast, so a decision that failed is never unsaid because its row is not in the new answer. And
      // each outcome is said ONCE, as the app says it (the Opus review of round 17, LATER-R3-1): beside its row on the list it was made
      // on, or as a toast when a question has replaced that list, never both. A failure drawn beside its row is drawn by id, so it can
      // never land on another row's place.
      const sameList = questionsPut.current === putBefore;
      if (out.kind !== "decided") {
        if (sameList) setError(out.kind === "failed" ? { id, message: out.message } : { id: "", message: out.message, at: rows.findIndex((x) => x.id === id) });
        else toast(out.message, { tone: "error" });
      } else if (sameList) {
        // MODERATOR-IN-ADVERT: the app's confirmation, where the decided card stood.
        setError({ id: "", message: status === "approved" ? COPY.approved : COPY.rejected, done: true, at: rows.findIndex((x) => x.id === id) });
      } else {
        toast(status === "approved" ? COPY.approved : COPY.rejected, { tone: "success" });
      }
    } finally {
      setBusy(null);
    }
  }

  /** `next` asked, unless it has a problem, which is said and asks nothing (`_ask`). */
  function ask(next: PropertyQueueFilter) {
    const problem = filterProblem(next);
    if (problem !== null) {
      toast(QUEUE_PROBLEM_COPY[problem], { tone: "error" });
      return;
    }
    // The sentence of a decision stands where its row stood in the list it was decided on. The app's is a toast, which belongs to no
    // list; here it would draw at the old row's place in the new one, so a changed question ends it.
    setError(null);
    questionsPut.current += 1;
    setWanted(next);
    setAsking(true);
    startReading(() => router.replace(queueFilterHref(next), { scroll: false }));
  }
  /** The search box's text as it stands goes with every change, so what the box shows is what was asked (`_typed`). */
  const asTyped = withQuery(wanted, typed);
  const clearFilters = () => {
    setTyped("");
    ask(clearedFilter(wanted));
  };
  // The sheet maps a picked place to the server's ids through the places catalogue, read when it opens (`_openFilters`): one
  // request a session at most, and the sheet does not open without it.
  const [sheet, setSheet] = useState<{ names: PlaceNames } | null>(null);
  const [opening, setOpening] = useState(false);
  async function openFilters() {
    if (opening) return;
    setOpening(true);
    const read = await loadPlaceNames();
    setOpening(false);
    if (!read.ok) {
      toast(apiMessage(read.error), { tone: "error" });
      return;
    }
    setSheet({ names: read.names });
  }

  // A row that left with its sentence has no card to carry it: the sentence takes the row's place in the list, in view
  // (LeftRow, rev11's CDB-a), and above the empty state when it was the last.
  const left = error && error.id === "" ? { at: error.at ?? 0, message: error.message, done: error.done } : null;
  const above = left ? <p role={left.done ? "status" : "alert"} className={`mb-4 text-sm ${left.done ? "text-emerald-700" : "text-red-700"}`}>{left.message}</p> : null;

  // The captions say what the rows below them answer: `asked` is the question the server answered (the address), where `wanted`
  // is the one just put while its answer is on its way and the old rows are still drawn, dimmed. The app draws nothing but a
  // spinner in that time, so its captions always read the question that was answered.
  // The count line (`_countNote`): G13's count less the rows decided since, fixed `full` from the read. The server's count is
  // always sent by this page; a read with none says only that a full page may have more.
  const decided = initial.length - rows.length;
  const counted = total === null ? null : Math.max(0, Math.min(total, total - decided));
  const countNote = queueCountNote({
    shown: rows.length, total: counted, capped: totalCapped, narrows: narrows(asked),
    full: moreThanShown({ shown: initial.length, total, capped: totalCapped }),
  });

  const bar = (
    <PropertyQueueFilterBar
      filter={wanted}
      text={typed}
      onText={setTyped}
      onSearch={(text) => ask(withQuery(wanted, text))}
      onFilters={openFilters}
      onSort={(sort: PropertyQueueSort) => ask(withSort(asTyped, sort))}
      onClear={clearFilters}
      opening={opening}
    />
  );
  const sheetNode = (
    <AnimatePresence>
      {sheet && (
        <PropertyQueueFilterSheet
          key="queue-filters"
          current={asTyped}
          names={sheet.names}
          onClose={() => setSheet(null)}
          onApply={(next) => {
            setSheet(null);
            ask(next);
          }}
        />
      )}
    </AnimatePresence>
  );
  const clearButton = (
    <button type="button" data-queue-clear-filters="" onClick={clearFilters} className="btn btn-quiet px-4 py-2 text-sm">
      {FILTER_COPY.clear}
    </button>
  );
  /** Draws the bar over `body`, dimmed while the server answers a question changed (the app's spinner in the list's place). */
  const shell = (body: React.ReactNode) => (
    <>
      {/* A question changed IS a navigation: the site's progress bar says so, as a tapped link's does. */}
      <HoldsProgress on={navigating} />
      {bar}
      <div aria-busy={navigating || undefined} className={`relative transition-opacity duration-(--duration-medium) ${navigating ? "pointer-events-none opacity-50" : ""}`}>
        {navigating && (
          <span aria-hidden="true" data-queue-reading="" className="absolute start-1/2 top-10 z-10 block size-7 -translate-x-1/2 animate-spin rounded-full border-[3px] border-accent/25 border-t-accent" />
        )}
        {body}
      </div>
      {sheetNode}
    </>
  );

  if (refused) {
    // A question the server would refuse (`kPropertyQueueFilterRefused`): said as such, with «مسح التصفية» beside the retry.
    return shell(
      <div className="mt-10" data-queue-refused>
        <EmptyState
          title={FILTER_COPY.filterRefused}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={readAgain} className="btn btn-quiet px-4 py-2 text-sm">إعادة المحاولة</button>
              {narrows(asked) && clearButton}
            </div>
          }
        />
      </div>,
    );
  }

  if (rows.length === 0) {
    return shell(
      <>
        {above}
        {narrows(asked) ? (
          // A narrowed queue with nothing in it is not a queue with nothing waiting (the app's `search_off` state).
          <div className="mt-10" data-queue-no-match>
            <EmptyState
              title={FILTER_COPY.noMatch}
              icon={
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                  <path d="M8.5 8.5l5 5M13.5 8.5l-5 5" />
                </svg>
              }
              action={clearButton}
            />
          </div>
        ) : (
          /* The app's empty queue: its fact-check mark over the sentence (property_queue_api_page.dart's
            PropertiesEmptyState, Icons.fact_check_outlined), on V's EmptyState plate. */
          <div className="mt-10" data-queue-empty>
            <EmptyState
              title={COPY.empty}
              icon={
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="16" rx="2.5" />
                  <path d="M7 9.5l1.5 1.5L11 8.5" />
                  <path d="M13.5 10h3.5" />
                  <path d="M7 15.5l1.5 1.5 2.5-2.5" />
                  <path d="M13.5 16h3.5" />
                </svg>
              }
            />
          </div>
        )}
      </>,
    );
  }

  return shell(
    <>
      {countNote !== null && (
        <p role="status" data-queue-count="" key={countNote} className="rise-in mb-4 rounded-2xl border border-accent/20 bg-accent-soft px-4 py-3 text-sm font-medium text-accent">
          {countNote}
        </p>
      )}
      <ul className="flex flex-col gap-4">
        {withLeft(rows.map((p) => (
          // Each card rises in, one after another (the site's `rise-in`, capped so a long queue does not wait).
          <li key={p.id} className="rise-in card p-6" style={{ "--i": Math.min(rows.indexOf(p), 8) } as React.CSSProperties}>
            <p className="text-xs text-ink-faint">
              {p.typeLabel}
              {p.offerLabel && <> · {p.offerLabel}</>}
              {/* REGA's mark and «موثّق من الهيئة العامة للعقار» beside the offer's word on a live ad licence, as the advert's
                  page draws it to every viewer, the review queue's included (040b565c2). */}
              {queueAdLicenceLive(p) && <> <OfficialBadge mark="rega" text={VERIFIED_BY_REGA} /></>}
              {p.city && <> · {p.city}</>}
              {p.district && <> — {p.district}</>}
            </p>
            <p className="mt-0.5 font-semibold">{p.title}</p>
            <p className="mt-1 text-sm text-ink-muted">
              {p.price}
              {p.meta && <> · {p.meta}</>}
            </p>
            {p.description && (
              <p className="mt-1 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{p.description}</p>
            )}

            {p.photos.length > 0 && (
              <ul className="mt-3 flex gap-2 overflow-x-auto">
                {p.photos.map((src) => (
                  <li key={src}>
                    <Image src={safeImageUrl(src)} alt="" width={120} height={120} className="size-24 shrink-0 rounded-lg bg-tint object-cover" />
                  </li>
                ))}
              </ul>
            )}

            {/* Where the advertisement is: the picture of its pin, and a press that opens the map, read-only, in Arabic (the app's queue
                opens the advert's page, which draws the same widget). A «مطلوب» is the district it looks in. Mapbox GL only once pressed. */}
            {p.pin && (
              <SavedLocationMap
                lat={p.pin.lat}
                lng={p.pin.lng}
                mapsUrl={p.pin.mapsUrl}
                title={p.pin.title}
                zoom={p.pin.zoom}
                alt={`موقع ${p.title} على الخريطة`}
                className="mt-3"
              />
            )}

            {/* The compliance facts, surfaced instead of remembered: the numbers a moderator checks, each BESIDE the badge every
                viewer of the advert reads (the owner, 21 Nov 2026: «every one who sees the listing should see the badges»). */}
            <div className={`mt-3 rounded-card p-3 text-xs leading-relaxed ${p.licence?.lapsed ? "bg-red-50 text-red-900" : "bg-tint/40 text-ink-muted"}`}>
              <p>
                المعلن: {p.advertiser}
                {/* «فال» beside the advertiser on the server's mark, as beside «المعلن» on the advert's page. */}
                {p.falVerified && <> <OfficialBadge mark="fal" size={16} /></>}
              </p>
              {p.contactPhone && (
                <p>
                  {COPY.contact}: <span dir="ltr">{p.contactPhone}</span>
                </p>
              )}
              {p.licence && (
                <p className="flex items-center gap-1.5">
                  {/* REGA's seal alone beside a live licence's number, as every viewer's number row has it. */}
                  {queueAdLicenceLive(p) && <OfficialBadge mark="rega" size={18} labelled={false} />}
                  <span>{p.licence.lapsed ? COPY.licenceLapsed : licenceLine(p.licence)}</span>
                </p>
              )}
              {p.fal && <p>فال: {p.fal}</p>}
              {/* The licences' chips the advert's page draws, of what this row carries: «إعلان موثّق» on a live licence. */}
              {drawLicenceBadges(queueLicenceBadges(p), "my-1.5")}
              {/* 0484: what was checked, and by whom — نفاذ, the ad licence at REGA, a broker's FAL. */}
              <ul className="my-1.5 flex flex-wrap gap-1.5" data-checks>
                {p.checks.map((c) => (
                  <li
                    key={c.label}
                    data-check={c.ok === null ? "state" : c.ok ? "ok" : "no"}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      c.ok === true ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"
                    }`}
                  >
                    {queueCheckText(c)}
                  </li>
                ))}
              </ul>
              {p.dispute && <p>{COPY.disputePrefix}{p.dispute}</p>}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {PROPERTY_REJECT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  disabled={held}
                  className="rounded-full border border-line bg-card px-3 py-1 text-[11px] text-ink-muted transition-colors duration-fast hover:border-accent/50 hover:text-accent"
                  onClick={() => setNotes((n) => ({ ...n, [p.id]: reason }))}
                >
                  {reason}
                </button>
              ))}
            </div>

            <label className="mt-2 block">
              <span className="sr-only">{COPY.noteLabel}</span>
              <input
                value={notes[p.id] ?? ""}
                disabled={busy !== null}
                onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                maxLength={NOTE_MAX}
                placeholder={COPY.notePlaceholder}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent"
              />
            </label>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 text-sm text-ink-muted">
                <span>{COPY.run}</span>
                <select
                  value={runDays[p.id] ?? PROPERTY_DURATION_DAYS}
                  disabled={busy !== null}
                  onChange={(e) => setRunDays((r) => ({ ...r, [p.id]: Number(e.target.value) }))}
                  className="rounded-xl border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors duration-fast hover:border-accent/50 focus:border-accent disabled:opacity-60"
                >
                  {RUN_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d} يوماً
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" disabled={held} onClick={() => decide(p.id, "approved")} className="btn btn-primary px-4 py-2 text-sm disabled:opacity-60">
                {COPY.approve}
              </button>
              <button type="button" disabled={held} onClick={() => decide(p.id, "rejected")} className="btn btn-quiet px-4 py-2 text-sm disabled:opacity-60">
                {COPY.reject}
              </button>
            </div>

            {error?.id === p.id && <p role="alert" className="mt-3 text-sm text-red-700">{error.message}</p>}
          </li>
        )), left)}
      </ul>
    </>,
  );
}
