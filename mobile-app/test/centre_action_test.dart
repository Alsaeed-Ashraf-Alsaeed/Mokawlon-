// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "for the normal user add an add a project button so that they can add a project
// directly in the bottom nav bar" (answered: in the centre, instead of «أعلن», for normal users only).
// Held here, in the source the bar is built from, because the shell needs a whole app around it to draw:
// the guest is checked first, a customer's centre is «أضف مشروع» with a plus and opens the door the home
// feed's «اطلب خدمة» opens, everyone else keeps «أعلن» and the paid-ad form. The site's headerCta.test.ts
// reads the same lines, so a reworded one is a decision for both.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Code only: a line commented out must not satisfy a check that it is there.
String _homePageCode() => File('lib/ui/pages/home_page.dart')
    .readAsLinesSync()
    .where((String l) => !l.trimLeft().startsWith('//'))
    .join('\n');

/// The body of `String get publishLabel {…}` and friends: from the signature to the first closing brace at
/// the member's own indent.
String _member(String code, String signature) {
  final int start = code.indexOf(signature);
  expect(start, greaterThanOrEqualTo(0), reason: '«$signature» exists');
  final int end = code.indexOf('\n  }\n', start);
  return code.substring(start, end + 5);
}

void main() {
  final String code = _homePageCode();

  test('THE LABEL: a guest «دخول», then a customer «أضف مشروع», then everyone else «أعلن»', () {
    final String body = _member(code, 'String get publishLabel {');
    final int guest = body.indexOf("if (isGuestUser) return 'دخول';");
    final int customer = body.indexOf("if (isCustomer) return 'أضف مشروع';");
    final int rest = body.indexOf("return 'أعلن';");
    expect(guest, greaterThanOrEqualTo(0));
    expect(customer, greaterThan(guest), reason: 'a guest is a guest first');
    expect(rest, greaterThan(customer));
  });

  test('THE GLYPH: a plus for the customer, the guest\'s and the contractor\'s unchanged', () {
    final String body = _member(code, 'IconData get publishIcon {');
    final int guest = body.indexOf('if (isGuestUser) return Icons.login_outlined;');
    final int customer = body.indexOf('if (isCustomer) return Icons.add;');
    final int rest = body.indexOf('return Icons.campaign_outlined;');
    expect(guest, greaterThanOrEqualTo(0));
    expect(customer, greaterThan(guest));
    expect(rest, greaterThan(customer));
  });

  test('THE TAP: the guest signs in, the customer opens «طلب خدمة», everyone else the paid-ad form', () {
    final String body = _member(code, 'void openPrimaryAction() {');
    expect(
      RegExp(r'if \(isGuestUser\) \{\s*openSignIn\(\);\s*return;\s*\}\s*'
              r'if \(isCustomer\) \{\s*openRequestService\(\);\s*return;\s*\}\s*'
              r'openPublishAd\(\);')
          .hasMatch(body),
      isTrue,
      reason: body,
    );
  });

  test('A CONTRACTOR NEVER SEES THE PROJECT BUTTON: «أضف مشروع» is reachable through isCustomer only', () {
    expect(RegExp(r"'أضف مشروع'").allMatches(code).length, 1);
    expect(code, contains('bool get isCustomer => usersCubit.currentUserModel?.wasCustomer ?? false;'));
  });
}
