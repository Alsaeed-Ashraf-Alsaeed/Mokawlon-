// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A pending property read «نُشر منذ 17 دقيقة» to the moderator about to review it, under «وتمت
// مراجعته قبل النشر» (the owner, 6 Nov 2026, on the demo). «نُشر» and the review note are said
// only of what a moderator approved.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/advert_age.dart';

void main() {
  test('approved says «نُشر»; pending says it waits and when it was sent; rejected says when it was sent', () {
    expect(advertAgeLine(approved: true, pending: false, ago: 'منذ 17 دقيقة', fallback: 'x'), 'نُشر منذ 17 دقيقة');
    expect(advertAgeLine(approved: false, pending: true, ago: 'منذ 17 دقيقة', fallback: 'x'),
        'بانتظار المراجعة — أُرسل منذ 17 دقيقة');
    expect(advertAgeLine(approved: false, pending: false, ago: 'منذ يومين', fallback: 'x'), 'أُرسل منذ يومين');
  });

  test('no readable date: the page\'s own fallback, except a pending one, which still says it waits', () {
    expect(advertAgeLine(approved: true, pending: false, ago: null, fallback: 'إعلان عقاري'), 'إعلان عقاري');
    expect(advertAgeLine(approved: false, pending: true, ago: null, fallback: 'إعلان عقاري'), 'بانتظار المراجعة');
  });

  test('«وتمت مراجعته قبل النشر» only under an approved advert', () {
    expect(advertResponsibilityNote(approved: true), contains('وتمت مراجعته قبل النشر'));
    expect(advertResponsibilityNote(approved: false), isNot(contains('مراجعته')));
    expect(advertResponsibilityNote(approved: false), 'المحتوى من نشر المعلن وعلى مسؤوليته.');
  });
}
