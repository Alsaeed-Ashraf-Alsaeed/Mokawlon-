// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE (S-C1), as the app's public_profile_page.dart draws it: reached THROUGH a thing (a rating's rater, a
// project's owner, an ad's publisher, a chat's other party), never by an account id. The name, the photo, the kind, the two
// verifications and «مرخّص من فال» (a badge, never a number: the server sends none), the city, «عضو منذ …», and the same ratings card
// as the account's own, which opens every rating, read only. No contact of any kind. A contractor is sent to their contractor page
// (openContractorPageInPlace). The words are the app's, held to the Dart by publicProfile.test.ts.
import type { ProfileDoor, PublicProfile } from "../../../../backend/core/src/profiles.ts";

export type { ProfileDoor, PublicProfile };

/** public_profile_page.dart's words, and kFalLicensed (ui/widgets/properties/property_card.dart). */
export const PROFILE_WORDS = {
  title: "الملف الشخصي",
  gone: "هذا الملف غير متاح",
  contractor: "مقاول",
  customer: "صاحب مشروع أو عقار",
  verified: "حساب موثق",
  nafath: "موثق عبر النفاذ الوطني",
  fal: "مرخّص من فال",
} as const;

/** The fact under the chips: since when the account exists ('عضو منذ ${p.joinedAt}'). */
export const memberSince = (joinedAt: string): string => `عضو منذ ${joinedAt}`;

export type ProfileChip = { key: "kind" | "verified" | "nafath" | "fal"; label: string };

/** The chips under the name, in the app's order: the kind always, then each verification the person holds. */
export function profileChips(p: Pick<PublicProfile, "kind" | "verified" | "nafathVerified" | "falVerified">): ProfileChip[] {
  const chips: ProfileChip[] = [{ key: "kind", label: p.kind === "contractor" ? PROFILE_WORDS.contractor : PROFILE_WORDS.customer }];
  if (p.verified) chips.push({ key: "verified", label: PROFILE_WORDS.verified });
  if (p.nafathVerified) chips.push({ key: "nafath", label: PROFILE_WORDS.nafath });
  if (p.falVerified) chips.push({ key: "fal", label: PROFILE_WORDS.fal });
  return chips;
}

/** The longest key the API's route takes (profile-routes.ts PARAMS: 1 to 200); a longer one names nobody. */
export const PROFILE_KEY_MAX = 200;
export const profileKeyOk = (key: string): boolean => key.length >= 1 && key.length <= PROFILE_KEY_MAX;

/** A person's profile through a door: `/people/by-<door>/<key>`, the API's own segment. */
export const profileHref = (door: ProfileDoor, key: string): string => `/people/by-${door}/${encodeURIComponent(key)}`;

/** Every rating the person received, read only: where the profile's card goes. */
export const profileRatingsHref = (door: ProfileDoor, key: string): string => `${profileHref(door, key)}/ratings`;

/** A rating's rater, through the rating (ratings_page.dart's onRaterTap: the door `by-review`). */
export const raterProfileHref = (ratingId: string): string => profileHref("review", ratingId);

/** A project's owner, through the project (full_asked_service_page.dart: «صاحب المشروع · عرض الملف», the door `by-request`). */
export const projectOwnerHref = (requestId: string): string => profileHref("request", requestId);

/** The notice of a reply to a rating the reader GAVE (0460, `ratingGiven`): the rated person's ratings, on that rating. */
export const ratingGivenHref = (ratingId: string): string =>
  `${profileRatingsHref("rated", ratingId)}?rating=${encodeURIComponent(ratingId)}`;

/** Where a contractor reached through any door is shown instead: their contractor page (openContractorPageInPlace); null for
 *  a customer, or a contractor with no address. */
export function contractorPageOf(p: Pick<PublicProfile, "kind" | "contractorSlug">): string | null {
  const slug = p.contractorSlug?.trim() ?? "";
  return p.kind === "contractor" && slug !== "" ? `/contractor/${encodeURIComponent(slug)}` : null;
}
