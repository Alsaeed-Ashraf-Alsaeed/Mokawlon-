// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { CardLink } from "@/components/nav/CardLink";
import { CardSaveButton } from "@/components/requests/CardSaveButton";
import { BoardCardItem } from "@/components/requests/BoardOwnDoors";
import { STATUS_LABEL, type AskedServiceStatus } from "@/lib/models/askedService";
import { arabicRelativeTime } from "@/lib/models/time";
import {
  FIRST_OFFER_INVITE, NO_BUDGET, isStaleProject, offersCountLabel, photoCountLabel,
  type PriceLine, type RequestCardView,
} from "@/lib/models/requestCard";
import { safeImageUrl } from "@/lib/safe";

/**
 * One published project on a board, as the app's `ProjectCard` draws it (`mobile-app/lib/ui/widgets/project_card.dart`):
 * the owner's design B of 15 Nov 2026 as the owner shaped it that day (ae8844b0, c0df24c9, b53a11fa, 2a7b8054).
 *
 *  - the head: the badge line («عاجل» while open, else the status), the project type as the title and «scope · city،
 *    district» under it; at its end the price box, «من 20,000» over «إلى 40,000 ريال», smaller than the title, or a grey
 *    «بدون / ميزانية»;
 *  - the description, two lines, or three beside the project's first site photo;
 *  - the trades in grey, three and «+N»;
 *  - ONE last line in a light strip: offers in Arabic forms («كن أول من يقدّم» on an open project with none), views,
 *    photos, «البدء: …» and «طلب قديم»; at its end the age and the save button.
 *
 * A website's card, not a phone's: it lifts on hover, its photo eases in closer, the price box carries the brand's
 * gradient. Transform and opacity only, collapsed by `prefers-reduced-motion` with the rest of the site's CSS motion.
 * No poster name or picture: the owner removed that row («projects card to high»).
 *
 * It takes a `RequestCardView` (7a): both databases map into that shape, and it is the card's whole public surface.
 *
 * `compact` is the app's carousel form (`ProjectCard(compact: true)`, the home's «المشاريع المعروضة»): the place on one
 * line, the description in two lines at most with a smaller photo beside it, two trades on one line, no views and no
 * save button («not on the carousel's narrow card»), a narrower price box.
 *
 * `ownDoors` is the board's (`AskedServicesPage._row`): under a card of the visitor's own project, «حذف» (or «إلغاء المشروع» while
 * the work is under way) and no edit (0511) (`BoardCardItem`, which learns which are the visitor's from ONE read for the whole board). The
 * card itself is drawn the same for everybody; a guest's board, and any other list, draws no door.
 */
export function RequestCard({
  request,
  index = 0,
  compact = false,
  ownDoors = false,
}: {
  request: RequestCardView;
  index?: number;
  compact?: boolean;
  /** The board's own doors under a card of the visitor's (Postgres cards alone carry the project's id), and the board's
   *  two-row item (the card's row, then the doors') for every card. */
  ownDoors?: boolean;
}) {
  const open = request.status === "open";
  const posted = request.postedAt ? arabicRelativeTime(request.postedAt) : null;
  const stale = isStaleProject(open, request.postedAt);
  // «كن أول من يقدّم»: on an open project nobody has quoted yet. A board card is never the viewer's own list (that is
  // «مشاريعي», design D), so the app's `!_own` holds for every card drawn here.
  const invites = request.applicationsCount === 0 && open;

  // The save button is a sibling of the link, never inside it (a button in a link is two targets in one), laid over the
  // strip's end. The strip keeps its room (`pe-12`, the bookmark's width and its gap) FROM THE FIRST FRAME wherever the card draws a
  // bookmark (`saveId`, not `compact`: the same test as the door below), so the list in the strip does not move when the door arrives
  // after hydration or the saved list's read: it used to make the room then (a `group-has` variant on the door's wrapper), and every card of
  // the board's strip list shifted 36 px at once (round 18's browser look, F2). A card whose bookmark never comes (the visitor's own
  // project, which the board learns after a read) keeps the room, as a contractor's own card keeps its heart's.
  const room = request.saveId && !compact;
  const card = (
      <div className="group/req relative h-full">
        {/* The card's words are the poster's own, and a pasted link or any long unbroken run in them breaks to the
            card's width (<body>'s overflow-wrap: anywhere, WRAP-SET); `wrap-anywhere` repeats it here as a pin. A plain
            literal, never a template one: Tailwind takes no class that runs into `${`. */}
        <CardLink
          href={request.href}
          className="panel lift flex h-full min-w-0 flex-col gap-3 p-4 wrap-anywhere sm:p-5"
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <Badge status={request.status} urgent={request.isUrgent && open} />
              <h3 className="line-clamp-2 text-[17px] font-extrabold leading-snug text-ink">
                {request.title}
              </h3>
              <p data-card-place="" className={`mt-1 ${compact ? "line-clamp-1" : "line-clamp-2"} text-xs leading-relaxed text-ink-muted`}>
                {request.placeLine}
              </p>
            </div>
            <PriceBox price={request.price} compact={compact} />
          </div>

          {(request.details || request.cover) && (
            <div className="flex items-start gap-3">
              {request.cover && (
                <span className={`relative ${compact ? "size-13" : "size-16"} shrink-0 overflow-hidden rounded-xl bg-tint ring-1 ring-black/5`}>
                  <Image
                    src={safeImageUrl(request.cover)}
                    alt=""
                    width={128}
                    height={128}
                    sizes="64px"
                    className="size-full object-cover transition-transform duration-slow ease-out group-hover/req:scale-110"
                  />
                </span>
              )}
              {request.details && (
                <p
                  data-card-brief=""
                  className={`min-w-0 flex-1 text-[13.5px] leading-relaxed text-ink-muted ${request.cover && !compact ? "line-clamp-3" : "line-clamp-2"}`}
                >
                  {request.details}
                </p>
              )}
            </div>
          )}

          {request.trades.length > 0 && <TradeChips trades={request.trades} compact={compact} />}

          <div
            data-card-strip=""
            className={`mt-auto flex items-center gap-2 rounded-xl bg-ground ps-3 ${room ? "pe-12" : "pe-3"} py-2 text-xs`}
          >
            <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              {request.applicationsCount > 0 ? (
                <Meta icon="people" label={offersCountLabel(request.applicationsCount)} />
              ) : (
                invites && <Meta icon="people" label={FIRST_OFFER_INVITE} news />
              )}
              {request.views > 0 && !compact && <Meta icon="eye" label={String(request.views)} />}
              {request.photoCount > 0 && <Meta icon="camera" label={photoCountLabel(request.photoCount)} />}
              {request.start && <Meta icon="event" label={request.start} />}
              {stale && <Meta icon="history" label="طلب قديم" warn />}
            </ul>
            {posted && (
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-faint">
                <Glyph name="clock" />
                {posted}
              </span>
            )}
          </div>
        </CardLink>
        {room && request.saveId && <CardSaveButton projectId={request.saveId} />}
      </div>
  );
  // Every board card goes through the doors' item, so each row of the board is spaced alike; one with no project's id
  // (Firebase's) is never the visitor's, and asks nothing.
  if (ownDoors && !compact) {
    return (
      <BoardCardItem projectId={request.saveId ?? ""} index={index}>
        {card}
      </BoardCardItem>
    );
  }
  return (
    <li className="rise-in" style={{ "--i": index } as React.CSSProperties}>
      {card}
    </li>
  );
}

/** The status colours of the app's `askedServiceStatusColor`, each on its own 10% wash. */
const STATUS_COLOUR: Record<AskedServiceStatus, string> = {
  pending: "#B26A00",
  rejected: "#B3261E",
  open: "#2E7D32",
  inProgress: "#1565C0",
  completed: "#00695C",
  closed: "#616161",
};

/** «عاجل» while the project is open — the one red element on the card; otherwise its status (the closed tab, 0317).
 *  None on an open board card: every project there is open, and «مفتوح» on each said nothing. */
function Badge({ status, urgent }: { status: AskedServiceStatus; urgent: boolean }) {
  if (urgent) {
    return (
      <span data-card-urgent="" className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-[#C62828]/[0.08] px-2.5 py-0.5 text-[11px] font-bold text-[#C62828]">
        <Glyph name="bolt" />
        عاجل
      </span>
    );
  }
  if (status === "open") return null;
  const colour = STATUS_COLOUR[status];
  return (
    <span
      data-card-status=""
      className="mb-1.5 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold"
      style={{ color: colour, backgroundColor: `${colour}1a` }}
    >
      {STATUS_LABEL[status]}
    </span>
  );
}

/**
 * The price box at the card's top end (`_PriceBox`): white figures on the brand's green, smaller than the title (the
 * owner, 15 Nov 2026: «the size of the price reduce it the size of the cards is the same»), each line one line that
 * never wraps or cuts — a cut budget reads as another budget. Grey «بدون / ميزانية» where none was stated.
 */
function PriceBox({ price, compact }: { price: PriceLine[] | null; compact: boolean }) {
  if (!price) {
    return (
      <p data-card-price="" className="flex min-w-16 shrink-0 flex-col rounded-2xl bg-ground px-3 py-2 leading-tight">
        <span className="text-[13px] font-extrabold text-ink-muted">{NO_BUDGET.top}</span>
        <span className="text-[11px] text-ink-faint">{NO_BUDGET.bottom}</span>
      </p>
    );
  }
  return (
    <p
      data-card-price=""
      className={`relative flex min-w-16 ${compact ? "max-w-[7.75rem]" : "max-w-[9.5rem]"} shrink-0 flex-col gap-0.5 overflow-hidden rounded-2xl bg-linear-to-br from-brand-splash via-accent to-accent-strong px-3 py-2 text-white shadow-[0_8px_20px_-10px_rgba(48,101,67,0.65)] transition-transform duration-medium ease-out group-hover/req:-translate-y-0.5`}
    >
      {/* A soft light across the top of the box, the brand's gradient read as glass rather than paint. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-white/15 to-transparent" />
      {price.map((line, i) => (
        <span key={i} className="relative flex items-baseline gap-1 whitespace-nowrap">
          {line.word && <span className="text-[10.5px] font-bold text-white/75">{line.word}</span>}
          <span dir="ltr" className={`${compact ? "text-[14px]" : "text-[15px]"} font-extrabold leading-tight tabular-nums`}>
            {line.figure}
          </span>
          {i === price.length - 1 && <span className="text-[10.5px] font-bold text-white/75">ريال</span>}
        </span>
      ))}
    </p>
  );
}

/** The trades in grey (`TradeChips(max: 3, neutral: true)`): the first three in the customer's order, the rest «+N».
 *  The carousel's card (`compact: true, max: 2, oneLine: true`): two, on one line, a long one cut rather than wrapped. */
function TradeChips({ trades, compact }: { trades: string[]; compact: boolean }) {
  const shown = trades.slice(0, compact ? 2 : 3);
  const hidden = trades.length - shown.length;
  return (
    <ul className={`flex ${compact ? "flex-nowrap overflow-hidden" : "flex-wrap"} gap-1.5`}>
      {shown.map((t) => (
        <li key={t} className={`rounded-full bg-[#F1F3F2] px-2.5 py-1 text-[11.5px] font-medium text-ink-muted${compact ? " min-w-0 truncate" : ""}`}>
          {t}
        </li>
      ))}
      {hidden > 0 && (
        <li className={`rounded-full bg-[#F1F3F2] px-2.5 py-1 text-[11.5px] font-medium text-ink-muted${compact ? " shrink-0" : ""}`} dir="ltr">
          {`+${hidden}`}
        </li>
      )}
    </ul>
  );
}

/** One count on the strip: a small grey glyph and its words; green for the invitation, amber for «طلب قديم». */
function Meta({ icon, label, news = false, warn = false }: { icon: GlyphName; label: string; news?: boolean; warn?: boolean }) {
  const tone = news ? "font-bold text-accent" : warn ? "font-bold text-[#B07A05]" : "text-ink-muted";
  return (
    <li className={`inline-flex items-center gap-1 ${tone}`}>
      <Glyph name={icon} />
      {label}
    </li>
  );
}

type GlyphName = "people" | "eye" | "camera" | "event" | "history" | "clock" | "bolt";

const GLYPH: Record<GlyphName, React.ReactNode> = {
  people: <><circle cx="9" cy="8" r="3.2" /><path d="M3 19c.6-3 3-4.8 6-4.8s5.4 1.8 6 4.8" /><path d="M16 5.5a3 3 0 0 1 0 5.6M18 14.6c1.6.6 2.7 2 3 4.4" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  camera: <><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z" /><circle cx="12" cy="13.2" r="3.3" /></>,
  event: <><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M8 3.5v4M16 3.5v4M4 10h16" /></>,
  history: <><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" /><path d="M3.5 4.5v4h4M12 8v4.5l3 1.8" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  bolt: <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" />,
};

function Glyph({ name }: { name: GlyphName }) {
  return (
    <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      {GLYPH[name]}
    </svg>
  );
}
