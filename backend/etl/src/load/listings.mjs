// منصة مقاولون — listings ∪ goods → listings + listing_images.
//
// Two source collections, one table. `backend/tools/migrate_goods.mjs` already moved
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
import { UNDATED_PHOTO_AT } from './contractors.mjs';
import { readEnum, readBool, MODERATION_STATUS } from '../enum-read.mjs';
import { statedPrice } from '../price.mjs';

export const id = 'listings';
export const source = 'listings';
// BOTH collections, because both hold source documents this loader answers
// for. `sourceRows` was `docs.length + unmigrated.length`, which silently
// excluded the 623 goods that a listing already names — a denominator the
// loader chose for itself. Every good is now either loaded or recorded as
// already-a-listing, and the arithmetic covers all 1,247 documents.
export const sources = ['listings', '*/goods'];
// The identity-map entities this loader writes. Declared rather than inferred:
// `social` names four of its six through a variable, so nothing reading the
// source can see them. The runner refuses an entity written but not declared,
// and `loaders.test.mjs` refuses one declared but not covered by a verifier —
// which is how `messages` went unverified while its loader's `covers: ['chats']`
// looked satisfied. (`mokawlon-40`.)
export const entities = ['listings'];
export const targets = ['listings', 'listing_images'];
export const after = ['accounts'];
export const REASONS_HERE = ['orphan_advert', 'good_already_a_listing',
                             'location_unresolved'];

export const FLAGS_HERE = [
  'boolean_value_coerced',
  'city_unmapped',
  'contact_phone_unusable',
  'delivery_disagrees',
  'district_unmapped',
  'enum_value_unknown',
  'mode_folded',
  'post_time_assumed',
  'price_disagrees_with_words',
  'review_time_assumed',
  'sentinel_city',
];

/**
 * The Postgres label for each wire value an enum column receives.
 *
 * Firestore holds the wire names both clients write (`listing_model.dart`, `listing.ts`),
 * and they are the enum labels of `0015` except ONE: a new item's condition is `new` on
 * the wire and `isNew` in the enum — Dart cannot name an enum member `new`. The loader
 * wrote `condition: data.condition || null`, so the first listing marked «جديد» failed
 * its INSERT with `invalid input value for enum listing_condition: "new"`, and the
 * listings load is one transaction.
 *
 * An allowlist, so a value neither client writes today — an older build, a hand edit —
 * loads as NULL with a flag rather than failing every listing with it. `''` is how both
 * clients write "unstated" and stays NULL, as before.
 */
/** The scopes that mean the seller delivers — what `delivery_available` is generated from. */
const DELIVERING = new Set(['city', 'region', 'kingdom']);

export const ENUM_WIRE = {
  condition: { new: 'isNew', likeNew: 'likeNew', used: 'used', refurbished: 'refurbished', scrap: 'scrap' },
  price_unit: { total: 'total', perUnit: 'perUnit', perHour: 'perHour', perDay: 'perDay',
                perWeek: 'perWeek', perMonth: 'perMonth' },
  delivery_scope: { none: 'none', city: 'city', region: 'region', kingdom: 'kingdom' },
  deal_status: { available: 'available', reserved: 'reserved', sold: 'sold' },
};
const HOLDING_EQUIPMENT = 'excavator';
const HOLDING_MATERIAL = 'cement';

/**
 * The label a wire value loads as: NULL when it is unstated (absent, null or `''`, which is how both
 * clients write "unstated"), and NULL and `unknown` when it is stated and is no wire name of the column's.
 * A WIRE NAME IS A STRING (rev, LB-1b): `Object.hasOwn` turns the list `['new']` into the key 'new', so a
 * list matched all four columns, `deal_status`'s sold or available among them.
 */
export function wireLabel(column, value) {
  if (value === undefined || value === null || value === '') return { label: null, unknown: false };
  const label = typeof value === 'string' && Object.hasOwn(ENUM_WIRE[column], value) ? ENUM_WIRE[column][value] : null;
  return { label, unknown: label === null };
}

/**
 * A `goods` document in the shape a `listings` document has.
 *
 * Exported because `L5` needs it. This was an object literal inside the loop,
 * so the verifier had to restate the one mapping it cared about — and restated
 * it WRONG: `(d) => d.city ?? d.location`, which prefers a field this never
 * writes. The two agreed only because no good in the export carries a `city`
 * (0 of 624). The day one does, the fidelity check would compare the stored
 * value against a resolution of a field the loader never read.
 *
 * That is the `FIELDS` pattern one level up — not one definition per column,
 * but one definition of how a foreign shape becomes the native one. A verifier
 * that has to guess the mapping is the second implementation in a different
 * coat. (`mokawlon-90`, who measured the branch and found it never taken.)
 */
/**
 * THE PAIRS THE DATABASE WILL CHECK, from one document, in one place.
 *
 * `listings` carries two composite foreign keys that come VERBATIM from the export —
 * `(category_key, unit_key) → listing_type_units` and
 * `(offer_type, offer_group) → listing_offer_types` — and both are VALIDATED, so the database
 * refuses a pair its catalogue does not list. The loader runs in one transaction with no
 * per-row savepoint (`load.mjs`), so the first refusal aborts the WHOLE load, at whatever row
 * it reaches, with nothing written (`mokawlon-a0`, batch 20).
 *
 * The pre-load check (verifier C1) therefore has to ask exactly the question the insert will
 * ask, and this is the function both of them use. Re-reading `data.category` in the verifier
 * would be a second definition, and a second definition of "what the loader sends" is how a
 * check and the thing it checks come to disagree.
 *
 * Since goods B12c the insert sends the FOLDED offer and unit (`loadedKeys`, below): «إيجار يومي»
 * is stored as «للإيجار», with no unit. Both of them read these keys through it.
 */
export function catalogueKeys(data) {
  return {
    categoryKey: data.category || null,
    unitKey: data.unit || null,
    offerType: data.offerType || null,
    offerGroup: data.offerGroup || null,
  };
}

/**
 * A GOOD'S MODE AS ITS DOCUMENT STATES IT, in the shape the database's fold takes (0574, goods B12c).
 *
 * The app writes a good in one of four modes (للبيع, للإيجار, مطلوب للشراء, مطلوب للإيجار), and 0574 folded every
 * good already in the database into them, once. Firestore still holds the old ones («تصفية», «مبادلة», the four
 * old rents, a sale priced by a day), so a load that wrote them as they are would bring them back. Every
 * document is therefore folded on its way in, by the database's own `listing_mode_folded`, the one function
 * 0574's fold used: never a second fold written here.
 *
 * What is stated is what the insert would have stored: a quantity or a lowest order left out is the
 * column's default, 0, and a good with none of the seller's own fields has `{}`, the default of `specs`
 * (`insertRow` leaves a NULL to the default). So the fold sees the row the loader used to write, and a good
 * it does not change is not counted as folded. No unit words: the loader never read any. A migrated good
 * (one of the 623 the old migration moved, `specs.migrated`) is not folded: it waits for its seller's first
 * edit (0574, D3), as the database's own fold leaves it.
 */
export function modeAsSent(data) {
  const specs = { ...(data.specs ?? {}) };
  // The flag becomes a column; what is left of `specs` is the seller's own fields.
  const migrated = specs.migrated === true;
  delete specs.migrated;
  const priceUnit = wireLabel('price_unit', data.priceUnit);
  return {
    migrated,
    offerType: catalogueKeys(data).offerType,
    priceUnit: priceUnit.label,
    priceUnitUnknown: priceUnit.unknown,
    unitKey: catalogueKeys(data).unitKey,
    unitRaw: null,
    quantity: data.quantity ?? 0,
    minOrder: data.minOrder ?? 0,
    specs,
  };
}

// One statement for every caller: the loader (one good at a time), C1 and L5 (the whole export at once).
const FOLD = `
  SELECT x.offer_type, x.price_unit::text AS price_unit, x.unit_key, x.unit_raw,
         x.quantity::text AS quantity, x.min_order::text AS min_order, x.specs::text AS specs,
         (i.offer_type, i.price_unit, i.unit_key, i.unit_raw, i.quantity, i.min_order, i.specs)
           IS DISTINCT FROM (x.offer_type, x.price_unit, x.unit_key, x.unit_raw, x.quantity, x.min_order, x.specs) AS folded
    FROM jsonb_to_recordset($1::jsonb) AS i(n int, migrated boolean, offer_type text, price_unit price_unit,
                                            unit_key text, unit_raw text, quantity numeric, min_order numeric, specs jsonb)
   CROSS JOIN LATERAL (
     SELECT f.offer_type, f.price_unit, f.unit_key, f.unit_raw, f.quantity, f.min_order, f.specs
       FROM listing_mode_folded(i.offer_type, i.price_unit, i.unit_key, i.unit_raw, i.quantity, i.min_order, i.specs) f
      WHERE NOT i.migrated
     UNION ALL
     SELECT i.offer_type, i.price_unit, i.unit_key, i.unit_raw, i.quantity, i.min_order, i.specs
      WHERE i.migrated) x
   ORDER BY i.n`;

/**
 * Each good's mode as the loader writes it: `modeAsSent` folded by `listing_mode_folded` (the table owner's
 * alone, as the loader is), one statement for any number of goods, in the order given. `folded` says the
 * fold changed something. The numbers and `specs` come back as the database's own text, so a caller compares
 * them as the database stored them.
 */
export async function foldModes(sql, sents) {
  if (!sents.length) return [];
  const { rows } = await sql.query(FOLD, [JSON.stringify(sents.map((s, n) => ({
    n, migrated: s.migrated, offer_type: s.offerType, price_unit: s.priceUnit, unit_key: s.unitKey,
    unit_raw: s.unitRaw, quantity: s.quantity, min_order: s.minOrder, specs: s.specs,
  })))]);
  if (rows.length !== sents.length) {
    throw new Error(`the fold answered ${rows.length} good(s) of ${sents.length}`);
  }
  return rows.map((r) => ({
    offerType: r.offer_type, priceUnit: r.price_unit, unitKey: r.unit_key, unitRaw: r.unit_raw,
    quantity: r.quantity, minOrder: r.min_order, specs: r.specs, folded: r.folded,
  }));
}

/** The catalogue keys the insert sends, the fold's offer and unit included: what C1 asks the catalogue. */
export function loadedKeys(data, mode) {
  return { ...catalogueKeys(data), offerType: mode.offerType, unitKey: mode.unitKey };
}

export function normaliseGood(g) {
  const d = g.data ?? {};
  const owner = g.path.split('/')[1];
  const heavy = d.wasLargeEquipment === true;
  return {
    ownerPhone: owner,
    contactPhone: d.phone ?? owner,
    title: String(d.name ?? '').slice(0, 200),
    description: String(d.comment ?? '').slice(0, 2000),
    category: heavy ? HOLDING_EQUIPMENT : HOLDING_MATERIAL,
    offerType: 'sale', offerGroup: 'sale',
    price: typeof d.price === 'number' ? d.price : null,
    priceText: typeof d.price === 'string' ? d.price : null,
    city: d.location, images: d.imagesUrl ? [d.imagesUrl] : [],
    date: d.date, status: 'pending',
    // Raw: `insertOne` reads it as both apps read a good's `isAvailable` (`asBool`), and flags it (LB-1b).
    isActive: d.isAvailable,
    specs: { migrated: true },
    legacySlug: `${owner}__${g.id}`,
  };
}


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
  // The rest of `goods` — the ones a listing already names. They are in the
  // database as those listings, so this loader creates nothing from them, and
  // that is a decision worth a row rather than a subtraction.
  const claimedGoods = goods.filter((g) => !unmigrated.includes(g));

  if (done.size) log(`  resuming: ${done.size} already loaded, ${docs.length + unmigrated.length} to go`);
  const q = new Quarantine(sql, runId);
  const cleared = await q.clearOpen(source, docs.map((d) => d.path), REASONS_HERE)
                // EVERY good, not just the unmigrated ones: the claimed ones now
                // leave a row too, and a re-run that clears only half of what it
                // writes accumulates the other half on every pass.
                + await q.clearOpen('*/goods', goods.map((g) => g.path), REASONS_HERE);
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
    else if (city === null) {
      q.flag('city_unmapped');
      // The string, not only the count — see `accounts`.
        await q.addPart(sourceCollection, `${sourcePath}#location`, 'location_unresolved',
                        String(data.city ?? ''),
                        JSON.stringify({ city: data.city ?? null }));
    }
    // The recovered district, when the location string carried one.
    //
    // «جده حي البوادي» resolves to Jeddah AND to البوادي in one step, and
    // this used to throw the second half away and re-derive from the
    // document's own district field — usually empty on those rows, so the
    // district the recovery had just identified was discarded. `place.mjs`
    // returns it for exactly this reason.
    const district = (await place.city(data.city)).district
      ?? await place.district(data.district, city);
    if (data.district && district === null) q.flag('district_unmapped');

    // The switch, read as both apps read it (`asBool`): `0` and "false" are off (rev, LB-1b).
    const active = readBool(data.isActive, true);
    if (active.unknown) q.flag('boolean_value_coerced');

    // Counted once per listing, after the insert reads the last of its enums: a listing with an
    // unknown condition, unit, scope, deal status and status was five, where every other loader
    // counts the document (LB-4).
    let enumsUnknown = false;
    const wire = (column, value) => {
      const { label, unknown } = wireLabel(column, value);
      if (unknown) enumsUnknown = true;
      return label;
    };

    // DELIVERY, decided the way Firestore decided it. Firestore stores `deliveryAvailable`
    // and `deliveryScope` apart, the old publish form let them disagree («بدون توصيل» with
    // «التوصيل متاح» ticked), and the card and the delivery filter followed the BOOLEAN
    // (`listing.ts`: "the indexed half always won"). Postgres keeps only the scope —
    // `delivery_available` is GENERATED from it (0090) — so the loader writes the scope
    // the boolean implies:
    //   boolean not true, scope says it delivers  → scope `none`, flagged
    //   boolean true, scope says it does not      → cannot be said; scope kept, flagged
    // (`mokawlon-47`, 6a audit: the loader never read the boolean.)
    let deliveryScope = wire('delivery_scope', data.deliveryScope);
    const delivers = DELIVERING.has(deliveryScope);
    if (data.deliveryAvailable !== true && delivers) {
      deliveryScope = 'none';
      q.flag('delivery_disagrees');
    } else if (data.deliveryAvailable === true && !delivers) {
      q.flag('delivery_disagrees');
    }

    // PRICE. A number, or the seller's words — and when the words parse, the number the
    // words say. `listings_check5` requires `price` to equal `parse_loose_price(price_text)`
    // whenever the words parse, so words like «5000» beside no number (every `goods` price
    // typed as a string, which `normaliseGood` puts in `priceText`) failed the INSERT and,
    // the load being one transaction, every listing with it. The words win a disagreement,
    // which is that CHECK's own rule; it is flagged. (`mokawlon-47`, 6a audit, built.)
    let price = statedPrice(data.price);
    if (typeof data.priceText === 'string' && data.priceText.trim() !== '') {
      const { rows: [p] } = await sql.query('SELECT round(parse_loose_price($1), 2)::text AS v', [data.priceText]);
      if (p.v !== null) {
        if (price !== null && Number(price.toFixed(2)) !== Number(p.v)) q.flag('price_disagrees_with_words');
        price = Number(p.v);
      }
    }

    // THE MODE, folded into one of the app's four as 0574 folded the goods already loaded (`modeAsSent`):
    // the offer, the price's period, the unit, the quantities and an old rent's operator. Counted once per
    // good the fold changed. An unknown price unit loads as none, flagged as every unknown wire name is.
    const sent = modeAsSent(data);
    const migrated = sent.migrated;
    if (sent.priceUnitUnknown) enumsUnknown = true;
    const [mode] = await foldModes(sql, [sent]);
    if (mode.folded) q.flag('mode_folded');
    const keys = loadedKeys(data, mode);

    // THE STATUS, as Firebase read it (`enum-read.mjs`): an approval only when it is exact, since
    // both boards matched it with `==`, and anything else the type does not list as the app showed it
    // (`listing_model.dart`: trimmed, pending), flagged. It went into its cast raw before LB, and one
    // such value rolled back the whole load. A good is always pending (above), so this is listings only.
    const status = readEnum(MODERATION_STATUS, data.status);
    if (status.unknown) enumsUnknown = true;
    // A LISTING WITH NO READABLE DATE — none, a blank, words such as «قبل يومين», none of the shapes this
    // data uses, or a year outside 1 to 9999 — loads at the stand-in, 1 January 2000, Riyadh, never the
    // load's clock (LB-6a). At `posted_at`'s `DEFAULT now()`
    // every such row, a good's included, shared the load's one instant, the newest in the table: page one
    // of every newest-first board, the homepage strip and the sitemap (0321's run), posted that day to
    // anyone reading its date, for an advert of unknown age. At the stand-in it sorts last, as an undated
    // project does (OC-3), and the board's posted-after filter never counts it as recent. Firestore
    // records no other time of an advert's content, so the same time is its `updated_at`, which H10 orders
    // the pending queue by, oldest first, and the sitemap tells a crawler as its last change: the source's
    // time, not the load's one instant, and an undated advert waits first. Flagged; the source's text is in
    // `legacy_date_text`.
    const dated = parseDate(data.date);
    if (dated === null) q.flag('post_time_assumed');
    const posted = dated ?? UNDATED_PHOTO_AT;
    // An APPROVED listing needs a review time (`status <> 'approved' OR reviewed_at IS NOT NULL`, 0090),
    // and Firestore may hold none. The posting time stands in, the earliest the review can have been,
    // itself the stand-in when undated; flagged, as the properties loader does.
    const recorded = parseDate(data.reviewedAt);
    const reviewedAt = recorded ?? (status.value === 'approved' ? posted : null);
    if (recorded === null && status.value === 'approved') q.flag('review_time_assumed');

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
      category_key: keys.categoryKey,
      offer_type: keys.offerType,
      offer_group: keys.offerGroup,
      was_large_equipment: heavy,
      condition: wire('condition', data.condition),
      brand: data.brand || null, model: data.model || null,
      quantity: mode.quantity,
      unit_key: keys.unitKey,
      min_order: mode.minOrder,
      // Zero is Firestore's «السعر عند الطلب», not a price (`price.mjs`); words that parse
      // set it too — see PRICE above.
      price,
      price_unit: mode.priceUnit,
      price_negotiable: data.priceNegotiable === true,
      price_text: data.priceText || null,
      vat_included: data.vatIncluded === true,
      city_id: city, region_id: region, district_id: district,
      location_raw: city ? null : (String(data.city ?? '').trim() || null),
      district_raw: district ? null : (data.district || null),
      location_url: data.locationUrl || null,
      delivery_scope: deliveryScope,
      specs: mode.specs,
      status: status.value,
      deal_status: wire('deal_status', data.dealStatus),
      review_note: data.reviewNote || null,
      reviewed_at: reviewedAt,
      reviewed_by: byPhone.get(data.reviewedBy) ?? null,
      is_active: active.value,
      posted_at: posted, updated_at: posted, legacy_date_text: data.date ?? null,
      expires_at: parseDate(data.expiresAt),
    }, 'id', { status: 'moderation_status', deal_status: 'listing_deal_status',
               condition: 'listing_condition', price_unit: 'price_unit',
               delivery_scope: 'delivery_scope' });
    if (enumsUnknown) q.flag('enum_value_unknown');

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
    await insertOne(g.path, '*/goods', normaliseGood(g),
                    (g.data ?? {}).wasLargeEquipment === true);
    fromGoods++;
  }

  log(`  listings=${loaded} (${fromGoods} from unmigrated goods) images=${images}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  // Recorded last, so a failure earlier does not leave 623 rows behind.
  for (const g of claimedGoods) {
    await q.expected('*/goods', g.path, 'good_already_a_listing',
                     'a listings document names it through legacySlug', null);
  }

  return { sourceRows: docs.length + goods.length, loaded,
           quarantined: q.total, flags: q.flags };
}
