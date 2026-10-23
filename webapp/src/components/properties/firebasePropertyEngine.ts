// منصة مقاولون — Firebase's property composer: the form's own write, moved word for word (W-2i). The client SDK writes
// the document — the rules are the boundary, as the app's write is governed — at status 'pending' with the review
// machinery absent; an edit resubmits through review; and the review queue's doorbell rings for both.
import { collection, doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { offerInfo, MAX_PROPERTY_IMAGES, PROPERTY_DURATION_DAYS } from "@/lib/generated/propertySchema";
import type { Property } from "@/lib/models/property";
import { placeTagsFor, regionOf } from "@/lib/cities";
import { riyadhStamp } from "@/lib/models/askedService";
import { MODERATOR_PHONES } from "@/lib/auth/moderators";
import { propertySubmitted } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import { uploadPublicImage } from "@/lib/uploadImage";
import type { PropertyEngine, PropertyFields, PropertyOwner, PropertySaveResult } from "./propertyEngine";

/** The form's line for a write the rules refused, and for any other failure. */
export const REFUSED_BY_RULES = "تعذر النشر: تأكد من تسجيل الدخول ومن اكتمال البيانات المطلوبة (ومنها ترخيص الإعلان)";
export const PUBLISH_FAILED = "تعذر النشر، برجاء المحاولة مرة أخرى";

/** The document the form wrote, from its fields, the advertiser's snapshot and, on an edit, the ad it replaces. */
export function propertyDocument(f: PropertyFields, owner: PropertyOwner, existing?: Property) {
  const offerMeta = offerInfo(f.offer);
  const isWanted = offerMeta?.group === "wanted";
  const now = new Date();
  const expires = new Date(
    now.getTime() + PROPERTY_DURATION_DAYS * 24 * 60 * 60 * 1000,
  );
  const licenceExpiryStamp = f.adLicenseExpiry
    ? riyadhStamp(new Date(`${f.adLicenseExpiry}T12:00:00`))
    : "";
  return {
    title: f.title.trim(),
    description: f.description.trim(),
    ownerPhone: owner.phone,
    ownerName: owner.name,
    ownerImageUrl: owner.imageUrl,
    contactPhone: f.contactPhone.trim(),
    advertiserRole: f.role,
    propertyType: f.typeKey,
    offerType: f.offer,
    offerGroup: offerMeta?.group ?? "sale",
    // Both derived from the city, so a listing cannot claim a region its
    // city is not in; `firestore.rules` pins `city in placeTags`.
    region: regionOf(f.city),
    city: f.city,
    // The district rides the same array — one `array-contains` answers
    // region, city and حي, so the finest filter on the board costs exactly
    // what the coarsest one costs and needs no index of its own.
    placeTags: placeTagsFor(f.city, f.district),
    district: f.district.trim(),
    locationUrl: f.locationUrl.trim(),
    // The pin. `null` never reaches Firestore — the rules only check the
    // range when the field exists, and a listing without a pin is allowed.
    ...(f.lat !== null && f.lng !== null ? { lat: f.lat, lng: f.lng } : {}),
    nationalAddress: "",
    area: f.area.trim() ? Number(f.area.trim()) : 0,
    price: f.price.trim() ? Number(f.price.trim()) : 0,
    priceNegotiable: f.negotiable,
    images: isWanted ? [] : f.photos.slice(0, MAX_PROPERTY_IMAGES).map((p) => p.url),
    specs: f.specs,
    adLicenseNumber: isWanted ? "" : f.adLicense.trim(),
    adLicenseExpiry: isWanted ? "" : licenceExpiryStamp,
    falLicenseNumber: f.falLicense.trim(),
    extraLicenseNumber: f.extraLicense.trim(),
    hasDisputes: f.hasDisputes,
    rightsNotes: f.rightsNotes.trim(),
    // An edit keeps its original date — no queue jumping; the run restarts.
    date: existing?.date ?? riyadhStamp(now),
    expiresAt: riyadhStamp(expires),
    status: "pending",
    dealStatus: existing?.dealStatus ?? "available",
    isActive: existing?.isActive ?? true,
    // views / reviewNote / reviewedAt / reviewedBy intentionally NOT
    // written on create: the rules require their absence. On edit the
    // review fields are cleared explicitly below.
  };
}

/** Writes the ad — a new document, or the edited one with its review cleared — and rings the review queue. */
async function save(f: PropertyFields, owner: PropertyOwner | null, existing?: Property): Promise<PropertySaveResult> {
  // The page hands Firebase's composer the advertiser's snapshot always; without one there is no owner to write.
  if (!owner) return { ok: false, message: PUBLISH_FAILED };
  try {
    const data = propertyDocument(f, owner, existing);
    let id: string;
    if (existing) {
      id = existing.id;
      await updateDoc(doc(db, "properties", id), {
        ...data,
        reviewNote: "",
        reviewedAt: "",
        reviewedBy: "",
      });
    } else {
      id = doc(collection(db, "properties")).id;
      await setDoc(doc(db, "properties", id), data);
    }

    // The review queue's doorbell, on an edit as well as a create: the write
    // above puts `status` back to `pending` either way, so an edit IS a
    // resubmission and the app rings for both (`resubmit` in
    // `properties_cubit.dart`). The DECISION on it is announced server-side
    // by `onPropertyDecided`, which is why only this half is here.
    void notifyMany(
      MODERATOR_PHONES,
      propertySubmitted({
        propertyId: id,
        title: f.title.trim(),
        ownerName: owner.name,
        ownerPhone: owner.phone,
      }),
    );
    return { ok: true };
  } catch (e) {
    const code = (e as { code?: string }).code;
    return { ok: false, message: code === "permission-denied" ? REFUSED_BY_RULES : PUBLISH_FAILED };
  }
}

export const firebasePropertyEngine: PropertyEngine = {
  async upload(file) {
    const { url } = await uploadPublicImage(file);
    return { url, uploadId: null };
  },
  publish: (fields, owner) => save(fields, owner),
  resubmit: (existing, fields, owner) => save(fields, owner, existing),
};
