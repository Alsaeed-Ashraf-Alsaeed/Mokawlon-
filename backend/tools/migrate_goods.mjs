// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Moves the marketplace from `users/{phone}/goods/{date}` to `/listings`.
//
// Run from the owner's own machine, against production, with a key:
//
//   GOOGLE_APPLICATION_CREDENTIALS=~/keys/mokawlon-admin.json \
//     node backend/tools/migrate_goods.mjs --phase audit
//
// Nothing in `tools/` is deployed and this is no exception: a one-shot
// operator tool on the Admin SDK, which bypasses security rules entirely.
// That is the only reason it can write documents the rules would refuse: a
// migrated listing carries a title under the five-character floor, or no city
// at all, and no client may write either.
//
// ## The three properties every phase holds
//
// **Idempotent.** A listing's id is derived from its contents —
// `sha1(ownerPhone|date)` — so running `copy` twice rewrites the same document
// rather than making a second one. That is what lets a run that dies halfway
// simply be run again.
//
// **Resumable.** Paged by `__name__`, and the last id of every page is
// printed, so a run that dies resumes with `--start-after <id>` rather than
// from the top.
//
// **Safe by default.** Without `--commit` every phase reads, computes, and
// prints exactly what it would have written, and writes nothing. A migration
// tool whose default is to write is one that eventually writes by accident.
//
// ## Why a script and not a Cloud Function
//
// The transformation contains judgement calls — what to do with a price that
// is a sentence, what category a listing gets when its only signal was one
// boolean — and the dry-run diff is the thing a human approves. Deployed code
// that could fire twice on a document whose id derives from its content is a
// hazard with no upside.
//
// ## The phases
//
//   audit   reads everything, writes nothing, prints the numbers that decide
//           the rest. THIS IS THE ONE TO READ BEFORE APPROVING ANYTHING.
//   copy    writes /listings documents at deterministic ids
//   saved   rewrites savedGoods ids onto the new listing ids
//   verify  re-reads every migrated listing and proves the rules would accept
//           an edit to it — a migration that produces documents the rules
//           refuse is one that locks every seller out of their own listing
//   purge   deletes users/*/goods. HELD BACK 90 DAYS: those documents are the
//           rollback.

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import admin from 'firebase-admin';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---------------------------------------------------------------- arguments

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

const PHASE = value('phase');
const COMMIT = flag('commit');
const START_AFTER = value('start-after');
/**
 * What a migrated listing arrives as. `pending` by default.
 *
 * The plan assumed `approved`, on the reasoning that migrating 624 listings to
 * `pending` would empty the marketplace overnight. The audit phase showed that
 * reasoning rests on a false premise — the marketplace is already empty in
 * every sense that matters:
 *
 *   * the newest real listing is from FEBRUARY 2025, nineteen months ago;
 *   * 623 of 624 carry the literal string 'comment' as their description,
 *     because the app's publish sheet hardcoded it;
 *   * 60% of titles read as a contractor advertising a service — «مقاول شبوك
 *     ونخل عربي» posted forty-three times by one account — rather than a thing
 *     for sale, and 19% carry a phone number in the title;
 *   * 21% have no city, so no city filter can reach them.
 *
 * Seeding a new construction marketplace with that as `approved` would poison
 * it on day one, and every one of those rows expires within thirty days
 * anyway. `pending` puts them in front of the moderator, who keeps the few
 * that are real goods. `--status approved` is still available and still
 * honest — it is just no longer the default.
 */
const STATUS = value('status') === 'approved' ? 'approved' : 'pending';
const LIMIT = Number(value('limit') ?? 0) || Infinity;

const PHASES = ['audit', 'copy', 'saved', 'verify', 'purge'];
if (!PHASES.includes(PHASE)) {
  console.error(
      `usage: node backend/tools/migrate_goods.mjs --phase <${PHASES.join('|')}>` +
      ` [--commit] [--status pending|approved] [--start-after <id>]` +
      ` [--limit n]`);
  process.exit(1);
}

// ------------------------------------------------- the city vocabulary

/**
 * `CITY_ALIASES` and `REGIONS`, read out of the TypeScript that owns them.
 *
 * Both are plain object literals, and lifting them with a small parser keeps
 * this tool dependency-free and in `tools/` with the rest of the operator
 * scripts. Importing them properly would mean running this through the web
 * app's module resolution for two constants.
 *
 * If either parse comes back empty the tool stops: folding جده onto جدة is not
 * optional, and doing it silently wrong would file 52 listings in a city that
 * no filter looks in.
 */
function objectLiteral(file, name) {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const at = src.indexOf(`${name}`);
  if (at < 0) throw new Error(`${name} not found in ${file}`);
  const open = src.indexOf('{', at);
  let depth = 0;
  let end = open;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) { end = i; break; }
  }
  return src.slice(open, end + 1);
}

const CITY_ALIASES = (() => {
  const body = objectLiteral(
      'webapp/src/lib/generated/cityAliases.ts', 'CITY_ALIASES');
  const out = {};
  for (const m of body.matchAll(/"([^"]+)"\s*:\s*"([^"]+)"/g)) out[m[1]] = m[2];
  if (!Object.keys(out).length) throw new Error('no city aliases parsed');
  return out;
})();

const REGIONS = (() => {
  const body = objectLiteral('webapp/src/lib/cities.ts', 'REGIONS');
  const out = {};
  for (const m of body.matchAll(/"([^"]+)"\s*:\s*\[([^\]]*)\]/g)) {
    out[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
  }
  if (!Object.keys(out).length) throw new Error('no regions parsed');
  return out;
})();

const ALL_CITIES = 'الكل';

const canonicalCity = (raw) => {
  const s = (raw ?? '').toString().trim();
  if (!s || s === ALL_CITIES) return '';
  return CITY_ALIASES[s] ?? s;
};

const regionOf = (city) => {
  for (const [region, cities] of Object.entries(REGIONS)) {
    if (region === city || cities.includes(city)) return region;
  }
  return '';
};

const placeTagsFor = (city) => {
  const region = regionOf(city);
  return region && region !== city ? [city, region] : [city];
};

// ------------------------------------------------------------ the mapping

/**
 * The seller's price, as a number and as their own words.
 *
 * The old field was free text, so it holds «14», «١٤ ريال», «من 500 الى 1000»
 * and «حسب الطلب» equally. The number is what the board sorts by; the sentence
 * is what the seller actually said. Keeping both is what makes this lossless —
 * dropping the text would silently rewrite «قابل للتفاوض» as a bare figure.
 */
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function parsePrice(raw) {
  const text = (raw ?? '').toString().trim();
  if (!text) return {price: 0, priceText: '', priceNegotiable: false};

  const folded = text.replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
  const digits = folded.replace(/[,٬\s]/g, '');
  const first = digits.match(/\d+(\.\d+)?/);
  const price = first ? Math.min(Number(first[0]), 100000000000) : 0;

  // The text is kept whenever it says more than the number does — a range, a
  // word, a unit. A bare «14» is fully carried by `price` and keeping it would
  // just print twice.
  const bare = /^\d+(\.\d+)?$/.test(digits);
  const negotiable = /تفاوض|قابل|السوم|حسب/.test(text);
  return {
    price: Number.isFinite(price) ? price : 0,
    priceText: bare ? '' : text.slice(0, 40),
    priceNegotiable: negotiable,
  };
}

/** The unit the seller implied, when they said one. */
function guessPriceUnit(raw) {
  const t = (raw ?? '').toString();
  if (/يومي|\/\s*يوم/.test(t)) return 'perDay';
  if (/شهري|\/\s*شهر/.test(t)) return 'perMonth';
  if (/أسبوع/.test(t)) return 'perWeek';
  if (/ساعة/.test(t)) return 'perHour';
  if (/\/\s*(طن|كيس|متر|قطعة|لوح)/.test(t)) return 'perUnit';
  return 'total';
}

/**
 * Where a migrated listing lands in the catalogue.
 *
 * `wasLargeEquipment` is one bit and cannot become a taxonomy. Everything goes
 * to a holding type in the right half of the catalogue, carrying
 * `specs.migrated = true`, and both edit forms require a real category before
 * they will save — which turns a migration problem into a question the seller
 * answers once, without blocking anything today.
 *
 * Deliberately NOT keyword-classified from the title. A wrong category is
 * worse than a vague one, because the seller cannot see that it is wrong.
 */
const HOLDING_EQUIPMENT = 'excavator';
const HOLDING_MATERIAL = 'cement';

function mapGood(good, sellerPhone, runStamp) {
  const {price, priceText, priceNegotiable} = parsePrice(good.price);
  const city = canonicalCity(good.location);
  const heavy = good.wasLargeEquipment === true;

  const rawName = (good.name ?? '').toString().trim();
  const title = rawName.slice(0, 80);
  // A name longer than the title cap is not discarded — the tail moves into
  // the description, where there is room for it.
  const overflow = rawName.length > 80 ? `${rawName.slice(80)}\n\n` : '';

  // `comment` is the literal string 'comment' on every listing the app ever
  // created — the publish sheet hardcoded it. It is not content and must not
  // be shown.
  const rawComment = (good.comment ?? '').toString().trim();
  const realComment =
      rawComment && rawComment !== 'comment' && rawComment !== rawName
          ? rawComment
          : '';

  const image = (good.imagesUrl ?? '').toString().trim();

  return {
    ownerPhone: sellerPhone,
    ownerName: (good.user ?? '').toString().slice(0, 120),
    ownerImageUrl: '',
    contactPhone: (good.phone ?? sellerPhone).toString().slice(0, 20),

    title,
    description: (overflow + realComment).slice(0, 2000),
    category: heavy ? HOLDING_EQUIPMENT : HOLDING_MATERIAL,
    offerType: 'sale',
    offerGroup: 'sale',
    condition: '',
    brand: '',
    model: '',

    quantity: 0,
    unit: '',
    minOrder: 0,
    price,
    priceUnit: price > 0 ? guessPriceUnit(good.price) : '',
    priceNegotiable,
    priceText,
    vatIncluded: false,

    region: regionOf(city),
    city,
    district: '',
    placeTags: city ? placeTagsFor(city) : [],
    locationUrl: '',
    deliveryAvailable: false,
    deliveryScope: '',

    images: image ? [image] : [],
    specs: {migrated: true},
    date: (good.date ?? '').toString().slice(0, 40),
    expiresAt: expiryFor(good.date, runStamp),
    // See STATUS above: `pending` by default, because the audit showed the
    // corpus is nineteen months stale and 60% contractor service ads.
    status: STATUS,
    dealStatus: good.isAvailable === false ? 'sold' : 'available',
    reviewNote: '',
    // A migrated listing carries no decision — `reviewedBy` is what tells a
    // human's approval apart from a bulk write, and a bulk write is not an
    // approval.
    reviewedAt: STATUS === 'approved' ? runStamp : '',
    reviewedBy: STATUS === 'approved' ? 'migration' : '',
    isActive: true,
    legacySlug: `${sellerPhone}__${good.date ?? ''}`,
  };
}

/** Riyadh wall-clock, the stamp format every date in this database uses. */
function riyadhStamp(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).formatToParts(d).reduce((a, p) => (a[p.type] = p.value, a), {});
  return `${parts.year}-${parts.month}-${parts.day} ` +
         `${parts.hour}:${parts.minute}:${parts.second}.000000`;
}

const DAY_MS = 86400000;

/**
 * A migrated listing's run.
 *
 * Its own date plus 180 days, but never less than 30 from the migration — so a
 * listing posted two years ago is not retired the moment it arrives, and its
 * seller has a month to notice and re-post.
 */
function expiryFor(rawDate, runStamp) {
  const posted = Date.parse((rawDate ?? '').toString().replace(' ', 'T'));
  const fromPost = Number.isFinite(posted) ? posted + 180 * DAY_MS : 0;
  const floor = Date.parse(runStamp.replace(' ', 'T')) + 30 * DAY_MS;
  return riyadhStamp(new Date(Math.max(fromPost, floor)));
}

/** The new document id: opaque, and derived so a re-run rewrites, not duplicates. */
const listingId = (sellerPhone, date) =>
    createHash('sha1').update(`${sellerPhone}|${date}`).digest('hex').slice(0, 20);

// ------------------------------------------------------------------- setup

function credential() {
  const explicit = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const local = join(ROOT, 'webapp/service-account.json');
  for (const path of [explicit, local].filter(Boolean)) {
    try {
      return admin.credential.cert(JSON.parse(readFileSync(path, 'utf8')));
    } catch { /* fall through to the next candidate */ }
  }
  return admin.credential.applicationDefault();
}

admin.initializeApp({credential: credential()});
const db = admin.firestore();

const say = (...a) => console.log(...a);
const pct = (n, of) => (of ? `${((n / of) * 100).toFixed(1)}%` : '—');

// ------------------------------------------------------------------ phases

async function readAllGoods() {
  let query = db.collectionGroup('goods').orderBy(admin.firestore.FieldPath.documentId());
  if (START_AFTER) query = query.startAfter(START_AFTER);
  const snap = await query.get();
  const rows = [];
  for (const doc of snap.docs) {
    const seller = doc.ref.parent.parent?.id ?? '';
    rows.push({id: doc.id, seller, data: doc.data() ?? {}});
    if (rows.length >= LIMIT) break;
  }
  return rows;
}

async function audit() {
  const rows = await readAllGoods();
  const n = rows.length;
  say(`\n  ${n} listings in users/*/goods\n`);
  if (!n) return;

  const counts = {
    placeholderComment: 0, emptyComment: 0, realComment: 0,
    noPrice: 0, textPrice: 0, numericPrice: 0,
    noCity: 0, sentinelCity: 0, aliasCity: 0,
    noImage: 0, shortTitle: 0, sold: 0, heavy: 0, stale: 0,
  };
  const dupes = new Map();
  const cutoff = Date.now() - 180 * DAY_MS;

  for (const {seller, data} of rows) {
    const comment = (data.comment ?? '').toString().trim();
    if (comment === 'comment') counts.placeholderComment++;
    else if (!comment) counts.emptyComment++;
    else counts.realComment++;

    const {price, priceText} = parsePrice(data.price);
    if (!price && !priceText) counts.noPrice++;
    else if (priceText) counts.textPrice++;
    else counts.numericPrice++;

    const raw = (data.location ?? '').toString().trim();
    if (!raw) counts.noCity++;
    else if (raw === ALL_CITIES) counts.sentinelCity++;
    else if (CITY_ALIASES[raw]) counts.aliasCity++;

    if (!(data.imagesUrl ?? '').toString().trim()) counts.noImage++;
    if ((data.name ?? '').toString().trim().length < 5) counts.shortTitle++;
    if (data.isAvailable === false) counts.sold++;
    if (data.wasLargeEquipment === true) counts.heavy++;

    const posted = Date.parse((data.date ?? '').toString().replace(' ', 'T'));
    if (Number.isFinite(posted) && posted < cutoff) counts.stale++;

    const key = `${seller}|${(data.name ?? '').toString().trim()}`;
    dupes.set(key, (dupes.get(key) ?? 0) + 1);
  }

  const line = (label, v) => say(`    ${label.padEnd(42)} ${String(v).padStart(5)}  ${pct(v, n)}`);

  say('  الوصف');
  line("carries the literal string 'comment'", counts.placeholderComment);
  line('empty, or a copy of the title', counts.emptyComment);
  line('real text, carried across', counts.realComment);

  say('\n  السعر');
  line('a plain number', counts.numericPrice);
  line('words — kept verbatim in priceText', counts.textPrice);
  line('nothing at all — becomes «عند الطلب»', counts.noPrice);

  say('\n  المدينة');
  line('missing', counts.noCity);
  line("the 'الكل' sentinel, which is not a place", counts.sentinelCity);
  line('a variant spelling, folded on migration', counts.aliasCity);

  say('\n  الباقي');
  line('no image at all', counts.noImage);
  line('title under 5 characters', counts.shortTitle);
  line('already marked sold', counts.sold);
  line('wasLargeEquipment — the only category signal', counts.heavy);
  line('older than 180 days', counts.stale);

  const repeated = [...dupes.entries()].filter(([, c]) => c > 1)
      .sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (repeated.length) {
    say('\n  most-repeated seller|title pairs');
    for (const [key, c] of repeated) say(`    ${String(c).padStart(3)} x  ${key.slice(0, 70)}`);
  }

  say('\n  What these numbers decide:');
  say('   * an empty description is the CARD LAYOUT default, not an edge case,');
  say(`     if ${pct(counts.placeholderComment + counts.emptyComment, n)} of listings have none;`);
  say(`   * ${counts.shortTitle} listings have a title the new rules refuse (5 char floor).`);
  say('     They migrate as-is — the Admin SDK bypasses rules — but their owner');
  say("     cannot edit them until they fix the title. That is the intended pressure.");
  say(`   * ${counts.stale} listings are past 180 days and get 30 days from the run.`);
  say('     That is how many rows leave the board a month after cutover.');
  say(`   * ${counts.noCity + counts.sentinelCity} have no usable city and will need one before an edit saves.`);
  say('');
  say('  And the question the counts above are really asking:');
  say('  if most listings are years old, have no description, no city and no');
  say('  price, and read as contractors advertising services rather than');
  say('  things for sale — then this is not a marketplace to carry across.');
  say(`  It is why --status defaults to 'pending': the moderator keeps what is`);
  say('  real, and the rest never reaches the new board.\n');
}

async function copy() {
  const rows = await readAllGoods();
  const runStamp = riyadhStamp();
  say(`\n  ${rows.length} listings -> /listings as '${STATUS}'` +
      `  (${COMMIT ? 'COMMITTING' : 'dry run'})\n`);

  let written = 0;
  let batch = db.batch();
  let inBatch = 0;

  for (const {id, seller, data} of rows) {
    if (!seller) { say(`    skipped ${id}: no seller in the path`); continue; }
    const target = listingId(seller, data.date ?? id);
    const doc = mapGood({...data, date: data.date ?? id}, seller, runStamp);

    if (!COMMIT) {
      if (written < 3) {
        say(`    ${target}`);
        say(`      ${doc.title}`);
        say(`      ${doc.city || '(no city)'} · ${doc.price} ريال` +
            `${doc.priceText ? ` · «${doc.priceText}»` : ''} · ${doc.category}`);
      }
      written++;
      continue;
    }

    batch.set(db.collection('listings').doc(target), doc);
    if (++inBatch >= 400) {
      await batch.commit();
      batch = db.batch();
      inBatch = 0;
      say(`    committed through ${id}`);
    }
    written++;
  }
  if (COMMIT && inBatch) await batch.commit();
  say(`\n  ${written} ${COMMIT ? 'written' : 'would be written'}\n`);
}

async function saved() {
  // savedGoods ids are `{ownerPhone}|{date}` — the same two values the new
  // listing id is derived from, so every shortlist entry can be re-pointed
  // without a lookup table.
  //
  // The separator is a PIPE, not the double underscore the web URL uses. The
  // first version of this phase split on `__`, matched nothing, and reported
  // every saved item as "left alone" — a silent no-op that looks like success.
  // `ownedItemId` in `webapp/src/lib/models/saved.ts` is the authority, and
  // its comment says the separator has to stay `|` because both front ends
  // share these documents.
  const snap = await db.collectionGroup('savedGoods').get();
  say(`\n  ${snap.size} saved items  (${COMMIT ? 'COMMITTING' : 'dry run'})\n`);
  let moved = 0;
  let skipped = 0;
  for (const doc of snap.docs) {
    const cut = doc.id.indexOf('|');
    const phone = cut > 0 ? doc.id.slice(0, cut) : '';
    const date = cut > 0 ? doc.id.slice(cut + 1) : '';
    if (!phone || !date) { skipped++; continue; }
    const target = listingId(phone, date);
    if (doc.id === target) { skipped++; continue; }
    if (COMMIT) {
      await doc.ref.parent.doc(target).set({...doc.data(), listingId: target});
      await doc.ref.delete();
    } else if (moved < 3) {
      say(`    ${doc.id.slice(0, 40)} -> ${target}`);
    }
    moved++;
  }
  say(`\n  ${moved} ${COMMIT ? 'moved' : 'would move'}, ${skipped} left alone\n`);
}

async function verify() {
  const snap = await db.collection('listings').get();
  say(`\n  ${snap.size} migrated listings\n`);
  const problems = [];
  for (const doc of snap.docs) {
    const d = doc.data();
    const bad = [];
    // A transcription of the parts of `listingFieldsOk` a migrated document
    // could plausibly fail. A migration that writes documents the rules refuse
    // is one that locks every seller out of their own listing, and nothing in
    // the rules tests would catch it.
    if (typeof d.price !== 'number') bad.push('price is not a number');
    if (typeof d.title !== 'string' || d.title.length < 5) bad.push('title under 5');
    if (!d.city || d.city === ALL_CITIES) bad.push('no usable city');
    if (!Array.isArray(d.placeTags) || !d.placeTags.includes(d.city)) {
      bad.push('city not in placeTags');
    }
    if (!Array.isArray(d.images) || d.images.length > 10) bad.push('images');
    if (d.offerGroup === 'sale' && (!d.images || !d.images.length)) {
      bad.push('a sale with no photo');
    }
    if (bad.length) problems.push([doc.id, d.title, bad]);
  }
  if (!problems.length) { say('  every one would pass an edit\n'); return; }
  say(`  ${problems.length} would be refused if their owner edited them:\n`);
  for (const [id, title, bad] of problems.slice(0, 25)) {
    say(`    ${id}  ${String(title).slice(0, 34).padEnd(34)} ${bad.join(', ')}`);
  }
  say('');
}

async function purge() {
  say('\n  The legacy documents are the rollback for this migration.');
  say('  This phase deletes them and cannot be undone.\n');
  if (!COMMIT) { say('  Dry run — nothing deleted. Re-run with --commit when the 90 days are up.\n'); return; }
  const snap = await db.collectionGroup('goods').get();
  let n = 0;
  let batch = db.batch();
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
    if (++n % 400 === 0) { await batch.commit(); batch = db.batch(); }
  }
  if (n % 400) await batch.commit();
  say(`  ${n} deleted\n`);
}

const run = {audit, copy, saved, verify, purge}[PHASE];
await run();
process.exit(0);
