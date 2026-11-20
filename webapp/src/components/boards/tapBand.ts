// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A 44px band through the middle of a target drawn smaller, so a finger's tap lands on it while the target keeps its
 * look (V14's site-wide audit, 20 Nov 2026: every target on a phone answers 44px). The band is the target's own
 * `::before`, so a tap on it is a tap on the target; the target must be `relative`, and nothing it draws may sit in
 * the band above it. Where the look can grow instead, the target takes `max-sm:min-h-11`.
 */
export const TAP_BAND = "before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-['']";
