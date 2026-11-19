// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تحقق الآن» on the publisher's licences at الهيئة العامة للعقار (0484; the owner, 18 Nov 2026, first-hand), as the
// app's mobile-app/lib/data/rega/rega_checks.dart asks and words it. The server asks REGA and decides
// (backend/api/src/rega-routes.ts); the site only sends the number and shows the word that comes back. Every answer
// REGA gives is recorded there and tells the person by a notice. REGA down blocks sending (the owner).
import { apiGet, apiPost } from "@/lib/api/client";

/** valid · not_found · expired · city_mismatch · type_mismatch · in_use (valid, but on another advert still standing). */
export const AD_LICENCE_STATUSES = ["valid", "not_found", "expired", "city_mismatch", "type_mismatch", "in_use"] as const;
export type AdLicenceStatus = (typeof AD_LICENCE_STATUSES)[number];

/** The answer for an ad licence; `checkId` is what the advert names when it is sent, `expiresOn` REGA's end date. */
export interface AdLicenceCheck {
  status: AdLicenceStatus;
  checkId: string;
  expiresOn: string | null;
}

/** The signed-in person's FAL (GET /rega/fal): `current` is what «مرخّص من فال» means; `lapsed` hides their broker ads. */
export interface FalView {
  number: string | null;
  current: boolean;
  expiresOn: string | null;
  lapsed: boolean;
}

export const FAL_NONE: FalView = { number: null, current: false, expiresOn: null, lapsed: false };

/** A check that came back, or the code it was refused with (`unavailable` for no connection). */
export type RegaAnswer<T> = { ok: true; value: T } | { ok: false; code: string };

const text = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** AdLicenceCheck.fromJson: an unknown status or an empty id is no answer. */
export function adLicenceCheckFrom(json: unknown): AdLicenceCheck | null {
  if (!json || typeof json !== "object") return null;
  const j = json as Record<string, unknown>;
  const status = j.status;
  if (typeof status !== "string" || !(AD_LICENCE_STATUSES as readonly string[]).includes(status)) return null;
  const checkId = text(j.checkId);
  if (!checkId) return null;
  return { status: status as AdLicenceStatus, checkId, expiresOn: text(j.expiresOn) };
}

/** FalView.fromJson: anything else is no FAL. */
export function falViewFrom(json: unknown): FalView {
  if (!json || typeof json !== "object") return FAL_NONE;
  const j = json as Record<string, unknown>;
  return { number: text(j.number), current: j.current === true, expiresOn: text(j.expiresOn), lapsed: j.lapsed === true };
}

/** The app's `_call`: no connection is `unavailable`, every other refusal its own code. */
const refusal = (status: number, code: string): { ok: false; code: string } =>
  ({ ok: false, code: status === 0 ? "unavailable" : code });

/** POST /rega/ad-licence/check, for the number, type and city id the advert is sent with; `propertyId` on an edit. */
export async function checkAdLicence(
  ask: { number: string; propertyType: string; cityId: number | null; propertyId?: string | null },
  fetcher?: typeof fetch,
): Promise<RegaAnswer<AdLicenceCheck>> {
  const sent = await apiPost<unknown>("/rega/ad-licence/check", {
    number: ask.number, propertyType: ask.propertyType, cityId: ask.cityId,
    ...(ask.propertyId ? { propertyId: ask.propertyId } : {}),
  }, fetcher);
  if (!sent.ok) return refusal(sent.status, sent.error.code);
  const check = adLicenceCheckFrom(sent.data);
  return check ? { ok: true, value: check } : { ok: false, code: "error" };
}

/** GET /rega/fal: the account's own FAL. */
export async function readFal(fetcher?: typeof fetch): Promise<RegaAnswer<FalView>> {
  const got = await apiGet<unknown>("/rega/fal", fetcher);
  return got.ok ? { ok: true, value: falViewFrom(got.data) } : refusal(got.status, got.error.code);
}

/** POST /rega/fal/check: verified · not_found · expired, and the account's FAL after it. */
export async function checkFal(number: string, fetcher?: typeof fetch): Promise<RegaAnswer<{ status: string; fal: FalView }>> {
  const sent = await apiPost<unknown>("/rega/fal/check", { number }, fetcher);
  if (!sent.ok) return refusal(sent.status, sent.error.code);
  const j = (sent.data ?? {}) as Record<string, unknown>;
  if (typeof j.status !== "string" || !["verified", "not_found", "expired"].includes(j.status)) return { ok: false, code: "error" };
  return { ok: true, value: { status: j.status, fal: falViewFrom(j.fal) } };
}

/** A check that could not be made, in the person's words (regaFailureText). */
export function regaFailureText(code: string): string {
  switch (code) {
    case "provider_unavailable": return "منصة الهيئة العامة للعقار لا تستجيب الآن — حاول بعد قليل. لا يمكن إرسال الإعلان قبل التحقق";
    case "not_configured": return "التحقق من التراخيص غير متاح حاليًا — لا يمكن إرسال الإعلان قبل التحقق";
    case "too_many_attempts": return "تحققت مرات كثيرة خلال وقت قصير — حاول بعد ساعة";
    case "unavailable": return "تعذر الاتصال. تحقق من الإنترنت ثم حاول مرة أخرى";
    default: return "تعذر التحقق الآن، حاول مرة أخرى";
  }
}

/** An ad licence answer that is not valid, or a refusal of the check itself (adLicenceAnswerText). */
export function adLicenceAnswerText(code: string): string {
  switch (code) {
    case "not_found": return "لم نجد هذا الترخيص لدى الهيئة العامة للعقار — تأكد من الرقم";
    case "expired": return "ترخيص الإعلان منتهي لدى الهيئة العامة للعقار — جدّده ثم تحقق مرة أخرى";
    case "city_mismatch": return "مدينة الترخيص لدى الهيئة لا تطابق مدينة العقار";
    case "type_mismatch": return "نوع العقار في الترخيص لا يطابق نوع العقار في الإعلان";
    case "in_use": return "هذا الترخيص مستخدم في إعلان آخر";
    default: return regaFailureText(code);
  }
}

/** A FAL answer that is not verified, or a refusal of the check itself (falAnswerText). */
export function falAnswerText(code: string): string {
  switch (code) {
    case "not_found": return "لم نجد رخصة فال بهذا الرقم لدى الهيئة العامة للعقار — تأكد من الرقم";
    case "expired": return "رخصة فال منتهية لدى الهيئة العامة للعقار — جدّدها ثم تحقق مرة أخرى";
    default: return regaFailureText(code);
  }
}

/** The words the form and the FAL card draw (property_form_page.dart, fal_check_card.dart), word for word. */
export const REGA_WORDS = {
  check: "تحقق الآن",
  checking: "جارٍ التحقق لدى الهيئة العامة للعقار…",
  unchecked: "لم يتم التحقق بعد",
  adFirst: "أدخل رقم ترخيص الإعلان أولًا",
  adOk: "تم التحقق لدى الهيئة العامة للعقار",
  adUnchecked: "تحقق من ترخيص الإعلان لدى الهيئة العامة للعقار — اضغط «تحقق الآن»",
  falUnchecked: "وثّق رخصة فال لدى الهيئة العامة للعقار — اضغط «تحقق الآن» في بطاقة رخصة فال",
  falTitle: "رخصة فال للوساطة العقارية",
  falLede: "تُطلب مرة واحدة لحسابك وتُتحقق لدى الهيئة العامة للعقار",
  falReading: "جارٍ قراءة رخصة فال…",
  falRetry: "أعد المحاولة",
  falFirst: "أدخل رقم رخصة فال أولًا",
  falOk: "رخصة فال موثّقة لدى الهيئة العامة للعقار",
  falLapsed: "انتهت رخصة فال — إعلاناتك كوسيط مخفية حتى تجددها لدى الهيئة ثم تتحقق منها هنا",
  adLabelHint: "إلزامي نظامًا لكل إعلان — يصدر مجانًا من منصة الهيئة العامة للعقار، ونتحقق منه لدى الهيئة. يظهر رقم الترخيص على إعلانك",
} as const;

/** «تم التحقق …», with REGA's end day when the check carried one (_adOkText). */
export function adOkText(expiresOn: string | null | undefined): string {
  const day = (expiresOn ?? "").length >= 10 ? (expiresOn as string).slice(0, 10) : "";
  return day ? `${REGA_WORDS.adOk} — ينتهي الترخيص في ${day}` : REGA_WORDS.adOk;
}

/** The FAL card's ✓ line, with its end (fal_check_card.dart). */
export function falOkText(expiresOn: string | null): string {
  return expiresOn === null ? REGA_WORDS.falOk : `${REGA_WORDS.falOk} — تنتهي في ${expiresOn}`;
}

/** How long a kept valid check stands: the server's window for a check at send (rega_ad_check_fits, 0484; kAdCheckKeptFor). */
export const AD_CHECK_KEPT_FOR_MS = 24 * 60 * 60 * 1000;

/** What a check is for: the number, the type and the city the advert is sent with (`_adKey`). Change one, the ✓ goes. */
export function adCheckKey(number: string, typeKey: string, city: string): string {
  return `${number.trim()}|${typeKey}|${city.trim()}`;
}
