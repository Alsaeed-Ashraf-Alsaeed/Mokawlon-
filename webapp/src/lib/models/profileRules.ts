// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The profile's rules, the app's: its edit sheets (mobile-app/lib/ui/widgets/profile/profile_sheets.dart, `_Limits`,
 * `_priceError`, the name and about-me sheets) and its services page's cap (profile_sub_pages.dart). The site's
 * editor saves every field at once, so each rule is asked of a field only where the app's sheet for it would be:
 * a field left as it was is not refused for what it already held — an account made before a rule existed can still
 * save its city.
 */
import { rejectionReason } from "@/lib/moderation/contentFilter";

/** `_Limits.name`. */
export const PROFILE_NAME_MAX = 60;
/** `_Limits.aboutMe`. */
export const ABOUT_ME_MAX = 600;
/** The about-me sheet's word cap. */
export const ABOUT_ME_MAX_WORDS = 40;
/** `_Limits.price`: the hourly rate's digits. */
export const HOURLY_RATE_MAX = 9;
/** The services page's cap. */
export const PROFILE_TRADES_MAX = 10;

export const PROFILE_RULE_COPY = {
  aboutEmpty: "برجاء ملئ الحقل الخاص بالنبذه الشخصيه",
  aboutWords: "يجب أن لا يتعدي عدد الكلمات 40 كلمه",
  rateEmpty: "الحقل مطلوب",
  rateNotNumber: "أدخل رقماً صحيحاً",
  rateNotPositive: "يجب أن يكون الرقم أكبر من صفر",
  tooManyTrades: "لا يمكن إضافة أكثر من 10 خدمات",
} as const;

/** `_Limits.wordCount`: words as a reader counts them, a newline included. */
export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter((w) => w.length > 0).length;
}

/** `_priceFormatters`: digits and the decimal point, kept as typed. Arabic-Indic digits are the caller's to fold
 *  first (`keepDigits` folds them); this drops whatever else was typed. */
export function rateTyped(raw: string): string {
  return raw.replace(/[^0-9.]/g, "").slice(0, HOURLY_RATE_MAX);
}

/** `_priceError`, word for word. Dart's `double.tryParse` refuses "", "." and "1.2.3", as this does. */
export function rateError(raw: string): string | null {
  const text = raw.trim();
  if (!text) return PROFILE_RULE_COPY.rateEmpty;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(text)) return PROFILE_RULE_COPY.rateNotNumber;
  if (!(Number(text) > 0)) return PROFILE_RULE_COPY.rateNotPositive;
  return null;
}

/** The about-me sheet's checks after the empty one: the word cap, then the filter. */
export function aboutError(raw: string): string | null {
  const text = raw.trim();
  if (!text) return PROFILE_RULE_COPY.aboutEmpty;
  if (wordCount(text) > ABOUT_ME_MAX_WORDS) return PROFILE_RULE_COPY.aboutWords;
  return rejectionReason(text);
}

export interface ProfileFields {
  name: string;
  aboutMe: string;
  hourlyRate: string;
}

/**
 * The first refusal for a save, in the order the app's page lists its rows: the name (the filter; its length is
 * `validateName`'s, asked before this), the about, the rate. `contractor` because the app offers the about and the
 * rate to a contractor only. Each is asked only when changed from `before`: the app's sheets are the only way to
 * change a field, and each asks its own rule on its own save.
 */
export function profileRuleError(now: ProfileFields, before: ProfileFields, contractor: boolean): string | null {
  if (now.name.trim() !== before.name.trim()) {
    const blocked = rejectionReason(now.name.trim());
    if (blocked) return blocked;
  }
  if (!contractor) return null;
  if (now.aboutMe.trim() !== before.aboutMe.trim()) {
    const about = aboutError(now.aboutMe);
    if (about) return about;
  }
  if (now.hourlyRate.trim() !== before.hourlyRate.trim()) {
    const rate = rateError(now.hourlyRate);
    if (rate) return rate;
  }
  return null;
}

/** The services page's cap, said when a trade past it is chosen. */
export function tradesOverCap(chosen: readonly string[]): boolean {
  return new Set(chosen.map((s) => s.trim())).size > PROFILE_TRADES_MAX;
}
