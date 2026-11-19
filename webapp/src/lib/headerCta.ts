// منصة مقاولون — the site's main call to action, as the app's centre destination (CENTRE-BUTTON): since 16 Nov 2026 the
// app's bar has a centre button for a guest alone (`hasCentre => isGuestUser`, `publishLabel => 'دخول'` in
// `mobile-app/lib/ui/pages/home_page.dart`, held there by headerCta.test.ts). So the header offers «دخول», the sign-in and
// create-account door, to a guest, and nothing to a signed-in account:
//  - «أعلن», the paid-ad form, left the bar for a section of حسابي (the owner, 10 Nov 2026: «add advert in the bottom
//    [bar] move to the profile as a section»): on the site it is the hub's «أعلن» (`ADVERTISE_SECTION`, sections.ts);
//  - a customer's «أضف مشروع» left the bar's centre for «مشاريعي»'s floating button (28a31f79; the owner, 16 Nov 2026:
//    «in the user app there is a bottom nav bar called add project remove it»): on the site, /me/requests's own button.
// A guest's was «احسب», the cost estimator, until the owner removed it (10 Nov 2026); it was «أضف عقارك» for everybody
// before 6 Nov, and the property form stays in the header's «العقارات» menu and on /me.

export interface HeaderCta {
  href: string;
  label: string;
}

/** The guest's door: /login, which signs a number in and links on to /join for a new account, as the app's welcome
 *  screen offers «تسجيل الدخول» and «إنشاء حساب». The header sends it back to where the guest was (`SignInLink`). */
export const SIGN_IN: HeaderCta = { href: "/login", label: "دخول" };

/** The app's centre for this reader: a guest's «دخول», and nobody else's (`null`: no call to action). */
export function headerCta(signedIn: boolean): HeaderCta | null {
  return signedIn ? null : SIGN_IN;
}
