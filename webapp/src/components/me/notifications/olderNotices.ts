// منصة مقاولون — one more page of the inbox, asked of the page's own read (a Server Function the page binds: core's K1 by
// its cursor, each row pointed at its page by the same standings as the first page's), the way the app's cubit asks K1
// through its ApiClient.
import type { NoticePage } from "@/lib/models/noticePages";

/** What the page hands the list to read one more page with. */
export type MoreNotices = (cursor: string) => Promise<NoticePage>;

/**
 * Asks `more` for the page after `cursor`. A read refused because the sign-in's token lapsed (it lives fifteen minutes, the
 * page may have been open longer) is asked once more after one refresh, as the app's ApiClient does (`_exchange`) and the
 * site's `apiRequest`; a refresh refused ends the sign-in in place (`@/lib/api/auth` refresh) and the refusal stands. A call
 * that got no answer is the app's `unavailable` («تعذر الاتصال بالإنترنت، حاول مرة أخرى»): the read's own failures come back
 * as codes.
 */
export async function askOlder(more: MoreNotices, cursor: string, renew: () => Promise<{ ok: boolean }> = renewSignIn): Promise<NoticePage> {
  const first = await answered(more, cursor);
  if (!("failed" in first) || first.failed !== "unauthenticated") return first;
  const renewed = await renew().then((r) => r.ok, () => false);
  return renewed ? answered(more, cursor) : first;
}

const answered = (more: MoreNotices, cursor: string): Promise<NoticePage> =>
  more(cursor).catch((): NoticePage => ({ failed: "unavailable" }));

/** The refresh every request of the tab shares, fetched only when a page needs it. */
const renewSignIn = (): Promise<{ ok: boolean }> => import("@/lib/api/auth").then((m) => m.refresh());
