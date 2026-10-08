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
import { readEnum } from '../enum-read.mjs';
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
  'city_unmapped', 'completion_time_assumed', 'enum_value_unknown', 'post_time_assumed', 'review_time_assumed',
  'sentinel_city', 'unknown_trade',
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
// Tables this loader writes that carry an UPDATE-only trigger, and therefore
// loads by presenting the transition rather than the end state. See
// `src/transitions.mjs`.
export const TRANSITIONS = ['applications'];
export const APP_REASONS = ['orphan_application', 'self_application'];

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

  const counts = { requests: 0, trades: 0, photos: 0, applications: 0 };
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

    // `isOpen` and `status` are two fields saying one thing, and the enum is
    // one column. `status` wins where they disagree, because it is what the
    // board filtered on; a disagreement is worth knowing about either way.
    const status = statusOf(data);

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
    if (visit.unknown || materials.unknown || vat.unknown || visitStatus !== visit.value) q.flag('enum_value_unknown');
    await insertRow(sql, 'applications', {
      request_id: request, contractor_id: contractor,
      message: String(d.message ?? '').slice(0, 1000),
      price: d.price ?? null, materials: materials.value, vat: vat.value,
      duration_days: d.durationDays ?? null, valid_days: d.validDays ?? null,
      visit_at: visitAt,
      visit_status: visitStatus,
      visit_proposed_by: proposer,
      // ALWAYS inserted pending, whatever the source says. See below.
      status: 'pending',
      filed_at: parseDate(d.date), legacy_date_text: d.date ?? null,
    }, null, { visit_status: 'visit_status', status: 'application_status', materials: 'quote_materials',
               vat: 'quote_vat' });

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
    const read = readEnum(APPLICATION_STATUS, d.status);
    if (read.unknown) q.flag('enum_value_unknown');
    const finalStatus = read.value;
    if (finalStatus !== 'pending') {
      await sql.query(
        `UPDATE applications SET status = $3::application_status,
                decided_at = coalesce($4::timestamptz, now())
          WHERE request_id = $1 AND contractor_id = $2`,
        [request, contractor, finalStatus, parseDate(d.decidedAt ?? d.date)]);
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

/**
 * `isOpen` and `status` are two fields for one fact, which is what a document
 * store lets you do. The enum is one column, so a decision has to be made:
 * `status` wins, because it is the field the board filtered on and the field
 * `onAskedServiceCreated` wrote.
 */
function statusOf(d) {
  const s = String(d.status ?? '').trim();
  const known = ['pending', 'open', 'inProgress', 'completed', 'closed', 'rejected'];
  if (known.includes(s)) return s;
  return d.isOpen === true ? 'open' : 'closed';
}
