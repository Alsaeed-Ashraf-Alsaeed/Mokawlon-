// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * «تفصيل التكلفة» against the stated price (phone's batch B6): one rule for the red line under the lines and for the
 * question «إرسال العرض» asks before such an offer goes, as the app's quote_form.dart (`breakdownDisagrees`,
 * `kBreakdownMismatchTitle`). Asked, not refused: a round price over an itemised estimate is an honest offer. The
 * phone's walk on 9 Nov sent 910,000 of lines under 950,000 with the red line unread.
 *
 * The words are the app's, word for word, numbers included: whole riyals with their thousands marked («910,000»), as
 * the app's formatAmount writes them in the question and the red line alike. A test holds them to the Dart.
 */

/** The question's title (`kBreakdownMismatchTitle`). */
export const BREAKDOWN_MISMATCH_TITLE = "مجموع البنود لا يساوي المبلغ المعلن";

/** Its two answers: the offer goes as written (`kBreakdownSendAnyway`), or back to the form (`kBreakdownEdit`). */
export const BREAKDOWN_SEND_ANYWAY = "إرسال كما هو";
export const BREAKDOWN_EDIT = "تعديل";

/** Whether the lines and the stated price disagree: both above zero and more than a riyal apart. */
export function breakdownDisagrees(parts: number, stated: number): boolean {
  return parts > 0 && stated > 0 && Math.abs(parts - stated) > 1;
}

/** A sum as the app's formatAmount writes it: rounded to whole riyals, the thousands marked with «,». */
export function riyals(n: number): string {
  return Math.round(n).toLocaleString("en");
}

/** The question's body (`breakdownMismatchText`). */
export function breakdownMismatchText(parts: number, stated: number): string {
  return `مجموع البنود ${riyals(parts)} ريال، والمبلغ المعلن ${riyals(stated)} ريال. سيرى العميل هذا الفرق في عرضك.`;
}
