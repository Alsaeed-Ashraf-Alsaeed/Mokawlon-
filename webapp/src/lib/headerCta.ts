// منصة مقاولون — the site's main call to action, as the app's centre destination (CENTRE-BUTTON; owner, 6 Nov 2026,
// first-hand: "Centre button «أعلن» for all", and for the site "Yes, same as the app"): «أعلن», the advert form, for
// every signed-in account, a customer's too; «احسب», the cost estimator, for a guest, as the app's `publishLabel` gives
// it (`mobile-app/lib/ui/pages/home_page.dart`, held there by headerCta.test.ts). It was «أضف عقارك» for everybody;
// the property form stays in the header's «العقارات» menu and on /me.

export interface HeaderCta {
  href: string;
  label: string;
}

/** The advert form: what «أعلن» opens in the app (`/me/ads/new` is behind the sign-in gate, as every /me page is). */
export const ADVERTISE: HeaderCta = { href: "/me/ads/new", label: "أعلن" };
/** The cost estimator: a guest's action, the one thing that needs no account. */
export const ESTIMATE: HeaderCta = { href: "/cost-estimator", label: "احسب" };

export function headerCta(signedIn: boolean): HeaderCta {
  return signedIn ? ADVERTISE : ESTIMATE;
}
