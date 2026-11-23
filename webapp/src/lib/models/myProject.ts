// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «مشاريعي»: the customer's own projects as the app draws them since 16 Nov 2026 (cab3fd12, design D, the owner's «D» of
 * five rendered): «عقاراتي»'s card for projects (`mobile-app/lib/ui/widgets/my_project_card.dart`), with what the owner
 * must read and every action INSIDE it, and the page's own filters and search (`my_requests_page.dart`). The rules here
 * are the Dart's, word for word; `myProjectsList.test.ts` reads each against it.
 */
import { normalizeArabic } from "@/lib/moderation/contentFilter";
import { offersCountLabel } from "./requestCard";

/** What the price line says where the customer stated no budget (`kMyProjectNoBudget`). */
export const MY_PROJECT_NO_BUDGET = "بدون ميزانية";

/** The page's title, as the «حسابي» row that opens it says. */
export const MY_PROJECTS_TITLE = "مشاريعي";

/** «مشاريعي»'s one way to a new project, floating, where the bar's centre button was (28a31f79). */
export const ADD_PROJECT = "أضف مشروع";

/** The question before a close, and what a close does (`kCloseProjectQuestion`, `kCloseProjectExplained`; the owner,
 *  17 Nov 2026: «إغلاق المشروع» stays in the menu, asked as «إغلاق المشروع؟»). */
export const CLOSE_PROJECT_QUESTION = "إغلاق المشروع؟";
export const CLOSE_PROJECT_EXPLAINED = "سيتم إخفاؤه عن المقاولين وإيقاف العروض الجديدة، ويمكنك إعادة فتحه في أي وقت";

/** The toasts of `toggleProjectOpen` and of the page's delete. */
export const CLOSED_SAID = "تم إغلاق الطلب";
export const REOPENED_SAID = "تم إعادة فتح الطلب";
export const DELETED_SAID = "تم حذف المشروع";

/** The delete dialog (`_delete`): its title, its warning by the offers it carries, and its button. */
export const DELETE_TITLE = "حذف المشروع";
export const DELETE_CONFIRM = "حذف نهائي";
export function deleteWarning(offers: number): string {
  return offers > 0
    ? `على هذا المشروع ${offersCountLabel(offers)}. سيتم حذفه نهائياً ولا يمكن التراجع.`
    : "سيتم حذف المشروع نهائياً ولا يمكن التراجع.";
}

/**
 * Whether the owner may close or reopen (`ownerMayToggleOpen`): not once somebody was hired (in progress), not once
 * finished, not a cancelled project (D5 refuses its reopen, 0390), and nothing while an admin still has it.
 */
export function ownerMayToggleOpen(status: string, cancelled: boolean): boolean {
  return !(status === "inProgress" || status === "completed" || cancelled || status === "pending" || status === "rejected");
}

/** The edit's one name (`kEditAndResendLabel`, 0511): on the project page's top bar, on «مشاريعي»'s card and under a taken-down
 *  one. The saved edit makes a NEW project and deletes the old one, so the word says «أعد الإرسال». */
export const EDIT_AND_RESEND = "عدّل وأعد الإرسال";

/**
 * Whether the owner may edit (`ownerMayEdit`, 0511; the owner, 23 Nov 2026, first-hand: «a user can't edit a project unless a
 * moderator took it down»): only a project a moderator REFUSED or TOOK DOWN, and never one that is hired. The edit makes a NEW
 * project and deletes the old one (`request_replace`), so «عدّل وأعد الإرسال» is drawn on the project page's top bar, on
 * «مشاريعي»'s card and under a taken-down one, and nowhere else: not when it is open, closed by hand, or waiting for its first
 * review (nothing is edited after it is sent), not on the board's own card, and not once an offer is accepted (E-a, the owner,
 * 19 Nov 2026: in progress, completed, cancelled; D4 answers `edit_hired` first). A refusal's `rejected` covers a first-review
 * refusal and the takedown of an open project; `takenDown` is a report's takedown that still stands (0384), read-only before and
 * replaceable now (M14).
 */
export function ownerMayEdit(status: string, cancelled: boolean, takenDown = false): boolean {
  return (status === "rejected" || takenDown) && !(status === "inProgress" || status === "completed" || cancelled);
}

/**
 * Whether the work is under way (`AskedService.isInProgress`: an offer is accepted and the hire has not ended): the menu's last
 * row is then «إلغاء المشروع» in place of «حذف», which the server refuses for a hired project (`request_hired`, «ألغِ المشروع
 * أولًا»), and the project page's top bar draws no «حذف» (the owner, 22 Nov 2026, «3-fix it» and «4-fix it»; the app's
 * b061ffde3 and f6239dfca). A cancelled project is closed, not in progress: «حذف» is back.
 */
export function workUnderWay(status: string): boolean {
  return status === "inProgress";
}

/** One line inside the card, in the colour of what it is about (`MyProjectNotice`). */
export interface MyProjectNotice {
  kind: "review" | "rejected" | "offers";
  text: string;
}

/**
 * What the owner must read about one project (`_notices`): the review's verdict while an admin has it — a project
 * waiting on an admin or turned down by one is on no board, so there is nobody else to tell — else, while it is open,
 * the offers waiting on them.
 */
export function projectNotices(p: { status: string; reviewNote: string; isOpen: boolean; applicationsCount: number }): MyProjectNotice[] {
  if (p.status === "pending" || p.status === "rejected") {
    const note = p.reviewNote.trim();
    if (p.status === "rejected") {
      return [{
        kind: "rejected",
        text: note === "" ? "تم رفض المشروع. عدّله وأعد إرساله." : `سبب الرفض: ${note} — عدّل مشروعك وأعد إرساله.`,
      }];
    }
    return [{ kind: "review", text: "مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة." }];
  }
  if (p.isOpen && p.applicationsCount > 0) {
    return [{ kind: "offers", text: `${offersCountLabel(p.applicationsCount)} بانتظار قرارك` }];
  }
  return [];
}

/** The page's filters (`_filterChips` with `onlyMine`): «الكل» is the default for one's own posts. */
export type MyProjectsFilter = "open" | "closed" | "all";
export const MY_PROJECTS_FILTERS: { value: MyProjectsFilter; label: string }[] = [
  { value: "open", label: "المفتوحة" },
  { value: "closed", label: "المغلقة" },
  { value: "all", label: "الكل" },
];

/** `AskedServiceFilter.matches`: «الكل» everything, «المفتوحة» an open project, «المغلقة» any other. */
export function filterMatches(filter: MyProjectsFilter, isOpen: boolean): boolean {
  return filter === "all" ? true : filter === "open" ? isOpen : !isOpen;
}

/** The search box's words (`_searchField`). */
export const SEARCH_HINT = "ابحث في المشاريع المحمّلة";
export const SEARCH_CLEAR = "مسح البحث";
export const NO_SEARCH_RESULTS = "لا توجد نتائج لبحثك";

/** What one project is searched by (`matchesQuery`): its brief, its city and its trades, folded the app's way. */
export function projectSearchText(p: { serviceDetails: string; location: string; services: string[] }): string {
  return [p.serviceDetails, p.location, ...p.services].map(normalizeArabic).join("\n");
}

/** Whether a folded search text holds the needle (`matchesQuery`): an empty needle matches everything. */
export function projectMatchesQuery(text: string, query: string): boolean {
  const needle = normalizeArabic(query.trim());
  return needle === "" || text.split("\n").some((part) => part.includes(needle));
}

/** The empty list's words for one's own projects; it offers no second way to a new one (28a31f79). */
export const MY_PROJECTS_EMPTY = {
  title: "لا توجد طلبات خاصة بك حتى الآن",
  message: "انشر أول طلب لك وسيصلك إشعار فور تقديم المقاولين لعروضهم.",
} as const;
