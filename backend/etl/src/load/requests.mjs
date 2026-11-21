// منصة مقاولون — askedServices → requests, and the applications under them.
//
// The two are one loader because the source nests them: an application lives
// at `users/{customer}/askedServices/{date}/applications/{contractor}`, so the
// application's path CONTAINS its request's. Splitting them would mean parsing
// that path twice and agreeing with myself about it, which is the shape of
// mistake this package keeps finding.
//
// `applications_count` is deliberately not written. `trg_applications_count`
// maintains it, and the plan's verifier G compares it against a from-scratch
// recompute — a number the loader sets is a number the trigger is not tested
// on.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { slugify } from '../slug.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';
import { readEnum, readBool } from '../enum-read.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';

export const id = 'requests';
export const source = '*/askedServices';
// A genuine composite: a request and the applications filed against it are
// both source documents, and this loader is the only one that answers for
// either. Declared so the runner can total them from the manifest.
export const sources = ['*/askedServices', '*/applications'];
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['requests', 'applications'];
export const targets = ['requests', 'request_trades', 'request_photos', 'applications'];
export const after = ['accounts'];
export const REASONS_HERE = ['orphan_request', 'services_overflow'];
export const FLAGS_HERE = [
  'boolean_value_coerced', 'city_unmapped', 'completion_time_assumed', 'enum_value_unknown', 'number_clamped',
  'partial_document', 'post_time_assumed', 'project_open_disagreed', 'review_time_assumed', 'sentinel_city',
  'unknown_trade',
];
/**
 * `application_status`, read as Firebase read it (`enum-read.mjs`). AN APPROVAL ONLY WHEN EXACT:
 * Firebase hired on `after.status === 'approved'` (`functions/index.js`, onApplicationApproved), so a
 * padded ` approved ` hired nobody, and here an approval opens an engagement, rejects the rivals and
 * moves the project on. Anything else as the app showed it (`_statusFrom`: trimmed, pending).
 */
const APPLICATION_STATUS = {
  values: ['pending', 'approved', 'rejected', 'withdrawn'], fallback: 'pending', exact: ['approved'],
};
/**
 * A quote's visit, materials and VAT, as the app read them (`_visitStatusFrom`, `_materialsFrom`,
 * `_vatFrom`: trimmed, and none / unspecified for anything else; LB-2c). Cast raw before, and one
 * value the type does not list rolled back the whole load. A visit other than `none` needs its time
 * (`visit_status = 'none' OR visit_at IS NOT NULL`, 0040): with no readable time it loads as none,
 * flagged, since a visit nobody can say the time of is not one either party can keep.
 */
const VISIT_STATUS = { values: ['none', 'proposed', 'confirmed', 'declined'], fallback: 'none' };
const QUOTE_MATERIALS = { values: ['unspecified', 'included', 'excluded'], fallback: 'unspecified' };
const QUOTE_VAT = { values: ['unspecified', 'excluded', 'included'], fallback: 'unspecified' };
/**
 * A quote's numbers as the app read them (`ServiceApplication.fromJson`, LB-3): at or below zero is
 * nothing, and the ceilings are the app's, which are the CHECKs' (0040): `kMaxQuotePrice` for money,
 * `kMaxQuoteDurationDays` for days, `kMaxVatRate` for the rate. The loader passed them raw, so one
 * number out of range rolled back the whole load; it loads as the app showed it, flagged.
 */
const QUOTE_MAX_MONEY = 100000000, QUOTE_MAX_DAYS = 3650, QUOTE_MAX_VAT = 15;
// As `asNum` reads a value (json_parsing.dart): a number as it is, a boolean as 1 or 0, a string parsed
// after trimming, and anything else, or a string that is no number, as 0.
const numberOf = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v)
    : typeof v === 'string' && v.trim() !== '' ? Number(v.trim()) : 0;
  return Number.isFinite(n) ? n : 0;
};
const clamped = (v, max) => { const n = numberOf(v); return n <= 0 ? 0 : Math.min(n, max); };
// To the cent, as the money and rate columns hold them (numeric(12,2), numeric(4,2)). Rounded here, in
// one place, so the column stores exactly what was sent and L10 can say the same (rev, LB-3): left to
// the column, 1.005 became 1.01 where JavaScript's own rounding says 1.00, and L10 refused it.
const cents = (n) => Math.round(n * 100) / 100;
const money = (v) => cents(clamped(v, QUOTE_MAX_MONEY));
// Whether a stated number did not load as stated: clamped, cut to whole days or to the cent, or no
// number at all (a boolean, words, a list). An absent or empty one is the column's 0, which nobody stated.
const changed = (v, loaded) => {
  if (v === undefined || v === null || v === '') return false;
  return (typeof v === 'number' ? v : typeof v === 'string' ? Number(v.trim()) : NaN) !== loaded;
};
// Text as `asString` reads it: a string as it is, a finite number or a boolean written out, anything
// else empty.
const textOf = (v) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v)
  : typeof v === 'boolean' ? String(v) : '');
// A round's or a milestone's note as `clampRoundNote` showed it: trimmed, each run of whitespace one
// space, at most 280.
const noteOf = (v) => textOf(v).trim().replace(/\s+/g, ' ').slice(0, 280);
/**
 * A round's mover and move as the app read them (`_roundByFrom`, `_roundKindFrom`): trimmed, an unknown
 * or absent mover the contractor's — the app's own guess, away from the side whose moves can close the
 * negotiation — and an unknown or absent move a counter. Flagged, since `by_role` and `kind` have no
 * default to say "not stated".
 */
const ROUND_BY = { values: ['customer', 'contractor'], fallback: 'contractor' };
const ROUND_KIND = { values: ['counter', 'accepted', 'declined'], fallback: 'counter' };
/**
 * Where the negotiation stands, as the app read it (`_negotiationFrom`: trimmed, none for anything
 * else). The door keeps it beside the rounds (0262), and a direct INSERT of rounds left it stale.
 */
const NEGOTIATION = { values: ['none', 'countered', 'agreed', 'declined'], fallback: 'none' };
/**
 * 0040's ceilings on the two lists a quote carries, which are the app's own: it showed the first
 * `kMaxQuoteRounds` and `kMaxProposedStages` of the elements that are maps, and dropped the rest.
 * The rounds stay at eight although 0489 gave the new app and the table twenty: eight is the SOURCE's own
 * bound (firestore.rules, isBoundedList('rounds', 8), on create and on update; no function writes rounds),
 * so no Firebase document holds more and this cap cuts nothing a client wrote. L10 (verifiers.mjs) agrees.
 */
const MAX_ROUNDS = 8, MAX_STAGES = 12;
const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// The UPDATE-only triggers on tables this loader writes whose change it loads
// by presenting, rather than inserting the end state — keyed by table and
// trigger. See `src/transitions.mjs`.
export const TRANSITIONS = { applications: ['application_approval'] };
export const APP_REASONS = ['orphan_application', 'self_application', 'bad_element', 'services_overflow'];

const MAX_TRADES = 5, MAX_PHOTOS = 6;

export async function run({ sql, dir, runId, log }) {
  const doneReq = await alreadyLoaded(sql, 'requests');
  const doneApp = await alreadyLoaded(sql, 'applications');
  const docs = load(source, dir).filter((d) => !doneReq.has(d.path));
  const apps = load('*/applications', dir).filter((a) => !doneApp.has(a.path));
  if (doneReq.size || doneApp.size)
    log(`  resuming: ${doneReq.size} requests and ${doneApp.size} applications already loaded`);
  const q = new Quarantine(sql, runId);
  const cleared = (await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE))
                + (await q.clearOpen('*/applications', apps.map((a) => a.path), APP_REASONS));
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const { rows: idRows } = await sql.query(
    `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'accounts'`);
  const accountOf = new Map(idRows.map((r) => [r.source_path, r.entity_id]));
  // Firestore keeps a subcollection when its parent document is deleted, so
  // "no account" splits into two cases that need different decisions: the
  // parent document is not in the export at all (the person is gone, and this
  // request is debris), or it is there and `accounts` refused it (fix that
  // reason and this row follows). Knowing which is the whole value of the
  // quarantine row.
  const sourceUsers = new Set(load('users', dir).map((u) => u.path));
  const byPhone = new Map();
  for (const [path, uuid] of accountOf) byPhone.set(path.split('/')[1], uuid);

  const { rows: tradeRows } = await sql.query('SELECT id, label, label_folded FROM trades');
  const tradeExact = new Map(tradeRows.map((t) => [t.label, t.id]));
  const tradeFolded = new Map(tradeRows.map((t) => [t.label_folded, t.id]));

  const counts = { requests: 0, trades: 0, photos: 0, applications: 0, rounds: 0, stages: 0 };
  // Seeded from the map, not only from this run: on a resume the applications
  // still need their request's uuid, and that request loaded last time.
  const { rows: priorReq } = await sql.query(
    `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'requests'`);
  const requestOf = new Map(priorReq.map((r) => [r.source_path, r.entity_id]));

  for (const d of docs) {
    const data = d.data ?? {};
    const customerPath = `users/${d.path.split('/')[1]}`;
    const customer = accountOf.get(customerPath);
    if (!customer) {
      await q.add(source, d.path, 'orphan_request',
                  sourceUsers.has(customerPath)
                    ? 'the customer document exists but did not load; see its accounts reason'
                    : 'there is no customer document at all — Firestore kept this '
                      + 'subcollection after the parent was deleted, so the person is gone',
                  JSON.stringify(data));
      continue;
    }

    // The city the request is for, resolved the same way an account's was —
    // by the database, so the two cannot disagree about what «جده» means.
    const place = (data.location ?? '').trim();
    let city = null, region = null;
    if (place === '' || place === 'الكل') q.flag('sentinel_city');
    else {
      const { rows: [c] } = await sql.query(
        `SELECT c.id, c.region_id FROM cities c
          WHERE c.name_ar = $1 OR c.name_folded = ar_fold($1)
             OR EXISTS (SELECT 1 FROM place_aliases a
                         WHERE a.city_id = c.id AND a.alias_folded = ar_fold($1))
          LIMIT 1`, [place]);
      if (c) ({ id: city, region_id: region } = c);
      else q.flag('city_unmapped');
    }

    // `isOpen` and `status` are two fields saying one thing, and the enum is one column. `status` is read
    // first, as every reader read it, and one that is not read as written (not a string, or not a label
    // any reader knew) loads as `isOpen` says, flagged (LB-1b). `isOpen` is read as both apps read it,
    // absent as open. But the BOARDS filtered on `isOpen` (the site's query `isOpen == true`, the app's
    // `matchesPublicly`), so where an explicit `isOpen` and the status disagree on openness, `isOpen`
    // decides what was published. A status of open beside an `isOpen` that says not was on no open board,
    // and loads closed. Another status beside `isOpen: true` loads as its status, which hides rather than
    // publishes. Both are flagged (rev, LB-1b: this comment once said `status` was the field the board
    // filtered on).
    const open = readBool(data.isOpen, true);
    if (open.unknown) q.flag('boolean_value_coerced');
    const read = statusOf(data, open.value);
    let status = read.value;
    if (read.unknown) q.flag('enum_value_unknown');
    if (data.isOpen !== undefined && data.isOpen !== null && (status === 'open') !== open.value) {
      q.flag('project_open_disagreed');
      if (status === 'open') status = 'closed';
    }

    // A SHOWN PROJECT NEEDS A PUBLICATION TIME — `requests_published_when_shown` (0317) for open,
    // closed, under way and finished, as `requests_check4` did for open before it — and `parseDate`
    // answers null for a date that is missing, blank or not a date («قبل يومين»). That null was
    // written, `insertRow` dropped it, `posted_at` took the load's now() and `published_at` stayed
    // NULL, so the first such project threw, and every project after it, with its quotes, never
    // loaded (rev, OC-3 MEDIUM 1). It loads now with the stand-in the photographs use, 1 January
    // 2000, Riyadh, on both times — the oldest, so it sorts last on its tab rather than first — and
    // is flagged; the source's words stay in `legacy_date_text`.
    const dated = parseDate(data.date);
    if (dated === null) q.flag('post_time_assumed');
    const posted = dated ?? UNDATED_PHOTO_AT;
    // And a FINISHED project needs its completion time, a REJECTED one its review time —
    // `requests_check2`, `requests_check3` — or it too stops the load, whatever its date. Each is the
    // source's own when it has one; else the posting time, the earliest either can have been (itself
    // the stand-in above for an undated project), flagged as the property loader flags its review
    // times (rev, S-2 F1).
    const completedRecorded = parseDate(data.completedAt);
    if (status === 'completed' && completedRecorded === null) q.flag('completion_time_assumed');
    const reviewRecorded = parseDate(data.reviewedAt);
    if (status === 'rejected' && reviewRecorded === null) q.flag('review_time_assumed');
    const row = await insertRow(sql, 'requests', {
      customer_id: customer,
      slug: `pending-${counts.requests}`,
      legacy_key: d.id,
      details: String(data.serviceDetails ?? '').slice(0, 4000),
      city_id: city, region_id: region,
      location_raw: city ? null : (place || null),
      location_url: data.locationUrl || null,
      budget_min: data.budgetMin ?? null,
      budget_max: data.budgetMax ?? null,
      is_urgent: data.isUrgent === true,
      status,
      posted_at: posted,
      completed_at: status === 'completed' ? (completedRecorded ?? posted) : null,
      reviewed_at: reviewRecorded ?? (status === 'rejected' ? posted : null),
      legacy_date_text: data.date ?? null,
      // A pending request has never been published. Every other status has.
      published_at: status === 'pending' ? null : posted,
    }, 'id', { status: 'request_status' });

    // The slug wants the row's own uuid, and the trade for readability.
    const firstTrade = Array.isArray(data.services) ? data.services[0] : null;
    await sql.query('UPDATE requests SET slug = $2 WHERE id = $1',
                    [row.id, slugify([firstTrade, place].filter(Boolean).join(' '), row.id)]);
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'requests',$2,$3)`, [d.path, row.id, runId]);
    requestOf.set(d.path, row.id);
    counts.requests++;

    // --- the services array becomes rows -----------------------------------
    let ordinal = 0, named = 0;
    const used = new Set();
    for (const raw of (Array.isArray(data.services) ? data.services : [])) {
      const name = String(raw ?? '').trim();
      if (!name) continue;
      named++;
      if (ordinal >= MAX_TRADES) {
        await q.addPart(source, `${d.path}#services[${MAX_TRADES + 1}..]`, 'services_overflow',
                        `more than ${MAX_TRADES} services on one request`,
                        JSON.stringify(data.services), 'partial_document');
        break;
      }
      let tradeId = tradeExact.get(name);
      if (tradeId === undefined) {
        const { rows: [f] } = await sql.query('SELECT ar_fold($1) AS f', [name]);
        tradeId = tradeFolded.get(f.f);
      }
      if (tradeId === undefined) { q.flag('unknown_trade'); continue; }
      if (used.has(tradeId)) continue;
      used.add(tradeId); ordinal++;
      await sql.query(
        'INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1,$2,$3)',
        [row.id, tradeId, ordinal]);
      counts.trades++;
    }
    // Services named, none of them a trade (0310): not a project that named none, so «تناسب
    // خدماتي»'s "none at all" arm must not put it on every contractor's board. Only the labels
    // say so, and they are not stored — this load is the one chance to write it down.
    if (named > 0 && ordinal === 0) {
      await sql.query('UPDATE requests SET services_unmapped = true WHERE id = $1', [row.id]);
    }

    // --- and so do the two photo arrays ------------------------------------
    for (const [kind, arr] of [['site', data.images], ['inspiration', data.inspirationImages]]) {
      let n = 0;
      for (const url of (Array.isArray(arr) ? arr : [])) {
        if (typeof url !== 'string' || !url) continue;
        if (++n > MAX_PHOTOS) {
          await q.addPart(source, `${d.path}#${kind}[${MAX_PHOTOS + 1}..]`, 'services_overflow',
                          `more than ${MAX_PHOTOS} ${kind} photos`, JSON.stringify(arr),
                          'partial_document');
          break;
        }
        await sql.query(
          `INSERT INTO request_photos (request_id, kind, ordinal, url)
           VALUES ($1,$2::request_photo_kind,$3,$4)`, [row.id, kind, n, url]);
        counts.photos++;
      }
    }
  }

  // --- applications --------------------------------------------------------
  // Their parent is the request, and the request's path is a prefix of theirs.
  for (const a of apps) {
    const parent = a.path.replace(/\/applications\/[^/]+$/, '');
    const request = requestOf.get(parent);
    const contractor = byPhone.get(a.id) ?? accountOf.get(`users/${a.id}`);
    if (!request || !contractor) {
      await q.add('*/applications', a.path, 'orphan_application',
                  !request
                    ? 'its request did not load; see that request'
                    : 'its contractor did not load; see that account',
                  JSON.stringify(a.data));
      continue;
    }
    const { rows: [{ customer_id }] } = await sql.query(
      'SELECT customer_id FROM requests WHERE id = $1', [request]);
    if (customer_id === contractor) {
      await q.add('*/applications', a.path, 'self_application',
                  'the contractor and the customer are the same account',
                  JSON.stringify(a.data));
      continue;
    }
    const d = a.data ?? {};
    const proposer = d.visitProposedBy
      ? (await sql.query('SELECT id FROM accounts WHERE phone = norm_phone($1)',
                         [d.visitProposedBy])).rows[0]?.id ?? null
      : null;
    const visitAt = parseDate(d.visitAt);
    const visit = readEnum(VISIT_STATUS, d.visitStatus);
    const materials = readEnum(QUOTE_MATERIALS, d.materials);
    const vat = readEnum(QUOTE_VAT, d.vat);
    const visitStatus = visitAt === null ? 'none' : visit.value;
    const negotiation = readEnum(NEGOTIATION, d.negotiation);
    // Counted once per quote, after its rounds, whose movers and moves are read the same way; its
    // status too, read again below for the transition (LB-4).
    let enumsUnknown = visit.unknown || materials.unknown || vat.unknown || visitStatus !== visit.value
      || negotiation.unknown || readEnum(APPLICATION_STATUS, d.status).unknown;
    // THE NUMBERS, as the app showed them (LB-3): the price, the days, the cost breakdown and the VAT
    // rate. The breakdown and the rate were not loaded at all, though L10 compares them, so a quote
    // carrying any of them refused the commit.
    const numbers = {
      price: money(d.price),
      duration_days: Math.trunc(clamped(d.durationDays, QUOTE_MAX_DAYS)),
      valid_days: Math.trunc(clamped(d.validDays, QUOTE_MAX_DAYS)),
      cost_labour: money(d.costLabour),
      cost_materials: money(d.costMaterials),
      cost_equipment: money(d.costEquipment),
      cost_other: money(d.costOther),
      vat_rate: cents(clamped(d.vatRate, QUOTE_MAX_VAT)),
    };
    const raw = { price: d.price, duration_days: d.durationDays, valid_days: d.validDays, cost_labour: d.costLabour,
                  cost_materials: d.costMaterials, cost_equipment: d.costEquipment, cost_other: d.costOther, vat_rate: d.vatRate };
    // Counted once per quote, after its rounds and milestones, whose numbers are read the same way.
    let numbersChanged = Object.entries(numbers).some(([k, v]) => changed(raw[k], v));
    // THE FILING TIME, and with no readable date the stand-in the projects use, 1 January 2000, flagged
    // `post_time_assumed` (LB-3b). The column's `now()` was a time no verifier can predict, and L10
    // refused it; the decision, the withdrawal and a round with no time of its own take the same.
    const filedAt = parseDate(d.date) ?? UNDATED_PHOTO_AT;
    if (parseDate(d.date) === null) q.flag('post_time_assumed');
    await insertRow(sql, 'applications', {
      request_id: request, contractor_id: contractor,
      message: String(d.message ?? '').slice(0, 1000),
      materials: materials.value, vat: vat.value, negotiation: negotiation.value, ...numbers,
      visit_at: visitAt,
      visit_status: visitStatus,
      visit_proposed_by: proposer,
      // ALWAYS inserted pending, whatever the source says. See below.
      status: 'pending',
      filed_at: filedAt, legacy_date_text: d.date ?? null,
    }, null, { visit_status: 'visit_status', status: 'application_status', materials: 'quote_materials',
               vat: 'quote_vat', negotiation: 'negotiation_status' });

    // THE ROUNDS AND THE MILESTONES (LB-3), which rode inside the offer document on Firebase and which
    // nothing loaded: 0303's header said "the ETL loads it" and nothing did. Written while the quote is
    // still pending, before the transition below: the order the product writes them in. It is order,
    // not necessity: `trg_proposed_stages_offer`'s freeze on a hired quote steps aside for the
    // pipeline (0040).
    const { rows: [{ id: applicationId }] } = await sql.query(
      'SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [request, contractor]);
    // As the app read the list: an element that is not a map was dropped (`if (raw is Map)`) and is
    // parked here, so the record keeps it; the first eight maps were shown, and the rest are parked.
    const roundList = Array.isArray(d.rounds) ? d.rounds : [];
    let round = 0;
    for (const [i, r] of roundList.entries()) {
      if (!isMap(r)) {
        await q.addPart('*/applications', `${a.path}#rounds[${i + 1}]`, 'bad_element',
                        'a negotiation round that is not a map', JSON.stringify(r), 'partial_document');
        continue;
      }
      if (round >= MAX_ROUNDS) {
        await q.addPart('*/applications', `${a.path}#rounds[${i + 1}..]`, 'services_overflow',
                        `more than ${MAX_ROUNDS} negotiation rounds`, JSON.stringify(roundList), 'partial_document');
        break;
      }
      const by = readEnum(ROUND_BY, r.by), kind = readEnum(ROUND_KIND, r.kind);
      if (by.unknown || kind.unknown || !textOf(r.by).trim() || !textOf(r.kind).trim()) enumsUnknown = true;
      const price = money(r.price), days = Math.trunc(clamped(r.durationDays, QUOTE_MAX_DAYS));
      if (changed(r.price, price) || changed(r.durationDays, days)) numbersChanged = true;
      await sql.query(
        `INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note, at,
                                         legacy_date_text)
         VALUES ($1, $2, $3, $4::party_role, $5::round_kind, $6, $7, $8, coalesce($9::timestamptz, $10::timestamptz), $11)`,
        [applicationId, ++round, by.value === 'customer' ? customer_id : contractor, by.value, kind.value, price, days,
         noteOf(r.note), parseDate(r.at), filedAt, r.at ? String(r.at).slice(0, 60) : null]);
      counts.rounds++;
    }
    // The milestones, as `ProposedStage.fromJson` read each: its id, else its title, as the key, and its
    // title, else «مرحلة». The first twelve maps were shown. Of those, one with neither an id nor a title
    // has no key the schema can hold, and one whose key is already used on this quote cannot be stored
    // beside it (`UNIQUE (application_id, stage_key)`): parked, though the app showed them.
    const stageList = Array.isArray(d.proposedStages) ? d.proposedStages : [];
    let stage = 0, shown = 0;
    const keys = new Set();
    for (const [i, m] of stageList.entries()) {
      if (!isMap(m)) {
        await q.addPart('*/applications', `${a.path}#proposedStages[${i + 1}]`, 'bad_element',
                        'a proposed milestone that is not a map', JSON.stringify(m), 'partial_document');
        continue;
      }
      if (shown >= MAX_STAGES) {
        await q.addPart('*/applications', `${a.path}#proposedStages[${i + 1}..]`, 'services_overflow',
                        `more than ${MAX_STAGES} proposed milestones`, JSON.stringify(stageList),
                        'partial_document');
        break;
      }
      shown++;
      const titleText = textOf(m.title).trim();
      const key = (textOf(m.id).trim() || titleText).slice(0, 60);
      if (!key || keys.has(key)) {
        await q.addPart('*/applications', `${a.path}#proposedStages[${i + 1}]`, 'bad_element',
                        'a proposed milestone with neither an id nor a title, or a key already used', JSON.stringify(m),
                        'partial_document');
        continue;
      }
      keys.add(key);
      const amount = money(m.amount), days = Math.trunc(clamped(m.durationDays, QUOTE_MAX_DAYS));
      if (changed(m.amount, amount) || changed(m.durationDays, days)) numbersChanged = true;
      await sql.query(
        `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [applicationId, ++stage, key, (titleText || 'مرحلة').slice(0, 120), amount, days, noteOf(m.note)]);
      counts.stages++;
    }
    if (enumsUnknown) q.flag('enum_value_unknown');
    if (numbersChanged) q.flag('number_clamped');

    // `trg_application_approval` fires on `UPDATE OF status`, not on INSERT.
    // So an application inserted already `approved` produces no engagement, no
    // rejected rivals, no request moved to `inProgress` — and no error.
    // Measured: 1 approved application, 0 engagements, silently.
    //
    // Every application in today's export is `pending`, so this never bit. It
    // would have the first time somebody approved one before the cutover, and
    // the failure would have been an empty `engagements` table that looked
    // exactly like the empty one the plan predicts.
    //
    // So the loader presents the transition the trigger is written for rather
    // than the end state: insert pending, then move it. That also means the
    // rival-rejection and request-status changes happen through the same code
    // path the product uses, instead of being reimplemented here.
    // As Firebase read it. `d.status ?? 'pending'` let '' and anything the type does not list into
    // the cast, and one such value rolled back the whole load (LB).
    // An unknown one is counted with the quote's other enums, once (above).
    const finalStatus = readEnum(APPLICATION_STATUS, d.status).value;
    if (finalStatus !== 'pending') {
      // THE TIME ITS CHECK NAMES (LB-3b). A decision needs `decided_at` and a withdrawal `withdrawn_at`
      // (0040), and Firebase records neither on the quote: `setApplicationStatus` and the hiring batch
      // write the status alone. `onApplicationApproved` does write `hiredAt` on the pair's `hires` record,
      // but one record per pair, overwritten at each approval, so it dates only a pair's latest hire; it
      // is not read here (rev). A recorded `decidedAt` is kept; otherwise the filing time stands in, the
      // earliest either can have been, else 1 January 2000, flagged `review_time_assumed`. It was
      // `now()`, which no verifier can predict, against an L10 that expected the absent `decidedAt`, so
      // every decided quote would have refused the commit; and a withdrawal wrote no `withdrawn_at`,
      // which 0040 refuses, so one withdrawn quote rolled back the whole load. L10 compares this rule.
      const decided = finalStatus === 'approved' || finalStatus === 'rejected';
      const recorded = decided ? parseDate(d.decidedAt) : null;
      if (recorded === null) q.flag('review_time_assumed');
      await sql.query(
        `UPDATE applications SET status = $3::application_status,
                decided_at   = CASE WHEN $5::boolean THEN $4::timestamptz END,
                withdrawn_at = CASE WHEN $3::application_status = 'withdrawn' THEN $4::timestamptz END
          WHERE request_id = $1 AND contractor_id = $2`,
        [request, contractor, finalStatus, recorded ?? filedAt, decided]);
    }
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'applications',
               (SELECT id FROM applications WHERE request_id=$2 AND contractor_id=$3),$4)`,
      [a.path, request, contractor, runId]);
    counts.applications++;
  }

  log(`  ${Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  // Counted, never derived: `docs.length - quarantined` would make
  // `migration_runs_check` true for every input, which is what it did for
  // `contractors` until the gate stopped being able to fail.
  return { sourceRows: docs.length + apps.length,
           loaded: counts.requests + counts.applications,
           quarantined: q.total, flags: q.flags, rows: counts };
}

const REQUEST_STATUSES = ['pending', 'open', 'inProgress', 'completed', 'closed', 'rejected'];

/**
 * `isOpen` and `status` are two fields for one fact, which is what a document
 * store lets you do. This reads `status`; `open` is `isOpen` as the caller read it,
 * the fallback here, and the decider where the two disagree on openness, since the
 * boards filtered on it (see the caller).
 *
 * ONLY A STRING IS A STATUS. Every Firebase reader read anything else as no status at all, and fell
 * back to `isOpen`: the function's `statusOf` (`typeof project.status === 'string' ? … : ''`), the
 * app's `_statusFrom` (`value is String ? … : ''`), and the site's. `String(d.status)` read the list
 * `['open']` as 'open', so it published a project that every reader showed as closed whenever `isOpen`
 * was false. LB-1b's own rule applies here, and its message had called this case safe. A padded label
 * is trimmed, as all three trimmed it: `open` publishes, but no reader matched it exactly, so it is not
 * held exact. Answers readEnum's `{ value, unknown }`.
 */
function statusOf(d, open) {
  return readEnum({ values: REQUEST_STATUSES, fallback: open ? 'open' : 'closed' }, d.status);
}
