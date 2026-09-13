// Rebuilds `placeTags` on any property whose entries are not values the
// vocabulary can produce.
//
//   node backend/tools/repair_property_place_tags.js            # dry run
//   node backend/tools/repair_property_place_tags.js --commit   # writes
//
// Credentials, and the "nothing in tools/ is deployed" note, as in
// `backfill_property_district_tags.js`.
//
// ## The defect
//
// `placeTags` is matched with `array-contains`, so every entry has to be a
// string some filter can actually send. Thirteen properties in production carry
// a region entry that no filter can produce:
//
//     "منطقة الرياض"        x10
//     "منطقة مكة المكرمة"   x3
//
// The vocabulary's region entries are `الرياض` and `مكـة المكرمة` — no «منطقة»
// prefix, and the second with a tatweel. Neither stored spelling is in
// `AllCities.cities`, so neither is reachable: filtering مكـة المكرمة sends
// `array-contains 'مكـة المكرمة'` and misses all three Jeddah listings, and any
// Riyadh-region listing whose city is not itself الرياض is missed the same way.
// The listings are on the board; they are simply absent from the one filter
// that should find them.
//
// This predates the حي work — the documents date to 2026-09-06 — and the
// `region` FIELD carries the same bad value, harmlessly: nothing queries it, it
// is recomputed from `city` on every write, and it is never displayed.
//
// ## Why this one recomputes where the district backfill appended
//
// The sibling tool appends, precisely so it cannot disturb what is there. Here
// what is there is the defect, and the repair is not "translate the bad entry"
// but "derive the whole array from `city` again", because the two cases differ:
//
//   * الرياض  — the city IS its region, so the correct array has NO region
//     entry at all and the bad one is simply dropped;
//   * جدة     — the region entry is wrong and becomes `مكـة المكرمة`.
//
// A translation would have produced a duplicate `الرياض` in the first case. Any
// `d:` tag already present is carried through and kept last, which is where
// `firestore.rules` requires it.
//
// Only documents that actually change are written, so re-running is a no-op.
const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

const argv = process.argv.slice(2);
const commit = argv.includes('--commit');

function credential() {
  const envPath = path.resolve(__dirname, '..', 'webapp', '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const t = line.trim();
      if (!t.startsWith('FIREBASE_SERVICE_ACCOUNT')) continue;
      const raw = t.slice(t.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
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
// Lifted out of the source of truth rather than restated. `REGIONS` is
// hand-written TypeScript, so the trailing commas TS allows and JSON does not
// are stripped before parsing; the generated alias table is already JSON-shaped.
const web = (rel) =>
  fs.readFileSync(path.resolve(__dirname, '..', 'webapp', 'src', 'lib', rel), 'utf8');

function objectLiteral(source, declaration) {
  const at = source.indexOf(declaration);
  if (at < 0) throw new Error(`${declaration} not found — the source moved`);
  const open = source.indexOf('{', at);
  const close = source.indexOf('\n};', open);
  const body = source.slice(open, close + 2).replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(body);
}

const REGIONS = objectLiteral(web('cities.ts'), 'export const REGIONS');
const aliasSource = web('generated/cityAliases.ts');
const ALIASES = {
  ...objectLiteral(aliasSource, 'export const CITY_ALIASES_UNLISTED'),
  ...objectLiteral(aliasSource, 'export const CITY_ALIASES'),
};

const canonical = (raw) => {
  const t = (raw || '').trim().replace(/\s+/g, ' ');
  return ALIASES[t] || t;
};

const regionOf = (city) => {
  const c = canonical(city);
  if (Object.prototype.hasOwnProperty.call(REGIONS, c)) return c;
  for (const [r, cities] of Object.entries(REGIONS)) {
    if (cities.includes(c)) return r;
  }
  return '';
};

/** Every string a place filter can actually send. */
const KNOWN = new Set([...Object.keys(REGIONS), ...Object.values(REGIONS).flat()]);

(async () => {
  const snap = await db.collection('properties')
    .select('city', 'district', 'placeTags', 'region').get();

  const plan = [];
  for (const doc of snap.docs) {
    const city = canonical(doc.get('city'));
    if (!city) continue;
    const tags = doc.get('placeTags');
    if (!Array.isArray(tags)) continue;

    // An entry that is neither a known place nor a district tag is unreachable.
    const unreachable = tags.filter(
      (t) => typeof t !== 'string' || (!t.startsWith('d:') && !KNOWN.has(t)),
    );
    if (unreachable.length === 0) continue;

    const region = regionOf(city);
    const kept = tags.filter((t) => typeof t === 'string' && t.startsWith('d:'));
    const next = [city, ...(region && region !== city ? [region] : []), ...kept];

    plan.push({id: doc.id, city, before: tags, after: next, region, unreachable});
  }

  console.log(`properties scanned: ${snap.size}`);
  console.log(`  to repair:        ${plan.length}`);
  for (const p of plan) {
    console.log(`    ${p.id}  ${p.city}`);
    console.log(`        - ${JSON.stringify(p.before)}`);
    console.log(`        + ${JSON.stringify(p.after)}`);
  }

  if (!commit) {
    console.log('\ndry run — nothing written. Re-run with --commit to apply.');
    process.exit(0);
  }

  const batch = db.batch();
  for (const p of plan) {
    // The `region` field goes with it. Nothing queries it, but leaving one half
    // of the same fact repaired and the other half wrong is how the next person
    // concludes the repair did not run.
    batch.update(db.collection('properties').doc(p.id), {
      placeTags: p.after,
      region: p.region,
    });
  }
  if (plan.length) await batch.commit();
  console.log(`\nwrote ${plan.length} documents.`);
  process.exit(0);
})();
