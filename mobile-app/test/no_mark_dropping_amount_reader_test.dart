// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

// `quoteAmountOf` read a box's text as «whatever digits were typed, the grouping dropped»: «4,5» was 45 and «5.5» was 55,
// and it was sent. The owner, 4 Dec 2026, first-hand («1-a 2-yes 3-a 4-yes approved»): a box that cannot read a number keeps
// it, says so, does not send, and never guesses. offrw MONEY B1a, B1b, B2 and B3 moved every box onto a reader that names what
// it cannot read (`readAmountBox`, `readFormNumber`), and the function went with its last caller (plan §5). This pin refuses
// it coming back, by that name, anywhere in the app.
final RegExp _call = RegExp(r'\bquoteAmountOf\s*\(');

void main() {
  test('the pin finds a call and a definition, and passes a mention in a comment', () {
    expect(_call.hasMatch('final num n = quoteAmountOf(text);'), isTrue);
    expect(_call.hasMatch('num quoteAmountOf(String text) {'), isTrue);
    expect(_call.hasMatch('/// Never `quoteAmountOf`, which dropped every mark.'), isFalse);
  });

  test('no file in lib defines or calls quoteAmountOf (the reader that dropped every mark)', () {
    int read = 0;
    final List<String> found = <String>[];
    for (final FileSystemEntity e in Directory('lib').listSync(recursive: true)) {
      if (e is! File || !e.path.endsWith('.dart')) continue;
      read++;
      final List<String> lines = e.readAsLinesSync();
      for (int i = 0; i < lines.length; i++) {
        if (_call.hasMatch(lines[i])) found.add('${e.path}:${i + 1}');
      }
    }
    expect(read, greaterThan(300), reason: 'the walk read the app');
    expect(found, isEmpty);
  });
}
