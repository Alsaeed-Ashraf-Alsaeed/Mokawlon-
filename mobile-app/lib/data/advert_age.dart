// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The line under a property's or a listing's page saying how old it is, by its state.
///
/// The page is opened from the board (approved), from the owner's own list and from a moderator's
/// queue (pending or rejected), and the date it carries is the SUBMISSION's (`postedAt`): a pending
/// property read «نُشر منذ 17 دقيقة» to the moderator about to review it — the owner, 6 Nov 2026,
/// on the demo: "i requeted a proerty less than 17 mins and it appeard to the admin 17 mins ago".
/// «نُشر» is said only of what the moderator approved; the rest is «أُرسل».
///
/// [ago] is the relative time already worded (`arabicRelativeTime`), or null when the advert's
/// date could not be read, which says [fallback] as the page always did.
String advertAgeLine({required bool approved, required bool pending, required String? ago, required String fallback}) {
  if (ago == null) return pending ? 'بانتظار المراجعة' : fallback;
  if (approved) return 'نُشر $ago';
  if (pending) return 'بانتظار المراجعة — أُرسل $ago';
  return 'أُرسل $ago';
}

/// The note under an advert's licences: «وتمت مراجعته قبل النشر» is true only of an approved one.
String advertResponsibilityNote({required bool approved}) => approved
    ? 'المحتوى من نشر المعلن وعلى مسؤوليته، وتمت مراجعته قبل النشر.'
    : 'المحتوى من نشر المعلن وعلى مسؤوليته.';
