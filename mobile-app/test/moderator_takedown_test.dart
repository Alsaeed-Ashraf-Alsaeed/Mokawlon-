// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G3 (owner, 6 Nov: "Hide it, keep the record"): a listed moderator takes LIVE content down from
// its page through the review door's rejection, with a reason the owner reads. Pinned: who sees
// the control, what is live, the reason's bound, and each of the door's answers.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/ui/widgets/moderator_elevation.dart';
import 'package:real_state/ui/widgets/moderator_takedown.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The site's words, written out so a word that drifts fails here.
const Map<String, String> _siteCopy = <String, String>{
  'open': 'إخفاء المحتوى',
  'reason': 'سبب الإخفاء (يصل لصاحب الإعلان)',
  'hide': 'إخفاء',
  'cancel': 'إلغاء',
  'done': 'تم إخفاء المحتوى',
  'notElevated': 'فعّل صلاحيات الإشراف أولاً',
  'failed': 'تعذر إخفاء المحتوى',
};

const Key _button = ValueKey<String>('moderator-takedown');
const Key _field = ValueKey<String>('takedown-note');
const Key _hide = ValueKey<String>('takedown-hide');

/// A page holding the control, pushed over a home, so a successful hide can be seen to leave it.
Future<void> _pump(WidgetTester tester, {bool live = true, required Future<void> Function(String) hide}) async {
  await tester.pumpWidget(ScreenUtilInit(
    key: UniqueKey(),
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext c) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(c).push(MaterialPageRoute<void>(
              builder: (_) => Scaffold(
                appBar: AppBar(actions: <Widget>[ModeratorTakedownButton(live: live, hide: hide)]),
                body: const Text('the page'),
              ),
            )),
            child: const Text('home'),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('home'));
  await tester.pumpAndSettle();
}

/// Past the toast's four seconds, so no timer outlives the test.
Future<void> _drain(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 5));
  await tester.pumpAndSettle();
}

Future<void> _typeAndHide(WidgetTester tester, String note) async {
  await tester.tap(find.byKey(_button));
  await tester.pumpAndSettle();
  await tester.enterText(find.byKey(_field), note);
  await tester.pump();
  await tester.tap(find.byKey(_hide));
  await tester.pump();
  await tester.pump();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    ModeratorSession.instance.forget();
  });
  tearDown(() => ModeratorSession.instance.forget());

  test('the words are the site\'s, and the bound is 3..300, trimmed', () {
    expect(kTakedownCopy, _siteCopy);
    expect(kTakedownNoteMin, 3);
    expect(kTakedownNoteMax, 300);
    expect(takedownNote(''), isNull);
    expect(takedownNote('  ab  '), isNull);
    expect(takedownNote('   \n '), isNull);
    expect(takedownNote('  abc  '), 'abc');
    expect(takedownNote(' مخا '), 'مخا');
    expect(takedownNote('x' * 300), 'x' * 300);
    expect(takedownNote('${'x' * 301} '), 'x' * 300);
  });

  test('live is approved, or an open request the API names', () {
    Property p(String s) => Property.fromJson(<String, dynamic>{'title': 't', 'status': s}, id: 'p');
    Listing l(String s) => Listing.fromJson(<String, dynamic>{'title': 't', 'status': s}, id: 'l');
    SponsoredAd a(String s) => SponsoredAd.fromJson(<String, dynamic>{'status': s}, id: 'a');
    expect(<bool>[for (final String s in <String>['approved', 'pending', 'rejected']) propertyIsLive(p(s))], <bool>[true, false, false]);
    expect(<bool>[for (final String s in <String>['approved', 'pending', 'rejected']) listingIsLive(l(s))], <bool>[true, false, false]);
    expect(<bool>[for (final String s in <String>['approved', 'pending', 'rejected']) adIsLive(a(s))], <bool>[true, false, false]);
    AskedService r(AskedServiceStatus s, String apiId) => AskedService(
          customerName: 'عميل', customerImageUrl: '', customerPhone: '', serviceDetails: 'd',
          date: '2026-08-20 10:00:00.000', location: 'الرياض',
        )
          ..status = s
          ..apiId = apiId;
    for (final AskedServiceStatus s in AskedServiceStatus.values) {
      expect(requestIsLive(r(s, 'b6f6a2e0-3c1d-4e5f-8a9b-0c1d2e3f4a5b')), s == AskedServiceStatus.open, reason: s.name);
    }
    expect(requestIsLive(r(AskedServiceStatus.open, '')), isFalse);
  });

  testWidgets('no control for anyone not on the list, nor on content that is not live', (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: false, elevated: true);
    await _pump(tester, hide: (_) async {});
    expect(find.byKey(_button), findsNothing);
    ModeratorSession.instance.standing(listed: true, elevated: true);
    await _pump(tester, live: false, hide: (_) async {});
    expect(find.byKey(_button), findsNothing);
    await _pump(tester, hide: (_) async {});
    expect(find.byKey(_button), findsOneWidget);
    expect(tester.widget<IconButton>(find.byKey(_button)).tooltip, 'إخفاء المحتوى');
  });

  testWidgets('«إخفاء» waits for three characters; «إلغاء» sends nothing', (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: true, elevated: true);
    final List<String> sent = <String>[];
    await _pump(tester, hide: (String n) async => sent.add(n));
    await tester.tap(find.byKey(_button));
    await tester.pumpAndSettle();
    expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsOneWidget);
    expect(tester.widget<TextField>(find.byKey(_field)).maxLength, 300);
    await tester.enterText(find.byKey(_field), '  ab ');
    await tester.pump();
    expect(tester.widget<TextButton>(find.byKey(_hide)).onPressed, isNull);
    await tester.enterText(find.byKey(_field), '  abc ');
    await tester.pump();
    expect(tester.widget<TextButton>(find.byKey(_hide)).onPressed, isNotNull);
    await tester.tap(find.text('إلغاء'));
    await tester.pumpAndSettle();
    expect(sent, isEmpty);
    expect(find.text('the page'), findsOneWidget);
  });

  testWidgets('a hide sends the trimmed reason, says so, and leaves the page', (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: true, elevated: true);
    final List<String> sent = <String>[];
    await _pump(tester, hide: (String n) async => sent.add(n));
    await _typeAndHide(tester, '  مخالف لشروط النشر  ');
    expect(sent, <String>['مخالف لشروط النشر']);
    expect(find.text('تم إخفاء المحتوى'), findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('the page'), findsNothing);
    expect(find.text('home'), findsOneWidget);
    await _drain(tester);
  });

  testWidgets('without the step-up: the gate, before any reason is asked', (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: true, elevated: false);
    final List<String> sent = <String>[];
    await _pump(tester, hide: (String n) async => sent.add(n));
    await tester.tap(find.byKey(_button));
    await tester.pump();
    expect(find.text('فعّل صلاحيات الإشراف أولاً'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.byKey(_field), findsNothing);
    expect(find.byType(ModeratorGate), findsOneWidget);
    expect(sent, isEmpty);
    await _drain(tester);
  });

  testWidgets('the door\'s 403 is the gate; the page stays', (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: true, elevated: true);
    await _pump(tester, hide: (_) async => throw const ApiException(403, 'forbidden'));
    await _typeAndHide(tester, 'سبب كاف');
    expect(find.text('فعّل صلاحيات الإشراف أولاً'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.byType(ModeratorGate), findsOneWidget);
    expect(ModeratorSession.instance.isElevated, isFalse);
    expect(find.text('تم إخفاء المحتوى'), findsNothing);
    await _drain(tester);
  });

  for (final Object failure in <Object>[
    const ApiException(404, 'not_found'),
    const ApiException(409, 'conflict'),
    const ApiException(500, 'internal'),
    Exception('offline'),
  ]) {
    testWidgets('any other answer ($failure) says it failed and keeps the page', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      await _pump(tester, hide: (_) async => throw failure);
      await _typeAndHide(tester, 'سبب كاف');
      expect(find.text('تعذر إخفاء المحتوى'), findsOneWidget);
      expect(find.text('تم إخفاء المحتوى'), findsNothing);
      await tester.pumpAndSettle();
      expect(find.text('the page'), findsOneWidget);
      expect(find.byType(ModeratorGate), findsNothing);
      await _drain(tester);
    });
  }
}
