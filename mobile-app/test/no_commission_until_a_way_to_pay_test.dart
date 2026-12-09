// منصة مقاولون — no commission until there is a way to pay it (owner, 9 Dec 2026).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The terms obliged a service provider to pay the platform 1% of every project, and of the sale and rental of goods
// and the services, within ten days, and every accepted offer said «عمولة مقاولون ١٪ على هذا الاتفاق». But nothing in
// the app took the payment (the owner removed the bank account and the Salla link on 10 Nov 2026), and nothing issued
// an invoice. The owner, 9 Dec 2026: «yes remocve the commission till we have a plan for the payment» (legal issue 13).
// So the terms ask for no commission, and no screen states one. A copy brought back by a merge or a restore is red
// here. When a payment plan exists, this test goes with the change that brings the commission back, on the owner's word.
//
// Then, the same day: «remove eveything related to the commision form the whole app , we will check it later». So the
// 1% is gone from the model too (`kMokawlonCommissionRate`, `ServiceApplication.commission`), with the offer path's
// `outcome` slot that only the note filled: no line of code under lib/ names a commission at all.

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show conditions;

void main() {
  test('the terms ask for no commission: no «عمولة», no 1%, no «نسبة مقدارها», no ten days to pay', () {
    // The control: the article the commission sat in is still there, so a terms text that moved or emptied cannot pass.
    expect(conditions, contains('المادة الثانية: شروط الاستخدام'));
    expect(conditions, contains('فعليك الالتزام بالتالي:'));
    for (final String gone in <String>['عمولة', '1%', '١٪', 'نسبة مقدارها', 'عشرة أيام من الاتفاق', 'في ذمة مقدم الخدمة']) {
      expect(conditions.contains(gone), isFalse, reason: 'the terms say «$gone» again');
    }
  });

  test('no screen states a commission: no line of code under lib/ says «عمولة» or names a commission', () {
    // The control: the same scan finds a sentence every build shows, so an empty scan, or one that misreads Arabic,
    // cannot pass. Comments are skipped: a comment that records what was removed draws nothing.
    expect(_codeLinesMatching(RegExp('تسجيل الدخول')), isNotEmpty, reason: 'run from mobile-app/; an empty scan would prove nothing');
    expect(_codeLinesMatching(RegExp('عمولة')), isEmpty);
    expect(_codeLinesMatching(RegExp(r'\bCommissionNote\b')), isEmpty, reason: 'the accepted offer\'s note is gone');
    expect(_codeLinesMatching(RegExp('commission', caseSensitive: false)), isEmpty,
        reason: 'nothing about a commission is left in the app: not the 1% rate, not its calculation (owner, 9 Dec 2026)');
  });
}

/// Every line under lib/ that [pattern] matches and that is not a comment, as `path:line`.
List<String> _codeLinesMatching(RegExp pattern) {
  final List<String> found = <String>[];
  for (final FileSystemEntity entity in Directory('lib').listSync(recursive: true)) {
    if (entity is! File || !entity.path.endsWith('.dart')) continue;
    final List<String> lines = entity.readAsLinesSync();
    for (int i = 0; i < lines.length; i++) {
      if (lines[i].trimLeft().startsWith('//')) continue;
      if (pattern.hasMatch(lines[i])) found.add('${entity.path}:${i + 1}');
    }
  }
  return found;
}
