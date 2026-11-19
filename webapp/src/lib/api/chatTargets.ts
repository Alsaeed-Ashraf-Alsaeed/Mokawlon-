// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A top-card row's tap, read before it opens anything (the app's `_openAdvert` and `_openOffer`, chat_room_page.dart): the row's
 * reads (`RowOpen`, chatAbout.ts) in order, the first that answers naming the page. Past the browser's HTTP cache, as every read the
 * room makes: a copy kept could open an advert removed since, or say gone of one restored. One GET, two where the visitor's own read
 * finds nothing; only on tap, never on opening the room. A read of the visitor's own (`/me/…`) goes signed or not at all.
 */
import { apiRequest } from "./client";
import type { RowOpen } from "@/lib/models/chatAbout";

const fresh = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

/** The page the first answering read opens; null when none answers (gone, not readable by the visitor, or no answer at all). */
export async function firstThatOpens(reads: readonly RowOpen[], fetcher: typeof fetch = fresh): Promise<string | null> {
  for (const r of reads) {
    const out = await apiRequest("GET", r.read, undefined, fetcher, { signedOnly: r.read.startsWith("/me/") });
    if (out.ok) return r.href;
  }
  return null;
}
