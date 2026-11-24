// منصة مقاولون — the property queue on the new backend (W-12e): what a row shows, what a decision sends to the API's
// G14, and what its answer means. PropertyQueueApi draws these and decides nothing.
//
// The Firebase half (PropertyQueue) is the model: the advertisements waiting, oldest first, each with what an approval
// vouches for on the row — the type and offer, the city and district, the price and the counts, the description, the
// photographs, and the compliance facts: the advertiser and their role, the REGA licence present and unexpired, the
// فال number, a dispute the owner disclosed — approved («اعتماد ونشر») for a run the moderator picks, or refused
// («رفض») with a reason the owner reads, one of the catalogue's or typed; in its words. On the new backend the decision
// tells the owner in the same transaction (G14's 0249), as the Firebase half's trigger does.
import type { ApiResult } from "../api/client";
import { PROPERTY_DURATION_DAYS } from "../generated/propertySchema";
import { ADVERTISER_ROLE_LABEL, cardOfferLabel, formatMetaLine, priceLabel, typeLabel, type AdvertiserRole, type OfferGroup } from "./property";
import { decisionAnswered as answered, decisionNote, type Decided } from "./adminDecision";
import { hasAreaQuestion } from "./propertyAsked";
import { VERIFIED_AD } from "./licenceBadges";
import { savedPinOf, type SavedPin } from "./savedLocation";

/**
 * One row as the page draws it: only what is shown, so nothing else reaches the browser — not the owner's id, the
 * review or the dates. No link to the advertisement's page, as the Firebase half has («فتح الإعلان»): on the new
 * backend that page reads `properties_live`, approved only, so one waiting here would open as «not found».
 */
export interface PropertyRowApi {
  id: string;
  title: string;
  description: string;
  photos: string[];
  typeLabel: string;
  /** null where the row names no offer the catalogue knows, as the card draws no chip for it. */
  offerLabel: string | null;
  city: string | null;
  district: string | null;
  price: string;
  /** The counts and the area, as the card's scan line; "" where the advertisement states none. */
  meta: string;
  advertiser: string;
  /** The number the advertisement publishes for contact, which the review checks is the advertiser's. */
  contactPhone: string | null;
  /** Where the advertisement is (23 Nov 2026: the moderator who approves an advert sees where it is, as the app's queue
   *  opens the advert's page with its saved-location map); null where none was placed. A «مطلوب» is the district it looks
   *  in, titled «الموقع المطلوب»; `mapsUrl` is the link built from the pin (G13's row carries no pasted one). */
  pin: SavedPin | null;
  /** The licence line; null for a «مطلوب», which needs none. */
  licence: { lapsed: true } | { lapsed: false; number: string; until: string } | null;
  fal: string | null;
  /** 0484's mark: a broker's FAL current at REGA (`checks.falVerified`). «فال» beside the advertiser, the badge every viewer
   *  of the advert reads (040b565c2), drawn beside the number here. */
  falVerified: boolean;
  /** What the owner disclosed of a dispute; null where they disclosed none. */
  dispute: string | null;
  /** 0484: what the publisher checks say, for the moderator who decides — نفاذ, the ad licence at REGA, a broker's FAL —
   *  and a FAL-hidden ad's state ({@link propertyQueueChecks}). */
  checks: PropertyQueueCheck[];
}

/** One mark of the moderators' checks line: ✓ checked, ✗ not; `ok` null for a state, which is said as it is. */
export interface PropertyQueueCheck { label: string; ok: boolean | null }

/** What core says of the advertisement and its owner (`LicenceChecks`, 0484). */
interface Checks { adLicenceChecked: boolean; falVerified: boolean; nafathVerified: boolean; falHidden: boolean }

/**
 * The moderators' line of what the publisher checks say (property_queue_api_page.dart's `propertyQueueChecks`, the app's
 * 650525ef): نفاذ always; the ad licence at REGA but on a «مطلوب», which carries none; the FAL of a broker's, not on a
 * «مطلوب»; and «مخفي حتى تجديد رخصة فال» while the FAL's end hides it. Moderators keep reading the numbers beside it.
 */
export function propertyQueueChecks(p: { offerGroup: string; advertiserRole: string; checks: Checks }): PropertyQueueCheck[] {
  const wanted = p.offerGroup === "wanted";
  const out: PropertyQueueCheck[] = [{ label: PROPERTY_QUEUE_COPY.checkNafath, ok: p.checks.nafathVerified }];
  if (!wanted) out.push({ label: PROPERTY_QUEUE_COPY.checkAdLicence, ok: p.checks.adLicenceChecked });
  if (p.advertiserRole === "broker" && !wanted) out.push({ label: PROPERTY_QUEUE_COPY.checkFal, ok: p.checks.falVerified });
  if (p.checks.falHidden) out.push({ label: PROPERTY_QUEUE_COPY.falHidden, ok: null });
  return out;
}

/** One mark as the app's line writes it: «✓ نفاذ», «✗ فال», or the state's words. */
export const queueCheckText = (c: PropertyQueueCheck): string => (c.ok === null ? c.label : `${c.ok ? "✓" : "✗"} ${c.label}`);

const OFFER_GROUPS: readonly OfferGroup[] = ["sale", "rent", "wanted", "other"];
const ROLES: readonly AdvertiserRole[] = ["owner", "broker", "agent"];
const oneOf = <T extends string>(allowed: readonly T[], v: string): T | null =>
  (allowed as readonly string[]).includes(v) ? (v as T) : null;
const given = (s: string | null | undefined): string | null => (s && s.trim() ? s.trim() : null);

/** Core's G13 row, narrowed to the row (`PropertyRowApi`), labelled as the site's cards label core's advertisements. */
export function propertyRow(
  p: {
    id: string; title: string; description: string; propertyType: string; offerType: string; offerGroup: string;
    price: number | null; area: number; rooms: number | null; bedrooms: number | null; bathrooms: number | null;
    floors: number | null; lat: number | null; lng: number | null; contactPhone: string | null; hasDisputes: boolean; rightsNotes: string;
    adLicenseNumber: string; adLicenseExpiry: string | null; licenceLapsed: boolean; advertiserRole: string;
    falLicenseNumber: string; photos: string[]; ownerName: string; checks: Checks;
  },
  place: { city: string | null; district: string | null },
): PropertyRowApi {
  const group = oneOf(OFFER_GROUPS, p.offerGroup);
  const role = oneOf(ROLES, p.advertiserRole);
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    photos: p.photos,
    typeLabel: typeLabel({ propertyType: given(p.propertyType) }),
    offerLabel: cardOfferLabel({ offerType: given(p.offerType), offerGroup: group }),
    city: place.city,
    district: place.district,
    price: priceLabel({ price: p.price }),
    meta: formatMetaLine({
      rooms: p.rooms, bedrooms: p.bedrooms, bathrooms: p.bathrooms, floors: p.floors,
      // The card's scan line, as the app's queue draws its card: no area of a type the form asks none.
      area: p.area > 0 && hasAreaQuestion(p.propertyType) ? p.area : null,
    }),
    advertiser: `${given(p.ownerName) ?? PROPERTY_QUEUE_COPY.noName}${role === null ? "" : ` (${ADVERTISER_ROLE_LABEL[role]})`}`,
    contactPhone: given(p.contactPhone),
    pin: savedPinOf(p.lat, p.lng, group),
    licence: group === "wanted" ? null
      : p.licenceLapsed || p.adLicenseExpiry === null ? { lapsed: true }
      : { lapsed: false, number: p.adLicenseNumber, until: p.adLicenseExpiry },
    fal: given(p.falLicenseNumber),
    falVerified: p.checks.falVerified,
    dispute: p.hasDisputes ? given(p.rightsNotes) ?? PROPERTY_QUEUE_COPY.noDetails : null,
    checks: propertyQueueChecks(p),
  };
}

/**
 * Whether the row's ad licence is live, the rule the advert's page draws its two ad-licence badges on
 * (property_page.dart's `_adLicenceLive`): an offer, not a «مطلوب» (whose row carries no licence), with a number, that
 * the server does not call lapsed (G13's `licenceLapsed`, as the app's queue reader reads it). Since 040b565c2 the review
 * queue's page draws them too (the owner, 21 Nov 2026: «every one who sees the listing should see the badges»): REGA's
 * mark beside the offer's word and beside the number, and «إعلان موثّق».
 */
export function queueAdLicenceLive(row: Pick<PropertyRowApi, "licence">): boolean {
  return row.licence !== null && !row.licence.lapsed && row.licence.number.trim() !== "";
}

/**
 * The chips the advert's page draws in the licences' strip, of what the queue's row carries: «إعلان موثّق» while the ad
 * licence is live. G13's row carries no specs and no extra licence, so neither of their badges (nor «حساب موثق», which
 * is the publisher's profile's): the app's queue page reads the same row.
 */
export function queueLicenceBadges(row: Pick<PropertyRowApi, "licence">): { key: string; label: string }[] {
  return queueAdLicenceLive(row) ? [{ key: "verifiedAd", label: VERIFIED_AD }] : [];
}

/** The runs a moderator can choose: the Firebase half's, its default — the composer's own — in the middle. */
export const RUN_OPTIONS = [7, 14, 30, PROPERTY_DURATION_DAYS, 90, 180] as const;

/** The queue's sentences: the Firebase half's, word for word, and this half's own where that half has none. */
export const PROPERTY_QUEUE_COPY = {
  empty: "لا توجد إعلانات عقارية بانتظار المراجعة",
  approve: "اعتماد ونشر",
  reject: "رفض",
  // MODERATOR-IN-ADVERT (owner, 6 Nov: "when accept or reject show a toast confirmation"): the app's showDoneToast, word
  // for word, drawn where the decided row stood.
  approved: "تم اعتماد الإعلان",
  rejected: "تم رفض الإعلان وإبلاغ صاحبه",
  run: "مدة النشر",
  // The app's refusal dialog's hint (property_queue_api_page.dart's `_ReasonDialog`).
  notePlaceholder: "يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله",
  noteLabel: "سبب الرفض",
  noName: "بدون اسم",
  noDetails: "بدون تفاصيل",
  licenceLapsed: "⚠ ترخيص الإعلان منتهٍ أو غير قابل للقراءة",
  disputePrefix: "⚠ أفصح عن نزاع: ",
  // This half's own: the number the advertisement publishes, where the Firebase half shows the account's.
  contact: "رقم التواصل",
  // This half's own: an advertisement no longer there for G14 to decide — withdrawn — on its 404. One another moderator
  // decided meanwhile is not refused; the door decides it again (adminDecision, W-12 F1).
  gone: "لم يعد هذا الإعلان بانتظار المراجعة",
  // The app's words for a decision that could not be taken (property_queue_api_page.dart's `_decide`): `approve ? … : …`.
  approveFailed: "تعذر اعتماد الإعلان",
  rejectFailed: "تعذر رفض الإعلان",
  checkNafath: "نفاذ",
  checkAdLicence: "ترخيص الإعلان لدى الهيئة",
  checkFal: "فال",
  falHidden: "مخفي حتى تجديد رخصة فال",
} as const;

/** The licence line's words, the Firebase half's. */
export const licenceLine = (l: { number: string; until: string }): string => `الترخيص: ${l.number} حتى ${l.until}`;

/**
 * G14's body: an approval for its run, which G14 counts from the decision; a refusal with its reason, which the owner
 * reads — or none, as the Firebase half sends an empty one, and the owner is then told it was not accepted and may edit
 * it (property_review's own sentence).
 */
export function propertyDecisionBody(
  status: "approved" | "rejected", reason: string, runDays: number,
): { status: "approved"; runDays: number } | { status: "rejected"; note: string | null } {
  return status === "approved" ? { status, runDays } : { status, note: decisionNote(reason) };
}

/** G14's answer (`adminDecision`): not waiting any more on 404 alone; a failure in the app's words for the decision taken. */
export function propertyDecisionAnswered(r: ApiResult<unknown>, status: "approved" | "rejected"): Decided {
  return answered(
    r, { gone: PROPERTY_QUEUE_COPY.gone, failed: { approve: PROPERTY_QUEUE_COPY.approveFailed, reject: PROPERTY_QUEUE_COPY.rejectFailed } },
    status === "approved",
  );
}
