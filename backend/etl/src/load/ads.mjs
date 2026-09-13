// منصة مقاولون — sponsoredAds → sponsored_ads + images + trades.
//
// The strip along the top of the app. Twenty rows, and the first loader where
// `price` arrives as free text rather than a number — «٥٠٠ ريال», «حسب
// الطلب», «على السوم» — so `parse_loose_price` finally meets the thing it was
// ported for. Both halves are kept: the number, for sorting and filtering, and
// the string, because "على السوم" is what the advertiser said and no number
// means it.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { placeResolver } from '../place.mjs';
import { slugify } from '../slug.mjs';
import { parseDate } from './accounts.mjs';

export const id = 'ads';
export const source = 'sponsoredAds';
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['sponsored_ads'];
export const targets = ['sponsored_ads', 'sponsored_ad_images', 'sponsored_ad_trades'];
export const after = ['accounts'];
export const REASONS_HERE = ['orphan_advert', 'services_overflow',
                             'location_unresolved'];

export const FLAGS_HERE = [
  'city_unmapped',
  'contact_phone_unusable',
  'price_is_words',
  'sentinel_city',
  'unknown_trade',
];
const MAX_TRADES = 3;

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'sponsored_ads');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const place = await placeResolver(sql);
  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));
  const { rows: tradeRows } = await sql.query('SELECT id, label, label_folded FROM trades');
  const tradeExact = new Map(tradeRows.map((t) => [t.label, t.id]));
  const tradeFolded = new Map(tradeRows.map((t) => [t.label_folded, t.id]));

  let loaded = 0, images = 0, trades = 0;
  for (const d of docs) {
    const data = d.data ?? {};
    const publisher = byPhone.get(data.publisherPhone);
    if (!publisher) {
      await q.add(source, d.path, 'orphan_advert',
                  'the account that published it did not load; see that account',
                  JSON.stringify(data));
      continue;
    }

    const { city, region, sentinel } = await place.city(data.location);
    if (sentinel) q.flag('sentinel_city');
    else if (city === null) {
      q.flag('city_unmapped');
      // The string, not only the count — see `accounts`.
      await q.addPart(source, `${d.path}#location`, 'location_unresolved',
                      String(data.location ?? ''),
                      JSON.stringify({ location: data.location ?? null }), 'city_unmapped');
    }

    // `price` is a GENERATED column — `parse_loose_price(price_text)`, bounded
    // and rounded, computed by the database from the text the advertiser
    // wrote. So the loader writes only the words and the number derives
    // itself, which is a stronger version of "normalise in SQL": there is no
    // way for the two to disagree, because there is only one of them.
    //
    // Asked here purely to count the ones that produce nothing.
    const { rows: [p] } = await sql.query('SELECT parse_loose_price($1) AS v', [data.price ?? null]);
    if (data.price && p.v === null) q.flag('price_is_words');

    const row = await insertRow(sql, 'sponsored_ads', {
      publisher_id: publisher,
      slug: `pending-${loaded}`,
      legacy_key: d.id,
      title: String(data.title ?? '').slice(0, 200),
      details: String(data.details ?? '').slice(0, 2000),
      kind: data.kind || null,
      contact_phone: null,                       // set below, via norm_phone
      legacy_contact_phone: data.contactPhone || null,
      city_id: city, region_id: region,
      location_raw: city ? null : (String(data.location ?? '').trim() || null),
      // Kept whatever the number came out as: «على السوم» is what the
      // advertiser wrote, and a price of NULL beside it says the two are not
      // the same claim.
      price_text: data.price || null,
      status: data.status || 'pending',
      is_active: data.isActive !== false,
      review_note: data.reviewNote || null,
      reviewed_at: parseDate(data.reviewedAt),
      reviewed_by: byPhone.get(data.reviewedBy) ?? null,
      posted_at: parseDate(data.date), legacy_date_text: data.date ?? null,
      expires_at: parseDate(data.expiresAt),
    }, 'id', { status: 'moderation_status', kind: 'ad_kind' });

    await sql.query(
      `UPDATE sponsored_ads SET slug = $2, contact_phone = norm_phone($3) WHERE id = $1`,
      [row.id, slugify([data.title, data.location].filter(Boolean).join(' '), row.id),
       data.contactPhone || null]);
    if (data.contactPhone) {
      const { rows: [n] } = await sql.query('SELECT norm_phone($1) AS p', [data.contactPhone]);
      if (!n.p) q.flag('contact_phone_unusable');
    }
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'sponsored_ads',$2,$3)`, [d.path, row.id, runId]);

    let n = 0;
    for (const url of (Array.isArray(data.images) ? data.images : [])) {
      if (typeof url !== 'string' || !url) continue;
      await sql.query('INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,$2,$3)',
                      [row.id, ++n, url]);
      images++;
    }

    let ordinal = 0;
    const used = new Set();
    for (const raw of (Array.isArray(data.services) ? data.services : [])) {
      const name = String(raw ?? '').trim();
      if (!name) continue;
      if (ordinal >= MAX_TRADES) {
        await q.addPart(source, `${d.path}#services[${MAX_TRADES + 1}..]`, 'services_overflow',
                        `more than ${MAX_TRADES} services on one advertisement`,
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
      await sql.query('INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal) VALUES ($1,$2,$3)',
                      [row.id, tradeId, ordinal]);
      trades++;
    }
    loaded++;
  }

  log(`  ads=${loaded} images=${images} trades=${trades}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: docs.length, loaded, quarantined: q.total, flags: q.flags };
}
