// منصة مقاولون — «حذف الحساب» on the new backend (W-11a): the app's ApiAccountDeletion and DeleteAccountCodePage
// (mobile-app/lib/logic/session/account_deletion.dart, ui/pages/delete_account_code_page.dart), which DeleteAccountApi
// draws and does not decide. Two steps, as the app's API build takes them: BG sends a code by WhatsApp to the account's
// own login number, and B6 deletes with it — a SOFT delete (0210) that ends every sign-in of the account inside it and
// clears this browser's cookies. A wrong code is counted and leaves the visitor signed in.
import { apiMessage } from "../api/messages";
import type { ApiResult } from "../api/client";

/** The words: the site's own deletion section where it has them (DeleteAccount, the Firebase half — the app's dialog
 *  word for word), and the app's code page for the step the Firebase build does not have. */
export const DELETE_COPY = {
  title: "حذف الحساب",
  lede: "حذف نهائي لا يمكن التراجع عنه.",
  confirm: "هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.",
  codeSent: "أرسلنا رمز التأكيد عبر واتساب إلى رقمك المسجّل. أدخله لحذف حسابك نهائيا.",
  codeLabel: "رمز التأكيد",
  deleteNow: "حذف الحساب نهائيا",
  resend: "إعادة إرسال الرمز",
  // The sign-in code page's own sentence for the same moment, as the app's code page says it.
  resent: "تم إرسال كود جديد",
  cancel: "إلغاء",
} as const;

/** B6's code: BG's six digits, as its schema takes them (`^[0-9]{6}$`). */
export const CODE_LENGTH = 6;
export const isDeleteCode = (s: string): boolean => /^[0-9]{6}$/.test(s);

export type Step = { ok: true } | { ok: false; message: string };

/** BG's answer: the code sent, or why not — the app's sentence for the code (a wait, the day's limit, no number to send
 *  it to, WhatsApp refusing it, a lost connection). */
export function codeAsked(r: ApiResult<{ expiresInSeconds: number }>): Step {
  return r.ok ? { ok: true } : { ok: false, message: apiMessage(r.error) };
}

/** B6's answer: deleted only when the API says `done`; a wrong code says how many tries are left, and every other
 *  refusal its sentence — the visitor still signed in. */
export function deletionAnswered(r: ApiResult<{ done: boolean }>): Step {
  if (r.ok) return r.data?.done === true ? { ok: true } : { ok: false, message: apiMessage({ code: "internal" }) };
  return { ok: false, message: apiMessage(r.error) };
}
