// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * The server's cap of five waiting adverts (0388, core's MAX_PENDING_PROPERTIES), and the sentence the app's composer
 * says before anything else on a send (property_form_page.dart's PropertyFormPageCap: «لديك
 * ${PropertiesCubit.maxPendingPerUser} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد»), word for word. Its own
 * module, so the form says it without loading the engine that sends.
 */
export const MAX_PENDING_PROPERTIES = 5;

export const TOO_MANY_PENDING_PROPERTIES = `لديك ${MAX_PENDING_PROPERTIES} إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد`;
