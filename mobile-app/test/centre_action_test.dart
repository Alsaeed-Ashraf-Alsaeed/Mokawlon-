// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "for the normal user add an add a project button so that they can add a project
// directly in the bottom nav bar" (answered: in the centre, instead of «أعلن», for normal users only).
// Then, later the same day: "add advert in the bottom [bar] move to the profile as a section and make a new
// bottom [tab] for notifications", and "pay the commission section in the profile remove it".
// Held here, in the source the bar is built from, because the shell needs a whole app around it to draw:
// a guest's centre is «دخول»; a customer's «أضف مشروع» left the bar (the owner, 16 Nov 2026, first-hand: «in the user
// app there is a bottom nav bar called add project remove it») for «مشاريعي»'s floating button; a contractor's bar has
// no centre; «أعلن» is a section of حسابي; «الإشعارات» is a tab. The site's headerCta.test.ts read the old lines: it
// is off until phase 2 (nobody touches webapp/ now), which owes it the new ones.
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

  test('THE LABEL: a guest\'s «دخول», and no «أضف مشروع» in the bar (the owner, 16 Nov 2026: «remove it»); no «أعلن»', () {
    expect(code, contains("String get publishLabel => 'دخول';"));
    expect(code, isNot(contains("'أضف مشروع'")), reason: 'a customer\'s centre left the bar');
    expect(code, isNot(contains("'أعلن'")), reason: '«أعلن» left the bar');
  });

  test('THE GLYPH: the guest\'s, no plus and no megaphone', () {
    expect(code, contains('IconData get publishIcon => Icons.login_outlined;'));
    expect(code, isNot(contains('Icons.campaign_outlined')));
  });

  test('THE TAP: the guest signs in; the paid-ad form is not the bar\'s', () {
    expect(code, contains('void openPrimaryAction() => openSignIn();'));
    expect(code, isNot(contains('SponsoredAdFormPage')));
    expect(code, isNot(contains('openPublishAd')));
  });

  test('ONLY A GUEST HAS A CENTRE: a customer\'s and a contractor\'s bars have none', () {
    expect(code, contains('bool get hasCentre => isGuestUser;'));
    final String tabs = _member(code, 'List<_HomeTab> get tabs {');
    final int early = tabs.indexOf('if (!hasCentre) return content;');
    final int centre = tabs.indexOf('id: _TabId.publish,');
    expect(early, greaterThanOrEqualTo(0));
    expect(centre, greaterThan(early), reason: 'no centre is built before the check');
  });

  test('«أضف مشروع» IS «مشاريعي»\'s FLOATING BUTTON now (the owner, 16 Nov 2026: «add a button to add a project instead of '
      'the one that we will delete»), opening the same form as «أطلب تنفيذ خدمة أو مشروع»', () {
    // «مشاريعي» is a screen of its own since 27 Nov 2026 (pathwalk item 51: its button hides while the list scrolls down, so it must know the
    // list): the profile hands it the form's door, and the screen holds the button and the list.
    final String open = _member(profile, 'Future<void> _openMyProjects() async {');
    expect(open, contains('child: MyProjectsPage(onAdd: _openAskService),'));
    final String screen = _code('lib/ui/pages/my_projects_page.dart');
    expect(screen, contains("key: const ValueKey<String>('myProjectsAdd'),"));
    expect(screen, contains('onPressed: widget.onAdd,'));
    expect(screen, contains("'أضف مشروع',"));
    expect(screen, contains('body: MyRequestsPage(onlyMine: true, scrollController: _scroll, listStand: _stand),'),
        reason: 'one way to a new project: none in the empty list');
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
