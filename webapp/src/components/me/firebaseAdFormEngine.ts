// منصة مقاولون — Firebase's sponsored-ad composer: the form's own upload, write and doorbell, moved word for word
// (W-5b), with their reasons. The ad's document is set at an id made here, born pending; an edit is merged into the
// stored copy and returned to review; the moderators are rung for both.
import { collection, doc, setDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { uploadPublicImage } from "@/lib/uploadImage";
import { riyadhStamp } from "@/lib/models/askedService";
import { MODERATOR_PHONES } from "@/lib/auth/moderators";
import { sponsoredAdSubmitted } from "@/lib/notifications/events";
import { notifyMany } from "@/lib/notifications/send";
import type { SponsoredAd } from "@/lib/models/sponsoredAd";
import { PUBLISH_FAILED, PUBLISH_REFUSED, type AdFields, type AdFormEngine, type AdOwner, type AdSaveResult } from "./adFormEngine";

async function write(f: AdFields, owner: AdOwner | null, existing: SponsoredAd | null): Promise<AdSaveResult> {
  if (!owner) return { ok: false, message: PUBLISH_REFUSED };
  const { phone, name: publisherName, imageUrl: publisherImageUrl } = owner;
  try {
    // The document id is generated client-side so the write is a `set` on a
    // known path — an `addDoc` would need the collection to be listable, and
    // the id is never meaningful here the way a phone or a date is elsewhere.
    const id = existing?.id ?? doc(collection(db, "sponsoredAds")).id;
    // Riyadh, like every other date in this database — `isLive` reads
    // `expiresAt` back through `parseStamp`, which assumes that clock.
    const now = new Date();
    const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    await setDoc(
      doc(db, "sponsoredAds", id),
      {
        title: f.title.trim(),
        details: f.details.trim(),
        kind: f.kind,
        publisherPhone: phone,
        publisherName,
        publisherImageUrl,
        contactPhone: f.contactPhone.trim(),
        location: f.location,
        services: f.services,
        price: f.price.trim(),
        images: f.photos.map((p) => p.url),
        // Pinned by `serverOwnedOnUpdate` — an edit may not backdate an ad
        // to jump the queue, so the original stamp is carried, not remade.
        date: existing?.date ?? riyadhStamp(now),
        // The run restarts from the decision, not from the first submission:
        // an ad that waited in the queue should not be shorter for it.
        expiresAt: riyadhStamp(expires),
        isActive: true,
        // Pinned. The rules refuse any other value on create, and on an
        // author's update they refuse anything BUT this — the copy a
        // moderator approved is the copy that may run.
        status: "pending",
        // views / reviewNote / reviewedAt / reviewedBy are intentionally not
        // written on create: the rules require their *absence*, not an empty
        // value. A merge leaves whatever the stored ad already carries.
      },
      // Merged on an edit so the view counter and the previous decision are
      // not wiped by a form that never loaded them.
      existing ? { merge: true } : {},
    );

    // The review queue's doorbell. Without it an admin has to *remember* to
    // open the panel, and an ad published on a Friday sits unseen until they
    // do — which, from the author's side, is indistinguishable from a
    // refusal. An admin publishing their own ad is excluded by `notifyMany`,
    // which drops the actor.
    // Rings for a resubmission too, and should: an edited ad is back in the
    // queue and nobody has been told to look at it.
    void notifyMany(
      MODERATOR_PHONES,
      sponsoredAdSubmitted({
        adId: id,
        title: f.title.trim(),
        publisherName,
        publisherPhone: phone,
      }),
    );
    return { ok: true };
  } catch (e) {
    const code = (e as { code?: string }).code ?? "";
    return { ok: false, message: code === "permission-denied" ? PUBLISH_REFUSED : PUBLISH_FAILED };
  }
}

export const firebaseAdFormEngine: AdFormEngine = {
  async upload(file) {
    const { url } = await uploadPublicImage(file);
    return { url, uploadId: null };
  },
  publish: (fields, owner) => write(fields, owner, null),
  resubmit: (existing, fields, owner) => write(fields, owner, existing),
};
