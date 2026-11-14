// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
    'أعمالي و مشاريعي السابقة', 'صفحتي كما تظهر لطالب الخدمه',
  ];
  const List<String> settings = <String>['إعدادات الإشعارات', 'عرضي الافتراضي', 'متاح لاستقبال أعمال', 'الحسابات المحظورة'];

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
    expect(code, isNot(contains(title('أضف عرضاً للسوق'))));
    expect(code, isNot(contains('ListingFormPage(')));
  });

  test('THE EDITS AND THE SETTINGS ARE IN THEIR GROUPS, and the account group lost only the blocked accounts', () {
    final String profile = member('Widget _buildProfileGroup(UserModel user)') + member('Widget _buildWorkGroup(UserModel user)');
    for (final String t in edits) {
      expect(profile, contains(title(t)), reason: t);
    }
    final String prefs = member('Widget _buildPreferencesGroup(UserModel user)');
    for (final String t in settings) {
      expect(prefs, contains(title(t)), reason: t);
    }
    final String account = member('Widget _buildAccountGroup()');
    for (final String t in <String>['تواصل معنا', 'الشكاوى', 'سياسة الخصوصية', 'الشروط والأحكام', 'متجر موثّق', 'حذف الحساب']) {
      expect(account, contains(title(t)), reason: t);
    }
    expect(account, isNot(contains(title('الحسابات المحظورة'))));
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
