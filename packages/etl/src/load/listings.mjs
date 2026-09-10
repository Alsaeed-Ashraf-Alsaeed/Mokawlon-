// منصة مقاولون — listings ∪ goods → listings + listing_images.
//
// Two source collections, one table. `tools/migrate_goods.mjs` already moved
// 623 of the 624 goods into `listings`, each carrying a `legacySlug` of
// `{phone}__{date}` naming the good it came from. Verifier B counts the ones
// that did not make it — exactly one today, created after that migration ran
// — and this loader must create exactly those and no others. Loading all 624
// would duplicate the catalogue; loading none loses whatever was listed since.
//
// Two things the old migration decided that this one honours rather than
// revisits:
//
// The category is a HOLDING one — `excavator` for heavy equipment, `cement`
// otherwise — and deliberately not guessed from the title, because "a wrong
// category is worse than a holding one" and both edit forms require a real
// category before the advert can be changed. `specs.migrated = true` is what
// marks a row as awaiting that, and it becomes the `migrated` column here
// rather than staying in a jsonb blob, so `listings_awaiting_category` is an
// index rather than a scan.
//
// And `was_large_equipment` is read from the GOOD, not inferred back from the
// category it produced. The inference would be right today and would stop
// being right the moment somebody sets a real category, which is the whole
// point of the holding one.
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { placeResolver } from '../place.mjs';
import { slugify } from '../slug.mjs';
import { parseDate } from './accounts.mjs';

export const id = 'listings';
export const source = 'listings';
export const targets = ['listings', 'listing_images'];
export const after = ['accounts'];
export const REASONS_HERE = ['orphan_advert'];

const HOLDING_EQUIPMENT = 'excavator';
const HOLDING_MATERIAL = 'cement';

export async function run({ sql, dir, runId, log }) {
  const done = await alreadyLoaded(sql, 'listings');
  const docs = load(source, dir).filter((d) => !done.has(d.path));
  const goods = load('*/goods', dir);

  // The goods each listing came from, so `was_large_equipment` is read rather
  // than reconstructed.
  const goodByKey = new Map(goods.map((g) => [`${g.path.split('/')[1]}__${g.id}`, g]));
  // And the ones no listing names — the rows this loader has to create.
  const claimed = new Set(load(source, dir).map((l) => l.data.legacySlug).filter(Boolean));
  const unmigrated = goods
    .filter((g) => !claimed.has(`${g.path.split('/')[1]}__${g.id}`))
    .filter((g) => !done.has(g.path));

  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length + unmigrated.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE)
                + await q.clearOpen('*/goods', unmigrated.map((g) => g.path), REASONS_HERE);
  if (cleared) log(`  cleared ${cleared} open quarantine row(s) from a previous run`);

  const place = await placeResolver(sql);
  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));

  let loaded = 0, images = 0, fromGoods = 0;

  const insertOne = async (sourcePath, sourceCollection, data, heavy) => {
    const owner = byPhone.get(data.ownerPhone);
    if (!owner) {
      await q.add(sourceCollection, sourcePath, 'orphan_advert',
                  'the account that published it did not load; see that account',
                  JSON.stringify(data));
      return;
    }
    const { city, region, sentinel } = await place.city(data.city);
    if (sentinel) q.flag('sentinel_city');
    else if (city === null) q.flag('city_unmapped');
    const district = await place.district(data.district, city);
    if (data.district && district === null) q.flag('district_unmapped');

    const specs = { ...(data.specs ?? {}) };
    // The flag becomes a column; what is left of `specs` is the seller's own
    // fields, and an empty object is not a value worth storing.
    const migrated = specs.migrated === true;
    delete specs.migrated;

    const row = await insertRow(sql, 'listings', {
      owner_id: owner,
      slug: `pending-${loaded}`,
      legacy_slug: data.legacySlug || null,
      legacy_key: data.legacySlug || null,
      migrated,
      // Normalised by the database, and the raw string kept beside it. 48 of
      // 623 contact numbers are the trunk-zero shape the normaliser refuses —
      // «+966050 000 0311» — and dropping one makes the advertisement
      // unreachable, which is most of what an advertisement is for.
      contact_phone: null,   // set below, from norm_phone
      legacy_contact_phone: data.contactPhone || null,
      title: String(data.title ?? '').slice(0, 200),
      description: String(data.description ?? '').slice(0, 2000),
      category_key: data.category || null,
      offer_type: data.offerType || null,
      offer_group: data.offerGroup || null,
      was_large_equipment: heavy,
      condition: data.condition || null,
      brand: data.brand || null, model: data.model || null,
      quantity: data.quantity ?? null,
      unit_key: data.unit || null,
      min_order: data.minOrder ?? null,
      price: data.price ?? null,
      price_unit: data.priceUnit || null,
      price_negotiable: data.priceNegotiable === true,
      price_text: data.priceText || null,
      vat_included: data.vatIncluded === true,
      city_id: city, region_id: region, district_id: district,
      location_raw: city ? null : (String(data.city ?? '').trim() || null),
      district_raw: district ? null : (data.district || null),
      location_url: data.locationUrl || null,
      delivery_scope: data.deliveryScope || null,
      specs: Object.keys(specs).length ? JSON.stringify(specs) : null,
      status: data.status || 'pending',
      deal_status: data.dealStatus || null,
      review_note: data.reviewNote || null,
      reviewed_at: parseDate(data.reviewedAt),
      reviewed_by: byPhone.get(data.reviewedBy) ?? null,
      is_active: data.isActive !== false,
      posted_at: parseDate(data.date), legacy_date_text: data.date ?? null,
      expires_at: parseDate(data.expiresAt),
    }, 'id', { status: 'moderation_status', deal_status: 'listing_deal_status',
               condition: 'listing_condition', price_unit: 'price_unit',
               delivery_scope: 'delivery_scope' });

    await sql.query(
      `UPDATE listings SET slug = $2, contact_phone = norm_phone($3) WHERE id = $1`,
      [row.id, slugify([data.title, data.city].filter(Boolean).join(' '), row.id),
       data.contactPhone || null]);
    if (data.contactPhone) {
      const { rows: [n] } = await sql.query('SELECT norm_phone($1) AS p', [data.contactPhone]);
      if (!n.p) q.flag('contact_phone_unusable');
    }
    await sql.query(
      `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
       VALUES ($1,'listings',$2,$3)`, [sourcePath, row.id, runId]);

    let n = 0;
    for (const url of (Array.isArray(data.images) ? data.images : [])) {
      if (typeof url !== 'string' || !url) continue;
      await sql.query('INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,$2,$3)',
                      [row.id, ++n, url]);
      images++;
    }
    loaded++;
  };

  for (const d of docs) {
    const good = goodByKey.get(d.data.legacySlug);
    // NULL rather than false where there is no good behind the listing: false
    // would be an answer nobody gave.
    await insertOne(d.path, source, d.data,
                    good ? good.data.wasLargeEquipment === true : null);
  }

  // The goods no listing claims. Mapped the way `migrate_goods.mjs` mapped the
  // other 624, so the one that arrives late is indistinguishable from the ones
  // that did not.
  for (const g of unmigrated) {
    const d = g.data ?? {};
    const heavy = d.wasLargeEquipment === true;
    await insertOne(g.path, '*/goods', {
      ownerPhone: g.path.split('/')[1],
      contactPhone: d.phone ?? g.path.split('/')[1],
      title: String(d.name ?? '').slice(0, 200),
      description: String(d.comment ?? '').slice(0, 2000),
      category: heavy ? HOLDING_EQUIPMENT : HOLDING_MATERIAL,
      offerType: 'sale', offerGroup: 'sale',
      price: typeof d.price === 'number' ? d.price : null,
      priceText: typeof d.price === 'string' ? d.price : null,
      city: d.location, images: d.imagesUrl ? [d.imagesUrl] : [],
      date: d.date, status: 'pending',
      isActive: d.isAvailable !== false,
      specs: { migrated: true },
      legacySlug: `${g.path.split('/')[1]}__${g.id}`,
    }, heavy);
    fromGoods++;
  }

  log(`  listings=${loaded} (${fromGoods} from unmigrated goods) images=${images}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  return { sourceRows: docs.length + unmigrated.length, loaded,
           quarantined: q.total, flags: q.flags };
}
