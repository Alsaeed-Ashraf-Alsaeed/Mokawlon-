// منصة مقاولون — the conversations (J1–J6). Batch 40, migration 0273.
//
// Reads go through `chat_threads_open` (0140: the two names and pictures joined, a blocked pair
// filtered out) under `conversations_party` (RLS), so a stranger reads nothing and "not yours"
// and "not there" are one answer everywhere: `null`. Writes go through the doors; this file
// maps their names to outcomes.
//
// A BLOCKED PAIR'S THREAD IS CLOSED ON EVERY SURFACE (Elsaid, 2026-09-23, on mokawlon-c8's
// batch-40 measurement): the list drops it, the read by id, the older page and the read-mark
// answer as for no thread at all, and the send is refused by name. The first version hid it
// from the list and opened it fully by id — an inconsistency, not a leak (the messages were
// ones the caller received and the names are directory names), but a deep link or a cached
// id then contradicted the list. Every read that names a thread goes through the OPEN view.
// SYMMETRIC BY CHOICE, not by inheritance: the blocker loses the thread too, as they already
// lost the send (decision P refuses both directions) — a block closes the pair, and nothing is
// erased, so lifting it restores the history to both (c8 measured both arms, batch 40 fix).
import { publishedCount, type Queryer, CLOSED_AD, TAKER_OF_THE_CLOSING } from './properties.ts';
import { CLOSED_GOOD, TAKER_OF_A_GOOD } from './listings.ts';
// The cursor is `cursor.ts`'s — the module whose header records the defect this batch earned a
// THIRD time before finding it: minting from the display value of a timestamp (milliseconds)
// where the key has microseconds. `sort_key` is selected `::text` and minted from, never from a Date.
import { BadCursorError, cursorFor, decodeCursor } from './cursor.ts';
// deals.ts imports this module (dealThreadSql), so its exports are read only inside functions, never while this module loads.
import { dealStateSql, type DealState } from './deals.ts';
import { ratingSummaryColumns, ratingSummaryFrom } from './ratings.ts';
// milestones.ts imports nothing of this module, so its exports are there while this one loads (MESSAGE_COLUMNS reads one).
import {
  aboutMilestones, agreedPeriodOf, agreedPeriodSql, askCardSql, hireCardSql, messageAsk, offerCard, offerCardSql,
  type AboutMilestones, type AgreedPeriod, type MessageAsk, type OfferMilestonesCard,
} from './milestones.ts';
import type { Trade } from './contractor-detail.ts';
import { requireNafath } from './nafath.ts';
export { BadCursorError };
/** The keys of a cursor this route minted FOR THIS TAB (`tab`, threadsTab); a refusal for any other. Every thread has a
 *  time to sort by (0348), so a cursor without one is not this route's: it once addressed the NULLS LAST tail of
 *  never-written threads, which no longer exists, and would now page through nothing. And which group its row was in, the
 *  unread or the rest (threadsGroup), as a cursor minted under the unread-first order of 14 Nov still names it. */
function keys(cursor: string, tab: string | null): { unread: boolean; at: string; id: string } {
  for (const unread of [true, false]) {
    const c = decodeCursor(cursor, threadsGroup(tab, unread), 'instant');
    if (c && c.key !== null) return { unread, at: c.key, id: c.id };
  }
  throw new BadCursorError();
}

/**
 * The name a J1 cursor carries in its sort slot: its tab's (threadsTab), and for a cursor minted from an UNREAD row the tab's
 * and `~u` (`j1~u` for the call with neither), minted only under the unread-first order of 14 Nov. J1 now mints the tab's
 * name alone (one list, newest first: the owner, 18 Nov 2026), and still reads a `~u` cursor, past its row's time and id.
 */
export const threadsGroup = (tab: string | null, unread: boolean): string | null => (unread ? `${tab ?? 'j1'}~u` : tab);

export interface Thread {
  id: string;
  /** The OTHER party, from the caller's side. Their id, name and picture; once they deleted their account the name
   *  and picture are '' (chat_threads blanks them, 0210) and the id is kept.
   *
   *  The id is kept on purpose (rev's whole-set sweep, 29 Sep, found it the one place a
   *  customer's account id reaches a contractor): it is what blocking (M2, `PUT /me/blocked/:userId`)
   *  and reporting (O1, `reportedUserId`) take from inside a thread, and a thread's two parties
   *  already know each other — the name and picture ride beside it. Only the thread's parties read
   *  it (RLS). An account the platform withholds is reached two ways only: it opened the thread or
   *  hired the other side, or it published a live property or listing and the other side opened the
   *  thread FROM that advert (J2 by advert, owner 27 Oct 2026: the advertiser's id is then known to
   *  the people who message them, as a contractor's is, and still to no card or detail page). */
  otherId: string;
  otherName: string;
  otherImageUrl: string;
  /** The other party DELETED their account (0442; the owner, 13 Nov 2026: «just in the chat write this account does not exist»):
   *  the app then names them «حساب غير موجود» and says «هذا الحساب غير موجود» where the composer was. Their name and picture are ''
   *  then, but '' alone is not gone: a live account can have no name. A suspended account is not gone. */
  otherGone: boolean;
  projectSummary: string;
  requestId: string | null;
  /** What the thread is about (0436; owner, 12 Nov 2026: «every listing has its own chat»): a property, a listing, a sponsored
   *  ad or a project (`request`), and that advert's id; both null for the pair's GENERAL thread, opened from a profile or a
   *  contractor's page. The card and the room name it by `projectSummary`, the advert's title when the thread was opened. */
  advertKind: ThreadAdvertKind | null;
  advertId: string | null;
  lastMessageText: string;
  lastMessageAt: string | null;
  /** True when the last message is the caller's own. */
  lastMessageMine: boolean;
  /** The caller's unread count on this thread. */
  unread: number;
  createdAt: string;
  /** When the chat closed with its advert (0447; the owner, 13 Nov 2026: «closed means the lisiting is closed»), ISO; null
   *  while it is open. A people chat (a general one, a sponsored ad's) is never closed: the database refuses it. */
  closedAt: string | null;
  /** How it is closed: 'agreed', the pair who agreed, who keep writing; 'readOnly', everyone else. Null while it is open. */
  closedAs: ClosedAs | null;
  /** The card's details of the advert the thread is about (§6.3; the owner, 13 Nov 2026: «all these details should appear in the
   *  chats page in the cards», ~17:42; «3-no photos neede the card is compact but has more detaisl», ~18:10): read as the caller
   *  reads the advert, its status from its own row and live view. Null for a general chat. No photograph (Q3). */
  about: ThreadAbout | null;
  /** The other person, on a people chat only (a general one, a sponsored ad's; §19.4): what their own public profile shows this
   *  caller, through the same door the room's header opens (`public_profile('thread', …)`). Null on every other chat, and for a
   *  person who has left or is suspended. */
  person: ThreadPerson | null;
}

/** What each kind of advert's status can be on a card (§6.3). 'live' is the advert's live view's own answer. */
export const ABOUT_STATUSES = {
  property: ['live', 'reserved', 'closed', 'paused', 'expired', 'review', 'withdrawn', 'removed'],
  listing: ['live', 'reserved', 'sold', 'paused', 'expired', 'review', 'withdrawn', 'removed'],
  request: ['open', 'inProgress', 'completed', 'closed', 'cancelled', 'withdrawn', 'removed'],
  sponsoredAd: ['live', 'paused', 'expired', 'review', 'withdrawn', 'removed'],
} as const;
/** An advert that is gone: withdrawn by its owner, or removed (taken down, rejected, under review or hidden for this caller). */
export type GoneStatus = 'withdrawn' | 'removed';
/** The pair's newest deal on the advert (a property's or a good's): its state as the strip reads it, and whether the caller is its
 *  owner, the publisher who asked «تم الاتفاق» (a boolean, as every `mine` on the card). */
export interface AboutDeal { state: DealState; mine: boolean }
export interface PropertyAbout {
  kind: 'property'; title: string; mine: boolean;
  status: Exclude<typeof ABOUT_STATUSES.property[number], GoneStatus>;
  propertyType: string | null; offerType: string | null; offerGroup: string | null;
  price: number | null; priceNegotiable: boolean; area: number | null; bedrooms: number | null; bathrooms: number | null;
  cityId: number | null; districtId: number | null; deal: AboutDeal | null;
}
export interface ListingAbout {
  kind: 'listing'; title: string; mine: boolean;
  status: Exclude<typeof ABOUT_STATUSES.listing[number], GoneStatus>;
  categoryKey: string | null; condition: string | null; price: number | null; priceText: string; priceUnit: string | null;
  // The offer the good is advertised under, as the property's card carries it: the app reads the card's price line and its sold word
  // from the offer, and with none named it can only guess a rent from a period price unit, which misreads a sale that kept a time
  // unit (a migrated good, an old sale kept through an edit) and a wish to rent priced per a period (goods P3 follow-up, R1).
  offerType: string | null; offerGroup: string | null;
  // What a per-unit price is per, as the board's card names it (listings.ts `unitKey`, `unitRaw`): a per-unit price with no unit
  // read «2,990 ريال» on the card where the board said «2,990 ريال / طن» (pathwalk item 29). Two columns of the row already read.
  unitKey: string | null; unitRaw: string | null;
  priceNegotiable: boolean; cityId: number | null; districtId: number | null; deal: AboutDeal | null;
}
export interface RequestAbout {
  kind: 'request'; title: string; mine: boolean;
  status: Exclude<typeof ABOUT_STATUSES.request[number], GoneStatus>;
  projectTypeKey: string | null; trades: number[]; budgetMin: number | null; budgetMax: number | null; isUrgent: boolean;
  applicationsCount: number; cityId: number | null; districtId: number | null;
  /** The contractor party's quote on the project (its application's status), null when they sent none. */
  quote: string | null;
  /** Their hire: 'hired', 'done' (the work completed) or 'cancelled'; null when they were never hired. */
  hire: 'hired' | 'done' | 'cancelled' | null;
  /** Their hire's figure: the price the customer accepted, as the hire wrote it onto the engagement (0479); null with no hire, and
   *  for one hired at 0 («بعد المعاينة»), which is no figure. The pair's own, as `quote` and `hire` are: a project's chat always
   *  holds its customer (0436's door), so the other party is the contractor. Drawn on the room's top card (owner, 17 Nov 2026). */
  agreedPrice: number | null;
  /** Their hire's milestones row of the room's top card (0481, design D: «المراحل» and the one at hand, and «طلب بانتظارك» when the
   *  other side waits on the caller's answer); null when the pair has no hire on the project. */
  milestones: AboutMilestones | null;
  /** 0503: their hire's period, the accepted offer's, moved forward when it was accepted after its start (with the day the hint
   *  names); null with no hire, and for a hire whose offer had no period. */
  agreedPeriod: AgreedPeriod | null;
}
export interface SponsoredAbout {
  kind: 'sponsoredAd'; title: string; mine: boolean;
  status: Exclude<typeof ABOUT_STATUSES.sponsoredAd[number], GoneStatus>;
  price: number | null; priceText: string; cityId: number | null;
}
/**
 * 0532 (MOD-CANCEL; the owner, 30 Nov 2026, B-1 (b) and B-2 (a)): a project a MODERATOR'S takedown CANCELLED, as its customer and the contractors who talked to her read it in a chat. Row security lets every account read the row of a project hidden by
 * the review door (the board's view has no `deleted_at` arm), so the card is STRIPPED here, to exactly these keys and no other: the title (kept: the owner's B-2 (a)), `mine`, the status `cancelled`, the WIRE FLAG `takenDown: true` (sent for a marked row only;
 * every other card has no such key, and a client before it reads the absent key as false), and `hire` exactly as the card's own SQL computes it on every other card, ONE fact kept on purpose: it is what shows the contractor's rating card (`_hireEnded`), and a
 * holder who was never hired has NO `hire` key. Never the facts: project type, trades, budget, urgency, applications count, city, district, quote, agreed price, milestones, period.
 */
export interface TakenDownRequestAbout {
  kind: 'request'; title: string; mine: boolean; status: 'cancelled'; takenDown: true;
  hire?: 'hired' | 'done' | 'cancelled';
}
/** A gone advert's card: what it was and whose, when the caller can still read its row; its status alone when it cannot. No fact
 *  and no price (§6.3: a withdrawn advert's photographs are let go, a removed one is hidden by row security or a moderator). */
export interface GoneAbout { kind: ThreadAdvertKind; status: GoneStatus; title?: string; mine?: boolean }
export type ThreadAbout = PropertyAbout | ListingAbout | RequestAbout | TakenDownRequestAbout | SponsoredAbout | GoneAbout;

/** The other person on a people chat, as their public profile shows them to this caller. Never an id, a phone, an email or a
 *  licence number (FAL is a badge, falVerified, 0488): these seven keys are the whole object. */
export interface ThreadPerson {
  kind: 'contractor' | 'customer';
  /** Their account's city, by name. */
  city: string | null;
  verified: boolean;
  nafathVerified: boolean;
  /** 0488 (owner, 18 Nov 2026: «yes»): their FAL is verified at REGA and current («مرخّص من فال»); a badge, never the number. */
  falVerified: boolean;
  /** Every rating they received, of every kind, as their profile's card counts it (ratings.ts's overall); null at none. */
  rating: { avg: number; count: number } | null;
  /** A contractor's first three trades, as their page lists them (C2's shape and order); [] for a customer. */
  trades: Trade[];
}

/** What a thread can be about (0436's `conversations.advert_kind`). */
export const THREAD_ADVERT_KINDS = ['property', 'listing', 'sponsoredAd', 'request'] as const;
export type ThreadAdvertKind = typeof THREAD_ADVERT_KINDS[number];

/**
 * THE THREE KINDS A CHAT CLOSES WITH (0447), and so the three listing tabs of the chats page: a chat about a property, a good or
 * a project. Every other chat (the pair's general one, a sponsored ad's, and any kind added later) is a PEOPLE chat, «الأشخاص»
 * (the owner, 13 Nov 2026, ~18:38: «if a user chatted another user out of any project good or property they have to have a
 * normal chat like any normal chat»). Which side is exhaustive: these three are listed, and people is the rest, NULL included.
 * The database's CHECK `conversations_people_never_close` names the same three, and chat-tabs.db.test.ts holds the two equal from
 * the catalogue; the app's bucket is the third copy (its B6).
 */
export const CLOSABLE_KINDS = ['property', 'listing', 'request'] as const;
export type ClosableKind = typeof CLOSABLE_KINDS[number];
/** 0447's `closed_as`, as stored and as sent. */
export const CLOSED_AS = ['agreed', 'readOnly'] as const;
export type ClosedAs = typeof CLOSED_AS[number];
/**
 * The chats page's three top tabs (the owner, 14 Nov 2026, first-hand: «active (for the open ones) completed (for the chats that
 * between two parties that reached agreement … and closed for the chats that were about an item but this item is sold to another
 * party»), each a chat's own mark: 'open' «نشطة», a chat not closed; 'agreed' «مكتملة», the two who agreed, who keep writing;
 * 'readOnly' «مغلقة», everyone else's about that advert, read-only. So every thread is under exactly one of them, the one its
 * `closed_as` names (none: 'open').
 */
export const CHAT_PAGE_STATES = ['open', ...CLOSED_AS] as const;
/** J1's states: the page's three, and 'closed', both closings at once: the two-tab page's «مغلقة» (13 Nov), kept for a build
 *  installed before the three tabs, which still asks for it, so it lists what it always listed. */
export const CHAT_TAB_STATES = [...CHAT_PAGE_STATES, 'closed'] as const;
export type ChatTabState = typeof CHAT_TAB_STATES[number];
/** J1's kind tabs: the three that close, then «الأشخاص». */
export const CHAT_TAB_KINDS = [...CLOSABLE_KINDS, 'people'] as const;
export type ChatTabKind = typeof CHAT_TAB_KINDS[number];

/** SQL: whether a thread whose `closed_at` and `closed_as` are the expressions `at` and `as` is under the tab `state`. ONE
 *  definition for J1's list and J8's counts, so a tab's number counts the threads its list lists. `state` is from the closed set
 *  (CHAT_TAB_STATES; a caller's value is checked before it gets here). 0447's CHECK keeps `closed_at` and `closed_as` NULL
 *  together, so 'open' and 'closed' read the one and the page's two closings the other. */
const stateSql = (state: ChatTabState, at: string, as: string): string => {
  switch (state) {
    case 'open': return `${at} IS NULL`;
    case 'closed': return `${at} IS NOT NULL`;
    case 'agreed': return `${as} = 'agreed'`;
    case 'readOnly': return `${as} = 'readOnly'`;
  }
};

/** SQL: whether the thread kind `kind` (an SQL expression) is a people chat's, the rest of CLOSABLE_KINDS, NULL included. */
const peopleSql = (kind: string): string =>
  `coalesce(${kind}, '') NOT IN (${CLOSABLE_KINDS.map((k) => `'${k}'`).join(', ')})`;

export interface Message {
  id: string;
  senderId: string;
  mine: boolean;
  text: string;
  imageUrl: string | null;
  sentAt: string;
  /** A card of a project's milestones (0481: every request and answer is a message in the project's chat): its ask and its moment,
   *  as it stands now. Null for every other message. `text` is still the card's plain sentence, which a build without the cards
   *  draws, and the chats list's preview. */
  ask: MessageAsk | null;
  /** 0503: the card «مراحل المشروع من العرض المقبول» the hire writes into the chat it opens: the accepted offer's milestones as they
   *  stand now. Null for every other message. `text` is its sentence, for a build without the card and the chats list. */
  offerMilestones: OfferMilestonesCard | null;
}

export interface Page<T> { items: T[]; nextCursor: string | null }

const THREAD_COLUMNS = `t.id, t.party_low, t.party_high, t.project_summary, t.request_id, t.last_message_text,
        t.last_message_at, t.last_message_sender, t.unread_low, t.unread_high, t.created_at,
        t.name_low, t.name_high, t.image_low, t.image_high, t.advert_kind, t.advert_id, t.gone_low, t.gone_high,
        t.closed_at, t.closed_as, app_account_id() AS me`;

/** The other party's id on a row that selected THREAD_COLUMNS. */
const otherOf = (r: Record<string, unknown>): string =>
  String(String(r.party_low) === String(r.me) ? r.party_high : r.party_low);

/** A thread as J1 and J3 send it: a row that selected THREAD_COLUMNS and the card's decoration (cardSql). */
const thread = (r: Record<string, unknown>): Thread => {
  const me = String(r.me);
  const low = String(r.party_low) === me;
  const advertKind = (THREAD_ADVERT_KINDS as readonly unknown[]).includes(r.advert_kind) ? r.advert_kind as ThreadAdvertKind : null;
  return {
    id: String(r.id),
    otherId: otherOf(r),
    otherName: String((low ? r.name_high : r.name_low) ?? ''),
    otherImageUrl: String((low ? r.image_high : r.image_low) ?? ''),
    otherGone: (low ? r.gone_high : r.gone_low) === true,
    projectSummary: String(r.project_summary ?? ''),
    requestId: r.request_id === null || r.request_id === undefined ? null : String(r.request_id),
    advertKind,
    advertId: r.advert_kind === null || r.advert_kind === undefined || r.advert_id === null || r.advert_id === undefined
      ? null : String(r.advert_id),
    lastMessageText: String(r.last_message_text ?? ''),
    lastMessageAt: r.last_message_at ? new Date(r.last_message_at as string).toISOString() : null,
    lastMessageMine: r.last_message_sender !== null && r.last_message_sender !== undefined && String(r.last_message_sender) === me,
    unread: Number(low ? r.unread_low : r.unread_high),
    createdAt: new Date(r.created_at as string).toISOString(),
    closedAt: r.closed_at ? new Date(r.closed_at as string).toISOString() : null,
    // Matched as stored: a value this build does not know reads as open, never as one of the two (a parser's fallback is a
    // member of every set it is tested against).
    closedAs: (CLOSED_AS as readonly unknown[]).includes(r.closed_as) ? r.closed_as as ClosedAs : null,
    about: aboutOf(advertKind, r.about),
    person: personOf(r.person),
  };
};

/**
 * THE CARD (§6.3, §19.4), as SQL over a thread row aliased `th` that selected THREAD_COLUMNS: `about` and `person`, one subquery
 * each per row, in the SELECT list of a query over a page ALREADY CUT (J1's outer query, J3's one row), so it runs for the rows sent
 * and never for the caller's other threads (LESSONS 2771: decorate a keyset page per row; the plan test in chat-cards.db.test.ts).
 * Everything is read AS THE CALLER: the advert under its own row policy (unreadable is the gone card), its deal, quote and hire under
 * theirs, the person through their public profile's own door. Built per call: deals.ts imports this module, so its exports are not
 * there while this one loads.
 *
 * `about` per kind, its status in this order: a deleted advert is gone (`goneSql`); a rejected one removed; then closed or sold, under
 * review, live or reserved by the live view itself, paused, and expired (its run or its licence ran out). A request's status is its
 * own row's, 'cancelled' for the cancel's 'closed', and removed while it is pending or rejected. A project a MODERATOR cancelled (0532, the mark) is
 * HIDDEN, so it reads gone like every deleted one, with `taken_down` true beside it, and aboutOf strips its card to the title and the flag: if that strip is
 * ever lost, the card falls back to the gone one (`{status: 'removed', title}`, no fact), never to a listed status that would send every fact. The facts go out
 * only for an advert that is not gone (aboutOf). No photograph is read (Q3). The aliases (`p`, `g`, `rq`, `s`, `pp`) are what the plan test finds.
 *
 * `person` only on a people chat (a general one, a sponsored ad's): public_profile('thread', id), the room header's own door, so a
 * deleted or suspended person, and a blocked pair, give null. A contractor's trades are read only through the directory row that
 * made them one (`owner_visible`), the first three by their own order.
 */
function cardSql(): string {
  /** The party of `th` who is not the advert's owner (`owner`, an SQL expression). */
  const other = (owner: string): string => `CASE WHEN th.party_low = ${owner} THEN th.party_high ELSE th.party_low END`;
  const property = `(SELECT jsonb_build_object(
          'title', p.title, 'mine', p.owner_id = app_account_id(),
          'status', CASE WHEN p.deleted_at IS NOT NULL THEN ${goneSql('p', 'p.owner_id', 'property')}
                         WHEN p.status = 'rejected' THEN 'removed'
                         WHEN p.deal_status = 'closed' THEN 'closed'
                         WHEN p.status = 'pending' THEN 'review'
                         WHEN EXISTS (SELECT 1 FROM properties_live v WHERE v.id = p.id)
                              THEN CASE WHEN p.deal_status = 'reserved' THEN 'reserved' ELSE 'live' END
                         WHEN NOT p.is_active THEN 'paused'
                         ELSE 'expired' END,
          'property_type', p.property_type, 'offer_type', p.offer_type, 'offer_group', p.offer_group,
          'price', p.price, 'price_negotiable', p.price_negotiable, 'area', p.area,
          'bedrooms', ${publishedCount('bedrooms')}, 'bathrooms', ${publishedCount('bathrooms')},
          'city_id', p.city_id, 'district_id', p.district_id,
          'deal', (SELECT jsonb_build_object('state', ${dealStateSql('property')}, 'mine', d.owner_id = app_account_id())
                     FROM property_deals d
                    WHERE d.property_id = p.id AND d.owner_id = p.owner_id AND d.taker_id = ${other('p.owner_id')}
                    ORDER BY d.proposed_at DESC, d.id DESC LIMIT 1))
        FROM properties p WHERE p.id = th.advert_id)`;
  const listing = `(SELECT jsonb_build_object(
          'title', g.title, 'mine', g.owner_id = app_account_id(),
          'status', CASE WHEN g.deleted_at IS NOT NULL THEN ${goneSql('g', 'g.owner_id', 'good')}
                         WHEN g.status = 'rejected' THEN 'removed'
                         WHEN g.deal_status = 'sold' THEN 'sold'
                         WHEN g.status = 'pending' THEN 'review'
                         WHEN EXISTS (SELECT 1 FROM listings_live v WHERE v.id = g.id)
                              THEN CASE WHEN g.deal_status = 'reserved' THEN 'reserved' ELSE 'live' END
                         WHEN NOT g.is_active THEN 'paused'
                         ELSE 'expired' END,
          'category_key', g.category_key, 'condition', g.condition, 'price', g.price, 'price_text', g.price_text,
          'price_unit', g.price_unit, 'unit_key', g.unit_key, 'unit_raw', g.unit_raw,
          'offer_type', g.offer_type, 'offer_group', g.offer_group,
          'price_negotiable', g.price_negotiable, 'city_id', g.city_id, 'district_id', g.district_id,
          'deal', (SELECT jsonb_build_object('state', ${dealStateSql('good')}, 'mine', d.owner_id = app_account_id())
                     FROM listing_deals d
                    WHERE d.listing_id = g.id AND d.owner_id = g.owner_id AND d.taker_id = ${other('g.owner_id')}
                    ORDER BY d.proposed_at DESC, d.id DESC LIMIT 1))
        FROM listings g WHERE g.id = th.advert_id)`;
  const request = `(SELECT jsonb_build_object(
          'title', left(rq.details, 200), 'mine', rq.customer_id = app_account_id(),
          'status', CASE WHEN rq.deleted_at IS NOT NULL THEN ${goneSql('rq', 'rq.customer_id', 'askedService')}
                         WHEN rq.status IN ('pending', 'rejected') THEN 'removed'
                         WHEN rq.status = 'closed' AND rq.cancelled_at IS NOT NULL THEN 'cancelled'
                         ELSE rq.status::text END,
          'taken_down', rq.cancelled_by_moderator_at IS NOT NULL,
          'project_type_key', rq.project_type_key,
          'trades', coalesce((SELECT jsonb_agg(x.trade_id ORDER BY x.ordinal) FROM request_trades x WHERE x.request_id = rq.id), '[]'::jsonb),
          'budget_min', rq.budget_min, 'budget_max', rq.budget_max, 'is_urgent', rq.is_urgent,
          'applications_count', rq.applications_count, 'city_id', rq.city_id, 'district_id', rq.district_id,
          'quote', (SELECT a.status::text FROM applications a WHERE a.request_id = rq.id AND a.contractor_id = ${other('rq.customer_id')}),
          'hire', (SELECT CASE WHEN e.cancelled_at IS NOT NULL THEN 'cancelled' WHEN e.completed_at IS NOT NULL THEN 'done' ELSE 'hired' END
                     FROM engagements e WHERE e.request_id = rq.id AND e.contractor_id = ${other('rq.customer_id')}),
          'agreed_price', (SELECT e.agreed_price FROM engagements e
                            WHERE e.request_id = rq.id AND e.contractor_id = ${other('rq.customer_id')}),
          'milestones', (SELECT ${hireCardSql('e')} FROM engagements e
                          WHERE e.request_id = rq.id AND e.contractor_id = ${other('rq.customer_id')}),
          'agreed_period', (SELECT ${agreedPeriodSql('e')} FROM engagements e
                             WHERE e.request_id = rq.id AND e.contractor_id = ${other('rq.customer_id')}))
        FROM requests rq WHERE rq.id = th.advert_id)`;
  const sponsored = `(SELECT jsonb_build_object(
          'title', s.title, 'mine', s.publisher_id = app_account_id(),
          'status', CASE WHEN s.deleted_at IS NOT NULL THEN ${goneSql('s', 's.publisher_id', 'sponsoredAd')}
                         WHEN s.status = 'rejected' THEN 'removed'
                         WHEN s.status = 'pending' THEN 'review'
                         WHEN EXISTS (SELECT 1 FROM sponsored_ads_live v WHERE v.id = s.id) THEN 'live'
                         WHEN NOT s.is_active THEN 'paused'
                         ELSE 'expired' END,
          'price', s.price, 'price_text', s.price_text, 'city_id', s.city_id)
        FROM sponsored_ads s WHERE s.id = th.advert_id)`;
  const person = `(SELECT to_jsonb(z) FROM (
          SELECT pp.kind, pp.city, pp.verified, pp.nafath_verified, pp.fal_verified, ${ratingSummaryColumns('pp')},
                 CASE WHEN pp.kind = 'contractor' THEN
                   (SELECT coalesce(jsonb_agg(jsonb_build_object('tradeId', c.trade_id, 'ordinal', c.ordinal, 'isPrimary', c.is_primary)
                                              ORDER BY c.ordinal), '[]'::jsonb)
                      FROM (SELECT ct.trade_id, ct.ordinal, ct.is_primary
                              FROM contractor_directory cd JOIN contractor_trades ct ON ct.account_id = cd.id
                             WHERE cd.id = CASE WHEN th.party_low = app_account_id() THEN th.party_high ELSE th.party_low END
                               AND cd.owner_visible
                             ORDER BY ct.ordinal LIMIT 3) c)
                 END AS trades
            FROM public_profile('thread', th.id::text) pp) z)`;
  return `CASE th.advert_kind WHEN 'property' THEN ${property} WHEN 'listing' THEN ${listing}
                              WHEN 'request' THEN ${request} WHEN 'sponsoredAd' THEN ${sponsored} END AS about,
          CASE WHEN ${peopleSql('th.advert_kind')} THEN ${person} END AS person`;
}

/**
 * A DELETED advert's status. Its owner reads 'withdrawn', or 'removed' while a moderator's takedown of it stands (0384's door, which
 * answers only about the caller's own row). ANYONE ELSE READS 'removed': a takedown hides by the same `deleted_at` a withdrawal writes,
 * and only `reports`, the moderators' alone, tells the two apart, so this caller cannot; «غير متاح» is what the close notice already
 * told them («لم يعد متاحًا»). Either way the card carries no fact and no price.
 */
const goneSql = (row: string, owner: string, report: 'property' | 'good' | 'askedService' | 'sponsoredAd'): string =>
  `CASE WHEN ${owner} = app_account_id() AND NOT my_content_taken_down('${report}', ${row}.id, ${row}.deleted_at)
             THEN 'withdrawn' ELSE 'removed' END`;

/**
 * `about` on the wire, from cardSql's object: an allowlist, field by field, so nothing the SQL selects rides out unnamed. A gone
 * advert (withdrawn or removed) carries its kind, title, status and whose it is, and NO FACT AND NO PRICE; an advert the caller cannot
 * read at all, its kind and 'removed'. A closed, sold, expired or paused one carries everything (Q1, the owner: «1-yes»). A status
 * this build does not list is a gone one: the disclosure fails closed.
 */
function aboutOf(kind: ThreadAdvertKind | null, v: unknown): ThreadAbout | null {
  if (kind === null) return null;
  if (v === null || v === undefined || typeof v !== 'object') return { kind, status: 'removed' };
  const r = v as Record<string, unknown>;
  const title = String(r.title ?? ''), mine = r.mine === true;
  const listed = (ABOUT_STATUSES[kind] as readonly string[]).includes(String(r.status));
  const status = listed ? String(r.status) : 'removed';
  // 0532: a project a moderator's takedown cancelled (the SQL's `taken_down`, the mark; the SQL reads it GONE) is read by every account, so its card is stripped to its title, `mine`, the status and the flag, and `hire` as the SQL computes it. The facts never ride out.
  if (kind === 'request' && r.taken_down === true) {
    const hire = r.hire === 'hired' || r.hire === 'done' || r.hire === 'cancelled' ? r.hire : null;
    return { kind, title, mine, status: 'cancelled', takenDown: true, ...(hire === null ? {} : { hire }) };
  }
  if (status === 'withdrawn' || status === 'removed') return { kind, title, status, mine };
  const num = (x: unknown): number | null => (x === null || x === undefined ? null : Number(x));
  const str = (x: unknown): string | null => (x === null || x === undefined ? null : String(x));
  const deal = (x: unknown): AboutDeal | null => {
    if (x === null || x === undefined || typeof x !== 'object') return null;
    const d = x as Record<string, unknown>;
    return { state: String(d.state) as DealState, mine: d.mine === true };
  };
  switch (kind) {
    case 'property': return {
      kind, title, mine, status: status as PropertyAbout['status'],
      propertyType: str(r.property_type), offerType: str(r.offer_type), offerGroup: str(r.offer_group),
      // The board's own reading: a price is stated or null; an area of 0 is the sentinel for none (properties.ts, statedNum).
      price: num(r.price), priceNegotiable: r.price_negotiable === true, area: num(r.area) === 0 ? null : num(r.area),
      bedrooms: num(r.bedrooms), bathrooms: num(r.bathrooms), cityId: num(r.city_id), districtId: num(r.district_id),
      deal: deal(r.deal),
    };
    case 'listing': return {
      kind, title, mine, status: status as ListingAbout['status'],
      categoryKey: str(r.category_key), condition: str(r.condition), price: num(r.price), priceText: String(r.price_text ?? ''),
      priceUnit: str(r.price_unit), unitKey: str(r.unit_key), unitRaw: str(r.unit_raw),
      offerType: str(r.offer_type), offerGroup: str(r.offer_group),
      priceNegotiable: r.price_negotiable === true, cityId: num(r.city_id), districtId: num(r.district_id),
      deal: deal(r.deal),
    };
    case 'request': return {
      kind, title, mine, status: status as RequestAbout['status'],
      projectTypeKey: str(r.project_type_key), trades: Array.isArray(r.trades) ? r.trades.map((t) => Number(t)) : [],
      budgetMin: num(r.budget_min), budgetMax: num(r.budget_max), isUrgent: r.is_urgent === true,
      applicationsCount: Number(r.applications_count ?? 0), cityId: num(r.city_id), districtId: num(r.district_id),
      quote: str(r.quote), hire: r.hire === 'hired' || r.hire === 'done' || r.hire === 'cancelled' ? r.hire : null,
      agreedPrice: (num(r.agreed_price) ?? 0) > 0 ? num(r.agreed_price) : null,
      milestones: aboutMilestones(r.milestones),
      agreedPeriod: agreedPeriodOf(r.agreed_period),
    };
    case 'sponsoredAd': return {
      kind, title, mine, status: status as SponsoredAbout['status'],
      price: num(r.price), priceText: String(r.price_text ?? ''), cityId: num(r.city_id),
    };
  }
}

/** `person` on the wire, from cardSql's row of public_profile: the seven keys of ThreadPerson and nothing else. */
function personOf(v: unknown): ThreadPerson | null {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const overall = ratingSummaryFrom(r).overall;
  return {
    kind: r.kind === 'contractor' ? 'contractor' : 'customer',
    city: typeof r.city === 'string' ? r.city : null,
    verified: r.verified === true,
    nafathVerified: r.nafath_verified === true,
    falVerified: r.fal_verified === true,
    rating: overall.count > 0 && overall.avg !== null ? { avg: overall.avg, count: overall.count } : null,
    trades: Array.isArray(r.trades)
      ? (r.trades as Record<string, unknown>[]).map((t) => ({ tradeId: Number(t.tradeId), ordinal: Number(t.ordinal), isPrimary: t.isPrimary === true }))
      : [],
  };
}

/**
 * A photograph sent through J5 (0364) is a private object: its row holds the store's KEY, which no reader is shown. It
 * is answered by the API's own address for it, which signs a short-lived GET for a party (chatPhoto). A migrated
 * picture has no upload and keeps the address the loader kept.
 */
export const chatPhotoPath = (conversationId: string, messageId: string): string =>
  `/api/v1/chats/${conversationId}/messages/${messageId}/photo`;

const message = (r: Record<string, unknown>, me: string): Message => ({
  id: String(r.id),
  senderId: String(r.sender_id),
  mine: String(r.sender_id) === me,
  text: String(r.text ?? ''),
  imageUrl: r.held === true ? chatPhotoPath(String(r.conversation_id), String(r.id))
    : r.image_url === null || r.image_url === undefined ? null : String(r.image_url),
  sentAt: new Date(r.sent_at as string).toISOString(),
  ask: messageAsk(r.ask),
  offerMilestones: offerCard(r.offer_card),
});

/** The columns `message` reads. `held`: the row carries an upload, so `image_url` is a key, not an address. `ask`: a milestones card's
 *  (milestones.ts's askCardSql), read for the card messages of the page alone; `offer_card` likewise, the accepted offer's card
 *  (offerCardSql, 0503). */
const MESSAGE_COLUMNS = `m.id, m.conversation_id, m.sender_id, m.text, m.image_url, m.upload_id IS NOT NULL AS held,
            m.sent_at, app_account_id() AS me, ${askCardSql('m')} AS ask, ${offerCardSql('m')} AS offer_card`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * J1. The caller's threads, newest activity first, a blocked pair filtered out by the view.
 *
 * A thread's activity is its last message's time, and before anything is written in it the time it
 * was opened: Firebase's order, where both clients write `lastMessageAt` when they open a thread and
 * the inbox orders by it (webapp/spec/chat.md §4.1, §4.2), so a thread just opened from a
 * contractor's page is at the top. It sorted last here (NULLS LAST), while the app's chat port for
 * the API build (the phone lane's) places it by `createdAt`, so the list moved under the person on a
 * refresh (rev22's E5). A migrated thread's `created_at` is Firestore's `lastMessageAt`
 * (load/chats.mjs), so an old thread nobody wrote in keeps its place.
 *
 * Keyset on (that time, id): the cursor is the last row's two keys, and the time is never NULL.
 *
 * NEWEST FIRST, ONE LIST (the owner, 18 Nov 2026, first-hand: «everything as it but sort the latest first»): every thread by
 * its last message, or its opening when nobody wrote in it, newest first; ties by id. This replaces the unread-first order of
 * 14 Nov («chats that has unread messages should be on top and should be highlighted»): the ORDER only — a thread's `unread`
 * still rides on it, and the app still highlights it. A cursor minted under that order (its group `~u`, threadsGroup) still
 * reads: it resumes past its row's time and id, in the one list.
 *
 * THE TABS (the owner, 13 Nov 2026: «top two tabs closed and opened … each chat is a listing», ~17:20; «الأشخاص», ~18:38; and
 * 14 Nov, three top tabs: «نشطة» «مكتملة» «مغلقة», CHAT_PAGE_STATES). Each of `state` and `kind` is optional and ABSENT MEANS
 * ALL, so the call with neither (the app before its tabs) lists what it always listed, in the same order, with the same cursor;
 * and 'closed', both closings, is the two-tab build's «مغلقة», as it was. `state` reads the chat's own mark (0447's `closed_at`
 * and `closed_as`, stateSql); `kind`
 * is the thread's own kind for the three that close, and for 'people' everything else (a general chat, a sponsored ad's), so every
 * thread is in exactly one kind tab and «الكل» is their union. Both are a Filter on the rows the caller's threads are read as
 * anyway: the row policy's `IN (party_low, party_high)` is an OR, so the plan reads all of the caller's threads through a BitmapOr
 * over conversations_of_low/_high and sorts (0348), with or without a tab, and no index order could serve a tab before it.
 *
 * THE CURSOR NAMES ITS TAB (threadsTab), so a page of one tab cannot resume another's: a cursor minted under «مغلقة» and replayed
 * under «مفتوحة» would page from the middle of the wrong list. Any cursor not minted for this tab is BadCursorError, the route's
 * 400 `bad_cursor`. The call with neither keeps the name it always had, null, so a cursor minted before the tabs still reads.
 */
export async function myThreads(tx: Queryer, opts: ThreadsQuery = {}): Promise<Page<Thread>> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const state = tabState(opts.state), kind = tabKind(opts.kind);
  const tab = threadsTab(state, kind);
  const params: unknown[] = [];
  const bind = (v: unknown): string => { params.push(v); return `$${params.length}`; };
  const where: string[] = [];
  if (state !== null) where.push(stateSql(state, 't.closed_at', 't.closed_as'));
  if (kind === 'people') where.push(peopleSql('t.advert_kind'));
  else if (kind !== null) where.push(`t.advert_kind = ${bind(kind)}`);
  if (opts.cursor) {
    const c = keys(opts.cursor, tab);
    const past = `(coalesce(t.last_message_at, t.created_at), t.id) < (${bind(c.at)}::timestamptz, ${bind(c.id)}::uuid)`;
    // After an unread row: the unread past it, then every read thread. After a read row: the read past it.
    // One list, newest first (the owner, 18 Nov 2026). A cursor minted under the unread-first order of 14 Nov (its group
    // `~u`) still reads: it resumes past its row's time, in the one list.
    where.push(past);
  }
  // TWO LEVELS (§6.1): the inner query filters, keysets and cuts the page; the outer one decorates the page's rows with the card
  // (cardSql), at most limit + 1 of them, and orders them again by the same keys. The card is never read for a thread the page
  // does not send, however many threads the caller has (the plan test in chat-cards.db.test.ts, at 3,000).
  const { rows } = await tx.query(
    `SELECT th.*, ${cardSql()}
       FROM (SELECT ${THREAD_COLUMNS}, coalesce(t.last_message_at, t.created_at)::text AS sort_key FROM chat_threads_open t
              ${where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''}
              ORDER BY coalesce(t.last_message_at, t.created_at) DESC, t.id DESC
              LIMIT ${bind(limit + 1)}) th
      ORDER BY coalesce(th.last_message_at, th.created_at) DESC, th.id DESC`, params);
  const items = rows.slice(0, limit).map(thread);
  const last = rows[limit - 1];
  const nextCursor = rows.length > limit && last ? cursorFor(last, threadsGroup(tab, false)) : null;
  return { items, nextCursor };
}

/** J1's page: where it resumes, how many, and which tab. Every field optional; a tab left out is every thread. */
export interface ThreadsQuery {
  cursor?: string | null;
  limit?: number;
  /** «نشطة» ('open'), «مكتملة» ('agreed') or «مغلقة» ('readOnly'), or the two-tab build's «مغلقة» ('closed', both
   *  closings); absent, every state. */
  state?: ChatTabState | null;
  /** A listing tab or «الأشخاص»; absent, every kind («الكل»). */
  kind?: ChatTabKind | null;
}

/**
 * The name a J1 cursor carries in its sort slot: `j1:<state|all>:<kind|all>`, or null for the call with neither, which is the name
 * every J1 cursor carried before the tabs. Exported for the site's paging links (W1) and the tests.
 */
export const threadsTab = (state: ChatTabState | null, kind: ChatTabKind | null): string | null =>
  state === null && kind === null ? null : `j1:${state ?? 'all'}:${kind ?? 'all'}`;

/** A tab named by a caller in this process (the site passes its own query string): one of the closed set, or absent. Anything else
 *  is a fault of the caller, never a filter: the HTTP route's schema refuses it before this. */
function tabState(v: unknown): ChatTabState | null {
  if (v === null || v === undefined) return null;
  if (!(CHAT_TAB_STATES as readonly unknown[]).includes(v)) throw new TypeError(`not a chats state: ${String(v)}`);
  return v as ChatTabState;
}
function tabKind(v: unknown): ChatTabKind | null {
  if (v === null || v === undefined) return null;
  if (!(CHAT_TAB_KINDS as readonly unknown[]).includes(v)) throw new TypeError(`not a chats kind: ${String(v)}`);
  return v as ChatTabKind;
}

export type OpenOutcome =
  | { outcome: 'opened'; id: string; created: boolean; otherId: string | null }
  | { outcome: 'self' | 'unknown' | 'blocked' | 'unknown_request' };

/**
 * J2. Open (or find) the caller's thread with `otherId` ABOUT one thing (0436; the owner, 12 Nov 2026: «the chat is based on the
 * listing, not the user … with every listing chat you have to open a new chat»): the `advert` it is opened from, or the project
 * `requestId` names, or neither — the pair's one GENERAL thread. Two people have one thread per advert and one general thread,
 * and opening again finds the same one (`created: false`). A `requestId` that names no request, or a project that is neither
 * party's, is `unknown_request` — conversation_open's `conversation_advert`, named — rather than a failure; an advert that is
 * neither party's is `unknown` (by advert, the owner is read from the advert itself, so only a race can reach it).
 *
 * The answer's `otherId` is the other party as J3 names them on this thread at this moment, read through J3's own view and
 * columns (`threadOther`, with no card), so the answer says nothing J3 does not already say to the same caller: by advert it is the advertiser's
 * id, known to the people who message them (owner, 27 Oct 2026); and it is `null` exactly when J3 answers 404 — a pair
 * blocked AFTER their thread exists, whose thread is found (0150: a block is checked on creation only) and closed, or,
 * when a block commits during the call itself, a thread this call created (`created: true`); J3 answers 404 on it too.
 * It saves the app the J3 it made after J2 only to learn who it had opened a thread with (the phone lane's J-2a).
 */
export async function openThread(
  tx: Queryer, otherId: string, projectSummary?: string | null, requestId?: string | null, advert?: Advert | null,
): Promise<OpenOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // What the thread is about, as the door files it: the advert, else the project (its request IS its advert), else nothing.
  const kind: ThreadAdvertKind | null = advert ? advert.kind : requestId ? 'request' : null;
  const about: string | null = advert ? advert.id : requestId ?? null;
  const { rows: [had] } = await tx.query(
    `SELECT id FROM conversations
      WHERE party_low = least(app_account_id(), $1::uuid) AND party_high = greatest(app_account_id(), $1::uuid)
        AND advert_kind IS NOT DISTINCT FROM $2::text AND advert_id IS NOT DISTINCT FROM $3::uuid`, [otherId, kind, about]);
  let id: string;
  await tx.query('SAVEPOINT chat_open');
  try {
    const { rows: [r] } = await tx.query('SELECT conversation_open($1, $2, $3, $4, $5) AS id',
      [otherId, projectSummary ?? '', requestId ?? null, advert?.kind ?? null, advert?.id ?? null]);
    await tx.query('RELEASE SAVEPOINT chat_open');
    id = String(r.id);
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_open');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'conversation_pair': return { outcome: 'self' };
      case 'conversation_other': return { outcome: 'unknown' };
      case 'blocked': return { outcome: 'blocked' };
      case 'conversation_advert': return requestId ? { outcome: 'unknown_request' } : { outcome: 'unknown' };
      case 'conversations_request_id_fkey': return { outcome: 'unknown_request' };
      default: throw err;
    }
  }
  return { outcome: 'opened', id, created: !had, otherId: await threadOther(tx, id) };
}

/**
 * How often one account may open a thread BY ADVERT. Opening by advert answers which thread an advert's owner is in, so a
 * run of calls would group a board's adverts by advertiser — the handle the cards and the detail withhold (D1's reason).
 * The 200's `otherId` names the advertiser to whoever messages them (owner, 27 Oct 2026). `created: false` no longer groups
 * anything since 0436: it says the caller already has a thread about THIS advert, which they opened. 403 `blocked` does,
 * on a pair with no thread, for a block in EITHER direction — so a caller who blocks an account whose id they hold
 * learns which adverts are its with no thread it sees, among them adverts the caller's own properties board leaves out
 * (it drops owners the caller blocked) and the detail still shows (J-2a's review, F2). This meter is the whole bound on
 * both: every call that reaches the door and is answered is counted — 200, 403, 404 and 409 alike. Nothing the caller
 * chooses ends a call in a failure after the take, which would roll the take back with everything else: an advert's
 * thread carries no request, so the body refuses `requestId` beside one (400, before the door), and the summary is
 * bounded by the schema, a NUL refused there (text cannot hold one; J-2a's review, F3). A failure the database raises on
 * its own is not counted, and answers nothing. A buyer
 * messages a few advertisers a day; this bounds the walk to sixty adverts a day for each signed-in account, and each
 * first contact is a thread its advertiser sees in their list.
 */
export const CHAT_BY_ADVERT = { perHour: 20, perDay: 60 } as const;

/** The advert a thread is opened from: a property's id, a listing's, or a sponsored ad's. Since 0436 the thread is that advert's
 *  own: the same person opening a second advert of the same owner opens a second thread. */
export type Advert = { kind: 'property' | 'listing' | 'sponsoredAd'; id: string };

/**
 * Where each kind of advert is read, and which column of that view names its owner. A CLOSED map, never built from the
 * request: the view and the column are spliced into the SQL below, so only these three pairs can reach it. A sponsored
 * ad's owner is its `publisher_id` (0100), not an `owner_id` — the one kind whose column differs.
 */
const ADVERT_SOURCE: Record<Advert['kind'], { view: string; owner: string }> = {
  property: { view: 'properties_live', owner: 'owner_id' },
  listing: { view: 'listings_live', owner: 'owner_id' },
  sponsoredAd: { view: 'sponsored_ads_live', owner: 'publisher_id' },
};

/**
 * J2 by advert (owner, 27 Oct 2026): «مراسلة المعلن» on a property, a listing or a sponsored ad (the last since 10 Nov:
 * contact is through the app only, so the ad's call button gives way to this one). The owner is found HERE, from the live
 * view as the caller reads it — the detail's own set (D1) — so an advert pending or rejected, paused, closed or sold,
 * expired, its licence lapsed, deleted, or whose owner is suspended or deleted is `unknown`, the 404 every other miss is —
 * EXCEPT a closed property or a closed good, for the person who took it: they are answered with their existing thread
 * (`openTakenPropertyThread`, `openTakenGoodThread`, goods P1b).
 * The rest is `openThread`'s: the caller's own advert is `self`, a pair with a block and no thread `blocked`, an owner no
 * longer an account `unknown`; a pair blocked AFTER their thread exists is answered with that thread, `created: false`,
 * as by account (0150: a block is checked on creation only), its `otherId` null, and J3 then answers 404, the thread
 * closed by the block. So is a thread this call created (`created: true`) when a block commits during the call itself:
 * its `otherId` null, and J3 answers 404 on it too. The meter is taken first and every answer counts (CHAT_BY_ADVERT).
 * The summary is the caller's when they send one, else the advert's title, as the app's Firebase build sends it; the
 * thread carries no request. THE THREAD IS THIS ADVERT'S (0436): found by the pair and the advert, so a second advert of the
 * same owner opens its own thread, and the deal strip in it is about this advert alone (`dealThreadSql`).
 */
export async function openThreadByAdvert(
  tx: Queryer, advert: Advert, projectSummary?: string | null,
): Promise<OpenOutcome | { outcome: 'rate_limited' }> {
  // 0498: Nafath first, BEFORE the meter: a refusal is not an answer about the advert, and must not spend the walk's budget.
  await requireNafath(tx);
  const { rows: [m] } = await tx.query(`SELECT rate_limit_take('chat_by_advert', app_account_id()::text, $1, interval '1 hour', $2) AS ok`,
    [CHAT_BY_ADVERT.perHour, CHAT_BY_ADVERT.perDay]);
  if (m?.ok !== true) return { outcome: 'rate_limited' };
  const src = ADVERT_SOURCE[advert.kind];
  const { rows: [ad] } = await tx.query(`SELECT ${src.owner} AS owner_id, title FROM ${src.view} WHERE id = $1`, [advert.id]);
  if (!ad) {
    // THE TAKER OF A CLOSED PROPERTY opens THEIR chat with its publisher, never a new one (the owner, 25 Nov 2026, pathwalk
    // F34/item 26: «it should just open the chat»). The advert left the live set when the deal closed it, so the live read above
    // finds nothing; this finds the thread that already exists. Nothing is created, so a pair that has no thread about the
    // advert gets the 404 every other miss gets, and a stranger never reaches here as anything but that 404.
    // THE TAKER OF A CLOSED GOOD likewise (goods P1b; the owner, 9 Dec 2026: «4-a», as a closed property): the buyer, the
    // renter, or the supplier who met a wish opens THEIR chat with the seller, never a new one.
    if (advert.kind === 'property') return openTakenPropertyThread(tx, advert.id);
    if (advert.kind === 'listing') return openTakenGoodThread(tx, advert.id);
    return { outcome: 'unknown' };
  }
  const summary = projectSummary?.trim() ? projectSummary : String(ad.title ?? '');
  const out = await openThread(tx, String(ad.owner_id), summary, null, advert);
  // S-A (0396), S-G1 (0413): a property's or a listing's contact is written down once the thread is open, so the owner can later
  // name this person — and only a person who contacted THAT advert — in a deal. Only a thread the caller can read (`otherId` set:
  // not closed by a block), and only those two kinds: a sponsored ad's contact is not a deal's. The door re-reads the live set
  // itself and records nothing for the owner's own advert, or one that is not live. A wanted post is recorded since 0568 for a
  // listing (goods B10, the wanted half) and 0570 for a property: its customer agrees in the chat with the person who met it.
  if (out.outcome === 'opened' && out.otherId !== null && (advert.kind === 'property' || advert.kind === 'listing')) {
    await tx.query('SELECT advert_contact_note($1, $2)', [advert.kind, advert.id]);
  }
  return out;
}

/**
 * The thread of the person who TOOK a closed property with its publisher: found, never made. The advert must be CLOSED and the caller
 * the taker of the confirmed deal that closed it and was never reopened (the page's own gate, `CLOSED_PARTY_GATE` in
 * property-detail.ts, minus the owner's arm: the owner has no chat with themselves; the two share CLOSED_AD and TAKER_OF_THE_CLOSING). The thread is the deal's own
 * ([dealThreadSql]: the pair's thread about this advert, else the pair's general or oldest one), read under the caller's row
 * security, so a deal always names a thread the taker can already open. Answers like J2: `otherId` null when a block has closed
 * the thread since, as `openThread` answers it.
 */
async function openTakenPropertyThread(tx: Queryer, advertId: string): Promise<OpenOutcome> {
  const { rows: [taken] } = await tx.query(
    `SELECT p.owner_id FROM properties p
      WHERE p.id = $1 AND ${CLOSED_AD} AND p.owner_visible AND ${TAKER_OF_THE_CLOSING}`,
    [advertId]);
  if (!taken) return { outcome: 'unknown' };
  const { rows: [t] } = await tx.query(
    `SELECT ${dealThreadSql('LEAST(app_account_id(), $2::uuid)', 'GREATEST(app_account_id(), $2::uuid)', 'property', '$1::uuid')} AS id`,
    [advertId, String(taken.owner_id)]);
  if (!t || t.id === null || t.id === undefined) return { outcome: 'unknown' };
  const id = String(t.id);
  return { outcome: 'opened', id, created: false, otherId: await threadOther(tx, id) };
}

/**
 * The thread of a person who TOOK a closed good with its seller (goods P1b): found, never made, as [openTakenPropertyThread] for a
 * property. The good must be CLOSED and the caller a taker of a confirmed deal on it that was never reopened (the page's own gate,
 * `CLOSED_GOOD_PARTY_GATE` in listing-detail.ts, minus the owner's arm: the owner has no chat with themselves; the two share
 * CLOSED_GOOD and TAKER_OF_A_GOOD). A good taken in parts has several takers: each finds the thread of THEIR pair. The thread is the
 * deal's own ([dealThreadSql]: the pair's thread about this good, else the pair's general or oldest one), read under the caller's row
 * security. Answers like J2: `otherId` null when a block has closed the thread since.
 */
async function openTakenGoodThread(tx: Queryer, listingId: string): Promise<OpenOutcome> {
  const { rows: [taken] } = await tx.query(
    `SELECT l.owner_id FROM listings l
      WHERE l.id = $1 AND ${CLOSED_GOOD} AND l.owner_visible AND ${TAKER_OF_A_GOOD}`,
    [listingId]);
  if (!taken) return { outcome: 'unknown' };
  const { rows: [t] } = await tx.query(
    `SELECT ${dealThreadSql('LEAST(app_account_id(), $2::uuid)', 'GREATEST(app_account_id(), $2::uuid)', 'listing', '$1::uuid')} AS id`,
    [listingId, String(taken.owner_id)]);
  if (!t || t.id === null || t.id === undefined) return { outcome: 'unknown' };
  const id = String(t.id);
  return { outcome: 'opened', id, created: false, otherId: await threadOther(tx, id) };
}

/**
 * J2 BY HIRE (owner item 21a, 10 Nov 2026): «فتح المحادثة» on the project page of the contractor HIRED on it. The project's
 * page names no customer to anybody (D2 sends a first name alone), so the hired contractor cannot ask J2 by account; the
 * customer is found HERE, from the hire the caller holds: `engagements` (UNIQUE (request_id, contractor_id), readable to
 * its two parties alone) joined to the project as the caller reads it, a deleted one being nobody's page. The rest is
 * `openThread`'s, with the project as the thread's request: a pair blocked and with no thread is `blocked`; a thread that
 * exists is found (`created: false`) and, when a block has closed it since, answered with `otherId` null, as J2 answers;
 * `unknown_request` cannot be said (the hire proves the project), so the 404 field the account door names is not here.
 *
 * "HIRED" IS D2's WORD (request-detail.ts, the `cancelled_at` read): a hire in force or finished (`cancelled_at` null),
 * or one that ENDED WITH THE PROJECT'S CANCEL (the same stamp as `requests.cancelled_at`: request_cancel writes both under
 * one now()), because the customer and the contractor they hired still have a project to talk about. A contractor
 * UN-HIRED earlier (another stamp: `cancelled_at` set, the project not cancelled or cancelled at another time) is not
 * hired any longer, and is not given the customer's handle, which the 200 carries as `otherId`; a RE-HIRE clears the
 * stamp, and is hired again.
 *
 * ONE ANSWER for every miss: no such project, a deleted one, the project's customer, an applicant who was not hired, an
 * un-hired contractor and a stranger are all `unknown` — the 404 every other miss is — so the door tells nobody which of
 * the six they are. It can only ever answer the caller's OWN hires, so it walks nothing and takes no meter (J2 by advert
 * is metered because it answers which advertiser an advert belongs to).
 *
 * A CUSTOMER WHO HAS LEFT OR IS SUSPENDED hides the project (`owner_visible`, 0309: the row policy shows it to nobody
 * else) and with it the hire, so the hired contractor is the same 404 — as D2's answer for that project. That is the
 * INNER JOIN's doing and the row policy's, not a predicate written here: a LEFT JOIN would keep a hire whose project the
 * caller cannot read, and open a thread with a customer who is gone. Pinned by chat-by-hire.db.test.ts.
 */
export async function openThreadAsHired(tx: Queryer, requestId: string, projectSummary?: string | null): Promise<OpenOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  const { rows: [hire] } = await tx.query(
    `SELECT e.customer_id
       FROM engagements e
       JOIN requests q ON q.id = e.request_id
      WHERE e.request_id = $1 AND e.contractor_id = app_account_id() AND q.deleted_at IS NULL
        AND (e.cancelled_at IS NULL OR e.cancelled_at = q.cancelled_at)`, [requestId]);
  if (!hire) return { outcome: 'unknown' };
  return openThread(tx, String(hire.customer_id), projectSummary, requestId);
}

/**
 * THE THREAD A DEAL IS SHOWN IN (0436): the one rule the chat strip (deals.ts), the deal banner (deal-tasks.ts) and «عقاراتي»'s
 * taker link (property-write.ts) share, so the three never name different threads for one deal. A deal names no thread (0396,
 * 0413): it is about an advert, between its owner and the person named. Its thread is, in this order:
 *   1. the pair's thread ABOUT THAT ADVERT — every contact since 0436 opens one, and the strip in it is about that advert alone;
 *   2. else the pair's OLDEST GENERAL OR PROJECT thread: a contact made before 0436, when the pair had one conversation for
 *      everything and it was filed under no single advert, is that conversation's, which 0436 filed as the pair's general
 *      thread or as its project's (0436's header) — never a sponsored ad's, which only a contact since 0436 opens;
 *   3. else the pair's OLDEST thread at all, so a deal is never shown nowhere while its two people share any thread (the banner
 *      exists because the person named must not lose the question; the owner, 12 Nov 2026).
 * Null only when the pair has no thread. Every deal of a pair therefore has exactly one thread, and each thread's strip shows the
 * deals whose thread it is. SQL over `conversations` under the caller's row security (a party reads the pair's threads, a block's
 * closed ones included); the caller joins the view it needs (`chat_threads_open` for what can still be answered). `lo` and `hi`
 * are SQL for the pair in order and `advert` SQL for the advert's id, all three written in code; `kind` is the thread kind, from
 * a closed pair. One probe of `conversations_pair_advert`'s leading pair: a pair has few threads.
 * WRITTEN TWICE: the database's `deal_conversation` (0450) is this rule in SQL, where a deal's notices name the chat a tap opens;
 * 0450's test holds both to the same fixtures, so a change here is a change there, in a migration.
 */
export const dealThreadSql =(lo: string, hi: string, kind: 'property' | 'listing', advert: string): string =>
  `(SELECT c.id FROM conversations c
     WHERE c.party_low = ${lo} AND c.party_high = ${hi}
     ORDER BY (c.advert_kind IS NOT DISTINCT FROM '${kind}' AND c.advert_id IS NOT DISTINCT FROM ${advert}) DESC,
              (c.advert_kind IS NULL OR c.advert_kind = 'request') DESC,
              c.created_at, c.id
     LIMIT 1)`;

/** True when `id` names a thread the caller is a party to and that is not closed by a block. */
export async function threadIsOpen(tx: Queryer, id: string): Promise<boolean> {
  const { rows } = await tx.query('SELECT 1 FROM chat_threads_open WHERE id = $1', [id]);
  return rows.length > 0;
}

/** J2's `otherId`: the other party of thread `id` as J3 names them, through J3's own view and columns, with no card read (J2
 *  needs only the id). `null` for a non-party or a pair a block has closed. */
async function threadOther(tx: Queryer, id: string): Promise<string | null> {
  const { rows: [t] } = await tx.query(`SELECT ${THREAD_COLUMNS} FROM chat_threads_open t WHERE t.id = $1`, [id]);
  return t ? otherOf(t) : null;
}

/** The thread `id` as J3 reads it: J1's row, with the card (§6.2: the room reads `closedAs`, and the app's list takes a J3 thread
 *  in as a card). One row, so the card's few primary-key reads once. `null` for a non-party or a pair a block has closed. */
async function threadRow(tx: Queryer, id: string): Promise<Thread | null> {
  const { rows: [t] } = await tx.query(
    `SELECT th.*, ${cardSql()} FROM (SELECT ${THREAD_COLUMNS} FROM chat_threads_open t WHERE t.id = $1) th`, [id]);
  return t ? thread(t) : null;
}

/** J3. One thread and its newest messages (25), oldest of the page first. `null` for a non-party or a closed pair. */
export async function threadWithMessages(tx: Queryer, id: string, limit = 25): Promise<{ thread: Thread; messages: Message[] } | null> {
  const t = await threadRow(tx, id);
  if (!t) return null;
  const page = await olderMessages(tx, id, { limit });
  return { thread: t, messages: page.items };
}

/** J4. Messages before `before` (a message id; uuidv7 is time-ordered), newest first, `limit`. */
export async function olderMessages(tx: Queryer, conversationId: string, opts: { before?: string | null; limit?: number } = {}): Promise<Page<Message>> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 50);
  if (opts.before && !UUID.test(opts.before)) throw new BadCursorError();
  const { rows } = await tx.query(
    `SELECT ${MESSAGE_COLUMNS}
       FROM messages m
      WHERE m.conversation_id = $1 AND m.deleted_at IS NULL AND ($2::uuid IS NULL OR m.id < $2::uuid)
      ORDER BY m.id DESC LIMIT $3`, [conversationId, opts.before ?? null, limit + 1]);
  const me = rows[0] ? String(rows[0].me) : '';
  const items = rows.slice(0, limit).map((r) => message(r, me)).reverse();
  return { items, nextCursor: rows.length > limit ? String(rows[limit - 1].id) : null };
}

export type SendOutcome =
  | { outcome: 'sent'; id: string; sentAt: string }
  | { outcome: 'unknown' | 'blocked' | 'empty' | 'unknown_photo' | 'already_used' | 'other_gone' | 'advert_closed' };

/**
 * J5. Send words, a photograph, or both. The door queues the other side's push.
 *
 * A photograph is an upload id (U1/U2, kind `chat_image`): `message_send_photo` (0364) takes it only if it is the
 * caller's own, finished and not let go (`unknown_photo`, one answer: the id came from this client's own upload), and
 * not already in a message (`already_used`: a retry after a lost answer, the first send landed).
 *
 * `other_gone` (0443): the other party has deleted their account, so nothing is stored and nobody is pushed. It is
 * answered exactly where J3 says `otherGone`: after the party check and the block (a blocked pair is `blocked`, as
 * before), and before the picture is looked at.
 *
 * `advert_closed` (0448; the owner, 13 Nov 2026: «no more messgaes when a lsiting is closed»): the chat closed with its
 * advert and is read-only for this pair (0447's `closed_as` 'readOnly'), so nothing is stored and nobody is pushed. The pair
 * who agreed ('agreed') keep writing, and a people chat never closes. Answered after `other_gone` (a chat both gone and
 * closed says gone first, as J3 draws it) and before the picture. Only the insert trigger refuses words, as for a block.
 *
 * `message_send`'s own party check is an ECHO of `trg_messages_insert`, which is the
 * enforcing layer: both raise `conversation_party`, so a mutant that drops the door's check
 * alone stays green (mokawlon-c8, batch 40). Do not "simplify" the trigger's check believing
 * the door covers it.
 */
export async function sendMessage(
  tx: Queryer, conversationId: string, text: string, uploadId: string | null = null,
): Promise<SendOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  await tx.query('SAVEPOINT chat_send');
  try {
    const { rows: [r] } = uploadId === null
      ? await tx.query('SELECT id, sent_at FROM message_send($1, $2, NULL)', [conversationId, text])
      : await tx.query('SELECT id, sent_at FROM message_send_photo($1, $2, $3)', [conversationId, text, uploadId]);
    await tx.query('RELEASE SAVEPOINT chat_send');
    return { outcome: 'sent', id: String(r.id), sentAt: new Date(r.sent_at as string).toISOString() };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_send');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'conversation_party': return { outcome: 'unknown' };
      case 'blocked': return { outcome: 'blocked' };
      case 'message_required': return { outcome: 'empty' };
      case 'unknown_photo': return { outcome: 'unknown_photo' };
      case 'already_used': return { outcome: 'already_used' };
      case 'other_gone': return { outcome: 'other_gone' };
      case 'advert_closed': return { outcome: 'advert_closed' };
      default: throw err;
    }
  }
}

/**
 * The photograph of one message sent through J5, to a party of an OPEN thread: the store's key, or `null` for anything
 * else (no such message, not a party, a closed pair, no picture, or a MIGRATED picture). A migrated one is never at
 * this address — the reads answer its own (`message`) — and redirecting to the stored string would make the API's own
 * address an open redirect to whatever a Firestore client once wrote there (REVIEW-CP, finding 1).
 */
export async function chatPhoto(tx: Queryer, conversationId: string, messageId: string): Promise<{ key: string } | null> {
  const { rows: [r] } = await tx.query(
    `SELECT m.image_url
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id = $2 AND m.deleted_at IS NULL AND m.upload_id IS NOT NULL`,
    [conversationId, messageId]);
  return r ? { key: String(r.image_url) } : null;
}

/** Where the chats tab's total stops: the badge reads «99+», so the server counts no further. */
export const CHAT_UNREAD_CAP = 100;

/**
 * J8. How many unread messages the caller has across their open threads: the red number on the chats tab (owner,
 * 10 Nov 2026: "chats tab has to show the numner of the unread meesseages in red"). The app and the site both read it,
 * so neither sums a partial list of threads.
 *
 * A SUM of the per-thread counters the server already keeps (a message sent raises the other party's, J6 zeroes the
 * reader's), never a count over messages. It reads the same view as the list (`chat_threads_open`), so a thread a block
 * has closed is in neither. Its cost is the caller's own threads, found through conversations_of_low/_high. Capped at
 * CHAT_UNREAD_CAP: a backlog of thousands answers, and reads, the same as a hundred on the badge. It is chatUnreadTabs'
 * `unread`: one read, one definition of the set.
 */
export async function chatUnread(tx: Queryer): Promise<number> {
  return (await chatUnreadTabs(tx)).unread;
}

/** One tab row of the chats page's counts: «الكل», then each kind tab. */
export interface TabCounts { all: number; property: number; listing: number; request: number; people: number }

export interface UnreadTabs {
  /** The bottom bar's number: every open thread's unread, closed chats included (the pair who agreed still write there). */
  unread: number;
  /** The red number on each tab of the chats page (§6.4, §19.4): «نشطة» `open`, «مكتملة» `agreed`, «مغلقة» `readOnly`, and
   *  `closed`, both closings, for the two-tab build. `people` under any closing is always 0: a people chat never closes (0447's
   *  CHECK), and the number is read like its siblings so it says so on its own. */
  tabs: Record<ChatTabState, TabCounts>;
}

/**
 * J8 with its tabs: the caller's unread messages per tab, from ONE pass over the same read as the badge's (`chat_threads_open`,
 * the caller's own threads, a blocked pair's not among them), each a FILTER on that pass, by the list's own test of a tab
 * (stateSql). Never a count from a page the client holds: a tab's number covers every thread in it. Every number stops at
 * CHAT_UNREAD_CAP, as the badge's does; «الكل» is the sum of its four kinds before the cap, so the four partition it. Its cost is
 * the badge's: the per-thread counters are summed, nothing is counted.
 */
export async function chatUnreadTabs(tx: Queryer): Promise<UnreadTabs> {
  // Each name quoted: unquoted, 'readOnly_all' would come back folded to 'readonly_all' and read as nothing.
  const sum = (filter: string, as: string): string => `coalesce(sum(s.u) FILTER (WHERE ${filter}), 0) AS "${as}"`;
  const row = (state: ChatTabState): string => {
    const c = stateSql(state, 's.closed_at', 's.closed_as');
    return [sum(c, `${state}_all`),
      ...CLOSABLE_KINDS.map((k) => sum(`${c} AND s.k = '${k}'`, `${state}_${k}`)),
      sum(`${c} AND ${peopleSql('s.k')}`, `${state}_people`)].join(',\n            ');
  };
  const { rows: [r] } = await tx.query(
    `SELECT coalesce(sum(s.u), 0) AS n,
            ${CHAT_TAB_STATES.map(row).join(',\n            ')}
       FROM (SELECT CASE WHEN t.party_low = app_account_id() THEN t.unread_low ELSE t.unread_high END AS u,
                    t.closed_at, t.closed_as, t.advert_kind AS k
               FROM chat_threads_open t) s`);
  const cap = (v: unknown): number => Math.min(Number(v ?? 0), CHAT_UNREAD_CAP);
  const counts = (state: ChatTabState): TabCounts => ({
    all: cap(r?.[`${state}_all`]), property: cap(r?.[`${state}_property`]), listing: cap(r?.[`${state}_listing`]),
    request: cap(r?.[`${state}_request`]), people: cap(r?.[`${state}_people`]),
  });
  const tabs = Object.fromEntries(CHAT_TAB_STATES.map((s) => [s, counts(s)])) as Record<ChatTabState, TabCounts>;
  return { unread: cap(r?.n), tabs };
}

/** J6. The caller has read the thread: their counter goes to zero. `unknown` for a non-party or a closed pair. */
export async function markRead(tx: Queryer, conversationId: string): Promise<'read' | 'unknown'> {
  if (!(await threadIsOpen(tx, conversationId))) return 'unknown';
  await tx.query('SAVEPOINT chat_read');
  try {
    await tx.query('SELECT conversation_mark_read($1)', [conversationId]);
    await tx.query('RELEASE SAVEPOINT chat_read');
    return 'read';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT chat_read');
    const e = err as { constraint?: string } | null;
    if (e?.constraint === 'conversation_party') return 'unknown';
    throw err;
  }
}


/** J7. One message of an OPEN thread the caller is a party to, or null: what the stream writes. */
export async function messageById(tx: Queryer, conversationId: string, id: string): Promise<Message | null> {
  const { rows: [r] } = await tx.query(
    `SELECT ${MESSAGE_COLUMNS}
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id = $2 AND m.deleted_at IS NULL`, [conversationId, id]);
  return r ? message(r, String(r.me)) : null;
}

/** J7. The messages after `afterId` (a replay for `Last-Event-ID`), oldest first, at most `max`. */
export async function messagesAfter(tx: Queryer, conversationId: string, afterId: string, max: number): Promise<Message[]> {
  const { rows } = await tx.query(
    `SELECT ${MESSAGE_COLUMNS}
       FROM messages m JOIN chat_threads_open t ON t.id = m.conversation_id
      WHERE m.conversation_id = $1 AND m.id > $2::uuid AND m.deleted_at IS NULL
      ORDER BY m.id ASC LIMIT $3`, [conversationId, afterId, Math.min(Math.max(max, 1), 200)]);
  const me = rows[0] ? String(rows[0].me) : '';
  return rows.map((r) => message(r, me));
}

