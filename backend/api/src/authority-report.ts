// منصة مقاولون — legal issue 8: the report REGA asked for, from one lookup (migration 0560), with the ID number opened.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// REGA's advertising rules, 2026, Art. 8(10): when the Authority asks about an advertisement or an advertiser, the platform
// hands over what it holds within two working days. The owner, 8 Dec 2026, first-hand: «good do it» (the owner handles the
// requests; a command only the owner runs on the server; the ID number included, for the Authority's request only). The
// procedure is docs/REGA_INFORMATION_REQUESTS.md.
//
// It reads, on stdin, what `authority_lookup()` answered (the owner role runs it: backend/staging/box.sh authority-lookup),
// opens each sealed ID number with this server's NID_ENC_KEY, and prints the report in Arabic. It runs no SQL and holds
// no database connection: the lookup and its log are the database's (0560). The key never leaves the API's container.
//
//   … | NID_ENC_KEY=<the API's key> node src/authority-report.ts > request.txt
//
// A seal the key cannot open says so; it never prints a wrong number. No key: the report is still printed, every ID says
// it could not be opened, and the exit code is 1.

import { NAFATH_AAD } from './nafath-routes.ts';
import { openSecret, readKek } from './totp.ts';

type Json = Record<string, unknown>;

const OUTCOME: Record<string, string> = {
  valid: 'صالح', not_found: 'غير موجود لدى الهيئة', expired: 'منتهي', city_mismatch: 'المدينة لا تطابق',
  type_mismatch: 'نوع العقار لا يطابق', not_holder: 'صادر لشخص آخر', unavailable: 'الهيئة لم تُجب',
};
const KIND: Record<string, string> = { ad: 'ترخيص إعلان', fal: 'رخصة فال' };
const LOOKED_UP_BY: Record<string, string> = {
  phone: 'رقم جوال', ad_licence: 'رقم ترخيص إعلان', fal: 'رقم رخصة فال', ad: 'إعلان (رابطه أو معرّفه)', account: 'معرّف حساب',
};
const ROLE: Record<string, string> = { owner: 'مالك', broker: 'وسيط عقاري', agent: 'وكيل عن المالك' };
const STATUS: Record<string, string> = { pending: 'بانتظار المراجعة', approved: 'مقبول', rejected: 'مرفوض' };

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : v === null || v === undefined ? null : String(v));
const or = (v: unknown, none = '—'): string => str(v) ?? none;
/** A timestamp as Riyadh's clock reads it, `YYYY-MM-DD HH:MM`; a date as it is. */
function when(v: unknown): string {
  const s = str(v);
  if (s === null) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return s;
  return new Date(t + 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
}
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.filter((x): x is Json => typeof x === 'object' && x !== null) : []);

/** The national ID: opened, or why it cannot be. */
function nationalId(account: Json, key: Buffer | null): string {
  const nafath = account.nafath as Json | null | undefined;
  if (!nafath) return 'لم يوثّق هويته عبر النفاذ الوطني';
  const sealed = str(nafath.national_id_sealed);
  if (sealed === null) return 'غير محفوظ لدينا (محفوظ كبصمة للتحقق فقط)';
  if (key === null) return 'تعذّر فتحه: مفتاح الخادم (NID_ENC_KEY) غير مضبوط';
  const id = openSecret(key, NAFATH_AAD(String(account.id)), Buffer.from(sealed, 'base64'));
  return id ?? 'تعذّر فتحه بهذا المفتاح';
}

function accountLines(a: Json, n: number, key: Buffer | null): string[] {
  const nafath = a.nafath as Json | null | undefined;
  const fal = (a.fal ?? {}) as Json;
  const state = str(a.deleted_at) ? `محذوف منذ ${when(a.deleted_at)}`
    : str(a.suspended_at) ? `موقوف منذ ${when(a.suspended_at)}${str(a.suspended_until) ? ` حتى ${when(a.suspended_until)}` : ''}`
      : 'نشط';
  const out = [
    `━━ الحساب ${n} ━━`,
    `الاسم في الحساب: ${or(a.name)}`,
    `الاسم كما أعاده النفاذ الوطني: ${nafath ? or(nafath.full_name_ar) : '—'}`,
    `رقم الهوية الوطنية / الإقامة: ${nationalId(a, key)}`,
    `تاريخ التوثيق بالنفاذ الوطني: ${nafath ? when(nafath.asserted_at) : '—'}`,
    `رقم الجوال: ${or(a.phone)}`,
    `رقم الجوال السابق: ${or(a.previous_phone)}`,
    // 0578: every number the account left, newest first, with when it stopped being the account's.
    `أرقام الجوال السابقة كلها: ${list(a.earlier_phones).map((h) => `${or(h.phone)} (حتى ${when(h.until)})`).join('، ') || 'لا توجد'}`,
    `تاريخ التسجيل: ${when(a.joined_at)}`,
    `حالة الحساب: ${state}`,
    `رخصة فال: ${str(fal.number) ? `${fal.number}، تحققنا منها في ${when(fal.verified_at)}، تنتهي ${when(fal.expires_on)}${str(fal.lapsed_at) ? `، انتهت في ${when(fal.lapsed_at)}` : ''}` : 'لا توجد'}`,
    `معرّف الحساب لدينا: ${or(a.id)}`,
  ];
  const ads = list(a.properties);
  out.push('', `الإعلانات العقارية (${ads.length}${a.properties_more === true ? '، وهناك أكثر: هذه أحدث 200' : ''}):`);
  if (ads.length === 0) out.push('  لا توجد');
  ads.forEach((p, i) => {
    const unit = str(p.price_unit_label);
    out.push(
      `  ${i + 1}. ${or(p.title)}`,
      `     النوع: ${or(p.property_type_label ?? p.property_type)}، العرض: ${or(p.offer_type_label ?? p.offer_type)}، المدينة: ${or(p.city)}، الحي: ${or(p.district)}`,
      `     السعر: ${or(p.price)}${unit ? ` ${unit}` : ''}، المساحة: ${str(p.area) ? `${p.area} م²` : '—'}`,
      `     رقم ترخيص الإعلان: ${or(p.ad_license_number)} (ينتهي ${when(p.ad_license_expiry)})، رخصة فال على الإعلان: ${or(p.fal_license_number)}`,
      `     صفة المعلن: ${or(ROLE[String(p.advertiser_role)] ?? p.advertiser_role)}، جوال التواصل في الإعلان: ${or(p.contact_phone)}`,
      `     المراجعة: ${or(STATUS[String(p.status)] ?? p.status)}، ${p.is_active === true ? 'ظاهر' : 'غير ظاهر'}، نُشر: ${when(p.posted_at)}، ينتهي: ${when(p.expires_at)}${str(p.deleted_at) ? `، حُذف: ${when(p.deleted_at)}` : ''}`,
      `     الرابط: ${or(p.slug)} — المعرّف: ${or(p.id)}`,
      `     الوصف: ${or(p.description)}`,
    );
  });
  const checks = list(a.rega_checks);
  out.push('', `التحقق من التراخيص لدى الهيئة (${checks.length}${a.rega_checks_more === true ? '، وهناك أكثر: هذه أحدث 200' : ''}):`);
  if (checks.length === 0) out.push('  لا يوجد');
  for (const c of checks) {
    out.push(`  - ${when(c.checked_at)}: ${or(KIND[String(c.kind)] ?? c.kind)} ${or(c.number)}: ${or(OUTCOME[String(c.outcome)] ?? c.outcome)}${str(c.expires_on) ? ` (ينتهي ${when(c.expires_on)})` : ''}`);
  }
  return out;
}

/** The report, from what `authority_lookup()` answered. `key`: NID_ENC_KEY, or null when this server has none. */
export function authorityReport(record: Json, key: Buffer | null): string {
  const accounts = list(record.accounts);
  const lines = [
    'طلب الهيئة العامة للعقار — بيانات معلن',
    `مرجع الطلب: ${or(record.reference)}`,
    `أعدّه: ${or(record.handled_by)}`,
    `البحث بـ: ${or(LOOKED_UP_BY[String(record.looked_up_by)] ?? record.looked_up_by)}: ${or(record.looked_up)}`,
    `وقت البحث: ${when(record.looked_at)} (بتوقيت الرياض)`,
    `عدد الحسابات: ${accounts.length}${record.accounts_more === true ? '، وهناك أكثر: هذه أحدث 20' : ''}`,
  ];
  if (accounts.length === 0) lines.push('', 'لم نجد أي حساب بهذا البحث.');
  accounts.forEach((a, i) => lines.push('', ...accountLines(a, i + 1, key)));
  return `${lines.join('\n')}\n`;
}

if (import.meta.main) {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  let record: unknown;
  try { record = JSON.parse(raw); } catch { record = null; }
  if (typeof record !== 'object' || record === null || !Array.isArray((record as Json).accounts)) {
    console.error('nothing to report: stdin is not what authority_lookup() answers');
    process.exit(2);
  }
  const key = readKek(process.env.NID_ENC_KEY);
  process.stdout.write(authorityReport(record as Json, key));
  if (key === null) { console.error('NID_ENC_KEY is not set here: every ID number reads «could not be opened»'); process.exitCode = 1; }
}
