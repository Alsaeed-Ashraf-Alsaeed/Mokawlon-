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

/**
 * How many of the visitor's own ads wait for review, as the app's form counts them before a send
 * (PropertiesCubit.myPendingCount: «Fed by whatever [mine] holds», `mine.where((p) => p.isAwaitingReview).length`): the
 * pending ones among the owner's list as it was read (core's myProperties, GET /me/properties). One a report's takedown
 * hid is not counted: the server's cap counts only the rows that stand (PROPERTY_PENDING_CAP_SQL, `deleted_at IS NULL`),
 * and the form's check is courtesy, never stricter than the send's.
 */
export function waitingCount(mine: ReadonlyArray<{ status: string; takenDown: boolean }>): number {
  return mine.filter((m) => m.status === "pending" && !m.takenDown).length;
}
