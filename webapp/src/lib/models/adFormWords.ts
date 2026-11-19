// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The sponsored-ad form's words and its two small rules, as the app's `sponsored_ad_form_page.dart` has them: the
 * intro box over the first field, each field's label and the line under it, the hints inside the boxes, the live
 * preview's card (`_previewAd`) and the cover picker (`_coverPicker`). Every string is the Dart's, word for word
 * (adFormParity.test.ts reads the Dart for each), and AdForm draws them in the app's order.
 */
import { AD_KIND_LABEL, AD_LIMITS, type AdKind } from "./sponsoredAd";
import { NO_PUBLISHER, type AdCardView } from "./adCard";

/** `_intro()`: what a sponsored ad is and what happens next, above the first field. */
export const AD_INTRO = {
  title: "إعلانك يظهر أعلى الصفحة الرئيسية",
  body: "تتم مراجعة كل إعلان قبل ظهوره في الصفحة الرئيسية.",
} as const;

/** `_label(text, hint)`: each field's caption, and the faint line under it where the app draws one. */
export const AD_FIELD = {
  kind: { label: "نوع الإعلان" },
  title: { label: "عنوان الإعلان", hint: "سطر واحد يوضح ما تعرضه أو تبحث عنه" },
  details: { label: "تفاصيل الإعلان" },
  trades: { label: "التخصصات", hint: `اختياري — حتى ${AD_LIMITS.services} تخصصات` },
  city: { label: "المدينة" },
  price: { label: "السعر أو الميزانية", hint: "اختياري" },
  photos: {
    label: "صور الإعلان",
    // No GIF (the owner, 19 Nov 2026: «no gifs for ads»): photoLadder.ts already refuses one, as the app's uploads do.
    hint: `اختياري — حتى ${AD_LIMITS.images} صور. الصور العريضة (بالعرض) تظهر أفضل في الغلاف`,
  },
  preview: { label: "معاينة الإعلان", hint: "هكذا سيظهر إعلانك في الصفحة الرئيسية" },
} as const;

/** The hints inside the boxes (CustomField's `hint`): the title's follows the kind chosen above it. */
export const AD_PLACEHOLDER = {
  title: {
    offering: "مثال: مقاول تشطيبات — تنفيذ فلل بالرياض",
    seeking: "مثال: مطلوب نجار مسلح لمشروع بجدة",
  } satisfies Record<AdKind, string>,
  details: "اشرح ما تقدمه أو ما تحتاجه، ومدة التنفيذ، وأي شروط…",
  price: "مثال: 5000 أو «حسب الاتفاق»",
  /** The price box's `perText`, drawn at its end. */
  priceUnit: "ريال",
} as const;

/** What the form's two kind tiles say (`SponsoredAdKind.formLabel`): chosen in the first person. */
export const AD_KIND_FORM_LABEL: Record<AdKind, string> = {
  offering: "أقدم خدمة أو منتج",
  seeking: "أبحث عن خدمة أو منتج",
};

/** `_coverPicker()`: shown under the preview once the ad holds more than one photo. */
export const AD_COVER = {
  hint: "اضغط على صورة لجعلها صورة الغلاف",
  badge: "الغلاف",
} as const;

/** `_previewAd()`'s title for an empty headline: a placeholder that reads as one, never a blank strip. */
export const PREVIEW_TITLE = "عنوان الإعلان";

/** The cover picker shows once there is a choice to make (`if (_images.length > 1)`). */
export const coverPickerShown = (photos: readonly unknown[]): boolean => photos.length > 1;

/**
 * A tap on a thumbnail moves that photo to the front, where the banner leads with it; the others keep their order.
 * The cover itself, or an index the list does not hold, changes nothing (the app's tap is off on the cover).
 */
export function promoteCover<T>(photos: readonly T[], index: number): T[] {
  if (index <= 0 || index >= photos.length) return [...photos];
  return [photos[index], ...photos.slice(0, index), ...photos.slice(index + 1)];
}

const given = (s: string): string | null => (s.trim() === "" ? null : s.trim());

/**
 * The home page's card, drawn from what the form holds now (`_previewAd`): the real card, not a lookalike, so the
 * crop, the clamped title and the price are shown as the strip will show them. It is the card the strip draws on
 * either database — Firebase's names the publisher, the new backend's says «أحد المستخدمين» (adCard.ts) — so
 * `publisher` is the name the build's card would print. A new ad has no posting time yet; an edit keeps its own,
 * as its save does.
 */
export function previewCard(
  f: { kind: AdKind; title: string; price: string; location: string; services: readonly string[]; photos: readonly { url: string }[] },
  opts: { publisher: string | null; postedAt: Date | null; href: string },
): AdCardView {
  return {
    href: opts.href,
    title: given(f.title) ?? PREVIEW_TITLE,
    coverImage: f.photos[0]?.url ?? null,
    publisher: opts.publisher?.trim() || NO_PUBLISHER,
    kindLabel: AD_KIND_LABEL[f.kind],
    postedAt: opts.postedAt,
    price: given(f.price),
    place: given(f.location),
    trades: f.services.slice(0, 2),
  };
}
