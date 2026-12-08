// منصة مقاولون — «اطلب» and «انشر» are written as imperatives, without a hamza (F-sweep F01).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أطلب تنفيذ خدمة أو مشروع» and «أنشر طلبك» read «I request» and «I publish»: the imperative of a form-I verb takes a
// hamzat wasl, written as a bare alef («اطلب», «انشر»), as the app already writes them elsewhere («اطلب مشروعك», «ثم انشر
// طلبك»). Form-IV verbs keep their hamza and are right as they are («أرسل», «أضف», «أدخل», «أكمل»).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// A string literal that OPENS with one of the two words, as a button or a row title does.
final RegExp _wrong = RegExp('[\'"](أطلب|أنشر)[ ]');

List<String> _offenders(Iterable<File> files) => <String>[
      for (final File f in files)
        for (final (int i, String line) in f.readAsLinesSync().indexed)
          if (_wrong.hasMatch(line)) '${f.path}:${i + 1}',
    ];

void main() {
  test('NO STRING IN lib/ OPENS WITH «أطلب» OR «أنشر»: the imperative is «اطلب» and «انشر»', () {
    final List<File> dart = Directory('lib')
        .listSync(recursive: true)
        .whereType<File>()
        .where((File f) => f.path.endsWith('.dart'))
        .toList();
    expect(dart.length, greaterThan(300), reason: 'CONTROL: the scan reads the app, run from mobile-app/');
    expect(_offenders(dart), isEmpty);
  });

  test('THE WRONG PICK: the old literals are what the scan refuses, and the right ones pass', () {
    for (final String old in <String>["title: 'أطلب تنفيذ خدمة أو مشروع',", "actionLabel: 'أنشر طلبك',"]) {
      expect(_wrong.hasMatch(old), isTrue, reason: old);
    }
    for (final String ok in <String>["title: 'اطلب تنفيذ خدمة أو مشروع',", "'انشر طلبك'", "'أرسل طلبك'", "'ثم انشر طلبك'"]) {
      expect(_wrong.hasMatch(ok), isFalse, reason: ok);
    }
  });
}
