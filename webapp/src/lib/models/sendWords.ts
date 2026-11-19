// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * What a form's send says once its save is in. The ✓ face's short line is the site's look (the morphing button's
 * «تم …», V's own examples); the app has no such face — its button simply gives way to the page it returns to.
 */
export const SENT_FACE = {
  /** A new project, goods advert or sponsored ad, sent. */
  sent: "تم الإرسال",
  /** An edit, saved. */
  saved: "تم الحفظ",
} as const;

/** The app's showDoneToast once a NEW one is sent, word for word: the cubit's (a project) or the form's (goods, an ad). */
export const SENT_TOAST = {
  /** user_cubit.dart, uploadAskedService. */
  request: "تم إرسال المشروع للمراجعة، وينشر خلال 24 ساعة",
  /** listing_form_page.dart, _submit. */
  listing: "تم إرسال عرضك للمراجعة",
  /** sponsored_ad_form_page.dart, _submit. */
  advert: "تم إرسال إعلانك للمراجعة",
} as const;

/** The app's message once an EDIT is in, word for word (the cubits' resubmit, R22-W13-1): back into review, or — the edit
 *  changed nothing, so the store kept the status it had (0347) — kept as it was. Each form shows it in its toast
 *  (listing_form_page.dart, sponsored_ad_form_page.dart: `_isEditing && done is …SuccessState ? done.message : …`). */
export const EDIT_TOAST = {
  /** listings_cubit.dart and sponsored_cubit.dart, resubmit's message when the edit went back to review. */
  sentBack: "تم إرسال التعديل للمراجعة",
  /** Each cubit's unchangedEditText: listings_cubit.dart (a goods advert), sponsored_cubit.dart (a sponsored ad). */
  unchanged: {
    listing: "لم يتغيّر شيء في العرض، فبقي كما كان",
    advert: "لم يتغيّر شيء في الإعلان، فبقي كما كان",
  },
} as const;

/** The statuses an edit's answer can name that the app's build knows: ListingStatus and SponsoredAdStatus, the same three. */
const KNOWN_STATUSES: ReadonlySet<string> = new Set(["pending", "approved", "rejected"]);

/**
 * Whether the edit's answer (H5's or I4's `{id, status}`) says it went back to review: the app's
 * `values.asNameMap()[answer['status']] ?? pending` read against pending (listings_writes.dart,
 * sponsored_ads_writes.dart), so a status the build does not know — or none — is sent back, never kept.
 */
export function editSentBack(answer: unknown): boolean {
  const status = answer !== null && typeof answer === "object" ? (answer as { status?: unknown }).status : undefined;
  return typeof status !== "string" || !KNOWN_STATUSES.has(status) || status === "pending";
}

/** An edit's toast, by what its save answered: `unchanged` when the store kept the status it had. */
export function editToast(kind: keyof typeof EDIT_TOAST.unchanged, done: { unchanged?: true }): string {
  return done.unchanged ? EDIT_TOAST.unchanged[kind] : EDIT_TOAST.sentBack;
}

/**
 * The ✓ face once a goods advert's or a sponsored ad's save is in, following what the save did: an edit that changed
 * nothing was sent nowhere — the store kept it as it was, and the toast says so (`editToast`) — so its face is «تم
 * الحفظ»; a new one, and an edit sent back to review, «تم الإرسال».
 */
export function sentFace(existing: boolean, done: { unchanged?: true }): string {
  return existing && done.unchanged ? SENT_FACE.saved : SENT_FACE.sent;
}

/** The line under a form's send, word for word: what sending it agrees to. Only the sponsored-ad form has one
 *  (sponsored_ad_form_page.dart, the Text under its ProfileActionButton; the property form's is C's). */
export const SEND_TERMS = {
  advert: "بإرسال الإعلان فإنك توافق على شروط الاستخدام. الإعلانات المخالفة تُرفض ويتم إيقاف الحساب المتكرر.",
} as const;
