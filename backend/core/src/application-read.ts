// منصة مقاولون — the quotes on a project, read: the customer's list (D11), one quote with its
// negotiation (D18), and a contractor's offers across every project (D19).
//
// THREE READERS, ONE SHAPE. A quote is shown to its customer on the comparison screen, to
// either party on the negotiation screen, and to its contractor on «عروضي». The row is the
// same row; what differs is WHO may see it, and that is the policy's (`applications_read`:
// the contractor, the project's customer, or a moderator) — every SELECT here runs as the
// caller, so a quote the policy hides is a quote that does not exist to this file.
//
// D11 AND D19 ARE BOTH PAGED, each by its own keyset cursor. D11 read the fifty newest and no
// more (Firebase's `limit(50)`, "a single request collects a handful of applications"), though no
// door caps the quotes on a project: D11-PAGE (rev11's FR14-a) pages it, fifty a page, and a page's
// reader that reduces the list — the count, the hire, the cheapest — reads the whole set or says
// nothing of it. D19 is paged because a contractor's offers across the platform grow forever.

import type { Queryer } from './properties.ts';
import { decodeCursor, decodeOrder, cursorFor, BadCursorError, type OrderKey } from './cursor.ts';
import type { QuoteMaterials, QuoteVat, ApplicationStatus, NegotiationStatus, VisitStatus, ProposedStage, QuotePriceMode, PriceLine } from './application-write.ts';
import { PROPOSED_STAGES_SQL, stagesOf, QUOTE_TERMS_SQL, quoteTermsOf } from './application-write.ts';
import { threadsOf, changesOf, scheduleOf, moderatorChangesOf, moderatorMessagesOf, type QuoteRound, type OfferChange, type ScheduleRow, type ModeratorOfferChange, type ModeratorOfferMessage } from './quote-rounds.ts';
import { cutText } from './text.ts';
import type { RatingTally } from './ratings.ts';

/** What the customer's comparison card and the contractor's «عروضي» tile both need. */
export interface QuoteRow {
  id: string;
  requestId: string;
  contractor: { id: string; name: string; slug: string; imageUrl: string;
                ratingScore: number | null; ratingCount: number;
                /** The contractor's stars as their card shows them (0456): the overall rating of every kind, one
                 *  decimal, and how many ratings it is made of. `{count: 0, avg: null}` with none. The offers page
                 *  draws it on each offer (the owner, 17 Nov 2026: design C). */
                overall: RatingTally;
                /** The order «الأفضل تقييماً» sorts by, the board's own (0456 `rating_fair`: the Bayesian average of
                 *  the overall, so twenty ratings at 4.9 come before five at 5.0); `null` with no rating, which sorts
                 *  after every rated offer. Made of the two public figures above, so it tells nothing they do not. */
                fair: number | null };
  message: string;
  price: number;
  durationDays: number;
  validDays: number;
  materials: QuoteMaterials;
  vat: QuoteVat;
  vatRate: number;
  status: ApplicationStatus;
  negotiation: NegotiationStatus;
  rounds: number;
  /** `proposedByMe` is relative to the CALLER (H5-1d), so a client asks "is this mine to answer"
   *  without knowing its own account id. */
  visit: { at: string | null; status: VisitStatus; proposedBy: string | null; proposedByMe: boolean };
  filedAt: string;
  decidedAt: string | null;
  /** Turned out by the customer's hire of another quote on the project (0479's `lost_to_hire_at`): «لم يُختر», not
   *  refused on its own («مرفوض»). Only ever true on a rejected quote (the column's CHECK). */
  lostToHire: boolean;
  /** Ended by the customer's BLOCK (0525's `closed_by_block_at`): `rejected` too and closed for good, «ملغي», not «مرفوض». Only ever true on a rejected quote no hire turned out (the column's CHECK).
   *  Every reader of a quote carries it: D11, D12, D18, D19 and the moderator's. */
  closedByBlock: boolean;
  /** Ended by a MODERATOR'S CANCEL of the project (0533's `cancelled_by_moderator_at`; the owner, 30 Nov 2026): a waiting offer is `rejected`, the hire stays `approved`, and either way it is «ملغي», never «مرفوض» or «مغلق». Only ever on a rejected or an approved
   *  offer no hire turned out and no block ended (the column's CHECK). False on every reader until a moderator's takedown writes the mark (MC-S2). Every reader of a quote carries it: D11, D12, D18, D19 and the moderator's. */
  cancelledByModerator: boolean;
  /** The staged bid, in order (H5-1a) — what the customer compares besides the price. */
  proposedStages: ProposedStage[];
  /** The contractor's cost breakdown — labour, materials, equipment, other; 0 where nothing was
   *  split. The quote's parties read it, as they read every field here (the owner, 29 Sep). */
  costLabour: number;
  costMaterials: number;
  costEquipment: number;
  costOther: number;
  /** 0501 (the owner, 20 Nov 2026: the offer sheet): how it is priced, its period ('YYYY-MM-DD' or null, both or
   *  neither; `durationDays` is its length when it has one), the contractor's own lines (an older quote's cost_* read as
   *  lines), the price as last sent (the price itself for a quote filed before 0501), and the warranty ('' for none).
   *  The quote's parties read them, as every field here. */
  priceMode: QuotePriceMode;
  startsOn: string | null;
  endsOn: string | null;
  priceLines: PriceLine[];
  filedPrice: number;
  warranty: string;
}

export type { QuoteRound, OfferChange, ScheduleRow } from './quote-rounds.ts';

// THE COST BREAKDOWN IS THE QUOTE'S PARTIES' (the owner, 29 September 2026: the project's
// customer sees it, and nobody else). The four `cost_*` columns go to every reader of this string
// — D11's customer, D18's two parties, D19's contractor — and those readers answer no one else:
// `applications_read` admits the contractor, the project's customer and a moderator, and D11 and
// D18 answer only the project's customer and the quote's parties. The lines were once left out of
// this list (batch 34), and that absence was later written up as "a contractor's cost split is
// their own": a rule the owner was never asked, against the quote form's own promise to the
// contractor («العميل يقارن رقمك برقم غيرك»). `quote-read.db.test.ts` asserts both halves on the
// wire: the parties read the four figures, and a rival with a quote on the same project reads none.
const QUOTE_COLUMNS = `a.id, a.request_id, a.contractor_id, c.name AS contractor_name, c.slug AS contractor_slug,
        c.image_url AS contractor_image, p.rating_score, p.rating_count,
        p.rating_overall, p.rating_overall_count, p.rating_fair,
        a.message, a.price, a.duration_days, a.valid_days, a.materials::text AS materials,
        a.vat::text AS vat, a.vat_rate, a.status::text AS status, a.negotiation::text AS negotiation,
        (SELECT count(*)::int FROM negotiation_rounds nr WHERE nr.application_id = a.id) AS rounds,
        a.visit_at, a.visit_status::text AS visit_status, a.visit_proposed_by,
        coalesce(a.visit_proposed_by = app_account_id(), false) AS visit_mine, a.filed_at, a.decided_at,
        a.lost_to_hire_at IS NOT NULL AS lost_to_hire, a.closed_by_block_at IS NOT NULL AS closed_by_block,
        a.cancelled_by_moderator_at IS NOT NULL AS cancelled_by_moderator,
        ${PROPOSED_STAGES_SQL} AS proposed_stages,
        a.cost_labour, a.cost_materials, a.cost_equipment, a.cost_other, ${QUOTE_TERMS_SQL}`;
const QUOTE_FROM = `FROM applications a
        JOIN accounts c ON c.id = a.contractor_id
        LEFT JOIN contractor_profiles p ON p.account_id = a.contractor_id`;

const iso = (v: unknown): string | null =>
  v === null || v === undefined ? null : new Date(v as string).toISOString();
// `pg` returns numeric as a string, and a contractor with no profile (LEFT JOIN) as null.
const num = (v: unknown): number | null => v === null || v === undefined ? null : Number(v);
const quoteRow = (r: Record<string, unknown>): QuoteRow => ({
  id: String(r.id),
  requestId: String(r.request_id),
  contractor: {
    id: String(r.contractor_id), name: String(r.contractor_name ?? ''),
    slug: String(r.contractor_slug ?? ''), imageUrl: String(r.contractor_image ?? ''),
    ratingScore: r.rating_score === null || r.rating_score === undefined ? null : Number(r.rating_score),
    ratingCount: Number(r.rating_count ?? 0),
    overall: { count: Number(r.rating_overall_count ?? 0), avg: num(r.rating_overall) },
    fair: num(r.rating_fair),
  },
  message: String(r.message ?? ''),
  // `pg` returns numeric as a string; every number here goes through Number (batch 30).
  price: Number(r.price ?? 0),
  durationDays: Number(r.duration_days ?? 0),
  validDays: Number(r.valid_days ?? 0),
  materials: String(r.materials) as QuoteMaterials,
  vat: String(r.vat) as QuoteVat,
  vatRate: Number(r.vat_rate ?? 0),
  status: String(r.status) as ApplicationStatus,
  negotiation: String(r.negotiation) as NegotiationStatus,
  rounds: Number(r.rounds ?? 0),
  visit: { at: iso(r.visit_at), status: String(r.visit_status) as VisitStatus,
           proposedBy: r.visit_proposed_by === null || r.visit_proposed_by === undefined ? null : String(r.visit_proposed_by),
           proposedByMe: r.visit_mine === true },
  filedAt: new Date(r.filed_at as string).toISOString(),
  decidedAt: iso(r.decided_at),
  lostToHire: r.lost_to_hire === true,
  closedByBlock: r.closed_by_block === true,
  cancelledByModerator: r.cancelled_by_moderator === true,
  proposedStages: stagesOf(r.proposed_stages),
  costLabour: Number(r.cost_labour ?? 0),
  costMaterials: Number(r.cost_materials ?? 0),
  costEquipment: Number(r.cost_equipment ?? 0),
  costOther: Number(r.cost_other ?? 0),
  ...quoteTermsOf(r),
});

/** A quote on D11: the row, and its negotiation inline (H5-1d), and (0513) what its contractor did to it outside the talk, in order. */
export interface ListedQuote extends QuoteRow { thread: QuoteRound[]; changes: OfferChange[]; /** 0514: the schedule talk, in order. */ schedule: ScheduleRow[] }

/** D11's page: the largest a caller may ask for, and what the site and the app draw. */
export const QUOTES_PAGE = 50;

/**
 * D11. The quotes on one of the caller's projects, newest first, a page at a time (`limit`, at most fifty), and the
 * cursor for the next page, or `null` after the last. `null` when the project is not the caller's or does not exist —
 * one answer, so this cannot be walked for project ids. A withdrawn quote is still listed: the customer saw it and may
 * have been about to accept it, and the card says «سحب عرضه» rather than the quote vanishing (Firebase's offerWithdrawn).
 *
 * PAGED (D11-PAGE; rev11's FR14-a): it read the fifty newest and no more, though no door caps the quotes on a project
 * (one a contractor), so a customer could neither see nor accept the fifty-first. The cursor names this list in its
 * sort slot, `D11`, and is read before any query: another list's — D19's `filed`, the bare shape five lists mint —
 * throws BadCursorError, which the route answers 400.
 *
 * THE NEGOTIATION COMES WITH IT (H5-1d): the customer answers a counter, or proposes a visit, on
 * the card in the list, so each row carries its rounds — fetched for the whole page in one
 * query, never one per row.
 */
export async function listQuotes(
  tx: Queryer, requestId: string, opts: { cursor?: string | null; limit?: number } = {},
): Promise<{ items: ListedQuote[]; nextCursor: string | null } | null> {
  let after: { key: string | null; id: string } | null = null;
  if (opts.cursor) {
    after = decodeCursor(opts.cursor, 'D11', 'instant');
    if (!after || after.key === null) throw new BadCursorError();
  }
  const limit = Math.min(Math.max(opts.limit ?? QUOTES_PAGE, 1), QUOTES_PAGE);
  const { rows: [own] } = await tx.query(
    'SELECT 1 FROM requests WHERE id = $1 AND customer_id = app_account_id() AND deleted_at IS NULL', [requestId]);
  if (!own) return null;
  const params: unknown[] = [requestId, limit + 1];
  let keyset = '';
  if (after) { params.push(after.key, after.id); keyset = 'AND (a.filed_at, a.id) < ($3::timestamptz, $4::uuid)'; }
  const { rows } = await tx.query(
    `SELECT ${QUOTE_COLUMNS}, a.filed_at::text AS sort_key ${QUOTE_FROM}
      WHERE a.request_id = $1 ${keyset} ORDER BY a.filed_at DESC, a.id DESC LIMIT $2`, params);
  const page = rows.slice(0, limit);
  const threads = await threadsOf(tx, page.map((r) => String(r.id)));
  const changes = await changesOf(tx, page.map((r) => String(r.id)));
  const schedules = await scheduleOf(tx, page.map((r) => String(r.id)));
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({ ...quoteRow(r), thread: threads.get(String(r.id)) ?? [], changes: changes.get(String(r.id)) ?? [], schedule: schedules.get(String(r.id)) ?? [] })),
    nextCursor: rows.length > limit && last ? cursorFor(last, 'D11') : null,
  };
}

/**
 * The approved quote on one of the caller's projects, with its negotiation, or `null` — none approved, or not the
 * caller's project. The plan's first draft is seeded from it; it was looked for in D11's first page, which a quote
 * approved past the fiftieth is not on (D11-PAGE). At most one: `applications_one_approved` (0040).
 */
export async function approvedQuote(tx: Queryer, requestId: string): Promise<ListedQuote | null> {
  const { rows: [own] } = await tx.query(
    'SELECT 1 FROM requests WHERE id = $1 AND customer_id = app_account_id() AND deleted_at IS NULL', [requestId]);
  if (!own) return null;
  const { rows: [r] } = await tx.query(
    `SELECT ${QUOTE_COLUMNS} ${QUOTE_FROM} WHERE a.request_id = $1 AND a.status = 'approved'`, [requestId]);
  if (!r) return null;
  const threads = await threadsOf(tx, [String(r.id)]);
  const changes = await changesOf(tx, [String(r.id)]);
  const schedule = await scheduleOf(tx, [String(r.id)]);
  return { ...quoteRow(r), thread: threads.get(String(r.id)) ?? [], changes: changes.get(String(r.id)) ?? [], schedule: schedule.get(String(r.id)) ?? [] };
}

/**
 * D18. One quote with its negotiation, to either party. The policy decides who is a party; a
 * row it hides is `null`, the same as a quote that is not on this project or does not exist.
 */
export async function quoteWithRounds(
  tx: Queryer, requestId: string, applicationId: string,
): Promise<{ quote: QuoteRow; rounds: QuoteRound[]; changes: OfferChange[]; schedule: ScheduleRow[] } | null> {
  const { rows: [r] } = await tx.query(
    `SELECT ${QUOTE_COLUMNS} ${QUOTE_FROM} WHERE a.id = $1 AND a.request_id = $2`, [applicationId, requestId]);
  if (!r) return null;
  return {
    quote: quoteRow(r), rounds: (await threadsOf(tx, [applicationId])).get(applicationId) ?? [],
    changes: (await changesOf(tx, [applicationId])).get(applicationId) ?? [],
    schedule: (await scheduleOf(tx, [applicationId])).get(applicationId) ?? [],
  };
}

/**
 * THE STEPS OF EACH OFFER of a page, for «عروضي»'s answer (0513, offrw B4a): every item given what its contractor did to it outside the price talk, in order, in ONE query for
 * the page ([changesOf]). D11, D12 and D18 carry `changes` inside their readers (`quote-read.db.test.ts` holds core and the route to one shape); «عروضي»'s is composed by the ROUTE
 * beside `myOffers`, because the site's tests fake core's statements by their text and COUNT them (`myOffersList.test.ts` holds that page to its list and its rounds), so a statement
 * `myOffers` did not make before would be a change to what the site's in-process page costs, decided by the batch that gives the site its path (B2+B5), not by this one.
 */
export async function withChanges<T extends { id: string }>(tx: Queryer, items: T[]): Promise<(T & { changes: OfferChange[] })[]> {
  const changes = await changesOf(tx, items.map((x) => x.id));
  return items.map((x) => ({ ...x, changes: changes.get(x.id) ?? [] }));
}

/**
 * THE SCHEDULE TALK OF EACH OFFER of a page, for «عروضي»'s answer (0514, offrw B4b): composed by the ROUTE beside `myOffers` and `withChanges`, for the reason `withChanges`
 * gives (the site's pins on what its in-process page costs). D11, D12 and D18 carry `schedule` inside their readers. One query for the page, by the table's key.
 */
export async function withSchedule<T extends { id: string }>(tx: Queryer, items: T[]): Promise<(T & { schedule: ScheduleRow[] })[]> {
  const schedule = await scheduleOf(tx, items.map((x) => x.id));
  return items.map((x) => ({ ...x, schedule: schedule.get(x.id) ?? [] }));
}

/**
 * HOW MANY OFFERS WAIT for the customer's decision on each of the projects in [requestIds] (0513, case 1.4): the offers still `pending` on each, one grouped query for the
 * page. The owner's card says «N عروض بانتظار قرارك» from it; `applicationsCount` counts every quote ever filed, withdrawn and refused ones too, and 0510 keeps a refused one
 * for good, so that number only grows. COUNTED, not kept in a column: a counter on the project's row written by a trigger on the offers' status is a 40P01 against every door
 * that takes the project first (a withdrawal and an account's deletion hold only the quote: 0513's header, docs/LESSONS.md). A project with none waiting is 0; one the caller does
 * not own reads 0 too (row security hides its offers).
 *
 * THIS FUNCTION DOES NOT KNOW WHICH PROJECTS ARE OPEN, AND MUST NOT ASK (the re-check's R-1). The owner's card says nothing is waiting on a project that is CLOSED (its offers cannot
 * be decided: `application_decide` answers `not_open`) or taken down, and the ROUTES that call this hold each project's status already, so they pass only the open ones
 * (`x.status === 'open'`, D9 and D10), and a reopened project counts again. The same rule as a `JOIN requests r … r.status = 'open'` in this statement was measured and is a
 * regression: as the app's role the plan then DRIVES FROM `requests`, reads every open project on the board (3,050 on the fixture) and runs the applications policy once per
 * row: 29-33 ms and 47-62k buffers a page, against the figures below, and it grows with the board, not the page.
 *
 * THE PLAN IS MEASURED, NOT ASSUMED: as the app's role (row security on) a 50-project page with 200 pending offers each, 60,000 offers in the table, reads
 * `applications_request_id_contractor_id_key` through a Bitmap Heap Scan and filters the status on the heap: 6.4-9.0 ms, 482-483 buffers (re-run at the R-1 fix head: `offrw-plan/b4fix/probe-P2-at-head.out`; the owner's plan, with no row security,
 * is an Index Only Scan on `applications_for_request (request_id, status, …)`: 1.7 ms). Bounded by the page (at most 50 projects, one statement) and measured, and not worth a
 * maintained counter's deadlock; if a page ever needs better, the fix is an index the app's plan can use under row security, not a column.
 *
 * A FUNCTION OF ITS OWN, composed by the owner's two routes (D9, D10) beside their readers, and not a column in the readers' statement: the site's tests fake core's statements by
 * their text, and one of them holds a taken-down project's read to «no `FROM applications` statement» (`takenDownRead.test.ts`, the review's R10), so the owner's reads stay
 * the statements they were, and a project a takedown hid is not asked at all. The site adopts it beside them with its «مشاريعي» (B2+B5), and with the same filter.
 */
export async function pendingOffersOf(tx: Queryer, requestIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(requestIds.map((id) => [id, 0]));
  if (requestIds.length === 0) return out;
  const { rows } = await tx.query(
    `SELECT request_id, count(*)::int AS n FROM applications
      WHERE request_id = ANY($1::uuid[]) AND status = 'pending' GROUP BY request_id`, [requestIds]);
  for (const r of rows) out.set(String(r.request_id), Number(r.n));
  return out;
}

/**
 * A moderator's read of ONE offer's whole path (0513, case 4.1): the offer, its rounds, and every step its contractor took outside the
 * talk, each with what it was before (a details row's `before`, so every message the offer ever carried is read), opened from the report
 * card of an offer. Offers have no takedown (`report_targets` 'offer' has no hide columns, 0120), so this READS and a moderator acts on
 * the account: it promises nothing more.
 *
 * `null` for a caller who is not an elevated moderator, and for an offer that is not there: the route's guard answers a non-moderator
 * before this is reached (403, as every /admin read), and this asks again, because the policies that let it read the offer are the
 * offer's PARTIES' as much as a moderator's, and a party who called this route would otherwise read the offer through it.
 */
export interface ModeratorOffer {
  quote: QuoteRow;
  rounds: QuoteRound[];
  changes: ModeratorOfferChange[];
  /** 0514: the offer's schedule talk, in order (a moderator reads it as the parties do). */
  schedule: ScheduleRow[];
  /** Every message the contractor wrote through «تحديث التفاصيل», in order (0513's offer_message_log). */
  messages: ModeratorOfferMessage[];
  request: { id: string; slug: string; status: string; deleted: boolean; customerId: string; customerName: string };
}
export async function moderatorOffer(tx: Queryer, applicationId: string): Promise<ModeratorOffer | null> {
  const { rows: [m] } = await tx.query('SELECT app_is_moderator() AS m');
  if (m?.m !== true) return null;
  const { rows: [r] } = await tx.query(
    `SELECT ${QUOTE_COLUMNS}, q.slug AS request_slug, q.status::text AS request_status, q.deleted_at IS NOT NULL AS request_deleted,
            q.customer_id, cu.name AS customer_name
       ${QUOTE_FROM}
       JOIN requests q ON q.id = a.request_id
       JOIN accounts cu ON cu.id = q.customer_id
      WHERE a.id = $1`, [applicationId]);
  if (!r) return null;
  return {
    quote: quoteRow(r),
    rounds: (await threadsOf(tx, [applicationId])).get(applicationId) ?? [],
    changes: await moderatorChangesOf(tx, applicationId),
    schedule: (await scheduleOf(tx, [applicationId])).get(applicationId) ?? [],
    messages: await moderatorMessagesOf(tx, applicationId),
    request: { id: String(r.request_id), slug: String(r.request_slug), status: String(r.request_status), deleted: r.request_deleted === true,
               customerId: String(r.customer_id), customerName: String(r.customer_name ?? '') },
  };
}

/** The project a contractor's offer sits on, as «عروضي» shows it — or `null` when the
 *  project is no longer one the caller may see (withdrawn, or its customer gone). The offer
 *  is the CONTRACTOR's row and stays listed either way; Firebase showed an orphaned offer
 *  the same way, since a collection-group query does not know its parent is gone. */
export interface MyOffer extends QuoteRow {
  /** `details` is the project's description, public (0316), cut to 200 characters for the tile. */
  request: { id: string; slug: string; details: string; status: string; cityId: number | null } | null;
  /** Which of «عروضي»'s seven partitioning chips the offer is under ([MY_OFFER_CHIPS]), from its project's state too. */
  chip: MyOfferChip | null;
  /** The negotiation inline, as D11 carries it (the owner, 18 Nov 2026: what the customer did — a new price, a visit — is
   *  on the offer's card in «عروضي», not only on its own page). Read for the whole page in ONE query ([threadsOf]). */
  thread: QuoteRound[];
}

/**
 * «عروضي»'s chips (the owner, 16 Nov 2026, first-hand: «add a lof of filters like all, open, closed , acccepted , done ,
 * there should be all the filters , open the ones that the still under reive and the project is still open , not
 * accepted the ones that are rejected or they are not accpeted and the peorject user pick another  contractor , active
 * the ones that under review , accepted and they are the most important ones …»), and their names and their seventh
 * (the owner, 17 Nov 2026, first-hand: «1-the user applies and the contractor did not pick any so the offer should be
 * active only 2-… accepted and going 3-… accepted and completed 4-… refused check more cases …», then, of the nine cases
 * and seven names put to them, «go on and do your picks»). Each is a predicate on the offer and on its project AS THE
 * CALLER SEES IT: `r` is LEFT JOINed under `requests_board`, so it is NULL for a project deleted, held for review or
 * taken down, or whose customer is gone. The eight below ([MY_OFFER_CHIPS]) PARTITION the offers, each offer in exactly
 * one, so their counts add up to `all`'s (the eighth, «لم يُختر», the owner's own word for it on 17 Nov 2026: «refused or
 * better status (not picked)», built on «go on»):
 *
 *  - `open`        «نشط»: waiting for the customer, on a project still open: the customer can still accept it, and
 *                  price talks and a visit leave it here;
 *  - `accepted`    «مقبول - جارٍ»: the customer accepted it, and the work is going: the project in sight, neither
 *                  finished nor cancelled;
 *  - `done`        «مقبول - مكتمل»: accepted, on a project finished (`completed`);
 *  - `notPicked`   «لم يُختر»: the customer hired another contractor, which turns out every waiting rival in the same
 *                  breath (`trg_application_approval`, which marks it so since 0479: `lost_to_hire_at`);
 *  - `notAccepted` «مرفوض»: turned down on its own, by the customer's «رفض» (or, loaded from Firebase, which never said
 *                  why); never one the customer's BLOCK ended (0525: that is «ملغي») nor one a moderator's cancel of the project ended (0533: «ملغي» too);
 *  - `withdrawn`   «مسحوب»: the contractor took it back, closed for good on its project (0510: never sent again);
 *  - `cancelled`   «ملغي»: ended by the customer's BLOCK (0525, `closed_by_block_at`: a rejected offer too, which no other chip holds), or by a MODERATOR'S CANCEL of the project (0533, `cancelled_by_moderator_at`: a waiting offer is `rejected` and the hire stays
 *                  `approved`, on a project that is hidden, so neither is in sight and neither is «مغلق»), or accepted, then the customer cancelled the project. A hired project is `closed` by its
 *                  cancel alone (`request_cancel`, 0390): the customer's own close refuses one in progress
 *                  (`request_set_open`), and a leaving customer's closes only their open ones (0428);
 *  - `closed`      «مغلق»: still waiting, on a project no longer open (closed by the customer, taken down, gone), so
 *                  nobody will decide it; or accepted, on a project out of the caller's sight now (deleted, taken
 *                  down, its customer gone), whose end nobody can read from here (case 9 as put to the owner: «the
 *                  project is gone … → «مغلق»»).
 *
 * The wire names are the ones older builds already send and read: `open` is this build's «نشط»; `active` is an older
 * build's «نشطة», `open` and `accepted` together, still a filter and a count so its chip lists what it listed, and
 * never an offer's own chip. An older build reads `cancelled`, a name it does not know, by the offer's status: accepted;
 * and `notPicked` (0479) by its status too: rejected, so «مرفوض» on its card and under «الكل», while its «مرفوض» chip,
 * asking for `notAccepted`, lists the ones refused on their own. `all` is every offer.
 */
export const MY_OFFER_FILTERS = ['all', 'active', 'open', 'accepted', 'done', 'notPicked', 'notAccepted', 'withdrawn', 'cancelled', 'closed'] as const;
export type MyOfferFilter = typeof MY_OFFER_FILTERS[number];

const OPEN_SQL = `(a.status = 'pending' AND r.status = 'open')`;
/** In sight (`r.id IS NOT NULL`), neither finished nor cancelled. One out of sight is `closed`'s second half. An offer a MODERATOR'S cancel marked (0533) is never here, nor in `done`: its project is hidden (the
 *  project CHECK keeps a marked project hidden), so `r` is NULL; a marked offer on a project still in sight is a state no cancel leaves, and no predicate here guards it. */
const ACCEPTED_SQL = `(a.status = 'approved' AND r.id IS NOT NULL AND r.status NOT IN ('completed', 'closed'))`;
/** Each chip's predicate. SQL from this constant only, never from the query string. */
const FILTER_SQL: Readonly<Record<MyOfferFilter, string>> = {
  all: 'true',
  active: `(${OPEN_SQL} OR ${ACCEPTED_SQL})`,
  open: OPEN_SQL,
  accepted: ACCEPTED_SQL,
  done: `(a.status = 'approved' AND r.status = 'completed')`,
  notPicked: `(a.status = 'rejected' AND a.lost_to_hire_at IS NOT NULL)`,
  notAccepted: `(a.status = 'rejected' AND a.lost_to_hire_at IS NULL AND a.closed_by_block_at IS NULL AND a.cancelled_by_moderator_at IS NULL)`,
  withdrawn: `(a.status = 'withdrawn')`,
  cancelled: `((a.status = 'approved' AND r.status = 'closed') OR a.closed_by_block_at IS NOT NULL OR a.cancelled_by_moderator_at IS NOT NULL)`,
  closed: `(((a.status = 'pending' AND r.status IS DISTINCT FROM 'open') OR (a.status = 'approved' AND r.id IS NULL)) AND a.cancelled_by_moderator_at IS NULL)`,
};

/** How many of the caller's offers each chip holds: every offer of theirs, never a page's. */
export type MyOfferCounts = Record<MyOfferFilter, number>;

/** The eight chips that partition the offers, in the order the CASE below asks them: each offer's own chip. */
export const MY_OFFER_CHIPS = ['open', 'accepted', 'done', 'notPicked', 'notAccepted', 'withdrawn', 'cancelled', 'closed'] as const;
export type MyOfferChip = typeof MY_OFFER_CHIPS[number];
/** Each offer's chip, by the same predicates as the chips' lists and counts, so its card's word agrees with both. NULL
 *  only for a state no chip holds, which the partition leaves none of today. */
const CHIP_SQL = `CASE ${MY_OFFER_CHIPS.map((f) => `WHEN ${FILTER_SQL[f]} THEN '${f}'`).join(' ')} END`;

/**
 * «عروضي»'s orders (the owner, 16 Nov 2026: «add sorting too and the default should be the latest»): the newest filed
 * first (the default, and D19's one order until then), the oldest first, and by price, the dearest or the cheapest
 * first. A quote with no price (0, «بدون سعر» on the tile) sorts after every priced one under both price orders, as the
 * boards' price orders place an advert with none: the key is `nullif(a.price, 0)`, its NULLS LAST tail paged like
 * theirs (properties.ts, G1). Every order ends in the id, so two quotes sharing a key never straddle a page wrongly.
 */
export const MY_OFFER_SORTS = ['latest', 'oldest', 'priceHigh', 'priceLow'] as const;
export type MyOfferSort = typeof MY_OFFER_SORTS[number];

/** Each order's name in its cursor's sort slot. `latest` keeps `filed`, the name D19's one order always minted, so a
 *  cursor an older app holds still pages. */
const OFFER_CURSOR: Readonly<Record<MyOfferSort, string>> = {
  latest: 'filed', oldest: 'filedAsc', priceHigh: 'priceHigh', priceLow: 'priceLow',
};
const OFFER_ORDERS: Readonly<Record<string, OrderKey>> = {
  filed: ['instant', 'refused'], filedAsc: ['instant', 'refused'],
  priceHigh: ['number', 'tail'], priceLow: ['number', 'tail'],
};
const PRICE_KEY = 'nullif(a.price, 0)';

/**
 * D19. The caller's own quotes across every project, under one of «عروضي»'s chips ([MY_OFFER_FILTERS]) and in one of
 * its orders ([MY_OFFER_SORTS], newest first unless asked), keyset-paged. Firebase needed a collection-group index for
 * this; here it is one WHERE on the column the policy already restricts to the caller, served by `applications_mine`
 * `(contractor_id, filed_at DESC, id DESC)`: the date orders walk it, forwards or backwards; the price orders take the
 * caller's own rows from its prefix and sort them, so no index is added for them (a contractor's own offers are a
 * short list, and an index would be paid on every quote filed). The project is LEFT JOINed as the caller:
 * `requests_board` hides a project whose customer is no longer live, and a withdrawn one is hidden here, and in both
 * cases the offer still lists with `request: null`. `status`, the one filter D19 had, still narrows as it did.
 *
 * THE FIRST PAGE CARRIES THE CHIPS' COUNTS (`counts`; `null` on every later page): one pass over the caller's own
 * offers, a FILTER per chip, as the chats page's tab counts are one pass over the caller's own threads. Never counted
 * from a page the client holds, so a chip's number covers every offer in it.
 *
 * A cursor this route did not mint, or minted under another order, is `BadCursorError`, which the server answers 400
 * `bad_cursor` — never a first page, never a 500 (cursor.ts says why the uuid check matters).
 */
export async function myOffers(
  tx: Queryer,
  opts: { status?: string; filter?: string; sort?: string; cursor?: string | null; limit?: number } = {},
): Promise<{ items: MyOffer[]; nextCursor: string | null; counts: MyOfferCounts | null }> {
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  // From the closed sets whatever the caller sent: the route's schema is the caller's gate, and this the last before
  // the strings reach SQL.
  const filter: MyOfferFilter = (MY_OFFER_FILTERS as readonly string[]).includes(opts.filter ?? '')
    ? opts.filter as MyOfferFilter : 'all';
  const sort: MyOfferSort = (MY_OFFER_SORTS as readonly string[]).includes(opts.sort ?? '')
    ? opts.sort as MyOfferSort : 'latest';
  const byPrice = sort === 'priceHigh' || sort === 'priceLow';
  let after: { key: string | null; id: string } | null = null;
  if (opts.cursor) {
    after = decodeOrder(opts.cursor, OFFER_CURSOR[sort], OFFER_ORDERS);
    if (!after) throw new BadCursorError();
  }
  const params: unknown[] = [opts.status ?? null, limit + 1];
  const push = (v: unknown): string => { params.push(v); return `$${params.length}`; };
  let keyset = '';
  if (after && !byPrice) {
    // `filed_at` is NOT NULL, so two terms: below the cursor newest first, above it oldest first.
    keyset = `AND (a.filed_at, a.id) ${sort === 'oldest' ? '>' : '<'} (${push(after.key)}::timestamptz, ${push(after.id)}::uuid)`;
  } else if (after && after.key === null) {
    // Already in the no-price tail: only the id moves, in the ORDER BY's direction.
    keyset = `AND ${PRICE_KEY} IS NULL AND a.id < ${push(after.id)}::uuid`;
  } else if (after) {
    const k = push(after.key);
    const i = push(after.id);
    keyset = `AND (${PRICE_KEY} ${sort === 'priceLow' ? '>' : '<'} ${k}::numeric
                   OR (${PRICE_KEY} = ${k}::numeric AND a.id < ${i}::uuid)
                   OR ${PRICE_KEY} IS NULL)`;
  }
  const order = byPrice
    ? `${PRICE_KEY} ${sort === 'priceLow' ? 'ASC' : 'DESC'} NULLS LAST, a.id DESC`
    : sort === 'oldest' ? 'a.filed_at ASC, a.id ASC' : 'a.filed_at DESC, a.id DESC';
  const { rows } = await tx.query(
    `SELECT ${QUOTE_COLUMNS}, ${byPrice ? PRICE_KEY : 'a.filed_at'}::text AS sort_key,
            r.id AS request_id_seen, r.slug AS request_slug,
            r.details AS request_details,
            r.status::text AS request_status, r.city_id AS request_city,
            ${CHIP_SQL} AS chip
       ${QUOTE_FROM}
       LEFT JOIN requests r ON r.id = a.request_id AND r.deleted_at IS NULL
      WHERE a.contractor_id = app_account_id()
        AND ($1::application_status IS NULL OR a.status = $1::application_status)
        AND ${FILTER_SQL[filter]}
        ${keyset}
      ORDER BY ${order} LIMIT $2`, params);
  let counts: MyOfferCounts | null = null;
  if (!opts.cursor) {
    const { rows: [c] } = await tx.query(
      `SELECT ${MY_OFFER_FILTERS.map((f) => `count(*) FILTER (WHERE ${FILTER_SQL[f]})::int AS "${f}"`).join(',\n              ')}
         FROM applications a
         LEFT JOIN requests r ON r.id = a.request_id AND r.deleted_at IS NULL
        WHERE a.contractor_id = app_account_id()`);
    counts = Object.fromEntries(MY_OFFER_FILTERS.map((f) => [f, Number(c?.[f] ?? 0)])) as MyOfferCounts;
  }
  const page = rows.slice(0, limit);
  // The page's negotiations in one query on `UNIQUE (application_id, ordinal)`: at most eight rounds an offer (0262).
  const threads = await threadsOf(tx, page.map((r) => String(r.id)));
  const items: MyOffer[] = page.map((r) => ({
    ...quoteRow(r),
    request: r.request_id_seen === null || r.request_id_seen === undefined ? null : {
      id: String(r.request_id_seen), slug: String(r.request_slug),
      details: cutText(String(r.request_details ?? ''), 200),
      status: String(r.request_status),
      cityId: r.request_city === null || r.request_city === undefined ? null : Number(r.request_city),
    },
    chip: (MY_OFFER_CHIPS as readonly unknown[]).includes(r.chip) ? r.chip as MyOfferChip : null,
    thread: threads.get(String(r.id)) ?? [],
  }));
  const last = page[page.length - 1];
  return { items, nextCursor: rows.length > limit && last ? cursorFor(last, OFFER_CURSOR[sort]) : null, counts };
}
