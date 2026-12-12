// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The sponsored adverts' queue on the API build (I10, I11): the client's
// requests and rows, and the page — what a row shows, the two verdicts, the
// refusals by code, the step-up's lapse, and a full page said as full.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/ui/pages/ad_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderation/queue_person_line.dart';
import 'moderator_note_box_support.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _ad1 = '01a0c1d2-0000-7000-8000-0000000ad001';
const String _ad2 = '01a0c1d2-0000-7000-8000-0000000ad002';
const String _ad3 = '01a0c1d2-0000-7000-8000-0000000ad003';
const String _ad4 = '01a0c1d2-0000-7000-8000-0000000ad004';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
};

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// I10's row (AD_VIEW plus the publisher), with no photograph unless asked.
Map<String, dynamic> _row(String id, {String title = 'إعلان التجربة', String? publisherName = 'مؤسسة التجربة', List<Object>? photos}) =>
    <String, dynamic>{
      'id': id, 'slug': 'ad-$id', 'title': title, 'details': 'تفاصيل الإعلان', 'kind': 'service', 'priceText': '١٠٠ ريال',
      'price': 100, 'status': 'pending', 'reviewNote': null, 'isActive': true, 'ownerVisible': true, 'cityId': 7,
      'tradeIds': <int>[3], 'photos': photos ?? <Object>[], 'postedAt': '2026-11-01T10:00:00.000Z', 'expiresAt': null,
      'contactPhone': '+966552160050', 'publisherId': '01a0c1d2-0000-7000-8000-00000000b001',
      if (publisherName != null) 'publisherName': publisherName, 'updatedAt': '2026-11-01T10:00:00.000Z',
    };

class _Server {
  _Server(this.rows);

  /// I10's answer, read again at every read.
  http.Response Function() rows;
  http.Response Function() decision = () => http.Response(jsonEncode(<String, dynamic>{'status': 'approved'}), 200, headers: _json);
  final List<String> said = <String>[];
  final List<http.Request> requests = <http.Request>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      if (path == '/trades') return http.Response(jsonEncode(_trades), 200, headers: _json);
      said.add('${req.method} $path${req.url.hasQuery ? '?${req.url.query}' : ''}');
      requests.add(req);
      if (path.endsWith('/decision')) return decision();
      return rows();
    }),
  );
  late final AdQueueApi api = AdQueueApi(client, PlacesApi(client), TradesApi(client));
}

http.Response Function() _items(List<Map<String, dynamic>> rows) =>
    () => http.Response(jsonEncode(<String, dynamic>{'items': rows}), 200, headers: _json);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

/// The run chips as a moderator reads them, by value: the app's day counts («7 أيام» takes the plural, «30 يومًا» the tanween), the words
/// `quoteDaysLabel` says after the approval, not «7 يومًا».
const Map<int, String> _runChips = <int, String>{7: '7 أيام', 14: '14 يومًا', 30: '30 يومًا', 60: '60 يومًا', 90: '90 يومًا', 180: '180 يومًا'};

/// «مدة النشر» (pathwalk item 39): the sheet an approval of an advert with no run asks, answered with [days], the thirty the advert's own
/// default marks being the one a moderator takes without thinking.
Future<void> _pickRun(WidgetTester tester, [int days = 30]) async {
  await tester.tap(find.text(_runChips[days]!));
  await _settle(tester);
  // E4: the chip only chooses; «نشر لمدة …» publishes.
  await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
  await _settle(tester);
}

const String _read = 'GET /admin/ads?status=pending&limit=50';

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('AdQueueApi', () {
    test('I10: the pending fifty as the moderator, each as the card draws it — the city and trade by name, the publisher by I10\'s name, and NO phone stamped as its author', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_ad1, photos: <Object>[<String, dynamic>{'uploadId': 'u1', 'url': 'https://files.test/a.webp'}]),
        _row(_ad2, publisherName: null),
      ]));
      final List<SponsoredAd> ads = await s.api.pending();
      expect(s.said, <String>[_read]);
      expect(s.requests.single.headers['authorization'], 'Bearer acc');
      final SponsoredAd a = ads.first;
      expect(<Object>[a.id, a.title, a.details, a.location, a.services, a.images, a.publisherName, a.publisherPhone, a.contactPhone, a.status],
          <Object>[_ad1, 'إعلان التجربة', 'تفاصيل الإعلان', 'الرياض', <String>['سباكة'], <String>['https://files.test/a.webp'],
            'مؤسسة التجربة', '', '+966552160050', SponsoredAdStatus.pending]);
      expect(ads.last.publisherName, '', reason: 'a publisher I10 names with none is no one, not an error');
    });

    test('I11: the verdict and the note — trimmed, cut between characters within the route\'s 300 CODE POINTS (cutTextToCodePoints, the unit of Ajv\'s maxLength), none when empty', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[]));
      await s.api.decide(_ad1, approve: true, seen: 'pending');
      await s.api.decide(_ad1, approve: false, seen: 'pending', note: '  الصورة لا تخص الإعلان  ');
      await s.api.decide(_ad1, approve: false, seen: 'pending', note: '😀' * 301);
      await s.api.decide(_ad1, approve: false, seen: 'pending', note: '   ');
      await s.api.decide(_ad1, approve: true, seen: 'pending', runDays: 60);
      await s.api.decide(_ad1, approve: false, seen: 'pending', note: 'لا', runDays: 60);
      // Q3: a takedown of a PUBLISHED advert says it saw it published.
      await s.api.decide(_ad1, approve: false, seen: 'approved', note: 'مخالف');
      expect(s.said, List<String>.filled(7, 'POST /admin/ads/$_ad1/decision'));
      final List<Object?> bodies = <Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)];
      expect(bodies[0], <String, dynamic>{'status': 'approved', 'note': null, 'seenStatus': 'pending'});
      expect(bodies[1], <String, dynamic>{'status': 'rejected', 'note': 'الصورة لا تخص الإعلان', 'seenStatus': 'pending'});
      expect((bodies[2]! as Map<String, dynamic>)['note'], '😀' * 300, reason: 'each emoji is one code point, which is what the route counts: the 301st crosses 300, and the cut in UTF-16 units sent only 150');
      expect(bodies[3], <String, dynamic>{'status': 'rejected', 'note': null, 'seenStatus': 'pending'});
      // The run chosen goes with an approval and only with one (item 39): I11 takes `runDays`, 1 to 365, thirty when none.
      expect(bodies[4], <String, dynamic>{'status': 'approved', 'note': null, 'runDays': 60, 'seenStatus': 'pending'});
      expect(bodies[5], <String, dynamic>{'status': 'rejected', 'note': 'لا', 'seenStatus': 'pending'}, reason: 'a refusal carried a run');
      expect(bodies[6], <String, dynamic>{'status': 'rejected', 'note': 'مخالف', 'seenStatus': 'approved'}, reason: 'a takedown says it saw the advert published');
      expect(s.requests.every((http.Request r) => r.headers['authorization'] == 'Bearer acc'), isTrue);
    });

    test('a refusal is the API\'s code, for the page to read: 404 not_found, 403 forbidden', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[]));
      s.decision = () => _refusal(404, 'not_found');
      await expectLater(s.api.decide(_ad1, approve: true, seen: 'pending'), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'not_found')));
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await expectLater(s.api.decide(_ad1, approve: true, seen: 'pending'), throwsA(isA<ApiException>().having((ApiException e) => e.code, 'code', 'forbidden')));
    });
  });

  group('the page', () {
    Future<void> pump(WidgetTester tester, _Server s) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          key: UniqueKey(),
          home: Builder(
            builder: (BuildContext context) => Scaffold(
              body: Center(
                child: TextButton(
                  onPressed: () => Navigator.of(context)
                      .push(MaterialPageRoute<void>(builder: (_) => AdQueueApiPage(queue: s.api))),
                  child: const Text('افتح القائمة'),
                ),
              ),
            ),
          ),
        ),
      ));
      await tester.tap(find.text('افتح القائمة'));
      await _settle(tester);
    }

    testWidgets('A ROW: the advert as the strip draws it, its publisher, «قيد المراجعة», and the two verdicts — no delete and no filter, which this backend has no door for', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1), _row(_ad2, title: 'إعلان ثان', publisherName: '')]));
      await pump(tester, s);
      expect(s.said, <String>[_read]);
      expect(find.text('إدارة الإعلانات'), findsOneWidget);
      expect(<int>[find.text('إعلان التجربة').evaluate().length, find.text('إعلان ثان').evaluate().length], <int>[1, 1]);
      expect(find.text('مؤسسة التجربة'), findsNWidgets(2), reason: 'the card names its publisher, and so does the row under it, as on the Firebase page');
      expect(find.text('+966552160050'), findsNothing, reason: 'a row whose publisher is unnamed says «بدون اسم», never the number its advert publishes in the name\'s place (pathwalk 28 Nov, Q2 item 3)');
      // Two rows' badges and the «قيد المراجعة» tab (G5).
      expect(find.text('قيد المراجعة'), findsNWidgets(3));
      expect(<int>[find.text('اعتماد ونشر').evaluate().length, find.text('رفض').evaluate().length], <int>[2, 2]);
      // G5 (owner, 6 Nov): the old app's filters are back, as four tabs over the same queue; still no delete.
      expect(<int>[find.text('حذف').evaluate().length, find.byType(ChoiceChip).evaluate().length], <int>[0, 4]);
      expect(find.textContaining('يعرض هذا الجدول'), findsNothing, reason: 'two rows are not a full page');
    });

    /// The person line of every row, in row order: the text under each [QueuePersonLine].
    List<String> personLines() => <String>[
          for (final Element e in find.descendant(of: find.byType(QueuePersonLine), matching: find.byType(Text)).evaluate()) (e.widget as Text).data ?? '',
        ];

    testWidgets('A BLANK PUBLISHER NAME is «بدون اسم» on the person line (a waiting row and a history row), whatever blank means (none, empty, spaces), and never the dial number in its place (review of A1, L1; pathwalk 28 Nov, Q2 item 3)', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_ad1),
        _row(_ad2, title: 'إعلان ثان', publisherName: ''),
        _row(_ad3, title: 'إعلان ثالث', publisherName: '   '),
        _row(_ad4, title: 'إعلان رابع', publisherName: null),
      ]));
      await pump(tester, s);
      // Four rows under legal issue 10's check run past the fold, and the list builds only what is near the view: moved down by
      // the check's own height, the fourth row is built and the first is still held. What is under test is each row's person
      // line, not the fold. (A taller test screen does not help: the design scale grows every row with it.)
      final ScrollableState list = tester.state(find.descendant(of: find.byType(ListView), matching: find.byType(Scrollable)).first);
      list.position.jumpTo(tester.getSize(find.byKey(const ValueKey<String>('adQueueNoPropertyCheck'))).height + 12);
      await tester.pump();
      // Every row carries the same contact number (`_row`'s contactPhone): the wrong pick is the one that draws it in a blank name's place. The app
      // draws that number nowhere (contact is through the app only, 10 Nov), so it is on the page at no point.
      expect(personLines(), <String>['مؤسسة التجربة', 'بدون اسم', 'بدون اسم', 'بدون اسم'], reason: 'the waiting rows');
      expect(find.text('+966552160050'), findsNothing);
      await tester.tap(find.widgetWithText(ChoiceChip, 'المنشورة'));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/ads?status=published&limit=50', reason: 'CONTROL: the history tab was read');
      expect(personLines(), <String>['مؤسسة التجربة', 'بدون اسم', 'بدون اسم', 'بدون اسم'], reason: 'the history rows');
      expect(find.text('+966552160050'), findsNothing);
    });

    testWidgets('NOTHING WAITING: the Firebase page\'s words', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[])));
      expect(find.text('لا توجد إعلانات بانتظار المراجعة.\nكل شيء تمت مراجعته.'), findsOneWidget);
    });

    testWidgets('APPROVED: the run is asked first («مدة النشر», six choices, thirty marked), I11 sent with the one chosen, the row leaves, «تم اعتماد الإعلان»', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1), _row(_ad2, title: 'إعلان ثان')]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      // The sheet, the property and goods queues' own: nothing was decided yet.
      expect(find.text('مدة النشر'), findsOneWidget);
      expect(<String>[for (final int d in <int>[7, 14, 30, 60, 90, 180]) if (find.text(_runChips[d]!).evaluate().isNotEmpty) '$d'],
          <String>['7', '14', '30', '60', '90', '180']);
      // The grammar of the counts (item 39): three to ten take the plural, the rest the tanween, never «7 يومًا».
      expect(<String>[for (final Element e in find.descendant(of: find.byType(BottomSheet), matching: find.byType(ChoiceChip)).evaluate()) ((e.widget as ChoiceChip).label as Text).data!],
          <String>['7 أيام', '14 يومًا', '30 يومًا', '60 يومًا', '90 يومًا', '180 يومًا']);
      expect(tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '30 يومًا')).selected, isTrue, reason: 'the advert\'s thirty days are marked');
      expect(tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '90 يومًا')).selected, isFalse);
      expect(s.said, <String>[_read], reason: 'an approval went out before the run was chosen');
      await _pickRun(tester, 90);
      expect(s.said.last, 'POST /admin/ads/$_ad1/decision');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'approved', 'note': null, 'runDays': 90, 'seenStatus': 'pending'});
      expect(<int>[find.text('إعلان التجربة').evaluate().length, find.text('إعلان ثان').evaluate().length], <int>[0, 1]);
      expect(find.text('تم اعتماد الإعلان'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('E4: A CHIP ONLY CHOOSES — no verdict until «نشر لمدة …», which names the run chosen; the one chosen last is the one sent', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      Finder publish() => find.byKey(const ValueKey<String>('run-days-publish'));
      String said() => ((tester.widget<ElevatedButton>(publish()).child!) as Text).data!;
      expect(said(), 'نشر لمدة 30 يومًا', reason: 'the button does not name the marked run');
      await tester.tap(find.text('7 أيام'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a tap on a chip published');
      expect(find.text('مدة النشر'), findsOneWidget, reason: 'a tap on a chip closed the sheet');
      expect(<bool>[
        tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '7 أيام')).selected,
        tester.widget<ChoiceChip>(find.widgetWithText(ChoiceChip, '30 يومًا')).selected,
      ], <bool>[true, false], reason: 'the chip tapped is not the one marked');
      expect(said(), 'نشر لمدة 7 أيام');
      await tester.tap(find.text('60 يومًا'));
      await _settle(tester);
      expect(<String>[said(), '${s.said.length}'], <String>['نشر لمدة 60 يومًا', '1']);
      await tester.tap(publish());
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'approved', 'note': null, 'runDays': 60, 'seenStatus': 'pending'});
      expect(find.text('مدة النشر'), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('A DISMISSED SHEET DECIDES NOTHING: no verdict is sent, the row stays and its buttons stay live', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      expect(find.text('مدة النشر'), findsOneWidget);
      // Tapped away, as a back press or a swipe down does.
      await tester.tapAt(const Offset(10, 10));
      await _settle(tester);
      expect(find.text('مدة النشر'), findsNothing);
      expect(s.said, <String>[_read], reason: 'a dismissed sheet sent a verdict');
      expect(find.text('إعلان التجربة'), findsOneWidget);
      expect(tester.widget<ElevatedButton>(find.widgetWithText(ElevatedButton, 'اعتماد ونشر')).onPressed, isNotNull);
    });

    testWidgets('AN ADVERT THAT STILL HOLDS ITS RUN (an approved one its publisher edited) IS APPROVED AT ONCE, with no run sent: the server keeps what was sold', (WidgetTester tester) async {
      final String held = DateTime.now().toUtc().add(const Duration(days: 12)).toIso8601String();
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        <String, dynamic>{..._row(_ad1), 'expiresAt': held},
        _row(_ad2, title: 'إعلان ثان'),
      ]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      expect(find.text('مدة النشر'), findsNothing, reason: 'a run the server will not change was asked for');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'approved', 'note': null, 'seenStatus': 'pending'});
      await _drainToasts(tester);
      // CONTROL: the other row, which holds none, asks.
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      expect(find.text('مدة النشر'), findsOneWidget);
    });

    testWidgets('REFUSED: the reason is asked for; a cancelled dialog sends nothing; the reason sent is the one typed; «تم رفض الإعلان وإبلاغ صاحبه»', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      await pump(tester, s);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      expect(find.text('سبب الرفض'), findsOneWidget);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a cancelled refusal sent a verdict');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.enterText(find.byType(TextField), ' الصورة لا تخص الإعلان ');
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'rejected', 'note': 'الصورة لا تخص الإعلان', 'seenStatus': 'pending'});
      expect(find.text('إعلان التجربة'), findsNothing);
      expect(find.text('تم رفض الإعلان وإبلاغ صاحبه'), findsOneWidget);
      await _drainToasts(tester);
    });

    // LEGAL ISSUE 10 (the owner, 8 Dec 2026: «a a form. and the admin will check this»). Words written out, not read from the
    // constants, so a changed sentence fails here.
    testWidgets('legal issue 10: «قيد المراجعة» says what to check, above the first row; the history does not', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      await pump(tester, s);
      final Finder check = find.byKey(const ValueKey<String>('adQueueNoPropertyCheck'));
      expect(find.descendant(of: check, matching: find.text('قبل الاعتماد: تحقق أن الإعلان لا يعرض عقارًا للبيع أو الإيجار. إن كان يعرض عقارًا فارفضه.')),
          findsOneWidget);
      expect(tester.getRect(check).bottom, lessThanOrEqualTo(tester.getRect(find.text('إعلان التجربة').first).top), reason: 'above the rows');
      await tester.tap(find.widgetWithText(ChoiceChip, 'المنشورة'));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/ads?status=published&limit=50', reason: 'CONTROL: the history tab was read');
      expect(check, findsNothing, reason: 'a published advert is not decided here');
    });

    testWidgets('legal issue 10: «يعرض عقارًا» writes the refusal\'s reason in one tap, and that reason is what is sent', (WidgetTester tester) async {
      const String reason = 'رُفض إعلانك لأنه يعرض عقارًا للبيع أو الإيجار، والإعلان الممول لا يُقبل لذلك: يشترط '
          'نظام الهيئة العامة للعقار ترخيص إعلان لكل عقار. أضف عقارك من «أضف عقارك» في صفحة العقارات مع رقم ترخيص الإعلان.';
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      await pump(tester, s);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.byKey(const ValueKey<String>('adRejectNoProperty')));
      await tester.pump();
      expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, reason, reason: 'the box holds the reason, to read or edit');
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'rejected', 'note': reason, 'seenStatus': 'pending'});
      expect(find.text('تم رفض الإعلان وإبلاغ صاحبه'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED VERDICTS: gone (404) leaves the row, said in the site\'s words; anything else keeps it, said in the Firebase page\'s', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      s.decision = () => _refusal(500, 'internal');
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await _pickRun(tester);
      expect(<int>[find.text('إعلان التجربة').evaluate().length, find.text('تعذر اعتماد الإعلان').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      s.decision = () => throw http.ClientException('offline');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(<int>[find.text('إعلان التجربة').evaluate().length, find.text('تعذر رفض الإعلان').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      expect(tester.widget<ElevatedButton>(find.widgetWithText(ElevatedButton, 'اعتماد ونشر')).onPressed, isNotNull,
          reason: 'a failed verdict left its row\'s buttons disabled');
      s.decision = () => _refusal(404, 'not_found');
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await _pickRun(tester);
      expect(<int>[find.text('إعلان التجربة').evaluate().length, find.text(kAdQueueGone).evaluate().length], <int>[0, 1]);
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b). A colleague decided the item between this screen's read and the press: the door refuses 409 `state_changed` (the item is
    // held as `approved` now, the screen drew `pending`) and writes nothing. The fake server is the OPT-IN door: a press that names no `seenStatus`
    // would be answered 200, so a client that forgot the field meets no refusal and this test is red.
    testWidgets('Q3: A LATE PRESS (409 state_changed): the row leaves, the owner\'s sentence is said, no done toast, the list is read again, the other row stays', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      bool movedOn = false;
      late final _Server s;
      s = _Server(() => _items(<Map<String, dynamic>>[if (!movedOn) _row(_ad1), _row(_ad2, title: 'إعلان ثان')])());
      s.decision = () {
        final http.Response r = stalePress(s.requests.last, held: 'approved', ok: () => http.Response(jsonEncode(<String, dynamic>{'status': 'approved'}), 200, headers: _json));
        if (r.statusCode == 409) movedOn = true;
        return r;
      };
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await _pickRun(tester);
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'approved', 'note': null, 'runDays': 30, 'seenStatus': 'pending'});
      expect(find.text('بُتّ في هذا الإعلان قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(<int>[find.text('إعلان التجربة').evaluate().length, find.text('إعلان ثان').evaluate().length], <int>[0, 1]);
      expect(find.textContaining('تم اعتماد'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text('تعذر اعتماد الإعلان'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(s.said.where((String l) => l == _read).length, 2, reason: 'the list was read again');
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a verdict (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_ad1)]));
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await _pickRun(tester);
      expect(ModeratorSession.instance.isElevated, isFalse);
      expect(find.byType(AdQueueApiPage), findsNothing);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('THE QUEUE REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the page\'s, with a retry', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await pump(tester, _Server(() => _refusal(403, 'forbidden', 'not_elevated')));
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(AdQueueApiPage).evaluate().length], <Object>[false, 0]);
      await pump(tester, _Server(() => throw http.ClientException('offline')));
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
      // L3: a rate limit on the read says so, not «sign in as a moderator».
      await pump(tester, _Server(() => _refusal(429, 'rate_limited')));
      expect(<int>[find.text(kApiMessages['rate_limited']!).evaluate().length,
          find.text('تعذر تحميل الإعلانات — تأكد أنك مسجل بحساب مشرف').evaluate().length], <int>[1, 0]);
      final _Server s = _Server(() => _refusal(500, 'internal'));
      await pump(tester, s);
      expect(find.text('تعذر تحميل الإعلانات — تأكد أنك مسجل بحساب مشرف'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[_row(_ad1)]);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(<Object>[s.said.length, find.text('إعلان التجربة').evaluate().length], <Object>[2, 1]);
    });

    testWidgets('A FULL PAGE (fifty) says there may be more, in the site\'s words; forty-nine does not', (WidgetTester tester) async {
      final List<Map<String, dynamic>> fifty = <Map<String, dynamic>>[
        for (int i = 0; i < 50; i++) _row('01a0c1d2-0000-7000-8000-0000000ad${i.toString().padLeft(3, '0')}', title: 'إعلان $i'),
      ];
      final _Server s = _Server(_items(fifty));
      await pump(tester, s);
      expect(find.text('يعرض هذا الجدول 50 إعلانًا فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.'), findsOneWidget);
      s.rows = _items(fifty.sublist(1));
      await tester.fling(find.text('إعلان 1'), const Offset(0, 400), 1200);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      await _settle(tester);
      expect(<Object>[s.said.length, find.textContaining('يعرض هذا الجدول').evaluate().length], <Object>[2, 0],
          reason: 'a pull reads the queue again, and forty-nine is not full');
    });

    for (final bool lastGone in <bool>[false, true]) {
      testWidgets('A FULL PAGE EMPTIED BY THE MODERATOR\'S OWN DECISIONS (rev22, Q-2): "there may be more" is the read\'s answer and stays after a decision; the last decision reads the queue again, where the page said that all was reviewed while the server held two${lastGone ? ' — and when the last row is answered gone (404), as when another moderator decided it first' : ''}', (WidgetTester tester) async {
        // The server holds fifty-two waiting and answers the first fifty; each verdict takes its own row away.
        final List<Map<String, dynamic>> held = <Map<String, dynamic>>[
          for (int i = 0; i < 52; i++) _row('01a0c1d2-0000-7000-8000-0000000ae${i.toString().padLeft(3, '0')}', title: 'إعلان $i'),
        ];
        late final _Server s;
        s = _Server(() => http.Response(jsonEncode(<String, dynamic>{'items': held.take(50).toList()}), 200, headers: _json));
        final http.Response Function() verdict = s.decision;
        s.decision = () {
          held.removeWhere((Map<String, dynamic> m) => s.requests.last.url.path.contains(m['id'] as String));
          // The last row, when [lastGone]: another moderator decided it first, so the page hears 404 and lets it go.
          if (lastGone && held.length == 2) return _refusal(404, 'not_found');
          return verdict();
        };
        Future<void> decideFirst() async {
          await tester.tap(find.text('اعتماد ونشر').first);
          await _settle(tester);
          await _pickRun(tester);
          await _drainToasts(tester);
        }

        await pump(tester, s);
        expect(find.textContaining('يعرض هذا الجدول'), findsOneWidget);
        await decideFirst();
        expect(find.textContaining('يعرض هذا الجدول'), findsOneWidget, reason: 'the line went with the first decision');
        for (int decided = 1; decided < 50; decided++) {
          await decideFirst();
        }
        expect(s.said.where((String l) => l.startsWith('GET')).length, 2, reason: 'the emptied page did not read again');
        expect(<int>[find.text('إعلان 50').evaluate().length, find.text('إعلان 51').evaluate().length], <int>[1, 1]);
        expect(find.textContaining('لا توجد إعلانات بانتظار المراجعة'), findsNothing);
        expect(find.textContaining('يعرض هذا الجدول'), findsNothing, reason: 'two is not a full page');
      });
    }

    testWidgets('Q3: A TAKEDOWN FROM «المنشورة» says what the screen drew: the advert PUBLISHED (`approved`), the whole body', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      late final _Server s;
      s = _Server(() => s.requests.last.url.queryParameters['status'] == 'published'
          ? _items(<Map<String, dynamic>>[<String, dynamic>{..._row(_ad1), 'status': 'approved'}])()
          : _items(<Map<String, dynamic>>[])());
      await pump(tester, s);
      await tester.tap(find.byKey(const ValueKey<String>('queue-tab-published')));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/ads?status=published&limit=50', reason: 'CONTROL: the history tab was read');
      await hideFromHistory(tester, note: ' مخالف لشروط النشر ');
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(posts.single.url.path, endsWith('/admin/ads/$_ad1/decision'));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'rejected', 'note': 'مخالف لشروط النشر', 'seenStatus': 'approved'});
      await _drainToasts(tester);
    });

    // PWR5-CPM (CP-UNITS): the box counts and stops in CODE POINTS, as the route does.
    noteBoxTests('the ad queue\'s refusal box («سبب الرفض»)', max: 300, open: (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_ad1)])));
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      return find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
    });
  });
}
