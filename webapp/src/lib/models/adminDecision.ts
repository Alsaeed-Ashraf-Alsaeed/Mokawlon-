// منصة مقاولون — a moderator's decision on the new backend, as every queue's half reads it (W-12b..h): the note it sends
// and what the API's answer means. Each queue names which refusals mean its row is no longer waiting; the rest is one
// rule, so a queue cannot read a lapsed step-up, or a lost connection, its own way.
import type { ApiResult } from "../api/client";

/** Every Firebase half's failure line, word for word (ReportQueue, AdQueue, …). */
export const DECISION_FAILED = "تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف";

/** A decision's note, as the API's routes cap it (maxLength 300) and the Firebase halves do. */
export const NOTE_MAX = 300;

/**
 * The note trimmed and cut between characters, as the API's schema counts them — none when empty. At NOTE_MAX, or the
 * queue's own route's cap where it differs (a project's is 500, its column's: D21).
 */
export function decisionNote(note: string, max: number = NOTE_MAX): string | null {
  const cut = Array.from(note.trim()).slice(0, max).join("");
  return cut === "" ? null : cut;
}

/**
 * A failed decision's words: one line, or one for an approval and one for a refusal as the app's queues say them
 * (`approve ? 'تعذر اعتماد الإعلان' : 'تعذر رفض الإعلان'`); `approve` is told to {@link decisionAnswered}, which has no default for it.
 */
export type DecisionFailed = string | { approve: string; reject: string };

export type Decided =
  | { kind: "decided" }
  | { kind: "gone"; message: string }
  | { kind: "stepUp" }
  | { kind: "failed"; message: string };

/**
 * The decision door's answer. Decided on 2xx. A refusal whose code the queue names in `gone` — 404 for every queue,
 * the row no longer there for its door to decide — and its row leaves with the queue's sentence. A row another
 * moderator decided since the page was read is NOT refused: every door decides it again, as the Firebase rules let a
 * second decision overwrite the first (W-12 F1, measured on all seven); a door that refuses a decision made on a stale
 * read is the doors' own batch, outstanding. 403 is the step-up
 * lapsed (`not_elevated`): the page is read again, and the gate asks for the code. Anything else, a lost connection
 * included, is the Firebase halves' line — the queue's own spelling of it where its half has one (`failed`) — and the
 * row stays. By code, never by status alone.
 */
export function decisionAnswered(
  r: ApiResult<unknown>, copy: { gone: string; goneCodes?: readonly string[]; failed?: string },
): Decided;
export function decisionAnswered(
  r: ApiResult<unknown>, copy: { gone: string; goneCodes?: readonly string[]; failed: { approve: string; reject: string } }, approve: boolean,
): Decided;
// No default for `approve` (the Opus review of round 17, LATER-R3-2): a caller with a pair of lines says which decision it took, or
// the call does not compile. A pair with no answer to «which» would say the approval's words on a refusal, so it throws, success or not, rather than guess.
export function decisionAnswered(
  r: ApiResult<unknown>, copy: { gone: string; goneCodes?: readonly string[]; failed?: DecisionFailed }, approve?: boolean,
): Decided {
  // Whatever the answer is: the slip is the call's, and a success must not hide it until the day a failure shows it.
  if (typeof copy.failed === "object" && approve === undefined) {
    throw new Error("decisionAnswered: a failure with a line for each decision must be told which decision was taken");
  }
  if (r.ok) return { kind: "decided" };
  const { code } = r.error;
  if ((copy.goneCodes ?? ["not_found"]).includes(code)) return { kind: "gone", message: copy.gone };
  if (code === "forbidden") return { kind: "stepUp" };
  const failed = copy.failed ?? DECISION_FAILED;
  return { kind: "failed", message: typeof failed === "string" ? failed : approve ? failed.approve : failed.reject };
}
