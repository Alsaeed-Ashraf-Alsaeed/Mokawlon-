// منصة مقاولون — the new backend's market composer (W-13a), as the app's API build sends a listing
// (mobile-app/lib/data/api/listings_writes.dart, photo_uploads.dart): each photo re-encoded at the app's three sizes and
// put straight to the store (U1, the PUTs, U2), so the original never leaves the browser; the listing drafted as
// listingDraftToApi drafts it and sent to H4, born pending, or an edit to H5, back into review. The database tells the
// moderators itself (0298), so nothing here rings them. A refused listing reads as the app's form reads it: by its
// reason, else its code, in the app's words, else the form's own line; a refused photo as every photo path reads one
// (photoMessage).
import { MAX_LISTING_IMAGES, offerInfo } from "@/lib/generated/listingSchema";
import type { Listing, ListingCondition } from "@/lib/models/listing";
import type { ApiError } from "@/lib/api/client";
import { contactPhoneE164 } from "@/lib/api/contactPhone";
import { postListing, putListing } from "@/lib/api/listings";
import { SIGN_IN_MESSAGES, photoMessage } from "@/lib/api/messages";
import { placeIdsFor } from "@/lib/api/placeIds";
import { uploadPhoto } from "@/lib/api/uploads";
import { editSentBack } from "@/lib/models/sendWords";
import { ladderPhoto } from "@/lib/photoLadder";
import { UploadRefused } from "@/lib/uploadRefused";
import type { ListingEngine, ListingFields, ListingSaveResult } from "./listingEngine";

/** The app's form's line for a refusal its table does not name (listing_form_page.dart). */
export const SEND_FAILED = "تعذر إرسال العرض، برجاء المحاولة مرة أخرى";

/**
 * A refusal as the app's form reads it (listing_form_page.dart over listings_cubit.dart's _describeError): by the
 * reason it carries, else its code, in kApiMessages' words — a category or a unit the catalogue does not pair, no
 * photograph, the eleventh listing waiting — else the form's own line.
 */
export function composerMessage(e: Pick<ApiError, "code" | "reason">): string {
  const key = typeof e.reason === "string" ? e.reason : e.code;
  return Object.hasOwn(SIGN_IN_MESSAGES, key) ? SIGN_IN_MESSAGES[key] : SEND_FAILED;
}

/** The site's condition as the API's enum names it: the app's Dart cannot name a value `new`, so the enum says `isNew`. */
const CONDITION: Record<Exclude<ListingCondition, "">, string> = {
  new: "isNew", likeNew: "likeNew", used: "used", refurbished: "refurbished", scrap: "scrap",
};

type Drafted = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/**
 * The composer's fields as H4's or H5's body (`DRAFT_BODY`), as listingDraftToApi drafts them: the category and the
 * offer by their keys, the condition, the price's unit and the delivery by the enums' names or none for unstated, the
 * unit by its key (the catalogue's labels are the keys), a price of 0 as none (unpriced) and no unit to be per, the
 * city and the district by the catalogue's ids, the contact number in E.164, and the gallery — on a new listing every
 * photo as the upload behind it (`uploadIds`); on an edit one ordered list, each photo by its upload, or kept by its
 * address when the migration carried it over with none (`photos`, H4i). An edit keeps the listing's free-text price and
 * its maps link, which this form never writes (the app's `existing?.priceText`, `existing?.locationUrl`). A «مطلوب»
 * listing sends no photo. Refused here, before a byte is sent: a new listing's photo with no upload behind it, a contact
 * number no shape of a phone, and a city or a district the catalogue does not know (the picker's names are the
 * database's, so that is drift, not a choice to send no place).
 */
export async function draftListingBody(
  f: ListingFields, { existing, ids = placeIdsFor }: { existing?: Listing; ids?: typeof placeIdsFor } = {},
): Promise<Drafted> {
  const edit = existing !== undefined;
  const isWanted = offerInfo(f.offerType)?.group === "wanted";
  const photos = isWanted ? [] : f.photos.slice(0, MAX_LISTING_IMAGES);
  if (!edit && photos.some((p) => !p.uploadId)) return { ok: false, message: composerMessage({ code: "photo_not_uploaded" }) };
  const contact = contactPhoneE164(f.contactPhone);
  if (f.contactPhone.trim() && !contact) return { ok: false, message: composerMessage({ code: "invalid_phone" }) };
  const place = await ids(f.city, f.district);
  if (!place.ok) return { ok: false, message: composerMessage({ code: place.code }) };
  if (place.cityId === null) return { ok: false, message: composerMessage({ code: "unknown_city" }) };
  if (f.district.trim() && place.districtId === null) return { ok: false, message: `اختر حياً من أحياء ${f.city}` };
  const price = Number(f.price) || 0;
  return {
    ok: true,
    body: {
      title: f.title.trim(),
      description: f.description.trim(),
      categoryKey: f.category,
      offerType: f.offerType,
      contactPhone: contact,
      condition: f.condition ? CONDITION[f.condition] : null,
      brand: f.brand.trim(),
      model: f.model.trim(),
      quantity: Number(f.quantity) || 0,
      unitKey: f.unit.trim() || null,
      unitRaw: null,
      minOrder: Number(f.minOrder) || 0,
      price: price > 0 ? price : null,
      priceUnit: price > 0 && f.priceUnit ? f.priceUnit : null,
      priceNegotiable: f.priceNegotiable,
      priceText: (existing?.priceText ?? "").trim(),
      vatIncluded: f.vatIncluded,
      cityId: place.cityId,
      districtId: place.districtId,
      locationUrl: (existing?.locationUrl ?? "").trim(),
      deliveryScope: f.deliveryScope || null,
      specs: f.specs,
      ...(edit
        ? { photos: photos.map((p) => (p.uploadId ? { uploadId: p.uploadId } : { keep: p.url })) }
        : { uploadIds: photos.map((p) => p.uploadId) }),
    },
  };
}

export const apiListingEngine: ListingEngine = {
  async upload(file) {
    const laddered = await ladderPhoto(file);
    if (!laddered.ok) throw new UploadRefused(photoMessage({ code: laddered.code }));
    const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
    if (!up.ok) throw new UploadRefused(photoMessage(up.error));
    return { url: up.data.url, uploadId: up.data.id };
  },

  async publish(fields): Promise<ListingSaveResult> {
    const drafted = await draftListingBody(fields);
    if (!drafted.ok) return drafted;
    const sent = await postListing(drafted.body);
    return sent.ok ? { ok: true } : { ok: false, message: composerMessage(sent.error) };
  },

  async resubmit(existing, fields): Promise<ListingSaveResult> {
    const drafted = await draftListingBody(fields, { existing });
    if (!drafted.ok) return drafted;
    const sent = await putListing(existing.id, drafted.body);
    if (!sent.ok) return { ok: false, message: composerMessage(sent.error) };
    // H5 says the new status: back into review, or — nothing changed — the one it had (listings_writes.dart's read of it).
    return editSentBack(sent.data) ? { ok: true } : { ok: true, unchanged: true };
  },
};
