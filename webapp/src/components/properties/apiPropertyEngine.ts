// منصة مقاولون — the new backend's property composer (W-2i), as the app's API build sends an ad
// (mobile-app/lib/data/api/properties_writes.dart, photo_uploads.dart): each photo re-encoded at the app's three sizes
// and put straight to the store (U1, the PUTs, U2), so the original never leaves the browser; the ad drafted as
// propertyDraftToApi drafts it and sent to G7, born pending, or an edit to G8, back into review (W-2j). The database
// tells the moderators itself (0298), so nothing here rings them. A refused ad reads as the app's composer reads it:
// by its reason, else its code, in the app's words, else the composer's own line; a refused photo as every photo path
// reads one (photoMessage).
import { offerInfo, MAX_PROPERTY_IMAGES } from "@/lib/generated/propertySchema";
import type { ApiError } from "@/lib/api/client";
import { contactPhoneE164 } from "@/lib/api/contactPhone";
import { mapsUrlOrEmpty } from "@/lib/api/mapsUrl";
import { SIGN_IN_MESSAGES, photoMessage } from "@/lib/api/messages";
import { placeIdsFor } from "@/lib/api/placeIds";
import { postProperty, putProperty } from "@/lib/api/properties";
import { uploadPhoto } from "@/lib/api/uploads";
import { ladderPhoto } from "@/lib/photoLadder";
import { UploadRefused } from "@/lib/uploadRefused";
import type { PropertyEngine, PropertyFields, PropertySaveResult } from "./propertyEngine";

/** The app's composer's line for a refusal its table does not name (property_form_page.dart). */
export const SEND_FAILED = "تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى";

/**
 * A refusal as the app's composer reads it (properties_cubit.dart's _describeError, property_form_page.dart): by the
 * reason it carries, else its code, in kApiMessages' words — a licence that has lapsed, a type the catalogue does not
 * know, نفاذ — else the composer's own line.
 */
export function composerMessage(e: Pick<ApiError, "code" | "reason">): string {
  const key = typeof e.reason === "string" ? e.reason : e.code;
  if (key === "too_many_pending_properties") return TOO_MANY_PENDING_PROPERTIES;
  return Object.hasOwn(SIGN_IN_MESSAGES, key) ? SIGN_IN_MESSAGES[key] : SEND_FAILED;
}

/**
 * The server's cap of five waiting adverts (0388, core's MAX_PENDING_PROPERTIES), in the sentence the app's composer
 * says before it sends (property_form_page.dart: «لديك ${PropertiesCubit.maxPendingPerUser} إعلانات قيد المراجعة —
 * انتظر اعتمادها قبل إضافة المزيد»), word for word.
 */
export const TOO_MANY_PENDING_PROPERTIES = "لديك 5 إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد";

/**
 * The licence's day as the column holds it, `YYYY-MM-DD`, or null for none (the app's licenceDay): a shape that is
 * not a real day (`2027-13-45`) is none, rather than a date normalised into another.
 */
export function licenceDay(raw: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = new Date(Date.UTC(y, mo - 1, d));
  return day.getUTCFullYear() === y && day.getUTCMonth() === mo - 1 && day.getUTCDate() === d ? m[0] : null;
}

type Drafted = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/**
 * The composer's fields as G7's or G8's body (`DRAFT_BODY`), as propertyDraftToApi drafts them: the type and the offer
 * by their keys, the city and the district by the catalogue's ids, the contact number in E.164 or none, a price of 0
 * as none (unpriced), the licence's day alone, the maps link through the app's own filter, and the gallery — on a new
 * ad every photo as the upload behind it (`uploadIds`: it holds nothing to keep); on an edit one ordered list, each
 * photo by its upload, or kept by its address when the migration carried it over with none (`photos`, H4i; the app's
 * editPhotosToApi). A «مطلوب» ad sends no photo and no licence. Refused here, before a byte is sent: a new ad's photo
 * with no upload behind it, a contact number no shape of a phone, and a city or a district the catalogue does not
 * know (the picker's names are the database's, so that is drift, not a choice to send no place).
 */
export async function draftBody(
  f: PropertyFields, { edit = false, ids = placeIdsFor }: { edit?: boolean; ids?: typeof placeIdsFor } = {},
): Promise<Drafted> {
  const isWanted = offerInfo(f.offer)?.group === "wanted";
  const photos = isWanted ? [] : f.photos.slice(0, MAX_PROPERTY_IMAGES);
  if (!edit && photos.some((p) => !p.uploadId)) return { ok: false, message: composerMessage({ code: "photo_not_uploaded" }) };
  const contact = contactPhoneE164(f.contactPhone);
  if (f.contactPhone.trim() && !contact) return { ok: false, message: composerMessage({ code: "invalid_phone" }) };
  const place = await ids(f.city, f.district);
  if (!place.ok) return { ok: false, message: composerMessage({ code: place.code }) };
  if (place.cityId === null) return { ok: false, message: composerMessage({ code: "unknown_city" }) };
  if (f.district.trim() && place.districtId === null) return { ok: false, message: `اختر حياً من أحياء ${f.city}` };
  const price = f.price.trim() ? Number(f.price.trim()) : 0;
  return {
    ok: true,
    body: {
      title: f.title.trim(),
      description: f.description.trim(),
      propertyType: f.typeKey,
      offerType: f.offer,
      advertiserRole: f.role,
      contactPhone: contact,
      cityId: place.cityId,
      districtId: place.districtId,
      lat: f.lat,
      lng: f.lng,
      locationUrl: mapsUrlOrEmpty(f.locationUrl),
      nationalAddress: "",
      area: f.area.trim() ? Number(f.area.trim()) : 0,
      price: price > 0 ? price : null,
      priceNegotiable: f.negotiable,
      adLicenseNumber: isWanted ? "" : f.adLicense.trim(),
      // REGA's end date since 0484, taken by the server from the check; the field stays for an older server.
      adLicenseExpiry: isWanted ? null : licenceDay(f.adLicenseExpiry),
      adLicenceCheckId: isWanted ? null : f.adLicenceCheckId,
      falLicenseNumber: f.falLicense.trim(),
      extraLicenseNumber: f.extraLicense.trim(),
      hasDisputes: f.hasDisputes,
      rightsNotes: f.rightsNotes.trim(),
      specs: f.specs,
      ...(edit
        ? { photos: photos.map((p) => (p.uploadId ? { uploadId: p.uploadId } : { keep: p.url })) }
        : { uploadIds: photos.map((p) => p.uploadId) }),
    },
  };
}

export const apiPropertyEngine: PropertyEngine = {
  async upload(file) {
    const laddered = await ladderPhoto(file);
    if (!laddered.ok) throw new UploadRefused(photoMessage({ code: laddered.code }));
    const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
    if (!up.ok) throw new UploadRefused(photoMessage(up.error));
    return { url: up.data.url, uploadId: up.data.id };
  },

  async publish(fields): Promise<PropertySaveResult> {
    const drafted = await draftBody(fields);
    if (!drafted.ok) return drafted;
    const sent = await postProperty(drafted.body);
    return sent.ok ? { ok: true } : { ok: false, message: composerMessage(sent.error) };
  },

  async resubmit(existing, fields): Promise<PropertySaveResult> {
    const drafted = await draftBody(fields, { edit: true });
    if (!drafted.ok) return drafted;
    const sent = await putProperty(existing.id, drafted.body);
    return sent.ok ? { ok: true } : { ok: false, message: composerMessage(sent.error) };
  },
};
