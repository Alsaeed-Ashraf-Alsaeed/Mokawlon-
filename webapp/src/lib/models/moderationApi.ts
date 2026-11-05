// منصة مقاولون — the report and block menu's rules on the new backend (W-10a), which ReportOrBlockApi draws and does not
// decide. The app's ModerationMenu on its API build is the model (mobile-app/lib/ui/widgets/moderation/): a report and
// a block name the author's ACCOUNT, never a phone — the page's own where it holds one (a contractor's page), or looked
// up by the maker's address where it holds only that (an idea photo; the app's lookUpAuthorId) — and a page that can
// name nobody shows no menu. A guest is offered the report alone, which O1 takes from nobody (0120); a block is an
// account's list, so only a signed-in visitor is offered one.
//
// A SIGNED REPORT GOES SIGNED, OR NOT AT ALL, as the app's ReportsApi files it (`auth: signed`): a session that ends on
// the way fails the report and is never sent again as a guest — a read's downgrade changes what is shown, a write's would
// change who filed it. O1 takes guests, so the one road to a report filed as nobody's is the door's own: after a refresh
// the API refused, it asks once more unsigned (`apiRequest`). A signed visitor's report goes `signedOnly`, which shuts
// that road on O1's own path: nothing is sent once the browser holds no mark, and a refused refresh's refusal stands
// (the W-10a review's H1: a session ended between a read first and the report filed it as nobody's). A lapsed token
// needs no read first — O1 refuses the mark without its token (`signedInOrGuest`), and the door renews it and sends the
// report again, signed — and one's own account O1 refuses too (409 `self`), in the app's words.
//
// The words are the site's own menu's (ModerationMenuLive, the Firebase half), so a visitor reads one menu on either
// build — except what a block does, which on this build is the server's list and so says what this build honours; a
// refusal reads as the app's sentence for its code (apiMessage), as the app's sheet says why where the API refused, and
// a lost connection as the menu's own failure line.
import { SIGN_IN_MESSAGES, apiMessage } from "../api/messages";
import type { ApiError, ApiResult } from "../api/client";
import type { ContentReportBody, ReportBody } from "../api/moderation";
import { MAX_REPORT_DETAILS, MAX_REPORT_SUMMARY, type ReportReason, type ReportedContentKind } from "./report";

/** The menu's sentences: the Firebase half's, word for word, the app's where that half has none, and this build's own
 *  for what its block does. */
export const MODERATION_COPY = {
  reportSent: "تم إرسال البلاغ للمراجعة. شكراً لك.",
  reportFailed: "تعذر إرسال البلاغ. حاول مرة أخرى.",
  blockConfirm: "سيتم حظر هذا الحساب. لن تصلك رسائله، ولن يظهر لك محتواه في التطبيق. متابعة؟",
  blockFailed: "تعذر تحديث قائمة الحظر",
  // Not the Firebase half's «يسري في تطبيق مقاولون على جوالك؛ هذه الصفحة تسجّله فقط», which is true there and not
  // here (the review's H2): the block is the server's list, so the chat between them is closed (core's chat.ts), their
  // notices are not shown (0337), and the site's own /me/saved leaves them out; the public pages read as nobody.
  blockedNote: "حُظر. لن تصلك رسائله ولا إشعاراته، ولن يظهر في محفوظاتك؛ الصفحات العامة تبقى كما هي.",
  // The app's ModerationMenu._subject, for an author the lookup did not find.
  unreachable: "تعذر الوصول إلى هذا الحساب الآن، برجاء المحاولة لاحقا",
} as const;

/** An id of the API's, as the app's isApiId reads one (any case); O1 and M2 take nothing else. */
const API_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isApiId = (s: string): boolean => API_ID.test(s);

/** Cut between characters, as O1's schema counts them (maxLength), so a long report is filed rather than refused. */
const upTo = (s: string, n: number): string => Array.from(s).slice(0, n).join("");

/** The kinds of content whose page names nobody (REPORT-BY-CONTENT): a property, a listing, a sponsored advert, a request. */
export type ContentKind = "property" | "listing" | "sponsoredAd" | "request";
/** Content named by its API id: the report and the block go to O1b and M2b, and the server finds whom they name. */
export type ContentSubject = { content: { kind: ContentKind; id: string } };

/** Whom the menu names: the page's account, the contractor's address to look the account up by, or the content itself. */
export type ModerationSubject = { account: string } | { slug: string } | ContentSubject;
export const isContent = (s: ModerationSubject): s is ContentSubject => "content" in s;

/** What a report says, as the visitor wrote it and the page captured it. */
export interface ReportDraft {
  kind: ReportedContentKind;
  reason: ReportReason;
  details: string;
  contentId: string;
  contentSummary: string;
}

/** O1's body, as the app's ReportsApi builds it: the content's id only where it is one of the API's, no contentKey. */
export function reportBody(account: string, d: ReportDraft): ReportBody {
  const content = d.contentId.trim();
  return {
    reportedUserId: account,
    kind: d.kind,
    reason: d.reason,
    details: upTo(d.details.trim(), MAX_REPORT_DETAILS),
    contentId: isApiId(content) ? content : null,
    contentKey: null,
    contentSummary: upTo(d.contentSummary, MAX_REPORT_SUMMARY),
  };
}

/** O1b's and M2b's field for each kind of content, as the API's content-schema.ts names them. */
const CONTENT_FIELD = { property: "propertyId", listing: "listingId", sponsoredAd: "sponsoredAdId", request: "requestId" } as const;

/** The body that names the content, and nothing of whom it names. */
export function contentRef(c: ContentSubject["content"]): Record<string, string> {
  return { [CONTENT_FIELD[c.kind]]: c.id };
}

/** O1b's body: the content, the reason, and the visitor's words, trimmed, cut at 500, with no NUL (O1b refuses one). */
export function contentReportBody(c: ContentSubject["content"], d: { reason: ReportReason; details: string }): ContentReportBody {
  return { ...contentRef(c), reason: d.reason, details: upTo(d.details.replace(/\u0000/g, "").trim(), MAX_REPORT_DETAILS) };
}

/** The doors the menu sends through (`lib/api/moderation.ts`, and M3 from `lib/api/me.ts`), handed in so a test can
 *  script them. */
export interface ModerationDoors {
  contractorAt(slug: string): Promise<ApiResult<{ id: string }>>;
  fileReport(body: ReportBody, signed: boolean): Promise<ApiResult<{ id: string }>>;
  blockAccount(accountId: string): Promise<ApiResult<unknown>>;
  unblock(accountId: string): Promise<ApiResult<unknown>>;
  fileReportByContent(body: ContentReportBody, signed: boolean): Promise<ApiResult<{ id: string }>>;
  blockByContent(body: Record<string, string>): Promise<ApiResult<{ id: string }>>;
}

export type Answer<T> = ({ ok: true } & T) | { ok: false; message: string };

/** The account the subject names: the page's, or C2's for the address — asked once, when an action needs it. Content
 *  names none the visitor may be told before a block answers it (`sendBlockByContent`). */
export async function accountOf(subject: ModerationSubject, doors: ModerationDoors): Promise<Answer<{ account: string }>> {
  if (isContent(subject)) return { ok: false, message: MODERATION_COPY.unreachable };
  if ("account" in subject) {
    return isApiId(subject.account) ? { ok: true, account: subject.account } : { ok: false, message: MODERATION_COPY.unreachable };
  }
  const found = await doors.contractorAt(subject.slug);
  return found.ok && typeof found.data?.id === "string" && isApiId(found.data.id)
    ? { ok: true, account: found.data.id }
    : { ok: false, message: MODERATION_COPY.unreachable };
}

/** A failure's sentence: the API's refusal in the app's words, a lost connection as the menu's own line. */
const said = (r: { error: ApiError }, lost: string): string => (r.error.code === "network" ? lost : apiMessage(r.error));

/**
 * Files the report, in one request. `signed`: the visitor was drawn signed in, so the report goes as them or not at all
 * (`fileReport`'s `signedOnly`); a refusal is said, one's own account included. A guest's goes as nobody's.
 */
export async function sendReport(
  signed: boolean, account: string, draft: ReportDraft, doors: ModerationDoors,
): Promise<Answer<object>> {
  const filed = await doors.fileReport(reportBody(account, draft), signed);
  return filed.ok ? { ok: true } : { ok: false, message: said(filed, MODERATION_COPY.reportFailed) };
}

/** M2, or M3 when `blocked` already: the list is the server's, by the account. */
export async function sendBlock(blocked: boolean, account: string, doors: ModerationDoors): Promise<Answer<object>> {
  const done = blocked ? await doors.unblock(account) : await doors.blockAccount(account);
  return done.ok ? { ok: true } : { ok: false, message: said(done, MODERATION_COPY.blockFailed) };
}

/**
 * O1b: a report on content, in one request, signed as `sendReport`'s goes. The server files it on whoever posted it, with
 * the content's own title; nothing of whom it names comes back. One's own content is O1b's 409 `self`, said as O1's is.
 */
export async function sendReportByContent(
  signed: boolean, content: ContentSubject["content"], draft: { reason: ReportReason; details: string }, doors: ModerationDoors,
): Promise<Answer<object>> {
  const filed = await doors.fileReportByContent(contentReportBody(content, draft), signed);
  return filed.ok ? { ok: true } : { ok: false, message: said(filed, MODERATION_COPY.reportFailed) };
}

/**
 * M2b: block whoever posted the content (the owner, 5 Nov 2026: like any block). The 200 names the account, which the
 * menu holds to lift the block by M3 (`sendBlock`), as «المحظورون» does; an answer without an id of the API's is a
 * failure, since nothing could lift it from here.
 */
export async function sendBlockByContent(content: ContentSubject["content"], doors: ModerationDoors): Promise<Answer<{ account: string }>> {
  const done = await doors.blockByContent(contentRef(content));
  // Metered per account (core's BLOCK_BY_CONTENT), so its 429 is not the device's: the app's `rate_limited_generic`.
  if (!done.ok) return { ok: false, message: done.status === 429 ? SIGN_IN_MESSAGES.rate_limited_generic : said(done, MODERATION_COPY.blockFailed) };
  return typeof done.data?.id === "string" && isApiId(done.data.id)
    ? { ok: true, account: done.data.id }
    : { ok: false, message: MODERATION_COPY.blockFailed };
}
