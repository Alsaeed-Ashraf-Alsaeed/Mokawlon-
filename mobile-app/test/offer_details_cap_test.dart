// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تحديث التفاصيل» is shut once the offer has taken all it takes (offrw B2 review, B-L-9). The server (0513 `quote_details_set`) refuses
// a save `details_full` when `count(*) FROM offer_changes WHERE kind = 'details'` reaches 20 and the save does NOT merge into the
// latest visible row (an own details row under fifteen minutes old). The app counts the details rows it can see (a void row is never
// on the wire), keeps the button while a save could merge, and otherwise says the server's own sentence in its place.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';

import 'offer_edits_support.dart';

const String _full = 'بلغ عرضك الحد الأقصى من تحديثات التفاصيل';

Map<String, dynamic> _change(int ordinal, {String kind = 'details', String at = '2026-01-10T10:00:00.000Z'}) => <String, dynamic>{
      'ordinal': ordinal,
      'kind': kind,
      'changed': <String>[kind == 'details' ? 'warranty' : 'price'],
      'at': at,
      if (kind == 'priced') 'price': 40000,
    };

ServiceApplication _offer(List<Map<String, dynamic>> changes, {String status = 'pending'}) =>
    offerTestOffer(changes: changes, status: status, stages: offerTestStages(), lines: offerTestLines(), mode: 'parts');

List<Map<String, dynamic>> _details(int n) => <Map<String, dynamic>>[for (int i = 1; i <= n; i++) _change(i, at: '2026-01-${(i % 27 + 1).toString().padLeft(2, '0')}T10:00:00.000Z')];

void main() {
  offerTestHooks();
  final DateTime now = DateTime.utc(2026, 11, 24, 12);

  group('offerDetailsFull counts the way the server counts', () {
    test('NINETEEN details rows: open; TWENTY: shut', () {
      expect(offerDetailsFull(_offer(_details(19)), now: now), isFalse);
      expect(offerDetailsFull(_offer(_details(20)), now: now), isTrue);
      expect(offerDetailsFull(_offer(_details(21)), now: now), isTrue);
    });

    test('ONLY details rows count: twenty steps of which nineteen are details are open', () {
      final List<Map<String, dynamic>> mixed = <Map<String, dynamic>>[..._details(19), _change(20, kind: 'priced')];
      expect(offerDetailsFull(_offer(mixed), now: now), isFalse);
      expect(offerDetailsFull(_offer(<Map<String, dynamic>>[..._details(20), _change(21, kind: 'priced')]), now: now), isTrue,
          reason: 'twenty details rows and a later price step: the cap is the details rows\'');
    });

    test('A SAVE THAT COULD MERGE is not asked the cap: the latest visible row is the contractor\'s own details row under fifteen minutes old',
        () {
      final List<Map<String, dynamic>> twenty = _details(19)..add(_change(20, at: '2026-11-24T11:50:00.000Z'));
      expect(offerDetailsFull(_offer(twenty), now: now), isFalse, reason: '10 minutes old: the next save merges into it');
      final List<Map<String, dynamic>> old = _details(19)..add(_change(20, at: '2026-11-24T11:44:00.000Z'));
      expect(offerDetailsFull(_offer(old), now: now), isTrue, reason: '16 minutes old: it no longer merges');
      final List<Map<String, dynamic>> lastIsAStep = <Map<String, dynamic>>[..._details(20), _change(21, kind: 'priced', at: '2026-11-24T11:55:00.000Z')];
      expect(offerDetailsFull(_offer(lastIsAStep), now: now), isTrue, reason: 'the latest row is not a details row: nothing merges');
    });

    test('NO CHANGES at all and a few details rows are never full', () {
      expect(offerDetailsFull(_offer(const <Map<String, dynamic>>[]), now: now), isFalse);
      expect(offerDetailsFull(_offer(_details(3)), now: now), isFalse);
    });
  });

  group('the contractor\'s page', () {
    testWidgets('AT TWENTY: no «تحديث التفاصيل», the server\'s sentence in its place; at nineteen the button and no line',
        (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(_details(19)), OfferTestEdits());
      expect(keyed('quoteUpdateDetails'), findsOneWidget, reason: 'CONTROL: nineteen rows');
      expect(keyed('quoteDetailsFull'), findsNothing);

      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(_details(20)), OfferTestEdits());
      expect(keyed('quoteUpdateDetails'), findsNothing, reason: 'every press would be details_full');
      expect(keyed('quoteDetailsFull'), findsOneWidget);
      expect(find.text(_full), findsOneWidget);
    });

    testWidgets('A LOCKED PROJECT says its own lock, not this one; an offer that is not pending says neither', (WidgetTester tester) async {
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(_details(20)), OfferTestEdits(), row: offerTestRow(status: 'closed'));
      expect(keyed('quoteDetailsFull'), findsNothing, reason: 'the project lock is said instead');
      expect(keyed('quoteDetailsLock'), findsOneWidget);
      await pumpOfferPage(tester, OfferTestQuotes()..mine = _offer(_details(20), status: 'withdrawn'), OfferTestEdits());
      expect(keyed('quoteDetailsFull'), findsNothing);
    });
  });

  group('the journey says ONE thing in the details\' place', () {
    Future<void> journey(WidgetTester tester, {String? lock, String? cap, VoidCallback? onUpdate}) async {
      tester.view.devicePixelRatio = 3;
      tester.view.physicalSize = const Size(400 * 3, 3000 * 3);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: SingleChildScrollView(
                child: QuoteJourney(
                  application: _offer(const <Map<String, dynamic>>[]),
                  project: offerTestRow(),
                  myPhone: offerTestMe,
                  now: DateTime.utc(2026, 11, 24, 12),
                  onUpdateDetails: onUpdate,
                  lockLine: lock,
                  detailsLine: cap,
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
    }

    testWidgets('THE CAP LINE alone is drawn; with a project lock the lock is, not both; with the button neither', (WidgetTester tester) async {
      await journey(tester, cap: _full);
      expect(keyed('quoteDetailsFull'), findsOneWidget);
      expect(keyed('quoteDetailsLock'), findsNothing);
      await journey(tester, cap: _full, lock: kOfferProjectClosedLine);
      expect(keyed('quoteDetailsLock'), findsOneWidget, reason: 'the lock says why');
      expect(keyed('quoteDetailsFull'), findsNothing, reason: 'one line, not two');
      await journey(tester, cap: _full, onUpdate: () {});
      expect(keyed('quoteUpdateDetails'), findsOneWidget);
      expect(keyed('quoteDetailsFull'), findsNothing, reason: 'the door is there: no line');
    });
  });
}
