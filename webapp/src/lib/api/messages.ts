// منصة مقاولون — what a person reads when the new backend refuses a sign-in: the APP's sentences, word for
// word (`mobile-app/lib/data/api/api_messages.dart`: kApiMessages, kApiConflictMessages, kApiFieldMessages,
// apiMessage), for the codes the sign-in routes answer. One product, one wording: a person who signs in on the
// phone and then in the browser must not be told two things by the same refusal. messages.test.ts reads the
// Dart and holds every sentence here to it, and the count forms below to its own.
//
// By CODE, never by status: the code is the one thing a client switches on (the API's error model). A
// conflict by its reason; a cooldown says how long, a wrong code how many tries are left, a refused field
// which one. A code this table does not know reads as the generic line, as it does in the app.
import type { ApiError } from "./client";

export const GENERIC_MESSAGE = "حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى";

export const SIGN_IN_MESSAGES: Readonly<Record<string, string>> = {
  // A1, A2 and A3: the code and the new account.
  invalid_phone: "رقم الهاتف غير صحيح",
  cooldown: "برجاء الانتظار قليلا قبل طلب كود جديد",
  daily_limit: "لقد تجاوزت الحد المسموح لطلب الكود اليوم",
  rate_limited: "محاولات كثيرة من هذا الجهاز، برجاء المحاولة لاحقا",
  send_failed: "تعذر إرسال الكود عبر واتساب، برجاء المحاولة لاحقا",
  channel_unavailable: "الرسائل النصية غير متاحة حالياً، اختر واتساب",
  wrong_code: "الكود الذي أدخلته خاطئ",
  expired: "انتهت صلاحية الرمز، اضغط «إعادة إرسال الرمز» للحصول على رمز جديد",
  no_pending_code: "لا يوجد رمز فعال، اضغط «إعادة إرسال الرمز»",
  invalid_code: "الكود الذي أدخلته خاطئ",
  too_many_attempts: "تم تجاوز عدد المحاولات المسموح بها، برجاء طلب كود جديد",
  signup_token_invalid: "انتهت صلاحية التسجيل، برجاء طلب كود جديد",
  account_unavailable: "هذا الحساب غير متاح",
  // The sign-in itself: refresh, and a page that needs one.
  unauthenticated: "سجّل دخولك للمتابعة",
  token_expired: "انتهت الجلسة، سجّل دخولك مرة أخرى",
  token_invalid: "انتهت الجلسة، سجّل دخولك مرة أخرى",
  session_revoked: "تم تسجيل الخروج من هذا الجهاز، سجّل دخولك مرة أخرى",
  // A3's fields, and what any route may answer.
  invalid: "أحد الحقول غير صحيح",
  validation_failed: "أحد الحقول غير صحيح",
  not_configured: "الخدمة غير متاحة حالياً",
  unavailable: "الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا",
  not_found: "العنصر غير موجود",
  // A 429 from a door metered per ACCOUNT, not per device (M2b, a block from an advert: core's BLOCK_BY_CONTENT), where
  // `rate_limited`'s «من هذا الجهاز» would be false. The client's own label, as the app's (kApiMessages); the API sends
  // `rate_limited` for both.
  rate_limited_generic: "محاولات كثيرة، برجاء المحاولة لاحقا",
  internal: "حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى",
  network: "تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت",
  // A photo's upload (U1, the PUTs, U2; W-2d). `upload_daily_limit` is the client's own label for U1's and U2's
  // `daily_limit`, whose sentence above is the sign-in code's; `upload_failed` the client's for a store that refused a
  // PUT or a completion that named no address (`./uploads`), as the app's.
  unsupported_type: "نوع الملف غير مدعوم، اختر صورة",
  upload_too_large: "حجم الملف أكبر من المسموح",
  upload_daily_limit: "وصلت إلى الحد اليومي لرفع الصور، حاول غدًا",
  upload_failed: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى",
  store_unavailable: "رفع الصور غير متاح حالياً، برجاء المحاولة لاحقا",
  // A property ad switched back on with its licence missing or lapsed (the flags route's 422s, W-2f), as the app words
  // each: the number, its date, a date already past, and a broker's فال licence beside the ad's.
  licence_required: "أدخل رقم رخصة الإعلان العقاري (فال) قبل النشر",
  licence_expiry_required: "أدخل تاريخ انتهاء رخصة الإعلان العقاري قبل النشر",
  licence_expired: "انتهت صلاحية رخصة الإعلان",
  run_ended: "انتهت مدة عرض هذا الإعلان، عدّله وأعد إرساله ليُعرض من جديد",
  // A sponsored announcement switched back on over a run that has ended (I5): its way back is «إعادة النشر», not an edit.
  ad_run_ended: "انتهت مدة عرض هذا الإعلان، أعد نشره ليُعرض من جديد",
  fal_licence_required: "الوسيط يحتاج إلى رخصة فال إلى جانب رخصة الإعلان",
  // A new property ad (G7, W-2i), as the app's composer reads each, by the refusal's reason, else its code
  // (properties_cubit.dart's _describeError): a photograph with no upload behind it (refused before sending), fewer
  // than three, more than ten, one twice, one the store never finished; a type, an offer or a city the catalogue does
  // not know, and an offer the type does not take; an advertiser who has to verify through نفاذ first.
  photo_not_uploaded: "إحدى الصور لم تُرفع بعد — أزلها وأضفها من جديد ثم حاول مرة أخرى",
  needs_photos: "يحتاج الإعلان العقاري إلى ثلاث صور على الأقل",
  too_many_photos: "عدد الصور يتجاوز الحد المسموح",
  duplicate_photo: "الصورة نفسها أُضيفت مرتين — أزل إحداهما",
  unknown_photo: "إحدى الصور لم تكتمل، أعد رفعها",
  unknown_type: "نوع العقار غير معروف — اختر نوعاً من القائمة",
  unknown_offer: "نوع العرض غير معروف",
  offer_not_for_type: "نوع العرض لا يناسب نوع العقار المختار",
  unknown_city: "المدينة غير معروفة، اختر مدينة من القائمة",
  nafath_required: "يلزم توثيق الهوية عبر نفاذ لنشر الإعلانات العقارية",
  // A new project (D3, W-2k), as the app's project form reads each, by the refusal's reason, else its code
  // (request_form_page.dart's _failureText): a trade the catalogue does not know, more than it takes, one twice; a type
  // or a scope the catalogue does not know; a budget's top below its floor; and the same project posted in the last day.
  unknown_trade: "إحدى الخدمات غير معروفة في القائمة — اخترها من جديد",
  too_many_trades: "يمكن اختيار ثلاث خدمات كحد أقصى",
  duplicate_trade: "اختيرت الخدمة نفسها مرتين",
  unknown_project_type: "نوع المشروع غير معروف — اختره من القائمة من جديد",
  unknown_scope: "نطاق التعاقد غير معروف — اختره من القائمة من جديد",
  budget_backwards: "الحد الأعلى للميزانية أقل من الحد الأدنى",
  duplicate_request: "لديك مشروع بنفس التفاصيل والخدمات نُشر خلال الأربع والعشرين ساعة الماضية",
  // A new listing or an edit (H4, H5; W-13a), as the app's listing form reads each (kApiMessages over the reason, else
  // the code): a category, an offer or a unit the catalogue does not know or pair, an offer the category does not take,
  // no photograph for anything but «مطلوب», and the eleventh listing waiting for review.
  unknown_category: "الفئة غير معروفة، اختر فئة من القائمة",
  offer_not_for_category: "هذا النوع من العرض لا يناسب هذه الفئة",
  unknown_unit: "وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة",
  needs_a_photo: "أضف صورة واحدة على الأقل",
  too_many_pending: "لديك 10 عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد",
  // An edit's two (G8, W-2j): a photo the form kept by address that the ad no longer holds that way, and one sent by
  // address that has an upload behind it — both «close the form and open it again».
  photo_gone: "إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ",
  photo_has_upload: "تغيّرت الصور منذ فتحت النموذج — أغلقه وافتحه من جديد ثم احفظ",
  // A project closed or reopened (D5, W-2n), as the app's status control reads each: a project in a state that is not
  // open or closed, and one flipped too often in a short while (0301's budget).
  not_toggleable: "لا يمكن فتح المشروع أو إغلاقه إلا وهو منشور أو مغلق",
  toggle_limit: "فتحت هذا المشروع وأغلقته مرات كثيرة خلال وقت قصير — حاول لاحقاً",
  // A project confirmed done (D6, W-2o), as the app's offers read it (kApiMessages over the reason): one not yet hired,
  // and one whose payment plan still holds an unpaid instalment or an unaccepted shape. A block between two accounts.
  not_in_progress: "لا يمكن تأكيد الإنجاز: المشروع ليس قيد التنفيذ الآن — لم يبدأ بعد، أو سُجّل منجزاً",
  plan_unpaid: "ما زالت في خطة الدفع دفعات غير مسددة — يكتمل المشروع عند سداد آخر دفعة",
  plan_unaccepted: "لم يوافق المقاول بعد على خطة الدفع بصيغتها الحالية",
  blocked: "لا يمكن التواصل مع هذا الحساب",
  // A rating of the other party already on record for this project (F4's 409; C2, the contractor's «قيّم العميل»).
  already_reviewed: "سبق أن قيّمت هذا المشروع",
  // A contractor's own quote (D13, D14; W-2s), as the app's offer sheet reads the codes: a staged bid with one milestone
  // twice, or more than twelve — the offer's twelve, which the plan's own words override for a plan (planMessages.ts) —
  // and a quote taken back and filed again too often in a short while (0307's budget).
  duplicate_stage: "تكررت إحدى مراحل العرض — راجع المراحل ثم أرسل مرة أخرى",
  too_many_stages: "يمكن تقسيم العرض إلى 12 مرحلة كحد أقصى",
  withdraw_limit: "سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقاً",
  // A review of a contractor (F1, W-6a), as the app's page reads its refusal (apiMessage over the code): no hire for
  // that job, whatever the reason. Already written is the page's own sentence, not the table's.
  not_hired: "التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة",
  // A hire not yet ended (0389, item 13): both sides rate once the project is done or cancelled.
  job_not_ended: "التقييم متاح بعد انتهاء المشروع أو إلغائه",
  // B4's cap (0237): two hundred projects in a portfolio (PORTFOLIO-site, as the app's add sheet reads it).
  too_many_projects: "بلغت الحد الأقصى لعدد المشاريع في أعمالك السابقة",
};

/** The reasons a `conflict` carries on these routes. */
export const SIGN_IN_CONFLICTS: Readonly<Record<string, string>> = {
  already_registered: "هذا الرقم مستخدم مسبقاً",
  // A3: the terms or the privacy policy the page showed are no longer the published ones (a page left open since the
  // site changed); no account is made.
  legal_changed: "تم تحديث الشروط والأحكام أو سياسة الخصوصية، برجاء تحديث التطبيق أو الصفحة ثم المحاولة مرة أخرى",
  // U2 (a photo's completion; W-2i): the store holds nothing at the key it signed, or not the bytes it signed for.
  nothing_uploaded: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى",
  not_what_was_signed: "تعذر رفع الصورة، برجاء المحاولة مرة أخرى",
  // The customer's offers (W-2o): a hire (D16) on a project no longer taking offers, one hired already, a block, a quote
  // no longer undecided (also D15's and D17's); a round (D15) past the negotiation's limit, an acceptance with no
  // counter to accept, or a counter by the side whose counter is the latest round (0356, PARITY-TURN); a visit (D17)
  // on a quote no longer in play, answered with nothing proposed, or by its proposer.
  not_open: "لم يعد هذا الطلب يستقبل عروضًا",
  already_hired: "سبق أن قبلت عرضًا على هذا الطلب",
  blocked: "لا يمكن التواصل مع هذا الحساب",
  not_pending: "لم يعد هذا العرض قيد المراجعة",
  rounds_full: "بلغ التفاوض على هذا العرض حدّه من الجولات",
  nothing_to_accept: "لا يوجد سعر مقابل لقبوله",
  nothing_to_decline: "لا يوجد سعر مقابل للرد عليه",
  not_your_turn: "لا يمكنك تقديم سعر مقابل قبل رد الطرف الآخر على سعرك الأخير",
  quote_not_live: "لم يعد هذا العرض قائمًا لترتيب معاينة",
  nothing_proposed: "لا يوجد موعد معاينة مقترح للرد عليه",
  own_proposal: "لا يمكنك الرد على موعد اقترحته بنفسك",
  // A contractor's own quote (W-2s): filed (D13) by an account that is no contractor, on the filer's own project, or
  // re-filed after the customer hired on it; taken back (D14) once the customer has decided.
  not_a_contractor: "هذه الخدمة للمقاولين فقط",
  // D3 (NOT-A-CUSTOMER, 0369): a project request posted by a contractor's account; the site offers it the board instead.
  not_a_customer: "طلب المشاريع متاح لحساب صاحب المشروع فقط",
  // A contractor's verification request (P1; VERIFY-API): a document photo already filed once, and the account's
  // cap on documents filed.
  duplicate_document: "سبق إرسال هذه الصورة، أرفقها من جديد ثم أرسل الطلب",
  too_many_documents: "بلغت الحد الأقصى لعدد الوثائق المرسلة. تواصل مع الدعم.",
  // P1 (0359): the account is verified already. A form loaded while the request stood refused reaches it once a
  // verdict lands elsewhere (rev11's FEATURE REVIEW 23, F-1); the card then turns to verified.
  already_verified: "حسابك موثق بالفعل، لا حاجة لإرسال طلب جديد",
  own_project: "لا يمكنك تقديم عرض على مشروعك",
  already_approved: "قبل العميل عرضك، ولا يُعدَّل العرض بعد قبوله",
  not_undecided: "لا يُسحب عرض بعد أن قرّر العميل فيه",
  // One's own account, as a report (O1) or a block (M2) refuses it (W-10a): the app's ModerationMenu says this before it
  // sends, and the site, whose public page knows no visitor, when the API refuses.
  self: "لا يمكنك التعامل مع حسابك",
  // BG (W-11a): an account with no login number to send the deletion code to.
  no_number: "لا يوجد رقم جوال مسجّل لحسابك لنرسل إليه رمز التأكيد. تواصل مع الدعم.",
  // The renewal door (I12, R22-W13-2): an ad already sent for review, or one whose run has not ended, is not renewed.
  not_renewable: "هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد",
  // B4's conflicts (PORTFOLIO-site), as the app's add sheet reads them: a picture that is not the caller's or was never
  // finished, a picture already in the portfolio (0238), and a city the catalogue does not know (the site sends none).
  unknown_photo: "إحدى الصور لم تكتمل، أعد رفعها",
  already_used: "هذه الصورة مضافة مسبقاً إلى أعمالك",
  // H4i's two, as the edit doors answer them (0302; B6, 0368): a kept address the row no longer holds that way, and an
  // uploaded picture's address sent as a keep. The app's conflict table holds both already, word for word.
  photo_gone: "إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ",
  photo_has_upload: "تغيّرت الصور منذ فتحت النموذج — أغلقه وافتحه من جديد ثم احفظ",
  unknown_city: "المدينة غير معروفة، اختر مدينة من القائمة",
  // «إلغاء المشروع» (0390; owner, 9 Nov, items 14 and 16): a cancel of a project not in progress, a delete of a hired
  // project before it is cancelled, and a reopen of a cancelled one — word for word the app's kApiConflictMessages (phone's 3ce3b729).
  not_cancellable: "لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن",
  request_hired: "لا يمكن حذف مشروع قيد التنفيذ. ألغِ المشروع أولًا، ثم احذفه.",
  request_cancelled: "أُلغي هذا المشروع، ولا يمكن إعادة فتحه. يمكنك نشر مشروع جديد.",
  // J5 into a chat that closed when its advert closed (0448; the closed-chats plan, W2): only the two who agreed keep
  // writing. The room says it in its own words, by the advert's kind, and keeps what was typed (`roomClosure`); this is the
  // line for anywhere else the refusal is said, as the app's kApiConflictMessages has it (32e7563d).
  advert_closed: "أُغلقت هذه المحادثة، ولا يمكن إرسال رسائل فيها",
};

/**
 * A refused field (`invalid` with `field`), in the app's words: a name with no letter or digit in it, which A3 (the
 * wall's account) and B2 (PATCH /me) refuse alike, by one rule in core. Any other field reads as `invalid`.
 */
export const SIGN_IN_FIELDS: Readonly<Record<string, string>> = {
  name: "الاسم غير صالح، اكتبه بحروف أو أرقام",
};

/** «برجاء الانتظار …» for the seconds a cooldown has LEFT, in the count's own form (the app's `_secondsLeft`). */
export function secondsLeft(n: number): string {
  if (n <= 1) return "ثانية واحدة";
  if (n === 2) return "ثانيتين";
  if (n <= 10) return `${n} ثوانٍ`;
  return `${n} ثانية`;
}

/** «تبقّت لك …» in the count's own form: none, one, two, three to ten, eleven and more (the app's `_attemptsLeft`). */
export function attemptsLeft(n: number): string {
  if (n <= 0) return "ولم تتبقَّ لك محاولات، اطلب كودًا جديدًا";
  if (n === 1) return "تبقّت لك محاولة واحدة";
  if (n === 2) return "تبقّت لك محاولتان";
  if (n <= 10) return `تبقّت لك ${n} محاولات`;
  return `تبقّت لك ${n} محاولة`;
}

/**
 * The sentence for a refused photo (U1, the PUTs, U2; W-2i): chosen as apiMessage chooses — a conflict by its reason,
 * else the code — but a refusal the table has no sentence for reads as the photo's own line (`upload_failed`'s), not
 * the generic one or a form's. Every photo path says the same thing for the same refusal.
 */
export function photoMessage(e: Pick<ApiError, "code" | "reason">): string {
  if (e.code === "conflict" && e.reason !== undefined && Object.hasOwn(SIGN_IN_CONFLICTS, e.reason)) {
    return SIGN_IN_CONFLICTS[e.reason];
  }
  return Object.hasOwn(SIGN_IN_MESSAGES, e.code) ? SIGN_IN_MESSAGES[e.code] : SIGN_IN_MESSAGES.upload_failed;
}

/** The sentence for a refusal, as the app's apiMessage chooses it. */
export function apiMessage(e: ApiError): string {
  if (e.code === "conflict" && e.reason !== undefined && Object.hasOwn(SIGN_IN_CONFLICTS, e.reason)) {
    return SIGN_IN_CONFLICTS[e.reason];
  }
  if (e.code === "cooldown" && typeof e.retryAfterSeconds === "number") {
    return `برجاء الانتظار ${secondsLeft(e.retryAfterSeconds)} قبل طلب كود جديد`;
  }
  if (e.code === "wrong_code" && typeof e.attemptsRemaining === "number") {
    return `${SIGN_IN_MESSAGES.wrong_code}، ${attemptsLeft(e.attemptsRemaining)}`;
  }
  if (e.code === "invalid" && typeof e.field === "string" && Object.hasOwn(SIGN_IN_FIELDS, e.field)) {
    return SIGN_IN_FIELDS[e.field];
  }
  return Object.hasOwn(SIGN_IN_MESSAGES, e.code) ? SIGN_IN_MESSAGES[e.code] : GENERIC_MESSAGE;
}

/**
 * FIREBASE-SMS (7 Nov): the refusals POST /auth/firebase adds, each read as a line the sign-in already has, as the app
 * reads them (agreed with phone, 7 Nov): a sign-in older than five minutes is an expired code; a token the API cannot
 * take, or one already spent, the generic line. The codes are firebase-token.ts's `FirebaseCheck` and the route's
 * `token_used`; apiMessages.test.ts reads both files and holds each to this table.
 */
export const FIREBASE_DOOR_MESSAGES: Readonly<Record<string, string>> = {
  stale_token: SIGN_IN_MESSAGES.expired,
  invalid_token: GENERIC_MESSAGE,
  token_used: GENERIC_MESSAGE,
};

/** The SMS door's refusal, in words: its own three codes by the table above, every other one A2's, by `apiMessage`. */
export function doorMessage(e: ApiError): string {
  return Object.hasOwn(FIREBASE_DOOR_MESSAGES, e.code) ? FIREBASE_DOOR_MESSAGES[e.code] : apiMessage(e);
}

/**
 * FIREBASE-SMS: Firebase's own refusal codes, on sending the text and on checking its code, by the sentence the person
 * reads — the API's sentences for the same refusals, as the app maps them (phone, 8 Nov): a wrong code, an expired one,
 * too many tries, a number Firebase cannot text, SMS unavailable here (a quota, a disabled provider, an app or key
 * Firebase does not accept, no Firebase config), the network. Anything else is the generic line.
 */
const SMS_CHANNEL_UNAVAILABLE = new Set([
  "auth/quota-exceeded", "auth/operation-not-allowed", "auth/app-not-authorized", "auth/missing-client-identifier",
  "auth/invalid-app-credential", "auth/missing-app-credential", "auth/invalid-api-key",
  // The site's own two: its reCAPTCHA refused, and a build with no Firebase config.
  "auth/captcha-check-failed", "sms/not-configured",
]);
export function smsMessage(code: string | undefined): string {
  switch (code) {
    case "auth/invalid-verification-code": return SIGN_IN_MESSAGES.wrong_code;
    case "auth/code-expired": case "auth/missing-verification-code": return SIGN_IN_MESSAGES.expired;
    case "auth/too-many-requests": return SIGN_IN_MESSAGES.rate_limited;
    case "auth/invalid-phone-number": case "auth/missing-phone-number": return SIGN_IN_MESSAGES.invalid_phone;
    case "auth/network-request-failed": return SIGN_IN_MESSAGES.unavailable;
    default: return code !== undefined && SMS_CHANNEL_UNAVAILABLE.has(code) ? SIGN_IN_MESSAGES.channel_unavailable : GENERIC_MESSAGE;
  }
}
