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
import 'package:real_state/ui/widgets/request/verified_badge.dart';

/// `/me`'s body as the server sends it (me.ts), with the two marks chosen.
Map<String, dynamic> _me({required bool nafath, required bool fal, String status = 'unverified'}) => <String, dynamic>{
      'id': 'a-1', 'name': 'سلطان', 'imageUrl': null, 'kind': 'customer', 'city': 'الرياض', 'verificationStatus': status,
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

  // THE PLATFORM'S OWN SEAL (the owner, 27 Nov 2026: every viewer sees every badge, the own profile too): first of the header's marks once a moderator
  // confirmed the documents, and for that status alone.
  testWidgets('verified: the platform\'s seal first, then «نفاذ», then «فال» (right to left), with its word «موثّق»; pending, rejected and unverified draw none',
      (WidgetTester tester) async {
    await _pump(tester, userModelFromMe(_me(nafath: true, fal: true, status: 'verified')));
    final Finder marks = _key('profileHeaderMarks');
    expect(find.descendant(of: marks, matching: _key('officialBadge-mokawlon')), findsOneWidget);
    expect(find.descendant(of: marks, matching: find.text(OfficialMark.mokawlon.label)), findsOneWidget);
    expect(find.bySemanticsLabel(OfficialMark.mokawlon.meaning), findsOneWidget);
    final List<double> x = <double>[for (final String k in <String>['profileHeaderMokawlon', 'profileHeaderNafath', 'profileHeaderFal']) tester.getCenter(_key(k)).dx];
    expect(x[0] > x[1] && x[1] > x[2], isTrue, reason: 'platform, «نفاذ», «فال»: right to left (x: $x)');

    // The seal alone: the marks row is there for it.
    await _pump(tester, userModelFromMe(_me(nafath: false, fal: false, status: 'verified')));
    expect(<int>[_key('profileHeaderMokawlon').evaluate().length, _key('profileHeaderNafath').evaluate().length, _key('profileHeaderFal').evaluate().length], <int>[1, 0, 0]);
    expect(_key('profileHeaderMarks'), findsOneWidget);

    for (final String status in <String>['unverified', 'pending', 'rejected', 'platinum']) {
      await _pump(tester, userModelFromMe(_me(nafath: false, fal: false, status: status)));
      expect(_key('profileHeaderMokawlon'), findsNothing, reason: status);
      expect(_key('profileHeaderMarks'), findsNothing, reason: '$status: nothing to show');
      // «نفاذ» beside a status that is not verified: its own seal, and no platform seal.
      await _pump(tester, userModelFromMe(_me(nafath: true, fal: false, status: status)));
      expect(<int>[_key('profileHeaderMokawlon').evaluate().length, _key('profileHeaderNafath').evaluate().length], <int>[0, 1], reason: status);
    }
  });

  // ONE RULE FOR TWO PLACES (item 50): the header draws a seal exactly when the verification card, under it on the same page,
  // stops saying «غير موثق». Written against the two drawn widgets, not against `showsOfficialMark`, so a getter both of them
  // got wrong in the same way still fails here.
  testWidgets('the header draws a seal exactly when the card above the status word drops «غير موثق»', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 4800);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    for (final (bool nafath, bool fal) in <(bool, bool)>[(false, false), (true, false), (false, true), (true, true)]) {
      final UserModel u = userModelFromMe(_me(nafath: nafath, fal: fal))..wasCustomer = false;
      expect(u.verificationStatus.label, 'غير موثق', reason: 'the fixture is an unverified contractor');
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SingleChildScrollView(
                child: Column(children: <Widget>[
                  ProfileHeaderCard(user: u, isGuest: false, uploadingAvatar: false),
                  VerificationStatusCard(user: u, onSubmit: () {}),
                ]),
              ),
            ),
          ),
        ),
      ));
      final bool headerSeal = find.byType(OfficialBadge).evaluate().isNotEmpty;
      final bool cardBare = find.text('توثيق الحساب').evaluate().isNotEmpty;
      final bool cardSaysNot = find.text('توثيق الحساب: غير موثق').evaluate().isNotEmpty;
      expect(headerSeal, nafath || fal, reason: 'the header: nafath $nafath, fal $fal');
      expect(cardBare, headerSeal, reason: 'the card drops the word exactly when the header shows a seal (nafath $nafath, fal $fal)');
      expect(cardSaysNot, !headerSeal, reason: 'and says it exactly when the header shows none (nafath $nafath, fal $fal)');
    }
  });

  testWidgets('a guest, and an account not yet read, show no mark', (WidgetTester tester) async {
    await _pump(tester, userModelFromMe(_me(nafath: true, fal: true)), guest: true);
    expect(find.byType(OfficialBadge), findsNothing, reason: 'a guest');
    await _pump(tester, null);
    expect(find.byType(OfficialBadge), findsNothing, reason: 'not yet read');
  });
}
