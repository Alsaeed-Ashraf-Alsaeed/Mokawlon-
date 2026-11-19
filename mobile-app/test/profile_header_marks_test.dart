// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «حسابي»'s header draws the account's own official marks under its name (the owner, 19 Nov 2026, first-hand:
// «verification badges should appear in the user profile page so if the current user pressed profile they can see it»):
// «نفاذ» once verified through النفاذ الوطني, «فال» while a broker's FAL is current, both read from `/me`.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/ui/widgets/badges/official_badge.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';

/// `/me`'s body as the server sends it (me.ts), with the two marks chosen.
Map<String, dynamic> _me({required bool nafath, required bool fal}) => <String, dynamic>{
      'id': 'a-1', 'name': 'سلطان', 'imageUrl': null, 'kind': 'customer', 'city': 'الرياض', 'verified': false,
      'verifiedAt': null, 'nafathVerified': nafath, 'falVerified': fal, 'emailVerified': false, 'isModerator': false,
    };

Future<void> _pump(WidgetTester tester, UserModel? user, {bool guest = false}) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  return tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: ProfileHeaderCard(user: user, isGuest: guest, uploadingAvatar: false))),
      ),
    ),
  ));
}

/// The role pill, whichever role `/me` maps to.
final Finder _role = find.byWidgetPredicate((Widget w) => w is Text && (w.data == 'مقاول' || w.data == 'صاحب مشروع أو عقار'));

Finder _key(String k) => find.byKey(ValueKey<String>(k));

void main() {
  test("/me's falVerified and nafathVerified reach the account, each on its own", () {
    for (final (bool nafath, bool fal) in <(bool, bool)>[(true, true), (true, false), (false, true), (false, false)]) {
      final UserModel u = userModelFromMe(_me(nafath: nafath, fal: fal));
      expect(<bool>[u.nafathVerified, u.falVerified], <bool>[nafath, fal], reason: 'nafath $nafath, fal $fal');
    }
    expect(userModelFromMe(_me(nafath: false, fal: false)..['falVerified'] = 'true').falVerified, isFalse,
        reason: 'a mark is a real boolean, not a word');
    for (final Object? odd in <Object?>['true', 1, null]) {
      expect(UserModel.fromJson(<String, dynamic>{'falVerified': odd}).falVerified, isFalse, reason: 'the model reads «$odd» as no mark');
    }
    expect(UserModel.fromJson(<String, dynamic>{'falVerified': true}).falVerified, isTrue, reason: 'the control');
    expect(UserModel.fromJson(<String, dynamic>{'falVerified': true}).toJson().containsKey('falVerified'), isFalse,
        reason: "the server's mark is never sent back");
  });

  testWidgets('both marks under the name, above the role, each with its logo and word', (WidgetTester tester) async {
    await _pump(tester, userModelFromMe(_me(nafath: true, fal: true)));
    final Finder marks = _key('profileHeaderMarks');
    expect(find.descendant(of: marks, matching: _key('officialBadge-nafath')), findsOneWidget);
    expect(find.descendant(of: marks, matching: _key('officialBadge-fal')), findsOneWidget);
    expect(find.descendant(of: marks, matching: find.text(OfficialMark.nafath.label)), findsOneWidget);
    expect(find.descendant(of: marks, matching: find.text(OfficialMark.fal.label)), findsOneWidget);
    expect(tester.getRect(marks).top, greaterThanOrEqualTo(tester.getRect(find.text('سلطان')).bottom), reason: 'under the name');
    expect(tester.getRect(marks).bottom, lessThanOrEqualTo(tester.getRect(_role).top), reason: 'above the role');
    expect(find.bySemanticsLabel(OfficialMark.nafath.meaning), findsOneWidget);
    expect(find.bySemanticsLabel(OfficialMark.fal.meaning), findsOneWidget);
  });

  testWidgets('Nafath alone, FAL alone, and neither', (WidgetTester tester) async {
    await _pump(tester, userModelFromMe(_me(nafath: true, fal: false)));
    expect(<int>[_key('profileHeaderNafath').evaluate().length, _key('profileHeaderFal').evaluate().length], <int>[1, 0]);
    await _pump(tester, userModelFromMe(_me(nafath: false, fal: true)));
    expect(<int>[_key('profileHeaderNafath').evaluate().length, _key('profileHeaderFal').evaluate().length], <int>[0, 1]);
    await _pump(tester, userModelFromMe(_me(nafath: false, fal: false)));
    expect(_key('profileHeaderMarks'), findsNothing);
    expect(find.byType(OfficialBadge), findsNothing);
  });

  testWidgets('a guest, and an account not yet read, show no mark', (WidgetTester tester) async {
    await _pump(tester, userModelFromMe(_me(nafath: true, fal: true)), guest: true);
    expect(find.byType(OfficialBadge), findsNothing, reason: 'a guest');
    await _pump(tester, null);
    expect(find.byType(OfficialBadge), findsNothing, reason: 'not yet read');
  });
}
