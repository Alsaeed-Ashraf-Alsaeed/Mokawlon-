// منصة مقاولون — the DEMO SEED for the shared test server (owner, 12 Nov 2026: «seed a lot of actual makes sense data to the
// production server … the images should be actual homes and properties and contractors … so I test the app on prod with actual
// data», «seed about 50 of everything», «do whatever for the seeded data»). The shared server's data is erased when the app ships.
//
//   DATABASE_URL=<the OWNER url> STORE_PUBLIC_BASE=<the files host> node seeds/demo/seed.mjs up [--dry-run] [--seed=N]
//   DATABASE_URL=<the OWNER url> node seeds/demo/seed.mjs down
//
// WHAT IT WRITES (about): 50 contractors with trades, service areas and a portfolio; 40 customers; 14 property publishers and
// 10 suppliers; 50 property ads (live, wanted, and a few taken and RATED through a confirmed deal); 80 projects (50 open with
// quotes, the rest hired, in progress or done and rated both ways); 50 goods listings. Photos are the curated, openly licensed set
// in images.json (credits in CREDITS.md), served from the store under public/images/t2_demo-<id>[_m|_s].webp — uploaded
// separately (README.md); avatars are generated initials. NO real person, NO real phone: every phone is generated at run time as
// +9669 and eight digits, which no sign-in accepts (norm_phone() takes 966 only before a 5), so no seeded account can be signed
// into and no code is ever sent to anybody.
//
// HOW: direct SQL as the OWNER role, in ONE transaction that first declares `app.role = etl` (the loader's declaration,
// backend/etl/src/load.mjs): the moderators are not told, approved rows may be inserted, no notification is written. The
// triggers that keep the product's counters still run (ratings, quote counts, the photo floors, owner visibility), so nothing
// counted is written by hand. What the declaration lets through that the app would refuse is held by THIS script instead: every
// spec passes the product's own filter, every (type, offer) pair comes from the catalogue's own table, and the seed's test
// (test/seed-demo.test.mjs) checks the rest.
//
// EVERY ROW HANGS OFF A TAGGED ACCOUNT (accounts.legacy_serial = 'demo-seed:v1'), so `down` (unseed.sql) removes the lot with
// one DELETE and the cascades, and `up` runs `down` first: a second `up` replaces the first, with fresh dates.
import pg from 'pg';
import { randomBytes, randomInt } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCatalogue } from '../../../core/src/spec-filter.ts';
import { filterSpecs } from '../../../core/src/property-detail.ts';
import { filterRequestSpecs } from '../../../core/src/request-detail.ts';
import { filterListingSpecs } from '../../../core/src/listing-detail.ts';
import * as W from './words.mjs';
import { candidateSpecs } from './specs.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TAG = 'demo-seed:v1';
const DAY = 86_400_000;

// ---------------------------------------------------------------------------------------------------------------------------
// ids, phones, slugs
// ---------------------------------------------------------------------------------------------------------------------------
/** A version-7 uuid stamped with `ms`, so ids sort like the times they were made (as the database's own uuidv7()). */
export function uuidv7(ms) {
  const b = randomBytes(16);
  const t = BigInt(Math.max(0, Math.floor(ms)));
  for (let i = 0; i < 6; i++) b[i] = Number((t >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70; b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/** +9669 and eight digits: 966 not followed by a 5 is no Saudi mobile, and every sign-in door refuses it. Generated, never stored in a file. */
const phone = () => `+9669${String(randomInt(0, 100_000_000)).padStart(8, '0')}`;
const ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const slugOf = (text, id) => {
  let n = parseInt(id.replace(/-/g, '').slice(-8), 16) >>> 0, tail = '';
  for (let i = 0; i < 6; i++) { tail = ALPHABET[n % 31] + tail; n = Math.floor(n / 31); }
  const words = String(text).replace(/[ً-ْـ]/g, '').replace(/[^ء-يA-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '').split('-').filter(Boolean).slice(0, 5).join('-');
  return `${words.slice(0, 60) || 'عنصر'}-${tail}`;
};
const iso = (ms) => new Date(ms).toISOString();
const dateOnly = (ms) => iso(ms).slice(0, 10);

// ---------------------------------------------------------------------------------------------------------------------------
// the catalogue, read at run time: nothing here invents a key the database does not have
// ---------------------------------------------------------------------------------------------------------------------------
export async function readSeedCatalogue(db) {
  const rows = async (sql) => (await db.query(sql)).rows;
  const CITY_NAMES = ['الرياض', 'جدة', 'الدمام', 'الخبر', 'المدينة المنورة', 'بريدة', 'الطائف', 'أبها', 'تبوك', 'الهفوف', 'حائل', 'جازان',
    'ينبع', 'نجران', 'خميس مشيط', 'الظهران', 'الجبيل'];
  const cities = await rows(`SELECT c.id, c.region_id, c.name_ar, c.lat, c.lng,
      coalesce((SELECT array_agg(d.id ORDER BY d.ordinal) FROM districts d WHERE d.city_id = c.id), '{}') AS districts,
      coalesce((SELECT array_agg(d.name_ar ORDER BY d.ordinal) FROM districts d WHERE d.city_id = c.id), '{}') AS district_names
     FROM cities c WHERE c.name_ar = ANY('{${CITY_NAMES.join(',')}}') AND c.lat IS NOT NULL AND c.lng IS NOT NULL`);
  const required = new Map();
  for (const r of await rows("SELECT catalogue, owner_key, key FROM spec_fields WHERE required")) required.set(`${r.catalogue}:${r.owner_key}:${r.key}`, true);
  const withRequired = (cat, catalogue) => ({ ...cat, required: { get: (k) => required.get(`${catalogue}:${k}`) } });
  const families = new Map((await rows('SELECT key, family_key FROM listing_groups')).map((r) => [r.key, r.family_key]));
  const scopes = new Map((await rows('SELECT key, group_key FROM project_scopes')).map((r) => [r.key, r.group_key]));
  return {
    cities: cities.map((c) => ({ ...c, lat: Number(c.lat), lng: Number(c.lng) })),
    trades: new Map((await rows('SELECT id, label FROM trades')).map((r) => [r.label, Number(r.id)])),
    projectTypes: await rows('SELECT key, family_key, label FROM project_types ORDER BY ordinal'),
    projectTypeTrades: (await rows('SELECT type_key, trade_id FROM project_type_trades ORDER BY type_key, ordinal'))
      .reduce((m, r) => m.set(r.type_key, [...(m.get(r.type_key) ?? []), Number(r.trade_id)]), new Map()),
    propertyOffers: new Set((await rows('SELECT type_key, offer_key FROM property_type_offers')).map((r) => `${r.type_key}:${r.offer_key}`)),
    propertyOfferGroup: new Map((await rows('SELECT key, group_key FROM property_offer_types')).map((r) => [r.key, r.group_key])),
    listingOffers: new Set((await rows('SELECT type_key, offer_key FROM listing_type_offers')).map((r) => `${r.type_key}:${r.offer_key}`)),
    listingOfferGroup: new Map((await rows('SELECT key, group_key FROM listing_offer_types')).map((r) => [r.key, r.group_key])),
    listingUnits: (await rows('SELECT type_key, unit_key FROM listing_type_units')).reduce((m, r) => m.set(r.type_key, [...(m.get(r.type_key) ?? []), r.unit_key]), new Map()),
    listingTypes: new Map((await rows('SELECT key, label FROM listing_types')).map((r) => [r.key, r.label])),
    scopes,
    families,
    spec: {
      property: withRequired(await readCatalogue(db, 'property', 'property_types', 'group_key'), 'property'),
      project: withRequired(await readCatalogue(db, 'project', 'project_types', 'family_key'), 'project'),
      listing: withRequired(await readCatalogue(db, 'listing', 'listing_types', 'group_key'), 'listing'),
    },
  };
}

/** Specs through the product's own filter, capped below the table's key limit; required keys are always generated. */
function propertySpecs(r, cat, type, offerGroup) {
  return cap(filterSpecs(cat.spec.property, type, offerGroup, candidateSpecs(r, cat.spec.property, type)), 36);
}
function requestSpecs(r, cat, type, scope) {
  return cap(filterRequestSpecs(cat.spec.project, cat.scopes, type, scope, candidateSpecs(r, cat.spec.project, type)), 36);
}
function listingSpecs(r, cat, type, offerGroup) {
  return cap(filterListingSpecs(cat.spec.listing, cat.families, type, offerGroup, candidateSpecs(r, cat.spec.listing, type)), 50);
}
const cap = (specs, n) => Object.fromEntries(Object.entries(specs).slice(0, n));

// ---------------------------------------------------------------------------------------------------------------------------
// the plan: every row, built in memory before anything is written
// ---------------------------------------------------------------------------------------------------------------------------
const CITY_WEIGHT = { 'الرياض': 30, 'جدة': 16, 'الدمام': 7, 'الخبر': 5, 'المدينة المنورة': 6, 'بريدة': 4, 'الطائف': 3, 'أبها': 3, 'تبوك': 3,
  'الهفوف': 3, 'حائل': 2, 'جازان': 2, 'ينبع': 2, 'نجران': 1, 'خميس مشيط': 2, 'الظهران': 2, 'الجبيل': 2 };

/**
 * Two ads of two DIFFERENT publishers, so the guest's banner and chats name two people (since 0436 one pair could also talk about
 * two ads, one conversation per advert; the demo keeps the two tasks with two people), the first in `open` order, taken OUT of
 * `open` so no other guest is handed them (an ad holds one open proposal). Null when two are not left; `open` is then as it was.
 */
export function takeTwoPublishers(open) {
  if (open.length === 0) return null;
  const j = open.findIndex((p) => p.owner_id !== open[0].owner_id);
  if (j < 0) return null;
  const pair = [open[0], open[j]];
  open.splice(j, 1); open.splice(0, 1); // j > 0: the later one first
  return pair;
}

/**
 * The goods listings, cycled to fifty: [category, offer, title, unit]. Every one that is not wanted is a category the curated
 * photo set has pictures OF (images.json subjects are category keys), so no listing shows another thing's photo.
 */
export const GOODS = [
  ['cement', 'sale', 'أسمنت بورتلاند مقاوم', 'طبلية'], ['concreteBlock', 'sale', 'بلك أسمنتي ٢٠ سم', 'طبلية'], ['rebar', 'sale', 'حديد تسليح ١٢ ملم', 'طن'],
  ['ceramicPorcelain', 'sale', 'بورسلين ٦٠×١٢٠ لامع', 'متر مربع'], ['redBrick', 'sale', 'طوب أحمر ٢٠ سم للجدران', null], ['ceramicPorcelain', 'sale', 'سيراميك أرضيات ٦٠×٦٠ مطفي', 'متر مربع'],
  ['pipesFittings', 'sale', 'مواسير PPR مع الوصلات', null], ['cablesWires', 'sale', 'كابلات نحاس ٤ ملم', null], ['concreteBlock', 'sale', 'بلك أسمنتي معزول ١٥ سم', 'طبلية'],
  ['cablesWires', 'sale', 'أسلاك كهرباء ٢٫٥ ملم', null], ['redBrick', 'sale', 'طوب أحمر مفرغ', null], ['pipesFittings', 'sale', 'مواسير صرف ٤ إنش', null],
  ['excavator', 'dailyRent', 'حفار ٣٢٠ للإيجار اليومي', 'يوم'], ['mobileCrane', 'dailyRent', 'كرين ٢٥ طن للإيجار اليومي', 'يوم'], ['backhoeLoader', 'dailyRent', 'حفار خلفي جي سي بي', 'يوم'],
  ['mobileCrane', 'withOperator', 'كرين ٥٠ طن مع مشغل', 'يوم'], ['forklift', 'monthlyRent', 'رافعة شوكية ٣ طن', null], ['concreteMixer', 'dailyRent', 'خلاطة خرسانة موقع', 'يوم'],
  ['generatorSet', 'monthlyRent', 'مولد كهرباء ٦٠ ك.ف.أ', null], ['scaffoldFrame', 'monthlyRent', 'سقالات حديد', null], ['backhoeLoader', 'withOperator', 'حفار خلفي مع مشغل', 'يوم'],
  ['concreteMixer', 'sale', 'خلاطة خرسانة مستعملة بحالة جيدة', null], ['generatorSet', 'dailyRent', 'مولد كهرباء ٢٠ ك.ف.أ', 'يوم'], ['powerTool', 'sale', 'عدة كهربائية متكاملة', null],
  ['cement', 'wantedBuy', 'مطلوب أسمنت بكميات', null], ['rebar', 'wantedBuy', 'مطلوب حديد تسليح', null], ['excavator', 'wantedRent', 'مطلوب حفار لمدة أسبوع', null],
];

/** A guest's two chats, as [the guest speaks, ms after the chat opened | 'proposed' (the deal's moment), text]. */
const HOUR = 3_600_000;
const GUEST_CHAT_OPEN = [
  [true, 0, 'السلام عليكم، هل العقار ما زال متاحًا؟'],
  [false, HOUR, 'وعليكم السلام، نعم متاح. متى تناسبك المعاينة؟'],
  [true, DAY, 'عاينته اليوم وأعجبني، واتفقنا على السعر.'],
  [false, 'proposed', 'ممتاز، أرسلت لك طلب التأكيد هنا في المحادثة.'],
];
const GUEST_CHAT_CONFIRMED = [
  [true, 0, 'مرحبًا، أرغب في معاينة العقار.'],
  [false, 2 * HOUR, 'أهلًا بك، المعاينة متاحة مساءً والموقع في الإعلان.'],
  [true, DAY, 'تمت المعاينة واتفقنا، شكرًا لك.'],
  [false, 'proposed', 'شكرًا لثقتك، وبالتوفيق في سكنك الجديد.'],
];

/**
 * `images`: the curated set ([{id, pool, subject, trade}]), `base`: the files host, `now`: the instant the dates count back
 * from, `guests`: [{id}] of real accounts to hand a deal to answer and a deal to rate. Returns {tables: {name: rows}, hires: […], deals: […]} — the rows `load` writes, in its order.
 */
export function plan({ cat, images, base, now, seed = 20261112, guests = [] }) {
  const r = W.rng(seed);
  const url = (id) => `${base.replace(/\/+$/, '')}/public/images/t2_${id}.webp`;
  const byPool = (pool, subject, trade) => images.filter((i) => i.pool === pool && (!subject || i.subject === subject) && (!trade || i.trade === trade));
  const photos = (list, n, fallback) => {
    const from = list.length ? list : fallback;
    return from.length ? r.some(from, n).map((i) => url(i.id)) : [];
  };
  const cityOf = () => {
    const name = r.weighted(Object.fromEntries(cat.cities.map((c) => [c.name_ar, CITY_WEIGHT[c.name_ar] ?? 1])));
    return cat.cities.find((c) => c.name_ar === name);
  };
  const districtOf = (c) => (c.districts.length ? r.int(0, c.districts.length - 1) : -1);
  const pointNear = (c) => `(${(c.lng + (r.next() - 0.5) * 0.08).toFixed(5)},${(c.lat + (r.next() - 0.5) * 0.07).toFixed(5)})`;
  const ago = (dLo, dHi) => now - r.int(dLo * 24, dHi * 24) * 3_600_000;
  const T = {
    accounts: [], contractor_profiles: [], contractor_trades: [], contractor_service_areas: [], contractor_portfolio: [],
    contractor_portfolio_photos: [], properties: [], property_images: [], requests: [], request_trades: [], request_photos: [],
    applications: [], listings: [], listing_images: [], conversations: [], advert_contacts: [], property_deals: [],
    property_reviews: [], messages: [],
  };
  const account = (kind, name, c, created, extra = {}) => {
    const id = uuidv7(created);
    T.accounts.push({ id, phone: phone(), name, slug: slugOf(name, id), city_id: c.id, region_id: c.region_id,
      image_url: extra.image_url ?? '', about_me: extra.about_me ?? '', signed_up_as: kind,
      verification_status: extra.verified ? 'verified' : 'unverified', verified_at: extra.verified ? iso(created + 20 * DAY) : null,
      legacy_serial: TAG, created_at: iso(created) });
    return id;
  };

  // ---- contractors
  const contractors = [];
  for (let k = 0; k < 50; k++) {
    const trade = W.TRADES[k % W.TRADES.length];
    const primary = cat.trades.get(trade.label);
    if (primary === undefined) continue;
    const c = cityOf();
    const created = ago(60, 600);
    const founded = r.int(2005, 2023), team = r.int(3, 40);
    const firm = r.chance(0.75);
    const name = firm ? W.firmName(r, trade.activity) : W.personName(r);
    const about = [W.ABOUT[0].replace('{trade}', trade.activity.replace(/^ل/, '')).replace('{founded}', W.arabicDigits(founded))
      .replace('{team}', W.arabicDigits(team)).replace('{city}', c.name_ar), ...r.some(W.ABOUT.slice(1), r.int(2, 3))].join(' ');
    const id = account('contractor', name, c, created, { image_url: url(W.avatarId(name, k)),
      about_me: about, verified: r.chance(0.45) });
    const also = trade.also.map((l) => cat.trades.get(l)).filter((t) => t !== undefined);
    const trades = [primary, ...r.some(also, r.int(1, Math.min(2, also.length)))];
    contractors.push({ id, k, trade, trades, city: c, created });
    T.contractor_profiles.push({ account_id: id, is_available: r.chance(0.88), hourly_rate_text: `${W.arabicDigits(r.int(4, 15) * 10)} ريال للساعة`,
      services_freetext: r.some(trade.work, 2), team_size: team, founded_year: founded,
      min_project_value: r.int(1, 10) * 5000, max_project_value: r.int(20, 300) * 10000, created_at: iso(created) });
    trades.forEach((t, i) => T.contractor_trades.push({ account_id: id, trade_id: t, ordinal: i + 1, is_primary: i === 0 }));
    const areas = [c, ...r.some(cat.cities.filter((x) => x.id !== c.id && x.region_id === c.region_id), r.int(0, 2))];
    areas.forEach((a, i) => T.contractor_service_areas.push({ account_id: id, city_id: a.id, is_primary: i === 0 }));
    // One shuffled draw for the whole portfolio, the trade's own photos first: a photo appears once per contractor (the table holds
    // (account, cover) unique, and a gallery repeating a picture reads as fake).
    const own = byPool('work', null, trade.photo);
    const deck = [...r.some(own, own.length), ...r.some(byPool('work').filter((i) => !own.includes(i)), 12)].map((i) => url(i.id));
    for (let p = 0; p < r.int(2, 4); p++) {
      const pc = r.chance(0.8) ? c : r.pick(areas);
      const d = districtOf(pc);
      const pics = deck.splice(0, r.int(1, 2));
      if (!pics.length) break;
      const pid = uuidv7(created + (p + 1) * 9 * DAY);
      const title = `${r.pick(trade.work)}${d >= 0 ? ` في حي ${pc.district_names[d]}` : ` في ${pc.name_ar}`}`.slice(0, 120);
      T.contractor_portfolio.push({ id: pid, account_id: id, ordinal: p + 1, title, note: `${r.pick(trade.work)} بخامات ممتازة وتسليم في الموعد.`,
        image_url: pics[0], trade_ids: [primary], city_id: pc.id, completed_on: dateOnly(ago(20, 900)),
        project_value: r.int(2, 200) * 5000, created_at: iso(created + (p + 1) * 9 * DAY) });
      pics.slice(1).forEach((u, i) => T.contractor_portfolio_photos.push({ portfolio_id: pid, ordinal: i + 2, image_url: u }));
    }
  }

  // ---- customers, publishers, suppliers
  const customers = [];
  for (let k = 0; k < 40; k++) { const c = cityOf(); customers.push({ id: account('customer', W.personName(r), c, ago(30, 500)), city: c }); }
  const publishers = [];
  for (let k = 0; k < 14; k++) {
    const c = cityOf(), broker = k < 4;
    const name = broker ? `مكتب ${r.pick(['دار', 'بيت', 'أرض', 'ركن', 'سما', 'الديرة'])} ${r.pick(['العقار', 'الإعمار', 'الأمان', 'الريادة'])} للعقارات` : W.personName(r);
    publishers.push({ id: account('customer', name, c, ago(40, 500)), city: c, broker });
  }
  const suppliers = [];
  for (let k = 0; k < 10; k++) {
    const c = cityOf(), equipment = k >= 6;
    const name = `${r.pick(['مؤسسة', 'شركة'])} ${r.pick(['البناء', 'الصرح', 'الأساس', 'المتين', 'الرواسي'])} ${equipment ? 'لتأجير المعدات' : 'لمواد البناء'}`;
    suppliers.push({ id: account('customer', name, c, ago(40, 500)), city: c, equipment });
  }

  // ---- property ads
  const PROPS = [
    ...Array(9).fill(['villa', 'sale']), ...Array(7).fill(['apartment', 'sale']), ...Array(7).fill(['residentialLand', 'sale']),
    ['floor', 'sale'], ['floor', 'sale'], ['duplex', 'sale'], ['commercialLand', 'sale'], ['residentialBuilding', 'sale'],
    ...Array(6).fill(['apartment', 'yearlyRent']), ['villa', 'yearlyRent'], ['villa', 'yearlyRent'], ['shop', 'yearlyRent'], ['shop', 'yearlyRent'],
    ['shop', 'yearlyRent'], ['office', 'yearlyRent'], ['office', 'yearlyRent'], ['warehouse', 'yearlyRent'], ['chalet', 'dailyRent'],
    ['apartment', 'wantedBuy'], ['villa', 'wantedBuy'], ['residentialLand', 'wantedBuy'], ['apartment', 'wantedRent'], ['apartment', 'wantedRent'],
  ];
  const TYPE_WORD = { villa: 'فيلا', apartment: 'شقة', residentialLand: 'أرض سكنية', floor: 'دور', duplex: 'دوبلكس', commercialLand: 'أرض تجارية',
    residentialBuilding: 'عمارة سكنية', shop: 'محل', office: 'مكتب', warehouse: 'مستودع', chalet: 'شاليه' };
  const OFFER_WORD = { sale: 'للبيع', yearlyRent: 'للإيجار السنوي', dailyRent: 'للإيجار اليومي', wantedBuy: 'مطلوب للشراء', wantedRent: 'مطلوب للإيجار' };
  const PRICE = { villa: [1_400_000, 4_800_000, 50_000], apartment: [420_000, 1_100_000, 10_000], residentialLand: [600_000, 3_200_000, 25_000],
    floor: [700_000, 1_600_000, 25_000], duplex: [1_100_000, 2_200_000, 25_000], commercialLand: [2_000_000, 9_000_000, 100_000],
    residentialBuilding: [3_000_000, 8_000_000, 100_000] };
  const RENT = { apartment: [25_000, 65_000, 1000], villa: [70_000, 160_000, 5000], shop: [40_000, 160_000, 5000], office: [30_000, 120_000, 5000],
    warehouse: [60_000, 200_000, 5000], chalet: [800, 2500, 100] };
  const priced = ([lo, hi, step]) => lo + r.int(0, Math.floor((hi - lo) / step)) * step;
  const interiorsFor = { villa: ['living', 'majlis', 'kitchen', 'bedroom', 'bathroom', 'dining-room', 'stairs-hall'],
    apartment: ['living', 'kitchen', 'bedroom', 'bathroom', 'dining-room'], floor: ['living', 'kitchen', 'bedroom', 'dining-room'],
    duplex: ['living', 'kitchen', 'bedroom', 'stairs-hall'], chalet: ['living', 'bedroom'] };
  const exteriorFor = { villa: 'villa-exterior', apartment: 'apartment-building', floor: 'villa-exterior', duplex: 'villa-exterior',
    residentialBuilding: 'apartment-building', chalet: 'villa-exterior' };
  const takenAds = [];
  PROPS.forEach(([type, offer], k) => {
    if (!cat.propertyOffers.has(`${type}:${offer}`)) return;
    const group = cat.propertyOfferGroup.get(offer);
    const pub = publishers[k % publishers.length];
    const c = pub.city, d = districtOf(c);
    const posted = ago(1, 40);
    const id = uuidv7(posted);
    const wanted = group === 'wanted';
    const where = d >= 0 ? `في حي ${c.district_names[d]}` : `في ${c.name_ar}`;
    const title = `${TYPE_WORD[type]} ${OFFER_WORD[offer]} ${where}${wanted ? '' : ` — ${r.pick(W.FEATURES)}`}`.slice(0, 80);
    const specs = propertySpecs(r, cat, type, group);
    const area = type.includes('Land') ? r.int(12, 40) * 25 : r.int(10, 60) * 10;
    let pics = [];
    if (!wanted) {
      const ext = byPool('exterior', exteriorFor[type]), interior = (interiorsFor[type] ?? []).flatMap((s) => byPool('interior', s));
      const landish = byPool('land');
      pics = type.includes('Land') ? photos(landish, r.int(3, 4), byPool('exterior'))
        : ['shop', 'office', 'warehouse'].includes(type) ? [...photos(byPool('land', type), 2, []),
          ...photos(landish.filter((i) => i.subject !== 'vacant-land' && i.subject !== type), r.int(1, 2), byPool('interior'))]
          : [...photos(ext, r.int(1, 2), byPool('exterior')), ...photos(interior, r.int(2, 4), byPool('interior'))];
      if (pics.length < 3) pics = [...pics, ...photos(byPool('interior'), 3 - pics.length, images)];
    }
    // The last four sale ads with photos are TAKEN: a confirmed deal, the ad closed, and the taker's rating of the publisher.
    const taken = !wanted && group === 'sale' && takenAds.length < 4 && k >= 20 && k % 2 === 0;
    T.properties.push({ id, owner_id: pub.id, slug: slugOf(title, id), title,
      description: `${TYPE_WORD[type]} ${where} بمدينة ${c.name_ar}. ${wanted ? 'أبحث عن عرض مناسب بسعر معقول وتواصل عبر التطبيق.' : `${r.pick(W.FEATURES)}، ${r.pick(W.FEATURES)}. للتواصل عبر محادثة التطبيق.`}`,
      advertiser_role: pub.broker ? 'broker' : 'owner', property_type: type, offer_type: offer, offer_group: group,
      city_id: c.id, region_id: c.region_id, district_id: d >= 0 ? c.districts[d] : null, location: pointNear(c),
      national_address: wanted ? '' : `${r.pick(['RHMA', 'RRKB', 'JEDA', 'DMMB', 'KHBA', 'MDNA'])}${r.int(1000, 9999)}`,
      area, price: wanted ? null : (group === 'rent' ? priced(RENT[type] ?? [30_000, 90_000, 1000]) : priced(PRICE[type] ?? [500_000, 2_000_000, 10_000])),
      price_negotiable: r.chance(0.6), specs,
      ad_license_number: wanted ? '' : `72${r.int(10_000_000, 99_999_999)}`,
      ad_license_expiry: wanted ? null : dateOnly(now + r.int(60, 500) * DAY),
      fal_license_number: pub.broker ? `11${r.int(10_000_000, 99_999_999)}` : '',
      status: 'approved', reviewed_at: iso(posted + 3_600_000), is_active: true, posted_at: iso(posted),
      expires_at: iso(now + r.int(60, 90) * DAY), deal_status: taken ? 'closed' : 'available' });
    pics.forEach((u, i) => T.property_images.push({ property_id: id, ordinal: i + 1, url: u }));
    if (taken) takenAds.push({ id, owner: pub, title, posted });
  });
  // the deals and their ratings: the taker contacted the ad, the publisher proposed, the taker said yes, then rated. Each chat is
  // the AD's own (0436: one conversation per pair and advert, as «مراسلة المعلن» files it), so the deal is shown in it by
  // dealThreadSql's first rank, and the taker's next «مراسلة» on that ad finds it instead of opening an empty thread. Its label
  // is the ad's title, as that door writes it (openThreadByAdvert: the caller's summary, else the advert's title).
  takenAds.forEach((ad, i) => {
    const taker = customers[(i * 7 + 3) % customers.length];
    const proposed = ad.posted + r.int(2, 6) * DAY, answered = proposed + r.int(1, 2) * DAY, written = answered + r.int(1, 4) * DAY;
    const dealId = uuidv7(proposed);
    T.conversations.push({ party_low: [ad.owner.id, taker.id].sort()[0], party_high: [ad.owner.id, taker.id].sort()[1],
      advert_kind: 'property', advert_id: ad.id, project_summary: ad.title, created_at: iso(proposed - DAY) });
    T.advert_contacts.push({ kind: 'property', advert_id: ad.id, owner_id: ad.owner.id, other_id: taker.id, first_at: iso(proposed - DAY) });
    T.property_deals.push({ id: dealId, property_id: ad.id, owner_id: ad.owner.id, taker_id: taker.id, property_title: ad.title,
      state: 'confirmed', proposed_at: iso(proposed), answered_at: iso(answered) });
    T.property_reviews.push({ id: uuidv7(written), deal_id: dealId, property_id: ad.id, subject_id: ad.owner.id, rater_id: taker.id,
      rate: r.pick([5, 5, 4.5, 4]), body: r.pick(W.PROPERTY_REVIEW), written_at: iso(written) });
  });

  // ---- the guests: accounts somebody really signs into on the box, named at run time (never in the tree), since no seeded account
  // can be signed into. Each is handed what the deal banner shows: a publisher's open PROPOSAL on a live sale ad, to answer, and a
  // CONFIRMED deal on another publisher's ad, not yet rated. Each pair gets a short chat, so the thread the banner opens reads as one.
  // Two publishers per guest (two people; takeTwoPublishers), and an ad is handed to one guest only (one open proposal per ad).
  // Each chat is filed under its ad (0436), as the taken ads' are above.
  const forGuests = T.properties.filter((p) => p.offer_group === 'sale' && p.deal_status === 'available');
  guests.forEach((guest) => {
    const picked = takeTwoPublishers(forGuests);
    if (!picked) throw new Error('not enough seeded sale ads left for another guest');
    picked.forEach((ad, j) => {
      const confirmed = j === 1;
      const start = now - (confirmed ? 6 : 2) * DAY;
      const proposed = confirmed ? now - 4 * DAY : now - 3 * 3_600_000;
      const convId = uuidv7(start);
      const [lo, hi] = [ad.owner_id, guest.id].sort();
      T.conversations.push({ id: convId, party_low: lo, party_high: hi, advert_kind: 'property', advert_id: ad.id, project_summary: ad.title,
        created_at: iso(start) });
      T.advert_contacts.push({ kind: 'property', advert_id: ad.id, owner_id: ad.owner_id, other_id: guest.id, first_at: iso(start) });
      (confirmed ? GUEST_CHAT_CONFIRMED : GUEST_CHAT_OPEN).forEach(([guestSpeaks, at, text], m) => {
        const sent = at === 'proposed' ? proposed + (confirmed ? DAY : 0) : start + at;
        T.messages.push({ id: uuidv7(sent + m), conversation_id: convId, sender_id: guestSpeaks ? guest.id : ad.owner_id, text, sent_at: iso(sent + m) });
      });
      T.property_deals.push({ id: uuidv7(proposed), property_id: ad.id, owner_id: ad.owner_id, taker_id: guest.id, property_title: ad.title,
        ...(confirmed ? { state: 'confirmed', proposed_at: iso(proposed), answered_at: iso(proposed + DAY) } : { state: 'proposed', proposed_at: iso(proposed) }) });
      if (confirmed) ad.deal_status = 'closed';
    });
  });

  // ---- projects, quotes, hires
  const hires = [];
  const STATES = [...Array(50).fill('open'), ...Array(6).fill('inProgress'), ...Array(24).fill('completed')];
  const types = cat.projectTypes.filter((t) => !t.key.startsWith('other'));
  STATES.forEach((state, k) => {
    const pt = types[k % types.length];
    const cust = customers[(k * 3) % customers.length];
    const c = r.chance(0.8) ? cust.city : cityOf();
    const d = districtOf(c);
    const published = state === 'open' ? ago(1, 45) : ago(60, 300);
    const id = uuidv7(published - 3_600_000);
    const scope = pt.family_key === 'service'
      ? (pt.key === 'materialsSupply' ? 'supplyOnly' : pt.key === 'designSupervision' ? 'designOnly' : 'maintenanceContract')
      : r.pick(['supplyAndInstall', 'supplyAndInstall', 'labourOnly']);
    const budgetMin = r.int(1, 40) * 5000, budgetMax = budgetMin + r.int(2, 20) * 5000;
    const where = d >= 0 ? `حي ${c.district_names[d]} في ${c.name_ar}` : c.name_ar;
    T.requests.push({ id, customer_id: cust.id, slug: slugOf(`${pt.label} ${c.name_ar}`, id),
      details: `أبحث عن مقاول لـ${pt.label} في ${where}. ${r.pick(['أفضّل من لديه أعمال سابقة مشابهة.', 'المطلوب جدول زمني واضح والتزام بالموعد.', 'أرحب بزيارة الموقع قبل تقديم العرض.'])} ${r.pick(['الميزانية قابلة للنقاش حسب الجودة.', 'أحتاج عرض سعر مفصل بالمواد والمصنعية.', 'يفضّل التنفيذ خلال الشهرين القادمين.'])}`,
      city_id: c.id, region_id: c.region_id, district_id: d >= 0 ? c.districts[d] : null, location: pointNear(c),
      project_type_key: pt.key, contract_scope: scope, specs: requestSpecs(r, cat, pt.key, scope), budget_min: budgetMin, budget_max: budgetMax,
      is_urgent: r.chance(0.1), status: 'open', reviewed_at: iso(published), published_at: iso(published), posted_at: iso(published - 3_600_000) });
    const tradeIds = (cat.projectTypeTrades.get(pt.key) ?? []).slice(0, 3);
    tradeIds.forEach((t, i) => T.request_trades.push({ request_id: id, trade_id: t, ordinal: i + 1 }));
    if (r.chance(0.6)) photos(byPool('site'), r.int(1, 3), byPool('interior')).forEach((u, i) => T.request_photos.push({ request_id: id, kind: 'site', ordinal: i + 1, url: u }));
    if (r.chance(0.3)) photos(byPool('interior'), 1, byPool('work')).forEach((u, i) => T.request_photos.push({ request_id: id, kind: 'inspiration', ordinal: i + 1, url: u }));
    // who quotes: contractors holding one of the project's trades, else any
    const fit = contractors.filter((x) => x.trades.some((t) => tradeIds.includes(t)));
    const pool = fit.length >= 3 ? fit : contractors;
    const n = state === 'open' ? r.int(0, 5) : 3;
    const quoting = r.some(pool, n);
    quoting.forEach((x, i) => {
      const labour = r.int(2, 40) * 1000, materials = scope === 'labourOnly' ? 0 : r.int(2, 60) * 1000;
      const filed = published + r.int(1, 72) * 3_600_000 + i * 600_000;
      const appId = uuidv7(filed);
      T.applications.push({ id: appId, request_id: id, contractor_id: x.id,
        message: `${r.pick(W.QUOTE_OPEN)} ${r.pick(W.QUOTE_BODY).replace('{days}', W.arabicDigits(r.int(7, 60)))} ${r.pick(W.QUOTE_CLOSE)}`,
        price: labour + materials, cost_labour: labour, cost_materials: materials, cost_equipment: 0, cost_other: 0,
        materials: materials > 0 ? 'included' : 'excluded', vat: r.pick(['included', 'excluded']), vat_rate: 15,
        duration_days: r.int(7, 90), valid_days: r.pick([7, 14, 30]), filed_at: iso(filed) });
      if (i === 0 && state !== 'open') hires.push({ request: id, application: appId, contractor: x.id, customer: cust.id, state,
        title: pt.label, decided: filed + r.int(1, 5) * DAY });
    });
  });

  // ---- goods
  const MACHINES = new Set(['excavator', 'wheelLoader', 'backhoeLoader', 'mobileCrane', 'forklift', 'concreteMixer', 'generatorSet', 'dumpTruck', 'mixerTruck', 'airCompressor']);
  for (let k = 0; k < 50; k++) {
    const [type, offer, title0, unit0] = GOODS[k % GOODS.length];
    if (!cat.listingOffers.has(`${type}:${offer}`)) continue;
    const group = cat.listingOfferGroup.get(offer);
    const sup = suppliers.filter((s) => s.equipment === MACHINES.has(type))[k % 4] ?? suppliers[k % suppliers.length];
    const c = sup.city, d = districtOf(c);
    const posted = ago(1, 40);
    const id = uuidv7(posted);
    const wanted = group === 'wanted';
    const units = cat.listingUnits.get(type) ?? [];
    const unit = unit0 && units.includes(unit0) ? unit0 : units[0] ?? null;
    const title = `${title0}${wanted ? '' : ` — ${c.name_ar}`}`.slice(0, 80);
    const price = wanted ? null : (MACHINES.has(type) ? r.int(4, 40) * 100 : r.int(2, 300) * 10);
    T.listings.push({ id, owner_id: sup.id, slug: slugOf(title, id), title,
      description: wanted ? `${title0} في ${c.name_ar}، الرجاء التواصل عبر المحادثة.` : `${title0}. ${r.pick(['جودة مضمونة وتوصيل داخل المدينة.', 'متوفر بكميات، والسعر قابل للتفاوض للكميات الكبيرة.', 'جاهز للتسليم الفوري.'])}`,
      category_key: type, offer_type: offer, offer_group: group, condition: MACHINES.has(type) ? r.pick(['used', 'likeNew']) : 'isNew',
      brand: '', model: '', quantity: wanted ? 0 : r.int(1, 50), unit_key: unit, min_order: 0, price,
      price_unit: price === null ? null : (MACHINES.has(type) && group === 'rent' ? (offer === 'monthlyRent' ? 'perMonth' : 'perDay') : 'perUnit'),
      price_negotiable: r.chance(0.5), price_text: '', vat_included: r.chance(0.5), city_id: c.id, region_id: c.region_id,
      district_id: d >= 0 ? c.districts[d] : null, location: pointNear(c), location_url: '', delivery_scope: r.pick(['city', 'region', 'none']),
      specs: listingSpecs(r, cat, type, group), status: 'approved', reviewed_at: iso(posted + 3_600_000),
      is_active: true, posted_at: iso(posted), expires_at: iso(now + r.int(60, 90) * DAY) });
    const own = byPool('goods', type);
    if (!wanted && !own.length) throw new Error(`no photo of goods category ${type}`);
    if (!wanted) photos(own, r.int(1, Math.min(3, own.length)), own)
      .forEach((u, i) => T.listing_images.push({ listing_id: id, ordinal: i + 1, url: u }));
  }
  return { tables: T, hires, contractors: contractors.length, now };
}

// ---------------------------------------------------------------------------------------------------------------------------
// writing it: one transaction, batched, as the loader would
// ---------------------------------------------------------------------------------------------------------------------------
async function columnTypes(db, table) {
  const { rows } = await db.query(`SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type FROM pg_attribute a
    WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped`, [table]);
  return new Map(rows.map((x) => [x.name, x.type]));
}
/** Rows with the same keys go in one INSERT … SELECT FROM jsonb_to_recordset, 400 at a time: a few round trips, not thousands. */
async function insertAll(db, table, rows) {
  if (!rows.length) return 0;
  const types = await columnTypes(db, table);
  const groups = new Map();
  for (const row of rows) { const k = Object.keys(row).join(','); groups.set(k, [...(groups.get(k) ?? []), row]); }
  for (const [keys, list] of groups) {
    const cols = keys.split(',');
    for (const c of cols) if (!types.has(c)) throw new Error(`${table}.${c} is not a column`);
    const def = cols.map((c) => `"${c}" ${types.get(c)}`).join(', ');
    const names = cols.map((c) => `"${c}"`).join(', ');
    for (let i = 0; i < list.length; i += 400) {
      await db.query(`INSERT INTO ${table} (${names}) SELECT ${names} FROM jsonb_to_recordset($1::jsonb) AS x(${def})`, [JSON.stringify(list.slice(i, i + 400))]);
    }
  }
  return rows.length;
}

/** Refuses anything but the owner on a session that reads standard strings: the declaration below means nothing for another role. */
async function guard(db) {
  const { rows: [s] } = await db.query("SELECT session_user AS u, current_setting('standard_conforming_strings') AS scs, current_database() AS d");
  if (s.u !== 'mokawlon_owner') throw new Error(`refusing: the seed runs as mokawlon_owner, not ${s.u}`);
  if (s.scs !== 'on') throw new Error('refusing: standard_conforming_strings is off');
  return s.d;
}

/**
 * The guests, checked before anything is written: each a real, live account that the seed did not make (a seeded account cannot
 * be signed into, and the removal would take it), at most five, none twice. The guest's own row is only ever read.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_GUESTS = 5;
async function guestsOf(db, ids) {
  if (ids.length > MAX_GUESTS) throw new Error(`refusing: at most ${MAX_GUESTS} guests, not ${ids.length}`);
  if (new Set(ids.map((x) => x.toLowerCase())).size !== ids.length) throw new Error('refusing: a guest is named twice');
  const out = [];
  for (const id of ids) {
    if (!UUID.test(id)) throw new Error(`refusing: guest ${JSON.stringify(id)} is not an account id`);
    const { rows: [g] } = await db.query('SELECT id, legacy_serial, account_is_live(id) AS live FROM accounts WHERE id = $1', [id]);
    if (!g) throw new Error(`refusing: no account ${id}`);
    if (g.legacy_serial === TAG) throw new Error(`refusing: ${id} is a seeded account; a guest is one somebody signs into`);
    if (!g.live) throw new Error(`refusing: ${id} is not a live account`);
    out.push({ id: g.id });
  }
  return out;
}

/** The removal's statements (unseed.sql), run inside the caller's transaction after the declaration. */
const UNSEED = () => readFileSync(join(HERE, 'unseed.sql'), 'utf8');

/** Removes every row of the seed, in a transaction of its own. */
export async function down(db) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query(UNSEED());
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
}

/** Writes the plan. Returns the counts it made, read back from the database inside the transaction. */
export async function up(db, { images, base, now = Date.now(), seed, guests = [], dryRun = false, log = () => {} }) {
  await guard(db);
  const named = await guestsOf(db, guests);
  const cat = await readSeedCatalogue(db);
  const p = plan({ cat, images, base, now, seed, guests: named });
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    // An earlier run's rows go first, in THIS transaction: a dry run changes nothing, and a failed run leaves the old seed.
    await db.query(UNSEED());
    const before = Number((await db.query('SELECT count(*) AS n FROM notifications')).rows[0].n);
    for (const [table, rows] of Object.entries(p.tables)) log(`${table}: ${await insertAll(db, table, rows)}`);
    // HIRES, through the product's own triggers: approving a quote makes the engagement and moves the project on; the rivals are
    // turned down; a finished job is completed by the product's own door (request_complete), then rated both ways.
    const r = W.rng((seed ?? 20261112) + 1);
    for (const h of p.hires) {
      await db.query(`UPDATE applications SET status = 'approved', decided_at = $2 WHERE id = $1`, [h.application, iso(h.decided)]);
      await db.query(`UPDATE applications SET status = 'rejected', decided_at = $2 WHERE request_id = $1 AND id <> $3 AND status = 'pending'`,
        [h.request, iso(h.decided), h.application]);
      if (h.state !== 'completed') continue;
      const done = Math.min(h.decided + r.int(10, 40) * DAY, now - 2 * DAY);
      const { rows: [e] } = await db.query('SELECT id FROM engagements WHERE application_id = $1', [h.application]);
      await db.query('UPDATE engagements SET completed_at = $2 WHERE id = $1', [e.id, iso(done)]);
      await db.query('UPDATE requests SET completed_at = $2 WHERE id = $1', [h.request, iso(done)]);
      await db.query('SELECT request_complete($1, $2)', [h.request, h.title]);
      const rate = Number(r.weighted({ 5: 45, 4.5: 20, 4: 20, 3.5: 7, 3: 5, 2: 3 }));
      const written = done + r.int(1, 3) * DAY;
      const reply = r.chance(0.35) ? r.pick(W.REPLY) : null;
      const { rows: [rv] } = await db.query(
        `INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body, reply, replied_at, written_at)
         VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6::text IS NULL THEN NULL ELSE $7::timestamptz + interval '1 day' END, $7) RETURNING id`,
        [h.contractor, h.customer, e.id, rate, r.pick(W.REVIEW_BY_RATE[rate] ?? W.REVIEW_BY_RATE[4]), reply, iso(written)]);
      for (const criterion of ['workmanship', 'punctuality', 'cleanliness', 'priceAccuracy']) {
        await db.query('INSERT INTO review_criteria_scores (review_id, criterion, score) VALUES ($1, $2, $3)',
          [rv.id, criterion, Math.max(1, Math.min(5, rate + r.pick([-0.5, 0, 0, 0.5])))]);
      }
      await db.query('INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body, written_at) VALUES ($1, $2, $3, $4, $5, $6)',
        [h.customer, h.contractor, e.id, r.pick([5, 5, 4.5, 4]), r.pick(W.REVIEW_OF_CUSTOMER), iso(written)]);
    }
    const after = Number((await db.query('SELECT count(*) AS n FROM notifications')).rows[0].n);
    if (after !== before) throw new Error(`the seed wrote ${after - before} notification(s); it must write none`);
    const counts = await countsOf(db);
    if (dryRun) { await db.query('ROLLBACK'); return { ...counts, dryRun: true }; }
    await db.query('COMMIT');
    return counts;
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
}

/** What the seed made, as the product's own views read it. */
export async function countsOf(db) {
  const n = async (sql) => Number((await db.query(sql, [TAG])).rows[0].n);
  const mine = "SELECT id FROM accounts WHERE legacy_serial = $1";
  return {
    accounts: await n(`SELECT count(*) AS n FROM accounts WHERE legacy_serial = $1`),
    contractorsListed: await n(`SELECT count(*) AS n FROM contractor_directory WHERE id IN (${mine})`),
    portfolio: await n(`SELECT count(*) AS n FROM contractor_portfolio WHERE account_id IN (${mine})`),
    propertiesLive: await n(`SELECT count(*) AS n FROM properties_live WHERE owner_id IN (${mine})`),
    propertiesTaken: await n(`SELECT count(*) AS n FROM properties WHERE owner_id IN (${mine}) AND deal_status = 'closed'`),
    propertyRatings: await n(`SELECT count(*) AS n FROM property_reviews WHERE subject_id IN (${mine})`),
    // what the guests were handed: proposals still open, and confirmed deals nobody has rated yet
    dealsToAnswer: await n(`SELECT count(*) AS n FROM property_deals WHERE owner_id IN (${mine}) AND state = 'proposed'`),
    dealsToRate: await n(`SELECT count(*) AS n FROM property_deals d WHERE d.owner_id IN (${mine}) AND d.state = 'confirmed'
      AND NOT EXISTS (SELECT 1 FROM property_reviews v WHERE v.property_id = d.property_id)`),
    projectsOpen: await n(`SELECT count(*) AS n FROM request_board WHERE customer_id IN (${mine})`),
    projectsInProgress: await n(`SELECT count(*) AS n FROM requests WHERE customer_id IN (${mine}) AND status = 'inProgress'`),
    projectsCompleted: await n(`SELECT count(*) AS n FROM requests WHERE customer_id IN (${mine}) AND status = 'completed'`),
    quotes: await n(`SELECT count(*) AS n FROM applications WHERE contractor_id IN (${mine})`),
    projectRatings: await n(`SELECT count(*) AS n FROM reviews WHERE subject_id IN (${mine})`),
    listings: await n(`SELECT count(*) AS n FROM listings WHERE owner_id IN (${mine}) AND status = 'approved'`),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------
// the command
// ---------------------------------------------------------------------------------------------------------------------------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...flags] = process.argv.slice(2);
  const url = process.env.DATABASE_URL ?? '';
  if (!url || !['up', 'down'].includes(cmd)) {
    console.error('usage: DATABASE_URL=<owner url> [STORE_PUBLIC_BASE=<files host>] node seeds/demo/seed.mjs up|down [--dry-run] [--seed=N] [--guest=<account id>[,<account id>…]]');
    process.exit(2);
  }
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    if (cmd === 'down') { await guard(db); await down(db); console.log('removed: every row of the demo seed (tag demo-seed:v1)'); }
    else {
      const base = process.env.STORE_PUBLIC_BASE ?? '';
      if (!/^https:\/\/[a-z0-9.-]+$/i.test(base)) throw new Error('STORE_PUBLIC_BASE must be the files host, https://… with no path');
      const images = JSON.parse(readFileSync(join(HERE, 'images.json'), 'utf8'));
      const seedFlag = flags.find((f) => f.startsWith('--seed='));
      const guests = flags.filter((f) => f.startsWith('--guest=')).flatMap((f) => f.slice(8).split(',')).map((s) => s.trim()).filter(Boolean);
      const unknown = flags.filter((f) => !(f === '--dry-run' || f.startsWith('--seed=') || f.startsWith('--guest=')));
      if (unknown.length) throw new Error(`unknown flag(s): ${unknown.join(' ')}`);
      const counts = await up(db, { images, base, guests, dryRun: flags.includes('--dry-run'), seed: seedFlag ? Number(seedFlag.slice(7)) : undefined,
        log: (s) => console.log(`  wrote ${s}`) });
      console.log(JSON.stringify(counts, null, 2));
    }
  } catch (e) { console.error(`SEED FAILED (nothing written): ${e.message}`); process.exitCode = 1; }
  finally { await db.end(); }
}
