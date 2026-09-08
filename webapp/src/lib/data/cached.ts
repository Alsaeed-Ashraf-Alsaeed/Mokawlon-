// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import "server-only";

/**
 * Caching for the public listing pages.
 *
 * ## The bug this exists to fix
 *
 * `/contractors`, `/marketplace` and `/requests` each declared a page-level
 * `export const revalidate` and then read `searchParams`. Reading `searchParams`
 * forces dynamic rendering, and a dynamic route has nothing to revalidate — so
 * the export was dead the moment it was written. `next build` said so plainly
 * and nobody was looking:
 *
 *     ○ /              1h  1y     <- cached
 *     ƒ /contractors              <- revalidate = 1800, ignored
 *
 * The cost is not theoretical. `/contractors` measured 1.46s and 15 Firestore
 * reads per request against a production build, where the cached home page
 * measured 4.6ms — on precisely the pages a crawler hits hardest, for a
 * directory whose own data layer notes that "every uncached render is a billed
 * Firestore read".
 *
 * ## Why the cache moved down here
 *
 * The page still has to be dynamic: it genuinely renders from the query string,
 * and there are 2,513 contractors x cities x trades worth of combinations, so
 * prerendering the facets is not on. What can be cached is the part that costs
 * money — the Firestore read — keyed by the filters that produced it. A page is
 * then a cheap render over a shared, deduplicated result.
 *
 * `unstable_cache` rather than the `use cache` directive: the latter needs the
 * Cache Components flag turned on for the whole app, which is a change with a
 * much wider blast radius than the bug being fixed. Worth revisiting as its own
 * piece of work — this is the version that is correct today.
 *
 * ## Rules for anything added here
 *
 * The cached function must not touch `cookies()` or `headers()` — that is
 * unsupported inside a cache scope, and it is also the line between "a public
 * listing everybody shares" and "one reader's data", which must never be cached
 * across readers. Nothing under `/me` belongs in this file.
 */
import { unstable_cache } from "next/cache";

/**
 * Wraps a listing read in the shared cache.
 *
 * `key` names the read and `opts` is serialised into the cache key, so two
 * requests for the same filters share a result and two different filters do not
 * collide. The options object is the *whole* input to these functions, which is
 * what makes that safe — a read that also depended on something not in `opts`
 * would silently serve one caller's filters to another.
 *
 * `tags` lets a future webhook drop a whole listing with `revalidateTag` rather
 * than waiting out the window.
 */
export function cachedListing<O extends object, R>(
  key: string,
  fn: (opts: O) => Promise<R>,
  revalidate: number,
): (opts?: O) => Promise<R> {
  // `opts` is optional so a read that takes no filters — `anyRated` — can use
  // the same wrapper rather than growing a parallel one. A function declared
  // with fewer parameters is assignable to one with more, so it needs no
  // placeholder argument of its own.
  return (opts?: O) => {
    const o = (opts ?? ({} as O)) as O;
    return unstable_cache(() => fn(o), [key, JSON.stringify(o)], {
      revalidate,
      tags: [key],
    })();
  };
}
