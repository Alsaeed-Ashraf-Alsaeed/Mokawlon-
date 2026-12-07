// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The agreement Arabic gives a counted noun (rev22, API-ONLY NIT: «3 مشروع» on «حسابي»).
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/arabic_count.dart';

void main() {
  test('one and two are phrases; three to ten the plural; eleven to ninety-nine the accusative; a hundred the singular', () {
    expect(<String>[for (final int n in <int>[1, 2, 3, 10, 11, 99, 100, 101, 102, 103, 110, 111]) projectsCount(n)], <String>[
      'مشروع واحد', 'مشروعان', '3 مشاريع', '10 مشاريع', '11 مشروعًا', '99 مشروعًا',
      '100 مشروع', '101 مشروع', '102 مشروع', '103 مشاريع', '110 مشاريع', '111 مشروعًا',
    ]);
  });

  test('«حسابي»\'s saved projects agree the same way, adjective and all', () {
    expect(<String>[for (final int n in <int>[1, 2, 3, 11, 100]) savedProjectsCount(n)], <String>[
      'مشروع واحد محفوظ', 'مشروعان محفوظان', '3 مشاريع محفوظة', '11 مشروعًا محفوظًا', '100 مشروع محفوظ',
    ]);
  });

  // Pathwalk round 5, item 52 (owner, 27 Nov 2026): the drawers' header and the «الفلاتر» buttons say how many filters are held.
  // The words are the owner's (COPY-FINAL), tanween written fathatan THEN alif (review C-52-1: the alif-first form was the
  // wrong one), and spelled out here, not derived from the function under test.
  test('the filters held: «فلتر واحد مفعّل», «فلتران مفعّلان», «3 فلاتر مفعّلة», «11 فلترًا مفعّلًا»', () {
    expect(<String>[for (final int n in <int>[1, 2, 3, 10, 11, 14, 99, 100, 101, 102, 103, 111]) activeFiltersCount(n)], <String>[
      'فلتر واحد مفعّل', 'فلتران مفعّلان', '3 فلاتر مفعّلة', '10 فلاتر مفعّلة', '11 فلترًا مفعّلًا', '14 فلترًا مفعّلًا',
      '99 فلترًا مفعّلًا', '100 فلتر مفعّل', '101 فلتر مفعّل', '102 فلتر مفعّل', '103 فلاتر مفعّلة', '111 فلترًا مفعّلًا',
    ]);
  });

  test('the tanween is fathatan then alif, never alif then fathatan', () {
    final String eleven = activeFiltersCount(11);
    expect(eleven.contains('\u064b\u0627'), isTrue);
    expect(eleven.contains('\u0627\u064b'), isFalse);
  });
}
