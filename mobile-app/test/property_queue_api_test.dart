// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The properties' queue on the API build (G13, G14): the client's requests and
// rows, and the page — what a row shows (the compliance facts the review
// checks), the run an approval picks, the refusal's reason, the refusals by
// code, the step-up's lapse, and a full page said as full.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/queue_tabs.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderation/property_queue_filters.dart';
import 'moderator_note_box_support.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _p1 = '01a0c1d2-0000-7000-8000-0000000ac001';
const String _p2 = '01a0c1d2-0000-7000-8000-0000000ac002';

/// The declared fixture (backend/etl/fixtures/known-numbers.txt).
const String _contact = '+966552160050';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 70, 'name': 'النرجس', 'cityId': 7}],
};

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// G13's row: a villa for sale with a good licence, unless asked otherwise.
Map<String, dynamic> _row(String id,
        {String title = 'فيلا التجربة',
        String ownerName = 'مالك التجربة',
        String? contactPhone = _contact,
        String offerGroup = 'sale',
        bool licenceLapsed = false,
        String? expiry = '2099-12-31',
        bool hasDisputes = false,
        List<String>? photos}) =>
    <String, dynamic>{
      'id': id, 'slug': 'villa-$id', 'title': title, 'description': 'فيلا دورين مع ملحق', 'propertyType': 'villa',
      'offerType': offerGroup == 'sale' ? 'sale' : 'unknown', 'offerGroup': offerGroup, 'price': 1500000, 'area': 400,
      'rooms': 6, 'bedrooms': 5, 'bathrooms': 4, 'floors': 2, 'status': 'pending', 'reviewNote': '', 'cityId': 7,
      'districtId': 70, 'contactPhone': contactPhone, 'hasDisputes': hasDisputes,
      'rightsNotes': hasDisputes ? 'نزاع على الحد الشمالي' : '', 'adLicenseNumber': '7200000001', 'adLicenseExpiry': expiry,
      'licenceLapsed': licenceLapsed, 'advertiserRole': 'owner', 'falLicenseNumber': '', 'photos': photos ?? <String>[],
      'ownerId': '01a0c1d2-0000-7000-8000-00000000c001', 'ownerName': ownerName,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    };

class _Server {
  _Server(this.rows);

  /// G13's answer, read again at every read.
  FutureOr<http.Response> Function() rows;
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
  late final PropertyQueueApi api = PropertyQueueApi(client, PlacesApi(client));
}

http.Response Function() _items(List<Map<String, dynamic>> rows) =>
    () => http.Response(jsonEncode(<String, dynamic>{'items': rows}), 200, headers: _json);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

const String _read = 'GET /admin/properties?status=pending&limit=50';

/// The run chips as a moderator reads them, by value: the app's day counts («7 أيام» takes the plural, «60 يومًا» the tanween), not «7 يومًا».
const Map<int, String> _runChips = <int, String>{7: '7 أيام', 14: '14 يومًا', 30: '30 يومًا', 60: '60 يومًا', 90: '90 يومًا', 180: '180 يومًا'};

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('PropertyQueueApi', () {
    test('G13: the pending fifty as the moderator, each as the card draws it — the city and district by name, the advertiser by G13\'s name, the photographs, the published number — and NO phone stamped as its owner', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_p1, photos: <String>['https://files.test/p1.webp']),
        _row(_p2, contactPhone: null),
      ]));
      final List<Property> properties = await s.api.pending();
      expect(s.said, <String>[_read]);
      expect(s.requests.single.headers['authorization'], 'Bearer acc');
      final Property p = properties.first;
      expect(<Object>[p.id, p.title, p.city, p.district, p.images, p.ownerName, p.ownerPhone, p.contactPhone, p.status, p.advertiserRole],
          <Object>[_p1, 'فيلا التجربة', 'الرياض', 'النرجس', <String>['https://files.test/p1.webp'], 'مالك التجربة', '', _contact,
            PropertyStatus.pending, AdvertiserRole.owner]);
      expect(p.isLicenceExpired, isFalse);
      expect(properties.last.contactPhone, '', reason: 'a number G13 gives as null is unstated, not an error');
    });

    test('THE PIN rides the row (23 Nov 2026): the moderator who approves an advert sees where it is; no pin, or half of one, is none', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        <String, dynamic>{..._row(_p1), 'lat': 24.8075, 'lng': 46.6355},
        <String, dynamic>{..._row(_p2), 'lat': null, 'lng': null},
        <String, dynamic>{..._row('01a0c1d2-0000-7000-8000-0000000ac003'), 'lat': 24.8, 'lng': null},
      ]));
      final List<Property> ps = await s.api.pending();
      expect(<Object?>[ps[0].lat, ps[0].lng, ps[0].hasPin], <Object?>[24.8075, 46.6355, true]);
      expect(ps[1].hasPin, isFalse);
      expect(ps[2].hasPin, isFalse, reason: 'half a pin');
    });

    test('G13\'s LICENCE is the server\'s word: lapsed reads lapsed whatever the date says; no expiry reads lapsed; a "wanted" post needs none', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_p1, licenceLapsed: true),
        _row(_p2, expiry: null),
        _row('01a0c1d2-0000-7000-8000-0000000ac003', offerGroup: 'wanted', expiry: null),
      ]));
      final List<Property> properties = await s.api.pending();
      expect(<bool>[for (final Property p in properties) p.isLicenceExpired], <bool>[true, true, false]);
    });

    test("0484: the moderator reads what the publisher checks say — نفاذ, the ad licence at REGA, a broker's FAL, and a "
        "FAL-hidden advert — each ✓ or ✗; a row from before them reads ✗", () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        <String, dynamic>{..._row(_p1), 'advertiserRole': 'broker', 'falLicenseNumber': '1100012345',
          'checks': <String, dynamic>{'adLicenceChecked': true, 'falVerified': false, 'nafathVerified': true, 'falHidden': true}},
        _row(_p2),
      ]));
      final List<Property> properties = await s.api.pending();
      expect(properties.map(propertyQueueChecks).toList(), <String>[
        '✓ نفاذ · ✓ ترخيص الإعلان لدى الهيئة · ✗ فال · مخفي حتى تجديد رخصة فال',
        '✗ نفاذ · ✗ ترخيص الإعلان لدى الهيئة',
      ]);
      expect(propertyQueueChecks(Property(id: 'w', title: 't', ownerPhone: '', ownerName: '', date: '', propertyType: 'villa',
              offerType: PropertyOfferType.wantedBuy, advertiserRole: AdvertiserRole.broker, nafathVerified: true)),
          '✓ نفاذ', reason: 'a «مطلوب» carries no licence and asks no FAL');
    });

    test("item 50 (A-50-2): the publisher's platform badge rides the row — true only for the literal true, on the waiting list and on a history tab; "
        "a row from before it, a word, or a number reads «no badge»; it is the row's own, not «نفاذ»", () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        <String, dynamic>{..._row(_p1), 'publisherVerified': true},
        <String, dynamic>{..._row(_p2), 'publisherVerified': false},
        _row('01a0c1d2-0000-7000-8000-0000000ac003'),
        <String, dynamic>{..._row('01a0c1d2-0000-7000-8000-0000000ac004'), 'publisherVerified': 'true'},
        <String, dynamic>{..._row('01a0c1d2-0000-7000-8000-0000000ac005'), 'publisherVerified': 1},
        // The badge is the platform's, not the state's: «نفاذ» alone gives the row no seal of ours.
        <String, dynamic>{..._row('01a0c1d2-0000-7000-8000-0000000ac006'), 'checks': <String, dynamic>{'nafathVerified': true}},
      ]));
      final List<Property> pending = await s.api.pending();
      expect(pending.map((Property p) => p.publisherVerified).toList(), <bool>[true, false, false, false, false, false]);
      expect(pending.last.nafathVerified, isTrue, reason: 'CONTROL: «نفاذ» was read, and did not make the platform badge');
      final QueuePage<Property> history = await s.api.byTab(QueueTab.all);
      expect(history.items.map((Property p) => p.publisherVerified).toList(), <bool>[true, false, false, false, false, false],
          reason: 'the history tabs read the same row');
    });

    test('item 50: the model reads the platform badge as the literal true and nothing else, whichever door built the JSON; a row no queue sent has none', () {
      for (final (Object? sent, bool read) in <(Object?, bool)>[(true, true), (false, false), (null, false), ('true', false), (1, false), ('', false)]) {
        expect(Property.fromJson(<String, dynamic>{'publisherVerified': sent}, id: 'p').publisherVerified, read, reason: 'sent $sent');
      }
      expect(Property.fromJson(<String, dynamic>{}, id: 'p').publisherVerified, isFalse, reason: 'a public detail or the owner\'s list carries no such key');
    });

    test('G14: an approval sends its run and no note; a refusal its note — trimmed, cut within the route\'s 300, none when empty — and no run', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[]));
      await s.api.decide(_p1, approve: true, seen: 'pending', runDays: 14);
      await s.api.decide(_p1, approve: true, seen: 'pending');
      await s.api.decide(_p1, approve: false, seen: 'pending', note: '  ${kPropertyRejectReasons.first}  ');
      await s.api.decide(_p1, approve: false, seen: 'pending', note: 'س' * 301);
      await s.api.decide(_p1, approve: false, seen: 'pending');
      // Q3: a takedown of a PUBLISHED advert says it saw it published.
      await s.api.decide(_p1, approve: false, seen: 'approved', note: 'مخالف');
      expect(s.said, List<String>.filled(6, 'POST /admin/properties/$_p1/decision'));
      final List<Object?> bodies = <Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)];
      expect(bodies.sublist(0, 3), <Object>[
        <String, dynamic>{'status': 'approved', 'runDays': 14, 'seenStatus': 'pending'},
        <String, dynamic>{'status': 'approved', 'runDays': 60, 'seenStatus': 'pending'},
        <String, dynamic>{'status': 'rejected', 'note': kPropertyRejectReasons.first, 'seenStatus': 'pending'},
      ]);
      expect((bodies[3]! as Map<String, dynamic>)['note'], 'س' * 300);
      expect(bodies[4], <String, dynamic>{'status': 'rejected', 'note': null, 'seenStatus': 'pending'});
      expect(bodies[5], <String, dynamic>{'status': 'rejected', 'note': 'مخالف', 'seenStatus': 'approved'}, reason: 'a takedown says it saw the advert published');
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
                      .push(MaterialPageRoute<void>(builder: (_) => PropertyQueueApiPage(queue: s.api))),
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

    testWidgets('AN ADVERTISER WITH NO NAME is «بدون اسم», as the site and the projects queue say (rev22, Q-N4)', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_p1, ownerName: '  ')])));
      expect(find.textContaining('المعلن: بدون اسم (مالك العقار)'), findsOneWidget);
    });

    testWidgets('A ROW: the advertisement as the board draws it, and the Firebase page\'s footer — the advertiser by name and role, the published number in the site\'s words, the licence, a disclosed dispute — and the two verdicts, with no delete and no filter', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_p1),
        _row(_p2, title: 'فيلا بترخيص منتهٍ', licenceLapsed: true, hasDisputes: true, contactPhone: null),
      ]));
      await pump(tester, s);
      expect(s.said, <String>[_read]);
      expect(find.text('مراجعة العقارات'), findsOneWidget);
      expect(find.textContaining('المعلن: \u2068مالك التجربة\u2069 (مالك العقار)'), findsNWidgets(2));
      expect(find.textContaining('رقم التواصل: \u2066$_contact\u2069'), findsOneWidget);
      expect(find.textContaining('الترخيص: 7200000001 حتى 31 ديسمبر 2099'), findsOneWidget);
      expect(find.textContaining('⚠ ترخيص الإعلان منتهٍ أو غير قابل للقراءة'), findsOneWidget);
      expect(find.textContaining('⚠ أفصح عن نزاع: نزاع على الحد الشمالي'), findsOneWidget);
      expect(<int>[find.text('اعتماد ونشر').evaluate().length, find.text('رفض').evaluate().length], <int>[2, 2]);
      // G5 (owner, 6 Nov): the old app's filters are back, as four tabs over the same queue; still no delete.
      // Five tabs: «المكتملة» is this queue's too (0425).
      expect(<int>[find.text('حذف').evaluate().length, find.byType(ChoiceChip).evaluate().length], <int>[0, 5]);
      expect(find.textContaining('يعرض هذا الجدول'), findsNothing);
    });

    testWidgets('NOTHING WAITING: the site\'s words (rev22, Q-N4)', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[])));
      expect(find.text('لا توجد إعلانات عقارية بانتظار المراجعة'), findsOneWidget);
    });

    testWidgets('APPROVED for a run: the sheet offers the Firebase page\'s runs, which are the site\'s, a dismissed sheet sends nothing, the run picked is sent, the row leaves, and the toast states the decision only — G14 answers its status, and a lapsed licence keeps an approved advert off the board (rev22, Q-1)', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_p1), _row(_p2, title: 'فيلا ثانية')]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      // The site's RUN_OPTIONS (webapp/src/lib/models/propertyQueueApi.ts).
      expect(<String>[for (final int d in <int>[7, 14, 30, 60, 90, 120, 180]) if (find.text(_runChips[d] ?? '-').evaluate().isNotEmpty) '$d'],
          <String>['7', '14', '30', '60', '90', '180']);
      // The grammar of the counts (pathwalk item 39, M review F3): three to ten take the plural, the rest the tanween, never «7 يومًا».
      expect(<String>[for (final Element e in find.descendant(of: find.byType(BottomSheet), matching: find.byType(ChoiceChip)).evaluate()) ((e.widget as ChoiceChip).label as Text).data!],
          <String>['7 أيام', '14 يومًا', '30 يومًا', '60 يومًا', '90 يومًا', '180 يومًا']);
      await tester.tapAt(const Offset(200, 100));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a dismissed sheet sent a verdict');
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text(_runChips[90]!));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(s.said.last, 'POST /admin/properties/$_p1/decision');
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'approved', 'runDays': 90, 'seenStatus': 'pending'});
      expect(<int>[find.text('فيلا التجربة').evaluate().length, find.text('فيلا ثانية').evaluate().length], <int>[0, 1]);
      expect(find.text('تم اعتماد الإعلان'), findsOneWidget);
      expect(find.textContaining('ونشره'), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED: a cancelled dialog sends nothing; a reason chip fills the field and is sent; a refusal with no reason is sent with none, as the Firebase page and the site both allow; «تم رفض الإعلان وإبلاغ صاحبه»', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_p1), _row(_p2, title: 'فيلا ثانية')]));
      await pump(tester, s);
      await tester.tap(find.text('رفض').first);
      await _settle(tester);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a cancelled refusal sent a verdict');
      await tester.tap(find.text('رفض').first);
      await _settle(tester);
      await tester.tap(find.text(kPropertyRejectReasons[1]));
      await _settle(tester);
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'rejected', 'note': kPropertyRejectReasons[1], 'seenStatus': 'pending'});
      expect(find.text('فيلا التجربة'), findsNothing);
      expect(find.text('تم رفض الإعلان وإبلاغ صاحبه'), findsOneWidget);
      await _drainToasts(tester);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(<Object?>[s.said.last, jsonDecode(s.requests.last.body)],
          <Object?>['POST /admin/properties/$_p2/decision', <String, dynamic>{'status': 'rejected', 'note': null, 'seenStatus': 'pending'}]);
      expect(find.text('فيلا ثانية'), findsNothing);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED VERDICTS: gone (404) leaves the row, said in the site\'s words; anything else keeps it with its buttons, said in the Firebase page\'s', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_p1)]));
      s.decision = () => _refusal(500, 'internal');
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await tester.tap(find.text(_runChips[kPropertyDurationDays]!));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(<int>[find.text('فيلا التجربة').evaluate().length, find.text('تعذر اعتماد الإعلان').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      s.decision = () => throw http.ClientException('offline');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(<int>[find.text('فيلا التجربة').evaluate().length, find.text('تعذر رفض الإعلان').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      expect(find.text('اعتماد ونشر'), findsOneWidget, reason: 'a failed verdict left its row busy');
      s.decision = () => _refusal(404, 'not_found');
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      await tester.tap(find.text(_runChips[kPropertyDurationDays]!));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(<int>[find.text('فيلا التجربة').evaluate().length, find.text(kPropertyQueueGone).evaluate().length], <int>[0, 1]);
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b). A colleague decided the item between this screen's read and the press: the door refuses 409 `state_changed` (the item is
    // held as `approved` now, the screen drew `pending`) and writes nothing. The fake server is the OPT-IN door: a press that names no `seenStatus`
    // would be answered 200, so a client that forgot the field meets no refusal and this test is red.
    testWidgets('Q3: A LATE PRESS (409 state_changed): the row leaves, the count with it, the owner\'s sentence is said, no done toast, the list is read again, the other row stays', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      bool movedOn = false;
      late final _Server s;
      s = _Server(() => _items(<Map<String, dynamic>>[if (!movedOn) _row(_p1), _row(_p2, title: 'فيلا ثانية')])());
      s.decision = () {
        final http.Response r = stalePress(s.requests.last, held: 'approved', ok: () => http.Response(jsonEncode(<String, dynamic>{'status': 'approved'}), 200, headers: _json));
        if (r.statusCode == 409) movedOn = true;
        return r;
      };
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text(_runChips[kPropertyDurationDays]!));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'approved', 'runDays': kPropertyDurationDays, 'seenStatus': 'pending'});
      expect(find.text('بُتّ في هذا الإعلان قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(<int>[find.text('فيلا التجربة').evaluate().length, find.text('فيلا ثانية').evaluate().length], <int>[0, 1]);
      expect(find.textContaining('تم اعتماد'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text('تعذر اعتماد الإعلان'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(s.said.where((String l) => l == _read).length, 2, reason: 'the list was read again');
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b), the mutant D4b: the waiting count the page draws above its rows goes down with the row, at once, while the list's own read is out.
    testWidgets('Q3: A LATE PRESS takes the waiting count down with the row AT ONCE: «2 of 5» is «1 of 4» while the read again is still out', (WidgetTester tester) async {
      final Completer<http.Response> again = Completer<http.Response>();
      int reads = 0;
      final _Server s = _Server(() async => ++reads == 1
          ? http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_p1), _row(_p2, title: 'فيلا ثانية')], 'total': 5}), 200, headers: _json)
          : await again.future);
      s.decision = () => stateChanged();
      await pump(tester, s);
      expect(find.text(propertyQueueShowing(2, 5)), findsOneWidget, reason: 'CONTROL: two rows of five waiting are drawn');
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text(_runChips[kPropertyDurationDays]!));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(reads, 2, reason: 'CONTROL: the list is being read again and that read is still out');
      expect(find.text('فيلا التجربة'), findsNothing);
      expect(find.text(propertyQueueShowing(1, 4)), findsOneWidget, reason: 'the row left but the count kept saying five until the read came back');
      again.complete(http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_p2, title: 'فيلا ثانية')], 'total': 4}), 200, headers: _json));
      await _settle(tester);
      expect(find.text(propertyQueueShowing(1, 4)), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a verdict (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_p1)]));
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('رفض الإعلان'));
      await _settle(tester);
      expect(ModeratorSession.instance.isElevated, isFalse);
      expect(find.byType(PropertyQueueApiPage), findsNothing);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('THE QUEUE REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the Firebase page\'s, with a retry', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await pump(tester, _Server(() => _refusal(403, 'forbidden', 'not_elevated')));
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(PropertyQueueApiPage).evaluate().length], <Object>[false, 0]);
      await pump(tester, _Server(() => throw http.ClientException('offline')));
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
      final _Server s = _Server(() => _refusal(500, 'internal'));
      await pump(tester, s);
      expect(find.text('تعذر تحميل القائمة، تحقق من الاتصال'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[_row(_p1)]);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(<Object>[s.said.length, find.text('فيلا التجربة').evaluate().length], <Object>[2, 1]);
    });

    testWidgets('A FULL PAGE (fifty) says there may be more, in the site\'s words; forty-nine does not', (WidgetTester tester) async {
      final List<Map<String, dynamic>> fifty = <Map<String, dynamic>>[
        for (int i = 0; i < 50; i++) _row('01a0c1d2-0000-7000-8000-0000000ac${i.toString().padLeft(3, '0')}', title: 'فيلا $i'),
      ];
      final _Server s = _Server(_items(fifty));
      await pump(tester, s);
      expect(find.text('يعرض هذا الجدول 50 إعلانًا فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.'), findsOneWidget);
      s.rows = _items(fifty.sublist(1));
      // The first row: with five tabs (0425) the chip row takes two lines on this screen and the second row is below the fold.
      await tester.fling(find.text('فيلا 0'), const Offset(0, 400), 1200);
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
          for (int i = 0; i < 52; i++) _row('01a0c1d2-0000-7000-8000-0000000ae${i.toString().padLeft(3, '0')}', title: 'فيلا $i'),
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
          await tester.tap(find.text(_runChips[90]!));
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
        expect(<int>[find.text('فيلا 50').evaluate().length, find.text('فيلا 51').evaluate().length], <int>[1, 1]);
        expect(find.textContaining('لا توجد إعلانات عقارية'), findsNothing);
        expect(find.textContaining('يعرض هذا الجدول'), findsNothing, reason: 'two is not a full page');
      });
    }

    // PWR5-CPM (CP-UNITS): the box counts and stops in CODE POINTS, as the route does.
    noteBoxTests('the property queue\'s refusal box («سبب الرفض»)', max: 300, open: (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_p1)])));
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      return find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
    });
  });
}
