// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * A GUEST SAVES NOTHING (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»). Every save
 * door of the app asks `signedInOrToast(context)` (require_sign_in.dart) first: with nobody signed in it says «سجل الدخول لاستخدام
 * حسابك» as the app's alert toast (four seconds, shared.dart's showAlertToast) and goes no further. The heart or the bookmark stays on
 * screen, drawn as not saved; only the tap is answered.
 *
 * The site's doors do the same, and all of them say it here: the heart on a contractor, a property, a listing; the project's bookmark,
 * on its card and on its page; and «احفظ في دفتر أفكار». Nothing is written to this browser or to the account for a guest, and nothing
 * is read for one: there is no guest list (the app's saved stores hold nothing for nobody, saved_contractors.dart).
 */
import { sayAlert } from "@/components/properties/sayToast";

/** require_sign_in.dart's `kSignInToUseAccount`: «حسابي»'s own sentence, and every save door's. */
export const SIGN_IN_TO_USE_ACCOUNT = "سجل الدخول لاستخدام حسابك";

/** What a guest's tap on a save door does: says it, as the app's alert toast, and nothing else. */
export function saySignInToUse(say: (message: string) => unknown = sayAlert): void {
  say(SIGN_IN_TO_USE_ACCOUNT);
}
