// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * Where the mobile app lives.
 *
 * One module rather than a literal at each call site: the link appears in the
 * footer, on the homepage band and inside the Organization JSON-LD, and a store
 * URL that is right in two of three places is worse than one that is wrong in
 * all three, because nobody notices.
 *
 * `pcampaignid` is stripped from the shared URL. Play appends it to links
 * copied out of the store's own share sheet, it identifies that share session,
 * and carrying it into every page on the site would attribute every install to
 * one person's clipboard.
 */
export const ANDROID_PACKAGE = "com.mokawlon78.real_state";

export const PLAY_STORE_URL =
  `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

/**
 * The iOS listing, once there is one.
 *
 * The project has App Store Connect notes and a review-response document in the
 * repo root, so a build is in flight — but no `apps.apple.com` URL exists
 * anywhere outside a Dart test fixture, and linking a guess would send people
 * to a 404. Every consumer below already renders one badge or two from this
 * value, so filling it in is the whole change when the listing goes live.
 */
export const APP_STORE_URL: string | null = null;

/** Every store URL that actually exists, for `sameAs` in the Organization
 *  markup — the property search engines read to tie a site to its apps. */
export const STORE_URLS: string[] = [PLAY_STORE_URL, APP_STORE_URL].filter(
  (u): u is string => Boolean(u),
);
