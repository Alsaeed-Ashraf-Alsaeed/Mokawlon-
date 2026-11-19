// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «إنجاز المشروع», the customer's card while the work is under way: where the hire's close stands, in the app's words (A-a; the
 * owner, 19 Nov 2026, first-hand: «A-a», then «1-yes 2 a»; the app's 231f6dbcf, applications_section.dart's `_completionCard`,
 * `_closeStands`, `kFinishAloneWarning`, `closeSentLine`). «تم إنجاز المشروع» no longer finishes the project alone while the
 * contractor can answer: it asks the close in the hire's chat, as the chat's «إغلاق المشروع» does, and the card follows where that
 * close stands: nothing asked; mine waiting («سحب الطلب»); theirs waiting («تأكيد الإغلاق», and «فتح المحادثة» to refuse it with
 * a reason or talk first); a contractor who can no longer answer (left or suspended, never said apart), when the button finishes
 * the project alone after its own warning, as before.
 *
 * Words and rules only, no React: the card (components/me/CompleteProject.tsx) draws them and its steps
 * (components/me/hireCloseSteps.ts) take them. hireClose.test.ts holds every word to the Dart.
 */
import { closeWaitsLine } from "./chatAbout";
import type { MilestonesPage, OpenAsk } from "./projectMilestones";

/** The card's title while the work is under way. */
export const HIRE_CLOSE_TITLE = "إنجاز المشروع";

/** The card's buttons, by the state they are drawn in. */
export const HIRE_CLOSE_LABELS = {
  /** States 1 and 4: asks the close; finishes alone once the contractor can no longer answer. */
  done: "تم إنجاز المشروع",
  /** State 2: my close, taken back. */
  withdraw: "سحب الطلب",
  /** State 3: their close, accepted. */
  accept: "تأكيد الإغلاق",
  /** State 3: the chat, to refuse it with a reason or talk first (the refusal's sheet is the chat's). */
  chat: "فتح المحادثة",
} as const;

/** State 2's «سحب الطلب», landed (the app's showDoneToast). */
export const CLOSE_WITHDRAWN = "تم سحب طلب الإغلاق";

/** What «تم إنجاز المشروع» sent, said at the top once the close request is on its way (the app's closeSentLine). */
export const closeSentLine = (contractorName: string): string => `تم إرسال طلب الإغلاق إلى ${contractorName}`;

/** State 4 (Q2's (a)): the contractor's account is not live any more, deleted or suspended — never said apart — so nothing can be
 *  asked of them, and «تم إنجاز المشروع» finishes the project alone after this warning (the app's kFinishAloneWarning). */
export const FINISH_ALONE_WARNING =
  "لم يعد حساب المقاول متاحًا، فلا يمكنه الرد على طلب الإغلاق. هل انتهى العمل؟ سيُسجَّل المشروع كمنجز، ولا يمكن التراجع عن ذلك.";

/** The question before the project is finished alone (the app's `_finishAlone` AlertDialog): its title, the warning, and its two
 *  answers, «ليس بعد» first. */
export const FINISH_ALONE_WORDS = {
  title: HIRE_CLOSE_TITLE,
  body: FINISH_ALONE_WARNING,
  no: "ليس بعد",
  yes: "نعم، اكتمل",
} as const;

/** Where the hire's close stands, as the card draws it (the app's HireCloseStands): nothing asked; my close waiting; theirs
 *  waiting; and a contractor who can no longer answer one. */
export type HireCloseStands = "none" | "mine" | "theirs" | "gone";

/** The state, with the close that waits in states 2 and 3. */
export type HireClose = { stands: "none" | "gone" } | { stands: "mine" | "theirs"; closing: OpenAsk };

/**
 * Where the hire's close stands on the page last read (the app's `_closeStands`): a contractor who can no longer answer first —
 * nothing can be asked of them, a close waiting included — then a close waiting, and whose; nothing while no page was read, or
 * the page says the hire is not under way (a word this build does not know included).
 */
export function hireCloseOf(page: MilestonesPage | null): HireClose {
  if (page === null || page.hire !== "hired") return { stands: "none" };
  if (page.otherGone) return { stands: "gone" };
  const closing = page.closing;
  if (closing === null) return { stands: "none" };
  return { stands: closing.mine ? "mine" : "theirs", closing };
}

/**
 * The card's line under its title, naming the hired contractor (the app's `_completionCard` while the hire is not over), with the
 * app's review line after states 1 and 4 (`$review`, reviewSuffix). State 2 is the chat's own line for the close that waits
 * (closeWaitsLine).
 */
export function hireCloseLine(close: HireClose, name: string, review: ReviewStanding | null = null): string {
  switch (close.stands) {
    // A-a: the close is the contractor's to accept.
    case "none": return `عندما ينتهي ${name} من العمل، اضغط «تم إنجاز المشروع» ليصله طلب الإغلاق. يُغلق المشروع بعد موافقته ويُضاف إلى أعماله المنجزة.${reviewSuffix(review)}`;
    case "mine": return closeWaitsLine(close.closing, name);
    case "theirs": return `طلب ${name} إغلاق المشروع`;
    // Nothing can be asked of them: the customer confirms alone, as before A-a.
    case "gone": return `عندما ينتهي ${name} من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة.${reviewSuffix(review)}`;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Once the hire has ended, and the review of the contractor (the app's `_completionCard` for a completed or cancelled project,
// `_askReviewStanding`, `_mayReview`, `_openReviewComposer`).
// ---------------------------------------------------------------------------------------------------------------------------------

/** Where the customer stands on reviewing the hired contractor for this project (the app's ReviewStanding: F2's two answers, each
 *  the store's own): their review is written (and shown), and one may be written now. After a moderator took a review down,
 *  neither: the card then says neither «thank you» nor «rate them». */
export interface ReviewStanding { written: boolean; mayWrite: boolean }

/** The standing as it reaches the card: with the contractor's account to file the review by, handed on only while the composer is
 *  offered (null otherwise). null where the store was not asked: no accepted offer, or one whose contractor has no address. */
export type ReviewOnCard = (ReviewStanding & { account: string | null }) | null;

/** The composer is offered (the app's `_mayReview`): the store was asked, nothing is written, and the store says one may be. */
export const mayReview = (review: ReviewStanding | null): boolean => review !== null && !review.written && review.mayWrite;

/** What the page hands the card: the standing, and the account only while the composer is offered. */
export function reviewOnCard(review: ReviewStanding | null | undefined, account: string): ReviewOnCard {
  if (!review) return null;
  return { written: review.written, mayWrite: review.mayWrite, account: mayReview(review) && account !== "" ? account : null };
}

/** What states 1 and 4 add after their line (the app's `review`): thanks for a review written, the invitation while one may be
 *  written, else nothing. */
export function reviewSuffix(review: ReviewStanding | null): string {
  if (review?.written) return " شكرًا، تم تسجيل تقييمك له.";
  return mayReview(review) ? " ويمكنك تقييمه الآن." : "";
}

/** How the project ended, once it has (the app's isCompleted, and isCancelled: closed with a cancel stamped on it); null while it
 *  has not. */
export type HireEnded = "completed" | "cancelled";
export function projectEndedOf(request: { status: string; cancelled?: boolean }): HireEnded | null {
  if (request.status === "completed") return "completed";
  return request.status === "closed" && request.cancelled === true ? "cancelled" : null;
}

/** The card's title once the hire has ended (the app's `_completionCard`; «تم إلغاء المشروع» is its kCancelProjectDone). */
export const HIRE_ENDED_TITLE: Record<HireEnded, string> = { completed: "اكتمل المشروع", cancelled: "تم إلغاء المشروع" };

/** The card's line once the hire has ended: thanks for a review written; the question while one may be written; else where the
 *  project stands, with whom. */
export function hireEndedLine(ended: HireEnded, name: string, review: ReviewStanding | null): string {
  if (review?.written) return `شكرًا، تم تسجيل تقييمك لـ ${name}.`;
  if (mayReview(review)) return `كيف كان أداء ${name}؟ تقييمك يساعد غيرك على الاختيار.`;
  return ended === "completed" ? `تم تسجيل إنجاز المشروع مع ${name}.` : `أُلغي المشروع مع ${name}.`;
}

/** The card's button to the review composer, while it is offered, the hire ended or not. */
export const RATE_CONTRACTOR = "قيّم المقاول";

/** The card's review door as it stands: the standing (the server's, and what the box said after it), the box open, a send out. */
export interface ReviewDoor { standing: ReviewStanding | null; open: boolean; sending: boolean }

/** What happens at the door: «قيّم المقاول» pressed; the box closed; a send started, and answered (whatever it came to); the
 *  review filed; refused by name («already», or another refusal). */
export type ReviewEvent = "open" | "close" | "sending" | "settled" | "reviewed" | "refused";

/** The card's steps, by their buttons: state 1's ask, state 2's withdraw, state 3's accept, state 4's finish alone. */
export type HireStep = "ask" | "withdraw" | "accept" | "alone";

/** Whether the app opens the review composer by itself once this step lands (`_openReviewComposer` after `_finishAlone` and
 *  after `_acceptCloseFromCard`): the project is finished, and the customer has just said so, «the one moment a rating is most
 *  likely to actually get written». Asking or taking back a close finishes nothing; a cancel only asks the store again. */
export const reviewOpensAfter = (step: HireStep): boolean => step === "alone" || step === "accept";

/** The door as the ended card first draws it: the box open at once when the step that finished the project asked for the review
 *  and the composer is offered (the store says one may be written, and names the account), shut otherwise. */
export function reviewDoorFirst(review: ReviewOnCard, asked: boolean): ReviewDoor {
  const shut: ReviewDoor = { standing: review, open: false, sending: false };
  return asked && review !== null && review.account !== null ? reviewDoorAfter(shut, "open") : shut;
}

/**
 * The door after each event (the app's `_openReviewComposer`): the box opens only while the composer is offered and no send is
 * out (a box closed while its send was out waits for its answer, as the app waits for `outcome.settled`); filed, the review is
 * written and none may be written again (the app's setState, no read); refused by name, the box closes and the standing stays
 * until the page is read again (after «already», the opener reads it, as the app asks the store again).
 */
export function reviewDoorAfter(door: ReviewDoor, event: ReviewEvent): ReviewDoor {
  switch (event) {
    case "open": return mayReview(door.standing) && !door.sending ? { ...door, open: true } : door;
    case "close": return { ...door, open: false };
    case "sending": return { ...door, sending: true };
    case "settled": return { ...door, sending: false };
    case "reviewed": return { standing: { written: true, mayWrite: false }, open: false, sending: door.sending };
    case "refused": return { ...door, open: false };
  }
}
