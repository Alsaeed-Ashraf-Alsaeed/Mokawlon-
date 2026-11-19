// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
"use client";

/**
 * «العروض على هذا المشروع» in design C (the owner, 17 Nov 2026, first-hand: «do C»), and «العرض المقبول»'s hired card:
 * the app's ApplicationsSection, customer side (applications_section.dart's `_ownerView`, `_hiredView` and
 * `_applicationTile`; quotes/offer_card_parts.dart; quotes/quote_widgets.dart's QuoteLine; quotes/accepted_offer_band.dart).
 *
 * No project card on top; the count and one «ترتيب» menu (with «الأفضل تقييماً») at the very top; the offers one after
 * another with no line down their side, each: who (the avatar, the name, their stars, how the offer stands, the report
 * menu); the price in a tinted strip with «قبول» beside it while it can be accepted; its marks and terms; the breakdown and
 * the stages; the budget's verdict; the contractor's words; a site visit while one is in play; the price talk, with the
 * customer's three answers in it while the contractor's price waits on them («قبول السعر X ريال», «رفض السعر», «سعر آخر»);
 * and a row of icons that ends it — «الملف», «مراسلة», «سعر مقابل» (only while nobody's price waits), «معاينة», «رفض» — each
 * only where it can be done. The price talk's moves are E2's `PriceTalk` (the app's 7ae3a4f6, 0489), mounted, not
 * written here. An offer never expires (6ebdb435): it is judged by `offerLive`, and no validity line is drawn.
 *
 * ## The hire asks first
 *
 * «قبول» asks, in V's Dialog, what the app's `_approve` asks: while the customer's own price still waits on the contractor,
 * «سعرك المقترح … متابعة؟» first (`hireWhilePriceWaits`: «إلغاء» / «متابعة»), then «قبول المقاول» with the figure and what
 * the rivals will be told («إلغاء» / «قبول»).
 *
 * ## Accepting is one decision, not three writes
 *
 * The build's engine's (`offers/offersChoice.ts`, W-2o): on Firebase one batch, on the new backend the API's D16, which
 * decides the rivals and moves the project in its own transaction and tells everyone (0259). On the new backend it goes on
 * to the conversation with the contractor hired (J2 with `requestId`), as the app's API build does after a hire.
 *
 * ## Motion
 *
 * The cards arrive staggered by the stylesheet's `.rise-in` (visible in the server's HTML, still under reduced motion), on
 * an inner block so its fill never pins the transform the re-order animates: a change of «ترتيب» moves each card to its
 * new place with `motion`'s layout animation (transform only). `MotionConfig reducedMotion="user"` drops the movement for
 * a reader who asked for less.
 */
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { loadOffersEngine } from "@/components/offers/offersChoice";
import { StartChatApi } from "@/components/chat/StartChatApi";
import { ReadsAgainWhenShown } from "@/components/nav/ReadsAgainWhenShown";
import { ReportOrBlock } from "@/components/ReportOrBlock";
import { NegotiationThread } from "@/components/offers/NegotiationThread";
import { SiteVisitCard } from "@/components/offers/SiteVisitCard";
import { PriceTalk } from "@/components/offers/PriceTalkActions";
import { Dialog } from "@/components/ui/Dialog";
import { MorphButton } from "@/components/ui/MorphButton";
import type { MorphState } from "@/components/ui/logic";
import { hireWhilePriceWaits, priceTalkMove } from "@/lib/models/priceTalk";
import { openChat } from "@/lib/api/chat";
import { builtSignIn } from "@/lib/auth/builtSignIn";
import { offerChatWith, openedTo } from "@/lib/models/chatOpen";
import { safeImageUrl } from "@/lib/safe";
import { OFFER_REJECT_COPY, confirmReject } from "@/lib/models/offerReject";
import { EASE, MEDIUM, SLOW, seconds } from "@/lib/motion";
import {
  MATERIALS_LABEL,
  breakdownMatchesPrice,
  breakdownTotal,
  hasBreakdown,
  hasPrice,
  isStaged,
  offerKey,
  stagedMatchesPrice,
  stagedTotal,
  type Application,
} from "@/lib/models/application";
import {
  COST_LINES,
  EMPTY_SUMMARY,
  OFFERS_PAGE,
  OFFER_CARD,
  OFFER_DOOR,
  OFFER_MARK_LABEL,
  QUOTE_SORTS,
  QUOTE_SORT_LABEL,
  acceptConfirm,
  acceptedHint,
  asProjectOffer,
  budgetVerdict,
  canAccept,
  canReject,
  canSort,
  contractorHref,
  counterDoor,
  formatRiyals,
  offerLive,
  offerMarks,
  offerStandingWord,
  offerStars,
  offersCountLabel,
  quoteSummary,
  sortOffers,
  visitsOpen,
  type Budget,
  type OfferMark,
  type ProjectOffer,
  type QuoteSort,
  type QuoteSummary,
} from "@/lib/models/projectOffers";

export function OffersList({
  offers: handed,
  customerPhone,
  serviceDate,
  requestIsOpen,
  projectStatus,
  projectCancelled = false,
  budget = { budgetMin: 0, budgetMax: 0 },
  hasTrades = true,
  projectSummary = "",
  wholeList = true,
  total,
  focusContractorId = "",
  hiredOnly = false,
}: {
  /** The project's offers, D11's as read (with design C's extras), or Firebase's (with none: `asProjectOffer`). */
  offers: readonly Application[];
  customerPhone: string;
  /** The project's own id: Firebase's document (its date), or the new backend's. */
  serviceDate: string;
  requestIsOpen: boolean;
  /** Where the project stands: no visit is offered once its work has ended (`visitsOpen`). */
  projectStatus: string;
  /** The customer cancelled the project after the hire (0390): the hired offer's word is «ملغي». */
  projectCancelled?: boolean;
  /** The customer's budget, for each offer's verdict (theirs alone to see). */
  budget?: Budget;
  /** Whether the project names its trades: which hint «لا توجد عروض بعد» carries. */
  hasTrades?: boolean;
  /** The project's line in a conversation about it (`projectLabelOf`), on the new backend. */
  projectSummary?: string;
  /** Whether `offers` is every quote on the project, or one page of more (D11-PAGE): no cursor came in, none goes out. */
  wholeList?: boolean;
  /** The project's own count while pages are left (applicationsCount), the list's once it is whole. */
  total?: number;
  /** Opened from a conversation's «عرض المقاول»: that contractor's offer, scrolled into view and marked. */
  focusContractorId?: string;
  /** «العرض المقبول»: the band and the hired offer alone, its «مراسلة» in the band (the app's `hiredOnly`). */
  hiredOnly?: boolean;
}) {
  const router = useRouter();
  // Only useState here: two suites draw the list by calling it, and any other hook needs a renderer (the focus is its own
  // component below, the sort menu and each card theirs).
  const offers = handed.map(asProjectOffer);
  // Which decision is out, on which offer; and which has just landed: that button turns into a ✓ until the page moves on.
  const [busy, setBusy] = useState<{ key: string; act: Decision } | null>(null);
  const [landed, setLanded] = useState<{ key: string; act: Decision } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What landed, said as the app's toast says it («تم رفض العرض»): a status, not an alert.
  const [notice, setNotice] = useState<string | null>(null);
  const [sort, setSort] = useState<QuoteSort>("newest");
  // The hire's question in V's Dialog: which offer, which of the two questions, and whether it is open (kept while it
  // closes, so its words stay through the exit).
  const [asking, setAsking] = useState<Asking | null>(null);
  // «رفض العرض»'s question, the same way: which offer, and whether it is open.
  const [refusing, setRefusing] = useState<{ offer: ProjectOffer; open: boolean } | null>(null);

  // One page of more is not the project: its cheapest is the page's. The order and the marks are drawn only on the whole
  // list (D11-PAGE, rev11's FR16), and only where two live offers rank (canSort).
  const summary: QuoteSummary = wholeList ? quoteSummary(offers) : EMPTY_SUMMARY;
  const sorts = canSort(summary);
  const ordered = sortOffers(offers, sorts ? sort : "newest");
  const hired = offers.find((o) => o.status === "approved") ?? null;
  const standing = { status: projectStatus, cancelled: projectCancelled };
  const count = wholeList ? offers.length : Math.max(total ?? 0, offers.length);

  // The customer's own name, for Firebase's notifications: read off an offer, where the form that filed it denormalised it.
  const customerName = offers.find((o) => o.customerName)?.customerName ?? "";
  const project = { customerPhone, id: serviceDate, customerName };
  // Whom an offer's conversation is with, on the new backend: its contractor's account, about this project.
  const chatWith = (o: ProjectOffer) => offerChatWith(o.contractorId, serviceDate, builtSignIn);
  const back = `/me/requests/${encodeURIComponent(serviceDate)}/offers`;


  // «قبول»: asked first, as the app's `_approve` asks — one hire per project; while the customer's own price waits on the
  // contractor, whether to hire at the contractor's price (0489, the plan's C7); then the hire itself, the figure named.
  function accept(chosen: ProjectOffer) {
    if (hired) {
      setError(OFFER_CARD.alreadyHired);
      return;
    }
    // Pages not drawn may hold live offers too, and the hire turns every one of them down: with pages left the sentence is
    // said, as the app's `!_wholeList ||` says it (D11-PAGE).
    const rivals = !wholeList || offers.some((o) => offerKey(o) !== offerKey(chosen) && offerLive(o));
    const body = acceptConfirm(chosen, { rivals, opensChat: chatWith(chosen) !== null });
    const waits = hireWhilePriceWaits(chosen);
    setAsking({ offer: chosen, step: waits === null ? "hire" : "price", line: waits ?? "", body, open: true });
  }

  const close = () => setAsking((a) => (a ? { ...a, open: false } : a));
  const question = (
    <Dialog
      open={asking?.open === true}
      onClose={close}
      role="alertdialog"
      title={asking?.step === "price" ? asking.line : OFFER_CARD.acceptTitle}
      description={asking?.step === "hire" ? asking.body : undefined}
      actions={asking && (
        <>
          <button
            type="button"
            className="btn btn-primary min-h-11 rounded-full px-6 text-sm font-extrabold"
            onClick={() => {
              if (asking.step === "price") {
                setAsking({ ...asking, step: "hire" });
                return;
              }
              close();
              void hire(asking.offer);
            }}
          >
            {asking.step === "price" ? OFFER_CARD.goOn : OFFER_DOOR.accept}
          </button>
          <button type="button" className="btn btn-outline min-h-11 rounded-full px-6 text-sm font-bold" onClick={close}>
            {OFFER_CARD.cancel}
          </button>
        </>
      )}
    />
  );

  async function hire(chosen: ProjectOffer) {
    setBusy({ key: offerKey(chosen), act: "accept" });
    setError(null);
    setNotice(null);
    try {
      const done = await (await loadOffersEngine()).approve(project, chosen, offers);
      if (!done.ok) {
        setError(done.message);
        // What it refused has changed — a hire already made, the quote withdrawn: read again, as the app does after a
        // refused hire (the W-2o review's N2). The sentence stays: it is drawn above the list.
        router.refresh();
        return;
      }
      setLanded({ key: offerKey(chosen), act: "accept" });
      // On to the conversation with the contractor hired, as the app's API build goes on to it after a hire. The hire
      // has landed whatever this answers, so a failure says both.
      const chat = chatWith(chosen);
      if (chat) {
        const out = openedTo(await openChat(chat, projectSummary), chat);
        if ("go" in out) {
          router.push(out.go);
          return;
        }
        setError("تم قبول العرض، وتعذر فتح المحادثة — جرب من تبويب المحادثات");
      }
      router.refresh();
    } catch {
      // The engine itself did not arrive: nothing was written.
      setError("تعذر قبول العرض. حدّث الصفحة وحاول مرة أخرى.");
    } finally {
      setBusy(null);
    }
  }

  // «رفض»: this offer alone, after the customer agrees, in the app's words (applications_section.dart's `_reject`): its
  // AlertDialog «رفض العرض», the contractor named, «رفض» in red and «إلغاء» — V's Dialog, never the browser's own box.
  function reject(offer: ProjectOffer) {
    setRefusing({ offer, open: true });
  }
  const closeRefusal = () => setRefusing((r) => (r ? { ...r, open: false } : r));
  const refusal = (
    <Dialog
      open={refusing?.open === true}
      onClose={closeRefusal}
      role="alertdialog"
      title={OFFER_REJECT_COPY.title}
      description={refusing ? confirmReject(refusing.offer.contractorName) : undefined}
      actions={refusing && (
        <>
          <button
            type="button"
            className="btn min-h-11 rounded-full bg-danger px-6 text-sm font-extrabold text-white transition-[filter,transform,scale] duration-fast hover:brightness-110 active:scale-[0.97]"
            onClick={() => {
              closeRefusal();
              void sendReject(refusing.offer);
            }}
          >
            {OFFER_REJECT_COPY.action}
          </button>
          <button type="button" className="btn btn-outline min-h-11 rounded-full px-6 text-sm font-bold" onClick={closeRefusal}>
            {OFFER_CARD.cancel}
          </button>
        </>
      )}
    />
  );

  async function sendReject(offer: ProjectOffer) {
    setBusy({ key: offerKey(offer), act: "reject" });
    setError(null);
    setNotice(null);
    try {
      const done = await (await loadOffersEngine()).reject(project, offer);
      if (!done.ok) {
        setError(done.message);
        // The API's refusal by name (the offer withdrawn meanwhile, someone hired, the project closed), and the list
        // read again, since what it refused has changed.
        router.refresh();
        return;
      }
      setLanded({ key: offerKey(offer), act: "reject" });
      setNotice(OFFER_REJECT_COPY.done);
      router.refresh();
    } catch {
      setError(OFFER_REJECT_COPY.failed);
    } finally {
      setBusy(null);
    }
  }

  const said = (
    <>
      {error && (
        <p role="alert" className="rise-in rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && !error && (
        <p role="status" className="rise-in rounded-xl bg-tint px-4 py-3 text-sm text-accent">
          {notice}
        </p>
      )}
    </>
  );

  const card = (o: ProjectOffer, i: number, messageInBand = false) => (
    <OfferCard
      offer={o}
      index={i}
      summary={summary}
      word={offerStandingWord(o, standing)}
      verdict={budgetVerdict(budget, o)}
      acceptable={canAccept(o, hired !== null)}
      rejectable={canReject(o, requestIsOpen, hired !== null)}
      visits={visitsOpen(o, projectStatus)}
      working={busy?.key === offerKey(o) ? busy.act : null}
      landed={landed?.key === offerKey(o) ? landed.act : null}
      focused={focusContractorId !== "" && o.contractorId === focusContractorId}
      chat={messageInBand ? null : chatWith(o)}
      back={back}
      projectSummary={projectSummary}
      customerPhone={customerPhone}
      serviceDate={serviceDate}
      onAccept={() => accept(o)}
      onReject={() => reject(o)}
    />
  );

  if (hiredOnly) {
    if (!hired) {
      return (
        <>
          <ReadsAgainWhenShown />
          <p className="rise-in py-10 text-center text-ink-muted">{OFFERS_PAGE.noAccepted}</p>
        </>
      );
    }
    const chat = chatWith(hired);
    return (
      <MotionConfig reducedMotion="user">
        <ReadsAgainWhenShown />
        <div className="flex flex-col gap-4">
          {said}
          <AcceptedBand
            state={offerStandingWord(hired, standing) ?? "مقبول - جارٍ"}
            hint={acceptedHint(standing)}
            cancelled={projectCancelled}
            message={chat && (
              <StartChatApi to={chat} projectSummary={projectSummary} back={back.replace(/\/offers$/, "/accepted")}
                className="btn btn-primary mt-4 w-full justify-center gap-2 py-3 text-sm">
                <Icon name="chat" />
                {OFFERS_PAGE.acceptedMessage}
              </StartChatApi>
            )}
          />
          <ul className="flex flex-col gap-4">
            <li id={`offer-${hired.contractorId ?? offerKey(hired)}`}>{card(hired, 0, true)}</li>
          </ul>
        </div>
      </MotionConfig>
    );
  }

  if (offers.length === 0) {
    return (
      <div className="rise-in rounded-3xl border border-dashed border-line px-6 py-12 text-center">
        <ReadsAgainWhenShown />
        <p className="font-semibold text-ink-muted">{OFFERS_PAGE.none}</p>
        {/* The app's hint, in every state its page is reachable in: past review (the door is hidden before), so never on
            a project an admin still holds or turned down (the W-2o review's N1). */}
        {projectStatus !== "pending" && projectStatus !== "rejected" && (
          <p className="mt-2 text-sm text-ink-faint">{hasTrades ? OFFERS_PAGE.noneWithTrades : OFFERS_PAGE.noneNoTrades}</p>
        )}
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <ReadsAgainWhenShown />
      <div className="flex flex-col gap-4">
        {/* Design C's top: the count and the one «ترتيب» menu, held under the header as the reader scrolls. */}
        <div className="sticky top-[calc(var(--header-h,4rem)+0.5rem)] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/70 bg-card/80 px-4 py-2.5 shadow-soft backdrop-blur-md supports-[backdrop-filter]:bg-card/65">
          <p className="text-base font-extrabold text-ink" data-offers-count>{offersCountLabel(count)}</p>
          {sorts && <SortMenu sort={sort} onChange={setSort} />}
        </div>
        {said}
        {question}
        {refusal}
        {focusContractorId !== "" && <FocusOnce id={`offer-${focusContractorId}`} />}
        <ul className="flex flex-col gap-4">
          {ordered.map((o, i) => (
            <motion.li
              key={offerKey(o)}
              id={`offer-${o.contractorId ?? offerKey(o)}`}
              layout="position"
              initial={false}
              transition={{ layout: { duration: seconds(SLOW), ease: EASE.emphasized } }}
              className="scroll-mt-32"
            >
              {card(o, i)}
            </motion.li>
          ))}
        </ul>
      </div>
    </MotionConfig>
  );
}


/** The hire's question as it stands: the offer, which of the two is asked, their words, and whether it is open. */
type Asking = { offer: ProjectOffer; step: "price" | "hire"; line: string; body: string; open: boolean };

/** Opened from a conversation's «عرض المقاول»: that offer comes into view once, when the offers first draw it. */
function FocusOnce({ id }: { id: string }) {
  const done = useRef(false);
  useEffect(() => {
    const card = done.current ? null : document.getElementById(id);
    if (!card) return;
    done.current = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }, [id]);
  return null;
}

/** «ترتيب: <the order> ▾», which opens the four orders, the current one checked (the app's OffersSortButton). */
function SortMenu({ sort, onChange }: { sort: QuoteSort; onChange: (s: QuoteSort) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={OFFERS_PAGE.sortTooltip}
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-card px-3.5 py-1.5 text-sm font-bold text-accent transition-[transform,scale,background-color] duration-fast hover:bg-tint active:scale-[0.97]"
      >
        <Icon name="sort" />
        <span>{OFFERS_PAGE.sortPrefix}{QUOTE_SORT_LABEL[sort]}</span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }} aria-hidden>
          ▾
        </motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="menu"
            initial={{ opacity: 0, scale: 0.96, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -6 }}
            transition={{ duration: seconds(MEDIUM), ease: EASE.emphasized }}
            className="absolute end-0 top-full z-30 mt-2 min-w-48 origin-top-left rounded-2xl border border-line bg-card p-1.5 shadow-lift"
          >
            {QUOTE_SORTS.map((option) => (
              <li key={option} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={option === sort}
                  onClick={() => { onChange(option); setOpen(false); }}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-sm transition-colors duration-fast hover:bg-tint ${option === sort ? "font-bold text-accent" : "text-ink"}`}
                >
                  <span className="w-4 text-accent" aria-hidden>{option === sort ? "✓" : ""}</span>
                  {QUOTE_SORT_LABEL[option]}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

const MARK_TONE: Record<OfferMark, string> = {
  cheapest: "bg-accent/10 text-accent",
  fastest: "bg-[#2E6FA8]/10 text-[#2E6FA8]",
  bestRated: "bg-[#FFF3E0] text-[#8A4B00]",
};
const VERDICT_TONE = { within: "bg-accent-soft text-accent", over: "bg-red-50 text-red-700", under: "bg-amber-50 text-amber-800" };

/** One offer as design C draws it (the app's `_applicationTile`). Exported for the suites that walk its doors. */
export function OfferCard({
  offer: o, index, summary, word, verdict, acceptable, rejectable, visits, working, landed = null, focused, chat, back, projectSummary,
  customerPhone, serviceDate, onAccept, onReject,
}: {
  offer: ProjectOffer;
  index: number;
  summary: QuoteSummary;
  word: string | null;
  verdict: ReturnType<typeof budgetVerdict>;
  acceptable: boolean;
  rejectable: boolean;
  visits: boolean;
  /** Its «قبول» or «رفض» is out: that button turns; the other waits. */
  working: Decision | null;
  /** Its «قبول» or «رفض» has landed: that button shows a ✓ with the app's toast words until the page moves on. */
  landed?: Decision | null;
  focused: boolean;
  chat: ReturnType<typeof offerChatWith>;
  back: string;
  projectSummary: string;
  customerPhone: string;
  serviceDate: string;
  onAccept: () => void;
  onReject: () => void;
}) {
  // The drawer under the card: the first visit's pick, once «معاينة» is pressed.
  const [drawer, setDrawer] = useState<"visit" | null>(null);
  const stars = offerStars(o);
  const marks = offerMarks(o, summary);
  // A visit in play — proposed, confirmed, or declined and waiting for another time — is said on the card with its own
  // answers; with none yet, «معاينة» proposes the first.
  const visitInPlay = visits && o.visitStatus !== "none";
  // The price talk's move that is the customer's now (0489): their three answers in the talk while the contractor's price
  // waits on them, «سعر مقابل» in the row while nobody's does, nothing otherwise.
  const talk = priceTalkMove(o, "customer");
  const counter = counterDoor(o);
  const moves = <PriceTalk side="customer" requestId={serviceDate} offer={o} customerPhone={customerPhone} />;
  const profile = contractorHref(o);
  const reportAs = o.contractorId ?? "";
  const toggle = (d: "visit") => setDrawer((now) => (now === d ? null : d));

  return (
    <article
      className={`rise-in overflow-hidden rounded-3xl border bg-card shadow-soft transition-[box-shadow,border-color] duration-medium hover:shadow-lift ${
        focused ? "border-accent ring-2 ring-accent/40" : o.status === "approved" ? "border-accent/60" : "border-card-edge"
      }`}
      style={{ "--i": index } as React.CSSProperties}
    >
      <div className="p-5 sm:p-6">
        <header className="flex items-center gap-3">
          <Image
            src={safeImageUrl(o.contractorImageUrl)}
            alt=""
            width={48}
            height={48}
            className="size-12 shrink-0 rounded-full bg-tint object-cover ring-2 ring-tint"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-ink">{o.contractorName}</p>
            <span
              aria-label={stars.spoken}
              className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                stars.rated ? "bg-[#FFF3E0] text-[#B26A00]" : "bg-black/5 text-ink-muted"
              }`}
            >
              <span aria-hidden>{stars.rated ? "★" : "✦"}</span>
              <span aria-hidden>{stars.label}</span>
            </span>
          </div>
          {word && (
            <span className="max-w-[50%] shrink rounded-xl bg-tint px-2.5 py-1 text-center text-xs font-semibold text-accent">
              {word}
            </span>
          )}
          {/* Not for a quote with nobody to file against: the report goes against the contractor's account (O1, M2). */}
          {reportAs !== "" && (
            <ReportOrBlock subject={{ account: reportAs }} kind="offer" contentId={o.apiId || o.contractorPhone} contentSummary={o.message} />
          )}
        </header>

        {/* The price in a tinted strip, «قبول» at its end while it can be accepted: the one decision the card is for. */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#F3F8F4] px-4 py-3">
          {hasPrice(o) ? (
            <p className="text-2xl font-extrabold tabular-nums text-accent">{formatRiyals(o.price)}</p>
          ) : (
            <p className="flex items-center gap-1.5 text-sm text-ink-muted"><Icon name="pin" />{OFFER_CARD.noPrice}</p>
          )}
          {acceptable && (
            // V's MorphButton: «قبول» → a turning circle while the hire is out → ✓ «تم قبول العرض», the app's toast words.
            <MorphButton
              type="button"
              data-decision="accept"
              state={decisionState("accept", working, landed)}
              doneLabel={OFFER_CARD.acceptDone}
              disabled={waits("accept", working, landed)}
              onClick={onAccept}
              className="min-h-11 rounded-full px-5 text-sm font-extrabold disabled:opacity-60"
            >
              <Icon name="check" />
              {OFFER_DOOR.accept}
            </MorphButton>
          )}
        </div>

        {(marks.length > 0 || o.durationDays > 0 || o.materials !== "unspecified") && (
          <ul className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
            {marks.map((m) => (
              <li key={m} className={`rounded-full px-2.5 py-1 font-bold ${MARK_TONE[m]}`}>{OFFER_MARK_LABEL[m]}</li>
            ))}
            {o.durationDays > 0 && <li className="rounded-full bg-tint px-2.5 py-1 text-accent">{OFFER_CARD.duration(o.durationDays)}</li>}
            {o.materials !== "unspecified" && <li className="rounded-full bg-tint px-2.5 py-1 text-accent">{MATERIALS_LABEL[o.materials]}</li>}
          </ul>
        )}

        {hasBreakdown(o) && (
          // Two totals that differ by 30% stop being a mystery once one says «مواد ٨٠٬٠٠٠» and the other «مواد ٥٥٬٠٠٠». A
          // zero line means "not broken out", not "free".
          <dl className="mt-3 rounded-2xl bg-surface px-4 py-3 text-sm">
            {COST_LINES.filter(([, k]) => o[k] > 0).map(([label, k]) => (
              <div key={k} className="flex justify-between py-0.5">
                <dt className="text-ink-faint">{label}</dt>
                <dd className="font-semibold tabular-nums">{formatRiyals(o[k])}</dd>
              </div>
            ))}
            {!breakdownMatchesPrice(o) && <p className="mt-1.5 text-red-700">{OFFER_CARD.linesDiffer(breakdownTotal(o))}</p>}
          </dl>
        )}

        {isStaged(o) && (
          // The schedule the milestones open on if this offer wins: the thing the customer will actually pay against.
          <div className="mt-3 rounded-2xl bg-tint px-4 py-3">
            <p className="text-sm font-bold text-accent">{OFFER_CARD.staged(o.proposedStages.length)}</p>
            <ol className="mt-2 space-y-2">
              {o.proposedStages.map((st, i) => (
                <li key={`${st.id}-${i}`} className="text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-ink">{st.title}</span>
                    <span className="flex items-baseline gap-3">
                      {st.durationDays > 0 && <span className="text-ink-faint">{st.durationDays} يوم</span>}
                      {st.amount > 0 && <span className="font-bold tabular-nums text-accent">{formatRiyals(st.amount)}</span>}
                    </span>
                  </div>
                  {st.note && <p className="text-ink-muted">{st.note}</p>}
                </li>
              ))}
            </ol>
            {!stagedMatchesPrice(o) && <p className="mt-2 text-sm text-red-700">{OFFER_CARD.stagesDiffer(stagedTotal(o))}</p>}
          </div>
        )}

        {/* The customer's alone: a contractor seeing this on a rival's offer would be reading their negotiating position. */}
        {verdict && (
          <p className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-semibold ${VERDICT_TONE[verdict.tone]}`}>{verdict.label}</p>
        )}

        {o.message && <p className="mt-3 whitespace-pre-line leading-relaxed text-ink">{o.message}</p>}

        {visitInPlay && (
          <SiteVisitCard offer={o} myPhone={customerPhone} customerPhone={customerPhone} serviceDate={serviceDate} />
        )}

        <NegotiationThread offer={o} viewerIsCustomer answers={talk === "answer" ? moves : undefined} />

        {o.status === "approved" && hasPrice(o) && (
          <p className="mt-3 rounded-xl bg-tint px-3 py-2 text-xs text-ink">{OFFER_CARD.commission(o.price * 0.01)}</p>
        )}

        {/* «معاينة» opens the app's pickers straight away (`_pickVisit`): the card on its day's pick, closed with it —
            cancelled, or sent, when the visit is in play and the card above says it. */}
        <AnimatePresence initial={false}>
          {drawer === "visit" && !visitInPlay && (
            <motion.div
              key={drawer}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: seconds(MEDIUM), ease: EASE.enter }}
            >
              <SiteVisitCard
                offer={o} myPhone={customerPhone} customerPhone={customerPhone} serviceDate={serviceDate}
                startOpen onPickerClose={() => setDrawer(null)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* The row of icons that ends the offer, each only where it can be done. */}
      <footer className="flex border-t border-line/70" data-offer-doors>
        {profile && <Door door="profile" href={profile} icon="person" label={OFFER_DOOR.profile} />}
        {chat && (
          <StartChatApi to={chat} projectSummary={projectSummary} back={back} className={DOOR}>
            <Icon name="chat" />
            <span>{OFFER_DOOR.message}</span>
          </StartChatApi>
        )}
        {/* «سعر مقابل»: PriceTalk's own button and sheet, laid out as a door of the row (one press opens the sheet). */}
        {counter && talk === "newPrice" && <div data-door="counter" className={COUNTER_DOOR}>{moves}</div>}
        {visits && !visitInPlay && (
          <Door door="visit" icon="calendar" label={OFFER_DOOR.visit} pressed={drawer === "visit"} onClick={() => toggle("visit")} />
        )}
        {rejectable && (
          <Door
            door="reject" icon="reject" label={OFFER_DOOR.reject} doneLabel={OFFER_REJECT_COPY.done} danger
            state={decisionState("reject", working, landed)} waiting={waits("reject", working, landed)} onClick={onReject}
          />
        )}
      </footer>
    </article>
  );
}

/** The two decisions a card's buttons take: «قبول» (the hire) and «رفض». */
export type Decision = "accept" | "reject";

/** A decision's button as its write goes (V's MorphButton): at rest, turning while it is out, ✓ once it has landed. The
 *  other decision's button stays at rest. */
export const decisionState = (door: Decision, busy: Decision | null, landed: Decision | null): MorphState =>
  landed === door ? "done" : busy === door ? "busy" : "idle";

/** The other decision is out or has landed: this button waits, so one card never sends both. */
export const waits = (door: Decision, busy: Decision | null, landed: Decision | null): boolean =>
  (busy !== null && busy !== door) || (landed !== null && landed !== door);

const DOOR =
  "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-bold text-accent transition-[background-color,transform,translate,scale] duration-fast hover:bg-tint/70 active:scale-95";
/** The cell «سعر مقابل» sits in: E2's PriceTalk draws the button (and owns its sheet, drawn in a portal); the cell lays
 *  that button out as the row's other doors are — full height, no frame of its own, the icon over the word. */
const COUNTER_DOOR =
  "flex min-h-14 flex-1 [&>div]:flex [&>div]:flex-1 [&_button]:min-h-14 [&_button]:w-full [&_button]:whitespace-nowrap [&_button]:rounded-none [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-1 [&_button]:py-2 [&_button]:text-xs [&_button]:shadow-none [&_button:hover]:translate-y-0 [&_button:hover]:bg-tint/70 [&_button>span>span]:flex-col [&_button>span>span]:gap-1";

/** One icon of the row that ends an offer; `door` names it as the app's key does (`offerVisit-…`, `offerReject-…`). A
 *  door with a `state` is V's MorphButton (the icon over the word → a turning circle → ✓ and `doneLabel`), laid out as
 *  the row's other doors are: full height, no frame of its own. */
function Door({ door, icon, label, doneLabel, href, onClick, danger = false, state, waiting = false, pressed }: {
  door: "profile" | "visit" | "reject";
  icon: IconName; label: string; doneLabel?: string; href?: string; onClick?: () => void; danger?: boolean;
  state?: MorphState; waiting?: boolean; pressed?: boolean;
}) {
  const ink = danger ? "text-[#B3261E] hover:bg-red-50" : "";
  const face = (
    <>
      <Icon name={icon} />
      <span className="whitespace-nowrap">{label}</span>
    </>
  );
  if (href) return <a href={href} data-door={door} className={`${DOOR} ${ink}`}>{face}</a>;
  if (state && doneLabel) {
    return (
      <MorphButton
        type="button"
        data-door={door}
        state={state}
        doneLabel={doneLabel}
        variant="quiet"
        disabled={waiting}
        onClick={onClick}
        className={`${DOOR} ${ink} rounded-none border-0 bg-transparent shadow-none disabled:opacity-60`}
      >
        <span className="flex flex-col items-center gap-1">{face}</span>
      </MorphButton>
    );
  }
  return (
    <button
      type="button"
      data-door={door}
      onClick={onClick}
      aria-pressed={pressed}
      className={`${DOOR} ${ink} disabled:opacity-60 ${pressed ? "bg-tint/80" : ""}`}
    >
      {face}
    </button>
  );
}

/** The band on top of «العرض المقبول» (the app's AcceptedOfferBand): how the hired offer stands, what to do now, and
 *  «مراسلة المقاول». Green while the hire stands, grey once the project was cancelled. */
function AcceptedBand({ state, hint, cancelled, message }: { state: string; hint: string; cancelled: boolean; message: React.ReactNode }) {
  return (
    <section
      className={`rise-in rounded-3xl border p-5 ${cancelled ? "border-black/15 bg-black/[0.03]" : "border-[#2E7D32]/35 bg-[#EAF5EC]"}`}
    >
      <p className={`flex items-center gap-2 text-lg font-extrabold ${cancelled ? "text-ink-muted" : "text-[#2E7D32]"}`}>
        <Icon name={cancelled ? "reject" : "check"} />
        {state}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-ink">{hint}</p>
      {message}
    </section>
  );
}

type IconName = "person" | "chat" | "calendar" | "reject" | "check" | "sort" | "pin";
const PATHS: Record<IconName, string> = {
  person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  chat: "M4 5h16v11H8l-4 4V5Z",
  calendar: "M5 6h14v14H5V6Zm0 4h14M9 3v4m6-4v4",
  reject: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-3-12 6 6m0-6-6 6",
  check: "m5 12 4.5 4.5L19 7",
  sort: "M8 4v16m0 0-3-3m3 3 3-3M16 20V4m0 0-3 3m3-3 3 3",
  pin: "M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Zm0-9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
};
function Icon({ name }: { name: IconName }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
