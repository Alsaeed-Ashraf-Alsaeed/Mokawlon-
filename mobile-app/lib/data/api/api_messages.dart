// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';

/// What a person reads when the API says no — BY CODE, never by status: the
/// code is the only thing a client switches on (the API's error model), and a
/// screen that mapped every 409 to one sentence would throw away the named
/// refusals three phases of the migration built. Reasons on a `conflict`
/// carry their own sentence. A code this table does not know reads as the
/// generic line, and the test that pins this table fails on it — a new code
/// on the wire is a new sentence here, not a silent fallback.
const Map<String, String> kApiMessages = <String, String>{
  // A1/A2/A3 — signing in.
  'invalid_phone': 'رقم الهاتف غير صحيح',
  'cooldown': 'برجاء الانتظار قليلا قبل طلب كود جديد',
  'daily_limit': 'لقد تجاوزت الحد المسموح لطلب الكود اليوم',
  'rate_limited': 'محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا',
  'send_failed': 'تعذر إرسال الكود عبر واتساب، برجاء المحاولة لاحقا',
  'channel_unavailable': 'الرسائل النصية غير متاحة حالياً، اختر واتساب',
  'wrong_code': 'الكود الذي أدخلته خاطئ',
  'expired': 'انتهت صلاحية الرمز، اضغط «إعادة إرسال الرمز» للحصول على رمز جديد',
  'no_pending_code': 'لا يوجد رمز فعال، اضغط «إعادة إرسال الرمز»',
  'invalid_code': 'الكود الذي أدخلته خاطئ',
  'too_many_attempts': 'تم تجاوز عدد المحاولات المسموح بها، برجاء طلب كود جديد',
  'signup_token_invalid': 'انتهت صلاحية التسجيل، برجاء طلب كود جديد',
  'account_unavailable': 'هذا الحساب غير متاح',
  // The session.
  'unauthenticated': 'سجّل دخولك للمتابعة',
  'token_expired': 'انتهت الجلسة، سجّل دخولك مرة أخرى',
  'token_invalid': 'انتهت الجلسة، سجّل دخولك مرة أخرى',
  'session_revoked': 'تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى',
  // The profile (B2/B3).
  'invalid': 'أحد الحقول غير صحيح',
  // The listing door (H4/H5), by name.
  'unknown_category': 'الفئة غير معروفة، اختر فئة من القائمة',
  'unknown_offer': 'نوع العرض غير معروف',
  'offer_not_for_category': 'هذا النوع من العرض لا يناسب هذه الفئة',
  'unknown_unit': 'وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة',
  'unknown_city': 'المدينة غير معروفة، اختر مدينة من القائمة',
  'unknown_photo': 'إحدى الصور لم تكتمل، أعد رفعها',
  'needs_a_photo': 'أضف صورة واحدة على الأقل',
  'too_many_photos': 'عدد الصور يتجاوز الحد المسموح',
  'licence_expired': 'انتهت صلاحية رخصة الإعلان',
  'nafath_required': 'يلزم توثيق الهوية عبر نفاذ لنشر الإعلانات العقارية',
  'not_hired': 'التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة',
  'already_reviewed': 'سبق أن قيّمت هذا المشروع',
  'blocked': 'لا يمكن التواصل مع هذا الحساب',
  'validation_failed': 'أحد الحقول غير صحيح',
  'bad_cursor': 'تعذر تحميل المزيد، أعد فتح الصفحة',
  'not_found': 'العنصر غير موجود',
  'forbidden': 'غير مسموح',
  'rate_limited_generic': 'محاولات كثيرة، برجاء المحاولة لاحقا',
  'unavailable': 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا',
  'not_configured': 'الخدمة غير متاحة حالياً',
  'internal': 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى',
  'network': 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت',
};

/// The reasons a `conflict` carries, each its own sentence.
const Map<String, String> kApiConflictMessages = <String, String>{
  'already_registered': 'هذا الرقم مستخدم مسبقاً',
  'not_a_contractor': 'هذه الخدمة للمقاولين فقط',
  'self': 'لا يمكنك التعامل مع حسابك',
  'unknown_category': 'الفئة غير معروفة، اختر فئة من القائمة',
  'unknown_offer': 'نوع العرض غير معروف',
  'offer_not_for_category': 'هذا النوع من العرض لا يناسب هذه الفئة',
  'unknown_unit': 'وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة',
  'unknown_city': 'المدينة غير معروفة، اختر مدينة من القائمة',
  'unknown_photo': 'إحدى الصور لم تكتمل، أعد رفعها',
};

const String kApiGenericMessage = 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى';

/// The sentence for a refusal: a `conflict` by its reason, else by code; a
/// cooldown says how long. Never by status.
String apiMessage(ApiException e) {
  if (e.code == 'conflict' && e.reason != null && kApiConflictMessages.containsKey(e.reason)) {
    return kApiConflictMessages[e.reason]!;
  }
  if (e.code == 'cooldown' && e.retryAfterSeconds != null) {
    return 'برجاء الانتظار ${e.retryAfterSeconds} ثانية قبل طلب كود جديد';
  }
  return kApiMessages[e.code] ?? kApiGenericMessage;
}
