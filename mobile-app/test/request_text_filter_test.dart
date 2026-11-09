// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// main2's parity sweep, rule 6: the project form's Guideline 1.2 gate read the description alone,
// while a catalogue `text` answer is published under the project as the paragraph is. The site's
// RequestForm checks every free-text answer; the app now does too. The refused word is the one
// content_filter_test.dart already uses.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/logic/moderation/content_filter.dart';
import 'package:real_state/ui/pages/request_form_page.dart' show requestTextRejection;

void main() {
  const String bad = 'fuck';
  final String? refusal = ContentFilter.rejectionReason(bad);

  test('a bad word in a typed spec answer is refused, as in the description', () {
    expect(refusal, isNotNull);
    expect(requestTextRejection('فيلا دورين مع ملحق', <String, dynamic>{'notes': bad}), refusal);
    expect(requestTextRejection('فيلا $bad دورين', <String, dynamic>{}), refusal);
  });

  test('numbers, choices and lists are not text; clean answers pass', () {
    expect(requestTextRejection('فيلا دورين مع ملحق', <String, dynamic>{
      'floors': 2, 'finish': 'luxury', 'rooms': <String>['majlis'], 'area': 350.5, 'pool': true, 'notes': 'رخام أبيض',
    }), isNull);
  });
}
