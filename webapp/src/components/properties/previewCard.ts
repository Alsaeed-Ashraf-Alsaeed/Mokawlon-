// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The composer's preview, «معاينة الإعلان — هكذا سيظهر إعلانك في قسم العقارات» (property_form_page.dart's `_preview()`,
// at the last step, after the disputes): the board's own card of the draft as it stands. Pure, so a test reaches it.
import { parseStamp } from "@/lib/models/askedService";
import { roomCountsOf } from "@/lib/models/property";
import type { PropertyCardView } from "@/lib/models/propertyCard";
import { offerInfo } from "@/lib/generated/propertySchema";

/** The section's title and the line beside it, the app's `_label('معاينة الإعلان', 'هكذا سيظهر إعلانك في قسم العقارات')`. */
export const PREVIEW_WORDS = {
  title: "معاينة الإعلان",
  hint: "هكذا سيظهر إعلانك في قسم العقارات",
  /** The card's title while the draft has none: the app's `'عنوان الإعلان'`. */
  untitled: "عنوان الإعلان",
} as const;

/** What the preview reads of the form. */
export interface PreviewDraft {
  title: string;
  typeKey: string;
  offer: string;
  /** The place's names, as the form holds them. */
  city: string;
  district: string;
  /** As typed: digits, or nothing for «على السوم». */
  price: string;
  area: string;
  images: readonly string[];
  specs: Readonly<Record<string, unknown>>;
  /**
   * The ad licence as the send would carry it: `checked` is the app's `_adLicenceOk` (the edited ad's own check stands,
   * or a fresh «تحقق الآن» fits the number, type and city: licenceState's `adOk`); `expiry` is the fitting check's date,
   * else the edited ad's own (`_adCheckFits ? _adCheck.expiresOn : existing.adLicenseExpiry`).
   */
  licence: { checked: boolean; number: string; expiry: string };
}

/** A number as `num.tryParse(text.trim()) ?? 0` reads it: anything else is nothing. */
const amount = (text: string): number => {
  const t = text.trim();
  const n = t === "" ? 0 : Number(t);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Whether the licence has lapsed as the card reads it (`isLicenceExpiredAt`): a wanted ad's never, none given always, a bare
 * `YYYY-MM-DD` at the start of that day in Riyadh (the API's shape, a check's `expiresOn`), an instant at that instant.
 */
export function previewLicenceLapsed(expiry: string, wanted: boolean, now: number): boolean {
  if (wanted) return false;
  const e = expiry.trim();
  if (e === "") return true;
  const at = /^\d{4}-\d{2}-\d{2}$/.test(e) ? Date.parse(`${e}T00:00:00+03:00`) : (parseStamp(e)?.getTime() ?? Number.NaN);
  return !Number.isFinite(at) || at <= now;
}

/**
 * The draft as the board's card draws it, field for field as `_preview()` builds its `Property`: the title, else «عنوان
 * الإعلان»; the type, else a flat; the offer, else a sale; the first photo; the place; the price and the area as typed
 * (none is «على السوم»); the rooms from the specs. The ad licence's number — and with it the card's «إعلان موثّق · ترخيص …»
 * — only once checked at REGA (G9: a typed number is not a licence yet), and, as the card reads any ad's, only while live.
 * No FAL on a card. The link goes to the board, «قسم العقارات», and the preview never follows it (it is drawn inert).
 */
export function previewCardOf(d: PreviewDraft, now = Date.now()): PropertyCardView {
  const propertyType = d.typeKey || "apartment";
  const offerType = d.offer || "sale";
  const offerGroup = offerInfo(offerType)?.group ?? null;
  const price = amount(d.price);
  const area = amount(d.area);
  const counts = roomCountsOf({ propertyType, specs: d.specs as Record<string, unknown>, area });
  const number = d.licence.checked ? d.licence.number.trim() : "";
  const expiry = d.licence.checked ? d.licence.expiry : "";
  const shown = number !== "" && !previewLicenceLapsed(expiry, offerGroup === "wanted", now);
  return {
    href: "/properties",
    title: d.title.trim() || PREVIEW_WORDS.untitled,
    coverImage: d.images[0] ?? null,
    propertyType,
    offerType,
    offerGroup,
    dealStatus: "available",
    city: d.city.trim() || null,
    district: d.district.trim() || null,
    price: price > 0 ? price : null,
    rooms: counts.rooms,
    bedrooms: counts.bedrooms,
    bathrooms: counts.bathrooms,
    floors: counts.floors,
    area: counts.area,
    adLicenseNumber: shown ? number : null,
  };
}
