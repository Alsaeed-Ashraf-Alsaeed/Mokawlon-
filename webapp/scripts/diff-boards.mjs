// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// diff_boards — the property board on Postgres against the board on Firestore, as a
// visitor sees them (plan §13a). The comparison, what it covers and what it does not is
// `src/lib/diffBoards.ts`, with its tests; this reads the two sites and prints the result.
//
//   FIRESTORE_BASE=https://<site reading Firestore> POSTGRES_BASE=https://<site reading Postgres> \
//     node webapp/scripts/diff-boards.mjs [--pages 3] [--min-cards 12] [--cities جدة,الرياض]
//
// Both sites must serve the SAME data: Postgres loaded from the Firestore it is compared
// with. Exit 0 only when every difference is declared AND both sites showed adverts; 1
// otherwise; 2 on bad arguments. The report names adverts by title and slug — where the
// sites serve production data, keep the output out of the repository.

import {
  boardUrls, contractorUrls, diffBoard, marketplaceUrls, nextPageHref, parseCards, requestUrls,
  PROPERTY_BOARD,
} from '../src/lib/diffBoards.ts';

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
// A page's worth (PAGE_SIZE): one card on each side says a card rendered, not a board.
const MIN_CARDS = positive('min-cards', '12');
const citiesRaw = arg('cities', '');
if (citiesRaw === undefined || String(citiesRaw).startsWith('--')) {
  // A bare --cities read a city literally named "undefined" — empty on both sites, "same".
  console.error('--cities needs a comma-separated list of city names');
  process.exit(2);
}
const CITIES = String(citiesRaw).split(',').map((s) => s.trim()).filter(Boolean);
// How far a PROOF board is read. A proof of absence needs the last page; a board longer
// than this is not exhausted, so nothing is declared from it.
const PROOF_PAGES = 200;
// priceAsc and priceDesc share one proof board per offer: read each once (`mokawlon-47`).
const proofs = new Map();
const readProof = (base, path, board) => {
  const key = `${base}${path}`;
  if (!proofs.has(key)) proofs.set(key, read(base, path, board, PROOF_PAGES));
  return proofs.get(key);
};

async function read(base, path, board = PROPERTY_BOARD, limit = PAGES) {
  const cards = [];
  let next = path;
  let pages = 0;
  while (next && pages < limit) {
    const res = await fetch(`${base}${next}`);
    if (res.status !== 200) throw new Error(`${base}${next} answered ${res.status}`);
    const html = await res.text();
    cards.push(...parseCards(html, board));
    next = nextPageHref(html, board);
    pages++;
  }
  return { cards, exhausted: next === null };
}

// A Firestore id → the Postgres slug, by asking the Postgres site: a live advert's
// Firestore id answers a 308 to the slug (5g for properties, 6b for listings), and a
// contractor's phone address a 308 to their name (8c). A plain
// answer (200, 404) means Postgres does not show it, and is kept. Anything else — an error,
// a 5xx — is asked once more and never kept, so one transient failure cannot mark an advert
// missing for the whole run. Keyed by base AND segment: the two boards are different
// addresses under different paths.
const slugs = new Map();
async function slugOf(base, segment) {
  const key = `${base}/${segment}`;
  if (slugs.has(key)) return slugs.get(key);
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await fetch(`${PG}/${base}/${encodeURIComponent(segment)}`, { redirect: 'manual' });
    } catch { continue; }
    if ([301, 307, 308].includes(res.status)) {
      const m = new RegExp(`/${base}/([^/?#]+)$`).exec(new URL(res.headers.get('location') ?? '', PG).pathname);
      const slug = m ? decodeURIComponent(m[1]) : null;
      slugs.set(key, slug);
      return slug;
    }
    if (res.status === 200 || res.status === 404) { slugs.set(key, null); return null; }
  }
  return null;
}

let unexplained = 0;
const bothEmpty = [];
let fsTotal = 0;
let pgTotal = 0;
const declared = {};
const urls = [
  { path: '/', board: PROPERTY_BOARD, query: { sort: 'newest', postedSince: false } },
  ...boardUrls(CITIES),
  ...marketplaceUrls(CITIES),
  ...requestUrls(CITIES),
  ...contractorUrls(CITIES),
];
for (const { path, board, query, withoutWindow, newest } of urls) {
  const [firestore, postgres] = await Promise.all([read(FS, path, board), read(PG, path, board)]);
  fsTotal += firestore.cards.length;
  pgTotal += postgres.cards.length;
  if (firestore.cards.length === 0 && postgres.cards.length === 0) bothEmpty.push(path);
  for (const c of firestore.cards) await slugOf(board.base, c.segment);
  // The proofs a declared class needs (diffBoards.ts): Postgres's board without «since»,
  // and Firestore's own newest board for the same URL, read to its last page.
  const proof = {};
  if (withoutWindow) proof.postgresWithoutWindow = new Set((await readProof(PG, withoutWindow, board)).cards.map((c) => c.segment));
  if (newest) {
    proof.firestoreNewest = await readProof(FS, newest, board);
    for (const c of proof.firestoreNewest.cards) await slugOf(board.base, c.segment);
  }
  const diffs = diffBoard(query, firestore, postgres, (s) => slugs.get(`${board.base}/${s}`) ?? null, proof);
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
const [fsSale, pgSale] = await Promise.all([read(FS, sale.path, sale.board), read(PG, sale.path, sale.board)]);
let empty = false;
for (const [site, total, onSale] of [['firestore', fsTotal, fsSale.cards.length], ['postgres', pgTotal, pgSale.cards.length]]) {
  if (total === 0 || onSale < MIN_CARDS) {
    console.log(`TOO FEW ${site}: ${total} cards over every URL, ${onSale} on the sale board (at least ${MIN_CARDS} wanted) — this run proves nothing`);
    empty = true;
  }
}

// A URL empty on BOTH sites prints "same" and compared nothing: name them, so the operator
// sees which part of the coverage proved nothing on this data.
console.log(`\nempty on both sites, compared nothing: ${bothEmpty.length}`);
for (const path of bothEmpty) console.log(`     ${path}`);
console.log('declared differences:', Object.keys(declared).length ? JSON.stringify(declared) : 'none');
console.log(`differs, and no case covers it: ${unexplained}`);
process.exit(unexplained === 0 && !empty ? 0 : 1);
