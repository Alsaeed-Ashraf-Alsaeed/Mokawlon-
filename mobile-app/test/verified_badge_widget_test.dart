import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/ui/widgets/request/verified_badge.dart';

// The verification card is the owner's own view of where the check stands, in every state. What OTHER people see of a verified
// account is the platform's seal, `OfficialBadge(OfficialMark.mokawlon)`, drawn for exactly one status and nothing else: that
// property is held where the seal stands, in official_seal_sites_test.dart (the directory card, the contractor's page, the home
// strip, the gallery), and beside the screens that have their own suites (the public profile, the property and goods pages, the chat
// card, «حسابي»'s header). The app previously drew a plain tick in two places for anyone who typed a non-empty string into a signup
// field; that widget, `VerifiedBadge`, is gone.

UserModel _user(String? status, {bool wasCustomer = false, bool nafath = false, bool fal = false}) {
  return UserModel.fromJson(<String, dynamic>{
    'phone': '+966500000001',
    'name': 'مقاول',
    'wasCustomer': wasCustomer,
    'nafathVerified': nafath,
    'falVerified': fal,
    if (status != null) 'verificationStatus': status,
  });
}

Future<void> _pump(WidgetTester tester, Widget child) {
  return tester.pumpWidget(
    ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: SingleChildScrollView(child: child)),
        ),
      ),
    ),
  );
}

void main() {
  group('VerificationStatusCard', () {
    testWidgets('offers submission when unverified', (WidgetTester tester) async {
      await _pump(tester, VerificationStatusCard(
          user: _user('unverified'), onSubmit: () {}));
      expect(find.text('وثّق حسابك'), findsOneWidget);
    });

    testWidgets('offers a retry after a rejection, and says why',
        (WidgetTester tester) async {
      final UserModel rejected = UserModel.fromJson(<String, dynamic>{
        'phone': '+966500000001', 'name': 'مقاول', 'wasCustomer': false,
        'verificationStatus': 'rejected',
        'verificationNote': 'رقم السجل التجاري يتكون من 10 أرقام',
      });
      await _pump(tester,
          VerificationStatusCard(user: rejected, onSubmit: () {}));

      expect(find.text('إعادة إرسال الطلب'), findsOneWidget);
      // A rejection the contractor cannot act on is a dead end.
      expect(find.textContaining('10 أرقام'), findsOneWidget);
    });

    testWidgets('offers nothing while under review', (WidgetTester tester) async {
      await _pump(tester,
          VerificationStatusCard(user: _user('pending'), onSubmit: () {}));
      expect(find.text('وثّق حسابك'), findsNothing);
      expect(find.text('إعادة إرسال الطلب'), findsNothing);
      // Appears twice by design: once in the heading, once in the explanation.
      expect(find.textContaining('قيد المراجعة'), findsWidgets);
    });

    testWidgets('offers nothing once verified', (WidgetTester tester) async {
      await _pump(tester,
          VerificationStatusCard(user: _user('verified'), onSubmit: () {}));
      expect(find.text('وثّق حسابك'), findsNothing);
    });

    testWidgets('renders nothing at all for a customer',
        (WidgetTester tester) async {
      // None of this applies to them.
      await _pump(tester, VerificationStatusCard(
          user: _user('unverified', wasCustomer: true), onSubmit: () {}));
      expect(find.byType(Text), findsNothing);
      // A customer's Nafath seal is the header's business: the card still draws nothing for them.
      await _pump(tester, VerificationStatusCard(
          user: _user('unverified', wasCustomer: true, nafath: true, fal: true), onSubmit: () {}));
      expect(find.byType(Text), findsNothing);
    });
  });

  // THE HEADING RULE (the owner's path walk, item 50: «غير موثق» under a «نفاذ» seal says two opposite things). Only the status
  // WORD is hidden, and only for an UNVERIFIED account that shows a seal; the card, its text and the button that asks for the
  // platform's own check stay, because that is the way to ask for it.
  group('VerificationStatusCard: the heading beside a seal', () {
    const String bare = 'توثيق الحساب';
    // Since legal issue 17 the card never promises the contractor that customers will see their verification (the platform's «موثّق»
    // is drawn nowhere): it says who reviews the document.
    const String unverifiedText = 'أرسل رقم سجلك التجاري أو وثيقة العمل الحر ليراجعها فريق مقاولون.';
    const String pendingText = 'استلمنا طلبك وهو قيد المراجعة. سنخطرك فور صدور القرار.';

    UserModel user(String status, {required bool nafath, required bool fal, String note = ''}) => UserModel.fromJson(<String, dynamic>{
          'phone': '+966500000001', 'name': 'مقاول', 'wasCustomer': false, 'verificationStatus': status,
          'nafathVerified': nafath, 'falVerified': fal, if (note.isNotEmpty) 'verificationNote': note,
        });

    testWidgets('UNVERIFIED with «نفاذ», with «فال», with both: the heading is «توثيق الحساب» alone, the text and the button stay',
        (WidgetTester tester) async {
      for (final (bool nafath, bool fal) in <(bool, bool)>[(true, false), (false, true), (true, true)]) {
        int asked = 0;
        await _pump(tester, VerificationStatusCard(user: user('unverified', nafath: nafath, fal: fal), onSubmit: () => asked++));
        final String why = 'nafath $nafath, fal $fal';
        expect(find.text(bare), findsOneWidget, reason: why);
        expect(find.textContaining('غير موثق'), findsNothing, reason: why);
        expect(find.textContaining('$bare:'), findsNothing, reason: '$why: no status word after the heading');
        expect(find.text(unverifiedText), findsOneWidget, reason: '$why: the text stays');
        expect(find.text('وثّق حسابك'), findsOneWidget, reason: '$why: the way to ask for the platform\'s check stays');
        await tester.tap(find.text('وثّق حسابك'));
        expect(asked, 1, reason: '$why: and it still asks');
      }
    });

    testWidgets('UNVERIFIED with no seal keeps «توثيق الحساب: غير موثق» (the control)', (WidgetTester tester) async {
      await _pump(tester, VerificationStatusCard(user: user('unverified', nafath: false, fal: false), onSubmit: () {}));
      expect(find.text('$bare: غير موثق'), findsOneWidget);
      expect(find.text(bare), findsNothing);
      expect(find.text(unverifiedText), findsOneWidget);
      expect(find.text('وثّق حسابك'), findsOneWidget);
    });

    testWidgets('PENDING, REJECTED and VERIFIED read as they did, with a seal and without', (WidgetTester tester) async {
      for (final bool seal in <bool>[true, false]) {
        await _pump(tester, VerificationStatusCard(user: user('pending', nafath: seal, fal: seal), onSubmit: () {}));
        expect(find.text('$bare: قيد المراجعة'), findsOneWidget, reason: 'pending, seal $seal');
        expect(find.text(pendingText), findsOneWidget);
        expect(find.text('وثّق حسابك'), findsNothing);
        expect(find.text('إعادة إرسال الطلب'), findsNothing);

        await _pump(tester, VerificationStatusCard(user: user('rejected', nafath: seal, fal: seal, note: 'السجل غير واضح'), onSubmit: () {}));
        expect(find.text('$bare: مرفوض'), findsOneWidget, reason: 'rejected, seal $seal');
        expect(find.text('السجل غير واضح'), findsOneWidget);
        expect(find.text('إعادة إرسال الطلب'), findsOneWidget, reason: 'a rejected account still resends');

        await _pump(tester, VerificationStatusCard(user: user('verified', nafath: seal, fal: seal), onSubmit: () {}));
        expect(find.text('$bare: موثق'), findsOneWidget, reason: 'verified, seal $seal');
        expect(find.text('وثّق حسابك'), findsNothing);
      }
    });

    test('showsOfficialMark is «نفاذ» or «فال» and nothing else, and no status moves it', () {
      for (final (bool nafath, bool fal, bool shows) in <(bool, bool, bool)>[
        (false, false, false), (true, false, true), (false, true, true), (true, true, true),
      ]) {
        for (final String status in <String>['unverified', 'pending', 'rejected', 'verified']) {
          expect(user(status, nafath: nafath, fal: fal).showsOfficialMark, shows, reason: '$status, nafath $nafath, fal $fal');
        }
      }
    });
  });
}
