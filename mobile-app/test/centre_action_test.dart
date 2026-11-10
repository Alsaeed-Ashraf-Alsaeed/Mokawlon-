// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "for the normal user add an add a project button so that they can add a project
// directly in the bottom nav bar" (answered: in the centre, instead of «أعلن», for normal users only).
// Then, later the same day: "add advert in the bottom [bar] move to the profile as a section and make a new
// bottom [tab] for notifications", and "pay the commission section in the profile remove it".
// Held here, in the source the bar is built from, because the shell needs a whole app around it to draw:
// a guest's centre is «دخول», a customer's «أضف مشروع» with a plus (the door the home feed's «اطلب خدمة»
// opens), a contractor's bar has no centre; «أعلن» is a section of حسابي; «الإشعارات» is a tab. The site's
// headerCta.test.ts reads the same lines, so a reworded one is a decision for both.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Code only: a line commented out must not satisfy a check that it is there.
String _code(String path) => File(path)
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
  final String code = _code('lib/ui/pages/home_page.dart');
  final String profile = _code('lib/ui/pages/profile_page.dart');

  test('THE LABEL: a guest «دخول», everyone else who has a centre «أضف مشروع»; no «أعلن» in the bar', () {
    final String body = _member(code, 'String get publishLabel {');
    final int guest = body.indexOf("if (isGuestUser) return 'دخول';");
    final int customer = body.indexOf("return 'أضف مشروع';");
    expect(guest, greaterThanOrEqualTo(0));
    expect(customer, greaterThan(guest), reason: 'a guest is a guest first');
    expect(code, isNot(contains("'أعلن'")), reason: '«أعلن» left the bar');
  });

  test('THE GLYPH: a plus for the customer, the guest\'s unchanged, no megaphone', () {
    final String body = _member(code, 'IconData get publishIcon {');
    final int guest = body.indexOf('if (isGuestUser) return Icons.login_outlined;');
    final int customer = body.indexOf('return Icons.add;');
    expect(guest, greaterThanOrEqualTo(0));
    expect(customer, greaterThan(guest));
    expect(code, isNot(contains('Icons.campaign_outlined')));
  });

  test('THE TAP: the guest signs in, the customer opens «طلب خدمة»; the paid-ad form is not the bar\'s', () {
    final String body = _member(code, 'void openPrimaryAction() {');
    expect(
      RegExp(r'if \(isGuestUser\) \{\s*openSignIn\(\);\s*return;\s*\}\s*openRequestService\(\);\s*\}')
          .hasMatch(body),
      isTrue,
      reason: body,
    );
    expect(code, isNot(contains('SponsoredAdFormPage')));
    expect(code, isNot(contains('openPublishAd')));
  });

  test('A CONTRACTOR HAS NO CENTRE: the button is drawn for a guest or a known customer only', () {
    expect(code, contains('bool get hasCentre => isGuestUser || isCustomer;'));
    expect(code, contains('bool get isCustomer => usersCubit.currentUserModel?.wasCustomer ?? false;'));
    final String tabs = _member(code, 'List<_HomeTab> get tabs {');
    final int early = tabs.indexOf('if (!hasCentre) return content;');
    final int centre = tabs.indexOf('id: _TabId.publish,');
    expect(early, greaterThanOrEqualTo(0));
    expect(centre, greaterThan(early), reason: 'no centre is built before the check');
    expect(RegExp(r"'أضف مشروع'").allMatches(code).length, 1);
  });

  test('«الإشعارات» IS A TAB: signed in only, after the chats, the inbox in its tab form, with a count', () {
    final String tabs = _member(code, 'List<_HomeTab> get tabs {');
    final int chats = tabs.indexOf('id: _TabId.chats,');
    final int inbox = tabs.indexOf('id: _TabId.notifications,');
    final int profileTab = tabs.indexOf('id: _TabId.profile,');
    expect(chats, greaterThanOrEqualTo(0));
    expect(inbox, greaterThan(chats));
    expect(profileTab, greaterThan(inbox));
    final String entry = tabs.substring(tabs.lastIndexOf('if (', inbox), profileTab);
    expect(entry, contains('if (!isGuestUser)'), reason: 'a guest has no inbox');
    expect(entry, contains("label: 'الإشعارات',"));
    expect(entry, contains('builder: (context) => const NotificationsPage(asTab: true),'));
    expect(
      RegExp(r'destinations\[i\]\.id == _TabId\.notifications\)\s*'
              r'(?:\s*//[^\n]*)?\s*NavigationDestination\(\s*'
              r'icon: NotificationsUnreadBadge\(child: Icon\(destinations\[i\]\.icon\)\),\s*'
              r'selectedIcon: NotificationsUnreadBadge\(')
          .hasMatch(code),
      isTrue,
      reason: 'both icons carry the inbox count',
    );
  });

  test('THE TAB DRAWN IS HELD BY NAME: a tab inserted before it never hands its page to a neighbour', () {
    expect(code, contains('_TabId currentTab = _TabId.home;'));
    expect(code, contains('int get currentIndex => indexOf(currentTab);'));
    expect(code, contains('final Set<_TabId> visitedTabs = <_TabId>{_TabId.home};'));
    final String select = _member(code, 'void selectTab(int index) {');
    expect(select, contains('currentTab = target;'));
    expect(select, contains('visitedTabs.add(target);'));
    expect(code, contains('key: ValueKey<_TabId>(id),'));
    expect(code, contains('visitedTabs.contains(id) ? builder(context)'));
  });

  test('«أعلن» IS A SECTION OF حسابي: every signed-in account, opening the paid-ad form', () {
    expect(profile, contains('if (_isSignedIn) _buildAdvertiseGroup(),'));
    final String group = _member(profile, 'Widget _buildAdvertiseGroup() {');
    expect(group, contains("title: 'أعلن',"));
    expect(group, contains('onTap: _openPublishAd,'));
    final String open = _member(profile, 'void _openPublishAd() {');
    expect(open, contains('if (user == null) {'), reason: 'never a form without its author');
    expect(open, contains('SponsoredAdFormPage(user: user, cubit: usersCubit)'));
  });

  test('«دفع العمولة» IS GONE: no calculator, no IBAN, no Salla link, anywhere in the app', () {
    expect(File('lib/ui/widgets/home/commission_panel.dart').existsSync(), isFalse);
    for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
      if (f is! File || !f.path.endsWith('.dart')) continue;
      final String text = _code(f.path);
      for (final String gone in <String>['CommissionPanel', 'دفع العمولة', 'حساب العمولة', 'salla.sa', 'IBAN']) {
        expect(text, isNot(contains(gone)), reason: '${f.path} still holds «$gone»');
      }
    }
  });
}
