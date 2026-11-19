// منصة مقاولون — the new backend's sponsored-ad composer (W-5b): a photo through the uploads door (U1, a PUT per size,
// U2), an ad through I3 and an edit through I4, drafted as the app's API build drafts them (adDraftToApi in
// sponsored_ads_writes.dart). The moderators are told by the database (0298), so nothing here rings them. A refusal
// reads as the app's sentence for its reason or code, else the composer's own line; nothing here throws but upload.
import type { ApiError } from "@/lib/api/client";
import { postAd, putAd } from "@/lib/api/ads";
import { lookUpTrades } from "@/lib/api/catalogues";
import { contactPhoneE164 } from "@/lib/api/contactPhone";
import { SIGN_IN_MESSAGES, photoMessage } from "@/lib/api/messages";
import { placeIdsFor } from "@/lib/api/placeIds";
import { uploadPhoto } from "@/lib/api/uploads";
import { editSentBack } from "@/lib/models/sendWords";
import { AD_LIMITS } from "@/lib/models/sponsoredAd";
import { ladderPhoto } from "@/lib/photoLadder";
import { UploadRefused } from "@/lib/uploadRefused";
import { PUBLISH_FAILED, type AdFields, type AdFormEngine, type AdSaveResult } from "./adFormEngine";

/** A refusal by the reason it carries, else its code, in kApiMessages' words — else the composer's own line. */
export function adComposerMessage(e: Pick<ApiError, "code" | "reason">): string {
  const key = typeof e.reason === "string" ? e.reason : e.code;
  return Object.hasOwn(SIGN_IN_MESSAGES, key) ? SIGN_IN_MESSAGES[key] : PUBLISH_FAILED;
}

type Drafted = { ok: true; body: Record<string, unknown> } | { ok: false; message: string };

/**
 * The composer's fields as I3's or I4's body (`DRAFT_BODY`), as adDraftToApi drafts them: the kind by its name, the
 * city by the catalogue's id and no district, the advertiser's words as priceText (the database derives the number),
 * the contact number in E.164 or none, the trades by the catalogue's ids, each once, and the gallery — on a new ad
 * every photo as the upload behind it (`uploadIds`: it holds nothing to keep); on an edit one ordered list, each photo
 * by its upload, or kept by its address when the migration carried it over with none (`photos`, H4i). Refused here,
 * before a byte is sent: a new ad's photo with no upload behind it, a contact number no shape of a phone, a city or a
 * trade the catalogue does not know (the pickers' names are the database's, so that is drift), and a catalogue that
 * cannot be read.
 */
export async function draftAdBody(
  f: AdFields, { edit = false, ids = placeIdsFor, trades = lookUpTrades }: { edit?: boolean; ids?: typeof placeIdsFor; trades?: typeof lookUpTrades } = {},
): Promise<Drafted> {
  const photos = f.photos.slice(0, AD_LIMITS.images);
  if (!edit && photos.some((p) => !p.uploadId)) return { ok: false, message: adComposerMessage({ code: "photo_not_uploaded" }) };
  const contact = contactPhoneE164(f.contactPhone);
  if (f.contactPhone.trim() && !contact) return { ok: false, message: adComposerMessage({ code: "invalid_phone" }) };
  const place = await ids(f.location, "");
  if (!place.ok) return { ok: false, message: adComposerMessage({ code: place.code }) };
  if (f.location.trim() && place.cityId === null) return { ok: false, message: adComposerMessage({ code: "unknown_city" }) };
  const found = await trades(f.services.slice(0, AD_LIMITS.services));
  if (!found) return { ok: false, message: PUBLISH_FAILED };
  if (found.unknown > 0) return { ok: false, message: adComposerMessage({ code: "unknown_trade" }) };
  return {
    ok: true,
    body: {
      title: f.title.trim(),
      details: f.details.trim(),
      kind: f.kind,
      contactPhone: contact,
      cityId: place.cityId,
      districtId: null,
      locationUrl: "",
      priceText: f.price.trim(),
      tradeIds: found.ids,
      ...(edit
        ? { photos: photos.map((p) => (p.uploadId ? { uploadId: p.uploadId } : { keep: p.url })) }
        : { uploadIds: photos.map((p) => p.uploadId) }),
    },
  };
}

export const apiAdFormEngine: AdFormEngine = {
  async upload(file) {
    const laddered = await ladderPhoto(file);
    if (!laddered.ok) throw new UploadRefused(photoMessage({ code: laddered.code }));
    const up = await uploadPhoto({ contentType: laddered.contentType, full: laddered.full, rungs: laddered.rungs });
    if (!up.ok) throw new UploadRefused(photoMessage(up.error));
    return { url: up.data.url, uploadId: up.data.id };
  },

  async publish(fields): Promise<AdSaveResult> {
    const drafted = await draftAdBody(fields);
    if (!drafted.ok) return drafted;
    const sent = await postAd(drafted.body);
    return sent.ok ? { ok: true } : { ok: false, message: adComposerMessage(sent.error) };
  },

  async resubmit(existing, fields): Promise<AdSaveResult> {
    const drafted = await draftAdBody(fields, { edit: true });
    if (!drafted.ok) return drafted;
    const sent = await putAd(existing.id, drafted.body);
    if (!sent.ok) return { ok: false, message: adComposerMessage(sent.error) };
    // I4 says the new status: back into review, or — nothing changed — the one it had (sponsored_ads_writes.dart's read of it).
    return editSentBack(sent.data) ? { ok: true } : { ok: true, unchanged: true };
  },
};
