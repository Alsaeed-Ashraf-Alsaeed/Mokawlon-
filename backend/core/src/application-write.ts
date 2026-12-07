// منصة مقاولون — a contractor files a quote (D13), sees their own (D12), withdraws it (D14).
//
// The other side of `request-write.ts`: a project's customer posts it, and contractors quote.
// `applications` has existed since 0040 and only the ETL has ever written it.
//
// TWO DOORS ALREADY EXISTED AND NEITHER HAD A CALLER — `application_withdraw` and
// `application_requote` — so 0257 is the first thing to reach them, and it closed the oracle
// they carried (42501 for "not yours", 23503 for "no such quote", so a caller could walk uuids).
// Both then answered 23503 `quote_is_yours` to either, and every refusal carries a name because
// the API maps no PostgreSQL error codes and an unhandled raise is a 500. `application_requote`
// no longer exists: the block batch dropped it (nothing in core, the API or the apps ever called it,
// and a refused, withdrawn or block-ended quote stays closed through D13 and the closed-terms
// triggers); `application_withdraw` is D14's door.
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
import { threadsOf, changesOf, scheduleOf, type QuoteRound, type OfferChange, type ScheduleRow } from './quote-rounds.ts';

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
 * `endsOn` (0501) is the milestone's last day, 'YYYY-MM-DD', or null for one of the old shape (days, no date).
 */
export interface ProposedStage {
  stageKey: string; title: string; amount: number; durationDays: number; note: string; endsOn: string | null;
}
export type DraftStage = Pick<ProposedStage, 'stageKey' | 'title'> & Partial<Omit<ProposedStage, 'stageKey' | 'title'>>;

/**
 * A quote's milestones in order as one JSON array — the ONE fragment every reader selects, with `a`
 * the application: D11, D18 and D19 through `QUOTE_COLUMNS`, D12 through `myQuote`. The policy on
 * `proposed_stages` admits exactly the audience `applications_read` does (the contractor, the
 * project's customer, a moderator), so a reader that can see the quote sees its milestones and no
 * one else does. Index-served: `UNIQUE (application_id, ordinal)` leads with the quote.
 */
export const PROPOSED_STAGES_SQL = `(SELECT coalesce(json_agg(json_build_object('stageKey', s.stage_key,
        'title', s.title, 'amount', s.amount, 'durationDays', s.duration_days, 'note', s.note, 'endsOn', s.ends_on)
        ORDER BY s.ordinal), '[]'::json) FROM proposed_stages s WHERE s.application_id = a.id)`;

/** The fragment's value as the shape the routes publish — numbers through Number, as everywhere here. */
export const stagesOf = (v: unknown): ProposedStage[] => (Array.isArray(v) ? v : []).map((s: Record<string, unknown>) => ({
  stageKey: String(s.stageKey ?? ''), title: String(s.title ?? ''), amount: Number(s.amount ?? 0),
  durationDays: Number(s.durationDays ?? 0), note: String(s.note ?? ''),
  endsOn: typeof s.endsOn === 'string' && s.endsOn !== '' ? s.endsOn : null,
}));

/** How an offer is priced (0501): a typed total its lines explain, or the sum of its lines. */
export const QUOTE_PRICE_MODES = ['total', 'parts'] as const;
export type QuotePriceMode = typeof QUOTE_PRICE_MODES[number];
/** One of the contractor's own price lines (0501): a name and an amount. `legacy: true` (0513, case 2.7) marks a line READ from the old four-way
 *  cost_* columns of an offer that has no line rows: a client draws it read only and sends nothing for it (there is no such line to name or to
 *  re-split, so a sheet that sent one would loop on `lines_changed` for ever). A real line carries no flag. */
export interface PriceLine { label: string; amount: number; legacy?: true }

/**
 * A quote's price lines in order (0501), selected beside the milestones by every reader. The table's policy is the
 * quote's own audience (the contractor, the project's customer, a moderator), as the milestones' is.
 * Index-served: the primary key (application_id, ordinal).
 */
export const PRICE_LINES_SQL = `(SELECT coalesce(json_agg(json_build_object('label', l.label, 'amount', l.amount)
        ORDER BY l.ordinal), '[]'::json) FROM quote_price_lines l WHERE l.application_id = a.id)`;

/**
 * The lines as the routes publish them. A quote filed before 0501 has no lines and may carry the old four-way
 * breakdown (cost_*): it is read as lines in the old form's words, so every card draws one shape (plan §3.4). The
 * columns stay, and a send in the new shape writes real lines and zeroes them (0515: a quote is sent once, so only a first send writes them).
 */
export const priceLinesOf = (v: unknown, r: Record<string, unknown>): PriceLine[] => {
  const lines = (Array.isArray(v) ? v : []).map((l: Record<string, unknown>) => ({
    label: String(l.label ?? ''), amount: Number(l.amount ?? 0) }));
  if (lines.length > 0) return lines;
  return ([['المصنعية', r.cost_labour], ['المواد', r.cost_materials], ['المعدات', r.cost_equipment], ['أخرى', r.cost_other]] as const)
    .map(([label, amount]) => ({ label, amount: Number(amount ?? 0), legacy: true as const }))
    .filter((l) => l.amount > 0);
};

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
  // 0501 (the owner, 20 Nov 2026: the offer sheet). EACH OF THESE, LEFT OUT, lands on the column's default in a first send (0515: a quote is sent once,
  // so there is no re-file for a left-out term to keep anything in).
  /** 'total' (a typed price, explained by its lines) or 'parts' (the price is the sum of the lines). */
  priceMode?: QuotePriceMode;
  /** The period, 'YYYY-MM-DD' Riyadh days, both or neither; null clears it (the period follows a site visit). */
  startsOn?: string | null;
  endsOn?: string | null;
  /** The contractor's price lines as they now stand, in order, replaced whole; [] clears them. */
  priceLines?: PriceLine[];
  /** One line, at most 120 characters; '' for none (the owner, 21 Nov 2026). */
  warranty?: string;
}

export type Refusal =
  | 'unknown_request' | 'not_open' | 'own_project' | 'already_approved' | 'not_picked' | 'already_agreed' | 'stages_mismatch'
  // 0510 (the owner, 23 Nov 2026): a quote the customer refused, or its contractor withdrew, is closed for good on its project.
  | 'quote_refused' | 'quote_withdrawn'
  // 0525 (the block batch; the owner, 27 and 28 Nov 2026): an offer the customer's block ended is closed for good, and says so (`quote_blocked`) where the refused one says `quote_refused`.
  | 'quote_blocked'
  // 0526 (the block batch, rule 1): a block between the pair takes no NEW offer, said by the gate (`trg_applications_gate`) at the insert: the customer blocked the contractor (`apply_blocked`), or the contractor
  // blocked the customer (`apply_i_blocked`). Facts of the PAIR: an unblock lifts them, where `quote_blocked` (a fact of the offer) stays.
  | 'apply_blocked' | 'apply_i_blocked'
  // 0515 (the owner, 23 Nov 2026: «the offer should be done once»): a quote is SENT once; a second send of a pending one is `already_sent` (the route's `quote_sent_once`).
  | 'already_sent'
  | 'not_a_contractor'
  | 'duplicate_stage' | 'too_many_stages'
  // 0501: an edit that moves a price, a line's amount or a milestone's amount while a price round waits for an answer.
  | 'round_open'
  // 0501: the price lines' door.
  | 'too_many_lines' | 'line_unnamed' | 'line_amount'
  // 0501: the period's CHECKs on applications, by their names.
  | 'period_incomplete' | 'period_backwards' | 'period_too_long' | 'warranty_too_long'
  // 0501: quote_terms_check, by its constraint names.
  | 'lines_required' | 'lines_mismatch' | 'total_required' | 'start_in_past' | 'start_too_far'
  | 'stages_undated' | 'period_required' | 'stage_unpriced' | 'stage_outside_period' | 'stage_same_end';

/**
 * 0501: what a save's terms answer when they break a rule, by the constraint that says so — the period's CHECKs on
 * `applications`, and quote_terms_check's names — so each reaches its client as its own code and sentence, never a 500.
 * A name not here is not a refusal: it is thrown.
 */
export const TERMS_REFUSALS: Readonly<Record<string, Refusal>> = {
  applications_period_both: 'period_incomplete',
  applications_period_order: 'period_backwards',
  applications_period_length: 'period_too_long',
  applications_warranty_length: 'warranty_too_long',
  lines_required: 'lines_required', lines_mismatch: 'lines_mismatch', total_required: 'total_required',
  start_in_past: 'start_in_past', start_too_far: 'start_too_far', stages_undated: 'stages_undated',
  period_required: 'period_required', stage_unpriced: 'stage_unpriced', stage_outside_period: 'stage_outside_period',
  stage_same_end: 'stage_same_end', stages_mismatch: 'stages_mismatch',
};

export type FileOutcome =
  | { outcome: 'filed'; id: string; isNew: boolean; status: string }
  | { outcome: Refusal };

export type WithdrawOutcome = { outcome: 'withdrawn' }
  // 0525: `quote_blocked`: the offer a block ended cannot be withdrawn, and `not_undecided` («لا يُسحب عرض بعد أن قرّر العميل فيه») would say what nobody did.
  | { outcome: 'unknown' | 'not_undecided' | 'too_many_withdrawals' | 'quote_blocked' };

/** 0501's terms after the merge: what the draft sent, else what is stored, else the column's default. */
interface Terms { priceMode: QuotePriceMode; startsOn: string | null; endsOn: string | null; filedPrice: number | null; warranty: string }
// Every default here is the COLUMN's default, so an omitted field and an absent row agree. 0501's five are the merged terms.
const values = (d: QuoteDraft, t: Terms): unknown[] => [
  d.message ?? '', d.price ?? 0, d.durationDays ?? 0, d.validDays ?? 0,
  d.materials ?? 'unspecified', d.vat ?? 'unspecified', d.vatRate ?? 0, d.costLabour ?? 0,
  d.costMaterials ?? 0, d.costEquipment ?? 0, d.costOther ?? 0,
  t.priceMode, t.startsOn, t.endsOn, t.filedPrice, t.warranty,
];

/**
 * D13. SEND a quote, once. (0515, offrw B3; the owner, 23 Nov 2026: «the offer should be done once and the edit should be in the offer card only».)
 * It was ONE route that filed the quote or re-filed the one already there, because that is what the screen was: a contractor opened their offer and saved
 * it. The offer card's own doors now change what a sent offer may change («حدد السعر» for a price or a period it was sent without, «تحديث التفاصيل» for its
 * words, the price talk for a price: 0512 to 0514), so the re-file is GONE: a contractor who has an offer on the project is answered by the state of that
 * offer, whatever the body, and nothing is written.
 *
 * THE ANSWERS, in order, are the quote's own (asked before the project's state, so the answer does not change if the project reopens):
 *   * APPROVED: `already_approved`, the customer hired on those terms;
 *   * a quote ANOTHER WAS PICKED OVER (`lost_to_hire_at`, 0485): `not_picked`, whatever the project's state;
 *   * ENDED BY THE CUSTOMER'S BLOCK (0525, `closed_by_block_at`): `quote_blocked`, asked before the refused one, since a block-ended offer is `rejected` too;
 *   * REFUSED by the customer, or WITHDRAWN by its contractor (0510): `quote_refused`, `quote_withdrawn`: closed for good, and no other quote is sent on the project;
 *   * PENDING: `already_sent` (the route's `quote_sent_once`): the offer is on the project already, and its card is where it is changed.
 * Only a contractor with NO quote on the project reaches the insert, and the project must take quotes (`not_open`); at the insert the gate asks, LAST, whether a block stands between the pair: `apply_blocked`
 * (the customer blocked him) or `apply_i_blocked` (he blocked the customer), 0526, so a closed project answers `not_open` as before. The unique key
 * (request, contractor) is the second layer behind the locks below: a send that meets a quote another wrote in the same instant is `already_sent` too.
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

  // 0512 (H-5, live before it): THE LOCKS COME BEFORE THE READS. A first send is an INSERT, whose BEFORE trigger (0444) read the
  // project FOR SHARE and whose AFTER trigger (0324) UPDATEd it, so two first sends on one project, by two contractors or by one on
  // two devices, each held the share and waited for the other's update: 40P01, a 500. The caller's account FOR SHARE, then the
  // PROJECT FOR UPDATE, before anything is read or written: every send on a project queues behind its row, and the loser reads the
  // winner's committed quote below. A definer does it (quote_send_lock): the app role's own SELECT … FOR UPDATE on another
  // customer's project locks nothing under `requests_own`, so the fix written as a plain query would have done nothing, quietly.
  // The house order: account, project, quote (the quote is only INSERTed here, so it is the third by its key).
  await tx.query('SELECT quote_send_lock($1)', [requestId]);

  // The project, and the three questions the gate would raise on — asked first so each has a
  // name. `deleted_at` is checked here because the gate tests it too and a withdrawn project
  // is not a missing one to anybody but this answer.
  //
  // AND `owner_visible` (0341, the W-8d review's F1): read as the caller, row security's
  // moderator arm admits a project whose customer is deleted or suspended, so an elevated
  // moderator who is a contractor would file on it, or refile an earlier quote, where everyone
  // else is answered unknown_request.
  const { rows: [r] } = await tx.query(
    `SELECT status::text AS status, customer_id, deleted_at, owner_visible
       FROM requests WHERE id = $1`, [requestId]);
  if (!r || r.deleted_at || r.owner_visible !== true) return { outcome: 'unknown_request' };
  if (String(r.customer_id) === await me(tx)) return { outcome: 'own_project' };

  // The caller's quote on this project, read plainly (0515): nothing below writes it, so it is not locked. The project's lock above is what makes the
  // read the truth: a send that waited behind another's reads that one's committed row.
  const { rows: [existing] } = await tx.query(
    `SELECT a.status::text AS status, a.lost_to_hire_at IS NOT NULL AS not_picked, a.closed_by_block_at IS NOT NULL AS closed_by_block
       FROM applications a
      WHERE a.request_id = $1 AND a.contractor_id = app_account_id()`, [requestId]);

  // THE ORDER OF THESE IS LOAD-BEARING, and the first draft had it the other way round.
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
  // can't be modified»), asked before the project's state so the answer is the quote's own and does not change if an un-hire puts
  // the project back to open.
  if (existing?.not_picked === true) return { outcome: 'not_picked' };
  // 0525: A QUOTE THE CUSTOMER'S BLOCK ENDED STAYS CLOSED, and says so (the owner, 28 Nov 2026: a lift restores nothing). It is `rejected` too, so it is asked before the refused one.
  if (existing?.closed_by_block === true) return { outcome: 'quote_blocked' };
  // 0510: A REFUSED OR WITHDRAWN QUOTE STAYS CLOSED (the owner, 23 Nov 2026), asked here for the same reason.
  if (existing?.status === 'rejected') return { outcome: 'quote_refused' };
  if (existing?.status === 'withdrawn') return { outcome: 'quote_withdrawn' };
  // 0515: A PENDING QUOTE IS SENT ALREADY. Nothing is written, nobody is told, and the sheet that sent this (an old build's edit, a second device's, a draft) reads the
  // page: the offer is there.
  if (existing) return { outcome: 'already_sent' };
  if (String(r.status) !== 'open') return { outcome: 'not_open' };

  // THE OFFER AS SENT: what the draft says, else the column's default (0501's `priceMode` 'total', no period, no warranty). The price as sent is the price.
  const price = Number(draft.price ?? 0);
  const terms: Terms = {
    priceMode: draft.priceMode ?? 'total',
    startsOn: draft.startsOn ?? null, endsOn: draft.endsOn ?? null,
    filedPrice: price,
    warranty: draft.warranty ?? '',
  };

  // ONE SAVE: the quote, its price lines and its milestones (H5-1a, 0501). A list a door refuses, and terms that do not
  // agree, roll the quote back with them, so a contractor told «refused» has not filed half an offer.
  await tx.query('SAVEPOINT quote_file');
  try {
    const { rows: [made] } = await tx.query(
      `INSERT INTO applications (request_id, contractor_id, message, price, duration_days,
                                 valid_days, materials, vat, vat_rate, cost_labour,
                                 cost_materials, cost_equipment, cost_other,
                                 price_mode, starts_on, ends_on, filed_price, warranty)
       VALUES ($1, app_account_id(), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
               $13, $14::date, $15::date, $16, app_trim($17))
       RETURNING id, status::text AS status`,
      [requestId, ...values(draft, terms)]);
    const filed = { id: String(made.id), isNew: true, status: String(made.status) };

    // THE PRICE LINES, through their door (0501), the only writer of the table. Left out, there are none.
    if (draft.priceLines !== undefined) {
      const { rows: [ln] } = await tx.query(
        'SELECT outcome FROM quote_price_lines_set($1, $2::jsonb)', [requestId, JSON.stringify(draft.priceLines)]);
      switch (ln?.outcome) {
        case 'set': break;
        case 'too_many_lines': case 'line_unnamed': case 'line_amount':
          await tx.query('ROLLBACK TO SAVEPOINT quote_file');
          return { outcome: ln.outcome };
        // As the milestones' door below: the quote was made a moment ago in this transaction.
        default: throw new Error(`quote_price_lines_set answered '${String(ln?.outcome)}' for a quote just filed`);
      }
    }

    // THE MILESTONES, through the door (0303). Not the only path to the table — the app role can write
    // it directly, and `trg_proposed_stages_offer` is what keeps a customer out — but the one that gives
    // the save its named refusals and its one-save rule. Replaced whole, so a send
    // with none is a lump-sum bid, as every other omitted term lands on its default.
    const { rows: [st] } = await tx.query(
      'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [requestId, JSON.stringify(draft.proposedStages ?? [])]);
    switch (st?.outcome) {
      case 'set': break;
      case 'duplicate_stage': case 'too_many_stages':
        await tx.query('ROLLBACK TO SAVEPOINT quote_file');
        return { outcome: st.outcome };
      // `unknown`, `already_approved` and `not_undecided` cannot answer here: the quote was made a moment ago in
      // this transaction. A door that says otherwise is a defect to surface, not a refusal to dress up.
      default: throw new Error(`quote_stages_set answered '${String(st?.outcome)}' for a quote just filed`);
    }

    // 0501: THE TERMS AGREE, every rule by its name in one place (quote_terms_check), after every write of the save so it
    // reads the whole of it. A new offer's dates and amounts are all new: the start-date rules and the lines' sum are asked.
    // A refusal is mapped in the catch below.
    await tx.query('SELECT quote_terms_check($1, true, true)', [filed.id]);

    // THE CUSTOMER IS TOLD OF THE NEW QUOTE (0307), with its price — inside the savepoint, so a save refused above has told
    // nobody. The new quote's own answer (`customer_told_at`, 0308) holds it to once for ever.
    await tx.query('SELECT quote_filed_tells_customer($1) AS told', [filed.id]);
    await tx.query('RELEASE SAVEPOINT quote_file');
    return { outcome: 'filed', ...filed };
  } catch (err) {
    const e = err as { code?: string; constraint?: string } | null;
    // 0526: the gate's two refusals of a pair that blocks each other: the whole send is rolled back (the quote, its lines, its milestones), nothing is told, and the contractor reads the sentence that names the block.
    if (e?.code === '23514' && (e.constraint === 'apply_blocked' || e.constraint === 'apply_i_blocked')) {
      await tx.query('ROLLBACK TO SAVEPOINT quote_file');
      return { outcome: e.constraint };
    }
    // The second layer behind the project's lock (0515): the quote this send met was written by another in the same instant, which the unique key says by name.
    if (e?.code === '23505' && e.constraint === 'applications_request_id_contractor_id_key') {
      await tx.query('ROLLBACK TO SAVEPOINT quote_file');
      return { outcome: 'already_sent' };
    }
    const refusal = TERMS_REFUSALS[String(e?.constraint ?? '')];
    if (!refusal) throw err;
    await tx.query('ROLLBACK TO SAVEPOINT quote_file');
    return { outcome: refusal };
  }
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
      // 0525: the offer is not undecided because a BLOCK ended it, which is not what «لا يُسحب عرض بعد أن قرّر العميل فيه» says: read after the rollback, as the caller (a party reads the quote).
      case 'quote_undecided': return { outcome: (await closedByBlock(tx, String(existing.id))) ? 'quote_blocked' : 'not_undecided' };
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
  /** 0513: what the contractor did to this offer outside the price talk, in order: «حدد السعر», «تحديث التفاصيل», the re-split. The path merges
   *  these with the rounds by `at`. No ids, no names. */
  changes: OfferChange[];
  /** 0514: the offer's schedule talk, in order («موعد جديد», either side). No ids, no names. */
  schedule: ScheduleRow[];
  filedAt: string;
  decidedAt: string | null;
  /** Turned out by the customer's hire of another quote (0479): «لم يتم اختيار عرضك», not «لم يتم قبول عرضك». */
  lostToHire: boolean;
  /** 0525: ended by the customer's BLOCK (`closed_by_block_at`): `rejected` too, closed for good; «ملغي», not «مرفوض». Only ever true on a rejected quote no hire turned out (the column's CHECK). */
  closedByBlock: boolean;
  /** 0532 (MOD-CANCEL): ended by a MODERATOR'S CANCEL of the project (`cancelled_by_moderator_at`): a waiting offer is `rejected`, the hire stays `approved`; «ملغي» either way. Only ever on a rejected or an approved quote no hire turned out and no block ended (the column's CHECK). */
  cancelledByModerator: boolean;
  proposedStages: ProposedStage[];
  /** 0501: how it is priced, its period ('YYYY-MM-DD' or null, both or neither), its own lines, the price as last
   *  sent (the price itself for a quote filed before 0501) and its warranty ('' for none). */
  priceMode: QuotePriceMode;
  startsOn: string | null;
  endsOn: string | null;
  priceLines: PriceLine[];
  filedPrice: number;
  warranty: string;
}

/**
 * 0501: the offer's new terms, selected beside the rest by every reader of a quote (`a` the application). The dates as
 * text: `pg` would hand a `date` back as a Date at the server's local midnight.
 */
export const QUOTE_TERMS_SQL = `a.price_mode, a.starts_on::text AS starts_on, a.ends_on::text AS ends_on,
        coalesce(a.filed_price, a.price) AS filed_price, a.warranty, ${PRICE_LINES_SQL} AS price_lines`;
/** The same terms as the routes publish them, from a row that selected QUOTE_TERMS_SQL and the four cost_* columns. */
export const quoteTermsOf = (r: Record<string, unknown>): Pick<MyQuote,
  'priceMode' | 'startsOn' | 'endsOn' | 'priceLines' | 'filedPrice' | 'warranty'> => ({
  priceMode: r.price_mode === 'parts' ? 'parts' : 'total',
  startsOn: typeof r.starts_on === 'string' ? r.starts_on : null,
  endsOn: typeof r.ends_on === 'string' ? r.ends_on : null,
  priceLines: priceLinesOf(r.price_lines, r),
  filedPrice: Number(r.filed_price ?? r.price ?? 0),
  warranty: String(r.warranty ?? ''),
});

/** D12. The caller's own quote on one project, or `null` — one answer for "no quote" and
 *  "no project", so this cannot be asked which projects exist. */
export async function myQuote(tx: Queryer, requestId: string): Promise<MyQuote | null> {
  const { rows: [a] } = await tx.query(
    `SELECT a.id, a.request_id, a.message, a.price, a.duration_days, a.valid_days, a.materials,
            a.vat, a.vat_rate, a.cost_labour, a.cost_materials, a.cost_equipment, a.cost_other,
            a.status::text AS status, a.negotiation::text AS negotiation, a.visit_at,
            a.visit_status::text AS visit_status,
            coalesce(a.visit_proposed_by = app_account_id(), false) AS visit_mine,
            a.filed_at, a.decided_at, a.lost_to_hire_at IS NOT NULL AS lost_to_hire, a.closed_by_block_at IS NOT NULL AS closed_by_block,
            a.cancelled_by_moderator_at IS NOT NULL AS cancelled_by_moderator,
            ${PROPOSED_STAGES_SQL} AS proposed_stages, ${QUOTE_TERMS_SQL}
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
    changes: (await changesOf(tx, [String(a.id)])).get(String(a.id)) ?? [],
    schedule: (await scheduleOf(tx, [String(a.id)])).get(String(a.id)) ?? [],
    filedAt: new Date(a.filed_at as string).toISOString(),
    decidedAt: a.decided_at === null || a.decided_at === undefined
      ? null : new Date(a.decided_at as string).toISOString(),
    lostToHire: a.lost_to_hire === true,
    closedByBlock: a.closed_by_block === true,
    cancelledByModerator: a.cancelled_by_moderator === true,
    proposedStages: stagesOf(a.proposed_stages),
    ...quoteTermsOf(a),
  };
}

export type DecideOutcome =
  | { outcome: 'decided'; status: 'approved' | 'rejected' }
  | { outcome: 'unknown' | 'not_open' | 'already_hired' | 'bad_move' | 'blocked' }
  // 0515 (the owner, 23 Nov 2026): the contractor's price or schedule waits for the customer's answer; asked after the project's own questions.
  | { outcome: 'answer_first' }
  // 0521 (offrw B7): the contractor's account is suspended (the owner's Q14a; asked after the project's own questions, before the move), and the offer changed after the page read it
  // (`seenChanges`, LOW-3 of the review of 0515; asked after the move).
  | { outcome: 'contractor_away' | 'offer_moved' };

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
  tx: Queryer, requestId: string, applicationId: string, decision: 'approved' | 'rejected', seenChanges?: number,
): Promise<DecideOutcome> {
  // 0498: a hire opens the pair's chat (application_decide), so it is a contact and asks for Nafath first; turning a quote
  // down never does.
  if (decision === 'approved') await requireNafath(tx);
  const { rows: [pair] } = await tx.query(
    'SELECT 1 FROM applications WHERE id = $1 AND request_id = $2', [applicationId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  await tx.query('SAVEPOINT quote_decide');
  try {
    // 0521: `seenChanges` is how many rows of the offer's steps (offer_changes) the page that sends the hire had read; the door counts them under its locks and refuses
    // `offer_moved` when there are others. NULL, what a caller that sends none gets, is not asked. A refusal (the other decision) is never asked.
    await tx.query('SELECT application_decide($1, $2::application_status, $3::int)', [applicationId, decision, decision === 'approved' ? seenChanges ?? null : null]);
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
      // 0515: the trigger of the hire (applications_answer_first), raised AT the move, so the four questions above come first.
      case 'answer_first': return { outcome: 'answer_first' };
      // 0521: a suspended contractor is not hired (asked after hire_blocked, before the move); the offer's steps moved after the page read them (asked after the move).
      case 'contractor_away': return { outcome: 'contractor_away' };
      case 'offer_moved': return { outcome: 'offer_moved' };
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
   *  re-split to the round's price, saved with it in one write. The contractor's own quote alone. SINCE 0512 THIS IS THE OLD
   *  BODY: an old build sends the whole milestone list, and it is reduced here to `{stageKey, amount}` pairs (stageAmounts), so
   *  a title or a date it carries can never overwrite what the offer holds. */
  proposedStages?: DraftStage[];
  /** 0512: the contractor's new MILESTONE amounts, by key, written inside the round door after it has locked the project and
   *  the quote. Only `amount` is written; a changed key set is `stages_changed`. */
  stageAmounts?: { stageKey: string; amount: number }[];
  /** 0512: the contractor's new PRICE LINE amounts, by place (1-based); a changed set of places is `lines_changed`. An offer
   *  with no line rows (the old cost_* shape) ignores them. */
  lineAmounts?: { ordinal: number; amount: number }[];
  /** 0512: how many rounds the page that sent this had read. When the talk has another number, `talk_moved`: nothing written. */
  seenRounds?: number;
}
export type RoundOutcome =
  | { outcome: 'filed'; negotiation: string }
  | { outcome: 'unknown' | 'not_negotiable' | 'rounds_full' | 'nothing_to_accept' }
  // 0515 (the owner, Q13a): a counter, from either side, waits for the contractor's «حدد السعر» while the offer's price is zero. An answer to a counter filed before is not asked.
  | { outcome: 'price_not_set' }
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
      | 'stages_mismatch' | 'duplicate_stage' | 'too_many_stages' }
  // 0501: a re-split of dated milestones meets the offer's terms (quote_terms_check), by the same names as D13.
  | { outcome: 'stages_undated' | 'period_required' | 'stage_unpriced' | 'stage_outside_period' | 'stage_same_end' }
  // 0512: the amounts a round carried meet the terms too (a parts price's lines add up to the new price); a line's amount is above
  // zero; the milestones or the lines the amounts were written for are no longer the offer's; the page read another talk; and the
  // contractor's account is suspended (the customer's moves wait).
  | { outcome: 'lines_mismatch' | 'lines_required' | 'total_required' | 'line_amount' | 'stages_changed' | 'lines_changed'
      | 'talk_moved' | 'contractor_away' }
  // 0512 (case 7.5): the quote is closed, and which way: refused, withdrawn, lost to another's hire, or hired (it was `not_negotiable`
  // for all four, which the route answered as the generic `not_pending`).
  | { outcome: 'quote_refused' | 'quote_withdrawn' | 'not_picked' | 'already_approved' | 'quote_blocked' };

/** 0501, 0512: the terms a round's amounts can break, by quote_terms_check's names. A round moves no date; it moves the price. */
const ROUND_TERMS = new Set(['stages_undated', 'period_required', 'stage_unpriced', 'stage_outside_period', 'stage_same_end',
  'lines_mismatch', 'lines_required', 'total_required']);
type RoundTermsOutcome = 'stages_undated' | 'period_required' | 'stage_unpriced' | 'stage_outside_period' | 'stage_same_end'
  | 'lines_mismatch' | 'lines_required' | 'total_required';

export async function fileRound(
  tx: Queryer, requestId: string, applicationId: string, draft: RoundDraft,
): Promise<RoundOutcome> {
  // 0498: every round carries a message to the other side (0489), so every round asks for Nafath first.
  await requireNafath(tx);
  const { rows: [pair] } = await tx.query(
    'SELECT 1 FROM applications WHERE id = $1 AND request_id = $2', [applicationId, requestId]);
  if (!pair) return { outcome: 'unknown' };

  // 0512 (H1): THE AMOUNTS GO IN AS ARGUMENTS OF THE DOOR, which locks the project, then the quote, and only then writes them. Until
  // now this function called quote_stages_set FIRST, which locks the quote alone, and the door after it, which locks the project:
  // the opposite order from a hire or a refusal (project, then quote), so a re-split round and a hire met in a cycle and one of
  // them was a 500 (40P01). Nothing here takes a lock any more, and nothing is written before the door.
  //   * A DECLINE carries no number (H2): its price, its days and its lists are dropped before the call, whatever a client sent.
  //   * The old whole-list body (`proposedStages`) is reduced to `{stageKey, amount}` pairs, so it re-splits without overwriting a
  //     title or a date; `stageAmounts` wins when both are sent.
  const declined = draft.kind === 'declined';
  const stageAmounts = declined ? undefined
    : draft.stageAmounts ?? draft.proposedStages?.map((st) => ({ stageKey: st.stageKey, amount: Number(st.amount ?? 0) }));
  const lineAmounts = declined ? undefined : draft.lineAmounts;
  const amountsSent = stageAmounts !== undefined || lineAmounts !== undefined;

  await tx.query('SAVEPOINT quote_round');
  try {
    const { rows: [r] } = await tx.query(
      'SELECT application_round($1, $2::round_kind, $3, $4, $5, $6::jsonb, $7::jsonb, $8::int) AS negotiation',
      [applicationId, draft.kind, declined ? 0 : draft.price ?? 0, declined ? 0 : draft.durationDays ?? 0, draft.note ?? '',
       stageAmounts === undefined ? null : JSON.stringify(stageAmounts), lineAmounts === undefined ? null : JSON.stringify(lineAmounts),
       draft.seenRounds ?? null]);
    // 0501, 0512: a re-split meets the offer's period, one end date each, a price each (§14.4). The round's own door has held the
    // milestones to the round's price (stages_mismatch). Asked after it, as the caller, and only when amounts were sent: a round of
    // text and a price alone changes no list. A parts price's LINES are held to the price the round has just set when this round
    // re-split THE LINES (`lineAmounts`), the third argument. Since 0515 the DOOR holds a contractor's counter and acceptance on a parts
    // price to its lines whether or not the call sent them (lines_mismatch, read after the amounts were written), the rule 0512 left to a
    // later batch once the app sent line amounts, and since 0545 on a total's lines too (the owner, 7 Dec 2026); this call stays for the
    // other terms it asks of a re-split (dates, a price each).
    if (amountsSent) await tx.query('SELECT quote_terms_check($1, false, $2)', [applicationId, lineAmounts !== undefined]);
    await tx.query('RELEASE SAVEPOINT quote_round');
    return { outcome: 'filed', negotiation: String(r.negotiation) };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT quote_round');
    const e = err as { constraint?: string; message?: string } | null;
    if (ROUND_TERMS.has(String(e?.constraint ?? ''))) {
      return { outcome: e!.constraint as RoundTermsOutcome };
    }
    switch (e?.constraint) {
      case 'quote_is_yours': return { outcome: 'unknown' };
      case 'quote_negotiable': return closedBy(tx, applicationId);
      case 'rounds_full': return { outcome: 'rounds_full' };
      case 'price_not_set': return { outcome: 'price_not_set' };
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
      case 'stages_changed': return { outcome: 'stages_changed' };
      case 'lines_changed': return { outcome: 'lines_changed' };
      case 'line_amount': return { outcome: 'line_amount' };
      case 'talk_moved': return { outcome: 'talk_moved' };
      case 'contractor_away': return { outcome: 'contractor_away' };
      case 'accept_carries_no_number':
        // «… the counter's 30000.00 / 0 days is what is accepted» — the door's own figures.
        return { outcome: 'accept_carries_no_number', accepted: (e?.message ?? '').replace(/^.*counter's /, '').replace(/ is what is accepted$/, '') };
      default: throw err;
    }
  }
}

/**
 * 0512 (case 7.5): WHICH WAY THE QUOTE IS CLOSED, TO ITS CONTRACTOR. The door says only that the negotiation closed (`quote_negotiable`);
 * the quote's own state says how, and the contractor is owed the right sentence: hired (`already_approved`), turned out by another's hire
 * (`not_picked`, asked first: such a quote is `rejected` too), ended by the customer's block (`quote_blocked`, 0525: `rejected` too, asked before the refused one), refused (`quote_refused`), withdrawn (`quote_withdrawn`). The same words D13
 * answers for the same states. Read after the rollback, as the caller (a party reads the quote).
 *
 * ONLY THE CONTRACTOR IS ANSWERED BY THEM (the review's MEDIUM-1). D15 is both sides' door, and those four are the CONTRACTOR's sentences
 * («سحبت عرضك…», «قبل العميل عرضك…», «اختار العميل عرضًا آخر…», «رفض العميل هذا العرض…»): said to the customer who just sent a counter on an
 * offer the contractor withdrew they read as «you withdrew your offer». The customer keeps what they read before 0512, `not_negotiable`,
 * which the route answers `not_pending` («لم يعد هذا العرض قيد المراجعة»). Reasons in the customer's own voice would be new codes and
 * sentences in both stacks: a decision for a later batch.
 */
async function closedBy(tx: Queryer, applicationId: string): Promise<RoundOutcome> {
  const { rows: [q] } = await tx.query(
    `SELECT status::text AS status, lost_to_hire_at IS NOT NULL AS lost, closed_by_block_at IS NOT NULL AS blocked, contractor_id = app_account_id() AS mine
       FROM applications WHERE id = $1`, [applicationId]);
  if (!q) return { outcome: 'unknown' };
  if (q.mine !== true) return { outcome: 'not_negotiable' };
  if (q.lost === true) return { outcome: 'not_picked' };
  switch (q.status) {
    case 'approved': return { outcome: 'already_approved' };
    case 'rejected': return { outcome: q.blocked === true ? 'quote_blocked' : 'quote_refused' };
    case 'withdrawn': return { outcome: 'quote_withdrawn' };
    default: return { outcome: 'not_negotiable' };
  }
}

/** 0525: whether the caller's own read of the quote says a BLOCK ended it (`closed_by_block_at`): D14 asks it after `quote_undecided`, as `closedBy` asks the other closed states. */
async function closedByBlock(tx: Queryer, applicationId: string): Promise<boolean> {
  const { rows: [q] } = await tx.query('SELECT closed_by_block_at IS NOT NULL AS blocked FROM applications WHERE id = $1', [applicationId]);
  return q?.blocked === true;
}

// ---------------------------------------------------------------------------------------
// «حدد السعر», «تحديث التفاصيل» and the one re-split of an agreed offer (0513, offrw B4a; the owner, 23 Nov 2026: «the offer should be
// done once and the edit should be in the offer card only»). THREE DOORS OF THE OFFER'S CONTRACTOR, none a round of the price talk. Each
// is one definer that locks the project, then the quote, writes, checks and tells the customer in the one transaction (the route's
// `/applications/me/…`: the quote is the caller's own on the project, so a customer or a stranger has none and is answered
// `unknown`). What core adds is what the plan's §5.5.3 asks: Nafath first (each messages the other side), one savepoint, the names
// mapped to outcomes, and the offer's steps read back for the answer.
// ---------------------------------------------------------------------------------------

/** «حدد السعر»: what a priceless offer, or one with no period, takes after a site visit. Every field optional; the offer's missing dimensions
 *  are ALL set in the one call (the door says which is missing), and a value the offer already has is never changed here. */
export interface OfferPriceDraft {
  price?: number;
  priceMode?: QuotePriceMode;
  /** The lines of a price in parts, or the lines that explain a total. */
  priceLines?: PriceLine[];
  startsOn?: string;
  endsOn?: string;
  /** The milestones as they now stand, replaced whole (D13's shape). A period set on an offer that has milestones needs every one dated. */
  proposedStages?: DraftStage[];
}
/** «تحديث التفاصيل»: the offer's words, never its amounts or its dates. Every field optional, each checked only when it is sent. */
export interface OfferDetailsDraft {
  message?: string;
  warranty?: string;
  /** The offer's whole milestone key set, each with its name. */
  stageTitles?: { stageKey: string; title: string }[];
  /** The offer's whole set of price-line places, each with its name. An offer with no line rows (the old cost_* shape) ignores it. */
  lineLabels?: { ordinal: number; label: string }[];
}
/** The one re-split of an agreed offer's amounts, by key and by place (0512's lists): the sums must be the agreed price afterwards. */
export interface OfferAmountsDraft {
  stageAmounts?: { stageKey: string; amount: number }[];
  lineAmounts?: { ordinal: number; amount: number }[];
}

/** What the three doors refuse by name. The first group is the offer's state (as D13 and D15 say it); the rest are each door's own. */
export type OfferEditRefusal =
  | 'unknown' | 'not_open' | 'blocked' | 'already_approved' | 'quote_refused' | 'quote_withdrawn' | 'not_picked' | 'not_negotiable' | 'quote_blocked'
  | 'already_priced' | 'set_price_required' | 'round_open'
  | 'nothing_changed' | 'details_full' | 'details_limit' | 'message_short' | 'message_long' | 'stage_unnamed' | 'line_unnamed'
  | 'stages_changed' | 'lines_changed'
  | 'not_agreed' | 'nothing_to_resplit' | 'already_resplit' | 'stages_mismatch'
  | 'duplicate_stage' | 'too_many_stages' | 'too_many_lines' | 'line_amount'
  | 'lines_required' | 'lines_mismatch' | 'total_required' | 'start_in_past' | 'start_too_far'
  /** A list in the call is not one the door can read (the milestones' or the parts' names, the milestones sent with a price). The routes' schemas say it first; the website's server code has no route in front. */
  | 'shape'
  | 'period_incomplete' | 'period_backwards' | 'period_too_long' | 'warranty_too_long'
  | 'stages_undated' | 'period_required' | 'stage_unpriced' | 'stage_outside_period' | 'stage_same_end';
export type OfferEditOutcome =
  | { outcome: 'set'; id: string; changes: OfferChange[] }
  | { outcome: OfferEditRefusal };

/** The constraint names the three doors raise, to their outcomes: the terms' (0501's names, one table) and each door's own. */
const OFFER_EDIT_NAMES: Readonly<Record<string, OfferEditRefusal>> = {
  ...TERMS_REFUSALS,
  quote_is_yours: 'unknown', project_open: 'not_open', offer_blocked: 'blocked',
  already_priced: 'already_priced', set_price_required: 'set_price_required', round_open: 'round_open',
  nothing_changed: 'nothing_changed', details_full: 'details_full', details_limit: 'details_limit',
  message_short: 'message_short', message_long: 'message_long', stage_unnamed: 'stage_unnamed', line_unnamed: 'line_unnamed',
  stages_changed: 'stages_changed', lines_changed: 'lines_changed',
  not_agreed: 'not_agreed', nothing_to_resplit: 'nothing_to_resplit', already_resplit: 'already_resplit',
  duplicate_stage: 'duplicate_stage', too_many_stages: 'too_many_stages', too_many_lines: 'too_many_lines', line_amount: 'line_amount',
  period_incomplete: 'period_incomplete',
  // 0515: the lists' own shape (a name past its bound, a place that is not one to twenty, more than twelve milestones, a key that is no string): raised by the doors as `details_shape` and
  // reached in process only, since each route's schema refuses them first; answered by name here so the website's server code is never handed a 500 for them.
  details_shape: 'shape',
  // The ordinal CHECK is unreachable (a details step counts void ones, `priced` stops at two (0513 allowed one, and after 0515 nothing blanks a price or a period again) and
  // `resplit` is once by its row: 20 + 2 + 1 = 23), and if a row loaded outside the doors ever filled the table it is the cap's own answer, never a 500 (the review's MEDIUM-3).
  offer_changes_ordinal_check: 'details_full',
};

/**
 * One savepoint around one of the three doors: the offer is left exactly as it was when the door refuses by a name, whatever it had
 * written before it said so. A closed offer (`quote_negotiable`) is answered by HOW it closed, in the contractor's own words (hired,
 * refused, withdrawn, passed over): the caller of these routes is always the quote's contractor, so `closedBy`'s contractor answers are the
 * right ones (the review of 0512, MEDIUM-1, held them back from the customer, who calls no door here).
 */
async function offerEdit(tx: Queryer, requestId: string, call: string, args: unknown[]): Promise<OfferEditOutcome> {
  // 0498: each of the three tells the customer, so each asks for Nafath first (requireNafath).
  await requireNafath(tx);
  await tx.query('SAVEPOINT offer_edit');
  try {
    const { rows: [r] } = await tx.query(call, args);
    await tx.query('RELEASE SAVEPOINT offer_edit');
    const id = String(r.id);
    return { outcome: 'set', id, changes: (await changesOf(tx, [id])).get(id) ?? [] };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT offer_edit');
    const name = String((err as { constraint?: string } | null)?.constraint ?? '');
    if (name === 'quote_negotiable') {
      const { rows: [q] } = await tx.query(
        'SELECT id FROM applications WHERE request_id = $1 AND contractor_id = app_account_id()', [requestId]);
      if (!q) return { outcome: 'unknown' };
      const closed = await closedBy(tx, String(q.id));
      return { outcome: closed.outcome as OfferEditRefusal };
    }
    const outcome = OFFER_EDIT_NAMES[name];
    if (!outcome) throw err;
    return { outcome };
  }
}

/** «حدد السعر» (the contractor's own offer on the project; D-price). `quote_price_set` does the whole of it. */
export function setOfferPrice(tx: Queryer, requestId: string, draft: OfferPriceDraft): Promise<OfferEditOutcome> {
  return offerEdit(tx, requestId, 'SELECT quote_price_set($1, $2, $3, $4::jsonb, $5::date, $6::date, $7::jsonb) AS id',
    [requestId, draft.price ?? null, draft.priceMode ?? null,
     draft.priceLines === undefined ? null : JSON.stringify(draft.priceLines.map((l) => ({ label: l.label, amount: l.amount }))),
     draft.startsOn ?? null, draft.endsOn ?? null,
     draft.proposedStages === undefined ? null : JSON.stringify(draft.proposedStages)]);
}

/** «تحديث التفاصيل» (D-details). `quote_details_set` does the whole of it. */
export function setOfferDetails(tx: Queryer, requestId: string, draft: OfferDetailsDraft): Promise<OfferEditOutcome> {
  return offerEdit(tx, requestId, 'SELECT quote_details_set($1, $2, $3, $4::jsonb, $5::jsonb) AS id',
    [requestId, draft.message ?? null, draft.warranty ?? null,
     draft.stageTitles === undefined ? null : JSON.stringify(draft.stageTitles),
     draft.lineLabels === undefined ? null : JSON.stringify(draft.lineLabels)]);
}

/** The one re-split of an agreed offer (D-amounts). `quote_amounts_resplit` does the whole of it. */
export function resplitOffer(tx: Queryer, requestId: string, draft: OfferAmountsDraft): Promise<OfferEditOutcome> {
  return offerEdit(tx, requestId, 'SELECT quote_amounts_resplit($1, $2::jsonb, $3::jsonb) AS id',
    [requestId, draft.stageAmounts === undefined ? null : JSON.stringify(draft.stageAmounts),
     draft.lineAmounts === undefined ? null : JSON.stringify(draft.lineAmounts)]);
}

// ---------------------------------------------------------------------------------------
// «موعد جديد» — the schedule talk of an offer (0514, offrw B4b; the owner, 23 Nov 2026: «customer and contractor both can suggest a starting and ending
// time and the other side should approve it»). ONE DOOR, either side's: `application_schedule` does the whole of it (the locks, the rules, the dates, the
// notice). What core adds is what the plan's §14.3 asks: Nafath first (every move writes to the other side, so every move asks, as a round does), one
// savepoint, the door's names mapped to outcomes (no refusal is a 500), and the offer's schedule read back for the answer.
// ---------------------------------------------------------------------------------------
export type ScheduleKind = 'proposed' | 'accepted' | 'refused';
export interface ScheduleDraft {
  kind: ScheduleKind;
  /** A proposal's period (both). An answer sends none: an accept applies the proposal's. */
  startsOn?: string; endsOn?: string;
  /** A contractor's proposal dates every milestone of the offer; a contractor's accept of a customer's proposal carries the fit. Ignored from the customer. */
  stageDates?: { stageKey: string; endsOn: string }[];
  /** A proposal's message (required, at most 280 code points); an answer's note (optional). */
  note?: string;
  /** How many rows the sending page had read; another number under the lock is `schedule_moved`. */
  seenRounds?: number;
}
export type ScheduleRefusal =
  | 'unknown' | 'not_open' | 'blocked' | 'contractor_away'
  | 'schedule_ended' | 'schedule_needs_terms' | 'schedule_moved' | 'schedule_agreed' | 'schedule_not_your_turn' | 'schedule_rounds_full'
  | 'schedule_nothing_waiting' | 'schedule_unchanged' | 'schedule_note_required' | 'note_too_long' | 'schedule_limit'
  | 'period_incomplete' | 'period_backwards' | 'period_too_long' | 'period_too_short' | 'start_in_past' | 'start_too_far' | 'end_in_past'
  | 'stages_undated' | 'stages_changed' | 'stage_outside_period' | 'stage_same_end' | 'period_required'
  /** The call's own shape is not one a door can read (a list of dates that is not one). The route's schema says it first; the website's server code has no route in front. */
  | 'shape';
export type ScheduleOutcome =
  | { outcome: 'set'; id: string; ordinal: number; schedule: ScheduleRow[] }
  | { outcome: ScheduleRefusal };
const SCHEDULE_NAMES: Readonly<Record<string, ScheduleRefusal>> = {
  quote_is_yours: 'unknown', project_open: 'not_open', schedule_blocked: 'blocked', contractor_away: 'contractor_away',
  schedule_ended: 'schedule_ended', schedule_needs_terms: 'schedule_needs_terms', schedule_moved: 'schedule_moved', schedule_agreed: 'schedule_agreed',
  schedule_not_your_turn: 'schedule_not_your_turn', schedule_rounds_full: 'schedule_rounds_full', schedule_nothing_waiting: 'schedule_nothing_waiting',
  schedule_unchanged: 'schedule_unchanged', schedule_note_required: 'schedule_note_required', schedule_note_long: 'note_too_long', schedule_limit: 'schedule_limit',
  period_incomplete: 'period_incomplete', applications_period_order: 'period_backwards', applications_period_length: 'period_too_long',
  period_too_short: 'period_too_short', start_in_past: 'start_in_past', start_too_far: 'start_too_far', end_in_past: 'end_in_past',
  stages_undated: 'stages_undated', stages_changed: 'stages_changed', stage_outside_period: 'stage_outside_period', stage_same_end: 'stage_same_end',
  period_required: 'period_required',
  // Unreachable through the door as written (the shape is checked above them and the key set is the offer's own), and answered by name if a row loaded outside it ever reaches one.
  schedule_shape: 'shape', schedule_required: 'shape',
  // The stored list of milestone dates is bounded (twelve entries, 4,000 bytes): a client's keys can be sixty characters of anything, and a list past the bound is a call
  // the door cannot store, answered by name like any other shape, never a 500 (the review of 0514, NIT-10).
  schedule_rounds_stage_dates_size: 'shape', schedule_rounds_stage_dates: 'shape',
  schedule_rounds_last_is_an_answer: 'schedule_rounds_full', schedule_rounds_ordinal_check: 'schedule_rounds_full',
};
export async function scheduleRound(tx: Queryer, requestId: string, applicationId: string, draft: ScheduleDraft): Promise<ScheduleOutcome> {
  // 0498: every move writes to the other side, so every move asks for Nafath first (the door asks again, at the database).
  await requireNafath(tx);
  const { rows: [pair] } = await tx.query('SELECT 1 FROM applications WHERE id = $1 AND request_id = $2', [applicationId, requestId]);
  if (!pair) return { outcome: 'unknown' };
  await tx.query('SAVEPOINT quote_schedule');
  try {
    const { rows: [r] } = await tx.query(
      'SELECT application_schedule($1, $2, $3::date, $4::date, $5::jsonb, $6, $7::int) AS ordinal',
      [applicationId, draft.kind, draft.startsOn ?? null, draft.endsOn ?? null,
       draft.stageDates === undefined ? null : JSON.stringify(draft.stageDates), draft.note ?? null, draft.seenRounds ?? null]);
    await tx.query('RELEASE SAVEPOINT quote_schedule');
    return { outcome: 'set', id: applicationId, ordinal: Number(r.ordinal), schedule: (await scheduleOf(tx, [applicationId])).get(applicationId) ?? [] };
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT quote_schedule');
    // A day that does not exist (`2026-02-30`) is 22008 (22007 for a text that is no date at all) out of the casts: the route's schema refuses it first over HTTP, and the
    // website's server code has no schema in front, so it is a shape here too (the review of 0514, NIT-9).
    const code = String((err as { code?: string } | null)?.code ?? '');
    if (code === '22007' || code === '22008') return { outcome: 'shape' };
    const outcome = SCHEDULE_NAMES[String((err as { constraint?: string } | null)?.constraint ?? '')];
    if (!outcome) throw err;
    return { outcome };
  }
}

export type VisitMove = 'proposed' | 'confirmed' | 'declined';
export type VisitOutcome =
  | { outcome: 'set'; status: VisitMove }
  | { outcome: 'unknown' | 'quote_not_live' | 'not_in_future' | 'nothing_proposed' | 'own_proposal' }
  // 0521 (offrw B7; the owner: «make sure to handle all the cases around it and the loops»): the project takes no visit now; a block between the two; the caller's own proposal still waits for
  // the other side's answer; a confirmation of a moment that has passed; the four proposals an hour per side.
  | { outcome: 'not_open' | 'blocked' | 'visit_waiting' | 'visit_in_past' | 'visit_limit' }
  // 0521 (case 7.5): the offer is closed, and which way, to ITS CONTRACTOR, as D15 says it (closedBy): refused, withdrawn, passed over, hired. The customer keeps `quote_not_live`.
  | { outcome: 'quote_refused' | 'quote_withdrawn' | 'not_picked' | 'already_approved' | 'quote_blocked' };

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
      case 'visit_quote_live': {
        // 0521 (case 7.5): the contractor is told HOW the offer closed, in D15's own words (closedBy: hired, passed over, refused, withdrawn); the customer, and an offer that is
        // none of those, keep `quote_not_live`. Read after the rollback, as the caller (a party reads the quote).
        const closed = await closedBy(tx, applicationId);
        switch (closed.outcome) {
          case 'quote_refused': case 'quote_withdrawn': case 'not_picked': case 'already_approved': case 'quote_blocked': return { outcome: closed.outcome };
          default: return { outcome: 'quote_not_live' };
        }
      }
      case 'visit_in_future': return { outcome: 'not_in_future' };
      case 'visit_proposed': return { outcome: 'nothing_proposed' };
      case 'visit_answered_by_other': return { outcome: 'own_proposal' };
      case 'project_open': return { outcome: 'not_open' };
      case 'visit_blocked': return { outcome: 'blocked' };
      case 'visit_waiting': return { outcome: 'visit_waiting' };
      case 'visit_in_past': return { outcome: 'visit_in_past' };
      case 'visit_limit': return { outcome: 'visit_limit' };
      default: throw err;
    }
  }
}
