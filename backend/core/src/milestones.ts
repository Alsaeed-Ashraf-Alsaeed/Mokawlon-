// منصة مقاولون — a project's milestones, agreed in its chat (migrations 0481, 0482; the owner, 17 and 18 Nov 2026, first-hand:
// design D, «sorted latest first», «the chat starts with these as the first milestones that can be edited», «edit should be accepted
// by both sides», «yes both sides should agree» to removing one; closing with unfinished ones allowed; no paid step).
//
// EVERY WRITE IS A DATABASE DOOR (0481): milestone_propose, milestone_change, milestone_ask, project_close_ask, project_ask_answer and
// project_ask_withdraw. Each derives the caller from the session, takes its locks in one order, answers a refusal as a named OUTCOME
// and writes nothing on one; a step that lands writes its card into the project's chat and tells the other side (`projectMilestone`).
// This file maps those outcomes to the shapes the routes send, and answers every step that lands with the page as it now stands.
//
// THE READ is plain selects under row security (`milestones_party`, `project_asks_party`: the hire's two people, nobody else), reached
// through the project's chat AS ITS CALLER READS IT (`chat_threads_open`): a blocked pair's chat is closed on every surface (chat.ts's
// header), and so is its milestones page; a stranger, a chat that is not a project's, and a pair with no hire on it are one answer,
// null. A hire that ended (closed or cancelled) is still read: its milestones are its history, and every door answers `not_live`.
//
// COST: one hire's row by its key; its live milestones through `milestones_engagement`, latest first, at most MILESTONES_MAX (the
// doors keep 40 live); its open asks through `project_asks_open` (0482), at most one per milestone and one close.
//
// 0503 (the owner, 20 Nov 2026: «these milstoones should be added to the chat», and an offer accepted after its start: «keep it but
// add a hint beside it shifted to this date because the offer is accepted at this time»): a milestone from the offer whose dates
// the hire moved says the end the offer had (`offeredEndsOn`), the page says the hire's day (`hiredOn`, the day the hint names),
// the chat's card of the accepted offer's milestones is read live from them (offerCardSql), and the chat's top card carries the
// hire's period (agreedPeriodSql).
import type { Queryer } from './properties.ts';

/** A milestone's states as the page lists them (0481's CHECK, `dropped` aside: a refused, withdrawn or removed one is never sent). */
export const MILESTONE_STATES = ['proposed', 'active', 'done'] as const;
export type MilestoneState = typeof MILESTONE_STATES[number];
/** What one side asks of the other (0481's `project_asks.kind`). */
export const ASK_KINDS = ['add', 'change', 'remove', 'done', 'close'] as const;
export type AskKind = typeof ASK_KINDS[number];
/** An ask's states (0481's `project_asks.state`); `ended` (0487): still open when its hire ended, so nobody answered it. */
export const ASK_STATES = ['open', 'accepted', 'rejected', 'withdrawn', 'ended'] as const;
export type AskState = typeof ASK_STATES[number];
/** The moment a card in the chat records (0481's `messages.ask_step`). */
export const ASK_STEPS = ['asked', 'revised', 'accepted', 'rejected', 'withdrawn'] as const;
export type AskStep = typeof ASK_STEPS[number];

/** The most milestones one page sends: the doors keep 40 live (0481's `too_many`). */
export const MILESTONES_MAX = 50;
/** The most open asks one page reads: one per live milestone and one close. */
const OPEN_ASKS_MAX = 50;

/** What a milestone says: a title, details, its dates (calendar days, YYYY-MM-DD, Riyadh's) and its amount. */
export interface MilestoneValues { title: string; details: string; startsOn: string; endsOn: string; amount: number }

/** An ask still waiting for its answer. */
export interface OpenAsk {
  id: string;
  kind: AskKind;
  /** The caller asked it: they may take it back, and the other side answers it. */
  mine: boolean;
  askedAt: string;
  /** A change's values, the ones it would write once accepted (the milestone keeps its own until then); null for any other kind. */
  change: MilestoneValues | null;
  /** The version the caller sees (0487): 1 when asked, one more each time its proposal is revised. An answer names it. */
  revision: number;
}

export interface Milestone extends MilestoneValues {
  id: string;
  state: MilestoneState;
  /** Proposed by the caller's side. */
  mine: boolean;
  /** One of the accepted offer's own milestones, agreed at the hire (0481's seeding: «من العرض»). */
  fromOffer: boolean;
  /** 0503: the end date the offer had, when the hire moved the offer's dates (it was accepted after its start); null when nothing
   *  moved, and once a change of its dates was agreed. Drawn beside its dates: «نُقل إلى هذا التاريخ لأن العرض قُبل في <hiredOn>». */
  offeredEndsOn: string | null;
  createdAt: string;
  /** The ask waiting on it — its proposal, a change, a removal or «تم الإنجاز» — or null. At most one (`project_asks_one_open`). */
  ask: OpenAsk | null;
}

export interface ProjectMilestones {
  requestId: string;
  /** Which side of the hire the caller is. */
  role: 'customer' | 'contractor';
  /** The hire: 'hired' while it stands and the doors take asks; 'done' once the project closed; 'cancelled' once it was cancelled. */
  hire: 'hired' | 'done' | 'cancelled';
  /** The other side has left or is suspended: every door refuses (`other_gone`). */
  otherGone: boolean;
  /** The open request to close the project, or null. While it stands nothing new is asked (`closing`). */
  closing: OpenAsk | null;
  /** Whether the caller may rate the other side for this project now (`can_review`, the rating button's own question). */
  canReview: boolean;
  /** 0503: the hire's day in Riyadh (YYYY-MM-DD): the day a moved date's hint names. */
  hiredOn: string;
  /** LATEST FIRST (the owner, 18 Nov 2026): by start date, the newest at the top; ties, the newest made first. */
  milestones: Milestone[];
}

const iso = (v: unknown): string => new Date(v as string).toISOString();
/** A calendar day as the SQL wrote it (to_char, YYYY-MM-DD), or null. */
const day = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

/** SQL: a milestone's values as one JSON object, from the columns `title`, `details`, `starts_on`, `ends_on`, `amount` under `p`
 *  (an alias and a dot, `ms.`, or an alias and a prefix, `k.was_`). */
const valuesJson = (p: string): string =>
  `jsonb_build_object('title', ${p}title, 'details', ${p}details, 'starts_on', to_char(${p}starts_on, 'YYYY-MM-DD'),
                      'ends_on', to_char(${p}ends_on, 'YYYY-MM-DD'), 'amount', ${p}amount)`;

/** The same columns, selected flat under the names `values` reads. */
const valuesColumns = (a: string): string =>
  `${a}.title, ${a}.details, to_char(${a}.starts_on, 'YYYY-MM-DD') AS starts_on, to_char(${a}.ends_on, 'YYYY-MM-DD') AS ends_on, ${a}.amount`;

const values = (r: Record<string, unknown>): MilestoneValues => ({
  title: String(r.title ?? ''),
  details: String(r.details ?? ''),
  startsOn: String(r.starts_on ?? ''),
  endsOn: String(r.ends_on ?? ''),
  amount: Number(r.amount ?? 0),
});

/** A JSON object `valuesJson` built, or null. */
const valuesOf = (v: unknown): MilestoneValues | null =>
  v === null || v === undefined || typeof v !== 'object' ? null : values(v as Record<string, unknown>);

/**
 * The page of the project chat `threadId`: null for a stranger, a chat a block has closed, a chat that is not a project's, and a pair
 * with no hire on its project (a pair has ONE hire row per project: UNIQUE (request_id, contractor_id), a re-hire reuses it).
 */
export async function threadMilestones(tx: Queryer, threadId: string): Promise<ProjectMilestones | null> {
  const { rows: [h] } = await tx.query(
    `SELECT e.id
       FROM chat_threads_open t
       JOIN engagements e ON e.request_id = t.advert_id
                         AND least(e.customer_id, e.contractor_id) = t.party_low
                         AND greatest(e.customer_id, e.contractor_id) = t.party_high
      WHERE t.id = $1 AND t.advert_kind = 'request'`, [threadId]);
  return h ? hireMilestones(tx, String(h.id)) : null;
}

/**
 * The page of one hire, to one of its two people (row security, and the hire's own predicate beside it); null for anybody else.
 * Reached only through the project's chat (threadMilestones) or right after a step the caller took on it landed (stepped): never
 * from an id a client sends, so the block rule above stands.
 */
async function hireMilestones(tx: Queryer, engagementId: string): Promise<ProjectMilestones | null> {
  const { rows: [h] } = await tx.query(
    `SELECT e.request_id, e.contractor_id = app_account_id() AS contractor,
            to_char((e.hired_at AT TIME ZONE 'Asia/Riyadh')::date, 'YYYY-MM-DD') AS hired_on,
            CASE WHEN e.cancelled_at IS NOT NULL THEN 'cancelled' WHEN e.completed_at IS NOT NULL THEN 'done' ELSE 'hired' END AS hire,
            account_is_live(o.id) AS other_live,
            can_review(app_account_id(), o.id, e.request_id) AS can_review
       FROM engagements e
      CROSS JOIN LATERAL (SELECT CASE WHEN e.contractor_id = app_account_id() THEN e.customer_id ELSE e.contractor_id END AS id) o
      WHERE e.id = $1 AND app_account_id() IN (e.customer_id, e.contractor_id)`, [engagementId]);
  if (!h) return null;
  const contractor = h.contractor === true;
  const { rows: ms } = await tx.query(
    `SELECT m.id, ${valuesColumns('m')}, m.state, m.by_contractor, m.from_offer, m.created_at,
            to_char(m.offered_ends_on, 'YYYY-MM-DD') AS offered_ends_on
       FROM milestones m
      WHERE m.engagement_id = $1 AND m.state <> 'dropped'
      ORDER BY m.starts_on DESC, m.created_at DESC, m.id DESC
      LIMIT ${MILESTONES_MAX}`, [engagementId]);
  const { rows: asks } = await tx.query(
    `SELECT k.id, k.kind, k.milestone_id, k.by_contractor, k.asked_at, k.revision, ${valuesColumns('k')}
       FROM project_asks k
      WHERE k.engagement_id = $1 AND k.state = 'open'
      ORDER BY k.asked_at DESC, k.id DESC
      LIMIT ${OPEN_ASKS_MAX}`, [engagementId]);
  const open = (k: Record<string, unknown>): OpenAsk => ({
    id: String(k.id),
    kind: String(k.kind) as AskKind,
    mine: (k.by_contractor === true) === contractor,
    askedAt: iso(k.asked_at),
    change: k.kind === 'change' ? values(k) : null,
    revision: Number(k.revision),
  });
  const byMilestone = new Map<string, OpenAsk>();
  let closing: OpenAsk | null = null;
  for (const k of asks) {
    if (k.kind === 'close') closing ??= open(k);
    else if (k.milestone_id !== null && k.milestone_id !== undefined) byMilestone.set(String(k.milestone_id), open(k));
  }
  return {
    requestId: String(h.request_id),
    role: contractor ? 'contractor' : 'customer',
    hire: h.hire === 'cancelled' || h.hire === 'done' ? h.hire : 'hired',
    otherGone: h.other_live !== true,
    closing,
    canReview: h.can_review === true,
    hiredOn: String(h.hired_on),
    milestones: ms.map((m) => ({
      id: String(m.id),
      ...values(m),
      state: String(m.state) as MilestoneState,
      mine: (m.by_contractor === true) === contractor,
      fromOffer: m.from_offer === true,
      offeredEndsOn: day(m.offered_ends_on),
      createdAt: iso(m.created_at),
      ask: byMilestone.get(String(m.id)) ?? null,
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The card a message carries, and the chat's top card
// ---------------------------------------------------------------------------------------------------------------------------------

/** What a card in the chat draws (0481: every step is a message carrying its ask and its moment). */
export interface MessageAsk {
  id: string;
  /** This card's moment: asked, revised (a proposal its proposer changed before it was answered), accepted, rejected, withdrawn. */
  step: AskStep;
  kind: AskKind;
  /** The ask NOW: open while it waits for its answer. */
  state: AskState;
  /** The caller asked it. */
  mine: boolean;
  /** This card is the ask's newest: the one that carries its buttons while it is open. */
  latest: boolean;
  milestoneId: string | null;
  /** What it is about, as it stands now: a change's asked-for values, otherwise the milestone's own; null for a close. */
  values: MilestoneValues | null;
  /** A change's old values, the milestone's before it («من … إلى …»); null for any other kind. */
  was: MilestoneValues | null;
  /** The reason the other side gave with its «لا»; null otherwise. */
  reason: string | null;
  /** The ask's version now (0487): what an answer from this card names, so a proposal revised since is not answered by it. */
  revision: number;
}

/**
 * SQL: the card of a message row aliased `m` that selected `ask_id` and `ask_step`; NULL for every other message (the CASE reads no
 * ask for them). One primary-key read of the ask, its hire and its milestone, and one probe of `messages_ask` for a newer card of
 * the same ask, for the card messages of the page alone. Read as the caller: the cards are written only into the hired pair's own
 * project chat, so whoever reads the message is one of the hire's two people, whom the asks' and milestones' row policies admit.
 */
export const askCardSql = (m: string): string => `CASE WHEN ${m}.ask_id IS NOT NULL THEN (
        SELECT jsonb_build_object(
                 'id', k.id, 'step', ${m}.ask_step, 'kind', k.kind, 'state', k.state,
                 'mine', k.by_contractor = (e.contractor_id = app_account_id()),
                 'latest', NOT EXISTS (SELECT 1 FROM messages n WHERE n.ask_id = k.id AND n.id > ${m}.id AND n.deleted_at IS NULL),
                 'milestone_id', k.milestone_id,
                 'values', CASE k.kind WHEN 'close' THEN NULL WHEN 'change' THEN ${valuesJson('k.')} ELSE ${valuesJson('ms.')} END,
                 'was', CASE WHEN k.kind = 'change' THEN ${valuesJson('k.was_')} END,
                 'reason', k.reason,
                 'revision', k.revision)
          FROM project_asks k JOIN engagements e ON e.id = k.engagement_id LEFT JOIN milestones ms ON ms.id = k.milestone_id
         WHERE k.id = ${m}.ask_id) END`;

/** `ask` on the wire, from askCardSql's object: field by field, and a kind, state or step this build does not know is no card. */
export function messageAsk(v: unknown): MessageAsk | null {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const kind = (ASK_KINDS as readonly unknown[]).includes(r.kind) ? r.kind as AskKind : null;
  const state = (ASK_STATES as readonly unknown[]).includes(r.state) ? r.state as AskState : null;
  const step = (ASK_STEPS as readonly unknown[]).includes(r.step) ? r.step as AskStep : null;
  if (kind === null || state === null || step === null) return null;
  return {
    id: String(r.id), step, kind, state, mine: r.mine === true, latest: r.latest === true,
    milestoneId: r.milestone_id === null || r.milestone_id === undefined ? null : String(r.milestone_id),
    values: valuesOf(r.values), was: valuesOf(r.was),
    reason: r.reason === null || r.reason === undefined ? null : String(r.reason),
    revision: Number.isInteger(r.revision) ? Number(r.revision) : 1,
  };
}

/** The project chat's top card's milestones row (design D: «المراحل» and the one at hand). */
export interface AboutMilestones {
  /** The milestone at hand: the earliest agreed one not yet done, else the earliest still proposed; null when none is left. */
  current: { id: string; title: string; startsOn: string; endsOn: string; state: 'proposed' | 'active' } | null;
  /** There are milestones, and every one is done. */
  allDone: boolean;
  /** The other side asked something the caller has not answered yet: a milestone, a change, a removal, «تم الإنجاز», the close. */
  waitsForMe: boolean;
}

/**
 * SQL: the top card's milestones row of the hire aliased `e`, as one JSON object. Its milestones through `milestones_engagement`
 * (the doors keep 40 live), its open asks through `project_asks_open` (0482). Read as the caller, who is one of the hire's two
 * people: chat.ts asks it only for the hire of the chat's own pair.
 */
export const hireCardSql = (e: string): string => `jsonb_build_object(
        'current', (SELECT jsonb_build_object('id', m.id, 'title', m.title, 'starts_on', to_char(m.starts_on, 'YYYY-MM-DD'),
                                              'ends_on', to_char(m.ends_on, 'YYYY-MM-DD'), 'state', m.state)
                      FROM milestones m WHERE m.engagement_id = ${e}.id AND m.state IN ('proposed', 'active')
                     ORDER BY m.state = 'active' DESC, m.starts_on, m.created_at, m.id LIMIT 1),
        'any_done', EXISTS (SELECT 1 FROM milestones m WHERE m.engagement_id = ${e}.id AND m.state = 'done'),
        'waits_for_me', EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = ${e}.id AND k.state = 'open'
                                   AND k.by_contractor <> (${e}.contractor_id = app_account_id())))`;

/** `milestones` on the wire, from hireCardSql's object; null when the pair has no hire. */
export function aboutMilestones(v: unknown): AboutMilestones | null {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const c = r.current !== null && r.current !== undefined && typeof r.current === 'object' ? r.current as Record<string, unknown> : null;
  const state = c?.state;
  const current: AboutMilestones['current'] = c && (state === 'proposed' || state === 'active')
    ? { id: String(c.id), title: String(c.title ?? ''), startsOn: String(c.starts_on ?? ''), endsOn: String(c.ends_on ?? ''), state }
    : null;
  return { current, allDone: current === null && r.any_done === true, waitsForMe: r.waits_for_me === true };
}

/** 0503: one of the accepted offer's milestones as its card in the chat lists it, as the milestone stands now. */
export interface OfferCardMilestone {
  id: string; title: string; amount: number; startsOn: string; endsOn: string;
  /** The end date the offer had, when the hire moved its dates; null otherwise (Milestone.offeredEndsOn). */
  offeredEndsOn: string | null;
  state: MilestoneState;
}
/** 0503: the card «مراحل المشروع من العرض المقبول»: the hire's milestones from the offer, live, earliest first (the order the work
 *  runs in), a dropped one left out; and the hire's day, which a moved date's hint names. */
export interface OfferMilestonesCard { hiredOn: string; milestones: OfferCardMilestone[] }

/**
 * SQL: the offer card of a message row aliased `m` that selected `offer_hire_id`; NULL for every other message (the CASE reads no
 * hire for them). One primary-key read of the hire and its milestones through `milestones_engagement`, for the card messages of the
 * page alone. Read as the caller: the card is written only into the hired pair's own project chat (application_decide, 0503), so
 * whoever reads the message is one of the hire's two people, whom the hire's and the milestones' row policies admit.
 */
export const offerCardSql = (m: string): string => `CASE WHEN ${m}.offer_hire_id IS NOT NULL THEN (
        SELECT jsonb_build_object(
                 'hired_on', to_char((e.hired_at AT TIME ZONE 'Asia/Riyadh')::date, 'YYYY-MM-DD'),
                 'milestones', coalesce((
                   SELECT jsonb_agg(jsonb_build_object(
                            'id', x.id, 'title', x.title, 'amount', x.amount, 'starts_on', to_char(x.starts_on, 'YYYY-MM-DD'),
                            'ends_on', to_char(x.ends_on, 'YYYY-MM-DD'), 'offered_ends_on', to_char(x.offered_ends_on, 'YYYY-MM-DD'),
                            'state', x.state) ORDER BY x.starts_on, x.created_at, x.id)
                     FROM (SELECT ms.* FROM milestones ms
                            WHERE ms.engagement_id = e.id AND ms.from_offer AND ms.state <> 'dropped'
                            ORDER BY ms.starts_on, ms.created_at, ms.id LIMIT ${MILESTONES_MAX}) x), '[]'::jsonb))
          FROM engagements e WHERE e.id = ${m}.offer_hire_id) END`;

/** `offerMilestones` on the wire, from offerCardSql's object; a milestone in a state this build does not know is left out. */
export function offerCard(v: unknown): OfferMilestonesCard | null {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const list = Array.isArray(r.milestones) ? r.milestones as Record<string, unknown>[] : [];
  return {
    hiredOn: String(r.hired_on ?? ''),
    milestones: list.filter((x) => (MILESTONE_STATES as readonly unknown[]).includes(x.state)).map((x) => ({
      id: String(x.id), title: String(x.title ?? ''), amount: Number(x.amount ?? 0),
      startsOn: String(x.starts_on ?? ''), endsOn: String(x.ends_on ?? ''), offeredEndsOn: day(x.offered_ends_on),
      state: x.state as MilestoneState,
    })),
  };
}

/** 0503: the hire's period (the accepted offer's, moved forward when it was accepted after its start), for the chat's top card. */
export interface AgreedPeriod {
  startsOn: string; endsOn: string;
  /** How many days the hire moved the offer's dates; 0 when nothing moved. */
  shiftDays: number;
  /** The hire's day in Riyadh: the day the hint «نُقل إلى هذا التاريخ لأن العرض قُبل في …» names. */
  hiredOn: string;
}

/** SQL: the period of the hire aliased `e`, as one JSON object; NULL when its offer had none. */
export const agreedPeriodSql = (e: string): string => `CASE WHEN ${e}.agreed_starts_on IS NOT NULL THEN jsonb_build_object(
        'starts_on', to_char(${e}.agreed_starts_on, 'YYYY-MM-DD'), 'ends_on', to_char(${e}.agreed_ends_on, 'YYYY-MM-DD'),
        'shift_days', ${e}.offer_shift_days, 'hired_on', to_char((${e}.hired_at AT TIME ZONE 'Asia/Riyadh')::date, 'YYYY-MM-DD')) END`;

/** `agreedPeriod` on the wire, from agreedPeriodSql's object; null when the hire has no period. */
export function agreedPeriodOf(v: unknown): AgreedPeriod | null {
  if (v === null || v === undefined || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  return { startsOn: String(r.starts_on ?? ''), endsOn: String(r.ends_on ?? ''), shiftDays: Number(r.shift_days ?? 0),
    hiredOn: String(r.hired_on ?? '') };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The writes
// ---------------------------------------------------------------------------------------------------------------------------------

/** What the add form and the edit sheet send. Lengths are counted by the door, in code points, after trimming. */
export interface MilestoneFields { title: string; details?: string | null; startsOn: string; endsOn: string; amount: number }

/**
 * A calendar day the database can take, or null. A day that is not on the calendar (the 30th of February) would fail the cast,
 * a 500; null is the door's own `bad_dates`, answered AFTER its `unknown`, so a stranger's bad date still learns nothing.
 */
export function calendarDay(s: unknown): string | null {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
}

/** Refusals of a milestone's fields (0481's milestone_fields_refusal). */
export type FieldRefusal = 'bad_title' | 'bad_details' | 'bad_dates' | 'dates_reversed' | 'bad_amount';
/** Refusals about the hire and the two people. `unknown` is ONE answer for: not there, not the caller's, not a project's chat. */
export type HireRefusal = 'unknown' | 'not_live' | 'other_gone' | 'blocked' | 'closing' | 'rate_limited';

export type ProposeOutcome = { outcome: 'proposed'; milestoneId: string; page: ProjectMilestones }
  | { outcome: HireRefusal | FieldRefusal | 'too_many' };
export type ChangeOutcome = { outcome: 'revised' | 'asked'; askId: string; page: ProjectMilestones }
  | { outcome: HireRefusal | FieldRefusal | 'not_yours' | 'open_ask' | 'not_active' | 'unchanged' };
export type AskOutcome = { outcome: 'asked'; askId: string; page: ProjectMilestones }
  | { outcome: HireRefusal | 'not_active' | 'open_ask' };
export type AnswerOutcome = { outcome: 'accepted' | 'rejected'; page: ProjectMilestones }
  | { outcome: 'unknown' | 'yours' | 'reason_required' | 'reason_too_long' | 'not_open' | 'stale' | 'not_live' | 'other_gone' | 'blocked' };
export type WithdrawOutcome = { outcome: 'withdrawn'; page: ProjectMilestones } | { outcome: 'unknown' | 'not_open' | 'not_live' };

/** The page after a step the caller took landed: the hire of the milestone or the ask it named, which the caller reads as a party. */
async function stepped(tx: Queryer, table: 'milestones' | 'project_asks', id: string): Promise<ProjectMilestones> {
  const { rows: [r] } = await tx.query(`SELECT engagement_id FROM ${table} WHERE id = $1`, [id]);
  const page = r ? await hireMilestones(tx, String(r.engagement_id)) : null;
  if (!page) throw new Error(`a step the door took on ${table} is not readable by the person who took it`);
  return page;
}

const fieldParams = (f: MilestoneFields): unknown[] =>
  [f.title, f.details ?? '', calendarDay(f.startsOn), calendarDay(f.endsOn), f.amount];

/** «إضافة مرحلة»: either side proposes a milestone in the project's chat; the other side accepts it or refuses it with a reason. */
export async function proposeMilestone(tx: Queryer, threadId: string, f: MilestoneFields): Promise<ProposeOutcome> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, milestone FROM milestone_propose($1, $2, $3, $4::date, $5::date, $6)', [threadId, ...fieldParams(f)]);
  if (r.outcome !== 'proposed') return { outcome: String(r.outcome) as Exclude<ProposeOutcome['outcome'], 'proposed'> };
  return { outcome: 'proposed', milestoneId: String(r.milestone), page: await stepped(tx, 'milestones', String(r.milestone)) };
}

/**
 * The edit sheet. A proposal of the caller's own, not answered yet, is revised in place ('revised', its ask still waiting); an agreed
 * milestone gets a change ask ('asked') and keeps its values until the other side accepts it.
 */
export async function changeMilestone(tx: Queryer, milestoneId: string, f: MilestoneFields): Promise<ChangeOutcome> {
  const { rows: [r] } = await tx.query(
    'SELECT outcome, ask FROM milestone_change($1, $2, $3, $4::date, $5::date, $6)', [milestoneId, ...fieldParams(f)]);
  if (r.outcome !== 'revised' && r.outcome !== 'asked') return { outcome: String(r.outcome) as Exclude<ChangeOutcome['outcome'], 'revised' | 'asked'> };
  return { outcome: r.outcome, askId: String(r.ask), page: await stepped(tx, 'milestones', milestoneId) };
}

/** «تم الإنجاز؟» or «حذف المرحلة» on an agreed milestone: the other side confirms it. */
export async function askOnMilestone(tx: Queryer, milestoneId: string, kind: 'done' | 'remove'): Promise<AskOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, ask FROM milestone_ask($1, $2)', [milestoneId, kind]);
  if (r.outcome !== 'asked') return { outcome: String(r.outcome) as Exclude<AskOutcome['outcome'], 'asked'> };
  return { outcome: 'asked', askId: String(r.ask), page: await stepped(tx, 'milestones', milestoneId) };
}

/** «إغلاق المشروع»: either side asks; the project closes when the other side accepts (unfinished milestones are allowed). */
export async function askClose(tx: Queryer, threadId: string): Promise<AskOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, ask FROM project_close_ask($1)', [threadId]);
  if (r.outcome !== 'asked') return { outcome: String(r.outcome) as Exclude<AskOutcome['outcome'], 'asked'> };
  return { outcome: 'asked', askId: String(r.ask), page: await stepped(tx, 'project_asks', String(r.ask)) };
}

/**
 * The other side answers an ask: yes, or no with a reason (1–280 code points once trimmed). Whoever asked does not answer. With the
 * [revision] the answer saw (0487), a proposal revised since is `stale` and nothing is written; null is not checked.
 */
export async function answerAsk(tx: Queryer, askId: string, accept: boolean, reason: string | null,
  revision: number | null = null): Promise<AnswerOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome FROM project_ask_answer($1, $2, $3, $4)', [askId, accept, reason, revision]);
  if (r.outcome !== 'accepted' && r.outcome !== 'rejected') return { outcome: String(r.outcome) as Exclude<AnswerOutcome['outcome'], 'accepted' | 'rejected'> };
  return { outcome: r.outcome, page: await stepped(tx, 'project_asks', askId) };
}

/** Whoever asked takes an open ask back; a proposal taken back drops its milestone. To anybody else the ask is `unknown`. */
export async function withdrawAsk(tx: Queryer, askId: string): Promise<WithdrawOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome FROM project_ask_withdraw($1)', [askId]);
  if (r.outcome !== 'withdrawn') return { outcome: String(r.outcome) as Exclude<WithdrawOutcome['outcome'], 'withdrawn'> };
  return { outcome: 'withdrawn', page: await stepped(tx, 'project_asks', askId) };
}
