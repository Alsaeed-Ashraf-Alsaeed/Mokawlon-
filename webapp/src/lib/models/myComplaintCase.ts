// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// TAP GAP part 2 (owner, 7 Nov, first-hand: every tap opens the linked page; for the account a complaint is against,
// "The case's status only"): the page a complaint's notice opens, for either party. It shows what core's
// myComplaintCase returns and nothing else — the number, the status in the reader's words and the dates. The
// complainant is pointed to /complaints/track for the full record, which asks for the number and the phone.
import { riyadhStamp } from "@/lib/models/askedService";
import type { MyComplaintCase } from "../../../../backend/core/src/complaints.ts";

/** The page's words, held to the app's (phone builds its half to these). */
export const MY_COMPLAINT_COPY = {
  title: "الشكوى",
  caseNumber: "رقم القيد",
  status: "الحالة",
  registeredAt: "تاريخ القيد",
  dueAt: "الموعد الملتزم به",
  closedAt: "تاريخ الإغلاق",
  complainant: "أنت مقدم هذه الشكوى. تابع سجل الإجراءات ورد عليها من صفحة متابعة الشكوى برقم القيد ورقم جوالك.",
  track: "متابعة الشكوى",
  respondent: "قُدّمت هذه الشكوى بحقك. تُعرض لك حالتها وتواريخها فقط.",
} as const;

/** One fact of the page: its label and its value. */
export interface CaseFact { label: string; value: string }

/** What the page draws for a case, in order: the number, the status, the registration, then the closure or the deadline. */
export function caseFacts(c: MyComplaintCase): CaseFact[] {
  const at = (iso: string) => riyadhStamp(new Date(iso)).slice(0, 16);
  return [
    { label: MY_COMPLAINT_COPY.caseNumber, value: c.caseNumber },
    { label: MY_COMPLAINT_COPY.status, value: c.statusLabel },
    { label: MY_COMPLAINT_COPY.registeredAt, value: at(c.registeredAt) },
    c.closedAt
      ? { label: MY_COMPLAINT_COPY.closedAt, value: at(c.closedAt) }
      : { label: MY_COMPLAINT_COPY.dueAt, value: at(c.dueAt).slice(0, 10) },
  ];
}
