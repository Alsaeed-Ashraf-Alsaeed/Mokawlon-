// منصة مقاولون — the invite-to-bid sheet's rules (W-8l), the app's InviteToBidSheet and UsersCubit.inviteContractorToBid
// on the new backend (webapp/spec/contractors.md, Journey 10): which projects it offers, which it marks invited, and
// what each answer says. The view in components/InviteToBidApi.tsx draws these and decides nothing.
import type { ApiResult } from "@/lib/api/client";
import type { OpenProject } from "@/lib/api/invitations";

export { budgetLabel as projectBudget } from "./askedService";

/** Whether the visitor's own account (B1, `/me`) is a customer's: the app offers the invitation to a signed-in customer
 *  only (each_worker_page.dart `canAssess`: `me.wasCustomer`, which me_api.dart reads as `role == 'customer'`), never
 *  to a contractor and never to a guest (PARITY-INVITE). Anything but that answer, a failure included, is not. */
export function isCustomersAnswer(r: ApiResult<unknown>): boolean {
  return r.ok && r.status === 200 && (r.data as { role?: unknown } | null)?.role === "customer";
}

export const INVITE_COPY = {
  open: "ادعُ للتقديم على مشروع",
  title: (name: string) => `دعوة ${name} للتقديم`,
  subtitle: "اختر المشروع الذي تريد دعوته لتقديم عرض عليه",
  empty: "ليس لديك مشاريع مفتوحة حاليًا. انشر مشروعًا أولًا ثم ادعُ المقاولين للتقديم عليه.",
  invite: "ادعُ للتقديم",
  invited: "تمت الدعوة",
  loadFailed: "تعذر تحميل مشاريعك، حاول مرة أخرى",
} as const;

/** What the sheet says after an ask, and what it does with the row. The app's three sentences word for word; the four
 *  answers it never meets on Firebase have their own, the same in both front ends (agreed with the phone lane). `alert`: the
 *  answer is a rule, not a hiccup, so it is read in an alert the customer closes, not in the sheet's line (INVITE_CLOSED_QUOTE). */
export type InviteResult = { message: string; mark: boolean; drop: boolean; close: boolean; alert?: true };

/** 0510 (the owner, 23 Nov 2026, first-hand: «the user cna't reinvite»; the app's 4a6279ca9, InviteRefusal.closedQuote): the customer
 *  refused this contractor's offer on the project, or the contractor withdrew it, so the contractor is not invited to it again.
 *  The API's 409 `quote_refused` / `quote_withdrawn` opens an alert, «حسنًا» closes it; the sheet stays and the row stays (the
 *  project takes everyone else) and is not marked invited. */
export const INVITE_CLOSED_QUOTE = {
  title: "لا يمكن دعوة هذا المقاول",
  refused: "رفضت عرض هذا المقاول على هذا المشروع، فلا يمكنك دعوته إليه مرة أخرى",
  withdrawn: "سحب هذا المقاول عرضه على هذا المشروع، فلا يمكن دعوته إليه مرة أخرى",
  ok: "حسنًا",
} as const;

//
// Each refusal is read by its CODE, as the app's InviteToBidSheet reads ApiException.code, never by the status alone: a
// 429 that is not the invitations' meter, or a 404 that is no envelope of the API's (a proxy's page reads `internal`),
// is a failure, not the meter's sentence or a project gone (the W-8i review's n1).
export function inviteResult(r: ApiResult<{ invited: boolean }>): InviteResult {
  if (r.ok) {
    return r.data.invited
      ? { message: "تم إرسال الدعوة", mark: true, drop: false, close: true }
      : { message: "سبق أن دعوت هذا المقاول لهذا المشروع", mark: true, drop: false, close: true };
  }
  const { code, reason } = r.error;
  if (code === "not_found" && r.error.field === "contractorId") return { message: "هذا المقاول غير متاح حاليًا", mark: false, drop: false, close: true };
  if (code === "not_found" || (code === "conflict" && reason === "not_open")) {
    return { message: "هذا المشروع لم يعد مفتوحًا للعروض", mark: false, drop: true, close: false };
  }
  if (code === "conflict" && reason === "self") return { message: "لا يمكنك دعوة نفسك", mark: false, drop: false, close: true };
  if (code === "conflict" && reason === "quote_refused") return { message: INVITE_CLOSED_QUOTE.refused, mark: false, drop: false, close: false, alert: true };
  if (code === "conflict" && reason === "quote_withdrawn") return { message: INVITE_CLOSED_QUOTE.withdrawn, mark: false, drop: false, close: false, alert: true };
  if (code === "invitation_limit") return { message: "وصلت إلى الحد المسموح من الدعوات، حاول لاحقًا", mark: false, drop: false, close: false };
  return { message: "تعذر إرسال الدعوة، حاول مرة أخرى", mark: false, drop: false, close: false };
}

/** The sheet as the view draws it: waiting for D9, D9 refused, or the customer's open projects. */
export type InviteSheet = { state: "loading" } | { state: "failed" } | { state: "ready"; projects: OpenProject[] };

/**
 * D9's answer, landing on the sheet as it is NOW: only a sheet still waiting takes it. One closed meanwhile (Escape,
 * «إغلاق») stays closed rather than reopening by itself when the answer arrives, and one already drawn is not drawn
 * again (the W-8i review's G1); `invite`'s drop keeps the same rule for a row.
 */
export function projectsLanded(now: InviteSheet | null, r: ApiResult<{ items: OpenProject[] }>): InviteSheet | null {
  if (now?.state !== "loading") return now;
  return r.ok ? { state: "ready", projects: r.data.items } : { state: "failed" };
}

/** The app's device flag, `invited|…` in SharedPreferences: this browser remembers which of its projects it invited this
 *  contractor to, so the sheet draws «تمت الدعوة» before anybody asks. The server's `invited: false` is the truth across
 *  devices; this is only the first look. Keyed by the project, which is the customer's own, and the contractor. */
export const invitedKey = (contractorId: string, requestId: string) => `invited|${requestId}|${contractorId}`;

/** Storage that may be missing or refuse (a private window, blocked site data): a refusal is "not invited". */
export interface FlagStore { getItem(key: string): string | null; setItem(key: string, value: string): void }

export function wasInvited(store: FlagStore | null, contractorId: string, requestId: string): boolean {
  try { return store?.getItem(invitedKey(contractorId, requestId)) === "1"; } catch { return false; }
}

export function markInvited(store: FlagStore | null, contractorId: string, requestId: string): void {
  try { store?.setItem(invitedKey(contractorId, requestId), "1"); } catch { /* a refused write leaves the server to say it */ }
}
