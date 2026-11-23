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

/** Whether a read's answer is a project a report's takedown hid (D10's `takenDown`, 0511). */
const takenDown = (data: unknown): boolean => typeof data === "object" && data !== null && (data as { takenDown?: unknown }).takenDown === true;

/** The page the first answering read opens; null when none answers (gone, not readable by the visitor, or no answer at all) — and none
 *  for the offer row's read of a project that is taken down, which answers but has no offers to open (`unlessTakenDown`); and, for the
 *  customer's own project that was replaced, the replacement's page (`replaced`: D10's 404 `error.replacedBy`, followed once). */
export async function firstThatOpens(reads: readonly RowOpen[], fetcher: typeof fetch = fresh): Promise<string | null> {
  for (const r of reads) {
    const out = await apiRequest("GET", r.read, undefined, fetcher, { signedOnly: r.read.startsWith("/me/") });
    if (out.ok && !(r.unlessTakenDown && takenDown(out.data))) return r.href;
    // An own project its customer replaced answers 404 naming the replacement: the row opens that (followed once, as the app's does).
    if (!out.ok && r.replaced !== undefined && out.status === 404 && typeof out.error.replacedBy === "string" && out.error.replacedBy !== "") {
      return `/me/requests/${encodeURIComponent(out.error.replacedBy)}${r.replaced}`;
    }
  }
  return null;
}
