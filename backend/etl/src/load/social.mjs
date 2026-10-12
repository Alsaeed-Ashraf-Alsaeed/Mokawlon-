// منصة مقاولون — blocks, the four saved_* tables, and ideabooks.
//
// Seven documents in total across six collections, and `__savedProperties` is
// empty — which is the reason this loader is worth care rather than a reason it
// is not. A loader that has never run on a non-empty collection is a loader
// nobody has tested, and `properties` was empty in production too.
//
// THE COLUMNS ARE DEFINED ONCE, in `FIELDS`, and the verifier applies the same
// functions to the source document. This is not tidiness. A reviewer session
// audited the existing loaders' field fidelity by hand and their probe was
// wrong three times before it was right once — comparing `p.title` when the
// source key is `name`, forgetting the loader's `.slice(0, 120)`, then trimming
// before slicing where the loader slices before storing. Each wrong version
// produced a plausible finding: nineteen entries failing on `title` while
// `image_url` matched looks exactly like a real bug.
//
// A hand-written content verifier would reproduce those three errors, because
// it is a second implementation of the transformation written by somebody
// reading the first. So there is one implementation, and the verifier cannot be
// one `.trim()` out of step with it. (`mokawlon-3a`, who established the gap by
// falling into it.)
import { load } from '../verifiers.mjs';
import { Quarantine } from '../quarantine.mjs';
import { insertRow, alreadyLoaded } from '../insert.mjs';
import { parseDate } from './accounts.mjs';
import { UNDATED_PHOTO_AT } from './contractors.mjs';

export const id = 'social';
export const source = '*/blocked';
export const sources = ['*/blocked', '*/saved', '*/savedGoods',
                        '*/savedProperties', '*/savedRequests', '*/ideabooks'];
// The identity-map entities this loader writes. Declared rather than inferred:
// four of these six are named through a variable, so nothing reading the source
// can see them. The runner refuses an entity written but not declared, and
// `loaders.test.mjs` refuses one declared but not covered by a verifier — which
// is how `messages` went unverified while `covers: ['chats']` looked satisfied.
// (`mokawlon-40`.)
export const entities = ['blocks', 'saved_contractors', 'saved_listings',
                         'saved_requests', 'saved_properties', 'ideabooks'];
export const targets = ['blocks', 'saved_contractors', 'saved_listings',
                        'saved_requests', 'saved_properties',
                        'ideabooks', 'ideabook_items'];
export const after = ['accounts', 'contractors', 'requests', 'listings', 'properties'];
export const REASONS_HERE = ['block_orphan', 'self_block', 'saved_orphan', 'self_save',
                             'ideabook_orphan', 'ideabook_overflow', 'bad_element'];

export const FLAGS_HERE = ['duplicate_dropped', 'partial_document', 'saved_time_assumed', 'blocked_time_assumed'];
const MAX_ITEMS = 60;

const str = (v, max) => String(v ?? '').slice(0, max);

/**
 * One definition per column. Each takes the source element and returns the
 * value the row gets — so the loader and the verifier compute the same thing by
 * computing it with the same code.
 *
 * Keys the source actually uses are named here and nowhere else: `photo.note`
 * is the photo's own caption and `item.note` is what the saver wrote about it,
 * which are different fields with the same name one level apart. That is the
 * shape of mistake this map exists to make once instead of twice.
 */
export const FIELDS = {
  // A TIME THE SOURCE NEVER READABLY RECORDED IS NO TIME (LB-6b): the stand-in, 1 January 2000, Riyadh,
  // flagged `saved_time_assumed`, where the column's `DEFAULT now()` made it the newest in the table:
  // first on the shelf, which N1 orders by `updated_at`, and served as touched that day.
  ideabooks: {
    title: (d) => str(d.title, 60) || 'أفكاري',
    created_at: (d) => parseDate(d.createdAt) ?? UNDATED_PHOTO_AT,
    updated_at: (d) => parseDate(d.updatedAt) ?? parseDate(d.createdAt) ?? UNDATED_PHOTO_AT,
    legacy_key: (d) => str(d.id, 120) || null,
  },
  ideabook_items: {
    image_url: (it) => str(it.photo?.imageUrl, 800),
    title: (it) => str(it.photo?.title, 120),
    photo_note: (it) => str(it.photo?.note, 2000),
    contractor_name: (it) => str(it.photo?.contractorName, 120),
    contractor_image_url: (it) => str(it.photo?.contractorImageUrl, 800),
    contractor_location: (it) => str(it.photo?.contractorLocation, 60),
    contractor_verified: (it) => it.photo?.contractorVerified === true,
    trades: (it) => (Array.isArray(it.photo?.trades) ? it.photo.trades : [])
      .filter((t) => typeof t === 'string' && t).slice(0, 20),
    // The photo's own date, kept as text: it is a Dart `DateTime.toString()`
    // with no zone, and the column exists so the original is readable when the
    // parsed value looks wrong.
    legacy_date_text: (it) => str(it.photo?.date, 60) || null,
    // `note` here is the SAVER's, one level up from `photo.note`.
    note: (it) => str(it.note, 200),
    // The stand-in when it does not parse (LB-6b), as the book's own times above. A book's photos are in
    // `ordinal` order, so this moves nothing; N2 serves it as `savedAt`.
    saved_at: (it) => parseDate(it.savedAt) ?? UNDATED_PHOTO_AT,
    legacy_saved_text: (it) => str(it.savedAt, 60) || null,
  },
};

/** Apply a table's field map to one source element. */
export const build = (table, srcEl) =>
  Object.fromEntries(Object.entries(FIELDS[table]).map(([k, f]) => [k, f(srcEl)]));

/** `users/{phone}/blocked/{other}` → the owner's phone. */
const ownerOf = (path) => path.split('/')[1];

export async function run({ sql, dir, runId, log }) {
  const q = new Quarantine(sql, runId);

  const { rows: accs } = await sql.query(
    'SELECT legacy_phone, id FROM accounts WHERE legacy_phone IS NOT NULL');
  const byPhone = new Map(accs.map((a) => [a.legacy_phone, a.id]));

  // The identity map is how a saved thing finds the row it now points at. It is
  // keyed by (source_path, entity), so a `goods` document that became a listing
  // resolves through the same lookup as one that was already a listing.
  const { rows: mapped } = await sql.query(
    'SELECT source_path, entity, entity_id FROM migration_id_map');
  const byPath = new Map(mapped.map((m) => [`${m.entity}:${m.source_path}`, m.entity_id]));
  // A good that became a listing keeps `{ownerPhone}__{goodId}` as its
  // legacy_slug, so the good's own id is the half after the underscores.
  const { rows: lslugs } = await sql.query(
    'SELECT legacy_slug, id FROM listings WHERE legacy_slug IS NOT NULL');
  const byLegacySlugSuffix = new Map(
    lslugs.map((l) => [String(l.legacy_slug).split('__')[1] ?? l.legacy_slug, l.id]));

  let loaded = 0, considered = 0;
  const counts = { blocks: 0, saved: 0, books: 0, items: 0 };

  // -- blocks ---------------------------------------------------------------
  {
    const done = await alreadyLoaded(sql, 'blocks');
    const docs = load('*/blocked', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('*/blocked', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const blocker = byPhone.get(ownerOf(d.path));
      // The blocked party's phone is the document id, and `data.phone` repeats
      // it. The id is authoritative, the same way it is for `users`.
      const blocked = byPhone.get(d.id);
      if (!blocker || !blocked) {
        await q.add('*/blocked', d.path, 'block_orphan',
                    'one of the two accounts did not load; see that account',
                    JSON.stringify(d.data ?? {}));
        continue;
      }
      if (blocker === blocked) {
        // `CHECK (blocker_id <> blocked_id)` would refuse this and take the
        // transaction with it. Two phones normalising to one account is how it
        // happens, not a user blocking themselves.
        await q.add('*/blocked', d.path, 'self_block',
                    'blocker and blocked resolve to the same account',
                    JSON.stringify(d.data ?? {}));
        continue;
      }
      // The stand-in when the time does not parse, flagged (LB-6b): last in M1, newest first, where the
      // column's `DEFAULT now()` put it first and served it as blocked that day.
      const blockedAt = parseDate(d.data?.createdAt);
      await insertRow(sql, 'blocks', {
        blocker_id: blocker, blocked_id: blocked,
        at: blockedAt ?? UNDATED_PHOTO_AT,
      });
      await mapRow(sql, runId, d.path, 'blocks', blocker);
      if (blockedAt === null) q.flag('blocked_time_assumed');
      counts.blocks++; loaded++;
    }
  }

  // -- saved_* --------------------------------------------------------------
  // Four collections, one shape: the owner saved a thing, and the thing is
  // named by the document id. They differ only in which table the id resolves
  // through, so they are a table rather than four near-identical blocks.
  const SAVED = [
    { coll: '*/saved', table: 'saved_contractors', col: 'contractor_id',
      resolve: (d) => byPhone.get(d.id) },
    { coll: '*/savedGoods', table: 'saved_listings', col: 'listing_id',
      // The document id is the LISTING's id — `savedGoods` is named for the old
      // collection, not for what it points at. The first version looked under
      // `users/{saver}/goods/{id}`, which is wrong twice over: a saved advert
      // belongs to somebody else, and these have been listings for a while.
      resolve: (d) => byPath.get(`listings:listings/${d.data?.listingId ?? d.id}`)
                   ?? byLegacySlugSuffix.get(d.id) },
    { coll: '*/savedRequests', table: 'saved_requests', col: 'request_id',
      // `{customerPhone}|{date}` — Firestore's composite key, and the two halves
      // are the two path segments. Passing the whole string as the date found
      // nothing, silently, which the saved_orphan count made look like a
      // customer bookmarking a deleted request.
      resolve: (d) => {
        const bar = d.id.indexOf('|');
        if (bar < 0) return null;
        return byPath.get(
          `requests:users/${d.id.slice(0, bar)}/askedServices/${d.id.slice(bar + 1)}`) ?? null;
      } },
    { coll: '*/savedProperties', table: 'saved_properties', col: 'property_id',
      resolve: (d) => byPath.get(`properties:properties/${d.id}`) },
  ];
  for (const s of SAVED) {
    const done = await alreadyLoaded(sql, s.table);
    const docs = load(s.coll, dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen(s.coll, docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const owner = ownerOf(d.path);
      const account = byPhone.get(owner);
      const target = s.resolve(d, owner);
      if (!account || !target) {
        await q.add(s.coll, d.path, 'saved_orphan',
                    `the ${s.col.replace('_id', '')} it points at did not load`,
                    JSON.stringify(d.data ?? {}));
        continue;
      }
      // `CHECK (account_id <> contractor_id)` on saved_contractors, and the same
      // cause as a self-block: two phones that became one account.
      if (s.table === 'saved_contractors' && account === target) {
        await q.add(s.coll, d.path, 'self_save',
                    'saver and saved resolve to the same account',
                    JSON.stringify(d.data ?? {}));
        continue;
      }
      // The stand-in when the time does not parse, flagged (LB-6b): last in L1, newest first, where the
      // column's `DEFAULT now()` put it first.
      const savedAt = parseDate(d.data?.savedAt);
      await insertRow(sql, s.table, {
        account_id: account, [s.col]: target,
        at: savedAt ?? UNDATED_PHOTO_AT,
      });
      await mapRow(sql, runId, d.path, s.table, account);
      if (savedAt === null) q.flag('saved_time_assumed');
      counts.saved++; loaded++;
    }
  }

  // -- ideabooks ------------------------------------------------------------
  {
    const done = await alreadyLoaded(sql, 'ideabooks');
    const docs = load('*/ideabooks', dir).filter((d) => !done.has(d.path));
    considered += docs.length;
    await q.clearOpen('*/ideabooks', docs.map((d) => d.path), REASONS_HERE);
    for (const d of docs) {
      const account = byPhone.get(ownerOf(d.path));
      if (!account) {
        await q.add('*/ideabooks', d.path, 'ideabook_orphan',
                    'its owner did not load; see that account',
                    JSON.stringify(d.data ?? {}));
        continue;
      }
      const book = await insertRow(sql, 'ideabooks',
        { account_id: account, ...build('ideabooks', d.data ?? {}) }, 'id');
      if (parseDate(d.data?.createdAt) === null) q.flag('saved_time_assumed');

      const items = Array.isArray(d.data?.items) ? d.data.items : [];
      let ordinal = 0;
      const seen = new Set();
      for (const [i, it] of items.entries()) {
        if (!it || typeof it !== 'object') {
          await q.addPart('*/ideabooks', `${d.path}#items[${i}]`, 'bad_element',
                          'an ideabook item that is not a map', JSON.stringify(it ?? null),
                          'partial_document');
          continue;
        }
        const row = build('ideabook_items', it);
        if (!row.image_url) {
          await q.addPart('*/ideabooks', `${d.path}#items[${i}]`, 'bad_element',
                          'an ideabook item with no photo url — the one field it is for',
                          JSON.stringify(it), 'partial_document');
          continue;
        }
        // `UNIQUE (book_id, image_url)`: the same photo saved twice into one
        // book would abort the transaction, and it is a duplicate rather than a
        // loss, so it is dropped with a flag instead of a register row.
        if (seen.has(row.image_url)) { q.flag('duplicate_dropped'); continue; }
        seen.add(row.image_url);
        if (ordinal >= MAX_ITEMS) {
          await q.addPart('*/ideabooks', `${d.path}#items[${i}]`, 'ideabook_overflow',
                          `more than ${MAX_ITEMS} items; the rest are in source_json`,
                          JSON.stringify(it), 'partial_document');
          continue;
        }
        await insertRow(sql, 'ideabook_items',
          { book_id: book.id, ordinal: ++ordinal, ...row },
          null, { trades: 'text[]' });
        if (parseDate(it.savedAt) === null) q.flag('saved_time_assumed');
        counts.items++;
      }
      await mapRow(sql, runId, d.path, 'ideabooks', book.id);
      counts.books++; loaded++;
    }
  }

  log(`  blocks=${counts.blocks} saved=${counts.saved} ideabooks=${counts.books}`
      + ` items=${counts.items}`);
  log(`  quarantined: ${q.summary()}`);
  log(`  flagged:     ${q.flagSummary()}`);
  // The FILTERED total, accumulated as each block filters — not a second,
  // unfiltered pass over the same files.
  //
  // `sources.reduce(… load(c, dir).length)` was the first version and it is
  // wrong in a way that cannot show up until the second run: on a first run
  // `alreadyLoaded` is empty, so filtered and unfiltered are the same number
  // and the gate passes. After one committed run every block filters to zero,
  // `loaded` and `quarantined` go to zero, and the unfiltered seven makes
  // `migration_runs_check` refuse with `7 ≠ 0 + 0` — an arithmetic complaint
  // about a gate, where the truth is "there was nothing left to do".
  //
  // It is also the one shape the "every term is measured, not reported" test
  // cannot see: both numbers are honestly measured, they just measure
  // different populations. (`mokawlon-90`, reading this file before it was
  // committed.)
  return { sourceRows: considered, loaded, quarantined: q.total, flags: q.flags };
}

async function mapRow(sql, runId, path, entity, entityId) {
  await sql.query(
    `INSERT INTO migration_id_map (source_path, entity, entity_id, run_id)
     VALUES ($1,$2,$3,$4) ON CONFLICT (source_path, entity) DO NOTHING`,
    [path, entity, entityId, runId]);
}
