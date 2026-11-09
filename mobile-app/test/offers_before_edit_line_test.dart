// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The edit's warning when offers have arrived counts them the Arabic way: it said «وصلك 25 عروض»
// on the walk's A15 (batch B1, 9 Nov).
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/pages/request_form_page.dart' show offersBeforeEditLine;

void main() {
  test('one, two, three to ten, eleven and up', () {
    const String rest = 'على هذا الطلب، وسُعّرت على تفاصيله الحالية. تعديلها قد يجعل تلك الأسعار غير دقيقة. هل تريد المتابعة؟';
    expect(offersBeforeEditLine(1), 'وصلك عرض $rest');
    expect(offersBeforeEditLine(2), 'وصلك عرضان $rest');
    expect(offersBeforeEditLine(5), 'وصلك 5 عروض $rest');
    expect(offersBeforeEditLine(10), 'وصلك 10 عروض $rest');
    expect(offersBeforeEditLine(25), 'وصلك 25 عرضًا $rest');
  });
}
