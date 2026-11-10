// منصة مقاولون — the site's main call to action, as the app's centre destination (CENTRE-BUTTON; owner, 6 Nov 2026,
// first-hand: "Centre button «أعلن» for all", and for the site "Yes, same as the app"): «أعلن», the advert form, for
// every signed-in account, a customer's too; «دخول», the sign-in and create-account door, for a guest, as the app's
// `publishLabel` gives it (`mobile-app/lib/ui/pages/home_page.dart`, held there by headerCta.test.ts). A guest's was
// «احسب», the cost estimator, until the owner removed it (10 Nov 2026: "remove calculate the cost of the building it is
// not good", and the guest's button becomes sign in / create account). It was «أضف عقارك» for everybody before 6 Nov;
// the property form stays in the header's «العقارات» menu and on /me.

export interface HeaderCta {
  href: string;
  label: string;
}

/** The advert form: what «أعلن» opens in the app (`/me/ads/new` is behind the sign-in gate, as every /me page is). */
export const ADVERTISE: HeaderCta = { href: "/me/ads/new", label: "أعلن" };
/** The guest's door: /login, which signs a number in and links on to /join for a new account, as the app's welcome
 *  screen offers «تسجيل الدخول» and «إنشاء حساب». The header sends it back to where the guest was (`SignInLink`). */
export const SIGN_IN: HeaderCta = { href: "/login", label: "دخول" };

export function headerCta(signedIn: boolean): HeaderCta {
  return signedIn ? ADVERTISE : SIGN_IN;
}
