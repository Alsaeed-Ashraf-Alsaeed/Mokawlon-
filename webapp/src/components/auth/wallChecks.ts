// منصة مقاولون — what the wall (PhoneOtpFlow's new-account step) checks before it asks for an account, in the app's
// words (signup_wall_page.dart): a name, then «الموافقة على الشروط», because the account is made with the acceptance
// of both texts on record (A3, owner 22 October 2026). The first thing missing, or null when nothing is.
export function wallRefusal(name: string, accepted: boolean): string | null {
  if (!name.trim()) return "برجاء إدخال الاسم";
  if (!accepted) return "برجاء الموافقة على الشروط والأحكام";
  return null;
}
