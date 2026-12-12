// منصة مقاولون — what is actually in Firestore.
//
// READ ONLY. It opens no transaction, writes nothing, and the credential it
// uses is the same one the website reads with.
//
// The schema in `backend/db` is a hundred tables of assumptions about this
// data, and all 730 of its tests run against rows the tests invented. This is
// the first contact with the real thing, and it exists to be run BEFORE any
// loader is written, because `backend/db/README.md` freezes those files at
// the first ETL run against real data — so a wrong column is a text edit today
// and a migration afterwards.
//
// It reports what is there, not what should be. Every field of every document
// in every collection and subcollection: the types seen, how often each is
// absent, how many distinct values, and the extremes. A field that is a string
// in 4,000 documents and a number in three is the shape that breaks a loader
// at 2am, and it is invisible to anything that samples.
//
//   node src/profile.mjs            # everything
//   node src/profile.mjs users      # one collection
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { readFileSync } from 'node:fs';
import { privateDir, writePrivate } from './private-files.mjs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const KEY = process.env.SERVICE_ACCOUNT || join(HERE, '../../../webapp/service-account.json');
initializeApp({ credential: cert(JSON.parse(readFileSync(KEY, 'utf8'))) });
const db = getFirestore();
const only = process.argv[2];

/**
 * This profile is committed. The data it profiles is not, and must not be:
 * every account's name and phone number is in that database, and an earlier
 * version of this file wrote 152 phone numbers and 322 names into a file that
 * reached git. What a loader needs from a profile is the SHAPE — how long, what
 * pattern, how many distinct — and never the value.
 *
 * So a string is reduced to its shape before it is recorded: digits become 9,
 * Arabic letters ا, Latin letters a. `+966551234567` becomes `+9999999999999`,
 * which still says "E.164, thirteen characters" and no longer says whose.
 * Run with PROFILE_RAW=1 to keep values, and do not commit the result.
 */
const RAW = process.env.PROFILE_RAW === '1';
const shape = (s) => RAW ? s : s
  .replace(/[0-9\u0660-\u0669]/g, '9')
  .replace(/[\u0621-\u064A]/g, 'ا')
  .replace(/[A-Za-z]/g, 'a');

/** The type name that matters to a loader, not the one JavaScript reports. */
function kindOf(v) {
  if (v === null) return 'null';
  if (v instanceof Timestamp) return 'timestamp';
  if (Array.isArray(v)) return v.length === 0 ? 'array(empty)' : `array<${new Set(v.map(kindOf)).size > 1 ? 'MIXED' : kindOf(v[0])}>`;
  if (typeof v === 'object' && v.constructor?.name === 'GeoPoint') return 'geopoint';
  if (typeof v === 'object' && v._path) return 'reference';
  if (typeof v === 'object') return 'map';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  return typeof v;
}

class Field {
  constructor() { this.seen = 0; this.kinds = new Map(); this.values = new Set();
                  this.min = null; this.max = null; this.maxLen = 0; this.examples = []; }
  add(v) {
    this.seen++;
    const k = kindOf(v);
    this.kinds.set(k, (this.kinds.get(k) || 0) + 1);
    if (typeof v === 'string') {
      this.maxLen = Math.max(this.maxLen, v.length);
      if (this.values.size < 60) this.values.add(shape(v));
      if (this.examples.length < 3 && v) this.examples.push(shape(v.slice(0, 60)));
    } else if (typeof v === 'number') {
      this.min = this.min === null ? v : Math.min(this.min, v);
      this.max = this.max === null ? v : Math.max(this.max, v);
    } else if (v instanceof Timestamp) {
      const t = v.toDate().toISOString();
      if (this.min === null || t < this.min) this.min = t;
      if (this.max === null || t > this.max) this.max = t;
    } else if (Array.isArray(v)) {
      this.maxLen = Math.max(this.maxLen, v.length);
      if (this.examples.length < 2) this.examples.push(shape(JSON.stringify(v).slice(0, 80)));
    } else if (v && typeof v === 'object' && this.examples.length < 2) {
      this.examples.push(shape(JSON.stringify(v).slice(0, 120)));
    }
  }
}

/** Every field, including nested maps, as dotted paths. */
function walk(obj, fields, prefix = '') {
  for (const [k, v] of Object.entries(obj ?? {})) {
    const path = prefix ? `${prefix}.${k}` : k;
    (fields[path] ??= new Field()).add(v);
    // One level into maps. Deeper than that and the report is unreadable, and
    // nothing in this data nests further except arrays of maps, handled below.
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Timestamp)
        && v.constructor?.name !== 'GeoPoint' && !v._path && !prefix) {
      walk(v, fields, path);
    }
    if (Array.isArray(v)) {
      for (const el of v.slice(0, 50)) {
        if (el && typeof el === 'object' && !Array.isArray(el) && !(el instanceof Timestamp)) {
          walk(el, fields, `${path}[]`);
        }
      }
    }
  }
}

// The subcollection names, read out of `firestore.rules`, which enumerates
// every path the product can write. Calling `listCollections()` on each of
// 3,073 users is 3,073 sequential round trips and was the first version of
// this file; it is also the wrong shape, because a collection-group query
// reads each subcollection once whatever it hangs off.
//
// A list is a claim, so it is checked rather than trusted: SUBCOLLECTION_SWEEP
// documents are asked what they actually hold, and anything not on this list
// is reported loudly instead of being quietly absent from the profile.
const KNOWN_SUBCOLLECTIONS = [
  'applications', 'askedServices', 'blocked', 'fcmTokens', 'goods', 'hires',
  'ideabooks', 'messages', 'notifications', 'plan', 'private', 'reviews',
  'saved', 'savedGoods', 'savedProperties', 'savedRequests',
];
const SUBCOLLECTION_SWEEP = 400;

async function profile(ref, label, out) {
  const fields = {};
  const subs = new Map();
  let docs = 0;
  const ids = [];
  // Paged, not `.get()` on the whole collection: `users` is 3,073 documents
  // and a subcollection sweep multiplies that. Never sampled — a field that is
  // wrong in three documents out of four thousand is exactly what this is for.
  let last = null;
  for (;;) {
    let q = ref.orderBy('__name__').limit(300);
    if (last) q = q.startAfter(last);
    const snap = await q.get();
    if (snap.empty) break;
    for (const d of snap.docs) {
      docs++;
      // Document ids ARE phone numbers in this database — `users/{phone}`,
      // `applications/{contractorPhone}`, `verificationRequests/{phone}` — so
      // an id list is a list of people. Shaped like every other string; the
      // point of keeping them at all is "what does an id look like here",
      // which survives redaction. (Missed by the first version of this fix,
      // which redacted the values and left the ids; found by `mokawlon-40`.)
      if (ids.length < 8) ids.push(shape(d.id));
      walk(d.data(), fields);
      if (docs <= SUBCOLLECTION_SWEEP) {
        for (const c of await d.ref.listCollections()) {
          subs.set(c.id, (subs.get(c.id) || 0) + 1);
        }
      }
    }
    last = snap.docs[snap.docs.length - 1];
    if (snap.size < 300) break;
  }
  out[label] = {
    docs, sampleIds: ids,
    subcollections: Object.fromEntries(subs),
    fields: Object.fromEntries(Object.entries(fields).map(([name, f]) => [name, {
      present: f.seen, absentInPct: docs ? +(100 * (1 - f.seen / docs)).toFixed(1) : 0,
      kinds: Object.fromEntries(f.kinds),
      distinct: f.values.size >= 60 ? '60+' : f.values.size || undefined,
      min: f.min ?? undefined, max: f.max ?? undefined,
      maxLen: f.maxLen || undefined,
      values: f.values.size && f.values.size < 25 ? [...f.values] : undefined,
      examples: f.examples.length ? f.examples : undefined,
    }])),
  };
  process.stderr.write(`  ${label.padEnd(46)} ${String(docs).padStart(6)} docs, ${Object.keys(fields).length} fields\n`);
  return { docs, subs };
}

const out = {};
const roots = (await db.listCollections()).filter((c) => !only || c.id === only);
process.stderr.write(`profiling ${roots.length} top-level collections (read-only)\n`);
const observed = new Set();
for (const c of roots) {
  const { subs } = await profile(c, c.id, out);
  for (const k of subs.keys()) observed.add(k);
}

// Subcollections are where requests, applications, reviews and messages
// actually live — none of them is a top-level collection, which the plan
// assumed. A collection-group query reads each one whole, once.
process.stderr.write(`\ncollection groups (${KNOWN_SUBCOLLECTIONS.length} known)\n`);
for (const sub of KNOWN_SUBCOLLECTIONS) {
  await profile(db.collectionGroup(sub), `*/${sub}`, out);
}

// The list came from a file. If the sweep saw something not on it, that is a
// collection nobody wrote a rule for, and it would otherwise be missing from
// this profile without anything saying so.
const surprises = [...observed].filter((s) => !KNOWN_SUBCOLLECTIONS.includes(s));
if (surprises.length) {
  process.stderr.write(`\n!! subcollections NOT in firestore.rules: ${surprises.join(', ')}\n`);
  for (const sub of surprises) await profile(db.collectionGroup(sub), `*/${sub}`, out);
}
out.__meta = {
  knownSubcollections: KNOWN_SUBCOLLECTIONS,
  observedInSweep: [...observed],
  sweepDepth: SUBCOLLECTION_SWEEP,
  notInRules: surprises,
};
// Owner-only, like the export (legal issue 31b): with PROFILE_RAW=1 it holds real values.
privateDir(join(HERE, '../out'));
const path = join(HERE, '../out/firestore-profile.json');
writePrivate(path, JSON.stringify(out, null, 2));
process.stderr.write(`\nwrote ${path}\n`);
