// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The agreement Arabic gives a counted noun (rev22, API-ONLY NIT: «3 مشروع» on «حسابي»).
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/arabic_count.dart';

void main() {
  test('one and two are phrases; three to ten the plural; eleven to ninety-nine the accusative; a hundred the singular', () {
    expect(<String>[for (final int n in <int>[1, 2, 3, 10, 11, 99, 100, 101, 102, 103, 110, 111]) projectsCount(n)], <String>[
      'مشروع واحد', 'مشروعان', '3 مشاريع', '10 مشاريع', '11 مشروعاً', '99 مشروعاً',
      '100 مشروع', '101 مشروع', '102 مشروع', '103 مشاريع', '110 مشاريع', '111 مشروعاً',
    ]);
  });

  test('«حسابي»\'s saved projects agree the same way, adjective and all', () {
    expect(<String>[for (final int n in <int>[1, 2, 3, 11, 100]) savedProjectsCount(n)], <String>[
      'مشروع واحد محفوظ', 'مشروعان محفوظان', '3 مشاريع محفوظة', '11 مشروعاً محفوظاً', '100 مشروع محفوظ',
    ]);
  });
}
