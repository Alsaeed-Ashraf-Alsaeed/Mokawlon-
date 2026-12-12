// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'api_client.dart';
import 'package:real_state/data/arabic_count.dart';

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
  'channel_unavailable': 'الرسائل النصية غير متاحة حاليًا، اختر واتساب',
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
  // The price is per an hour, day, week, month, six months or year on an offer that is not a hire (pathwalk F42, owner 25 Nov 2026): a conflict
  // reason, in both tables. Reworded by goods B12a (the owner, 9 Dec 2026: «2-reword and you pick the best»): the old sentence offered «الإجمالي»,
  // which no mode has since the contract, and named four of the six periods.
  'price_unit_not_for_offer': 'السعر بالساعة أو باليوم أو بالأسبوع أو بالشهر أو لستة أشهر أو بالسنة للإيجار فقط. للبيع أو الشراء اكتب سعر الوحدة الواحدة',
  // The goods door's mode rules (goods plan B1b, owner GO 25 Nov 2026): conflict reasons, so in BOTH tables, word for word. A rental is priced by
  // a period and by nothing else; `rent_period_required` is not `period_required`, which is the offer sheet's own 422 and says another thing, and
  // it is also what a rent priced by anything that is not a period earns (not `price_unit_not_for_offer`, which is pathwalk's, above).
  'rent_period_required': 'اختر مدة الإيجار',
  'rent_has_no_quantity': 'الإيجار لا يحتاج كمية ولا وحدة',
  'min_order_above_quantity': 'أقل كمية للطلب أكبر من الكمية المتوفرة',
  // The contract's four (goods B12a, 0574; the owner, 9 Dec 2026: «2-reword and you pick the best»): a sale and a wish to buy are counted in a
  // unit of the list, have a quantity, are priced per one unit, and a wish to buy has no lowest order. Conflict reasons, so in BOTH tables, word
  // for word. The form asks each of them first, so this build never meets one: they answer an older build, or a client that is not the app.
  'unit_required': 'اختر وحدة القياس من القائمة، فبها تُحسب الكمية والسعر',
  'quantity_required': 'اكتب الكمية المتوفرة أو المطلوبة رقمًا أكبر من صفر',
  'wish_has_no_lowest_order': 'إعلان «مطلوب للشراء» لا يحمل «أقل كمية للطلب»، فاتركها فارغة واكتب الكمية المطلوبة فقط',
  'unit_price_required': 'اكتب سعر الوحدة الواحدة بالريال، لا سعر الكمية كلها',
  // A unit of the list AND the seller's own words beside it (goods E18): a good holds one or the other, so the door names it where the
  // table's CHECK answered 500. The form sends no words of its own, so this build never meets it either.
  'unit_words_beside_unit': 'اختر وحدة القياس من القائمة فقط، ولا تكتب وحدة أخرى بجانبها',
  // B10 PT1c-d (goods/partial plan §2.6, §2.7): a good sold in parts that deals emptied waits for a new quantity from «تعديل» before
  // «متاح» or «محجوز» (`409 conflict`, reason `restate_quantity`), and an edit saved after a deal took some is refused rather than
  // written over it (`409 conflict`, reason `taken_since`, field `quantity`). Conflict reasons, so in BOTH tables, word for word.
  'restate_quantity': 'بيعت الكمية كلها. لعرض الإعلان من جديد اكتب الكمية المتوفرة الآن من «تعديل»',
  'taken_since': 'تغيّرت الكمية المتوفرة أثناء تعديلك، راجعها ثم احفظ',
  // goods B10, the wanted half (0568; the owner, 9 Dec 2026): a wanted post its supplier met through the chat never reopens and is not
  // edited (`409 conflict`, reason `wish_met`), and an open one closes only through the chat (`chat_only`). Conflict reasons, so in
  // BOTH tables, word for word. A «مطلوب» property's flags door answers the same two since 0570, in the same words.
  'wish_met': 'تمت تلبية هذا الطلب ولا يُفتح من جديد. إن احتجت المزيد فانشر طلبًا جديدًا.',
  'chat_only': 'يُغلق الطلب من المحادثة مع من لبّاه.',
  // Goods E1 (goods DECISIONS R72 (lead), plan §10b, 4 Dec 2026): the words an old listing carried («٥٠٠٠», «من ٥٠٠ إلى ١٠٠٠») describe another price than the one sent, so the
  // server refuses the write by name instead of answering 500 (`409 conflict`, reason `price_text_disagrees`, field `price`). A conflict reason, so
  // in BOTH tables, word for word. The form clears the old words itself when it empties the price, so this build never sends such a pair: the sentence is
  // for a direct caller or the site; it asks them to write the price again.
  'price_text_disagrees': 'نص السعر القديم لا يطابق السعر المكتوب، أعد كتابة السعر ثم حاول مرة أخرى',
  // Goods E6S (owner R61, 3 Dec 2026): a write that put a fraction in a whole-number question of a good or a project is refused by name
  // (400, a top-level code with the question's `field` and no `reason`: a CODE, so in this table only, never in kApiConflictMessages).
  // No app build sends a fresh fraction (the box refuses it first), so this is for a stored one sent again on an edit, and for the site; one fixed
  // sentence, because `apiMessage` has no catalogue to name the question's label with. The box's own phrase is «رقمًا صحيحًا بلا كسور».
  'spec_not_whole': 'أحد الحقول الرقمية يقبل رقمًا صحيحًا بلا كسور، راجع الأرقام ثم حاول مرة أخرى',
  'unknown_city': 'المدينة غير معروفة، اختر مدينة من القائمة',
  'unknown_photo': 'إحدى الصور لم تكتمل، أعد رفعها',
  'needs_a_photo': 'أضف صورة واحدة على الأقل',
  'unknown_trade': 'إحدى الخدمات غير معروفة في القائمة — اخترها من جديد',
  // 0575 (legal issue 19, the owner, 11 Dec 2026: «delete it yes»): a trade the app no longer offers («عامل»), sent by an older
  // build; this build leaves it out of what it sends. And a project type it no longer offers («توفير عمالة»), below.
  'trade_retired': 'إحدى الخدمات لم تعد متاحة في التطبيق — احذفها واختر غيرها من القائمة',
  'too_many_trades': 'يمكن اختيار ثلاث خدمات كحد أقصى',
  'duplicate_trade': 'اختيرت الخدمة نفسها مرتين',
  'too_many_photos': 'عدد الصور يتجاوز الحد المسموح',
  // B4's cap (0237): two hundred projects in a portfolio.
  'too_many_projects': 'بلغت الحد الأقصى لعدد المشاريع في أعمالك السابقة',
  // A project's own refusals (D3/D4, H4g-2). `duplicate_request` is the one no other board
  // has: the same customer, the same trades, the same words, within a day.
  'unknown_project_type': 'نوع المشروع غير معروف — اختره من القائمة من جديد',
  'project_type_retired': 'هذا النوع من المشاريع لم يعد متاحًا في التطبيق — اختر نوعًا آخر من القائمة',
  'unknown_scope': 'نطاق التعاقد غير معروف — اختره من القائمة من جديد',
  'budget_backwards': 'الحد الأعلى للميزانية أقل من الحد الأدنى',
  'duplicate_request': 'لديك مشروع بنفس التفاصيل والخدمات نُشر خلال الأربع والعشرين ساعة الماضية',
  'duplicate_photo': 'الصورة نفسها أُضيفت مرتين — أزل إحداهما',
  // An edit that KEEPS a photograph the migration carried over, by its address (H4i, 0302). Both
  // are conflict reasons, so each is in kApiConflictMessages too, word for word: the pages read
  // this table by reason, apiMessage() reads that one for a 409. Both mean the form was built from
  // a gallery that has changed since — and the remedy is the same: open it again.
  'photo_gone': 'إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ',
  'photo_has_upload': 'تغيّرت الصور منذ فتحت النموذج — أغلقه وافتحه من جديد ثم احفظ',
  // A project's lifecycle (D5, D6; H4h-3), by the reason the conflict carries.
  'not_toggleable': 'لا يمكن فتح المشروع أو إغلاقه إلا وهو منشور أو مغلق',
  // The customer's cancel of a hired project (0390; owner, 9 Nov, items 14 and 16): three conflict
  // reasons, so each is in kApiConflictMessages too, word for word, as the site's request engine
  // says them. The pages read their refusal by reason through writeFailureText, which reads this
  // table: without them a delete of a hired project said the page's «تعذر» and not «ألغِ المشروع أولًا».
  'not_cancellable': 'لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن',
  'request_hired': 'لا يمكن حذف مشروع قيد التنفيذ. ألغِ المشروع أولًا، ثم احذفه.',
  'request_cancelled': 'أُلغي هذا المشروع، ولا يمكن إعادة فتحه. يمكنك نشر مشروع جديد.',
  // Not in progress is two states, and the commoner one on a hired project is the later: it was
  // already finished (by both, through the close request). «لم يبدأ تنفيذه بعد» said the earlier
  // of a finished project (rev22, API-ONLY O-5); the page reads the project again.
  'not_in_progress': 'لا يمكن تأكيد الإنجاز: المشروع ليس قيد التنفيذ الآن — لم يبدأ بعد، أو سُجّل منجزًا',
  // The payment plan's two refusals (plan_unpaid, plan_unaccepted) went with the plan's doors (0544; the owner,
  // 27 Nov 2026: «the payemnt plan remove it»): the API answers neither any more.
  // 0491 (A-a, the owner, 19 Nov 2026): while the contractor can answer, the customer does not finish
  // the project alone — it closes when both agree, and the close request is sent from the card. Only a
  // card drawn before the contractor came back (a suspension lifted), or a build before A-a, reaches it.
  'close_by_both': 'يُغلق المشروع بموافقة المقاول: أرسل له طلب الإغلاق أولًا',
  // E-a (the owner, 19 Nov 2026): D4 refuses an edit of a project in progress, completed or cancelled.
  // The app hides «تعديل» then (ownerMayEdit); only a form opened before the hire and sent after it
  // reaches this.
  'edit_hired': 'لا يمكن تعديل المشروع بعد قبول أحد العروض',
  // 0511 (the owner, 23 Nov 2026: «a user can't edit a project unless a moderator took it down»): D4 refuses an edit of any
  // project a moderator has not refused or taken down — open, closed by hand, waiting for its first review. A conflict
  // reason, so it is in kApiConflictMessages too, word for word (the pages read it by reason through writeFailureText). The
  // app hides «تعديل» then (ownerMayEdit); only a form opened before the project was approved, an old build, or a stale
  // page reaches this, and the page reads the project again.
  'edit_locked': 'لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره',
  // The replacement budget (0511 request_replace): four an hour and twelve a day per customer — a 429 by its own name. The page
  // waits, and never reads again on a 429.
  'replace_limit': 'أعدت إرسال المشروع مرات كثيرة. حاول مرة أخرى بعد قليل',
  // A staged bid's milestones (H5-1a, 0303): one milestone twice, or more than twelve.
  'duplicate_stage': 'تكررت إحدى مراحل العرض — راجع المراحل ثم أرسل مرة أخرى',
  'too_many_stages': 'يمكن تقسيم العرض إلى 12 مرحلة كحد أقصى',
  // A price talk's own (0489; the owner, 18 Nov 2026: «they have to attach a message with it»): D15's 422s. A new price
  // comes with a message and a number, and every message is at most 280 characters (code points), refused rather than cut.
  'note_required': 'اكتب رسالة مع السعر',
  'price_required': 'اكتب السعر الذي تقترحه',
  'note_too_long': 'الرسالة أطول من 280 حرفًا',
  // 0513 (offrw B4a, the owner, 23 Nov 2026: the offer is sent once and its edit is in the offer card only). «حدد السعر»'s own 422: a price SET
  // for an offer sent with none, in words that say so (`price_required` above says «تقترحه»: a price proposed in the talk).
  'set_price_required': 'اكتب السعر الذي تحدده لهذا العرض',
  // «تحديث التفاصيل»'s 422s: the message is ten to five hundred code points (the one limit of the offer's message at every door), and every
  // milestone has a name (the parts' is `line_unnamed`, below). The plan's §6.10 sentences.
  'message_short': 'اكتب رسالة أوضح للعميل',
  'message_long': 'الرسالة أطول من 500 حرف',
  'stage_unnamed': 'اكتب اسمًا لكل مرحلة',
  // «تحديث التفاصيل»'s 429: four saves an hour, every one of them told to the customer (the withdrawal's budget, 0307, for this door).
  'details_limit': 'حدّثت تفاصيل عرضك مرات كثيرة. حاول مرة أخرى بعد قليل',
  // 0514 (offrw B4b, the owner, 23 Nov 2026: «customer and contractor both can suggest a starting and ending time and the other side should approve it»):
  // «موعد جديد»'s own 422s and 429 (its 409 reasons are CONFLICT reasons, in the other table). A customer's period with fewer days than the offer has
  // milestones, a proposal with no message (`note_required` says «مع السعر»), and four proposals an hour per side (the meter of the withdrawal, for this door).
  'period_too_short': 'المدة أقصر من عدد مراحل العرض',
  // A proposal whose END is before today (a start that has lapsed lets an end-only proposal through the start's own rule): the end's own sentence, as `start_in_past` is the start's.
  'end_in_past': 'تاريخ الانتهاء مضى، اختر تاريخًا جديدًا',
  'schedule_note_required': 'اكتب رسالة مع الموعد الجديد',
  'schedule_limit': 'اقترحت مواعيد كثيرة. حاول مرة أخرى بعد قليل',
  // 0521 (offrw B7, the owner approved the words on 27 Nov 2026, «1-yes»): the site visit's meter (four proposals an hour per side and quote, D17's 429) and the lift of a block's
  // meter (four lifts an hour per pair, M3's 429; a BLOCK is never refused). Both are 429s: the state did not move, so nothing is read again.
  'visit_limit': 'اقترحت مواعيد معاينة كثيرة. حاول مرة أخرى لاحقًا',
  'unblock_limit': 'ألغيت الحظر وأعدته مرات كثيرة، فبقي الحساب محظورًا. حاول مرة أخرى لاحقًا',
  // The flip budget (0301, H4j): four closes-or-reopens an hour and twelve a day per project.
  'toggle_limit': 'فتحت هذا المشروع وأغلقته مرات كثيرة خلال وقت قصير — حاول لاحقًا',
  // The withdrawal budget (0307, H5-1b): four withdrawals an hour and twelve a day per quote — every
  // one is told to the customer, so taking a quote back and filing it again is what is bounded.
  'withdraw_limit': 'سحبت هذا العرض وأعدته مرات كثيرة خلال وقت قصير — حاول لاحقًا',
  // The ad licence is REGA's, not FAL's: «(فال)» named the wrong licence (G9).
  'licence_required': 'أدخل رقم ترخيص الإعلان العقاري قبل النشر',
  // 0484 (the owner, 18 Nov 2026): every ad licence is checked at REGA before it is sent.
  'licence_unchecked': 'تحقق من ترخيص الإعلان أولًا — اضغط «تحقق الآن» بجانب رقم الترخيص',
  'licence_in_use': 'هذا الترخيص مستخدم في إعلان آخر — لكل إعلان ترخيصه',
  'role_not_offered': 'صفة «مفوّض عن المالك» لم تعد متاحة للإعلانات الجديدة — اختر مالك العقار أو وسيط عقاري',
  'fal_hidden': 'إعلانك مخفي حتى تجديد رخصة فال — جدّدها لدى الهيئة العامة للعقار ثم تحقق منها ليعود الإعلان',
  // A number and no date (PL4): told about the date, against the date's box.
  'licence_expiry_required': 'أدخل تاريخ انتهاء رخصة الإعلان العقاري قبل النشر',
  'fal_licence_required': 'الوسيط يحتاج إلى رخصة فال موثّقة — تحقق منها عبر «تحقق الآن»',
  'needs_photos': 'يحتاج الإعلان العقاري إلى ثلاث صور على الأقل',
  'unknown_type': 'نوع العقار غير معروف — اختر نوعًا من القائمة',
  'offer_not_for_type': 'نوع العرض لا يناسب نوع العقار المختار',
  'licence_expired': 'انتهت صلاحية رخصة الإعلان',
  'run_ended': 'انتهت مدة عرض هذا الإعلان، عدّله وأعد إرساله ليُعرض من جديد',
  'ad_run_ended': 'انتهت مدة عرض هذا الإعلان، أعد نشره ليُعرض من جديد',
  // 0498 (the owner, 20 Nov 2026): every publish and every contact, a `forbidden` by this reason ([apiMessage]).
  'nafath_required': 'وثّق هويتك عبر النفاذ الوطني أولًا — لا يمكن النشر أو التواصل مع أحد قبل التوثيق',
  'not_hired': 'التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة',
  // A hire not yet done or cancelled (owner, 9 Nov: both sides rate once the project is done or
  // cancelled; 0389's 409).
  'job_not_ended': 'التقييم متاح بعد انتهاء المشروع أو إلغائه',
  'already_reviewed': 'سبق أن قيّمت هذا المشروع',
  'blocked': 'لا يمكن التواصل مع هذا الحساب',
  // The client's own label for J2's conflict `self` when the conversation is opened by an advert: the
  // user's own property or listing, which the new backend's page does not say is theirs (D1). The
  // page asks the viewer's own door and draws no «مراسلة» on its 200 (PRE-2), so this is said on a
  // tap before that answer, or after a check that failed (ChatApi.open, R22-J2a-4). By account,
  // `self` keeps its own sentence.
  'own_advert': 'هذا إعلانك، ولا يمكنك مراسلة نفسك',
  'validation_failed': 'أحد الحقول غير صحيح',
  'bad_cursor': 'تعذر تحميل المزيد، أعد فتح الصفحة',
  // Uploads (U1/U2, 0295). `upload_daily_limit` is the client's own label for U1/U2's
  // `daily_limit`, whose table sentence is the sign-in code's; `upload_failed` is the client's
  // for a store that refused a PUT or a completion that did not say where the photo is.
  'unsupported_type': 'نوع الملف غير مدعوم، اختر صورة',
  'too_many_pending': 'لديك 10 عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد',
  // Properties' own cap (0388, main2's 5e146d2b): five, not ten, in the form's own words (property_form_page.dart).
  'too_many_pending_properties': 'لديك 5 إعلانات قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد',
  // PUT /properties/:id on a CLOSED advert (409 `property_closed`; the owner, 25 Nov 2026, «27-fix it»): «عقاراتي» offers no «تعديل» on a
  // sold advert, and the server refuses the edit too. «تحديث حالة الصفقة» reopens it, after which it edits as any other.
  'property_closed': 'هذا الإعلان مغلق بعد الصفقة، لا يمكن تعديله',
  // PUT /properties/:id on a PUBLISHED advert (409 `property_published`; legal issue 6, the owner, 7 Dec 2026: «the add can't be
  // edited after publsihg … editing is not allowed due to regulations», «but they can delete and make a new one»). «عقاراتي» says it in
  // a dialog before the form opens; this is the form's answer when the advert was approved while the form was open.
  'property_published': 'لا يمكن تعديل الإعلان العقاري بعد نشره وفق أنظمة الهيئة العامة للعقار — احذفه وأضف إعلانًا جديدًا',
  'photo_not_uploaded': 'إحدى الصور لم تُرفع بعد — أزلها وأضفها من جديد ثم حاول مرة أخرى',
  'upload_too_large': 'حجم الملف أكبر من المسموح',
  'upload_daily_limit': 'وصلت إلى الحد اليومي لرفع الصور، حاول غدًا',
  'upload_failed': 'تعذر رفع الصورة، برجاء المحاولة مرة أخرى',
  'store_unavailable': 'رفع الصور غير متاح حاليًا، برجاء المحاولة لاحقا',
  'not_found': 'العنصر غير موجود',
  'forbidden': 'غير مسموح',
  'rate_limited_generic': 'محاولات كثيرة، برجاء المحاولة لاحقا',
  'unavailable': 'الخدمة غير متاحة حاليًا، برجاء المحاولة لاحقا',
  'not_configured': 'الخدمة غير متاحة حاليًا',
  'internal': 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى',
  'network': 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت',
  // 0501 (the offer sheet, the owner, 20-21 Nov 2026): D13's terms, each by its own name — the same words the sheet says
  // before it sends (quote_form.dart's quoteSheetProblem), for what only the server can see or a build that did not check.
  'line_unnamed': 'اكتب اسمًا لكل بند',
  'line_amount': 'اكتب مبلغ كل بند بالأرقام',
  'too_many_lines': 'عدد البنود أكثر من المسموح',
  'lines_required': 'أضف بندًا واحدًا على الأقل بسعره',
  'lines_mismatch': 'مجموع البنود لا يساوي السعر، راجع البنود ثم أرسل مرة أخرى',
  'total_required': 'اكتب السعر الإجمالي، أو اختر سعر بالبنود',
  'period_incomplete': 'اختر تاريخ البدء وتاريخ الانتهاء معًا',
  'period_backwards': 'تاريخ الانتهاء قبل تاريخ البدء',
  'period_too_long': 'المدة أطول من الحد المسموح',
  'start_in_past': 'تاريخ البدء مضى، اختر تاريخًا جديدًا',
  'start_too_far': 'تاريخ البدء بعيد، اختر تاريخًا خلال سنة',
  'warranty_too_long': 'الضمان أطول من 120 حرفًا',
  'stages_undated': 'اختر تاريخ انتهاء كل مرحلة',
  'period_required': 'حدد السعر والمدة لتبقى المراحل، أو احذفها',
  'stage_unpriced': 'اكتب سعرًا لكل مرحلة',
  'stage_outside_period': 'تاريخ انتهاء إحدى المراحل خارج مدة التنفيذ',
  'stage_same_end': 'لكل مرحلة تاريخ انتهاء مختلف',
  // Legal issue 28-a (0577): «نسخة من بياناتي» asked again inside ten minutes of the last copy.
  'too_soon': 'أخذت نسخة من بياناتك قبل قليل، اطلب نسخة جديدة بعد عشر دقائق',
};

/// The reasons a `conflict` carries, each its own sentence.
const Map<String, String> kApiConflictMessages = <String, String>{
  'already_registered': 'هذا الرقم مستخدم مسبقًا',
  // A3's (T-1): the terms or the privacy policy this screen showed are no longer
  // the published ones, so the acceptance is refused and no account is made; an
  // app build carries its texts, so it is the app that has to be updated, and a
  // page left open since the site changed has to be loaded again.
  'legal_changed': 'تم تحديث الشروط والأحكام أو سياسة الخصوصية، برجاء تحديث التطبيق أو الصفحة ثم المحاولة مرة أخرى',
  'not_a_contractor': 'هذه الخدمة للمقاولين فقط',
  // Legal issue 28-a, batch B (0578): «تغيير رقم الجوال». The number typed is the one the account has; the number is
  // another account's, told only once both codes proved it; and the account's number changed between the screen and the send.
  'same_number': 'هذا هو رقمك الحالي، اكتب رقمًا آخر',
  'phone_taken': 'هذا الرقم مسجّل في حساب آخر على المنصة، فلا يمكن نقل حسابك إليه',
  'number_changed': 'تغيّر رقم حسابك قبل قليل، أعد المحاولة',
  // D3's (0369, NOT-A-CUSTOMER; the owner, 6 Nov: a contractor does not post a project request):
  // the site's NOT_A_CUSTOMER, word for word. The app offers «اطلب خدمة» only to an account that
  // is not a contractor; a role changed since the screen was drawn is how one reaches the door.
  'not_a_customer': 'طلب المشاريع متاح لحساب صاحب المشروع فقط',
  // D13's other refusals (H5-1b-3): a project that no longer takes quotes, one's own project, and
  // a quote the customer has already hired on — its terms are the agreement now.
  'not_open': 'لم يعد هذا الطلب يستقبل عروضًا',
  'own_project': 'لا يمكنك تقديم عرض على مشروعك',
  'already_approved': 'قبل العميل عرضك، ولا يُعدَّل العرض بعد قبوله',
  // 0485's: the customer picked another quote on the project, and this one is closed for good (the owner, 18 Nov 2026).
  'not_picked': 'اختار العميل عرضًا آخر، ولا يمكن تعديل هذا العرض',
  // 0510's (the owner, 23 Nov 2026): a quote the customer refused, or its contractor withdrew, is closed for good, and no other
  // quote is sent on that project.
  'quote_refused': 'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع',
  'quote_withdrawn': 'سحبت عرضك على هذا المشروع، ولا يمكنك التقديم عليه مرة أخرى',
  // D14's (H5-1b-3): only an undecided quote is taken back — the customer has accepted it, or
  // turned it down.
  'not_undecided': 'لا يُسحب عرض بعد أن قرّر العميل فيه',
  // D16's (H5-1b-3): a hire already made on the project, a block between the two (the plain
  // `blocked` sentence, which a test holds the two tables to — and which does not say which side
  // blocked), and a quote no longer undecided — the contractor withdrew it, or it was decided
  // already. `not_pending` is also D15's and D17's.
  'already_hired': 'سبق أن قبلت عرضًا على هذا الطلب',
  'blocked': 'لا يمكن التواصل مع هذا الحساب',
  'not_pending': 'لم يعد هذا العرض قيد المراجعة',
  // D15's (H5-1d, 0262/0263): twenty rounds is the negotiation's limit (0489), and an acceptance answers
  // the other side's counter — with none on the table there is nothing to accept.
  'rounds_full': 'بلغ التفاوض على هذا العرض حدّه من الجولات',
  'nothing_to_accept': 'لا يوجد سعر مقابل لقبوله',
  // 0356 (PARITY-TURN): a counter waits for the other side's answer to the filer's own last one.
  // The app offers none out of turn (canCounterAs, O-3); a page drawn before the other side's
  // last round is how one reaches the door.
  'not_your_turn': 'لا يمكنك تقديم سعر مقابل قبل رد الطرف الآخر على سعرك الأخير',
  // 0356 (FR17 T-b): a decline answers the other side's latest counter, as an acceptance does; a
  // page drawn before that counter was answered (by the other tab's own decline) reaches the door.
  'nothing_to_decline': 'لا يوجد سعر مقابل للرد عليه',
  // 0489 (the owner, 18 Nov 2026): a new price is not the one on the table; an agreement ends the talk, and D13 keeps an
  // agreed price as it is; a staged offer's milestones add up to the price the contractor proposes or anyone agrees.
  // 0515 (offrw B3, a draft for the owner): the price a new one is compared with is the latest PROPOSED price (either side's, a refused one
  // included: proposing it again is no news), not the offer's current price, so the sentence says that.
  'same_price': 'هذا هو آخر سعر مقترح، اكتب سعرًا مختلفًا',
  'already_agreed': 'تم الاتفاق على السعر، ولا يمكن تغييره',
  'stages_mismatch': 'مبالغ المراحل لا تساوي السعر، عدّلها أولًا',
  // 0501: while a price round waits for its answer, the price and every amount are the talk's (D13's 409 round_open).
  'round_open': 'بانتظار الرد على السعر المقترح: لا يمكن تغيير السعر أو المبالغ الآن',
  // 0512 (offrw B1, the owner, 23 Nov 2026: a price talk's amounts follow the price). D15's refusals for a page that read an older
  // offer than the server holds: the milestones or the price lines the amounts were written for are no longer the offer's (the
  // sentences of the plan's §6.10), and the talk moved after the page was read (a stale sheet; the page reads again at once).
  'stages_changed': 'تغيّرت مراحل العرض، أعد فتح الصفحة ثم حاول مرة أخرى',
  'lines_changed': 'تغيّرت بنود السعر، أعد فتح الصفحة ثم حاول مرة أخرى',
  'talk_moved': 'تغيّر التفاوض على هذا العرض قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى',
  // 0512 (Q14a, the owner: «you pick is good»): the contractor's account is suspended, so the customer's counter and acceptance wait
  // until it ends. The card's own line says the same (a later batch).
  'contractor_away': 'المقاول غير متاح حاليًا',
  // 0515 (offrw B3, drafts for the owner): the offer is SENT ONCE (a first send on a project that has the caller's pending offer is refused; its
  // edits are in its path); a counter on an offer with no price (the contractor sets it with «حدد السعر», the customer waits); and a hire while
  // what the contractor proposed (a price below the twentieth round, a schedule that can still be answered) waits on the customer.
  'quote_sent_once': 'أرسلت عرضك على هذا المشروع من قبل. افتح «تفاصيل عرضك» لمتابعة التفاوض وتحديث التفاصيل',
  'price_not_set': 'لم يُحدَّد سعر هذا العرض بعد، فلا يمكن اقتراح سعر مقابل الآن',
  'answer_first': 'أجب عمّا اقترحه المقاول أولًا: اقبله أو ارفضه، ثم اقبل العرض',
  // 0513 (offrw B4a): the offer card's three doors, for a page that read an older offer than the server holds (the page reads again at once).
  // «حدد السعر» is once: the price and the period are set, and a new price is the talk's «سعر جديد» (§6.10's sentence).
  // 0515 (offrw B3, a draft for the owner): said only where the price AND the period both stand (an offer missing either is given it by «حدد السعر»
  // whatever steps it has, LOW-2), and it no longer promises «سعر جديد»: there is none on an offer whose talk is agreed or over.
  'already_priced': 'تم تحديد السعر والمدة من قبل',
  // «تحديث التفاصيل»: a save with nothing new, and the twenty it takes.
  'nothing_changed': 'لم تغيّر شيئًا في تفاصيل العرض',
  'details_full': 'بلغ عرضك الحد الأقصى من تحديثات التفاصيل',
  // The one re-split of an agreed offer's amounts: done already (the plan's draft), the price is not agreed yet, or the amounts already add up
  // to it. The last two are for a page that read an older offer: the sheet is offered only to an agreed offer whose amounts do not add up.
  'already_resplit': 'أعدتَ توزيع المبالغ على السعر المتفق عليه من قبل',
  'not_agreed': 'لم يُتفق على سعر هذا العرض بعد',
  'nothing_to_resplit': 'مبالغ العرض تساوي السعر المتفق عليه، فلا حاجة لإعادة توزيعها',
  // 0514 (offrw B4b): «موعد جديد», the schedule talk of an offer, for a page that read an older talk than the server holds (the page reads again at once).
  // A proposal waits for the other side's answer; there is none waiting to answer; the agreed schedule is final; ten rows is the most; the page read another talk;
  // the dates are the offer's own; the offer has no price or no dates yet («حدد السعر» sets them first); the offer is over (refused, withdrawn, passed over, hired).
  'schedule_not_your_turn': 'لا يمكنك اقتراح موعد جديد قبل رد الطرف الآخر على موعدك الأخير',
  'schedule_nothing_waiting': 'لا يوجد موعد مقترح بانتظار ردك',
  'schedule_agreed': 'تم الاتفاق على موعد العرض، ولا يمكن تغييره',
  'schedule_rounds_full': 'بلغ التفاوض على موعد هذا العرض حدّه من الجولات',
  'schedule_moved': 'تغيّر التفاوض على الموعد قبل أن ترسل. راجع آخر ما وصل ثم حاول مرة أخرى',
  'schedule_unchanged': 'هذا هو الموعد الحالي، اختر مواعيد مختلفة',
  'schedule_needs_terms': 'لم يُحدَّد سعر هذا العرض أو مدته بعد. يحددهما المقاول من «حدد السعر»',
  'schedule_ended': 'انتهى هذا العرض، فلا يمكن تغيير موعده',
  // D17's (H5-1d, 0262): a visit is arranged on a quote still in play, answered by the other
  // side, and only when one is proposed.
  'quote_not_live': 'لم يعد هذا العرض قائمًا لترتيب معاينة',
  'nothing_proposed': 'لا يوجد موعد معاينة مقترح للرد عليه',
  'own_proposal': 'لا يمكنك الرد على موعد اقترحته بنفسك',
  // 0521 (offrw B7, the owner approved the words on 27 Nov 2026, «1-yes»): the visit's loop. The caller's own proposal still waits for an answer (a proposer proposes again only after
  // one, or once the proposal has expired), and a confirmation of a moment that has passed. The project that takes no visit (`not_open`), a block
  // (`blocked`) and the four ways an offer is closed (`quote_refused`, `quote_withdrawn`, `not_picked`, `already_approved`, said to the contractor
  // as D15 says them) are the sentences above; `quote_not_live` stays the customer's.
  'visit_waiting': 'ما زال موعد المعاينة الذي اقترحته بانتظار رد الطرف الآخر. يمكنك اقتراح موعد آخر بعد رده أو بعد مرور الموعد',
  'visit_in_past': 'انتهى الموعد المقترح. اقترح موعدًا آخر',
  // 0521 (offrw B7): `offer_moved` (the hire names the steps the page read, `seenChanges`, and the offer's steps differ) has NO sentence of its own, on purpose: the owner's
  // rule of 26 Nov 2026 is that «قبول العرض» over an offer that moved says the generic sentence (`kApiGenericMessage`) and reads the page once, with no per-state line. An
  // unknown 409 reason already says it, and a 409 reads once, so the table holds nothing for it (the B7 review, HIGH-2).
  'self': 'لا يمكنك التعامل مع حسابك',
  'unknown_category': 'الفئة غير معروفة، اختر فئة من القائمة',
  'unknown_offer': 'نوع العرض غير معروف',
  'offer_not_for_category': 'هذا النوع من العرض لا يناسب هذه الفئة',
  'unknown_unit': 'وحدة القياس لا تناسب هذه الفئة، اختر وحدة من القائمة',
  // The price is per an hour, day, week, month, six months or year on an offer that is not a hire (pathwalk F42, owner 25 Nov 2026): a conflict
  // reason, in both tables. Reworded by goods B12a (the owner, 9 Dec 2026: «2-reword and you pick the best»): the old sentence offered «الإجمالي»,
  // which no mode has since the contract, and named four of the six periods.
  'price_unit_not_for_offer': 'السعر بالساعة أو باليوم أو بالأسبوع أو بالشهر أو لستة أشهر أو بالسنة للإيجار فقط. للبيع أو الشراء اكتب سعر الوحدة الواحدة',
  // The goods door's mode rules (goods plan B1b, owner GO 25 Nov 2026): conflict reasons, so in BOTH tables, word for word. A rental is priced by
  // a period and by nothing else; `rent_period_required` is not `period_required`, which is the offer sheet's own 422 and says another thing, and
  // it is also what a rent priced by anything that is not a period earns (not `price_unit_not_for_offer`, which is pathwalk's, above).
  'rent_period_required': 'اختر مدة الإيجار',
  'rent_has_no_quantity': 'الإيجار لا يحتاج كمية ولا وحدة',
  'min_order_above_quantity': 'أقل كمية للطلب أكبر من الكمية المتوفرة',
  // The contract's four (goods B12a, 0574; the owner, 9 Dec 2026: «2-reword and you pick the best»): a sale and a wish to buy are counted in a
  // unit of the list, have a quantity, are priced per one unit, and a wish to buy has no lowest order. Conflict reasons, so in BOTH tables, word
  // for word. The form asks each of them first, so this build never meets one: they answer an older build, or a client that is not the app.
  'unit_required': 'اختر وحدة القياس من القائمة، فبها تُحسب الكمية والسعر',
  'quantity_required': 'اكتب الكمية المتوفرة أو المطلوبة رقمًا أكبر من صفر',
  'wish_has_no_lowest_order': 'إعلان «مطلوب للشراء» لا يحمل «أقل كمية للطلب»، فاتركها فارغة واكتب الكمية المطلوبة فقط',
  'unit_price_required': 'اكتب سعر الوحدة الواحدة بالريال، لا سعر الكمية كلها',
  // A unit of the list AND the seller's own words beside it (goods E18): a good holds one or the other, so the door names it where the
  // table's CHECK answered 500. The form sends no words of its own, so this build never meets it either.
  'unit_words_beside_unit': 'اختر وحدة القياس من القائمة فقط، ولا تكتب وحدة أخرى بجانبها',
  // B10 PT1c-d (goods/partial plan §2.6, §2.7): a good sold in parts that deals emptied waits for a new quantity from «تعديل» before
  // «متاح» or «محجوز» (`409 conflict`, reason `restate_quantity`), and an edit saved after a deal took some is refused rather than
  // written over it (`409 conflict`, reason `taken_since`, field `quantity`). Conflict reasons, so in BOTH tables, word for word.
  'restate_quantity': 'بيعت الكمية كلها. لعرض الإعلان من جديد اكتب الكمية المتوفرة الآن من «تعديل»',
  'taken_since': 'تغيّرت الكمية المتوفرة أثناء تعديلك، راجعها ثم احفظ',
  'wish_met': 'تمت تلبية هذا الطلب ولا يُفتح من جديد. إن احتجت المزيد فانشر طلبًا جديدًا.',
  'chat_only': 'يُغلق الطلب من المحادثة مع من لبّاه.',
  // Goods E1 (goods DECISIONS R72 (lead), plan §10b, 4 Dec 2026): the words an old listing carried («٥٠٠٠», «من ٥٠٠ إلى ١٠٠٠») describe another price than the one sent, so the
  // server refuses the write by name instead of answering 500 (`409 conflict`, reason `price_text_disagrees`, field `price`). A conflict reason, so
  // in BOTH tables, word for word. The form clears the old words itself when it empties the price, so this build never sends such a pair: the sentence is
  // for a direct caller or the site; it asks them to write the price again.
  'price_text_disagrees': 'نص السعر القديم لا يطابق السعر المكتوب، أعد كتابة السعر ثم حاول مرة أخرى',
  'unknown_city': 'المدينة غير معروفة، اختر مدينة من القائمة',
  'unknown_photo': 'إحدى الصور لم تكتمل، أعد رفعها',
  // B4's (0238): a picture already in the caller's portfolio.
  'already_used': 'هذه الصورة مضافة مسبقًا إلى أعمالك',
  // U2's refusals (0233, 0295): the bytes are not there, or are not what was signed. P1 answers
  // `nothing_uploaded` too, for an upload it does not hold complete (V1, 0283).
  'nothing_uploaded': 'تعذر رفع الصورة، برجاء المحاولة مرة أخرى',
  // P1's own (V1, 0283): a photograph already filed with an earlier ask, and the fifty documents an
  // account may file in all.
  'duplicate_document': 'سبق إرسال هذه الصورة، أرفقها من جديد ثم أرسل الطلب',
  'too_many_documents': 'بلغت الحد الأقصى لعدد الوثائق المرسلة. تواصل مع الدعم.',
  // P1's (VERIFY-RESUBMIT, rev11's FR23 F-1): the account is verified already. The form was drawn
  // from the status read when it opened, so a contractor verified meanwhile (a moderator, another
  // device) reaches the door; the site's sentence, word for word.
  'already_verified': 'حسابك موثق بالفعل، لا حاجة لإرسال طلب جديد',
  'not_what_was_signed': 'تعذر رفع الصورة، برجاء المحاولة مرة أخرى',
  // H4i (0302): the same two sentences as kApiMessages, which a test holds them to.
  'photo_gone': 'إحدى الصور لم تعد محفوظة كما كانت — أغلق النموذج وافتحه من جديد ثم احفظ',
  'photo_has_upload': 'تغيّرت الصور منذ فتحت النموذج — أغلقه وافتحه من جديد ثم احفظ',
  // BG's (P-8, 0224): an account with no login number has nowhere to be sent the code that deleting
  // it needs. Agreed word for word with the site lane, whose copy is held to this table.
  'no_number': 'لا يوجد رقم جوال مسجّل لحسابك لنرسل إليه رمز التأكيد. تواصل مع الدعم.',
  // The renewal door's (R22-W13-2, POST /ads/:id/renew): an ad already sent for review, or one whose
  // run has not ended, is not renewed. Agreed word for word with the site lane, whose copy is held to
  // this table.
  'not_renewable': 'هذا الإعلان أُرسل للمراجعة أو لم تنتهِ مدته بعد',
  // The customer's cancel of a hired project, and what it unlocks (owner, 9 Nov, items 14 and 16;
  // 0390). POST /requests/:id/cancel refuses anything not under way; DELETE refuses a project under
  // way until it is cancelled; reopening refuses a cancelled one. Agreed word for word with the
  // site lane, whose copy is held to this table.
  'not_cancellable': 'لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن',
  'request_hired': 'لا يمكن حذف مشروع قيد التنفيذ. ألغِ المشروع أولًا، ثم احذفه.',
  'request_cancelled': 'أُلغي هذا المشروع، ولا يمكن إعادة فتحه. يمكنك نشر مشروع جديد.',
  // 0511: D4's refusal of an edit nobody may make, a conflict reason, word for word as kApiMessages.
  'edit_locked': 'لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره',
  // 0511: a moderator's restore of a report's takedown (POST /admin/reports/:id/restore) is refused for a project its customer
  // replaced with a new one: the old project stays deleted for good. No client has the restore door yet (the app and the site
  // only resolve); this is the sentence apiMessage gives a 409 `restore_replaced` for whichever one does.
  'restore_replaced': 'لا يمكن إعادة هذا المشروع: أعاد صاحبه إرساله كمشروع جديد',
  // A message into a conversation that closed when its advert closed (0448, J5 `409 conflict {reason: 'advert_closed'}`; the
  // owner's approved chats plan, 13 Nov 2026): only the two who agreed on the advert keep writing. The room says it in its own
  // words, by the advert's kind, and keeps what was typed; this is the line for anywhere else the refusal is said. The site's
  // copy is owed (app first, site afterwards).
  'advert_closed': 'أُغلقت هذه المحادثة، ولا يمكن إرسال رسائل فيها',
  // offrw's block plan (BL1 and BL2; BL0 is the app half that ships FIRST, so the app can say each before the server sends it): the owner approved every
  // word on 27 and 28 Nov 2026. `block_hired` and `block_working` are M2's and M2b's refusals of a block over a hire under way; the dialog names the
  // project (S1, S28), and these are the sentences with none named, which a snackbar says. The two other `apply_*` are D13's: the customer blocked the
  // contractor (S5), or the contractor blocked the customer (S6). `quote_blocked` is the contractor's sentence for an offer the customer's block ended
  // (S21; the customer reads `not_pending` and `quote_not_live` as before). The invite sheet's own two, said there by its own table too: S8's first
  // sentence only (its second, built from the list's path, is a later batch's) and S9.
  'block_hired':
      'لا يمكنك حظر هذا المقاول الآن لأنه يعمل على أحد مشاريعك. ألغِ المشروع أولًا من صفحته بزر «إلغاء المشروع» (سيُبلَّغ المقاول بالإلغاء)، ثم احظره.',
  'block_working':
      'لا يمكنك حظر هذا العميل الآن لأنك تعمل على أحد مشاريعه. يمكنك الإبلاغ عنه بدلًا من ذلك وسيراجع المشرفون بلاغك، ويمكنك حظره بعد انتهاء المشروع أو إلغائه.',
  'apply_blocked': 'لا يمكنك تقديم عرض على هذا المشروع بسبب حظر صاحبه لك. يمكنك التقديم على مشاريع أخرى.',
  'apply_i_blocked': 'لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه.',
  'quote_blocked': 'أُلغي عرضك بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع',
  'invitation_blocked': 'لا يمكنك دعوة حساب حظرته.',
  'invitation_quote_blocked': 'أُلغي عرض هذا المقاول على هذا المشروع لأنك حظرته، فلا يمكنك دعوته إليه مرة أخرى',
};

const String kApiGenericMessage = 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى';

/// A refused field (`invalid` with `field`), as a whole sentence — each with its
/// own noun's agreement, never a label glued onto «غير صحيح». ONLY the fields
/// this app sends today: B2's name and city, B3's trades, the profile's about
/// text. The API names others (some built in a loop, so no search lists them
/// all), and any field not here reads as the plain `invalid` sentence: an
/// allowlist, so a new field on the wire is named less exactly, never wrongly.
const Map<String, String> kApiFieldMessages = <String, String>{
  'name': 'الاسم غير صالح، اكتبه بحروف أو أرقام',
  'cityId': 'المدينة غير معروفة، اختر مدينة من القائمة',
  'tradeIds': 'إحدى الخدمات غير معروفة، اختر من القائمة',
  'aboutMe': 'النبذة أطول من المسموح',
  // Legal issue 28-a, batch B (0578): the new number of «تغيير رقم الجوال».
  'newPhone': 'رقم الجوال الجديد غير صحيح، اكتبه مثل 05XXXXXXXX',
  // Legal issue 29-a (0580): A3 refuses an account without the statement;
  // the same sentence as the signup screens' own (`kAdultRequired`).
  'adult': 'برجاء الإقرار بأن عمرك 18 سنة أو أكثر',
};

/// «برجاء الانتظار …» for the seconds a cooldown has LEFT — the value on the
/// wire is the remainder (`otp_issue`'s retry_after), so it runs down to one,
/// and the count's own form matters for every one of them (c8, 58c audit).
/// The words are [secondsLeftCount]'s, shared with the code page's own countdown.
String _secondsLeft(int n) => secondsLeftCount(n);

/// «تبقّت لك …» in the count's own Arabic form: none, one, two, three to ten,
/// eleven and more.
String _attemptsLeft(int n) {
  if (n <= 0) return 'ولم تتبقَّ لك محاولات، اطلب كودًا جديدًا';
  if (n == 1) return 'تبقّت لك محاولة واحدة';
  if (n == 2) return 'تبقّت لك محاولتان';
  if (n <= 10) return 'تبقّت لك $n محاولات';
  return 'تبقّت لك $n محاولة';
}

/// The sentence for a refusal: a `conflict` by its reason, else by code; a
/// cooldown says how long; a wrong code how many tries are left; a refused
/// field which one, when it is one this app knows (58c). Never by status.
String apiMessage(ApiException e) {
  if (e.code == 'conflict' && e.reason != null && kApiConflictMessages.containsKey(e.reason)) {
    return kApiConflictMessages[e.reason]!;
  }
  // The Nafath refusal (0498), which every route gives by this reason: «غير مسموح» alone would not say what to do.
  if (e.code == 'forbidden' && e.reason == 'nafath_required') return kApiMessages['nafath_required']!;
  if (e.code == 'cooldown' && e.retryAfterSeconds != null) {
    return 'برجاء الانتظار ${_secondsLeft(e.retryAfterSeconds!)} قبل طلب كود جديد';
  }
  if (e.code == 'wrong_code' && e.attemptsRemaining != null) {
    return '${kApiMessages['wrong_code']}، ${_attemptsLeft(e.attemptsRemaining!)}';
  }
  final Object? field = e.extra['field'];
  if (e.code == 'invalid' && field is String && kApiFieldMessages.containsKey(field)) {
    return kApiFieldMessages[field]!;
  }
  return kApiMessages[e.code] ?? kApiGenericMessage;
}

/// What a person is told when a write of theirs failed, from the token its cubit described the
/// failure with: one sentence for each failure they can act on, and [otherwise] — the page's own
/// words — for one nothing names. An API refusal is its reason or its code, and the sentence is
/// the code's own in [kApiMessages], the one the site says.
String writeFailureText(String? error, {required String otherwise}) =>
    kApiMessages[error] ?? otherwise;

/// What a moderator's queue says when its read or a move failed (L3). The page's own sentence, «تعذر … — تأكد أنك مسجل
/// بحساب مشرف» (the owner's words), stays for what has no words of its own: the server's fault, a refusal no sentence names,
/// an error that is no refusal. A refusal a moderator can act on otherwise says that instead, in its own words: no connection,
/// too many tries (a 429: wait), a refused field (a 400). It said «sign in as a moderator» for a rate limit. A `forbidden` never
/// reaches here: each queue sends it to step up first.
String moderatorFailureText(Object e, {required String page}) =>
    e is ApiException && (e.isNetwork || e.status == 429 || e.status == 400) ? apiMessage(e) : page;
