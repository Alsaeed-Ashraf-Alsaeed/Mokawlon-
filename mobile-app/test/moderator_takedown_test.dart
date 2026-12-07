// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G3 (owner, 6 Nov: "Hide it, keep the record"): a listed moderator takes LIVE content down from
// its page through the review door's rejection, with a reason the owner reads. Pinned: who sees
// the control, what is live, the reason's bound, and each of the door's answers.
import 'dart:io';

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

import 'moderator_note_box_support.dart';

/// The site's words, written out so a word that drifts fails here.
const Map<String, String> _siteCopy = <String, String>{
  'open': 'إخفاء المحتوى',
  'reason': 'سبب الإخفاء (يصل لصاحب الإعلان)',
  'hide': 'إخفاء',
  'cancel': 'إلغاء',
  'done': 'تم إخفاء المحتوى',
  'notElevated': 'فعّل صلاحيات الإشراف أولاً',
  'failed': 'تعذر إخفاء المحتوى',
  // Q3 (the owner, 28 Nov): the app's own sentence, written out word for word. The site keeps its own copy of it.
  'changed': 'تغيّرت حالة هذا المحتوى قبل قرارك — لم يُحفظ قرارك',
  // N4 (offrw walkfix, the walk of 7 Dec 2026): a PROJECT's box. The app's own while the site is paused; its entry is in the site's CATCH-UP.
  'reasonProject': 'سبب الإخفاء (يصل لصاحب المشروع)',
};

/// W7 (the owner's words of 30 Nov 2026, modcancel MC-APP-OFFERS), written out byte for byte.
const String _w7 = 'إخفاء المشروع يلغيه ويلغي العروض عليه والمعاينات المحجوزة، ويصل إشعار بذلك لصاحبه وللمقاولين، ولا يمكن التراجع عنه';

const Key _warning = ValueKey<String>('takedown-warning');
const Key _button = ValueKey<String>('moderator-takedown');
const Key _field = ValueKey<String>('takedown-note');
const Key _hide = ValueKey<String>('takedown-hide');

/// A page holding the control, pushed over a home, so a successful hide can be seen to leave it.
Future<void> _pump(WidgetTester tester, {bool live = true, String? warning, String? reasonLabel, required Future<void> Function(String) hide}) async {
  await tester.pumpWidget(ScreenUtilInit(
    key: UniqueKey(),
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext c) => Scaffold(
          body: TextButton(
            onPressed: () => Navigator.of(c).push(MaterialPageRoute<void>(
              builder: (_) => Scaffold(
                // Built as the property, listing and advert pages build it, with no `warning` argument at all, unless a case gives one: an explicit
                // null would hide a default that draws a warning on every kind.
                appBar: AppBar(actions: <Widget>[
                  warning == null && reasonLabel == null
                      ? ModeratorTakedownButton(live: live, hide: hide)
                      : ModeratorTakedownButton(live: live, hide: hide, warning: warning, reasonLabel: reasonLabel),
                ]),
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
    expect(tester.widget<TextField>(find.byKey(_field)).maxLength, isNull, reason: 'the bound is the shared CodePointLimit (300 code points), not the field\'s own maxLength');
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
    const ApiException(409, 'conflict'),
    const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'}),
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

  // Q3 (pwR5-Q3b). A takedown says what the page drew, so the server can refuse it when the row has moved. The four public pages build their own
  // client from the build's address, which the plain run does not have (a request is refused before it is sent), so what they send is read from
  // source here, and the client's own body test (each queue's `*_api_test.dart`) holds what the client does with it.
  test('each public page\'s takedown passes the status ITS MODEL drew as `seen`, never a literal; no caller in lib types one', () {
    String src(String path) => File('lib/ui/$path').readAsStringSync();
    expect(src('pages/listing_page.dart'), contains('seen: listing.status.name'));
    expect(src('pages/property_page.dart'), contains('seen: property.status.name'));
    expect(src('pages/sponsored_ad_page.dart'), contains('seen: ad.status.name'));
    expect(src('pages/full_asked_service_page.dart'), contains('seen: widget.askedService.status.name'));
    final List<String> typed = <String>[
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true))
        if (f is File && f.path.endsWith('.dart') && RegExp(r'''\bseen:\s*['"]''').hasMatch(f.readAsStringSync())) f.path,
    ];
    expect(typed, isEmpty, reason: 'a literal `seen:` is a status the page never drew');
  });

  // Q3 (pwR5-Q3b, SF-4). The content moved since this page drew it (a colleague decided it, its owner changed it) or is gone: 409 `state_changed`, or
  // 404. Nothing was saved. The sentence is «changed», never «failed»; and the page is left after it, as on success, for it shows what is no longer there.
  for (final (String, ApiException) refusal in <(String, ApiException)>[
    ('409 state_changed', const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'state_changed'})),
    ('404 not_found', const ApiException(404, 'not_found')),
  ]) {
    testWidgets('Q3: a hide refused as ${refusal.$1} says the content changed, not «failed», and leaves the page', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      await _pump(tester, hide: (_) async => throw refusal.$2);
      await _typeAndHide(tester, 'سبب كاف');
      expect(find.text('تغيّرت حالة هذا المحتوى قبل قرارك — لم يُحفظ قرارك'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(find.text('تعذر إخفاء المحتوى'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(find.text('تم إخفاء المحتوى'), findsNothing, reason: 'nothing was saved: no done toast');
      await tester.pumpAndSettle();
      expect(find.text('the page'), findsNothing, reason: 'the page shows what is no longer there: it is left, as on success');
      expect(find.text('home'), findsOneWidget);
      expect(find.byType(ModeratorGate), findsNothing, reason: 'not a step-up');
      expect(ModeratorSession.instance.isElevated, isTrue, reason: 'the elevation is not forgotten');
      await _drain(tester);
    });
  }

  testWidgets('Q3: `forbidden` is still first: the gate, the elevation forgotten, the page kept, and never «changed»', (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: true, elevated: true);
    await _pump(tester, hide: (_) async => throw const ApiException(403, 'forbidden', extra: <String, dynamic>{'reason': 'state_changed'}));
    await _typeAndHide(tester, 'سبب كاف');
    expect(find.text('تغيّرت حالة هذا المحتوى قبل قرارك — لم يُحفظ قرارك'), findsNothing);
    expect(find.text('فعّل صلاحيات الإشراف أولاً'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.byType(ModeratorGate), findsOneWidget);
    expect(ModeratorSession.instance.isElevated, isFalse);
    await _drain(tester);
  });

  group('W7: a PROJECT\'s takedown says what it does (modcancel MC-APP-OFFERS, MEDIUM-1)', () {
    test('the sentence is the owner\'s, and it is the one constant the two project callers pass', () {
      expect(kProjectTakedownWarning, _w7);
    });

    testWidgets('given [warning], the box draws W7 above the reason field and before «إخفاء»; the field, the bound and the answer are the box\'s', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      final List<String> sent = <String>[];
      await _pump(tester, warning: kProjectTakedownWarning, hide: (String n) async => sent.add(n));
      await tester.tap(find.byKey(_button));
      await tester.pumpAndSettle();
      expect(find.text(_w7), findsOneWidget);
      expect(find.byKey(_warning), findsOneWidget);
      expect(tester.getRect(find.byKey(_warning)).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(_field)).top), reason: 'above the reason field');
      expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsOneWidget, reason: 'the field keeps its label');
      expect(tester.widget<TextField>(find.byKey(_field)).maxLength, isNull, reason: 'the bound is the shared CodePointLimit (300 code points), not the field\'s own maxLength');
      await tester.enterText(find.byKey(_field), '  abc ');
      await tester.pump();
      await tester.tap(find.byKey(_hide));
      await tester.pump();
      await tester.pump();
      expect(sent, <String>['abc']);
      await _drain(tester);
    });

    testWidgets('given none, the box is today\'s: nothing above the field, and W7 is nowhere (a property\'s, a listing\'s and an advert\'s keep their text)', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      await _pump(tester, hide: (_) async {});
      await tester.tap(find.byKey(_button));
      await tester.pumpAndSettle();
      expect(find.byKey(_warning), findsNothing);
      expect(find.text(_w7), findsNothing);
      expect(find.byKey(_field), findsOneWidget);
      expect(find.text('إخفاء المحتوى'), findsWidgets);
      expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsOneWidget, reason: 'the advert\'s label');
      expect(find.text('سبب الإخفاء (يصل لصاحب المشروع)'), findsNothing);
    });

    testWidgets('N4: given the project\'s [reasonLabel], the field says «صاحب المشروع», and «صاحب الإعلان» is nowhere; the note sent is the same',
        (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      final List<String> sent = <String>[];
      await _pump(tester, warning: kProjectTakedownWarning, reasonLabel: kTakedownCopy['reasonProject'], hide: (String n) async => sent.add(n));
      await tester.tap(find.byKey(_button));
      await tester.pumpAndSettle();
      expect(find.text('سبب الإخفاء (يصل لصاحب المشروع)'), findsOneWidget);
      expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsNothing);
      await tester.enterText(find.byKey(_field), ' مخالف ');
      await tester.pump();
      await tester.tap(find.byKey(_hide));
      await tester.pump();
      await tester.pump();
      expect(sent, <String>['مخالف']);
      await _drain(tester);
    });

    test('exactly two project callers pass it; the property, listing and advert pages and queues pass nothing', () {
      String src(String path) => File('lib/ui/$path').readAsStringSync();
      expect(src('pages/full_asked_service_page.dart'), contains('warning: kProjectTakedownWarning'));
      expect(src('pages/request_queue_api_page.dart'), contains('hideWarning: kProjectTakedownWarning'));
      // N4: the same two pass the project's label, and nobody else names it.
      expect(src('pages/full_asked_service_page.dart'), contains("reasonLabel: kTakedownCopy['reasonProject']"));
      expect(src('pages/request_queue_api_page.dart'), contains("hideReasonLabel: kTakedownCopy['reasonProject']"));
      for (final String page in <String>[
        'pages/property_page.dart', 'pages/listing_page.dart', 'pages/sponsored_ad_page.dart',
        'pages/property_queue_api_page.dart', 'pages/listing_queue_api_page.dart', 'pages/ad_queue_api_page.dart',
      ]) {
        final String s = src(page);
        expect(s, isNot(contains('kProjectTakedownWarning')), reason: page);
        expect(s, isNot(contains('reasonProject')), reason: page);
        expect(RegExp(r'\b(hideReasonLabel|reasonLabel):').hasMatch(s), isFalse, reason: '$page passes a reason label to its takedown');
        expect(RegExp(r'\b(hideWarning|warning):').hasMatch(s), isFalse, reason: '$page passes a warning to its takedown');
      }
      // The constant itself lives in the one table, and is not typed again anywhere else under lib.
      final List<String> typed = <String>[
        for (final FileSystemEntity f in Directory('lib').listSync(recursive: true))
          if (f is File && f.path.endsWith('.dart') && f.readAsStringSync().contains(_w7)) f.path,
      ];
      expect(typed, <String>['lib/data/mod_cancel_words.dart']);
    });
  });

  // PWR5-CPM (CP-UNITS): the reason box counts and stops in CODE POINTS (the tightest of the four routes' caps, 300), as the routes do; the cut at `takedownNote` was already in them.
  noteBoxTests('the takedown box («سبب الإخفاء»)', max: 300, open: (WidgetTester tester) async {
    ModeratorSession.instance.standing(listed: true, elevated: true);
    await _pump(tester, hide: (String _) async {});
    await tester.tap(find.byKey(_button));
    await tester.pumpAndSettle();
    return find.byKey(_field);
  });
}
