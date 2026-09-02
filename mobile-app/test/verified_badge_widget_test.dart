import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/ui/widgets/request/verified_badge.dart';

/// The badge is the user-visible end of the whole verification feature. These
/// assert the one property that matters: it appears for exactly one status and
/// nothing else. The app previously drew this mark in two places for anyone who
/// typed a non-empty string into a signup field.

UserModel _user(String? status, {bool wasCustomer = false}) {
  return UserModel.fromJson(<String, dynamic>{
    'phone': '+966500000001',
    'name': 'مقاول',
    'wasCustomer': wasCustomer,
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
  group('VerifiedBadge', () {
    testWidgets('shows for a verified contractor', (WidgetTester tester) async {
      await _pump(tester, VerifiedBadge(user: _user('verified')));
      expect(find.byIcon(Icons.verified), findsOneWidget);
    });

    testWidgets('shows nothing for every other status',
        (WidgetTester tester) async {
      for (final String? status in <String?>[
        null, 'unverified', 'pending', 'rejected', 'platinum',
      ]) {
        await _pump(tester, VerifiedBadge(user: _user(status)));
        expect(find.byIcon(Icons.verified), findsNothing,
            reason: 'status "$status" must not draw a badge');
      }
    });

    testWidgets('pending never leaks a half-badge to other people',
        (WidgetTester tester) async {
      // Otherwise a contractor buys credibility by submitting something that
      // never passes.
      await _pump(tester, VerifiedBadge(user: _user('pending')));
      expect(find.byType(Icon), findsNothing);
      expect(find.textContaining('قيد'), findsNothing);
    });

    testWidgets('the labelled form says موثق', (WidgetTester tester) async {
      await _pump(tester,
          VerifiedBadge(user: _user('verified'), showLabel: true));
      expect(find.text('موثق'), findsOneWidget);
    });
  });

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
    });
  });
}
