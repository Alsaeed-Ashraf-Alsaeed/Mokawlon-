// منصة مقاولون — a view is counted (G11, H8, I7), the way D8 counts a project's. Batch 49.
//
// `content_view(target, id, viewer)` (0160) counts once per viewer per day into
// `content_view_counts`; the row is anybody's to add and nobody's to read back except
// through the boards. Only something ON the board is counted — a withdrawn or pending
// thing is not there to be seen — so the live view is asked first and a miss is `null`.
import type { Queryer } from './properties.ts';

const LIVE = { property: 'properties_live', listing: 'listings_live', sponsoredAd: 'sponsored_ads_live' } as const;
export type ViewTarget = keyof typeof LIVE;

/** `true` counted, `false` seen already today, `null` not on the board. */
export async function recordView(tx: Queryer, target: ViewTarget, id: string, viewerKey?: string | null): Promise<boolean | null> {
  const { rows: [on] } = await tx.query(`SELECT 1 FROM ${LIVE[target]} WHERE id = $1`, [id]);
  if (!on) return null;
  const { rows: [r] } = await tx.query('SELECT content_view($1::notification_target, $2, $3) AS counted', [target, id, viewerKey ?? null]);
  return r.counted === true;
}
