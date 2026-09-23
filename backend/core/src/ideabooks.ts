// منصة مقاولون — دفاتر الأفكار (N1–N4). Batch 48; no migration.
//
// A book and its photos are the owner's own under RLS (0150): twenty books a shelf (the
// trigger), sixty photos a book (the CHECK), and a photo keeps what it copied of the
// contractor when the contractor takes it down (`ideabook_contents.still_published` says
// which). N3 is create-or-replace: the client names the book's id, the title is set, and the
// photos are replaced whole, in the order sent — the shape both clients write today.
import type { Queryer } from './properties.ts';

export interface IdeabookSummary { id: string; title: string; updatedAt: string; photos: number; coverUrl: string | null }
export interface IdeabookPhoto {
  ordinal: number; imageUrl: string; title: string; note: string; photoNote: string;
  contractorId: string | null; contractorName: string; contractorVerified: boolean; trades: string[];
  portfolioId: string | null; stillPublished: boolean; savedAt: string;
}
export interface Ideabook { id: string; title: string; updatedAt: string; photos: IdeabookPhoto[] }
export interface IdeabookPhotoDraft {
  imageUrl: string; title?: string | null; note?: string | null; photoNote?: string | null;
  contractorId?: string | null; contractorName?: string | null; contractorImageUrl?: string | null; contractorLocation?: string | null;
  contractorVerified?: boolean | null; trades?: string[] | null; portfolioId?: string | null;
}

const iso = (v: unknown): string => new Date(v as string).toISOString();

/** N1. My shelf, most recently touched first. */
export async function myIdeabooks(tx: Queryer): Promise<IdeabookSummary[]> {
  const { rows } = await tx.query(
    `SELECT b.id, b.title, b.updated_at, count(i.ordinal)::int AS photos,
            (SELECT i2.image_url FROM ideabook_items i2 WHERE i2.book_id = b.id ORDER BY i2.ordinal LIMIT 1) AS cover
       FROM ideabooks b LEFT JOIN ideabook_items i ON i.book_id = b.id
      WHERE b.account_id = app_account_id() GROUP BY b.id ORDER BY b.updated_at DESC, b.id`);
  return rows.map((r) => ({ id: String(r.id), title: String(r.title), updatedAt: iso(r.updated_at), photos: Number(r.photos), coverUrl: r.cover === null || r.cover === undefined ? null : String(r.cover) }));
}

/** N2. One book with its photos in order; null when it is not mine. */
export async function ideabook(tx: Queryer, id: string): Promise<Ideabook | null> {
  const { rows } = await tx.query(
    `SELECT book_id, book_title, updated_at, ordinal, image_url, title, note, photo_note, saved_at, contractor_id, contractor_name,
            contractor_verified, trades, portfolio_id, still_published
       FROM ideabook_contents WHERE book_id = $1 AND account_id = app_account_id() ORDER BY ordinal`, [id]);
  if (rows.length === 0) return null;
  const b = rows[0];
  return {
    id: String(b.book_id), title: String(b.book_title), updatedAt: iso(b.updated_at),
    photos: rows.filter((r) => r.ordinal !== null).map((r) => ({
      ordinal: Number(r.ordinal), imageUrl: String(r.image_url), title: String(r.title ?? ''), note: String(r.note ?? ''), photoNote: String(r.photo_note ?? ''),
      contractorId: r.contractor_id === null || r.contractor_id === undefined ? null : String(r.contractor_id), contractorName: String(r.contractor_name ?? ''),
      contractorVerified: r.contractor_verified === true, trades: Array.isArray(r.trades) ? (r.trades as unknown[]).map(String) : [],
      portfolioId: r.portfolio_id === null || r.portfolio_id === undefined ? null : String(r.portfolio_id), stillPublished: r.still_published === true, savedAt: iso(r.saved_at),
    })),
  };
}

export type PutOutcome = { outcome: 'saved'; book: Ideabook } | { outcome: 'shelf_full' | 'duplicate_photo' | 'unknown' | 'unknown_subject' };

/**
 * N3. Create or replace: the book's id is the client's (a uuid), the title set, the photos
 * replaced whole in the order sent. A twenty-first book is `shelf_full` (the trigger's word);
 * the same picture twice in one book is `duplicate_photo`.
 */
export async function putIdeabook(tx: Queryer, id: string, title: string, photos: IdeabookPhotoDraft[]): Promise<PutOutcome> {
  await tx.query('SAVEPOINT ideabook_put');
  try {
    // UPDATE when the book is mine, INSERT only for a new one: the shelf's BEFORE INSERT cap
    // fires before an upsert's conflict is seen, so an upsert on a full shelf refused a
    // replace of a book already on it. Somebody else's id is a primary-key conflict → unknown.
    const { rows: [mine] } = await tx.query('SELECT 1 AS ok FROM ideabooks WHERE id = $1 AND account_id = app_account_id() FOR UPDATE', [id]);
    if (mine) await tx.query('UPDATE ideabooks SET title = $2, updated_at = now() WHERE id = $1 AND account_id = app_account_id()', [id, title]);
    else await tx.query('INSERT INTO ideabooks (id, account_id, title, updated_at) VALUES ($1, app_account_id(), $2, now())', [id, title]);
    await tx.query('DELETE FROM ideabook_items WHERE book_id = $1', [id]);
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      await tx.query(
        `INSERT INTO ideabook_items (book_id, ordinal, image_url, title, note, photo_note, contractor_id, contractor_name, contractor_image_url,
                                     contractor_location, contractor_verified, trades, portfolio_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::text[], $13)`,
        [id, i + 1, p.imageUrl, p.title ?? '', p.note ?? '', p.photoNote ?? '', p.contractorId ?? null, p.contractorName ?? '', p.contractorImageUrl ?? '',
         p.contractorLocation ?? '', p.contractorVerified === true, p.trades ?? [], p.portfolioId ?? null]);
    }
    await tx.query('RELEASE SAVEPOINT ideabook_put');
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT ideabook_put');
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.constraint === 'ideabook_items_book_id_image_url_key') return { outcome: 'duplicate_photo' };
    if (e?.constraint === 'shelf_full') return { outcome: 'shelf_full' };
    // The book is mine and found; a photo's contractor or portfolio row is not there (c8, batch 48).
    if (e?.constraint === 'ideabook_items_contractor_id_fkey' || e?.constraint === 'ideabook_items_portfolio_id_fkey') return { outcome: 'unknown_subject' };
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
