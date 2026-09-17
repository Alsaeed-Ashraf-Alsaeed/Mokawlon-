// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// diff_boards — the property board on Postgres against the board on Firestore, as a
// visitor sees them (plan §13a). The comparison, what it covers and what it does not is
// `src/lib/diffBoards.ts`, with its tests; this reads the two sites and prints the result.
//
//   FIRESTORE_BASE=https://<site reading Firestore> POSTGRES_BASE=https://<site reading Postgres> \
//     node webapp/scripts/diff-boards.mjs [--pages 3] [--min-cards 1] [--cities جدة,الرياض]
//
// Both sites must serve the SAME data: Postgres loaded from the Firestore it is compared
// with. Exit 0 only when every difference is declared AND both sites showed adverts; 1
// otherwise; 2 on bad arguments. The report names adverts by title and slug — where the
// sites serve production data, keep the output out of the repository.

import { boardUrls, diffBoard, nextPageHref, parseCards } from '../src/lib/diffBoards.ts';

const FS = (process.env.FIRESTORE_BASE ?? '').replace(/\/$/, '');
const PG = (process.env.POSTGRES_BASE ?? '').replace(/\/$/, '');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
};
const positive = (name, fallback) => {
  const raw = arg(name, fallback);
  if (!/^[1-9][0-9]*$/.test(String(raw))) {
    // A page limit of 0 read nothing from either site, and two empty lists agree
    // (`mokawlon-47`: `--pages 0` exited 0 over two different boards).
    console.error(`--${name} must be a positive whole number, got ${JSON.stringify(raw)}`);
    process.exit(2);
  }
  return Number(raw);
};
if (!FS || !PG) {
  console.error('FIRESTORE_BASE and POSTGRES_BASE are required');
  process.exit(2);
}
const PAGES = positive('pages', '3');
const MIN_CARDS = positive('min-cards', '1');
const CITIES = String(arg('cities', '')).split(',').map((s) => s.trim()).filter(Boolean);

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

// A Firestore id → the Postgres slug, by asking the Postgres site: a live advert's
// Firestore id answers a 308 to the slug (5g). A plain answer (200, 404) means Postgres
// does not show it, and is kept. Anything else — an error, a 5xx — is asked once more and
// never kept, so one transient failure cannot mark an advert missing for the whole run.
const slugs = new Map();
async function slugOf(segment) {
  if (slugs.has(segment)) return slugs.get(segment);
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await fetch(`${PG}/properties/${encodeURIComponent(segment)}`, { redirect: 'manual' });
    } catch { continue; }
    if ([301, 307, 308].includes(res.status)) {
      const m = /\/properties\/([^/?#]+)$/.exec(new URL(res.headers.get('location') ?? '', PG).pathname);
      const slug = m ? decodeURIComponent(m[1]) : null;
      slugs.set(segment, slug);
      return slug;
    }
    if (res.status === 200 || res.status === 404) { slugs.set(segment, null); return null; }
  }
  return null;
}

let unexplained = 0;
let fsTotal = 0;
let pgTotal = 0;
const declared = {};
const urls = [{ path: '/', query: { sort: 'newest', postedSince: false } }, ...boardUrls(CITIES)];
for (const { path, query, withoutWindow } of urls) {
  const [firestore, postgres] = await Promise.all([read(FS, path), read(PG, path)]);
  fsTotal += firestore.cards.length;
  pgTotal += postgres.cards.length;
  for (const c of firestore.cards) await slugOf(c.segment);
  const proof = withoutWindow
    ? { postgresWithoutWindow: new Set((await read(PG, withoutWindow)).cards.map((c) => c.segment)) }
    : {};
  const diffs = diffBoard(query, firestore, postgres, (s) => slugs.get(s) ?? null, proof);
  const loose = diffs.filter((d) => d.declared === null);
  for (const d of diffs) if (d.declared) declared[d.declared] = (declared[d.declared] ?? 0) + 1;
  unexplained += loose.length;
  console.log(`${loose.length ? 'DIFF' : 'same'} ${path}  firestore ${firestore.cards.length}, postgres ${postgres.cards.length}`
    + (diffs.length > loose.length ? `, ${diffs.length - loose.length} declared` : ''));
  for (const d of loose) console.log(`     ${d.kind} ${d.key}  «${d.title}»${d.detail ? `  ${d.detail}` : ''}`);
}

// THE PRESENCE CONTROL. Two empty boards agree on every URL, and a site that cannot read
// its database renders an empty board at 200 by design — so a run in which either side
// showed fewer adverts than --min-cards on the sale board, or none at all, proves nothing.
const sale = urls.find((u) => u.path === '/properties?offer=sale');
const [fsSale, pgSale] = await Promise.all([read(FS, sale.path), read(PG, sale.path)]);
let empty = false;
for (const [site, total, onSale] of [['firestore', fsTotal, fsSale.cards.length], ['postgres', pgTotal, pgSale.cards.length]]) {
  if (total === 0 || onSale < MIN_CARDS) {
    console.log(`TOO FEW ${site}: ${total} cards over every URL, ${onSale} on the sale board (at least ${MIN_CARDS} wanted) — this run proves nothing`);
    empty = true;
  }
}

console.log('\ndeclared differences:', Object.keys(declared).length ? JSON.stringify(declared) : 'none');
console.log(`differs, and no case covers it: ${unexplained}`);
process.exit(unexplained === 0 && !empty ? 0 : 1);
