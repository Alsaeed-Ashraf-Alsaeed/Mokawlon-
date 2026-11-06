// منصة مقاولون — the sponsored strip in full, for tests (AD-STRIP, 0372). I1 shows an hour's window of the live set,
// moving on by the strip's size every clock hour, so whether one advert is on the strip NOW depends on the hour and on
// every other file's live adverts. A test that asks "is it on the strip" asks it of a whole pass instead: the windows
// from hour 0 on, read through core's `at`, until the set wraps — every advert the caller may see, in the set's order.
import { adStrip, STRIP_MAX, STRIP_SLOT_SECONDS } from '../../core/src/ads.ts';
import type { Queryer } from '../../core/src/properties.ts';

/** One pass: each window from hour 0, until an advert comes round again or a window comes back short. */
async function onePass(tx: Queryer, opts: { city?: number; limit?: number }): Promise<string[]> {
  const n = opts.limit ?? STRIP_MAX;
  const seen: string[] = [];
  for (let s = 0; s < 1000; s++) {
    const w = await adStrip(tx, { ...opts, limit: n, at: s * STRIP_SLOT_SECONDS });
    for (const c of w) {
      if (seen.includes(c.id)) return seen;
      seen.push(c.id);
    }
    if (w.length < n) return seen;
  }
  throw new Error('the strip did not come round in 1000 windows');
}

/**
 * The live set a caller's strip turns through, in its order (window 0 starts at the first). Other files commit and
 * remove adverts while it is read, and a removal moves every later place down by one; so a pass is read again until
 * two agree, which a pass that skipped or repeated one would not.
 */
export async function stripPass(tx: Queryer, opts: { city?: number; limit?: number } = {}): Promise<string[]> {
  let last = await onePass(tx, opts);
  for (let i = 0; i < 5; i++) {
    const next = await onePass(tx, opts);
    if (next.length === last.length && next.every((id, k) => id === last[k])) return next;
    last = next;
  }
  throw new Error('the live set kept moving under five passes');
}
