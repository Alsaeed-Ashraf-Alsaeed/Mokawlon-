// منصة مقاولون — a quote's negotiation rounds, as every reader answers them (D11's and D12's
// `thread`, D18's `rounds`; H5-1d). Its own module because both quote modules read it, and
// `application-read.ts` already imports from `application-write.ts` at load — the reverse import
// would be a cycle whose first victim is `QUOTE_COLUMNS`, built from `PROPOSED_STAGES_SQL` at load.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import type { Queryer } from './properties.ts';

export interface QuoteRound {
  ordinal: number;
  byId: string;
  byRole: 'customer' | 'contractor';
  kind: 'counter' | 'accepted' | 'declined';
  price: number;
  durationDays: number;
  note: string;
  at: string;
}

const roundOf = (x: Record<string, unknown>): QuoteRound => ({
  ordinal: Number(x.ordinal), byId: String(x.by_id),
  byRole: String(x.by_role) as QuoteRound['byRole'], kind: String(x.kind) as QuoteRound['kind'],
  // `pg` returns numeric as a string; every number here goes through Number.
  price: Number(x.price ?? 0), durationDays: Number(x.duration_days ?? 0),
  note: String(x.note ?? ''), at: new Date(x.at as string).toISOString(),
});

/** The rounds of every quote in [ids], in order, in ONE query — a page's negotiations, not a
 *  query per row. At most eight rounds a quote (`rounds_full`, 0262). */
export async function threadsOf(tx: Queryer, ids: string[]): Promise<Map<string, QuoteRound[]>> {
  const out = new Map<string, QuoteRound[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return out;
  const { rows } = await tx.query(
    `SELECT application_id, ordinal, by_id, by_role::text AS by_role, kind::text AS kind,
            price, duration_days, note, at
       FROM negotiation_rounds
      WHERE application_id = ANY($1::uuid[]) ORDER BY application_id, ordinal`, [ids]);
  for (const x of rows) out.get(String(x.application_id))?.push(roundOf(x));
  return out;
}

/**
 * One step an offer's contractor took outside the price talk (0513, offrw B4a): «حدد السعر» (`priced`), «تحديث التفاصيل» (`details`), or the
 * one re-split of an agreed offer's amounts (`resplit`). What a reader publishes: no ids, no names, no images (the log has none), and the
 * two dates as `YYYY-MM-DD` strings, never instants (a phone west of UTC would draw the day before: case 10.2). `changed` names what the
 * step changed: priced ⊆ price, period, stages, lines; details ⊆ message, warranty, stage_titles, line_labels; resplit ⊆ stages, lines.
 * `price` is the price set (priced) or the agreed price the amounts were re-split to (resplit); `message` and `warranty` are the NEW values
 * of a details row that changed them; `startsOn`/`endsOn` the period a priced row set.
 */
export interface OfferChange {
  ordinal: number;
  kind: 'priced' | 'details' | 'resplit';
  changed: string[];
  price: number | null;
  startsOn: string | null;
  endsOn: string | null;
  message: string | null;
  warranty: string | null;
  at: string;
}
/** A moderator's read of a step (4.1): the same, plus `before` — what each field a details row changed was before the row's first save. */
export interface ModeratorOfferChange extends OfferChange {
  before: Record<string, unknown> | null;
  /** 0513 (the review's HIGH-1): a details step a change and a change back left empty for the parties. It is kept and hidden from them; a moderator reads it
   *  (it holds what the step last said and what the fields were before it). */
  void: boolean;
}
/** One message the offer's contractor wrote through «تحديث التفاصيل», in the order they were written (0513's offer_message_log: moderators only). */
export interface ModeratorOfferMessage { ordinal: number; message: string; at: string }

const orNull = <T>(v: T | null | undefined): T | null => (v === null || v === undefined ? null : v);
const changeOf = (x: Record<string, unknown>): OfferChange => ({
  ordinal: Number(x.ordinal), kind: String(x.kind) as OfferChange['kind'], changed: ((x.changed as string[] | null) ?? []).map(String),
  // `pg` returns numeric as a string; a date is selected as text (`YYYY-MM-DD`), never as a Date at the server's local midnight.
  price: x.price === null || x.price === undefined ? null : Number(x.price),
  startsOn: orNull(x.starts_on as string | null | undefined), endsOn: orNull(x.ends_on as string | null | undefined),
  message: orNull(x.message as string | null | undefined), warranty: orNull(x.warranty as string | null | undefined),
  at: new Date(x.at as string).toISOString(),
});

/**
 * The steps of every offer in [ids] in order, in ONE query — a page's offers, not a query per row (0513). At most twenty-two an offer (twenty
 * details, one priced, one re-split), by the table's own key. Read as the CALLER: the table's policy admits the offer's two parties and a
 * moderator, so a rival's offer, which is not in [ids] for this caller anyway, would read none.
 */
export async function changesOf(tx: Queryer, ids: string[]): Promise<Map<string, OfferChange[]>> {
  const out = new Map<string, OfferChange[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return out;
  const { rows } = await tx.query(
    `SELECT application_id, ordinal, kind, changed, price, starts_on::text AS starts_on, ends_on::text AS ends_on, message, warranty, at
       FROM offer_changes WHERE application_id = ANY($1::uuid[]) AND NOT void ORDER BY application_id, ordinal`, [ids]);
  for (const x of rows) out.get(String(x.application_id))?.push(changeOf(x));
  return out;
}

/** One offer's steps for a MODERATOR, with `before` and the VOID steps too (the moderator's route is the one reader that publishes either). */
export async function moderatorChangesOf(tx: Queryer, id: string): Promise<ModeratorOfferChange[]> {
  const { rows } = await tx.query(
    `SELECT ordinal, kind, changed, price, starts_on::text AS starts_on, ends_on::text AS ends_on, message, warranty, at, before, void
       FROM offer_changes WHERE application_id = $1 ORDER BY ordinal`, [id]);
  return rows.map((x) => ({ ...changeOf(x), before: (x.before as Record<string, unknown> | null) ?? null, void: x.void === true }));
}

/** Every message the offer's contractor wrote through «تحديث التفاصيل», in order: a moderator's evidence, whatever a change back did to the step the parties see.
 *  Read as the caller: the table's one policy admits a moderator, so anybody else reads none of it, whatever they ask. */
export async function moderatorMessagesOf(tx: Queryer, id: string): Promise<ModeratorOfferMessage[]> {
  const { rows } = await tx.query(
    'SELECT ordinal, message, at FROM offer_message_log WHERE application_id = $1 ORDER BY ordinal', [id]);
  return rows.map((x) => ({ ordinal: Number(x.ordinal), message: String(x.message), at: new Date(x.at as string).toISOString() }));
}

/**
 * One move in an offer's SCHEDULE TALK (0514, offrw B4b; the owner, 23 Nov 2026: either side may suggest a start and an end, and the other approves). What a
 * reader publishes: no ids, no names, no images, and every date as `YYYY-MM-DD` (never an instant: a phone west of UTC would draw the day before). `by` is the side
 * that moved. A `proposed` row carries the dates proposed (and a contractor's the milestones' end dates); an `accepted` row the dates ADOPTED, the dates they replaced
 * and the days a lapsed start was moved forward by (`shiftDays`, 0 when none); a `refused` row no date. `note` is the message (a proposal's) or the reason (an answer's).
 * At most ten rows an offer, and the table's `xact` is not here: nothing published says which transaction wrote a row.
 */
export interface ScheduleRow {
  ordinal: number;
  kind: 'proposed' | 'accepted' | 'refused';
  by: 'contractor' | 'customer';
  startsOn: string | null;
  endsOn: string | null;
  wasStartsOn: string | null;
  wasEndsOn: string | null;
  shiftDays: number | null;
  stageDates: { stageKey: string; endsOn: string }[] | null;
  note: string;
  at: string;
}
const scheduleRowOf = (x: Record<string, unknown>): ScheduleRow => ({
  ordinal: Number(x.ordinal), kind: String(x.kind) as ScheduleRow['kind'], by: String(x.by_role) as ScheduleRow['by'],
  startsOn: orNull(x.starts_on as string | null | undefined), endsOn: orNull(x.ends_on as string | null | undefined),
  wasStartsOn: orNull(x.was_starts_on as string | null | undefined), wasEndsOn: orNull(x.was_ends_on as string | null | undefined),
  shiftDays: x.shift_days === null || x.shift_days === undefined ? null : Number(x.shift_days),
  // The stored list is the door's own ([{stageKey, endsOn}]); each entry is mapped by name, so nothing else a row might carry is published.
  stageDates: Array.isArray(x.stage_dates)
    ? (x.stage_dates as Record<string, unknown>[]).map((s) => ({ stageKey: String(s.stageKey), endsOn: String(s.endsOn) })) : null,
  note: String(x.note ?? ''), at: new Date(x.at as string).toISOString(),
});
/**
 * The schedule rows of every offer in [ids] in order, in ONE query, by the table's key (at most ten an offer). Read as the CALLER: the table's policy admits the offer's two
 * parties and an elevated moderator, so a rival, a stranger and a moderator who has not elevated read none, whatever they ask. Columns are named, and `xact` is not one.
 */
export async function scheduleOf(tx: Queryer, ids: string[]): Promise<Map<string, ScheduleRow[]>> {
  const out = new Map<string, ScheduleRow[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return out;
  const { rows } = await tx.query(
    `SELECT application_id, ordinal, kind, by_role, starts_on::text AS starts_on, ends_on::text AS ends_on,
            was_starts_on::text AS was_starts_on, was_ends_on::text AS was_ends_on, shift_days, stage_dates, note, at
       FROM schedule_rounds WHERE application_id = ANY($1::uuid[]) ORDER BY application_id, ordinal`, [ids]);
  for (const x of rows) out.get(String(x.application_id))?.push(scheduleRowOf(x));
  return out;
}
