// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 10 Nov 2026: "in the profile changing anything should be under a section and on the top are the
// activities", answered "edits on their own page". «حسابي» is the header, the banners that ask for something,
// then «نشاطي»; one row «تعديل حسابي والإعدادات» opens a page with every edit, the settings, help, legal,
// signing out and deletion. A guest keeps the help and legal rows on «حسابي». Held here, at the source (the
// page needs the whole signed-in shell to pump): which rows each group holds, which groups each screen draws,
// and that the pushed page redraws with the state it reads.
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
    'أطلب تنفيذ خدمة أو مشروع', 'إعلاناتي', 'عقاراتي', 'المفضلة', 'الطلبات المحفوظة', 'دفاتر أفكاري', 'عروضي',
    'عروضي في السوق', 'أضف عرضاً للسوق',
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

  test('«حسابي» DRAWS THE ACTIVITIES AND ONE ROW, never an edit group; a guest keeps help and legal', () {
    final String build = member('Widget build(BuildContext context)');
    expect(build, contains('_buildActivityGroup()'));
    expect(build, contains('if (isGuestUser) _buildAccountGroup() else _buildSettingsEntry(),'));
    for (final String g in <String>['_buildProfileGroup(', '_buildWorkGroup(', '_buildPreferencesGroup(']) {
      expect(build, isNot(contains(g)), reason: g);
    }
    expect(build.indexOf('_buildActivityGroup()'), lessThan(build.indexOf('_buildSettingsEntry()')));
    final String entry = member('Widget _buildSettingsEntry()');
    expect(entry, contains('title: kSettingsTitle'));
    expect(entry, contains('onTap: _openSettings'));
    expect(code, contains("const String kSettingsTitle = 'تعديل حسابي والإعدادات';"));
  });

  test('THE PUSHED PAGE HOLDS EVERY EDIT GROUP AND REDRAWS WITH THIS STATE', () {
    final String open = member('void _openSettings()');
    for (final String g in <String>['_buildProfileGroup(user)', '_buildWorkGroup(user)', '_buildPreferencesGroup(user)', '_buildAccountGroup()']) {
      expect(open, contains(g), reason: g);
    }
    expect(open, contains('valueListenable: _redraws'));
    expect(open, contains('bloc: usersCubit'));
    // Every setState of «حسابي» reaches the pushed route.
    final String set = member('void setState(VoidCallback fn)');
    expect(set, contains('super.setState(fn);'));
    expect(set, contains('_redraws.value++;'));
  });
}
