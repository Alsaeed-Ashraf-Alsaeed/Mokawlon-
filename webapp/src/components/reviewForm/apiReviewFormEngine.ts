// منصة مقاولون — the review form on a contractor's page on the new backend (W-6a), as the app's API build asks and
// files it (reviews_api.dart): B7 once, by the contractor's ACCOUNT, and F1. The entitlement is the database's (0070's
// can_review, 0271's doors): a job is offered when B7 says it may be reviewed now — a hire that has ended, done or
// cancelled, with nothing written (the owner's item 13, 9 November 2026, 0389; decision AI opened it at the hire). Only
// the jobs where the visitor was the CUSTOMER count: B7 is two-sided, and this form reviews a contractor. On one's own
// profile B7 names no job (nobody hires themselves), so nothing is drawn.
import { apiMessage } from "@/lib/api/messages";
import { fileReview, hiresWith, type Hire } from "@/lib/api/reviews";
import { MAX_BODY, MAX_PROJECTS, type ReviewFormEngine } from "./reviewFormEngine";

/** The app's sentence for F1's `already_reviewed` (each_worker_page.dart), which is the customer's to know, not fix. */
export const ALREADY_REVIEWED = "سبق أن قيّمت هذا المقاول على هذا المشروع";

/** A failure worth another try, which the form says and stays for: no answer, the server's own failure, or the meter
 *  (api_client.dart's sendMayBeTriedAgain; the chat's mayBeTriedAgain, chatAbout.ts, is the same rule). */
export const sendMayBeTriedAgain = (r: { status: number; error: { code: string } }): boolean =>
  r.error.code === "network" || r.status >= 500 || r.error.code === "rate_limited";

/** The first `n` characters of `s` by code point, as the API counts a text's length. */
const upTo = (s: string, n: number): string => Array.from(s).slice(0, n).join("");

/** How the form names a job: its summary as B7 gives it (the app's composer names it so), cut for the picker; the day
 *  it was hired, in Riyadh, when the project is gone and its summary with it. */
export function projectLabel(h: Pick<Hire, "projectSummary" | "hiredAt">): string {
  const summary = h.projectSummary.trim();
  if (summary) return Array.from(summary).length > 60 ? `${upTo(summary, 60)}…` : summary;
  return `مشروع ${new Date(h.hiredAt).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" })}`;
}

export const apiReviewFormEngine: ReviewFormEngine = {
  async open(subject) {
    if (subject.from !== "api") return [];
    const r = await hiresWith(subject.account);
    // Nobody signed in, or a read that failed: no form, the safe direction.
    if (!r.ok) return [];
    return r.data.hires
      .filter((h) => h.role === "customer" && h.canReview)
      .slice(0, MAX_PROJECTS)
      .map((h) => ({ id: h.requestId, label: projectLabel(h) }));
  },

  async file(subject, projectId, rate, body, criteria) {
    if (subject.from !== "api") return { ok: false, message: apiMessage({ code: "internal" }) };
    const text = upTo(body.trim(), MAX_BODY);
    // reviews_api.dart's reviewToApi: the text when there is any, each criterion by its name when any is scored.
    const scored = Object.keys(criteria).length > 0;
    const r = await fileReview(subject.account, { projectId, rate, ...(text ? { body: text } : {}), ...(scored ? { criteria } : {}) });
    if (r.ok) return { ok: true };
    // A refusal by name, as the app's page says it: already written is its own sentence; the rest (`not_hired`,
    // nobody signed in, no answer) the API table's.
    const already = r.error.code === "already_reviewed";
    return { ok: false, message: already ? ALREADY_REVIEWED : apiMessage(r.error), already, again: sendMayBeTriedAgain(r) };
  },
};
