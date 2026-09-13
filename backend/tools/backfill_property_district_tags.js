// Adds the قسم الأحياء tag to `placeTags` on every property whose stored حي is
// one the vocabulary actually lists.
//
//   node backend/tools/backfill_property_district_tags.js            # dry run
//   node backend/tools/backfill_property_district_tags.js --commit   # writes
//
// Credentials come from `webapp/.env.local`'s `FIREBASE_SERVICE_ACCOUNT`, the
// same key `/api/session` uses, or from `GOOGLE_APPLICATION_CREDENTIALS`.
//
// Nothing in `tools/` is deployed. This runs on the Admin SDK, which bypasses
// security rules entirely.
//
// ## Why this is needed the day the filter ships
//
// The حي became a picked value with its own filter, and the board narrows on a
// `d:<city>:<district>` entry inside `placeTags` — one `array-contains` that
// answers a region, a city or a حي at the same cost. Every property published
// before that change has its حي in the free-text `district` field and NOTHING in
// `placeTags`, so the new filter matches none of them.
//
// Measured before this was written: 19 properties, 17 carrying a حي, **15 of
// them spelled exactly as the vocabulary spells it**. Without this the finest
// filter on the board returns nothing for 100% of the catalogue while the data
// to answer it is sitting in the documents. With it, 15 of 19 become findable
// by حي immediately.
//
// ## What it does NOT touch
//
// * **`listings`.** All 624 of them store an empty `district` — the field was
//   never filled on that collection — so there is nothing to derive a tag from.
//   A pass over them would write nothing and read 624 documents to discover it.
// * **A حي the vocabulary does not list.** Two exist: «المدينة المنورة / السد»
//   and «المدينة المنورة / أضف عقارك» — the second is the page's own call to
//   action, captured by the free-text box this replaced, which is the argument
//   for the picker in one line. Guessing what either meant would file a listing
//   under a place its owner never chose, so both keep their free text and gain
//   no tag. Fixing them is an editorial decision, not a migration.
// * **Anything already tagged.** Re-running is a no-op.
//
// ## The shape it writes
//
// The tag is APPENDED, never recomputed. Rebuilding `placeTags` from the stored
// city would silently rewrite the two existing entries — and a city held under
// a variant spelling would come back canonicalised, moving the listing between
// filters as a side effect of a migration that was supposed to add one tag.
// Appending also lands the tag at exactly the index `firestore.rules` requires:
// `[city, region, d:…]` for an ordinary city, `[city, d:…]` for a region seat.
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

const argv = process.argv.slice(2);
const commit = argv.includes('--commit');

if (argv.includes('--help') || argv.includes('-h')) {
  console.log(`
Adds d:<city>:<district> to properties.placeTags where the stored حي is listed.

  node backend/tools/backfill_property_district_tags.js            dry run (default)
  node backend/tools/backfill_property_district_tags.js --commit   write
`.trim());
  process.exit(0);
}

// ---------------------------------------------------------------- credentials

function credential() {
  const envPath = path.resolve(__dirname, '..', 'webapp', '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('FIREBASE_SERVICE_ACCOUNT')) continue;
      const raw = trimmed.slice(trimmed.indexOf('=') + 1).trim()
        .replace(/^["']|["']$/g, '');
      return admin.credential.cert(JSON.parse(raw));
    }
  }
  const sa = path.resolve(__dirname, '..', 'webapp', 'service-account.json');
  if (fs.existsSync(sa)) {
    return admin.credential.cert(JSON.parse(fs.readFileSync(sa, 'utf8')));
  }
  return admin.credential.applicationDefault();
}

admin.initializeApp({credential: credential()});
const db = admin.firestore();

// ------------------------------------------------------------ the vocabulary
//
// Read out of the generated TypeScript rather than duplicated here. The table
// is generated from `mobile-app/lib/data/places.dart` and pinned to it by
// `generatedDrift.test.ts`; a second hand-kept copy in `tools/` would be a
// third spelling of the same list, and the one nobody would think to update.
function districts() {
  const ts = fs.readFileSync(
    path.resolve(__dirname, '..', 'webapp', 'src', 'lib', 'generated', 'places.ts'),
    'utf8',
  );
  const at = ts.indexOf('export const DISTRICTS');
  const open = ts.indexOf('{', at);
  const close = ts.indexOf('\n};', open);
  return JSON.parse(ts.slice(open, close + 2));
}

const DISTRICTS = districts();
const tagFor = (city, district) => `d:${city}:${district}`;

(async () => {
  const snap = await db.collection('properties')
    .select('city', 'district', 'placeTags').get();

  const plan = [];
  const skipped = {noDistrict: 0, notListed: [], alreadyTagged: 0, oddTags: []};

  for (const doc of snap.docs) {
    const city = (doc.get('city') || '').trim();
    const district = (doc.get('district') || '').trim();
    const tags = doc.get('placeTags');

    if (!district) { skipped.noDistrict++; continue; }
    if (!Array.isArray(tags) || tags.length === 0 || tags.length > 2) {
      // Nothing sane to append to. Reported rather than repaired: a document
      // whose tags are already an unexpected shape is a separate question.
      skipped.oddTags.push(doc.id);
      continue;
    }
    if (tags.some((t) => typeof t === 'string' && t.startsWith('d:'))) {
      skipped.alreadyTagged++;
      continue;
    }
    if (!(DISTRICTS[city] || []).includes(district)) {
      skipped.notListed.push(`${city} / ${district}`);
      continue;
    }
    plan.push({id: doc.id, city, district, tags: [...tags, tagFor(city, district)]});
  }

  console.log(`properties scanned: ${snap.size}`);
  console.log(`  no حي stored:      ${skipped.noDistrict}`);
  console.log(`  already tagged:    ${skipped.alreadyTagged}`);
  console.log(`  حي not in the list:${skipped.notListed.length}` +
    (skipped.notListed.length ? `  -> ${skipped.notListed.join(' | ')}` : ''));
  if (skipped.oddTags.length) {
    console.log(`  unexpected placeTags: ${skipped.oddTags.join(' | ')}`);
  }
  console.log(`  to tag:            ${plan.length}`);
  for (const p of plan) console.log(`    ${p.id}  ${p.city} / ${p.district}`);

  if (!commit) {
    console.log('\ndry run — nothing written. Re-run with --commit to apply.');
    process.exit(0);
  }

  // One batch: fifteen documents is nowhere near the 500 limit, and all-or-
  // nothing is the right failure mode for a migration this small.
  const batch = db.batch();
  for (const p of plan) {
    batch.update(db.collection('properties').doc(p.id), {placeTags: p.tags});
  }
  if (plan.length) await batch.commit();
  console.log(`\nwrote ${plan.length} documents.`);
  process.exit(0);
})();
