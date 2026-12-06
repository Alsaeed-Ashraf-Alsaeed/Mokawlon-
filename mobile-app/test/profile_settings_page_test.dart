// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "in the profile changing anything should be under a section and on the top are the
// activities", answered "edits on their own page"; then, of the header's tap-to-edit on the photo and the
// name: "this has to be in a profile edit page under a button called my profile". «حسابي» is the header
// (it shows, it edits nothing), the banners that ask for something, then «نشاطي»; two rows follow:
// «ملفي الشخصي» opens the profile's edits, «الإعدادات» the settings, help, legal, signing out and deletion.
// A guest keeps the help and legal rows on «حسابي». Held here, at the source (the page needs the whole
// signed-in shell to pump): which rows each group holds, which groups each screen draws, that the header
// has no door, and that the pushed pages redraw with the state they read.
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  // Code only: a line commented out must not satisfy a check that it is there.
  final String code = File('lib/ui/pages/profile_page.dart')
      .readAsLinesSync()
      .where((String l) => !l.trimLeft().startsWith('//'))
      .join('\n');

  /// The body of one member: from its signature to the next member at class level.
  String member(String signature) {
    final int at = code.indexOf(signature);
    expect(at, isNonNegative, reason: 'not found: $signature');
    final RegExpMatch? next = RegExp(r'\n  (?:@override|void |Widget |Future<|bool |String |UserModel)')
        .allMatches(code, at + signature.length)
        .cast<RegExpMatch?>()
        .firstWhere((RegExpMatch? m) => true, orElse: () => null);
    return code.substring(at, next?.start ?? code.length);
  }

  String title(String t) => "title: '$t'";

  const List<String> activities = <String>[
    'أطلب تنفيذ خدمة أو مشروع', 'إعلاناتي', 'عقاراتي', 'عروضي في السوق', 'المفضلة', 'الطلبات المحفوظة', 'دفاتر أفكاري',
    'عروضي',
  ];
  const List<String> edits = <String>[
    'الأسم', 'الصورة الشخصية', 'نبذة عني', 'المدينة', 'الخدمات التي أقدمها', 'سعر ساعة العمل',
    'صفحتي كما تظهر لطالب الخدمه',
  ];
  const List<String> settings = <String>['إعدادات الإشعارات', 'عرضي الافتراضي', 'متاح لاستقبال أعمال'];
  // The blocked list's tile and its page's bar are named by ONE constant (pwR5-A2, item 44): the block dialog's path sentence is
  // built from it, so a rename cannot strand the sentence.
  const String blockedTile = 'title: kBlockedAccountsTitle';

  test('«نشاطي» HOLDS THE ACTIVITIES AND NO EDIT', () {
    final String body = member('Widget _buildActivityGroup()');
    for (final String t in activities) {
      expect(body, contains(title(t)), reason: t);
    }
    for (final String t in <String>[...edits, ...settings]) {
      expect(body, isNot(contains(title(t))), reason: t);
    }
    // The two goods rows are one, the list of one's goods with its own «إضافة عرض» (owner, 14 Nov 2026); the order
    // and the hints are held where they are drawn (profile_activity_rows_test.dart).
    expect(code, isNot(contains(title('أضف عرضًا للسوق'))));
    // The words are drawn by the home strip's empty row, and by nothing on «حسابي»: a check that the profile page lacks a string that no screen draws would pass whatever the page held, so the row that
    // DOES draw it is read here (the owner's spelling, «ًا», as the form's page says it; the widget test of that row is in profile_activity_rows_test.dart).
    final String strip = File('lib/ui/widgets/marketplace/listings_carousel.dart').readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    expect(strip, contains("actionText: onAddListing == null ? null : 'أضف عرضًا للسوق'"));
    expect(strip, isNot(contains('أضف عرضاً للسوق')), reason: 'the old spelling');
    expect(code, isNot(contains('ListingFormPage(')));
  });

  test('THE EDITS AND THE SETTINGS ARE IN THEIR GROUPS, and the account group lost only the blocked accounts', () {
    final String profile = member('Widget _buildProfileGroup(UserModel user)') + member('Widget _buildWorkGroup(UserModel user)');
    for (final String t in edits) {
      expect(profile, contains(title(t)), reason: t);
    }
    // The portfolio tile is named by a constant: the idea gallery's empty state builds a contractor's path from it (pwR5-A2, L5).
    expect(member('Widget _buildWorkGroup(UserModel user)'), contains('title: kMyWorkTitle'));
    final String prefs = member('Widget _buildPreferencesGroup(UserModel user)');
    for (final String t in settings) {
      expect(prefs, contains(title(t)), reason: t);
    }
    expect(prefs, contains(blockedTile));
    final String account = member('Widget _buildAccountGroup()');
    for (final String t in <String>['تواصل معنا', 'الشكاوى', 'سياسة الخصوصية', 'الشروط والأحكام', 'متجر موثّق', 'حذف الحساب']) {
      expect(account, contains(title(t)), reason: t);
    }
    expect(account, isNot(contains(title('الحسابات المحظورة'))));
    expect(account, isNot(contains('kBlockedAccountsTitle')));
  });

  test('THE BLOCKED LIST IS INSIDE «الإعدادات», NOT ON «حسابي»: the path the block dialog gives is حسابي ← الإعدادات ← الحسابات المحظورة (pwR5-A2, item 44)', () {
    // Reached from «حسابي» only through the settings row: the tile is in the settings page's group, and none of what «حسابي» itself draws.
    expect(member('void _openSettings()'), contains('_buildPreferencesGroup(user)'));
    expect(member('Widget _buildPreferencesGroup(UserModel user)'), contains(blockedTile));
    for (final String signature in <String>[
      'Widget build(BuildContext context)', 'Widget _buildActivityGroup()', 'Widget _buildAccountEntries()', 'Widget _buildAccountGroup()',
      'Widget _buildProfileGroup(UserModel user)', 'Widget _buildWorkGroup(UserModel user)',
    ]) {
      final String body = member(signature);
      expect(body, isNot(contains('kBlockedAccountsTitle')), reason: signature);
      expect(body, isNot(contains('الحسابات المحظورة')), reason: signature);
    }
    // The three labels of the path are constants, and the path is composed from them, in this order.
    expect(code, contains("const String kProfileTabTitle = 'حسابي';"));
    expect(code, contains("const String kSettingsTitle = 'الإعدادات';"));
    expect(code, contains(r"const String kBlockedListPath = '$kProfileTabTitle\u00A0←\u00A0$kSettingsTitle\u00A0←\u00A0$kBlockedAccountsTitle';"));
    expect(code, contains("const String kMyWorkTitle = 'أعمالي و مشاريعي السابقة';"));
    expect(code, contains(r"const String kMyWorkPath = '$kProfileTabTitle\u00A0←\u00A0$kMyProfileTitle\u00A0←\u00A0$kMyWorkTitle';"));
    // The tab's label is the same constant (a rename of the tab reaches the sentence), and so is the blocked page's bar, and the
    // welcome notice's page of «حسابي» (N2: it drew the word on its own).
    String codeOf(String path) =>
        File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
    expect(codeOf('lib/ui/pages/home_page.dart'), contains('label: kProfileTabTitle,'));
    final String notices = codeOf('lib/ui/pages/notifications_page.dart');
    expect(notices, contains('AppTheme.appBar(context, kProfileTabTitle)'));
    expect(notices, isNot(contains("AppTheme.appBar(context, 'حسابي')")));
    final String blocked = codeOf('lib/ui/pages/blocked_accounts_page.dart');
    expect(blocked, contains("const String kBlockedAccountsTitle = 'الحسابات المحظورة';"));
    expect(blocked, contains('AppTheme.appBar(context, kBlockedAccountsTitle)'));
    // The dialog builds its sentence from the path constant, never from words of its own.
    final String sheet = codeOf('lib/ui/widgets/moderation/report_sheet.dart');
    expect(sheet, contains(r'من: $kBlockedListPath.'));
    expect(sheet, isNot(contains('صفحة "الحسابات المحظورة"')));
    expect(sheet, isNot(contains('داخل حسابي')));
  });

  test('«حسابي» DRAWS THE ACTIVITIES AND TWO ROWS, never an edit group; a guest keeps help and legal', () {
    final String build = member('Widget build(BuildContext context)');
    expect(build, contains('_buildActivityGroup()'));
    expect(build, contains('if (isGuestUser) _buildAccountGroup() else _buildAccountEntries(),'));
    for (final String g in <String>['_buildProfileGroup(', '_buildWorkGroup(', '_buildPreferencesGroup(']) {
      expect(build, isNot(contains(g)), reason: g);
    }
    expect(build.indexOf('_buildActivityGroup()'), lessThan(build.indexOf('_buildAccountEntries()')));
    final String entries = member('Widget _buildAccountEntries()');
    expect(entries, contains('title: kMyProfileTitle'));
    expect(entries, contains('onTap: _openMyProfile'));
    expect(entries, contains('title: kSettingsTitle'));
    expect(entries, contains('onTap: _openSettings'));
    expect(entries.indexOf('kMyProfileTitle'), lessThan(entries.indexOf('kSettingsTitle')));
    expect(code, contains("const String kMyProfileTitle = 'ملفي الشخصي';"));
    expect(code, contains("const String kSettingsTitle = 'الإعدادات';"));
  });

  test('THE HEADER ON «حسابي» HAS ONE DOOR, the camera on the avatar (owner, 12 Nov): no tap on the name, no pencil, no button', () {
    final String shell = File('lib/ui/widgets/profile/profile_shell.dart')
        .readAsLinesSync()
        .where((String l) => !l.trimLeft().startsWith('//'))
        .join('\n');
    final int from = shell.indexOf('class ProfileHeaderCard ');
    final int to = shell.indexOf('class ProfileGuestCard ');
    expect(from, isNonNegative);
    expect(to, greaterThan(from));
    final String header = shell.substring(from, to);
    for (final String door in <String>['InkWell', 'onPressed', 'onChangeAvatar', 'onEditName', 'Icons.edit_outlined']) {
      expect(header, isNot(contains(door)), reason: door);
    }
    expect('GestureDetector'.allMatches(header).length, 1, reason: 'the avatar is the card\'s only tap target');
    expect(header, contains('onChangePhoto'));
    expect(header, contains('Icons.photo_camera_outlined'));
    final String build = member('Widget build(BuildContext context)');
    final String card = build.substring(build.indexOf('ProfileHeaderCard('), build.indexOf('),', build.indexOf('ProfileHeaderCard(')));
    expect(card, isNot(contains('_openEditName')));
    expect(card, contains('onChangePhoto: _updateProfileImage'), reason: 'the camera is the same photo change as the «الصورة الشخصية» row');
  });

  test('«ملفي الشخصي» HOLDS THE PROFILE\'S EDITS, «الإعدادات» THE REST, and both redraw with this state', () {
    final String mine = member('void _openMyProfile()');
    for (final String g in <String>['_buildProfileGroup(user)', '_buildWorkGroup(user)']) {
      expect(mine, contains(g), reason: g);
    }
    for (final String g in <String>['_buildPreferencesGroup(', '_buildAccountGroup(']) {
      expect(mine, isNot(contains(g)), reason: g);
    }
    expect(mine, contains('_pushAccountPage(kMyProfileTitle,'));
    final String settings = member('void _openSettings()');
    for (final String g in <String>['_buildPreferencesGroup(user)', '_buildAccountGroup()']) {
      expect(settings, contains(g), reason: g);
    }
    for (final String g in <String>['_buildProfileGroup(', '_buildWorkGroup(']) {
      expect(settings, isNot(contains(g)), reason: g);
    }
    expect(settings, contains('_pushAccountPage(kSettingsTitle,'));
    final String push = member('void _pushAccountPage(');
    expect(push, contains('appBar: AppTheme.appBar(routeContext, title)'));
    expect(push, contains('valueListenable: _redraws'));
    expect(push, contains('bloc: usersCubit'));
    expect(push, contains('children: rows(_user)'));
    // Every setState of «حسابي» reaches the pushed routes.
    final String set = member('void setState(VoidCallback fn)');
    expect(set, contains('super.setState(fn);'));
    expect(set, contains('_redraws.value++;'));
  });
}
