// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A moderator's takedown of a project CANCELS it, its offers and its booked visits (offrw's modcancel plan v2.4, the app batch MC-APP-OFFERS).
// The four sentences this batch draws, ONE TABLE, copied byte for byte from the plan's section A as the owner approved them on 30 Nov 2026
// (W4 to W7). Nothing here is reworded, and there is no W8: a sentence that seems to need a change goes back to the owner
// first. Every place that draws one imports it from here and never types it again, so a change is one edit and one review.

/// W4: the line under the chips of «عروضي» when the contractor taps the «ملغي» chip: the three causes of that state, the third a moderator's
/// (S19, and the moderator's cancel).
const String kModCancelChipHint = 'قُبل عرضك ثم ألغى العميل المشروع، أو أُلغي عرضك لأن العميل حظرك، أو ألغى المشرف المشروع';

/// W5: on a card in «عروضي», under its «ملغي» pill, for an offer a moderator's cancel closed (pending or hired), and the lock under the
/// contractor's own offer: the offer is closed for good, and nothing about it changes.
const String kModCancelCardLine = 'أُلغي عرضك بسبب إلغاء المشرف للمشروع، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';

/// W6: a MODERATOR's phone, the status line of an offer on the moderator's offer page.
const String kModCancelModeratorLine = 'أُلغي بسبب إلغاء المشرف للمشروع';

/// W7: a MODERATOR's phone, in the confirm box of «إخفاء المحتوى» on an OPEN project, before he presses «إخفاء». Drawn at exactly two doors,
/// the project page's bar button and the «المنشورة» tab's row button; the property, listing and ad takedowns keep their text.
const String kProjectTakedownWarning = 'إخفاء المشروع يلغيه ويلغي العروض عليه والمعاينات المحجوزة، ويصل إشعار بذلك لصاحبه وللمقاولين، ولا يمكن التراجع عنه';

/// W1: the title of the customer's notice of a moderator's cancel (0533, the server's text), drawn again on the customer's own offers page
/// under its «ملغي» pill, so the page says what happened as the notice does (offrw walkfix N3; the walk of 7 Dec 2026 found the page empty
/// under the pill). Copied from the notice, not reworded: a report's takedown keeps «أُخفي بعد مراجعة بلاغ» alone.
const String kModCancelOwnerLine = 'تم إلغاء مشروعك بقرار من المشرف';
