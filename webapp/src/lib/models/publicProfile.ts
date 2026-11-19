// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PERSON'S PUBLIC PROFILE (S-C1), as the app's public_profile_page.dart draws it: reached THROUGH a thing (a rating's rater, a
// project's owner, an ad's publisher, a chat's other party), never by an account id. The name, the photo, under the name the
// official marks «نفاذ» and «فال» (OfficialBadge: badges, never a number — the server sends none; a6d676a3), the chips of the kind and
// «حساب موثق», the city, «عضو منذ …», and the same ratings card as the account's own, which opens every rating, read only. No contact
// of any kind. A contractor is sent to their contractor page (openContractorPageInPlace). The words are the app's, held to the Dart
// by peoplePages.test.ts.
import type { ProfileDoor, ProfileList, PublicProfile } from "../../../../backend/core/src/profiles.ts";

export type { ProfileDoor, ProfileList, PublicProfile };

/** public_profile_page.dart's words. «موثق عبر النفاذ الوطني» and «مرخّص من فال» are no chips since a6d676a3: the official marks
 *  under the name say them (OfficialBadge's own words, OFFICIAL_MARKS). */
export const PROFILE_WORDS = {
  title: "الملف الشخصي",
  gone: "هذا الملف غير متاح",
  contractor: "مقاول",
  customer: "صاحب مشروع أو عقار",
  verified: "حساب موثق",
} as const;

/** The fact under the chips: since when the account exists ('عضو منذ ${p.joinedAt}'). */
export const memberSince = (joinedAt: string): string => `عضو منذ ${joinedAt}`;

export type ProfileChip = { key: "kind" | "verified"; label: string };

/** The chips row, in the app's order: the kind always, then «حساب موثق» for an account the moderators verified. */
export function profileChips(p: Pick<PublicProfile, "kind" | "verified">): ProfileChip[] {
  const chips: ProfileChip[] = [{ key: "kind", label: p.kind === "contractor" ? PROFILE_WORDS.contractor : PROFILE_WORDS.customer }];
  if (p.verified) chips.push({ key: "verified", label: PROFILE_WORDS.verified });
  return chips;
}

/** The official marks under the name, above the chips, in the app's order (a6d676a3; the owner, 19 Nov 2026): «نفاذ» for an
 *  account verified through النفاذ الوطني, then «فال» for a broker whose FAL is current; none, and the row is not drawn. */
export function profileMarks(p: Pick<PublicProfile, "nafathVerified" | "falVerified">): ("nafath" | "fal")[] {
  const marks: ("nafath" | "fal")[] = [];
  if (p.nafathVerified) marks.push("nafath");
  if (p.falVerified) marks.push("fal");
  return marks;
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

/** An ad's publisher, through the ad (listing_page.dart's _sellerLine, the door `by-listing`; property_page.dart's «المعلن» row,
 *  `by-property`): only while the ad is live, since the door answers live ads alone (0427's profile_subject) — so not on its
 *  owner's own page while it waits, is paused or has ended — and only by the new backend's id (none on a Firestore page). */
export function adPublisherHref(door: "property" | "listing", id: string | null, live: boolean): string | null {
  const key = id?.trim() ?? "";
  return live && key !== "" ? profileHref(door, key) : null;
}

/** The notice of a reply to a rating the reader GAVE (0460, `ratingGiven`): the rated person's ratings, on that rating. */
export const ratingGivenHref = (ratingId: string): string =>
  `${profileRatingsHref("rated", ratingId)}?rating=${encodeURIComponent(ratingId)}`;

/** Where a contractor reached through any door is shown instead: their contractor page (openContractorPageInPlace); null for
 *  a customer, or a contractor with no address. */
export function contractorPageOf(p: Pick<PublicProfile, "kind" | "contractorSlug">): string | null {
  const slug = p.contractorSlug?.trim() ?? "";
  return p.kind === "contractor" && slug !== "" ? `/contractor/${encodeURIComponent(slug)}` : null;
}

/** What the person publishes, in three tabs, in the app's order (public_profile_page.dart's PublicListsSection, S-C2): their live
 *  property ads, their goods listings, their projects. The tabs' words, and what each says when there is nothing in it
 *  (kPublicListTabs, kPublicListEmpty); «تعذر التحميل» and «إعادة المحاولة» for a page that did not come; «عرض المزيد» for the next. */
export const PROFILE_LIST_ORDER: readonly ProfileList[] = ["properties", "listings", "projects"];
export const PROFILE_LISTS = {
  tabs: { properties: "العقارات", listings: "إعلانات السوق", projects: "المشاريع" },
  empty: { properties: "لا توجد عقارات معروضة", listings: "لا توجد إعلانات في السوق", projects: "لا توجد مشاريع منشورة" },
  failed: "تعذر التحميل",
  retry: "إعادة المحاولة",
  more: "عرض المزيد",
} as const satisfies { tabs: Record<ProfileList, string>; empty: Record<ProfileList, string>; [k: string]: unknown };

/** The tab shown first: the kind of thing the profile was reached through (a listing's seller opens on the listings, a project's
 *  customer on the projects), and the property ads otherwise, the app's lead product (firstProfileList). */
export function firstProfileList(door: ProfileDoor): ProfileList {
  return door === "listing" ? "listings" : door === "request" ? "projects" : "properties";
}

/** The tab an address chose (`?list=`), or null for none or one the page does not have: the first tab is shown then. */
export function profileListFrom(v: string | string[] | undefined): ProfileList | null {
  const s = Array.isArray(v) ? v[0] : v;
  return (PROFILE_LIST_ORDER as readonly (string | undefined)[]).includes(s) ? (s as ProfileList) : null;
}

/** A tab of the person's profile: the profile's own address with `?list=`, so a chosen tab is a link the page reads on the server. */
export const profileListHref = (door: ProfileDoor, key: string, list: ProfileList): string =>
  `${profileHref(door, key)}?list=${list}`;
