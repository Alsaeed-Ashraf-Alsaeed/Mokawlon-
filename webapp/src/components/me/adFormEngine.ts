// منصة مقاولون — what the sponsored-ad composer asks of the sign-in the build runs (W-5b): to send a photo, to publish
// an ad and to send the publisher's edit back into review. Firebase's engine writes the ad's document; the new
// backend's asks the API. Chosen by adFormChoice.ts.
import type { AdKind, SponsoredAd } from "@/lib/models/sponsoredAd";

/**
 * The composer's fields as the form holds them, untrimmed — each engine treats them as its store needs: Firebase's
 * exactly as the form wrote them, the new backend's as the app's API build drafts them (adDraftToApi).
 */
export interface AdFields {
  kind: AdKind;
  title: string;
  details: string;
  /** The advertiser's own words for the price; the new backend derives the number from them. */
  price: string;
  /** The city's name, as the picker offers it. */
  location: string;
  contactPhone: string;
  /** Trade labels, as the form offers them, at most three. */
  services: string[];
  /** In the form's order: each photo's address, beside the upload behind it on the new backend (null in Firebase's). */
  photos: { url: string; uploadId: string | null }[];
}

/** Firebase's snapshot of the publisher, written into the ad. The new backend knows the publisher by the sign-in. */
export interface AdOwner {
  phone: string;
  name: string;
  imageUrl: string;
}

/** In; an edit's carries `unchanged` when it changed nothing and the store kept the status it had (0347) — the new
 *  backend's alone: on Firebase every edit goes back to review. */
export type AdSaveResult = { ok: true; unchanged?: true } | { ok: false; message: string };

export interface AdFormEngine {
  /**
   * One photo sent: the address it is shown at, and the upload behind it on the new backend. Throws when it does not
   * go up; an `UploadRefused` carries the sentence the form shows.
   */
  upload(file: File): Promise<{ url: string; uploadId: string | null }>;
  /** A new ad, born pending. `owner` is Firebase's snapshot; the new backend's page hands none. */
  publish(fields: AdFields, owner: AdOwner | null): Promise<AdSaveResult>;
  /** The publisher's own edit, back into review — or, when it changed nothing, kept as it was (`unchanged`). */
  resubmit(existing: SponsoredAd, fields: AdFields, owner: AdOwner | null): Promise<AdSaveResult>;
}

/** The composer's lines, as it always drew them: a failure, and a write the store refused. */
/** A send that failed with no reason of its own: the app's `otherwise` (sponsored_ad_form_page.dart's writeFailureText). */
export const PUBLISH_FAILED = "تعذر إرسال الإعلان، برجاء المحاولة مرة أخرى";
export const PUBLISH_REFUSED = "تعذر النشر: تأكد من أنك مسجل الدخول وأن البيانات ضمن الحدود المسموحة";
/** The form's line for a photo that did not go up, when its engine names none. */
export const UPLOAD_FAILED = "تعذر رفع الصورة، برجاء المحاولة مرة أخرى";
