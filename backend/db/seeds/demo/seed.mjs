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
import { fileQuote, decideApplication } from '../../../core/src/application-write.ts';
import { inviteContractor } from '../../../core/src/request-write.ts';
import { askClose, answerAsk } from '../../../core/src/milestones.ts';
import { openThread, openThreadByAdvert, openThreadAsHired, sendMessage } from '../../../core/src/chat.ts';
import { proposeGoodDeal } from '../../../core/src/deals.ts';
import { writeReview, writeCounterpartyReview } from '../../../core/src/reviews-write.ts';
import { save } from '../../../core/src/social.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
export const TAG = 'demo-seed:v1';
/**
 * `--tag` (pathwalk, 9 Dec 2026; the owner: «make projects or seed to the db make a lot and test all the cases»): a pack of its own
 * beside the default one, tagged `demo-seed:<name>`, so the testers get theirs while the owner's own 14 Nov pack (the default tag)
 * stays as it is. Every run removes ITS tag's rows first and only those, and `down --tag=…` removes only that tag's. The shape is
 * held here because the tag is the whole of what `down` matches on: anything outside `demo-seed:` could name rows no seed made.
 */
export const TAG_SHAPE = /^demo-seed:[a-z0-9][a-z0-9-]{0,23}$/;
const tagOf = (tag) => {
  if (typeof tag !== 'string' || !TAG_SHAPE.test(tag)) throw new Error(`refusing: tag ${JSON.stringify(tag)} is not demo-seed:<lower-case letters, digits and dashes>`);
  return tag;
};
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
    // What the app's catalogue offers today: a pair the frozen record keeps but the app no longer lists is RETIRED (0517, 0574), and a
    // good the seed wrote under one would be in a shape no form can open as it is (goods B12b).
    listingOffers: new Set((await rows('SELECT type_key, offer_key FROM listing_type_offers WHERE NOT retired')).map((r) => `${r.type_key}:${r.offer_key}`)),
    listingOfferGroup: new Map((await rows('SELECT key, group_key FROM listing_offer_types')).map((r) => [r.key, r.group_key])),
    listingUnits: (await rows('SELECT type_key, unit_key FROM listing_type_units WHERE NOT retired ORDER BY type_key, ordinal'))
      .reduce((m, r) => m.set(r.type_key, [...(m.get(r.type_key) ?? []), r.unit_key]), new Map()),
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
 * The goods listings, cycled to fifty: [category, offer, title, unit | rental]. Every one that is not wanted is a category the curated
 * photo set has pictures OF (images.json subjects are category keys), so no listing shows another thing's photo.
 *
 * Each is written in one of the app's four modes (0574, goods B12a; `listing_mode_problem` is NULL for every one, which the seed's
 * test asks): a sale or a wish to buy (`sale`, `wantedBuy`) names a unit of its type's list (null: the list's first) and counts a
 * quantity; a hire or a wish to rent (`rent`, `wantedRent`) counts nothing and carries `{ per, withOperator? }` instead: its period,
 * which it states even unpriced, and, for a hire with its operator, «التأجير مع مشغّل» answered «مع مشغل».
 */
export const GOODS = [
  ['cement', 'sale', 'أسمنت بورتلاند مقاوم', 'طبلية'], ['concreteBlock', 'sale', 'بلك أسمنتي ٢٠ سم', 'طبلية'], ['rebar', 'sale', 'حديد تسليح ١٢ ملم', 'طن'],
  ['ceramicPorcelain', 'sale', 'بورسلين ٦٠×١٢٠ لامع', 'متر مربع'], ['redBrick', 'sale', 'طوب أحمر ٢٠ سم للجدران', null], ['ceramicPorcelain', 'sale', 'سيراميك أرضيات ٦٠×٦٠ مطفي', 'متر مربع'],
  ['pipesFittings', 'sale', 'مواسير PPR مع الوصلات', null], ['cablesWires', 'sale', 'كابلات نحاس ٤ ملم', null], ['concreteBlock', 'sale', 'بلك أسمنتي معزول ١٥ سم', 'طبلية'],
  ['cablesWires', 'sale', 'أسلاك كهرباء ٢٫٥ ملم', null], ['redBrick', 'sale', 'طوب أحمر مفرغ', null], ['pipesFittings', 'sale', 'مواسير صرف ٤ إنش', null],
  ['excavator', 'rent', 'حفار ٣٢٠ للإيجار اليومي', { per: 'perDay' }], ['mobileCrane', 'rent', 'كرين ٢٥ طن للإيجار اليومي', { per: 'perDay' }],
  ['backhoeLoader', 'rent', 'حفار خلفي جي سي بي', { per: 'perDay' }], ['mobileCrane', 'rent', 'كرين ٥٠ طن مع مشغل', { per: 'perDay', withOperator: true }],
  ['forklift', 'rent', 'رافعة شوكية ٣ طن', { per: 'perMonth' }], ['concreteMixer', 'rent', 'خلاطة خرسانة موقع', { per: 'perDay' }],
  ['generatorSet', 'rent', 'مولد كهرباء ٦٠ ك.ف.أ', { per: 'perMonth' }], ['scaffoldFrame', 'rent', 'سقالات حديد', { per: 'perMonth' }],
  ['backhoeLoader', 'rent', 'حفار خلفي مع مشغل', { per: 'perDay', withOperator: true }],
  ['concreteMixer', 'sale', 'خلاطة خرسانة مستعملة بحالة جيدة', null], ['generatorSet', 'rent', 'مولد كهرباء ٢٠ ك.ف.أ', { per: 'perDay' }], ['powerTool', 'sale', 'عدة كهربائية متكاملة', null],
  ['cement', 'wantedBuy', 'مطلوب أسمنت بكميات', null], ['rebar', 'wantedBuy', 'مطلوب حديد تسليح', null], ['excavator', 'wantedRent', 'مطلوب حفار لمدة أسبوع', { per: 'perWeek' }],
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

/** A guest's own ads in the full pack: four published, then one waiting for review, then one refused. */
const GUEST_PROPS = [['villa', 'sale'], ['apartment', 'sale'], ['apartment', 'yearlyRent'], ['residentialLand', 'sale'], ['floor', 'sale'], ['duplex', 'sale']];
/** A guest's own goods in the full pack: one published, one waiting for review. */
const GUEST_GOODS = [['ceramicPorcelain', 'sale', 'بورسلين ٦٠×٦٠ فائض من مشروع', 'متر مربع'], ['generatorSet', 'rent', 'مولد كهرباء للإيجار اليومي', { per: 'perDay' }]];
/** The guest's chat with a seeded supplier about a listing, before the supplier asks «تم الاتفاق». */
const GUEST_CHAT_GOOD = [
  [true, 0, 'السلام عليكم، هل الكمية متوفرة؟ أحتاجها هذا الأسبوع.'],
  [false, HOUR, 'وعليكم السلام، نعم متوفرة والتوصيل داخل المدينة.'],
  [true, DAY, 'تمام، اتفقنا على السعر والكمية.'],
];
/** What the seeded people write to a guest about the guest's own ad, and in a hire's chat. */
const TO_GUEST_AD = ['السلام عليكم، هل الإعلان ما زال متاحًا؟', 'مرحبًا، أرغب في المعاينة هذا الأسبوع إن أمكن.', 'هل السعر قابل للتفاوض؟'];
const TO_GUEST_HIRE = 'شكرًا لاختيارك، سأبدأ الأسبوع القادم. هل يناسبك أن أزور الموقع يوم الأحد؟';
const TO_HIRED_GUEST = 'أهلًا بك، تم قبول عرضك. متى يمكنك البدء؟';
/** The publisher's answer in a chat about its ad, in the guests-only mode (both sides are guests there). */
const FROM_PUBLISHER = ['نعم متاح، تفضل بالمعاينة في الوقت الذي يناسبك.', 'أهلًا بك، السعر قابل للتفاوض البسيط بعد المعاينة.', 'مرحبًا، يسعدني ذلك. حدد الموعد وأرسل لك الموقع.'];

/**
 * THE GUESTS-ONLY MODE (`--only`; owner, 14 Nov 2026: «all the data should be related to the three accounts only … any other data
 * remove it and seed a lot of data related to these three accounts only like a lot of properties, goods and projects», and asked,
 * «20 / 12 / 10 each»). No seeded account at all: each guest OWNS this many, tagged as the full pack's are, and every quote,
 * hire, chat, deal, rating and save is between the guests themselves. The last two of each kind wait for review and are refused.
 * The projects are a CUSTOMER guest's only: a contractor's account holds no project request (0457; the owner, 15 Nov 2026, on
 * seeing this pack's contractor projects on the board: «yes remove them and add a constraint for this»).
 */
export const ONLY = { properties: 20, goods: 12 };
/** A customer guest's ten projects in the guests-only mode, by what happens to each. A contractor guest owns none (0457). */
export const ONLY_PROJECTS = ['quotes', 'open1', 'open2', 'free', 'hire', 'hireDoor', 'done', 'doneDoor', 'pending', 'rejected'];

/**
 * `images`: the curated set ([{id, pool, subject, trade}]), `base`: the files host, `now`: the instant the dates count back
 * from, `guests`: [{id}] of real accounts to hand a deal to answer and a deal to rate. Returns {tables: {name: rows}, hires: […], deals: […]} — the rows `load` writes, in its order.
 */
export function plan({ cat, images, base, now, seed = 20261112, guests = [], full = false, only = false, tag = TAG }) {
  if (only && full) throw new Error('refusing: --only and --full are two different packs');
  if (only && guests.length < 2) throw new Error('refusing: --only needs at least two guests, who do everything to each other');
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
      legacy_serial: tag, created_at: iso(created) });
    return id;
  };

  // ---- contractors
  const contractors = [];
  for (let k = 0; k < (only ? 0 : 50); k++) {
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
  for (let k = 0; k < (only ? 0 : 40); k++) { const c = cityOf(); customers.push({ id: account('customer', W.personName(r), c, ago(30, 500)), city: c }); }
  const publishers = [];
  for (let k = 0; k < (only ? 0 : 14); k++) {
    const c = cityOf(), broker = k < 4;
    const name = broker ? `مكتب ${r.pick(['دار', 'بيت', 'أرض', 'ركن', 'سما', 'الديرة'])} ${r.pick(['العقار', 'الإعمار', 'الأمان', 'الريادة'])} للعقارات` : W.personName(r);
    publishers.push({ id: account('customer', name, c, ago(40, 500)), city: c, broker });
  }
  const suppliers = [];
  for (let k = 0; k < (only ? 0 : 10); k++) {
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
  // One ad: `pub` {id, city, broker}; `extra` {status, note, tag, taken}. Its rows go into T; returns the property row.
  const addProperty = (pub, type, offer, k, extra = {}) => {
    const group = cat.propertyOfferGroup.get(offer);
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
    const taken = extra.taken === true && !wanted && group === 'sale';
    const status = extra.status ?? 'approved';
    const row = { id, owner_id: pub.id, slug: slugOf(title, id), title,
      description: `${TYPE_WORD[type]} ${where} بمدينة ${c.name_ar}. ${wanted ? 'أبحث عن عرض مناسب بسعر معقول وتواصل عبر التطبيق.' : `${r.pick(W.FEATURES)}، ${r.pick(W.FEATURES)}. للتواصل عبر محادثة التطبيق.`}`,
      advertiser_role: pub.broker ? 'broker' : 'owner', property_type: type, offer_type: offer, offer_group: group,
      city_id: c.id, region_id: c.region_id, district_id: d >= 0 ? c.districts[d] : null, location: pointNear(c),
      national_address: wanted ? '' : `${r.pick(['RHMA', 'RRKB', 'JEDA', 'DMMB', 'KHBA', 'MDNA'])}${r.int(1000, 9999)}`,
      area, price: wanted ? null : (group === 'rent' ? priced(RENT[type] ?? [30_000, 90_000, 1000]) : priced(PRICE[type] ?? [500_000, 2_000_000, 10_000])),
      price_negotiable: r.chance(0.6), specs,
      // The mock's families (backend/api/src/rega-provider.ts: XX 10…99 is a valid licence), never a number a real licence may carry.
      ad_license_number: wanted ? '' : `70000000${r.int(10, 99)}`,
      ad_license_expiry: wanted ? null : dateOnly(now + r.int(60, 500) * DAY),
      fal_license_number: pub.broker ? `80000000${r.int(10, 99)}` : '',
      status, reviewed_at: status === 'pending' ? null : iso(posted + 3_600_000), is_active: true, posted_at: iso(posted),
      expires_at: iso(now + r.int(60, 90) * DAY), deal_status: taken ? 'closed' : 'available' };
    if (extra.note) row.review_note = extra.note;
    if (extra.tag) row.legacy_date_text = extra.tag;
    T.properties.push(row);
    pics.forEach((u, i) => T.property_images.push({ property_id: id, ordinal: i + 1, url: u }));
    if (taken) takenAds.push({ id, owner: pub, title, posted });
    return row;
  };
  if (!only) PROPS.forEach(([type, offer], k) => {
    if (!cat.propertyOffers.has(`${type}:${offer}`)) return;
    // The last four sale ads with photos are TAKEN: a confirmed deal, the ad closed, and the taker's rating of the publisher.
    addProperty(publishers[k % publishers.length], type, offer, k, { taken: takenAds.length < 4 && k >= 20 && k % 2 === 0 });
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
  if (!only) guests.forEach((guest) => {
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
  // One project of `cust` {id, city}: `extra` {status: 'open' | 'pending' | 'rejected', note, tag}. Its rows go into T.
  const addRequest = (cust, pt, state, extra = {}) => {
    const c = r.chance(0.8) ? cust.city : cityOf();
    const d = districtOf(c);
    const published = state === 'open' ? ago(1, 45) : ago(60, 300);
    const id = uuidv7(published - 3_600_000);
    const scope = pt.family_key === 'service'
      ? (pt.key === 'materialsSupply' ? 'supplyOnly' : pt.key === 'designSupervision' ? 'designOnly' : 'maintenanceContract')
      : r.pick(['supplyAndInstall', 'supplyAndInstall', 'labourOnly']);
    const budgetMin = r.int(1, 40) * 5000, budgetMax = budgetMin + r.int(2, 20) * 5000;
    const where = d >= 0 ? `حي ${c.district_names[d]} في ${c.name_ar}` : c.name_ar;
    const status = extra.status ?? 'open';
    const row = { id, customer_id: cust.id, slug: slugOf(`${pt.label} ${c.name_ar}`, id),
      details: `أبحث عن مقاول لـ${pt.label} في ${where}. ${r.pick(['أفضّل من لديه أعمال سابقة مشابهة.', 'المطلوب جدول زمني واضح والتزام بالموعد.', 'أرحب بزيارة الموقع قبل تقديم العرض.'])} ${r.pick(['الميزانية قابلة للنقاش حسب الجودة.', 'أحتاج عرض سعر مفصل بالمواد والمصنعية.', 'يفضّل التنفيذ خلال الشهرين القادمين.'])}`,
      city_id: c.id, region_id: c.region_id, district_id: d >= 0 ? c.districts[d] : null, location: pointNear(c),
      project_type_key: pt.key, contract_scope: scope, specs: requestSpecs(r, cat, pt.key, scope), budget_min: budgetMin, budget_max: budgetMax,
      is_urgent: r.chance(0.1), status, reviewed_at: status === 'pending' ? null : iso(published),
      published_at: status === 'open' ? iso(published) : null, posted_at: iso(published - 3_600_000) };
    if (extra.note) row.review_note = extra.note;
    if (extra.tag) row.legacy_date_text = extra.tag;
    T.requests.push(row);
    const tradeIds = (cat.projectTypeTrades.get(pt.key) ?? []).slice(0, 3);
    tradeIds.forEach((t, i) => T.request_trades.push({ request_id: id, trade_id: t, ordinal: i + 1 }));
    if (r.chance(0.6)) photos(byPool('site'), r.int(1, 3), byPool('interior')).forEach((u, i) => T.request_photos.push({ request_id: id, kind: 'site', ordinal: i + 1, url: u }));
    if (r.chance(0.3)) photos(byPool('interior'), 1, byPool('work')).forEach((u, i) => T.request_photos.push({ request_id: id, kind: 'inspiration', ordinal: i + 1, url: u }));
    return { id, tradeIds, scope, published, title: pt.label };
  };
  // One pending quote of `contractorId` on the project `req` ({id, scope, published}), the i-th filed on it. Returns its id and time.
  const addQuote = (req, contractorId, i) => {
    const labour = r.int(2, 40) * 1000, materials = req.scope === 'labourOnly' ? 0 : r.int(2, 60) * 1000;
    const filed = req.published + r.int(1, 72) * 3_600_000 + i * 600_000;
    const appId = uuidv7(filed);
    T.applications.push({ id: appId, request_id: req.id, contractor_id: contractorId,
      message: `${r.pick(W.QUOTE_OPEN)} ${r.pick(W.QUOTE_BODY).replace('{days}', W.arabicDigits(r.int(7, 60)))} ${r.pick(W.QUOTE_CLOSE)}`,
      price: labour + materials, cost_labour: labour, cost_materials: materials, cost_equipment: 0, cost_other: 0,
      materials: materials > 0 ? 'included' : 'excluded', vat: r.pick(['included', 'excluded']), vat_rate: 15,
      duration_days: r.int(7, 90), valid_days: r.pick([7, 14, 30]), filed_at: iso(filed) });
    return { appId, filed };
  };
  if (!only) STATES.forEach((state, k) => {
    const pt = types[k % types.length];
    const cust = customers[(k * 3) % customers.length];
    const req = addRequest(cust, pt, state);
    // who quotes: contractors holding one of the project's trades, else any
    const fit = contractors.filter((x) => x.trades.some((t) => req.tradeIds.includes(t)));
    const pool = fit.length >= 3 ? fit : contractors;
    const n = state === 'open' ? r.int(0, 5) : 3;
    const quoting = r.some(pool, n);
    quoting.forEach((x, i) => {
      const { appId, filed } = addQuote(req, x.id, i);
      if (i === 0 && state !== 'open') hires.push({ request: req.id, application: appId, contractor: x.id, customer: cust.id, state,
        title: pt.label, decided: filed + r.int(1, 5) * DAY });
    });
  });

  // ---- goods
  const MACHINES = new Set(['excavator', 'wheelLoader', 'backhoeLoader', 'mobileCrane', 'forklift', 'concreteMixer', 'generatorSet', 'dumpTruck', 'mixerTruck', 'airCompressor']);
  // One goods listing of `sup` {id, city}: `extra` {status, note, tag}. Its rows go into T; returns the listing row.
  const addListing = (sup, [type, offer, title0, unitOrRental], extra = {}) => {
    const group = cat.listingOfferGroup.get(offer);
    const c = sup.city, d = districtOf(c);
    const posted = ago(1, 40);
    const id = uuidv7(posted);
    const wanted = group === 'wanted';
    // The four modes (0574): a rental (`rent`, `wantedRent`) counts nothing and always states its period; a sale or a wish to buy
    // names a unit of its type's list and a quantity above 0, and prices one unit (a wish to buy is unpriced and has no lowest order).
    const rental = offer === 'rent' || offer === 'wantedRent';
    const per = rental ? unitOrRental?.per : null;
    if (rental && !per) throw new Error(`the rental «${title0}» states no period`);
    const units = cat.listingUnits.get(type) ?? [];
    const unit = rental ? null : typeof unitOrRental === 'string' && units.includes(unitOrRental) ? unitOrRental : units[0] ?? null;
    const title = `${title0}${wanted ? '' : ` — ${c.name_ar}`}`.slice(0, 80);
    const price = wanted ? null : (MACHINES.has(type) ? r.int(4, 40) * 100 : r.int(2, 300) * 10);
    const status = extra.status ?? 'approved';
    const row = { id, owner_id: sup.id, slug: slugOf(title, id), title,
      description: wanted ? `${title0} في ${c.name_ar}، الرجاء التواصل عبر المحادثة.` : `${title0}. ${r.pick(['جودة مضمونة وتوصيل داخل المدينة.', 'متوفر بكميات، والسعر قابل للتفاوض للكميات الكبيرة.', 'جاهز للتسليم الفوري.'])}`,
      category_key: type, offer_type: offer, offer_group: group, condition: MACHINES.has(type) ? r.pick(['used', 'likeNew']) : 'isNew',
      brand: '', model: '', quantity: rental ? 0 : wanted ? r.int(5, 200) : r.int(1, 50), unit_key: unit, min_order: 0, price,
      price_unit: rental ? per : price === null ? null : 'perUnit',
      price_negotiable: r.chance(0.5), price_text: '', vat_included: r.chance(0.5), city_id: c.id, region_id: c.region_id,
      district_id: d >= 0 ? c.districts[d] : null, location: pointNear(c), location_url: '', delivery_scope: r.pick(['city', 'region', 'none']),
      specs: { ...listingSpecs(r, cat, type, group), ...(unitOrRental?.withOperator ? { withOperator: 'مع مشغل' } : {}) },
      status, reviewed_at: status === 'pending' ? null : iso(posted + 3_600_000),
      is_active: true, posted_at: iso(posted), expires_at: iso(now + r.int(60, 90) * DAY) };
    if (extra.note) row.review_note = extra.note;
    if (extra.tag) row.legacy_date_text = extra.tag;
    T.listings.push(row);
    const own = byPool('goods', type);
    if (!wanted && !own.length) throw new Error(`no photo of goods category ${type}`);
    if (!wanted) photos(own, r.int(1, Math.min(3, own.length)), own)
      .forEach((u, i) => T.listing_images.push({ listing_id: id, ordinal: i + 1, url: u }));
    return row;
  };
  for (let k = 0; k < (only ? 0 : 50); k++) {
    const goods = GOODS[k % GOODS.length];
    const [type, offer] = goods;
    if (!cat.listingOffers.has(`${type}:${offer}`)) continue;
    addListing(suppliers.filter((s) => s.equipment === MACHINES.has(type))[k % 4] ?? suppliers[k % suppliers.length], goods);
  }

  // ---- the FULL guest pack (`full`): what each guest OWNS, tagged legacy_date_text = TAG (a column no reader shows and the app
  // cannot write), so `down` finds it; and the ids the product's own doors then act on (guestActivity), as the seeded people.
  const packsTaken = new Set();
  const packs = full ? guests.map((guest, gi) => {
    const home = cat.cities.find((c) => c.id === guest.cityId) ?? cat.cities.find((c) => c.name_ar === 'الرياض') ?? cat.cities[0];
    const me = { id: guest.id, city: home, broker: false };
    const own = (extra = {}) => ({ tag, ...extra });
    // properties: four published (owner, 15 Nov 2026: «each user published at least three or four properties»), one waiting
    // for review, one refused with its reason
    const props = GUEST_PROPS.filter(([t, o]) => cat.propertyOffers.has(`${t}:${o}`))
      .map(([t, o], j) => addProperty(me, t, o, j, own(j === 4 ? { status: 'pending' } : j === 5 ? { status: 'rejected', note: 'الصور غير واضحة أو لا تخص العقار' } : {})));
    // goods: one live, one waiting
    const goods = GUEST_GOODS.filter(([t, o]) => cat.listingOffers.has(`${t}:${o}`))
      .map((g, j) => addListing(me, g, own(j === 1 ? { status: 'pending' } : {})));
    // projects, a customer guest's only (a contractor's account holds none, 0457): one open for quotes, one to hire (in
    // progress), one to hire and finish, one waiting for review, one refused
    const kinds = guest.contractor ? [] : ['quotes', 'hire', 'done', 'pending', 'rejected'];
    const projects = Object.fromEntries(kinds.map((kind, j) => [kind, addRequest(me, types[(gi * 5 + j * 3) % types.length], 'open',
      own(kind === 'pending' ? { status: 'pending' } : kind === 'rejected' ? { status: 'rejected', note: 'الوصف غير كافٍ، أضف تفاصيل العمل والموقع' } : {}))]));
    const fitting = (p) => {
      const fit = contractors.filter((x) => x.trades.some((t) => p.tradeIds.includes(t)));
      return r.some(fit.length >= 4 ? fit : contractors, 4);
    };
    // a contractor guest's side: five seeded open projects of five different customers (invited, quoted, hired, refused, done)
    const boardOpen = T.requests.filter((q) => !q.legacy_date_text && q.status === 'open' && !hires.some((h) => h.request === q.id));
    const asContractor = [];
    if (guest.contractor) {
      for (const q of r.some(boardOpen, boardOpen.length)) {
        if (asContractor.length === 5) break;
        if (asContractor.some((x) => x.customer_id === q.customer_id) || packsTaken.has(q.id)) continue;
        packsTaken.add(q.id); asContractor.push(q);
      }
    }
    // a goods deal to answer: the guest asked a seeded supplier about a live listing, in that listing's own chat
    const forSale = T.listings.filter((l) => !l.legacy_date_text && l.offer_group === 'sale' && !packsTaken.has(l.id));
    const good = forSale[gi % Math.max(1, forSale.length)];
    let goodThread = null;
    if (good) {
      packsTaken.add(good.id);
      const start = now - 2 * DAY;
      goodThread = uuidv7(start);
      const [lo, hi] = [good.owner_id, guest.id].sort();
      T.conversations.push({ id: goodThread, party_low: lo, party_high: hi, advert_kind: 'listing', advert_id: good.id, project_summary: good.title,
        created_at: iso(start) });
      T.advert_contacts.push({ kind: 'listing', advert_id: good.id, owner_id: good.owner_id, other_id: guest.id, first_at: iso(start) });
      GUEST_CHAT_GOOD.forEach(([guestSpeaks, at, text], m) => T.messages.push({ id: uuidv7(start + at + m), conversation_id: goodThread,
        sender_id: guestSpeaks ? guest.id : good.owner_id, text, sent_at: iso(start + at + m) }));
    }
    const live = T.properties.filter((p) => !p.legacy_date_text && p.status === 'approved' && p.deal_status === 'available' && p.offer_group !== 'wanted');
    return {
      guest: guest.id, contractor: guest.contractor,
      props: props.filter((p) => p.status === 'approved').map((p) => p.id), goods: goods.filter((l) => l.status === 'approved').map((l) => l.id),
      projects: guest.contractor ? null : Object.fromEntries(Object.entries(projects).map(([k, v]) => [k, v.id])),
      titles: guest.contractor ? null : Object.fromEntries(Object.entries(projects).map(([k, v]) => [k, v.title])),
      quoters: guest.contractor ? null
        : { quotes: fitting(projects.quotes).slice(0, 3).map((x) => x.id), hire: fitting(projects.hire)[0].id, done: fitting(projects.done)[0].id },
      asContractor: asContractor.map((q) => ({ id: q.id, customer: q.customer_id })),
      good: good ? { id: good.id, owner: good.owner_id, thread: goodThread } : null,
      // who writes to the guest's ads, saves them, and what the guest has saved
      people: r.some(customers, 4).map((x) => x.id),
      saves: { property: r.some(live, 2).map((p) => p.id), listing: forSale.filter((l) => l.id !== good?.id).slice(0, 1).map((l) => l.id),
        request: boardOpen.slice(0, 1).map((q) => q.id), contractor: [contractors[gi % contractors.length].id] },
    };
  }) : [];
  const trio = only ? planOnly() : null;
  return { tables: T, hires, contractors: contractors.length, now, packs, only: trio };

  // ---- THE GUESTS-ONLY MODE (`only`): every row below is owned by a guest, tagged as the full pack's are, and every other party
  // in it is another guest. The rows go in as the loader's do (no notice); `doors` is what onlyActivity then does through the
  // product's own doors, as the guests, so each guest's inbox holds the doors' own words.
  function planOnly() {
    const own = (extra = {}) => ({ tag, ...extra });
    const homeOf = (g) => cat.cities.find((c) => c.id === g.cityId) ?? cat.cities.find((c) => c.name_ar === 'الرياض') ?? cat.cities[0];
    const people = guests.map((g) => ({ ...g, home: homeOf(g) }));
    const othersOf = (g) => people.filter((x) => x.id !== g.id);
    const buildersFor = (g) => othersOf(g).filter((x) => x.contractor);
    // An ad dated far enough back for a chat and a deal to have happened on it since: its posting moves, nothing else.
    const age = (row, lo, hi) => {
      const posted = now - r.int(lo * 24, hi * 24) * HOUR;
      row.posted_at = iso(posted); if (row.reviewed_at) row.reviewed_at = iso(posted + HOUR);
      return posted;
    };
    // A chat about an ad between its owner and `other`, filed under the ad (0436), as [other speaks, ms, text] lines.
    const chat = (kind, ad, other, start, lines) => {
      const id = uuidv7(start);
      const [lo, hi] = [ad.owner_id, other].sort();
      T.conversations.push({ id, party_low: lo, party_high: hi, advert_kind: kind, advert_id: ad.id, project_summary: ad.title, created_at: iso(start) });
      T.advert_contacts.push({ kind, advert_id: ad.id, owner_id: ad.owner_id, other_id: other, first_at: iso(start) });
      lines.forEach(([otherSpeaks, sent, text], m) => T.messages.push({ id: uuidv7(sent + m), conversation_id: id,
        sender_id: otherSpeaks ? other : ad.owner_id, text, sent_at: iso(sent + m) }));
      return id;
    };
    // ---- what each guest owns
    const mine = people.map((g, gi) => {
      const at = () => ({ id: g.id, city: r.chance(0.5) ? g.home : cityOf(), broker: false });
      const last2 = (j, n, note) => (j === n - 2 ? { status: 'pending' } : j === n - 1 ? { status: 'rejected', note } : {});
      const props = [];
      for (let k = 0; props.length < ONLY.properties && k < PROPS.length * 2; k++) {
        const [t, o] = PROPS[(gi * 7 + k * 3) % PROPS.length];
        if (!cat.propertyOffers.has(`${t}:${o}`)) continue;
        props.push(addProperty(at(), t, o, k, own(last2(props.length, ONLY.properties, 'الصور غير واضحة أو لا تخص العقار'))));
      }
      const goods = [];
      for (let k = 0; goods.length < ONLY.goods && k < GOODS.length * 2; k++) {
        const g0 = GOODS[(gi * 9 + k * 2) % GOODS.length];
        if (!cat.listingOffers.has(`${g0[0]}:${g0[1]}`)) continue;
        goods.push(addListing(at(), g0, own(last2(goods.length, ONLY.goods, 'الصور لا تطابق السلعة المعروضة'))));
      }
      // a customer guest's only: a contractor's account holds no project request (0457)
      const projects = g.contractor ? null : Object.fromEntries(ONLY_PROJECTS.map((kind, j) => [kind, addRequest({ id: g.id, city: g.home },
        types[(gi * 10 + j * 3) % types.length], ['hire', 'hireDoor'].includes(kind) ? 'inProgress' : ['done', 'doneDoor'].includes(kind) ? 'completed' : 'open',
        own(kind === 'pending' ? { status: 'pending' } : kind === 'rejected' ? { status: 'rejected', note: 'الوصف غير كافٍ، أضف تفاصيل العمل والموقع' } : {}))]));
      const live = props.filter((p) => p.status === 'approved' && p.offer_group !== 'wanted');
      const sale = live.filter((p) => p.offer_group === 'sale');
      if (sale.length < 4 || live.length < 5 + 2 * (people.length - 1)) throw new Error(`guest ${gi}: not enough published ads for the deals and chats (${sale.length} for sale, ${live.length} published)`);
      const liveGoods = goods.filter((l) => l.status === 'approved' && l.offer_group !== 'wanted');
      return { g, gi, props, goods, projects, live, sale, liveGoods };
    });
    // ---- between them, as the loader writes it
    const doors = [];
    for (const m of mine) {
      const { g, gi, projects: P } = m;
      const others = othersOf(g), builders = buildersFor(g);
      // quotes waiting on two open projects, from every other contractor (a contractor guest owns none)
      if (P) for (const req of [P.open1, P.open2]) builders.forEach((b, i) => addQuote(req, b.id, i));
      // a hire under way and a finished one, rated both ways (up's HIRES loop does the rest)
      if (P && builders.length) {
        for (const [kind, state, b] of [['hire', 'inProgress', builders[gi % builders.length]], ['done', 'completed', builders[(gi + 1) % builders.length]]]) {
          const { appId, filed } = addQuote(P[kind], b.id, 0);
          hires.push({ request: P[kind].id, application: appId, contractor: b.id, customer: g.id, state, title: P[kind].title, decided: filed + r.int(1, 5) * DAY });
        }
      }
      // property deals on four of the guest's sale ads: two taken and rated, one proposed (to answer), one confirmed (to rate)
      const dealAds = m.sale.slice(0, 4);
      dealAds.forEach((ad, k) => {
        const taker = k < 2 ? others[k % others.length].id : k === 2 ? others[gi % others.length].id : others[(gi + 1) % others.length].id;
        const posted = age(ad, 14, 40);
        const proposed = k < 2 ? posted + r.int(3, 6) * DAY : k === 2 ? now - 3 * HOUR : now - 4 * DAY;
        const start = proposed - 2 * DAY;
        chat('property', ad, taker, start, (k === 2 ? GUEST_CHAT_OPEN : GUEST_CHAT_CONFIRMED)
          .map(([takerSpeaks, t, text]) => [takerSpeaks, t === 'proposed' ? proposed + (k === 2 ? 0 : DAY) : start + t, text]));
        const dealId = uuidv7(proposed);
        T.property_deals.push({ id: dealId, property_id: ad.id, owner_id: g.id, taker_id: taker, property_title: ad.title,
          ...(k === 2 ? { state: 'proposed', proposed_at: iso(proposed) } : { state: 'confirmed', proposed_at: iso(proposed), answered_at: iso(proposed + DAY) }) });
        if (k !== 2) ad.deal_status = 'closed';
        if (k < 2) T.property_reviews.push({ id: uuidv7(proposed + 2 * DAY), deal_id: dealId, property_id: ad.id, subject_id: g.id, rater_id: taker,
          rate: r.pick([5, 5, 4.5, 4]), body: r.pick(W.PROPERTY_REVIEW), written_at: iso(proposed + 2 * DAY) });
      });
      // the rest of the published ads: [0] is written about through the doors; [1], [2] … one chat per other guest; [3+] saved
      const rest = m.live.filter((p) => !dealAds.includes(p));
      others.forEach((x, k) => {
        const ad = rest[1 + k];
        const start = Math.max(age(ad, 10, 40) + 2 * HOUR, now - r.int(2, 8) * DAY);
        chat('property', ad, x.id, start, [[true, start, TO_GUEST_AD[k % TO_GUEST_AD.length]],
          [false, start + 3 * HOUR, FROM_PUBLISHER[k % FROM_PUBLISHER.length]], [true, start + DAY, 'شكرًا، سأتواصل معك لتحديد موعد المعاينة.']]);
      });
      // a goods deal to answer: the next guest asked about a listing for sale, in its own chat, and the publisher asks «تم الاتفاق»
      const dealGood = m.liveGoods.slice(2).find((l) => l.offer_group === 'sale') ?? null;
      let good = null;
      if (dealGood) {
        const taker = others[gi % others.length].id;
        const start = Math.max(age(dealGood, 6, 30) + HOUR, now - 2 * DAY);
        good = { id: dealGood.id, taker, thread: chat('listing', dealGood, taker, start,
          GUEST_CHAT_GOOD.map(([takerSpeaks, t, text]) => [takerSpeaks, start + t, text])) };
      }
      doors.push({ guest: g.id, contractor: g.contractor,
        quotes: P ? { request: P.quotes.id, by: builders.map((b) => b.id) } : null,
        hire: P && builders.length ? { request: P.hireDoor.id, title: P.hireDoor.title, by: builders[(gi + 1) % builders.length].id } : null,
        done: P && builders.length ? { request: P.doneDoor.id, title: P.doneDoor.title, by: builders[gi % builders.length].id } : null,
        free: P ? P.free.id : null,
        adChats: [{ kind: 'property', id: rest[0].id }, ...m.liveGoods.slice(0, 1).map((l) => ({ kind: 'listing', id: l.id }))].map((ad) => ({ ...ad, by: others.map((x) => x.id) })),
        good });
    }
    // ---- what each guest saves of the others', and a contractor guest's own side (needs every guest's projects)
    const byId = new Map(mine.map((m) => [m.g.id, m]));
    const contractorGuests = people.filter((x) => x.contractor);
    const customerGuests = people.filter((x) => !x.contractor);
    for (const d of doors) {
      const m = byId.get(d.guest), others = othersOf(m.g);
      d.saves = others.flatMap((x, k) => {
        const o = byId.get(x.id), rest = o.live.filter((p) => !o.sale.slice(0, 4).includes(p));
        return [{ kind: 'property', id: rest[3 + k].id }, ...o.liveGoods.slice(1, 2).map((l) => ({ kind: 'listing', id: l.id })),
          ...(o.projects ? [{ kind: 'request', id: o.projects.open1.id }] : [])];
      });
      // as a contractor: invited to quote on a customer guest's free project, the contractors shared out among the customers. The
      // first on each project is hired there; any other's quote waits. With no customer guest there is no project to be invited to.
      const ci = contractorGuests.findIndex((x) => x.id === d.guest);
      const host = ci < 0 || !customerGuests.length ? null : customerGuests[ci % customerGuests.length];
      d.asContractor = host === null ? null
        : { customer: host.id, request: byId.get(host.id).projects.free.id, hired: ci < customerGuests.length };
    }
    return { doors };
  }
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
    const { rows: [g] } = await db.query(`SELECT id, legacy_serial, account_is_live(id) AS live, city_id,
        EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = a.id) AS contractor FROM accounts a WHERE id = $1`, [id]);
    if (!g) throw new Error(`refusing: no account ${id}`);
    // Seeded by ANY pack: another tag's `down` would take it from under this one.
    if (typeof g.legacy_serial === 'string' && g.legacy_serial.startsWith('demo-seed:')) throw new Error(`refusing: ${id} is a seeded account; a guest is one somebody signs into`);
    if (!g.live) throw new Error(`refusing: ${id} is not a live account`);
    out.push({ id: g.id, contractor: g.contractor === true, cityId: g.city_id === null ? null : Number(g.city_id) });
  }
  return out;
}

/**
 * THE FULL GUEST PACK, the second half: what the SEEDED people do to each guest, through the product's own doors (backend/core,
 * the code the API runs), as each of them in turn (`app.role` user, `app.account_id` theirs) — so every notice the guest finds is
 * the door's own, word for word, in the guest's inbox and on the page it opens. Quotes on the guest's projects, a hire in
 * progress and a finished one rated, chats and saves on the guest's own ads, a goods deal to answer; for a contractor guest an
 * invitation, a quote pending, one accepted, one refused, and a finished job rated. The guest's own part of each (its approval,
 * its completion) is done by the guest's door too, since a hire is made by its customer.
 *
 * Runs inside up's transaction, after the plan's rows. No PUSH is sent: the outbox rows this transaction queued are deleted
 * before it commits (a burst of dozens of pushes to three phones is not a test of anything), so the notices arrive in the
 * inbox, and the open app hears them through the realtime channel at commit. Every step's outcome is checked: one the door
 * refused throws, and the whole seed rolls back.
 */
/** What both packs use to act through the doors: as an account, each answer checked, a quote's body, an application's id. */
function doorKit(db) {
  const as = async (who, work) => {
    await db.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    try { return await work(db); }
    finally { await db.query("SELECT set_config('app.role', 'etl', true), set_config('app.account_id', '', true)"); }
  };
  const must = (what, got, ...want) => {
    const o = typeof got === 'string' ? got : got?.outcome;
    if (!want.includes(o)) throw new Error(`guest pack: ${what} answered ${JSON.stringify(got)}`);
    return got;
  };
  const quote = (k) => ({ message: 'مرحبًا، اطّلعت على المشروع ويسعدني تنفيذه بجودة عالية والتزام بالموعد. السعر شامل المصنعية.',
    price: 18_000 + k * 3_500, durationDays: 20 + k * 5, validDays: 14, materials: 'excluded', vat: 'excluded', vatRate: 15,
    costLabour: 18_000 + k * 3_500, costMaterials: 0, costEquipment: 0, costOther: 0 });
  const appOf = async (request, contractor) =>
    String((await db.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [request, contractor])).rows[0].id);
  // 0491: while the hired contractor can answer, the customer's «تم إنجاز المشروع» (request_complete) finishes nothing; the
  // project closes when both agree, as the app closes it now: the customer asks for the close in the pair's chat (0481) and
  // the contractor accepts. The accept makes the door's three writes (the project completed, the hire's completed_at, the
  // job credit under the project's own title) and tells as the ask does.
  const finish = async (customer, contractor, request) => {
    const chat = String((await db.query(`SELECT id FROM conversations
        WHERE advert_kind = 'request' AND advert_id = $1 AND $2 IN (party_low, party_high)`, [request, contractor])).rows[0].id);
    const ask = must('close ask', await as(customer, (tx) => askClose(tx, chat)), 'asked');
    must('close accepted', await as(contractor, (tx) => answerAsk(tx, ask.askId, true, null)), 'accepted');
  };
  return { as, must, quote, appOf, finish };
}

async function guestActivity(db, packs, log) {
  const { as, must, quote, appOf, finish } = doorKit(db);
  const told = {};
  for (const g of packs) {
    const P = g.projects;
    // ---- the guest as a customer (a customer guest only: a contractor guest owns no project, 0457): three quotes to choose from; a
    // hire in progress, with the contractor writing in its chat; a hire finished, the contractor's rating of the guest in, the
    // guest's of the contractor still to write
    if (P) {
      for (const [k, x] of g.quoters.quotes.entries()) await as(x, (tx) => fileQuote(tx, P.quotes, quote(k))).then((o) => must('quote', o, 'filed'));
      for (const [kind, x] of [['hire', g.quoters.hire], ['done', g.quoters.done]]) {
        must('quote', await as(x, (tx) => fileQuote(tx, P[kind], quote(1))), 'filed');
        const app = await appOf(P[kind], x);
        must('hire', await as(g.guest, (tx) => decideApplication(tx, P[kind], app, 'approved')), 'decided');
        const th = must('hire chat', await as(x, (tx) => openThreadAsHired(tx, P[kind], g.titles[kind])), 'opened');
        must('message', await as(x, (tx) => sendMessage(tx, th.id, TO_GUEST_HIRE)), 'sent');
      }
      await finish(g.guest, g.quoters.done, P.done);
      must('rating', await as(g.quoters.done, (tx) => writeCounterpartyReview(tx, P.done,
        { rate: 5, body: 'عميل متعاون وواضح في طلباته، والدفع في موعده. أنصح بالتعامل معه.' })), 'written');
    }
    // ---- the guest as a contractor: invited; a quote waiting; one accepted (in progress); one refused; one done and rated
    if (g.contractor && g.asContractor.length === 5) {
      const [invited, pending, hired, refused, done] = g.asContractor;
      must('invite', await as(invited.customer, (tx) => inviteContractor(tx, invited.id, g.guest)), 'invited');
      for (const [k, q] of [pending, hired, refused, done].entries()) must('own quote', await as(g.guest, (tx) => fileQuote(tx, q.id, quote(k))), 'filed');
      for (const [q, how] of [[hired, 'approved'], [refused, 'rejected'], [done, 'approved']]) {
        must('decide', await as(q.customer, async (tx) => decideApplication(tx, q.id, await appOf(q.id, g.guest), how)), 'decided');
      }
      const th = must('chat', await as(hired.customer, (tx) => openThread(tx, g.guest, null, hired.id)), 'opened');
      must('message', await as(hired.customer, (tx) => sendMessage(tx, th.id, TO_HIRED_GUEST)), 'sent');
      await finish(done.customer, g.guest, done.id);
      must('review', await as(done.customer, (tx) => writeReview(tx, g.guest, done.id, { rate: 4.5,
        body: 'عمل متقن وتسليم في الموعد، والتواصل كان ممتازًا طوال المشروع.',
        criteria: { workmanship: 5, punctuality: 4.5, cleanliness: 4.5, priceAccuracy: 4 } })), 'written');
      must('save', await as(g.people[0], (tx) => save(tx, 'contractor', g.guest)), 'saved');
    }
    // ---- the guest's own ads: people write about them, and save them
    const ads = [...g.props.slice(0, 2).map((id) => ({ kind: 'property', id })), ...g.goods.slice(0, 1).map((id) => ({ kind: 'listing', id }))];
    for (const [j, ad] of ads.entries()) {
      for (const who of j === 0 ? g.people.slice(0, 2) : [g.people[j + 1]]) {
        const th = must('ad chat', await as(who, (tx) => openThreadByAdvert(tx, ad)), 'opened');
        must('message', await as(who, (tx) => sendMessage(tx, th.id, TO_GUEST_AD[(j + g.people.indexOf(who)) % TO_GUEST_AD.length])), 'sent');
      }
      must('save', await as(g.people[3], (tx) => save(tx, ad.kind, ad.id)), 'saved');
    }
    // ---- a goods deal to answer: the supplier asks «تم الاتفاق» in the chat the guest opened about the listing
    if (g.good) must('goods deal', await as(g.good.owner, (tx) => proposeGoodDeal(tx, g.good.id, g.good.thread)), 'proposed');
    // ---- what the guest saved
    for (const [kind, ids] of Object.entries(g.saves)) for (const id of ids) must(`saved ${kind}`, await as(g.guest, (tx) => save(tx, kind, id)), 'saved');
    told[g.guest] = Number((await db.query('SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND created_at = now()', [g.guest])).rows[0].n);
  }
  // nothing pushed: what this transaction queued for the worker goes before it commits (the notices stay)
  const { rowCount } = await db.query('DELETE FROM outbox WHERE created_at = now()');
  log(`guest pack: notices ${JSON.stringify(told)}, pushes held back ${rowCount}`);
  return told;
}

/**
 * THE GUESTS-ONLY MODE, the second half: what the guests do to EACH OTHER through the product's own doors, so every notice is the
 * door's own: quotes on a project, a hire under way with the contractor writing in its chat, a finished hire the contractor has
 * rated (the customer's rating still to write), chats about ads, saves, a goods deal to answer, and for a contractor guest an
 * invitation, a quote accepted (with a chat) and one waiting. Runs inside up's transaction; one refusal throws and it all rolls
 * back. The guests' meters are put back as they were afterwards (up), so the seed spends none of a real person's allowance.
 */
async function onlyActivity(db, { doors }, log) {
  const { as, must, quote, appOf, finish } = doorKit(db);
  // ---- as customers: quotes to choose from; a hire under way; a hire finished and rated by its contractor
  for (const d of doors) {
    if (d.quotes) for (const [k, b] of d.quotes.by.entries()) must('quote', await as(b, (tx) => fileQuote(tx, d.quotes.request, quote(k))), 'filed');
    for (const h of [d.hire, d.done].filter(Boolean)) {
      must('quote', await as(h.by, (tx) => fileQuote(tx, h.request, quote(1))), 'filed');
      must('hire', await as(d.guest, async (tx) => decideApplication(tx, h.request, await appOf(h.request, h.by), 'approved')), 'decided');
      const th = must('hire chat', await as(h.by, (tx) => openThreadAsHired(tx, h.request, h.title)), 'opened');
      must('message', await as(h.by, (tx) => sendMessage(tx, th.id, TO_GUEST_HIRE)), 'sent');
    }
    if (d.done) {
      await finish(d.guest, d.done.by, d.done.request);
      must('rating', await as(d.done.by, (tx) => writeCounterpartyReview(tx, d.done.request,
        { rate: 5, body: 'عميل متعاون وواضح في طلباته، والدفع في موعده. أنصح بالتعامل معه.' })), 'written');
    }
  }
  // ---- as contractors, each invited to a customer guest's project: every quote that waits goes in first (a project that hires is
  // closed to new quotes), then the hired one's invitation, quote, hire and chat
  for (const d of doors) if (d.asContractor && !d.asContractor.hired) {
    const { customer, request } = d.asContractor;
    must('invite', await as(customer, (tx) => inviteContractor(tx, request, d.guest)), 'invited');
    must('own quote', await as(d.guest, (tx) => fileQuote(tx, request, quote(2))), 'filed');
  }
  for (const d of doors) if (d.asContractor?.hired) {
    const { customer, request } = d.asContractor;
    must('invite', await as(customer, (tx) => inviteContractor(tx, request, d.guest)), 'invited');
    must('own quote', await as(d.guest, (tx) => fileQuote(tx, request, quote(0))), 'filed');
    must('decide', await as(customer, async (tx) => decideApplication(tx, request, await appOf(request, d.guest), 'approved')), 'decided');
    const th = must('chat', await as(customer, (tx) => openThread(tx, d.guest, null, request)), 'opened');
    must('message', await as(customer, (tx) => sendMessage(tx, th.id, TO_HIRED_GUEST)), 'sent');
  }
  // ---- chats about each guest's ads, saves of the others' things, and a goods deal to answer
  for (const d of doors) {
    for (const [j, ad] of d.adChats.entries()) for (const who of ad.by) {
      const th = must('ad chat', await as(who, (tx) => openThreadByAdvert(tx, { kind: ad.kind, id: ad.id })), 'opened');
      must('message', await as(who, (tx) => sendMessage(tx, th.id, TO_GUEST_AD[(j + ad.by.indexOf(who)) % TO_GUEST_AD.length])), 'sent');
    }
    for (const s of d.saves) must(`saved ${s.kind}`, await as(d.guest, (tx) => save(tx, s.kind, s.id)), 'saved');
    if (d.good) must('goods deal', await as(d.guest, (tx) => proposeGoodDeal(tx, d.good.id, d.good.thread)), 'proposed');
  }
  const told = {};
  for (const d of doors) told[d.guest] = Number((await db.query('SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND created_at = now()', [d.guest])).rows[0].n);
  log(`guests-only: notices ${JSON.stringify(told)}`);
  return told;
}

/** The removal's statements (unseed.sql), run inside the caller's transaction after the declaration. */
const UNSEED = () => readFileSync(join(HERE, 'unseed.sql'), 'utf8');
/** The tag unseed.sql removes, for this transaction only: it reads `seed.tag` and nothing else. */
const declareTag = (db, tag) => db.query("SELECT set_config('seed.tag', $1, true)", [tag]);

/** Removes every row of one pack (the default tag's unless `tag` names another), in a transaction of its own. */
export async function down(db, { tag = TAG } = {}) {
  tag = tagOf(tag);
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await declareTag(db, tag);
    await db.query(UNSEED());
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
}

/** Writes the plan. Returns the counts it made, read back from the database inside the transaction. */
export async function up(db, { images, base, now = Date.now(), seed, guests = [], full = false, only = false, dryRun = false, tag = TAG, log = () => {} }) {
  tag = tagOf(tag);
  await guard(db);
  const named = await guestsOf(db, guests);
  const cat = await readSeedCatalogue(db);
  if (full && !named.length) throw new Error('refusing: --full is the guests\' pack, and no guest is named');
  const p = plan({ cat, images, base, now, seed, guests: named, full, only, tag });
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    // An earlier run's rows go first, in THIS transaction: a dry run changes nothing, and a failed run leaves the old seed.
    // Only this tag's: another pack is another tag.
    await declareTag(db, tag);
    await db.query(UNSEED());
    const before = Number((await db.query('SELECT count(*) AS n FROM notifications')).rows[0].n);
    for (const [table, rows] of Object.entries(p.tables)) log(`${table}: ${await insertAll(db, table, rows)}`);
    // HIRES, through the product's own triggers: approving a quote makes the engagement and moves the project on; the rivals are
    // turned down; a finished job is completed by the product's own door (request_complete), then rated both ways. In ETL mode,
    // as history, so 0491's «both agree while the contractor can answer» (the app's rule) does not refuse it; the guest packs
    // act as their people, and close through the close request (doorKit's finish).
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
    // CHATS, MARKED AS THE PRODUCT MARKS THEM (0447's own backfill, telling nobody). A chat is written before its deal, so
    // conversations_born_closed read a closed ad with no deal yet and marked the pair who agreed `readOnly`: their chat showed
    // «تم إغلاق هذا الإعلان» and no «قيّم» while the banner and the door asked for the rating (the rating walk, 16 Nov 2026).
    await db.query(`SELECT advert_chats_sync(x.advert_kind, x.advert_id, false)
      FROM (SELECT DISTINCT advert_kind, advert_id FROM jsonb_to_recordset($1::jsonb) AS r(advert_kind text, advert_id uuid)
             WHERE advert_kind IN ('property', 'listing', 'request')) x`,
      [JSON.stringify((p.tables.conversations ?? []).map((c) => ({ advert_kind: c.advert_kind ?? null, advert_id: c.advert_id ?? null })))]);
    const after = Number((await db.query('SELECT count(*) AS n FROM notifications')).rows[0].n);
    if (after !== before) throw new Error(`the seed wrote ${after - before} notification(s); it must write none`);
    // The guests' pack: the doors tell whom they tell, and only ever a guest or a seeded account (both are in `down`'s reach).
    // The guests' meters as they are before the doors act: put back afterwards, in this transaction (only mode).
    if (only) await db.query('CREATE TEMP TABLE _meters ON COMMIT DROP AS SELECT * FROM rate_limits');
    const told = full ? await guestActivity(db, p.packs, log) : only ? await onlyActivity(db, p.only, log) : null;
    if (only) {
      // what the doors told the guests is tagged, so `down` finds it (a notice about another guest's account or a chat names
      // no seeded content); nothing is pushed; and every meter the doors moved is as it was
      await db.query('UPDATE notifications SET legacy_date_text = $1 WHERE created_at = now() AND legacy_date_text IS NULL', [tag]);
      const { rowCount } = await db.query('DELETE FROM outbox WHERE created_at = now()');
      await db.query(`DELETE FROM rate_limits r WHERE r.updated_at = now()
          AND NOT EXISTS (SELECT 1 FROM _meters m WHERE m.scope = r.scope AND m.key = r.key)`);
      await db.query(`UPDATE rate_limits r SET window_start = m.window_start, window_count = m.window_count, day_stamp = m.day_stamp,
          day_count = m.day_count, blocked_until = m.blocked_until, updated_at = m.updated_at
          FROM _meters m WHERE m.scope = r.scope AND m.key = r.key AND r.updated_at = now()`);
      log(`guests-only: pushes held back ${rowCount}`);
      const { rows: [{ n: stray }] } = await db.query(`SELECT count(*) AS n FROM notifications WHERE created_at = now()
          AND account_id <> ALL($1::uuid[])`, [named.map((g) => g.id)]);
      if (Number(stray) !== 0) throw new Error(`the guests-only pack told ${stray} account(s) that are not a guest`);
    }
    if (full) {
      const { rows: [{ n: stray }] } = await db.query(`SELECT count(*) AS n FROM notifications WHERE created_at = now()
          AND account_id <> ALL($1::uuid[]) AND account_id NOT IN (SELECT id FROM accounts WHERE legacy_serial = $2)`, [named.map((g) => g.id), tag]);
      if (Number(stray) !== 0) throw new Error(`the guest pack told ${stray} account(s) that are neither a guest nor seeded`);
    }
    const counts = { ...(only ? await onlyCountsOf(db, named.map((g) => g.id), tag) : await countsOf(db, tag)), ...(told ? { guestNotices: told } : {}) };
    if (dryRun) { await db.query('ROLLBACK'); return { ...counts, dryRun: true }; }
    await db.query('COMMIT');
    return counts;
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
}

/** What the guests-only mode made, per guest, as the product's own views read it. */
export async function onlyCountsOf(db, ids, tag = TAG) {
  const out = { accountsSeeded: Number((await db.query('SELECT count(*) AS n FROM accounts WHERE legacy_serial = $1', [tag])).rows[0].n) };
  for (const id of ids) {
    const n = async (sql) => Number((await db.query(sql, [id, tag])).rows[0].n);
    out[id] = {
      properties: await n('SELECT count(*) AS n FROM properties WHERE owner_id = $1 AND legacy_date_text = $2'),
      propertiesLive: await n('SELECT count(*) AS n FROM properties_live v JOIN properties p USING (id) WHERE p.owner_id = $1 AND p.legacy_date_text = $2'),
      goods: await n('SELECT count(*) AS n FROM listings WHERE owner_id = $1 AND legacy_date_text = $2'),
      projects: await n('SELECT count(*) AS n FROM requests WHERE customer_id = $1 AND legacy_date_text = $2'),
      projectsOnBoard: await n('SELECT count(*) AS n FROM request_board b JOIN requests q USING (id) WHERE q.customer_id = $1 AND q.legacy_date_text = $2'),
      quotesFiled: await n('SELECT count(*) AS n FROM applications a JOIN requests q ON q.id = a.request_id WHERE a.contractor_id = $1 AND q.legacy_date_text = $2'),
      notices: await n('SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND legacy_date_text = $2'),
    };
  }
  return out;
}

/** What the seed made, as the product's own views read it. */
export async function countsOf(db, tag = TAG) {
  const n = async (sql) => Number((await db.query(sql, [tag])).rows[0].n);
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
    console.error('usage: DATABASE_URL=<owner url> [STORE_PUBLIC_BASE=<files host>] node seeds/demo/seed.mjs up|down [--tag=demo-seed:<name>] [--dry-run] [--seed=N] [--guest=<account id>[,<account id>…]] [--full | --only]');
    process.exit(2);
  }
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  try {
    const tagFlags = flags.filter((f) => f.startsWith('--tag='));
    if (tagFlags.length > 1) throw new Error('refusing: --tag is named twice');
    const tag = tagOf(tagFlags.length ? tagFlags[0].slice(6) : TAG);
    if (cmd === 'down') {
      const unknownDown = flags.filter((f) => !f.startsWith('--tag='));
      if (unknownDown.length) throw new Error(`unknown flag(s) for down: ${unknownDown.join(' ')}`);
      await guard(db); await down(db, { tag }); console.log(`removed: every row of the demo seed tagged ${tag}`);
    }
    else {
      const base = process.env.STORE_PUBLIC_BASE ?? '';
      if (!/^https:\/\/[a-z0-9.-]+$/i.test(base)) throw new Error('STORE_PUBLIC_BASE must be the files host, https://… with no path');
      const images = JSON.parse(readFileSync(join(HERE, 'images.json'), 'utf8'));
      const seedFlag = flags.find((f) => f.startsWith('--seed='));
      const guests = flags.filter((f) => f.startsWith('--guest=')).flatMap((f) => f.slice(8).split(',')).map((s) => s.trim()).filter(Boolean);
      const unknown = flags.filter((f) => !(f === '--dry-run' || f === '--full' || f === '--only' || f.startsWith('--seed=') || f.startsWith('--guest=') || f.startsWith('--tag=')));
      if (unknown.length) throw new Error(`unknown flag(s): ${unknown.join(' ')}`);
      const counts = await up(db, { images, base, guests, tag, full: flags.includes('--full'), only: flags.includes('--only'), dryRun: flags.includes('--dry-run'), seed: seedFlag ? Number(seedFlag.slice(7)) : undefined,
        log: (s) => console.log(`  wrote ${s}`) });
      console.log(JSON.stringify(counts, null, 2));
    }
  } catch (e) { console.error(`SEED FAILED (nothing written): ${e.message}`); process.exitCode = 1; }
  finally { await db.end(); }
}
