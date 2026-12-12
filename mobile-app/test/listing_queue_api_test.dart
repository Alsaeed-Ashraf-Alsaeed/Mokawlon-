// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The marketplace's queue on the API build (H10, H11): the client's requests
// and rows, and the page — what a row shows, the run an approval picks, the
// refusal's reason, the refusals by code, the step-up's lapse, and a full page
// said as full.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/queue_tabs.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _l1 = '01a0c1d2-0000-7000-8000-0000000ab001';
const String _l2 = '01a0c1d2-0000-7000-8000-0000000ab002';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// H10's row, with no photograph unless asked.
Map<String, dynamic> _row(String id,
        {String title = 'أسمنت التجربة', String? sellerName = 'مؤسسة البائع', int? cityId = 7, List<String>? photos, String priceText = '٢٠ ريال',
        bool? nafath}) =>
    <String, dynamic>{
      'id': id, 'slug': 'cement-$id', 'title': title, 'description': 'أسمنت بورتلاندي مقاوم للأملاح', 'categoryKey': 'cement',
      'offerType': 'sale', 'price': 20, 'priceText': priceText, 'priceUnit': 'perUnit', 'quantity': 40, 'unitKey': 'ton',
      'unitRaw': null, 'condition': 'isNew', 'status': 'pending', 'reviewNote': '', 'cityId': cityId,
      'photos': photos ?? <String>[], 'sellerId': '01a0c1d2-0000-7000-8000-00000000b001',
      if (sellerName != null) 'sellerName': sellerName, 'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
      // The seller's «نفاذ» (goods batch GO): absent from an older server, which the card reads as NOT TOLD (no line), never as not checked.
      if (nafath != null) 'sellerNafathVerified': nafath,
    };

class _Server {
  _Server(this.rows);

  /// H10's answer, read again at every read.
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
      said.add('${req.method} $path${req.url.hasQuery ? '?${req.url.query}' : ''}');
      requests.add(req);
      if (path.endsWith('/decision')) return decision();
      return rows();
    }),
  );
  late final ListingQueueApi api = ListingQueueApi(client, PlacesApi(client));
}

http.Response Function() _items(List<Map<String, dynamic>> rows) =>
    () => http.Response(jsonEncode(<String, dynamic>{'items': rows}), 200, headers: _json);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

const String _read = 'GET /admin/listings?status=pending&limit=50';

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('ListingQueueApi', () {
    test('H10: the pending fifty as the moderator, each as the card draws it — the city by name, the seller by H10\'s name, the photographs, and NO phone stamped as its seller', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_l1, photos: <String>['https://files.test/l1.webp']),
        _row(_l2, sellerName: null, cityId: null),
      ]));
      final List<Listing> listings = await s.api.pending();
      expect(s.said, <String>[_read]);
      expect(s.requests.single.headers['authorization'], 'Bearer acc');
      final Listing l = listings.first;
      expect(<Object>[l.id, l.title, l.city, l.images, l.ownerName, l.ownerPhone, l.status, l.priceLabel, l.offerGroup],
          <Object>[_l1, 'أسمنت التجربة', 'الرياض', <String>['https://files.test/l1.webp'], 'مؤسسة البائع', '', ListingStatus.pending,
            '٢٠ ريال', ListingOfferGroup.sale]);
      expect(<Object>[listings.last.ownerName, listings.last.city], <Object>['', ''],
          reason: 'a seller H10 names with none, and no city, are unstated, not errors');
    });

    test('THE SELLER\'S نفاذ: the flag the queue sends is read for each row, on the waiting list and on a history tab; a row with none (an older server) is not told, null, and draws no line; a mark, with no number kept', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_l1, nafath: true),
        _row(_l2, nafath: false),
        _row('01a0c1d2-0000-7000-8000-0000000ab003'),
      ]));
      final List<Listing> listings = await s.api.pending();
      expect(listings.map((Listing l) => l.nafathVerified).toList(), <bool?>[true, false, null]);
      expect(listings.map(listingQueueChecks).toList(), <String?>['✓ نفاذ', '✗ نفاذ', null]);
      final QueuePage<Listing> history = await s.api.byTab(QueueTab.all);
      expect(history.items.map((Listing l) => l.nafathVerified).toList(), <bool?>[true, false, null],
          reason: 'the history tabs read the same row');
    });

    test("item 50 (A-50-2): the seller's platform badge rides the row — true only for the literal true, on the waiting list and on a history tab; "
        "a row from before it, a word, or a number reads «no badge»; it is not the seller's «نفاذ»", () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        <String, dynamic>{..._row(_l1, nafath: false), 'publisherVerified': true},
        <String, dynamic>{..._row(_l2, nafath: true), 'publisherVerified': false},
        _row('01a0c1d2-0000-7000-8000-0000000ab003', nafath: true),
        <String, dynamic>{..._row('01a0c1d2-0000-7000-8000-0000000ab004'), 'publisherVerified': 'true'},
        <String, dynamic>{..._row('01a0c1d2-0000-7000-8000-0000000ab005'), 'publisherVerified': 1},
      ]));
      final List<Listing> listings = await s.api.pending();
      expect(listings.map((Listing l) => l.publisherVerified).toList(), <bool>[true, false, false, false, false]);
      expect(listings.map((Listing l) => l.nafathVerified).toList(), <bool?>[false, true, true, null, null], reason: 'CONTROL: «نفاذ» is its own flag');
      final QueuePage<Listing> history = await s.api.byTab(QueueTab.all);
      expect(history.items.map((Listing l) => l.publisherVerified).toList(), <bool>[true, false, false, false, false],
          reason: 'the history tabs read the same row');
    });

    test('item 50: the model reads the platform badge as the literal true and nothing else, whichever door built the JSON; a row no queue sent has none', () {
      Listing read(Object? sent) => Listing.fromJson(<String, dynamic>{'title': 't', 'publisherVerified': sent}, id: 'l');
      for (final (Object? sent, bool want) in <(Object?, bool)>[(true, true), (false, false), (null, false), ('true', false), (1, false), ('', false)]) {
        expect(read(sent).publisherVerified, want, reason: 'sent $sent');
      }
      expect(Listing.fromJson(<String, dynamic>{'title': 't'}, id: 'l').publisherVerified, isFalse, reason: 'the public page and «عروضي» carry no such key');
    });

    test('H11: an approval sends its run and no note; a refusal its note — trimmed, cut within the route\'s 300 CODE POINTS, none when empty — and no run', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[]));
      await s.api.decide(_l1, approve: true, seen: 'pending', runDays: 30);
      await s.api.decide(_l1, approve: true, seen: 'pending');
      await s.api.decide(_l1, approve: false, seen: 'pending', note: '  ${kListingRejectReasons.first}  ');
      await s.api.decide(_l1, approve: false, seen: 'pending', note: '😀' * 301);
      await s.api.decide(_l1, approve: false, seen: 'pending');
      await s.api.decide(_l1, approve: false, seen: 'pending', note: '${' ' * 5}${'😀' * 300}');
      expect(s.said, List<String>.filled(6, 'POST /admin/listings/$_l1/decision'));
      final List<Object?> bodies = <Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)];
      expect(bodies.sublist(0, 3), <Object>[
        <String, dynamic>{'status': 'approved', 'runDays': 30, 'seenStatus': 'pending'},
        <String, dynamic>{'status': 'approved', 'runDays': kListingDurationDays, 'seenStatus': 'pending'},
        <String, dynamic>{'status': 'rejected', 'note': kListingRejectReasons.first, 'seenStatus': 'pending'},
      ]);
      expect((bodies[3]! as Map<String, dynamic>)['note'], '😀' * 300, reason: 'each emoji is ONE code point (two UTF-16 units): the 301st crosses 300, and the route counts code points');
      expect(bodies[4], <String, dynamic>{'status': 'rejected', 'note': null, 'seenStatus': 'pending'});
      expect((bodies[5]! as Map<String, dynamic>)['note'], '😀' * 300, reason: 'TRIMMED first, then cut: five spaces and 300 emoji send the 300 emoji whole (a direct caller, the takedown, does not trim; review N2)');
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
                      .push(MaterialPageRoute<void>(builder: (_) => ListingQueueApiPage(queue: s.api))),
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

    testWidgets('A ROW: the listing as the board draws it, and the Firebase page\'s footer — the seller by name, the kind, the place, the price, the gaps flagged — and the two verdicts, with no delete and no filter', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_l1),
        <String, dynamic>{..._row(_l2, title: 'عرض بلا مدينة', cityId: null, priceText: ''), 'price': null},
      ]));
      await pump(tester, s);
      expect(s.said, <String>[_read]);
      expect(find.text('مراجعة عروض السوق'), findsOneWidget);
      expect(find.textContaining('المعلن: \u2068مؤسسة البائع\u2069'), findsNWidgets(2), reason: 'the seller\'s name is one isolate (goods E16)');
      expect(find.textContaining('الموقع: الرياض'), findsOneWidget);
      expect(find.textContaining('⚠ بدون مدينة — لن يظهر في أي فلتر موقع'), findsOneWidget);
      expect(find.textContaining('⚠ بدون سعر — سيظهر «السعر عند الطلب»'), findsOneWidget);
      expect(find.textContaining('⚠ بدون صور'), findsNWidgets(2));
      expect(find.textContaining('+966'), findsNothing, reason: 'no seller\'s phone is drawn, as H10 sends none');
      expect(<int>[find.text('اعتماد ونشر').evaluate().length, find.text('رفض').evaluate().length], <int>[2, 2]);
      // G5 (owner, 6 Nov): the old app's filters are back, as four tabs over the same queue; still no delete.
      // Five tabs: «المكتملة» is this queue's too (0425).
      expect(<int>[find.text('حذف').evaluate().length, find.byType(ChoiceChip).evaluate().length], <int>[0, 5]);
      expect(find.textContaining('يعرض هذا الجدول'), findsNothing);
    });

    testWidgets('THE SELLER\'S نفاذ: each waiting card says ✓ for a seller who verified and ✗ for one who did not, the property queue\'s line, a mark and never a number', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_l1, nafath: true),
        _row(_l2, title: 'عرض ثان', nafath: false),
      ]));
      await pump(tester, s);
      // The first card is the first row: its footer carries the mark of ITS seller, the second card's the other.
      final List<String> footers = <String>[
        for (final Text t in tester.widgetList<Text>(find.textContaining('الصنف:'))) t.data!,
      ];
      expect(footers.length, 2);
      expect(footers[0].split('\n').contains('✓ نفاذ'), isTrue, reason: 'a verified seller\'s card has no ✓ نفاذ line: ${footers[0]}');
      expect(footers[0].contains('✗ نفاذ'), isFalse);
      expect(footers[1].split('\n').contains('✗ نفاذ'), isTrue, reason: 'an unverified seller\'s card has no ✗ نفاذ line: ${footers[1]}');
      expect(footers[1].contains('✓ نفاذ'), isFalse);
      expect(find.textContaining('نفاذ'), findsNWidgets(2), reason: 'one mark a card, drawn once');
    });

    testWidgets('A ROW WITH NO FLAG (an older server) draws NO نفاذ line: nobody told the moderator the seller did not verify, so «✗ نفاذ» is not said', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_l1)])));
      final String footer = tester.widget<Text>(find.textContaining('الصنف:')).data!;
      expect(footer, contains('السعر:'), reason: 'CONTROL: the card\'s footer is what was read');
      expect(footer.contains('نفاذ'), isFalse, reason: footer);
      expect(find.textContaining('نفاذ'), findsNothing);
    });

    testWidgets('NOTHING WAITING: the Firebase page\'s words', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[])));
      expect(find.text('لا توجد عروض بانتظار المراجعة'), findsOneWidget);
    });

    testWidgets('APPROVED for a run: the sheet offers the site\'s runs, a dismissed sheet sends nothing, the run picked is sent, the row leaves, and the toast states the decision only — H11 answers its status, and an owner\'s pause keeps an approved listing off the board (rev22, Q-1)', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_l1), _row(_l2, title: 'عرض ثان')]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      // The site's RUN_OPTIONS (webapp/src/lib/models/listingQueueApi.ts),
      // read from there; the app's Firebase page's 7 and 120 are not offered.
      expect(<String>[for (final int d in <int>[7, 14, 30, kListingDurationDays, 120, 180]) if (find.text(<int, String>{7: '7 أيام', 14: '14 يومًا', 30: '30 يومًا', 90: '90 يومًا', 120: '120 يومًا', 180: '180 يومًا'}[d]!).evaluate().isNotEmpty) '$d'],
          <String>['14', '30', '90', '180']);
      // The chips' words, written out (the owner's «3-fix it», 25 Nov 2026, grammar; goods batch GO): 11 to 99 and every hundred and eighty take the accusative singular.
      expect(<bool>[
        find.text('14 يومًا').evaluate().isNotEmpty,
        find.text('30 يومًا').evaluate().isNotEmpty,
        find.text('90 يومًا').evaluate().isNotEmpty,
        find.text('180 يومًا').evaluate().isNotEmpty,
        find.text('14 يوماً').evaluate().isNotEmpty,
      ], <bool>[true, true, true, true, false], reason: 'the old «يوماً» is gone');
      await tester.tapAt(const Offset(200, 100));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a dismissed sheet sent a verdict');
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text('30 يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/listings/$_l1/decision');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'approved', 'runDays': 30, 'seenStatus': 'pending'});
      expect(<int>[find.text('أسمنت التجربة').evaluate().length, find.text('عرض ثان').evaluate().length], <int>[0, 1]);
      expect(find.text('تم اعتماد العرض'), findsOneWidget);
      expect(find.textContaining('ونشره'), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED: a reason chip fills the field; a cancelled dialog sends nothing; no reason, or only spaces, is refused in the site\'s words and sends nothing; the reason sent is the one in the field; «تم رفض العرض وإبلاغ صاحبه»', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_l1)]));
      await pump(tester, s);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a cancelled refusal sent a verdict');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      expect(find.text('اختر سبب الرفض — يصل صاحب العرض كما هو.'), findsNothing);
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      await tester.enterText(find.byType(TextField), '   ');
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a refusal with no reason was sent');
      expect(find.text('اختر سبب الرفض — يصل صاحب العرض كما هو.'), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).decoration!.errorMaxLines, 2,
          reason: 'one line clipped the sentence beside the counter (rev22, Q-N1)');
      expect(find.text('رفض العرض'), findsOneWidget, reason: 'the dialog closed on an empty reason');
      await tester.tap(find.text(kListingRejectReasons[2]));
      await _settle(tester);
      expect(find.text('اختر سبب الرفض — يصل صاحب العرض كما هو.'), findsNothing, reason: 'a chosen reason still says none was chosen');
      await _settle(tester);
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'rejected', 'note': kListingRejectReasons[2], 'seenStatus': 'pending'});
      expect(find.text('أسمنت التجربة'), findsNothing);
      expect(find.text('تم رفض العرض وإبلاغ صاحبه'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED VERDICTS: gone (404) leaves the row, said in the site\'s words; anything else keeps it with its buttons, said in the Firebase page\'s', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_l1)]));
      s.decision = () => _refusal(500, 'internal');
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await tester.tap(find.text('$kListingDurationDays يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(<int>[find.text('أسمنت التجربة').evaluate().length, find.text('تعذر اعتماد العرض').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      s.decision = () => throw http.ClientException('offline');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text(kListingRejectReasons.first));
      await _settle(tester);
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      expect(<int>[find.text('أسمنت التجربة').evaluate().length, find.text('تعذر رفض العرض').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      expect(find.text('اعتماد ونشر'), findsOneWidget, reason: 'a failed verdict left its row busy');
      s.decision = () => _refusal(404, 'not_found');
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await tester.tap(find.text('$kListingDurationDays يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(<int>[find.text('أسمنت التجربة').evaluate().length, find.text(kListingQueueGone).evaluate().length], <int>[0, 1]);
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
      s = _Server(() => _items(<Map<String, dynamic>>[if (!movedOn) _row(_l1), _row(_l2, title: 'عرض ثان')])());
      s.decision = () {
        final http.Response r = stalePress(s.requests.last, held: 'approved', ok: () => http.Response(jsonEncode(<String, dynamic>{'status': 'approved'}), 200, headers: _json));
        if (r.statusCode == 409) movedOn = true;
        return r;
      };
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text('$kListingDurationDays يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'approved', 'runDays': kListingDurationDays, 'seenStatus': 'pending'});
      expect(find.text('بُتّ في هذا العرض قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(<int>[find.text('أسمنت التجربة').evaluate().length, find.text('عرض ثان').evaluate().length], <int>[0, 1]);
      expect(find.textContaining('تم اعتماد'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text('تعذر اعتماد العرض'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(s.said.where((String l) => l == _read).length, 2, reason: 'the list was read again');
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a verdict (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_l1)]));
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text(kListingRejectReasons.first));
      await _settle(tester);
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      expect(ModeratorSession.instance.isElevated, isFalse);
      expect(find.byType(ListingQueueApiPage), findsNothing);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('THE QUEUE REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the Firebase page\'s, with a retry', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await pump(tester, _Server(() => _refusal(403, 'forbidden', 'not_elevated')));
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(ListingQueueApiPage).evaluate().length], <Object>[false, 0]);
      await pump(tester, _Server(() => throw http.ClientException('offline')));
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
      final _Server s = _Server(() => _refusal(500, 'internal'));
      await pump(tester, s);
      expect(find.text('تعذر تحميل القائمة، تحقق من الاتصال'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[_row(_l1)]);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(<Object>[s.said.length, find.text('أسمنت التجربة').evaluate().length], <Object>[2, 1]);
    });

    testWidgets('A FULL PAGE (fifty) says there may be more, in the site\'s words; forty-nine does not', (WidgetTester tester) async {
      final List<Map<String, dynamic>> fifty = <Map<String, dynamic>>[
        for (int i = 0; i < 50; i++) _row('01a0c1d2-0000-7000-8000-0000000ab${i.toString().padLeft(3, '0')}', title: 'عرض $i'),
      ];
      final _Server s = _Server(_items(fifty));
      await pump(tester, s);
      expect(find.text('يعرض هذا الجدول 50 عرضًا فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.'), findsOneWidget);
      s.rows = _items(fifty.sublist(1));
      await tester.fling(find.text('عرض 1'), const Offset(0, 400), 1200);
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
          for (int i = 0; i < 52; i++) _row('01a0c1d2-0000-7000-8000-0000000ae${i.toString().padLeft(3, '0')}', title: 'عرض $i'),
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
          await tester.tap(find.text('$kListingDurationDays يومًا'));
          await _settle(tester);
          // E4: the chip only chooses; «نشر لمدة …» publishes.
          await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
          await _settle(tester);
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
        expect(<int>[find.text('عرض 50').evaluate().length, find.text('عرض 51').evaluate().length], <int>[1, 1]);
        expect(find.textContaining('لا توجد'), findsNothing);
        expect(find.textContaining('يعرض هذا الجدول'), findsNothing, reason: 'two is not a full page');
      });
    }

    testWidgets('Q3: A TAKEDOWN FROM «المنشورة» says what the screen drew: the listing PUBLISHED (`approved`), the whole body; the waiting tab\'s presses said `pending` (above)', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      late final _Server s;
      s = _Server(() => s.requests.last.url.queryParameters['status'] == 'published'
          ? _items(<Map<String, dynamic>>[<String, dynamic>{..._row(_l1), 'status': 'approved'}])()
          : _items(<Map<String, dynamic>>[])());
      await pump(tester, s);
      await tester.tap(find.byKey(const ValueKey<String>('queue-tab-published')));
      await _settle(tester);
      expect(s.said.last, 'GET /admin/listings?status=published&limit=50', reason: 'CONTROL: the history tab was read');
      await hideFromHistory(tester, note: ' مخالف لشروط النشر ');
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(posts.single.url.path, endsWith('/admin/listings/$_l1/decision'));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'rejected', 'note': 'مخالف لشروط النشر', 'seenStatus': 'approved'});
      await _drainToasts(tester);
    });
  });
}
