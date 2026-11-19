// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import Image from "next/image";
import { AppLink as Link } from "@/components/nav/AppLink";
import {
  ABOUT_LEAD, FAL_LICENSED, PUBLIC_NAFATH, PUBLIC_VERIFIED,
  type AdvertKind, type CardAvatar, type CardChip, type CardPanel, type ChatCardView, type ChatKindMark, type ChipIcon, type ChipTone,
} from "@/lib/models/chatCard";

/**
 * One conversation on «المحادثات», the approved compact card (chat_card.dart), in the site's own card: who, their role and
 * marks, when; the person's line on a people chat; the last message and the unread count; then what the chat is about in one
 * light grey panel, a listing's in ONE row (the owner, 14 Nov 2026). Everything it says is `chatCardView`'s; this only draws it.
 * No photograph of a listing.
 *
 * Its look is the app's calmer card (46cfa3cf; the owner, 14 Nov 2026: «chat card on the chat page look bad can you improve
 * it»): white with a hairline, read or not; an unread chat says so in a light green wash and a green edge (b09d6a41's highlight,
 * kept when c73d7294 stopped lifting it to the top), its count, its bold name, its darker last message and its green time. The
 * role is a quiet grey word; the listing sits in a light grey panel, its price right after its title and its status at the end,
 * so the status's colour is the one colour the panel holds. The avatar is one light disc, read or not, and wears the chat's kind
 * as a badge at the corner nearest the name (51b7d49d), on every card, a deleted account's too, so the badges line up down the
 * list. The card answers the pointer: it lifts on hover and gives under a press; the badge settles in once.
 *
 * Each line the app draws on one line with an ellipsis is a div with `truncate`, never a paragraph (one-line.test.ts).
 * The card's own surface is written in utilities, not the shared `.card`/`.lift` rules: those stand outside any layer and
 * would beat the unread wash and edge.
 */
export function ChatCard({ view: v }: { view: ChatCardView }) {
  const unread = v.unread > 0;
  return (
    <Link
      href={v.href}
      spinner={false}
      className={`group block rounded-[var(--radius-card)] p-4 shadow-[var(--shadow-soft)] transition-[translate,scale,box-shadow] duration-[var(--duration-medium)] ease-[var(--ease-emphasized)] hover:-translate-y-1 hover:shadow-[var(--shadow-lift)] focus-visible:-translate-y-1 active:scale-[0.98] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 ${
        unread ? "border-[1.5px] border-accent/60 bg-tint/[0.42]" : "border border-black/[0.08] bg-white"
      }`}
    >
      <div className="flex items-start gap-3">
        <MarkedAvatar avatar={v.avatar} mark={v.mark} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className={`truncate text-[15px] ${unread ? "font-bold" : "font-semibold"} ${v.gone ? "text-ink-faint" : "text-ink"}`}>
                {v.name}
              </span>
              {v.role && (
                <span className="max-w-[60%] shrink-0 truncate rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-semibold text-ink-muted">
                  {v.role}
                </span>
              )}
              {v.verified && (
                <span role="img" aria-label={PUBLIC_VERIFIED} className="inline-flex shrink-0 text-accent">
                  <Icon name="verified" size={15} />
                </span>
              )}
              {v.nafath && (
                <span role="img" aria-label={PUBLIC_NAFATH} className="inline-flex shrink-0 text-accent">
                  <Icon name="shield" size={15} />
                </span>
              )}
              {v.fal && (
                <span role="img" aria-label={FAL_LICENSED} className="inline-flex shrink-0 text-accent">
                  <Icon name="badge" size={15} />
                </span>
              )}
            </div>
            <span className={`shrink-0 text-xs ${unread ? "font-bold text-accent" : "text-ink-faint"}`}>{v.time}</span>
          </div>
          {v.personLine && (
            <div className="mt-0.5 flex min-w-0 items-center gap-1 truncate text-xs text-ink-muted">
              {[
                v.personLine.city && <span key="city">{v.personLine.city}</span>,
                v.personLine.rating && (
                  <span key="rating" className="inline-flex items-center gap-0.5">
                    <span className="inline-flex text-[#B26A00]"><Icon name="star" size={13} filled /></span>
                    {`${v.personLine.rating.avg} (${v.personLine.rating.count})`}
                  </span>
                ),
                v.personLine.trades && <span key="trades" className="truncate">{v.personLine.trades}</span>,
              ].filter(Boolean).flatMap((part, i) => (i === 0 ? [part] : [<span key={`dot-${i}`} aria-hidden="true">·</span>, part]))}
            </div>
          )}
          <div className="mt-1 flex items-center gap-2">
            <div className={`min-w-0 flex-1 truncate text-sm ${unread ? "font-semibold text-ink" : "text-ink-muted"}`}>{v.last}</div>
            {v.unreadLabel && (
              <span className="grid min-w-6 shrink-0 place-items-center rounded-full bg-accent px-1.5 py-0.5 text-xs font-bold tabular-nums text-white" dir="ltr">
                {v.unreadLabel}
              </span>
            )}
          </div>
        </div>
      </div>
      {v.panel && <Panel panel={v.panel} />}
    </Link>
  );
}

/** What the chat is about: a listing's panel, a sponsored ad's one line, or an old chat's label, as the app draws each. */
function Panel({ panel: p }: { panel: CardPanel }) {
  if (p.kind === "label") {
    return (
      <div className="mt-2.5 flex min-w-0 items-center gap-1.5 text-xs text-ink-faint">
        <span className="inline-flex shrink-0"><Icon name="history" size={13} /></span>
        <span className="truncate">{p.text}</span>
      </div>
    );
  }
  if (p.kind === "ad") {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl bg-black/[0.035] px-3 py-2">
        <KindIcon kind="sponsoredAd" />
        <div className="min-w-0 flex-1 truncate text-[13px]">
          <span className="font-semibold text-accent">{p.lead}</span>
          <span className="font-bold text-ink">{p.title}</span>
        </div>
        {p.status && <Chip chip={p.status} />}
      </div>
    );
  }
  // ONE row, as the app's `_listingPanel` (050146be, 46cfa3cf): the kind's mark and the title at the start, the price RIGHT
  // AFTER the title, the status at the end; what the row leaves sits between the price and the status. The title gives way
  // first, cut at its end. The price is never cut (an ellipsis on a number reads as another number): when the row cannot hold
  // it whole beside the title's share, at least 30% of the row (`30cqw`, the panel being the container) or the whole title when
  // that is less, it wraps to a line of its own under the title, at its start, and may break between its words there; the
  // status stays at the end of the first line. The head's end margin is the least gap before the price.
  return (
    <div data-panel="listing" className="@container mt-3 rounded-xl bg-black/[0.035] px-3 py-2.5">
      <div className="flex items-start gap-2">
        <div data-row="" className="flex min-w-0 flex-1 flex-wrap items-center gap-y-1">
          <div data-head="" className="me-2 flex min-w-0 max-w-max grow-[1000] basis-[calc(30cqw_+_21px)] items-center gap-1.5">
            {p.advert ? <KindIcon kind={p.advert} /> : <span className="inline-flex shrink-0 text-accent"><Icon name="request" size={15} /></span>}
            <div className="min-w-0 truncate text-[13px] font-semibold text-ink sm:text-[14px]">{p.title}</div>
          </div>
          {p.price && <span data-price="" className="text-[13px] font-bold text-accent sm:text-[14px]">{p.price}</span>}
        </div>
        {p.status && <Chip chip={p.status} />}
      </div>
    </div>
  );
}

/** A chip's ink, the app's (chatCard.ts's ChipTone), each on itself at a tenth. */
const TONE: Readonly<Record<ChipTone, string>> = {
  accent: "bg-accent/10 text-accent",
  amber: "bg-[#B26A00]/10 text-[#B26A00]",
  blue: "bg-[#1565C0]/10 text-[#1565C0]",
  confirmed: "bg-[#2F8F5B]/10 text-[#2F8F5B]",
  declined: "bg-[#B3402B]/10 text-[#B3402B]",
  muted: "bg-ink-muted/10 text-ink-muted",
};

function Chip({ chip }: { chip: CardChip }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONE[chip.tone]}`}>
      {chip.icon && <Icon name={chip.icon} size={12} />}
      {chip.label}
    </span>
  );
}

/** The kind's own mark, named for a screen reader by the app's lead for it («بخصوص العقار» …). */
function KindIcon({ kind }: { kind: AdvertKind }) {
  return (
    <span role="img" aria-label={ABOUT_LEAD[kind]} className="inline-flex shrink-0 text-accent">
      <Icon name={kind} size={15} />
    </span>
  );
}

/** The avatar with the conversation's kind on it (chatKindMark): a badge at the corner nearest the name, below, its icon in white
 *  on the kind's own ink in a white ring (20px, ring 2, glyph 12, standing 2px past the corner, as the app's), named for a screen
 *  reader. It settles in once, a small pop the reduced-motion setting skips. */
function MarkedAvatar({ avatar, mark }: { avatar: CardAvatar; mark: ChatKindMark }) {
  return (
    <span className="relative shrink-0">
      <Avatar avatar={avatar} />
      <span
        role="img"
        aria-label={mark.label}
        data-kind-mark={mark.glyph}
        style={{ backgroundColor: mark.ink }}
        className="absolute -bottom-0.5 -end-0.5 grid size-5 place-items-center rounded-full text-white ring-2 ring-white motion-safe:animate-[mk-kind-pop_var(--duration-medium)_var(--ease-pop,cubic-bezier(0.34,1.56,0.64,1))_both]"
      >
        <Icon name={mark.glyph} size={12} filled={mark.glyph === "person"} />
      </span>
      {/* The pop's one keyframe, hoisted and written once for the whole list (React's <style precedence>). */}
      <style href="mk-chat-kind-pop" precedence="default">{"@keyframes mk-kind-pop{from{opacity:0;scale:.6}to{opacity:1;scale:1}}"}</style>
    </span>
  );
}

/** Their picture once the thread names one; else the first letter of their name, or a person for none; a deleted account's,
 *  the person-off mark. One light disc, read or not (46cfa3cf: a solid green one on every unread card was more green on the
 *  page, not more meaning). */
function Avatar({ avatar }: { avatar: CardAvatar }) {
  const ring = "grid size-10 shrink-0 place-items-center rounded-full";
  if (avatar.kind === "gone") {
    return <span className={`${ring} bg-black/10 text-ink-faint`}><Icon name="personOff" size={18} /></span>;
  }
  if (avatar.kind === "photo") {
    return <Image src={avatar.src} alt="" width={40} height={40} className="size-10 shrink-0 rounded-full bg-tint object-cover" />;
  }
  const ink = "bg-tint/80 text-accent";
  return avatar.kind === "letter"
    ? <span className={`${ring} ${ink} text-[15px] font-bold`} aria-hidden="true">{avatar.letter}</span>
    : <span className={`${ring} ${ink}`}><Icon name="person" size={19} /></span>;
}

/** The card's marks (the status chip's lock, each kind's, the person's two marks and their rating's star, an old chat's, an
 *  avatar's), the tabs' (ChatsTabs: a conversation going on, a deal made, the lock, the hint's info) and an empty tab's. */
type IconName = ChipIcon | AdvertKind | "verified" | "shield" | "badge" | "bubble" | "star" | "history" | "person" | "personOff" | "forum" | "handshake" | "info" | "people";

/** The chat pages' outline icons, as the app's Material ones are: one stroke, the colour of the text around it; none of them
 *  carries a word on its own. */
export function Icon({ name, size, filled = false }: { name: IconName; size: number; filled?: boolean }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor"
      strokeWidth={filled ? 0 : 1.9} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name]}
    </svg>
  );
}

const PATHS: Readonly<Record<IconName, React.ReactNode>> = {
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  verified: <><path d="M12 3l2.4 1.8 3-.2.9 2.9 2.4 1.8-1 2.7 1 2.7-2.4 1.8-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.4-1.8 1-2.7-1-2.7 2.4-1.8.9-2.9 3 .2z" /><path d="M8.8 12.2l2.2 2.2 4.2-4.2" /></>,
  handshake: <><path d="M3 11l4-4 3 2 2-1 3 2 3-2 3 3" /><path d="M7 13l3 3 2-1 2 2 3-3" /></>,
  // The hint above the chats page's tabs (Icons.info_outline).
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" /></>,
  forum: <><path d="M4 5h11v8H8l-4 3z" /><path d="M15 9h5v8l-3-2h-6v-2" /></>,
  property: <><path d="M3 11l9-7 9 7v9H3z" /><path d="M9 20v-6h6v6" /></>,
  listing: <><path d="M4 9l1-5h14l1 5M4 9v11h16V9" /><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" /></>,
  request: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V3h6v1M9 11h6M9 15h4" /></>,
  sponsoredAd: <><path d="M3 11l15-5v12L3 14z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></>,
  shield: <path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z" />,
  // «مرخّص من فال» (Icons.badge_outlined): a card on a clip, its holder and two lines.
  badge: <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M10 6V4h4v2" /><circle cx="8.5" cy="12" r="2" /><path d="M5.5 17a3 3 0 0 1 6 0M14 11h4M14 15h3" /></>,
  // A kind this build does not know (Icons.chat_bubble).
  bubble: <path d="M4 5h16v11H9l-5 4z" />,
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z" />,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  personOff: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0M3 3l18 18" /></>,
  // An empty «الأشخاص» (Icons.people_alt_outlined): two people, one behind the other.
  people: <><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M15 5.2a3.5 3.5 0 0 1 0 6.6M17.5 14.2A6.5 6.5 0 0 1 21.5 20" /></>,
};
