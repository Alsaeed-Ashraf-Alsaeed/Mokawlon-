// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * A 44px band for a phone's finger over a control drawn shorter (a chip, a tab), its look unchanged: an empty ::before
 * as wide as the control and 44px tall, centred on it (top and bottom at 50% less 22px), which a tap on it lands on the
 * control. The control becomes its positioning context. In a wrapped row 8px apart, a 36px chip's band reaches 4px into
 * the gap each way, so two rows' bands meet and never overlap; a 34px chip's leaves 1px of a 6px gap. V's ui/Chip
 * carries the same band (V14, a8afa6547).
 */
export const TAP_BAND = "relative before:absolute before:inset-x-0 before:inset-y-[calc(50%-1.375rem)] before:content-['']";
