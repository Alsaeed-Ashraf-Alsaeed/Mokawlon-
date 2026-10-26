// منصة مقاولون — دفاتر الأفكار (N1–N4). Batch 48; no migration.
//
// A book and its photos are the owner's own under RLS (0150): twenty books a shelf (the
// trigger), sixty photos a book (the CHECK), and a photo keeps what it copied of the
// contractor when the contractor takes it down (`ideabook_contents.still_published` says
// which). N3 is create-or-replace: the client names the book's id, the title is set, and the
// photos are replaced whole, in the order sent — the shape both clients write today.
//
// A replace keeps what it does not change (0336). A picture already in the book keeps its row:
// when it was saved (`saved_at`, locked against the app role, insert included), the migrated
// texts, and the live links (`contractor_id`, `portfolio_id`, locked against re-pointing), with
// its ordinal and whatever the draft names written over it; a field the draft leaves out (or
// sends as null) stays as it was, and an empty string clears a text ([] the trades). The lock is
// on the links alone: the copy under a picture (the contractor's name, mark, picture and place)
// is the row's own and the saver's to rewrite; and a photo one save takes out and another puts back
// is a new row, linked as its draft says — its contractor taken from the work it names, when it names
// one (N3, below). Until 0336 every replace deleted the book's rows and inserted
// the drafts, so a rename restamped every photo's saved date, dropped the migrated texts, and
// blanked the contractor's picture and place, which N2 did not return for a client to send back.
import type { Queryer } from './properties.ts';

export interface IdeabookSummary {
  id: string; title: string; updatedAt: string; photos: number; coverUrl: string | null;
  /** The Firestore-era id of a book the load brought over (0150's legacy_key; the app keeps its books locally under
   *  those ids), null for one made since: what an upgrading phone matches its local books by, so a migrated book is
   *  adopted rather than shown twice. The caller's own book's, under its row security. */
  legacyKey: string | null;
  /** Asked with a picture: whether this book holds it. Absent when not asked. */
  holds?: boolean;
}
export interface IdeabookPhoto {
  ordinal: number; imageUrl: string; title: string; note: string; photoNote: string;
  contractorId: string | null; contractorName: string; contractorImageUrl: string; contractorLocation: string;
  contractorVerified: boolean; trades: string[]; portfolioId: string | null; stillPublished: boolean; savedAt: string;
}
export interface Ideabook { id: string; title: string; updatedAt: string; photos: IdeabookPhoto[] }
export interface IdeabookPhotoDraft {
  imageUrl: string; title?: string | null; note?: string | null; photoNote?: string | null;
  contractorId?: string | null; contractorName?: string | null; contractorImageUrl?: string | null; contractorLocation?: string | null;
  contractorVerified?: boolean | null; trades?: string[] | null; portfolioId?: string | null;
}

const iso = (v: unknown): string => new Date(v as string).toISOString();

/**
 * N1. My shelf, most recently touched first. Asked with a picture, each book also says whether it
 * holds it — what a save sheet marks, answered here rather than by reading every book (the
 * UNIQUE (book_id, image_url) index serves the probe).
 */
export async function myIdeabooks(tx: Queryer, image?: string): Promise<IdeabookSummary[]> {
  const { rows } = await tx.query(
    `SELECT b.id, b.title, b.updated_at, b.legacy_key, count(i.ordinal)::int AS photos,
            (SELECT i2.image_url FROM ideabook_items i2 WHERE i2.book_id = b.id ORDER BY i2.ordinal LIMIT 1) AS cover,
            EXISTS (SELECT 1 FROM ideabook_items h WHERE h.book_id = b.id AND h.image_url = $1::text) AS holds
       FROM ideabooks b LEFT JOIN ideabook_items i ON i.book_id = b.id
      WHERE b.account_id = app_account_id() GROUP BY b.id ORDER BY b.updated_at DESC, b.id`, [image ?? null]);
  return rows.map((r) => ({
    id: String(r.id), title: String(r.title), updatedAt: iso(r.updated_at), photos: Number(r.photos),
    coverUrl: r.cover === null || r.cover === undefined ? null : String(r.cover),
    legacyKey: r.legacy_key === null || r.legacy_key === undefined ? null : String(r.legacy_key),
    ...(image === undefined ? {} : { holds: r.holds === true }),
  }));
}

/**
 * N2. One book with its photos in order; null when it is not mine. The contractor's picture and
 * place come from the row itself: the view does not carry them, and a client that keeps what this
 * returns and sends it back through N3 must have them to send.
 */
export async function ideabook(tx: Queryer, id: string): Promise<Ideabook | null> {
  const { rows } = await tx.query(
    `SELECT c.book_id, c.book_title, c.updated_at, c.ordinal, c.image_url, c.title, c.note, c.photo_note, c.saved_at, c.contractor_id,
            c.contractor_name, i.contractor_image_url, i.contractor_location, c.contractor_verified, c.trades, c.portfolio_id, c.still_published
       FROM ideabook_contents c LEFT JOIN ideabook_items i ON i.book_id = c.book_id AND i.ordinal = c.ordinal
      WHERE c.book_id = $1 AND c.account_id = app_account_id() ORDER BY c.ordinal`, [id]);
  if (rows.length === 0) return null;
  const b = rows[0];
  return {
    id: String(b.book_id), title: String(b.book_title), updatedAt: iso(b.updated_at),
    photos: rows.filter((r) => r.ordinal !== null).map((r) => ({
      ordinal: Number(r.ordinal), imageUrl: String(r.image_url), title: String(r.title ?? ''), note: String(r.note ?? ''), photoNote: String(r.photo_note ?? ''),
      contractorId: r.contractor_id === null || r.contractor_id === undefined ? null : String(r.contractor_id), contractorName: String(r.contractor_name ?? ''),
      contractorImageUrl: String(r.contractor_image_url ?? ''), contractorLocation: String(r.contractor_location ?? ''), contractorVerified: r.contractor_verified === true, trades: Array.isArray(r.trades) ? (r.trades as unknown[]).map(String) : [],
      portfolioId: r.portfolio_id === null || r.portfolio_id === undefined ? null : String(r.portfolio_id), stillPublished: r.still_published === true, savedAt: iso(r.saved_at),
    })),
  };
}

/** `unknown_subject` names the link that was not there, as it was sent: one, the first the database refused (W-4e). */
export type PutOutcome = { outcome: 'saved'; book: Ideabook } | { outcome: 'shelf_full' | 'duplicate_photo' | 'unknown' }
  | { outcome: 'unknown_subject'; portfolioId: string } | { outcome: 'unknown_subject'; contractorId: string };

/**
 * N3. Create or replace: the book's id is the client's (a uuid), the title set, the photos
 * replaced whole in the order sent. A twenty-first book is `shelf_full` (the trigger's word);
 * the same picture twice in one book is `duplicate_photo`. A picture already in the book keeps
 * its row (see the header).
 *
 * A new photo that names its portfolio row takes its contractor from that row: neither client
 * has the maker's id to send (C7 and C8 name the maker by slug and name), and the row is the one
 * source of who made it. A contractorId sent beside it is not applied, as a kept photo's links
 * are not; the row is read under the saver's row security, so a work they cannot see links no
 * contractor. With no portfolioId, a contractorId sent stands, as before.
 *
 * A link that is not there (a work deleted while a phone held the photo to send) refuses the whole
 * replace, as it must, and names the one refused: the new photo being inserted when the foreign key
 * fired, and which of its two links, as the client sent it — its own input back, so a client can
 * drop that link alone and send again. Only a new photo can be refused: a kept one's links are never
 * written, so a work deleted after a save never refuses that book again.
 */
export async function putIdeabook(tx: Queryer, id: string, title: string, photos: IdeabookPhotoDraft[]): Promise<PutOutcome> {
  // A kept picture is updated, not inserted, so UNIQUE (book_id, image_url) never sees it twice:
  // the same picture twice in one replace is refused here, before anything is written.
  if (new Set(photos.map((p) => p.imageUrl)).size !== photos.length) return { outcome: 'duplicate_photo' };
  await tx.query('SAVEPOINT ideabook_put');
  // The new photo whose INSERT is running, so a foreign key it trips is named by what that photo sent.
  let inserting: IdeabookPhotoDraft | null = null;
  try {
    // UPDATE when the book is mine, INSERT only for a new one: the shelf's BEFORE INSERT cap
    // fires before an upsert's conflict is seen, so an upsert on a full shelf refused a
    // replace of a book already on it. Somebody else's id is a primary-key conflict → unknown.
    const { rows: [mine] } = await tx.query('SELECT 1 AS ok FROM ideabooks WHERE id = $1 AND account_id = app_account_id() FOR UPDATE', [id]);
    if (mine) await tx.query('UPDATE ideabooks SET title = $2, updated_at = now() WHERE id = $1 AND account_id = app_account_id()', [id, title]);
    else await tx.query('INSERT INTO ideabooks (id, account_id, title, updated_at) VALUES ($1, app_account_id(), $2, now())', [id, title]);
    // The kept rows move to their new ordinals one at a time, so two of them may share one for a
    // moment: the key is deferred for this replace only (0336 made it deferrable, immediate by
    // default) and checked again before the savepoint is released — which also hands the caller's
    // transaction its immediate key back, since a deferral outlasts RELEASE. A ROLLBACK TO needs no
    // such line: it restores the mode the savepoint began with.
    await tx.query('SET CONSTRAINTS ideabook_items_pkey DEFERRED');
    await tx.query('DELETE FROM ideabook_items WHERE book_id = $1 AND image_url <> ALL ($2::text[])', [id, photos.map((p) => p.imageUrl)]);
    const { rows: kept } = await tx.query('SELECT image_url FROM ideabook_items WHERE book_id = $1', [id]);
    const held = new Set(kept.map((r) => String(r.image_url)));
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      inserting = null;
      if (held.has(p.imageUrl)) {
        await tx.query(
          `UPDATE ideabook_items SET ordinal = $3, title = coalesce($4, title), note = coalesce($5, note), photo_note = coalesce($6, photo_note),
                  contractor_name = coalesce($7, contractor_name), contractor_image_url = coalesce($8, contractor_image_url),
                  contractor_location = coalesce($9, contractor_location), contractor_verified = coalesce($10, contractor_verified),
                  trades = coalesce($11::text[], trades)
            WHERE book_id = $1 AND image_url = $2`,
          [id, p.imageUrl, i + 1, p.title ?? null, p.note ?? null, p.photoNote ?? null, p.contractorName ?? null, p.contractorImageUrl ?? null,
           p.contractorLocation ?? null, p.contractorVerified ?? null, p.trades ?? null]);
        continue;
      }
      inserting = p;
      await tx.query(
        `INSERT INTO ideabook_items (book_id, ordinal, image_url, title, note, photo_note, contractor_id, contractor_name, contractor_image_url,
                                     contractor_location, contractor_verified, trades, portfolio_id)
         VALUES ($1, $2, $3, $4, $5, $6,
                 CASE WHEN $13::uuid IS NULL THEN $7::uuid ELSE (SELECT w.account_id FROM contractor_portfolio w WHERE w.id = $13::uuid) END,
                 $8, $9, $10, $11, $12::text[], $13)`,
        [id, i + 1, p.imageUrl, p.title ?? '', p.note ?? '', p.photoNote ?? '', p.contractorId ?? null, p.contractorName ?? '', p.contractorImageUrl ?? '',
         p.contractorLocation ?? '', p.contractorVerified === true, p.trades ?? [], p.portfolioId ?? null]);
    }
    await tx.query('SET CONSTRAINTS ideabook_items_pkey IMMEDIATE');
    await tx.query('RELEASE SAVEPOINT ideabook_put');
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT ideabook_put');
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.constraint === 'ideabook_items_book_id_image_url_key') return { outcome: 'duplicate_photo' };
    if (e?.constraint === 'shelf_full') return { outcome: 'shelf_full' };
    // The book is mine and found; a photo's contractor or portfolio row is not there (c8, batch 48), named (W-4e).
    if (e?.constraint === 'ideabook_items_portfolio_id_fkey' && inserting?.portfolioId) return { outcome: 'unknown_subject', portfolioId: inserting.portfolioId };
    if (e?.constraint === 'ideabook_items_contractor_id_fkey' && inserting?.contractorId) return { outcome: 'unknown_subject', contractorId: inserting.contractorId };
    if (e?.code === '23503' || e?.code === '23505') return { outcome: 'unknown' };
    throw err;
  }
  const book = await ideabook(tx, id);
  return book ? { outcome: 'saved', book } : { outcome: 'unknown' };
}

/** N4. Drop a book and its photos; not mine or not there is one answer. */
export async function deleteIdeabook(tx: Queryer, id: string): Promise<boolean> {
  const { rows } = await tx.query('DELETE FROM ideabooks WHERE id = $1 AND account_id = app_account_id() RETURNING id', [id]);
  return rows.length > 0;
}
