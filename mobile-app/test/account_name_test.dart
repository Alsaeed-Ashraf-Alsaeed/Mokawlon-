// منصة مقاولون — the sign-up pages' name rule past its length (lib/data/account_name.dart): a letter or a digit in
// it, as the new backend's A3 takes a name, asked before the code (the W-1 round-3 review's X2).
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/account_name.dart';
import 'package:real_state/data/api/api_messages.dart';

void main() {
  test('a name with no letter or digit is refused in the API\'s own sentence', () {
    for (final String name in <String>['!!!', '...', '-_-', '​​​', '‏‏‏', '😀😀😀']) {
      expect(accountNameRefusal(name), kApiFieldMessages['name'], reason: name);
    }
    expect(kApiFieldMessages['name'], 'الاسم غير صالح، اكتبه بحروف أو أرقام');
  });

  test('a letter or a digit in any script is a name', () {
    for (final String name in <String>['ع!!', '!a!', 'علي', 'Ali', '٧٧٧', '777', 'مؤسسة التطبيق', 'ع😀😀']) {
      expect(accountNameRefusal(name), isNull, reason: name);
    }
  });

  test('both sign-up pages ask it last in _validateName, after the empty and the short name', () {
    for (final String page in <String>['customer_login_page.dart', 'constructor_login_page.dart']) {
      final String src = File('lib/ui/pages/$page').readAsStringSync();
      final int start = src.indexOf('String? _validateName(String raw) {');
      expect(start, greaterThanOrEqualTo(0), reason: page);
      final String body = src.substring(start, src.indexOf('\n  }\n', start));
      expect(body, contains("if (value.length < 3) return 'الاسم قصير جدًا';\n    return accountNameRefusal(value);"), reason: page);
    }
  });
}
