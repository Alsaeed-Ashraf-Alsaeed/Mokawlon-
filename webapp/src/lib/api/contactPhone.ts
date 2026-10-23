// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * The number a buyer dials, as the new backend's columns hold it: `+` and 6–15 digits (W-2i). The app's
 * contactPhoneE164 (mobile-app/lib/data/api/listings_writes.dart), rule for rule: it takes what an advertiser types —
 * Arabic-Indic digits, spaces, dashes, brackets, a local `05…`, a `00966…`, a bare `5…`, a `966…` — and answers null
 * for anything that is not a phone, so the caller refuses it by name rather than sending it to a 400.
 */
export function contactPhoneE164(raw: string): string | null {
  const arabicIndic = "٠١٢٣٤٥٦٧٨٩";
  let s = [...raw.trim()]
    .map((c) => {
      const i = arabicIndic.indexOf(c);
      return i >= 0 ? String(i) : c;
    })
    .join("")
    .replace(/[\s\-()]/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (/^05\d{8}$/.test(s)) s = `+966${s.slice(1)}`;
  else if (/^5\d{8}$/.test(s)) s = `+966${s}`;
  else if (/^966\d{9}$/.test(s)) s = `+${s}`;
  return /^\+[0-9]{6,15}$/.test(s) ? s : null;
}
