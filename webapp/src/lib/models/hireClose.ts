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
 * The card's line under its title, naming the hired contractor (the app's `_completionCard` while the hire is not over). The app
 * adds its review line after states 1 and 4 (`$review`); this page offers no review, so it adds none. State 2 is the chat's own
 * line for the close that waits (closeWaitsLine).
 */
export function hireCloseLine(close: HireClose, name: string): string {
  switch (close.stands) {
    // A-a: the close is the contractor's to accept.
    case "none": return `عندما ينتهي ${name} من العمل، اضغط «تم إنجاز المشروع» ليصله طلب الإغلاق. يُغلق المشروع بعد موافقته ويُضاف إلى أعماله المنجزة.`;
    case "mine": return closeWaitsLine(close.closing, name);
    case "theirs": return `طلب ${name} إغلاق المشروع`;
    // Nothing can be asked of them: the customer confirms alone, as before A-a.
    case "gone": return `عندما ينتهي ${name} من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة.`;
  }
}
