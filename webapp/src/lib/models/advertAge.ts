// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The line under an advert that says how old it is — the app's `advertAgeLine` (mobile-app/lib/data/advert_age.dart,
// ADVERT-AGE, the owner, 6 Nov 2026), word for word: «نُشر منذ …» only of an approved advert, «أُرسل منذ …» of one
// sent and not approved, «بانتظار المراجعة» while it waits. listingPageLook.test.ts holds the words to the Dart.

export function advertAgeLine({ approved, pending, ago, fallback }: {
  approved: boolean;
  pending: boolean;
  /** The relative time of its date (`arabicRelativeTime`), null when it has none. */
  ago: string | null;
  fallback: string;
}): string {
  if (ago === null) return pending ? "بانتظار المراجعة" : fallback;
  if (approved) return `نُشر ${ago}`;
  if (pending) return `بانتظار المراجعة — أُرسل ${ago}`;
  return `أُرسل ${ago}`;
}
