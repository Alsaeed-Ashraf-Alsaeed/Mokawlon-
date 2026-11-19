// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What a viewer reads of an advert's licences, as the app's property page draws them (property_page.dart's disclosure
 * strip; property_card.dart's words; property_schema.dart's maps). Every licence is a BADGE, never its number (the
 * owner, 12 and 13 Nov 2026: «any licence don't show the number just show a badge as nafath licensed fal licensed and so
 * on») — EXCEPT the ad licence's own number, which every viewer reads while the licence is live (18 Nov 2026: «licence
 * number should be there as REGA said», REGA م٨/١١). A moderator reads the numbers in the review queue.
 *
 * Each string is the Dart's, word for word: `licenceBadges.test.ts` reads the Dart files and holds these to them.
 */

/** kVerifiedAd: the ad's licence, while it is live. */
export const VERIFIED_AD = "إعلان موثّق";
/** kFalLicensed: a broker's FAL, current (the server's mark `falVerified`). */
export const FAL_LICENSED = "مرخّص من فال";
/** kLicensed: an extra licence whose offer names no issuer. */
export const LICENSED = "مرخّص";

/** kPublicVerified (public_profile_page.dart): the publisher's account verified, from their public profile — the last of the
 *  property page's chips, the same chip their profile page draws. */
export const PUBLISHER_VERIFIED = "حساب موثق";

/** PropertyOfferType.extraLicenceBadge: who licensed the extra licence an offer asks for. */
export const EXTRA_LICENCE_BADGE: Readonly<Record<string, string>> = {
  dailyRent: "مرخّص من وزارة السياحة",
  offPlanSale: "مرخّص من وافي",
};

/**
 * kLicenceSpecBadges: the licences a type's questions hold, each one's number written as text, and the badge a viewer
 * reads in the number's place. Keyed by the question, in the Dart's order.
 */
export const LICENCE_SPEC_BADGES: Readonly<Record<string, string>> = {
  buildingPermit: "رخصة بناء",
  industrialLicense: "رخصة صناعية",
  tourismLicense: "مرخّص من وزارة السياحة",
  wellLicense: "رخصة بئر",
  municipalLicense: "رخصة بلدية",
  healthLicense: "ترخيص صحي",
  educationLicense: "ترخيص تعليمي",
};

/**
 * licenceNumberGiven: whether an answer to a licence question holds a number — a digit, Western or Arabic-Indic (or a
 * stored number other than 0). An answer written with none («لا يوجد», «قيد الإصدار») is no licence to badge and no
 * number to hide, so it stays as written.
 */
export function licenceNumberGiven(answer: unknown): boolean {
  return (typeof answer === "number" && answer !== 0) || (typeof answer === "string" && /[0-9٠-٩۰-۹]/.test(answer));
}

/** The extra licence's badge for an offer: its issuer, else «مرخّص». */
export const extraLicenceBadge = (offerType: string | null): string =>
  offerType !== null && Object.hasOwn(EXTRA_LICENCE_BADGE, offerType) ? EXTRA_LICENCE_BADGE[offerType] : LICENSED;
