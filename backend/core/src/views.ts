// منصة مقاولون — a view is counted (G11, H8, I7), the way D8 counts a project's. Batch 49.
//
// `content_view(target, id, viewer)` (0160) counts once per viewer per day into
// `content_view_counts`; the row is anybody's to add and nobody's to read back except
// through the boards. Only something ON the board is counted — a withdrawn or pending
// thing is not there to be seen — so the live view is asked first and a miss is `null`.
//
// Whoever put it on the board is not its audience: their own view is `false`, as D8 answers
// a project's customer (rev, H5-0b-2c). The app has always skipped the owner by phone
// (`registerPropertyView`, `registerListingView`, `registerAdView`); the server knows the owner
// whatever a row carries. Each target names its owner column beside its view, so a target
// cannot be added without saying whose it is.
import type { Queryer } from './properties.ts';

const LIVE = {
  property: { view: 'properties_live', owner: 'owner_id' },
  listing: { view: 'listings_live', owner: 'owner_id' },
  sponsoredAd: { view: 'sponsored_ads_live', owner: 'publisher_id' },
} as const;
export type ViewTarget = keyof typeof LIVE;

/** `true` counted, `false` seen already today or the owner's own, `null` not on the board. */
export async function recordView(tx: Queryer, target: ViewTarget, id: string, viewerKey?: string | null): Promise<boolean | null> {
  const { view, owner } = LIVE[target];
  const { rows: [on] } = await tx.query(`SELECT ${owner} = app_account_id() AS own FROM ${view} WHERE id = $1`, [id]);
  if (!on) return null;
  if (on.own === true) return false;
  const { rows: [r] } = await tx.query('SELECT content_view($1::notification_target, $2, $3) AS counted', [target, id, viewerKey ?? null]);
  return r.counted === true;
}
