// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// diff_boards — the property board on Postgres against the board on Firestore, as a
// visitor sees them (plan §13a). The comparison itself is `src/lib/diffBoards.ts`, and
// its tests; this reads the two sites and prints the result.
//
//   FIRESTORE_BASE=https://<site reading Firestore> POSTGRES_BASE=https://<site reading Postgres> \
//     node webapp/scripts/diff-boards.mjs [--pages 3] [--cities جدة,الرياض]
//
// Both sites must serve the SAME data: Postgres loaded from the Firestore it is compared
// with. Exit 0 when every difference is declared, 1 when any is not — the gate is zero,
// seven nights running. The report names adverts by title and slug; where the sites serve
// production data, keep the output out of the repository.

import { boardUrls, diffBoard, nextPageHref, parseCards } from '../src/lib/diffBoards.ts';

const FS = (process.env.FIRESTORE_BASE ?? '').replace(/\/$/, '');
const PG = (process.env.POSTGRES_BASE ?? '').replace(/\/$/, '');
if (!FS || !PG) {
  console.error('FIRESTORE_BASE and POSTGRES_BASE are required');
  process.exit(2);
}
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const PAGES = Number(arg('pages', '3'));
const CITIES = arg('cities', '').split(',').map((s) => s.trim()).filter(Boolean);

async function read(base, path) {
  const cards = [];
  let next = path;
  let pages = 0;
  while (next && pages < PAGES) {
    const res = await fetch(`${base}${next}`);
    if (res.status !== 200) throw new Error(`${base}${next} answered ${res.status}`);
    const html = await res.text();
    cards.push(...parseCards(html));
    next = nextPageHref(html);
    pages++;
  }
  return { cards, exhausted: next === null };
}

// A Firestore id → the Postgres slug, by asking the Postgres site: it answers a Firestore
// id of an advert it shows with a 308 to the slug (5g), and anything else without one.
const slugs = new Map();
async function learnSlugs(segments) {
  for (const segment of segments) {
    if (slugs.has(segment)) continue;
    const res = await fetch(`${PG}/properties/${encodeURIComponent(segment)}`, { redirect: 'manual' });
    const to = res.headers.get('location');
    const m = to && /\/properties\/([^/?#]+)$/.exec(new URL(to, PG).pathname);
    slugs.set(segment, [301, 307, 308].includes(res.status) && m ? decodeURIComponent(m[1]) : null);
  }
}

let unexplained = 0;
const declared = {};
for (const { path, query } of [{ path: '/', query: { sort: 'newest', postedSince: false } }, ...boardUrls(CITIES)]) {
  const [firestore, postgres] = await Promise.all([read(FS, path), read(PG, path)]);
  await learnSlugs(firestore.cards.map((c) => c.segment));
  const diffs = diffBoard(query, firestore, postgres, (s) => slugs.get(s) ?? null);
  const loose = diffs.filter((d) => d.declared === null);
  for (const d of diffs) if (d.declared) declared[d.declared] = (declared[d.declared] ?? 0) + 1;
  unexplained += loose.length;
  console.log(`${loose.length ? 'DIFF' : 'same'} ${path}  firestore ${firestore.cards.length}, postgres ${postgres.cards.length}`
    + (diffs.length > loose.length ? `, ${diffs.length - loose.length} declared` : ''));
  for (const d of loose) console.log(`     ${d.kind} ${d.key}  «${d.title}»`);
}

console.log('\ndeclared differences:', Object.keys(declared).length ? JSON.stringify(declared) : 'none');
console.log(`differs, and no case covers it: ${unexplained}`);
process.exit(unexplained === 0 ? 0 : 1);
