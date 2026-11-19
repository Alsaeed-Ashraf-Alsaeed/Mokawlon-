// منصة مقاولون — what the property composer asks of the sign-in the build runs (W-2i): to send a photo, to publish a
// new ad, and to resubmit an edited one. Firebase's engine writes the document as the form did; the new backend's
// asks the API. Chosen by propertyChoice.ts.
import type { SpecValue } from "@/components/catalogue/SpecInput";
import type { AdvertiserRole, Property } from "@/lib/models/property";

/**
 * The composer's fields as the form holds them, untrimmed — each engine treats them as its store needs: Firebase's
 * exactly as the form wrote them, the new backend's as the app's API build drafts them.
 */
export interface PropertyFields {
  typeKey: string;
  offer: string;
  city: string;
  district: string;
  locationUrl: string;
  lat: number | null;
  lng: number | null;
  specs: Record<string, SpecValue>;
  price: string;
  negotiable: boolean;
  area: string;
  /** In the form's order: each photo's address, beside the upload behind it on the new backend (null in Firebase's). */
  photos: { url: string; uploadId: string | null }[];
  title: string;
  description: string;
  role: AdvertiserRole;
  contactPhone: string;
  adLicense: string;
  /** The date input's day, `YYYY-MM-DD`, or empty. Since 0484 REGA's end date comes with the check: the form sends ''. */
  adLicenseExpiry: string;
  /**
   * The «تحقق الآن» the send names (0484, the app's adLicenceCheckId): the valid check at الهيئة العامة للعقار for this
   * number, type and city, or null — an edit whose number, type and city are its own keeps the check it holds.
   */
  adLicenceCheckId: string | null;
  falLicense: string;
  extraLicense: string;
  hasDisputes: boolean;
  rightsNotes: string;
}

/** Firebase's snapshot of the advertiser, written into the ad. The new backend knows the advertiser by the sign-in. */
export interface PropertyOwner {
  phone: string;
  name: string;
  imageUrl: string;
}

export type PropertySaveResult = { ok: true } | { ok: false; message: string };

export interface PropertyEngine {
  /**
   * One photo sent: the address it is shown at, and the upload behind it on the new backend. Throws when it does not
   * go up; an `UploadRefused` carries the sentence the picker shows.
   */
  upload(file: File): Promise<{ url: string; uploadId: string | null }>;
  /** A new ad, born pending. `owner` is Firebase's snapshot; the new backend's page hands none. */
  publish(fields: PropertyFields, owner: PropertyOwner | null): Promise<PropertySaveResult>;
  /** The advertiser's own edit, back into review. */
  resubmit(existing: Property, fields: PropertyFields, owner: PropertyOwner | null): Promise<PropertySaveResult>;
}
