// منصة مقاولون — Firebase's market composer: the form's own write, moved word for word (W-13a). The client SDK writes
// the document — the rules are the boundary, as the app's write is governed — at status 'pending' with the review
// machinery absent; an edit resubmits through review; and the review queue's doorbell rings for both.
import { collection, doc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { LISTING_DURATION_DAYS, offerInfo } from "@/lib/generated/listingSchema";
import { deliveryAvailableFor, type Listing } from "@/lib/models/listing";
import { placeTagsFor, regionOf } from "@/lib/cities";
import { riyadhStamp } from "@/lib/models/askedService";
import { MODERATOR_PHONES } from "@/lib/auth/moderators";
import { listingSubmitted } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import { uploadPublicImage } from "@/lib/uploadImage";
import type { ListingEngine, ListingFields, ListingSaveResult } from "./listingEngine";

/** The form's line for a write the rules refused, and for any other failure. */
export const REFUSED_BY_RULES = "رُفض الحفظ. تأكد من اكتمال الحقول المطلوبة.";
export const SAVE_FAILED = "تعذّر الحفظ، حاول مرة أخرى.";

/** The document the form wrote, from its fields, the seller's number and, on an edit, the listing it replaces. */
export function listingDocument(f: ListingFields, phone: string, existing?: Listing) {
  const offer = offerInfo(f.offerType);
  const isWanted = offer?.group === "wanted";
  const now = new Date();
  const expires = new Date(now.getTime() + LISTING_DURATION_DAYS * 86400000);
  return {
    ownerPhone: phone,
    ownerName: existing?.ownerName ?? "",
    ownerImageUrl: existing?.ownerImageUrl ?? "",
    contactPhone: f.contactPhone.trim(),

    title: f.title.trim(),
    description: f.description.trim(),
    category: f.category,
    offerType: f.offerType,
    offerGroup: offer?.group ?? "sale",
    condition: f.condition,
    brand: f.brand.trim(),
    model: f.model.trim(),

    quantity: Number(f.quantity) || 0,
    unit: f.unit,
    minOrder: Number(f.minOrder) || 0,
    price: Number(f.price) || 0,
    priceUnit: Number(f.price) > 0 ? f.priceUnit : "",
    priceNegotiable: f.priceNegotiable,
    priceText: "",
    vatIncluded: f.vatIncluded,

    region: regionOf(f.city),
    city: f.city,
    district: f.district.trim(),
    // The حي rides the same array as the city and the region, so one
    // `array-contains` answers all three rungs of the marketplace's place
    // filter at the cost of the coarsest one.
    placeTags: placeTagsFor(f.city, f.district),
    locationUrl: "",
    deliveryAvailable: deliveryAvailableFor(f.deliveryScope),
    deliveryScope: f.deliveryScope,

    images: isWanted ? [] : f.photos.map((p) => p.url),
    specs: f.specs,
    date: existing?.date ?? riyadhStamp(now),
    expiresAt: riyadhStamp(expires),
    // Always back to pending. An edit can never keep an approval it was not
    // reviewed under — the rules refuse it otherwise.
    status: "pending" as const,
    dealStatus: existing?.dealStatus ?? ("available" as const),
    isActive: true,
    legacySlug: existing?.legacySlug ?? "",
  };
}

/** Writes the listing — a new document, or the edited one with its review cleared — and rings the review queue. */
async function save(f: ListingFields, phone: string, existing?: Listing): Promise<ListingSaveResult> {
  try {
    const data = listingDocument(f, phone, existing);
    let id: string;
    if (existing) {
      id = existing.id;
      await updateDoc(doc(db, "listings", id), {
        ...data,
        reviewNote: "",
        reviewedAt: "",
        reviewedBy: "",
      });
    } else {
      // `views` and the review fields are absent on purpose: the create rule
      // refuses the write if any of them is present.
      id = doc(collection(db, "listings")).id;
      await setDoc(doc(db, "listings", id), data);
    }

    // Same doorbell, same reason, as the property form: an edit resets
    // `status` to pending, so it re-enters the queue and has to ring. The
    // decision is `onListingDecided`'s to announce.
    void notifyMany(
      MODERATOR_PHONES,
      listingSubmitted({
        listingId: id,
        title: f.title.trim(),
        ownerName: data.ownerName,
        ownerPhone: phone,
      }),
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error && err.message.includes("permission") ? REFUSED_BY_RULES : SAVE_FAILED,
    };
  }
}

export const firebaseListingEngine: ListingEngine = {
  async upload(file) {
    const { url } = await uploadPublicImage(file);
    return { url, uploadId: null };
  },
  publish: (fields, phone) => save(fields, phone),
  resubmit: (existing, fields, phone) => save(fields, phone, existing),
};
