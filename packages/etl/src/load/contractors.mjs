// منصة مقاولون — the contractor half of a user document.
//
// One Firestore document becomes up to seven rows across seven tables, which
// is the whole reason for the migration: `users/{phone}` carries a profile, a
// trade list, a service area, a portfolio, two kinds of legacy review and a
// per-criterion rating map, all as fields and arrays on one document, and
// every board that reads them scans the collection.
//
// Runs after `accounts` and in the same transaction, because it needs the
// uuids that loader wrote and because a half-migrated contractor is worse than
// none: a profile with no trades is a row that appears in the directory and
// matches no filter.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { parseDate } from './accounts.mjs';

export const id = 'contractors';
export const source = 'users';
export const targets = ['contractor_profiles', 'contractor_trades', 'contractor_service_areas',
                        'contractor_portfolio', 'contractor_comments_legacy',
                        'contractor_legacy_assessments', 'contractor_criteria_avg'];
export const after = ['accounts'];

const MAX_TRADES = 20;

export async function run({ sql, dir, runId, log }) {
  const docs = load(source, dir);
  const q = new Quarantine(sql, runId);

  // The identity map, not a recomputation of it. Every later loader turns a
  // source path into a uuid this way rather than by knowing how phones become
  // accounts — one definition, written by the loader that owns it.
  const { rows: idRows } = await sql.query(
    `SELECT source_path, entity_id FROM migration_id_map WHERE entity = 'accounts'`);
  const accountOf = new Map(idRows.map((r) => [r.source_path, r.entity_id]));

  // Trades resolved by the database's own fold, for the same reason the city
  // was: `ar_fold` is already defined and already tested there.
  const { rows: tradeRows } = await sql.query(
    `SELECT id, label_ar, ar_fold(label_ar) AS folded FROM trades`);
  const tradeExact = new Map(tradeRows.map((t) => [t.label_ar, t.id]));
  const { rows: foldRows } = await sql.query(
    `SELECT ar_fold($1::text[]) IS NULL AS ignored`, [[]]).catch(() => ({ rows: [] }));
  const tradeFolded = new Map(tradeRows.map((t) => [t.folded, t.id]));

  const counts = { profiles: 0, trades: 0, areas: 0, portfolio: 0,
                   comments: 0, assessments: 0, criteria: 0, freetext: 0 };

  for (const d of docs) {
    const data = d.data ?? {};
    // `wasCustomer === false` is the discriminator the rules used and the one
    // `0030_contractors.sql` turns into a row: a contractor is an account with
    // a profile. Absent means customer — an account that predates the field is
    // not in the directory, and `paginateAllWorkers` never returned it either.
    if (data.wasCustomer !== false) continue;
    const account = accountOf.get(d.path);
    if (!account) continue;   // its account did not load; `accounts` said why

    await sql.query(
      `INSERT INTO contractor_profiles (
         account_id, is_available, hourly_rate_text, rating_count, rating_sum,
         rating_avg, quote_responses, quote_response_minutes, services_freetext)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [account,
       data.isAvailable !== false,
       data.hourlyRate ?? null,
       // Every one of these is 0 across all 3,053 documents that have them —
       // nobody has ever been rated. Carried anyway rather than defaulted,
       // because "the source said zero" and "we assumed zero" are different
       // claims and only one of them survives somebody asking later.
       data.ratingCount ?? 0,
       data.commulativeRating ?? 0,
       data.ratingCount ? Number(data.commulativeRating) / Number(data.ratingCount) : null,
       data.quoteResponses ?? 0, data.quoteResponseMinutes ?? 0,
       []]);
    counts.profiles++;

    // --- trades -----------------------------------------------------------
    const services = Array.isArray(data.services) ? data.services : [];
    const freetext = [];
    let ordinal = 0;
    const usedTrade = new Set();
    for (const raw of services) {
      const name = String(raw ?? '').trim();
      if (!name) continue;
      if (ordinal >= MAX_TRADES) {
        await q.add(source, d.path, 'services_overflow',
                    `more than ${MAX_TRADES} services; the rest are in the source_json`,
                    JSON.stringify(services.slice(MAX_TRADES)));
        break;
      }
      let tradeId = tradeExact.get(name);
      if (tradeId === undefined) {
        const { rows: [f] } = await sql.query('SELECT ar_fold($1) AS f', [name]);
        tradeId = tradeFolded.get(f.f);
      }
      if (tradeId === undefined) { freetext.push(name); q.flag('unknown_trade'); continue; }
      if (usedTrade.has(tradeId)) continue;   // the same trade listed twice
      usedTrade.add(tradeId);
      ordinal++;
      await sql.query(
        `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
         VALUES ($1,$2,$3,$4)`, [account, tradeId, ordinal, ordinal === 1]);
      counts.trades++;
    }
    if (freetext.length) {
      await sql.query('UPDATE contractor_profiles SET services_freetext = $2 WHERE account_id = $1',
                      [account, freetext.slice(0, 20)]);
      counts.freetext += freetext.length;
    }

    // --- service area -----------------------------------------------------
    // The account already resolved its city; reusing that resolution rather
    // than repeating it means the two cannot disagree.
    const { rows: [acc] } = await sql.query(
      'SELECT city_id FROM accounts WHERE id = $1', [account]);
    if (acc.city_id !== null) {
      await sql.query(
        `INSERT INTO contractor_service_areas (account_id, city_id, is_primary)
         VALUES ($1,$2,true) ON CONFLICT DO NOTHING`, [account, acc.city_id]);
      counts.areas++;
    }

    // --- portfolio, comments, assessments ---------------------------------
    counts.portfolio += await loadArray(sql, q, d, data.projects, 'projects', async (p, i) =>
      sql.query(
        `INSERT INTO contractor_portfolio
           (account_id, ordinal, title, note, image_url, legacy_date_text, created_at)
         VALUES ($1,$2,$3,$4,$5,$6, coalesce($7::timestamptz, now()))`,
        [account, i, String(p.name ?? '').slice(0, 120), String(p.comment ?? '').slice(0, 2000),
         p.imageUrl ?? '', p.date ?? null, parseDate(p.date)]));

    counts.comments += await loadArray(sql, q, d, data.comments, 'comments', async (c, i) =>
      sql.query(
        `INSERT INTO contractor_comments_legacy
           (account_id, ordinal, body, author_name, author_image_url, legacy_date_text, created_at)
         VALUES ($1,$2,$3,$4,$5,$6, coalesce($7::timestamptz, now()))`,
        [account, i, String(c.body ?? '').slice(0, 2000), String(c.commenterName ?? '').slice(0, 120),
         c.commenterImageUrl ?? '', c.date ?? null, parseDate(c.date)]));

    counts.assessments += await loadArray(sql, q, d, data.assessments, 'assessments', async (a, i) =>
      sql.query(
        `INSERT INTO contractor_legacy_assessments (account_id, ordinal, payload, legacy_date_text)
         VALUES ($1,$2,$3,$4)`, [account, i, JSON.stringify(a), a.date ?? null]));

    // --- the per-criterion averages ---------------------------------------
    for (const [criterion, avg] of Object.entries(data.criteriaAvg ?? {})) {
      if (typeof avg !== 'number') continue;
      await sql.query(
        `INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count)
         VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [account, String(criterion).slice(0, 40), avg, data.ratingCount ?? 0]);
      counts.criteria++;
    }
  }

  log(`  ${Object.entries(counts).map(([k, n]) => `${k}=${n}`).join(' ')}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  // A contractor's profile is the source row; the arrays hang off it. So the
  // arithmetic this run has to close is over user documents, not over rows.
  return { sourceRows: docs.length, loaded: docs.length - q.total, quarantined: q.total, flags: q.flags };
}

/** An array of maps becomes rows. A non-map element is parked, not skipped. */
async function loadArray(sql, q, doc, arr, field, insert) {
  if (!Array.isArray(arr)) return 0;
  let n = 0, ordinal = 0;
  for (const el of arr) {
    ordinal++;
    if (!el || typeof el !== 'object' || Array.isArray(el)) {
      await q.add('users', `${doc.path}#${field}[${ordinal}]`, 'bad_element',
                  `${field}[${ordinal}] is ${el === null ? 'null' : typeof el}, not a map`,
                  JSON.stringify(el));
      continue;
    }
    await insert(el, ordinal);
    n++;
  }
  return n;
}
