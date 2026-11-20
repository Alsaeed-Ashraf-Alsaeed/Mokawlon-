// منصة مقاولون — a contractor files a quote (D13), sees their own (D12), withdraws it (D14).
//
// The other side of `request-write.ts`: a project's customer posts it, and contractors quote.
// `applications` has existed since 0040 and only the ETL has ever written it.
//
// TWO DOORS ALREADY EXISTED AND NEITHER HAD A CALLER — `application_withdraw` and
// `application_requote` — so 0257 is the first thing to reach them, and it closed the oracle
// they carried (42501 for "not yours", 23503 for "no such quote", so a caller could walk uuids).
// Both now answer 23503 `quote_is_yours` to either, and every refusal carries a name because
// the API maps no PostgreSQL error codes and an unhandled raise is a 500.
//
// WHAT THIS FILE DOES NOT DECIDE, because `trg_applications_gate` decides it and a handler
// cannot get it wrong:
//   * a quote is filed `pending` — a client claiming `approved` is refused;
//   * a contractor cannot quote on their own project;
//   * the project must exist and be `open`, and NOT FOUND is a refusal rather than a pass
//     (the trigger says so in its own comment, and the reason is that a field of an empty
//     record is NULL, so every test below it would have waved the row through).
//
// It asks those first anyway, so the answer has a NAME. `trg_applications_count` maintains
// both `applications_count` and the contractor's quote-response timing, so neither is computed
// here — a second writer of a maintained counter is how two of them disagree.

import type { Queryer } from './properties.ts';
import { requireNafath } from './nafath.ts';
import { threadsOf, type QuoteRound } from './quote-rounds.ts';

// THE COLUMN TYPES ARE THE SCHEMA'S, NOT THIS FILE'S GUESS, and the first draft of this file
// got seven of them wrong: `materials` and `vat` are ENUMS, not free text, and the five
// numerics are NOT NULL DEFAULT 0. Sending `''` to an enum is 22P02 and sending NULL to a
// NOT NULL column is 23502 — each a 500, because the API maps no PostgreSQL error codes.
// `quote-write.db.test.ts` now files a quote with an EMPTY draft and asserts every column
// default, which is the whole class in one call, and reads the enum labels from `pg_enum`
// rather than from here — so a label added in a migration fails a test, not a request.
//
// `unspecified` is a THIRD answer, not a missing one: a contractor who has not said whether
// materials are included is different from one who has said they are not, and the customer's
// screen shows «غير محدد» rather than «غير شامل».
// THE LIFECYCLE ENUMS, in TypeScript, beside the two above — because `mokawlon-c8` added a
// label to `application_status` on a container and watched the only red land in
// `0015_enums.test.mjs`, whose message says to add it to the DART enum; doing so turns the
// suite green while the route's `enum:` list still refuses the label and «عروضي» cannot
// filter by it. These unions are what the pin in `quote-write.db.test.ts` reads, and what the
// routes' `enum:` lists are written FROM, so the label has one place to be added on this side.
// THE ARRAY IS THE ONE DECLARATION: each type is `typeof ARRAY[number]`, and the pin reads the
// array — c8 put a label in the database AND the type, left the array alone, and the pin stayed
// green while every route still refused the label (batch 34's fixes, residual).
export const APPLICATION_STATUSES = ['pending', 'approved', 'rejected', 'withdrawn'] as const;
export type ApplicationStatus = typeof APPLICATION_STATUSES[number];
export const NEGOTIATION_STATUSES = ['none', 'countered', 'agreed', 'declined'] as const;
export type NegotiationStatus = typeof NEGOTIATION_STATUSES[number];
export const VISIT_STATUSES = ['none', 'proposed', 'confirmed', 'declined'] as const;
export type VisitStatus = typeof VISIT_STATUSES[number];
export type QuoteMaterials = 'unspecified' | 'included' | 'excluded';
export type QuoteVat = 'unspecified' | 'included' | 'excluded';

/**
 * One milestone of a staged bid (H5-1a, 0303) — «كم، ومتى، وعلى ماذا» — as D13 takes it and every
 * quote reader answers it. The key is the client's, stable across revisions; the rest defaults.
 */
export interface ProposedStage { stageKey: string; title: string; amount: number; durationDays: number; note: string }
export type DraftStage = Pick<ProposedStage, 'stageKey' | 'title'> & Partial<Omit<ProposedStage, 'stageKey' | 'title'>>;

/**
 * A quote's milestones in order as one JSON array — the ONE fragment every reader selects, with `a`
 * the application: D11, D18 and D19 through `QUOTE_COLUMNS`, D12 through `myQuote`. The policy on
 * `proposed_stages` admits exactly the audience `applications_read` does (the contractor, the
 * project's customer, a moderator), so a reader that can see the quote sees its milestones and no
 * one else does. Index-served: `UNIQUE (application_id, ordinal)` leads with the quote.
 */
export const PROPOSED_STAGES_SQL = `(SELECT coalesce(json_agg(json_build_object('stageKey', s.stage_key,
        'title', s.title, 'amount', s.amount, 'durationDays', s.duration_days, 'note', s.note) ORDER BY s.ordinal),
        '[]'::json) FROM proposed_stages s WHERE s.application_id = a.id)`;

/** The fragment's value as the shape the routes publish — numbers through Number, as everywhere here. */
export const stagesOf = (v: unknown): ProposedStage[] => (Array.isArray(v) ? v : []).map((s: Record<string, unknown>) => ({
  stageKey: String(s.stageKey ?? ''), title: String(s.title ?? ''), amount: Number(s.amount ?? 0),
  durationDays: Number(s.durationDays ?? 0), note: String(s.note ?? ''),
}));

/** What a contractor may send. Anything about the quote's STANDING is the door's. */
export interface QuoteDraft {
  message?: string;
  price?: number;
  durationDays?: number;
  validDays?: number;
  materials?: QuoteMaterials;
  vat?: QuoteVat;
  vatRate?: number;
  costLabour?: number;
  costMaterials?: number;
  costEquipment?: number;
  costOther?: number;
  /** The milestones as they now stand, in order — replaced whole; absent is none, a lump-sum bid. */
  proposedStages?: DraftStage[];
}

export type Refusal =
  | 'unknown_request' | 'not_open' | 'own_project' | 'already_approved' | 'not_picked' | 'already_agreed' | 'stages_mismatch'
  | 'not_a_contractor'
  | 'duplicate_stage' | 'too_many_stages';

export type FileOutcome =
  | { outcome: 'filed'; id: string; isNew: boolean; status: string }
  | { outcome: Refusal };

export type WithdrawOutcome = { outcome: 'withdrawn' }
  | { outcome: 'unknown' | 'not_undecided' | 'too_many_withdrawals' };

const WRITTEN = `message = $2, price = $3, duration_days = $4, valid_days = $5,
                 materials = $6, vat = $7, vat_rate = $8, cost_labour = $9,
                 cost_materials = $10, cost_equipment = $11, cost_other = $12`;
// Every default here is the COLUMN's default, so an omitted field and an absent row agree.
const values = (d: QuoteDraft): unknown[] => [
  d.message ?? '', d.price ?? 0, d.durationDays ?? 0, d.validDays ?? 0,
  d.materials ?? 'unspecified', d.vat ?? 'unspecified', d.vatRate ?? 0, d.costLabour ?? 0,
  d.costMaterials ?? 0, d.costEquipment ?? 0, d.costOther ?? 0,
];

/**
 * D13. File a quote, or re-file the one already there. ONE route, because that is what the
 * screen is: a contractor opens their offer and saves it, whether or not one exists.
 *
 * THE REFILE IS THE PART WITH RULES, and they are the schema's rather than this file's:
 *
 *   * an APPROVED quote is not re-filed. The customer has hired on those terms and an
 *     engagement exists; changing the price afterwards would rewrite what was agreed. It is
 *     refused by name here rather than left to the `applications_hired_terms` trigger, so the
 *     contractor is told why instead of receiving a constraint violation.
 *   * a quote a hire of ANOTHER quote turned out (`lost_to_hire_at`, 0479) is not re-filed at all (0485):
 *     `not_picked`, whatever the project's state;
 *   * a REJECTED or WITHDRAWN quote goes back to `pending` through `application_requote`,
 *     which also clears `decided_at` and `withdrawn_at` — a pending row still carrying
 *     `decided_at` reads as decided to anything that asks (`mokawlon-2f`).
 *   * a PENDING quote is simply updated.
 *
 * WHAT A REFILE KEEPS is as important as what it replaces: `visit_at`, `visit_status`,
 * `visit_proposed_by` and `negotiation` are NOT in `WRITTEN`. A site visit already arranged,
 * and a negotiation already under way, belong to both parties — a contractor correcting their
 * price must not silently cancel a visit the customer agreed to. That is Firebase's
 * `scrubRefilePayload` and it is expressed here by the column list rather than by a scrub.
 */
export async function fileQuote(
  tx: Queryer, requestId: string, draft: QuoteDraft,
): Promise<FileOutcome> {
  // 0498: Nafath first, before anything is read, metered or written (requireNafath).
  await requireNafath(tx);
  // A QUOTE IS A CONTRACTOR'S (rev, H5-0a F2). Nothing asked it: D13 needed only a sign-in, so a
  // customer could file one — and «عروضي» then read them the project's description, which 0305 gave
  // only to contractors and the project's own customer. The description is public since 0316; the
  // rule stays, because a quote is a contractor's. The refusal was named in `Refusal` and never
  // returned. Asked first, about the caller alone, so it says nothing about the project.
  // `trg_applications_gate` refuses the same insert in the database, after its ETL bypass.
  const { rows: [pro] } = await tx.query(
    'SELECT 1 AS ok FROM contractor_profiles WHERE account_id = app_account_id()');
  if (!pro) return { outcome: 'not_a_contractor' };

  // The project, and the three questions the gate would raise on — asked first so each has a
  // name. `deleted_at` is checked here because the gate tests it too and a withdrawn project
  // is not a missing one to anybody but this answer.
  //
  // AND `owner_visible` (0341, the W-8d review's F1): read as the caller, row security's
  // moderator arm admits a project whose customer is deleted or suspended, so an elevated
  // moderator who is a contractor would file on it, or refile an earlier quote, where everyone
  // else is answered unknown_request. Asked here because a refile is an UPDATE, which the gate,
  // BEFORE INSERT only, never sees.
  const { rows: [r] } = await tx.query(
    `SELECT status::text AS status, customer_id, deleted_at, owner_visible
       FROM requests WHERE id = $1`, [requestId]);
  if (!r || r.deleted_at || r.owner_visible !== true) return { outcome: 'unknown_request' };
  if (String(r.customer_id) === await me(tx)) return { outcome: 'own_project' };

  const { rows: [existing] } = await tx.query(
    `SELECT id, status::text AS status, lost_to_hire_at IS NOT NULL AS not_picked, negotiation::text AS negotiation, price
       FROM applications
      WHERE request_id = $1 AND contractor_id = app_account_id() FOR UPDATE`, [requestId]);

  // THE ORDER OF THESE TWO IS LOAD-BEARING, and the first draft had it the other way round.
  // Approving a quote moves the project to `inProgress` (`trg_application_approval`), so a
  // hired contractor's own project is never `open` again — asking "is it open?" first made
  // `already_approved` unreachable, and the contractor who WON the job was told «المشروع
  // مغلق» when they opened their offer. Caught by the test, not by reading: both answers are
  // a 409 `conflict`, so nothing was visibly broken.
  //
  // Asking about the caller's own quote first is also the narrower question: it is about a
  // row that is theirs, where `not_open` is about the project's state and belongs to
  // everyone who has not been hired.
  if (existing?.status === 'approved') return { outcome: 'already_approved' };
  // A QUOTE ANOTHER WAS PICKED OVER STAYS CLOSED (0485; the owner, 18 Nov 2026: «all the other offers should be closed and
  // can't be modified»). Asked before the project's state, as `application_requote` asks it, so the answer is the quote's
  // own and does not change if an un-hire puts the project back to open. A quote refused on its own carries no mark and
  // keeps today's rule: re-filed while the project is open.
  if (existing?.not_picked === true) return { outcome: 'not_picked' };
  if (String(r.status) !== 'open') return { outcome: 'not_open' };
  // AN AGREED PRICE STANDS (0489; the owner, 18 Nov 2026: «till one agrees»): once the two have agreed a price in the talk, an
  // edit that moves it is refused; the message, the days and the rest may still be edited.
  if (existing?.status === 'pending' && existing.negotiation === 'agreed') {
    if (Number(draft.price ?? 0) !== Number(existing.price)) return { outcome: 'already_agreed' };
    // And its milestones keep adding up to it (the owner, 18 Nov 2026: the milestones match the agreed price).
    const sum = (draft.proposedStages ?? []).reduce((t, st) => t + Number(st.amount ?? 0), 0);
    if (sum > 0 && sum !== Number(existing.price)) return { outcome: 'stages_mismatch' };
  }

  // ONE SAVE: the quote and its milestones (H5-1a). A milestone list the door refuses rolls the
  // quote back with it, so a contractor told «refused» has not filed a quote without its schedule.
  await tx.query('SAVEPOINT quote_file');
  let filed: { id: string; isNew: boolean; status: string };
  if (!existing) {
    const { rows: [made] } = await tx.query(
      `INSERT INTO applications (request_id, contractor_id, message, price, duration_days,
                                 valid_days, materials, vat, vat_rate, cost_labour,
                                 cost_materials, cost_equipment, cost_other)
       VALUES ($1, app_account_id(), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, status::text AS status`,
      [requestId, ...values(draft)]);
    filed = { id: String(made.id), isNew: true, status: String(made.status) };
  } else {
    if (existing.status === 'rejected' || existing.status === 'withdrawn') {
      // Back to undecided FIRST, then the new terms — `application_requote` refuses anything
      // that is not rejected or withdrawn, so it is also the check that the row is refilable.
      await tx.query('SELECT application_requote($1)', [existing.id]);
    }
    const { rows: [saved] } = await tx.query(
      `UPDATE applications SET ${WRITTEN} WHERE id = $1 RETURNING status::text AS status`,
      [existing.id, ...values(draft)]);
    filed = { id: String(existing.id), isNew: false, status: String(saved.status) };
  }

  // THE MILESTONES, through the door (0303). Not the only path to the table — the app role can write
  // it directly, and `trg_proposed_stages_offer` is what keeps a customer out — but the one that gives
  // the save its named refusals and its one-save rule. Replaced whole, so a re-file
  // sending none leaves a lump-sum bid, as every other omitted term lands on its default.
  const { rows: [st] } = await tx.query(
    'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [requestId, JSON.stringify(draft.proposedStages ?? [])]);
  switch (st?.outcome) {
    case 'set': break;
    case 'duplicate_stage': case 'too_many_stages':
      await tx.query('ROLLBACK TO SAVEPOINT quote_file');
      return { outcome: st.outcome };
    // `unknown`, `already_approved` and `not_undecided` cannot answer here: the quote was made or
    // made undecided a moment ago in this transaction. A door that says otherwise is a defect to
    // surface, not a refusal to dress up.
    default: throw new Error(`quote_stages_set answered '${String(st?.outcome)}' for a quote just filed`);
  }
  // THE CUSTOMER IS TOLD OF A NEW QUOTE (0307), with its price — inside the savepoint, so a save
  // refused above has told nobody — and, since NOTIFY-ALL B1 (0376; owner, 6 Nov: every action tells
  // everyone it affects), of a re-file: the terms, the milestones, or a rejected or withdrawn quote put
  // back, once per save and once a quarter hour per quote. The phone announced a new quote only; the
  // new quote's own answer (`customer_told_at`, 0308) still holds that one to once for ever.
  // A RE-OFFER AFTER A WITHDRAWAL IS NEW NEWS (0489, phone's audit B9): the customer saw the offer go, so its return is told
  // as an offer, in the first filing's words, and answered isNew. A rejected quote filed again stays an update.
  const reoffered = existing?.status === 'withdrawn';
  if (filed.isNew) await tx.query('SELECT quote_filed_tells_customer($1) AS told', [filed.id]);
  else if (reoffered) await tx.query('SELECT quote_reoffered_tells_customer($1) AS told', [filed.id]);
  else await tx.query('SELECT quote_refiled_tells_customer($1) AS told', [filed.id]);
  if (reoffered) filed = { ...filed, isNew: true };
  await tx.query('RELEASE SAVEPOINT quote_file');
  return { outcome: 'filed', ...filed };
}

/** The caller, once, so the comparison above reads as one question rather than two queries. */
async function me(tx: Queryer): Promise<string> {
  const { rows: [r] } = await tx.query('SELECT app_account_id()::text AS id');
  return String(r?.id ?? '');
}

/**
 * D14. The contractor takes their quote back.
 *
 * `application_withdraw` refuses anything that is not `pending`, which is the rule worth
 * having: an APPROVED quote cannot be withdrawn, because the customer has hired on it and an
 * engagement exists. A rejected one cannot either — there is nothing to take back.
 *
 * The door also tells the project's customer, every time (0307), and so bounds the withdrawals:
 * four an hour and twelve a day per quote (`withdraw_limit`), or withdraw and re-file would fill
 * the customer's inbox one notice per turn.
 */
export async function withdrawQuote(tx: Queryer, requestId: string): Promise<WithdrawOutcome> {
  const { rows: [existing] } = await tx.query(
    `SELECT id FROM applications
      WHERE request_id = $1 AND contractor_id = app_account_id()`, [requestId]);
  // No quote of the caller's on that project answers the same as no project at all — the
  // collapse 0257 made in the door, kept here for the path that never reaches it.
  if (!existing) return { outcome: 'unknown' };

  await tx.query('SAVEPOINT quote_withdraw');
  try {
    await tx.query('SELECT application_withdraw($1)', [existing.id]);
    await tx.query('RELEASE SAVEPOINT quote_withdraw');
    return { outcome: 'withdrawn' };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT quote_withdraw');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'quote_is_yours': return { outcome: 'unknown' };
      case 'quote_undecided': return { outcome: 'not_undecided' };
      case 'withdraw_limit': return { outcome: 'too_many_withdrawals' };
      default: throw err;
    }
  }
}

export interface MyQuote {
  id: string;
  requestId: string;
  message: string;
  price: number;
  durationDays: number;
  validDays: number;
  materials: QuoteMaterials;
  vat: QuoteVat;
  vatRate: number;
  costLabour: number;
  costMaterials: number;
  costEquipment: number;
  costOther: number;
  status: string;
  negotiation: string;
  visitAt: string | null;
  visitStatus: string;
  /** Whether the caller proposed the visit (H5-1d) — theirs to wait on, not to answer. */
  visitProposedByMe: boolean;
  /** The negotiation in order (H5-1d), so the contractor answers a round without a second request. */
  thread: QuoteRound[];
  filedAt: string;
  decidedAt: string | null;
  /** Turned out by the customer's hire of another quote (0479): «لم يتم اختيار عرضك», not «لم يتم قبول عرضك». */
  lostToHire: boolean;
  proposedStages: ProposedStage[];
}

/** D12. The caller's own quote on one project, or `null` — one answer for "no quote" and
 *  "no project", so this cannot be asked which projects exist. */
export async function myQuote(tx: Queryer, requestId: string): Promise<MyQuote | null> {
  const { rows: [a] } = await tx.query(
    `SELECT a.id, a.request_id, a.message, a.price, a.duration_days, a.valid_days, a.materials,
            a.vat, a.vat_rate, a.cost_labour, a.cost_materials, a.cost_equipment, a.cost_other,
            a.status::text AS status, a.negotiation::text AS negotiation, a.visit_at,
            a.visit_status::text AS visit_status,
            coalesce(a.visit_proposed_by = app_account_id(), false) AS visit_mine,
            a.filed_at, a.decided_at, a.lost_to_hire_at IS NOT NULL AS lost_to_hire,
            ${PROPOSED_STAGES_SQL} AS proposed_stages
       FROM applications a
      WHERE a.request_id = $1 AND a.contractor_id = app_account_id()`, [requestId]);
  if (!a) return null;
  // `pg` hands back numeric(12,2) as a STRING, so every one of these goes through Number —
  // a column read straight into the response would serialise as "42000.00" and a client
  // comparing it to a number would be comparing a string.
  const num = (v: unknown) => Number(v ?? 0);
  return {
    id: String(a.id),
    requestId: String(a.request_id),
    message: String(a.message ?? ''),
    price: num(a.price),
    durationDays: num(a.duration_days),
    validDays: num(a.valid_days),
    materials: String(a.materials) as QuoteMaterials,
    vat: String(a.vat) as QuoteVat,
    vatRate: num(a.vat_rate),
    costLabour: num(a.cost_labour),
    costMaterials: num(a.cost_materials),
    costEquipment: num(a.cost_equipment),
    costOther: num(a.cost_other),
    status: String(a.status),
    negotiation: String(a.negotiation),
    visitAt: a.visit_at === null || a.visit_at === undefined
      ? null : new Date(a.visit_at as string).toISOString(),
    visitStatus: String(a.visit_status),
    visitProposedByMe: a.visit_mine === true,
    thread: (await threadsOf(tx, [String(a.id)])).get(String(a.id)) ?? [],
    filedAt: new Date(a.filed_at as string).toISOString(),
    decidedAt: a.decided_at === null || a.decided_at === undefined
      ? null : new Date(a.decided_at as string).toISOString(),
    lostToHire: a.lost_to_hire === true,
    proposedStages: stagesOf(a.proposed_stages),
  };
}

export type DecideOutcome =
  | { outcome: 'decided'; status: 'approved' | 'rejected' }
  | { outcome: 'unknown' | 'not_open' | 'already_hired' | 'bad_move' | 'blocked' };

/**
 * D16. The customer decides a quote. `application_decide` does the whole of it in one
 * transaction — the trigger rejects the rivals, takes the project off the board and writes the
 * engagement and both party rows; the door then tells the winner and every loser in Firebase's
 * words and opens the thread (0259). This function is the switch on its NAMED refusals.
 *
 * THE QUOTE MUST BE ON THE PROJECT IN THE URL. The door is keyed by quote alone and checks
 * that the project is the caller's; a quote of theirs on a DIFFERENT project would decide fine
 * under the wrong URL. So the pair is checked here, and a mismatch is `unknown` — the same
 * answer as a quote that does not exist, so this cannot be used to learn which ids pair up.
 */
export async function decideApplication(
  tx: Queryer, requestId: string, applicationId: string, decision: 'approved' | 'rejected',
): Promise<DecideOutcome> {
  // 0498: a hire opens the pair's chat (application_decide), so it is a contact and asks for Nafath first; turning a quote
  // down never does.
  if (decision === 'approved') await requireNafath(tx);
  const { rows: [pair] } = await tx.query(
    'SELECT 1 FROM applications WHERE id = $1 AND request_id = $2', [applicationId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  await tx.query('SAVEPOINT quote_decide');
  try {
    await tx.query('SELECT application_decide($1, $2::application_status)', [applicationId, decision]);
    await tx.query('RELEASE SAVEPOINT quote_decide');
    return { outcome: 'decided', status: decision };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT quote_decide');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'quote_is_yours': return { outcome: 'unknown' };
      case 'project_open': return { outcome: 'not_open' };
      case 'request_already_hired': return { outcome: 'already_hired' };
      // One of the two blocked the other (0260): the owner chose refusal over a thread-less
      // hire whose notice promised a thread.
      case 'hire_blocked': return { outcome: 'blocked' };
      case 'quote_move': return { outcome: 'bad_move' };
      default: throw err;
    }
  }
}

// ---------------------------------------------------------------------------------------
// D15 / D17 — a round in the negotiation, and a site visit (batch 35, 0262). Both are doors
// whose refusals are named; both check the (quote, project) pair here because the door is
// keyed by quote alone, and a mismatch is `unknown` — the same answer as a missing quote.
// ---------------------------------------------------------------------------------------
export type RoundKind = 'counter' | 'accepted' | 'declined';
export interface RoundDraft {
  kind: RoundKind; price?: number; durationDays?: number; note?: string;
  /** 0489 (the owner, 18 Nov 2026: «modify the milestones prices so they edit then accept»): the contractor's milestones,
   *  re-split to the round's price, saved with it in one write. The contractor's own quote alone (quote_stages_set). */
  proposedStages?: DraftStage[];
}
export type RoundOutcome =
  | { outcome: 'filed'; negotiation: string }
  | { outcome: 'unknown' | 'not_negotiable' | 'rounds_full' | 'nothing_to_accept' }
  // 0356: a counter is filed in its maker's turn; the side whose counter is the latest round waits.
  | { outcome: 'not_your_turn' }
  // 0356 (rev11's FR17 T-b): a decline answers the other side's latest counter, and the latest round is none.
  | { outcome: 'nothing_to_decline' }
  // 0263: an acceptance carries no number of its own — one that differs from the counter it
  // answers is refused, not recorded and not dropped. `accepted` names what would have been.
  | { outcome: 'accept_carries_no_number'; accepted: string }
  // 0489: the project takes no offers now; a block between the two; the talk ended at an agreement; a new price above zero,
  // not the one on the table, and with a message; a message too long; a staged offer whose milestones do not add up to the
  // price; and the milestones' own refusals when they come with the round.
  | { outcome: 'not_open' | 'blocked' | 'already_agreed' | 'price_required' | 'same_price' | 'note_required' | 'note_too_long'
      | 'stages_mismatch' | 'duplicate_stage' | 'too_many_stages' };

export async function fileRound(
  tx: Queryer, requestId: string, applicationId: string, draft: RoundDraft,
): Promise<RoundOutcome> {
  // 0498: every round carries a message to the other side (0489), so every round asks for Nafath first.
  await requireNafath(tx);
  const { rows: [pair] } = await tx.query(
    'SELECT 1 FROM applications WHERE id = $1 AND request_id = $2', [applicationId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  await tx.query('SAVEPOINT quote_round');
  try {
    // 0489: the re-split milestones FIRST, in the round's savepoint, so the round's sum check reads them and a refused round
    // takes them back with it. A caller with no quote of their own on the project (the customer) is `unknown`.
    if (draft.proposedStages !== undefined) {
      const { rows: [st] } = await tx.query(
        'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [requestId, JSON.stringify(draft.proposedStages)]);
      if (st?.outcome !== 'set') {
        await tx.query('ROLLBACK TO SAVEPOINT quote_round');
        switch (st?.outcome) {
          case 'duplicate_stage': case 'too_many_stages': return { outcome: st.outcome };
          case 'already_approved': case 'not_undecided': return { outcome: 'not_negotiable' };
          default: return { outcome: 'unknown' };
        }
      }
    }
    const { rows: [r] } = await tx.query(
      'SELECT application_round($1, $2::round_kind, $3, $4, $5) AS negotiation',
      [applicationId, draft.kind, draft.price ?? 0, draft.durationDays ?? 0, draft.note ?? '']);
    await tx.query('RELEASE SAVEPOINT quote_round');
    return { outcome: 'filed', negotiation: String(r.negotiation) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT quote_round');
    const e = err as { constraint?: string; message?: string } | null;
    switch (e?.constraint) {
      case 'quote_is_yours': return { outcome: 'unknown' };
      case 'quote_negotiable': return { outcome: 'not_negotiable' };
      case 'rounds_full': return { outcome: 'rounds_full' };
      case 'round_turn': return { outcome: 'not_your_turn' };
      case 'accept_answers_counter': return { outcome: 'nothing_to_accept' };
      case 'decline_answers_counter': return { outcome: 'nothing_to_decline' };
      case 'project_open': return { outcome: 'not_open' };
      case 'round_blocked': return { outcome: 'blocked' };
      case 'round_agreed': return { outcome: 'already_agreed' };
      case 'round_needs_price': return { outcome: 'price_required' };
      case 'same_price': return { outcome: 'same_price' };
      case 'round_needs_note': return { outcome: 'note_required' };
      case 'round_note_long': return { outcome: 'note_too_long' };
      case 'stages_mismatch': return { outcome: 'stages_mismatch' };
      case 'accept_carries_no_number':
        // «… the counter's 30000.00 / 0 days is what is accepted» — the door's own figures.
        return { outcome: 'accept_carries_no_number', accepted: (e?.message ?? '').replace(/^.*counter's /, '').replace(/ is what is accepted$/, '') };
      default: throw err;
    }
  }
}

export type VisitMove = 'proposed' | 'confirmed' | 'declined';
export type VisitOutcome =
  | { outcome: 'set'; status: VisitMove }
  | { outcome: 'unknown' | 'quote_not_live' | 'not_in_future' | 'nothing_proposed' | 'own_proposal' };

/** D17. Propose a visit (either side, `visitAt` required), or confirm/decline the other side's
 *  open proposal (`visitAt` ignored — the moment is the proposal's). */
export async function setVisit(
  tx: Queryer, requestId: string, applicationId: string, move: VisitMove, visitAt?: string | null,
): Promise<VisitOutcome> {
  // 0498: proposing or confirming a site visit is a contact and asks for Nafath first; declining one never does.
  if (move !== 'declined') await requireNafath(tx);
  const { rows: [pair] } = await tx.query(
    'SELECT 1 FROM applications WHERE id = $1 AND request_id = $2', [applicationId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  await tx.query('SAVEPOINT quote_visit');
  try {
    await tx.query('SELECT application_visit($1, $2::visit_status, $3::timestamptz)',
      [applicationId, move, move === 'proposed' ? (visitAt ?? null) : null]);
    await tx.query('RELEASE SAVEPOINT quote_visit');
    return { outcome: 'set', status: move };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT quote_visit');
    const e = err as { constraint?: string } | null;
    switch (e?.constraint) {
      case 'quote_is_yours': return { outcome: 'unknown' };
      case 'visit_quote_live': return { outcome: 'quote_not_live' };
      case 'visit_in_future': return { outcome: 'not_in_future' };
      case 'visit_proposed': return { outcome: 'nothing_proposed' };
      case 'visit_answered_by_other': return { outcome: 'own_proposal' };
      default: throw err;
    }
  }
}
