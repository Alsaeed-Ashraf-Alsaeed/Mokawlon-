// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The projects' queue on the API build (D20, D21): the client's requests and
// rows, and the page — what a row shows, the publication, the refusal's
// reason (required, as the site and the Firebase page require it), the
// refusals by code, the step-up's lapse, and a full page said as full.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/request_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/styles/app_theme.dart' show AppChip;
import 'package:real_state/ui/pages/request_queue_api_page.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart' show CodePointCounter;
import 'moderator_note_box_support.dart';
import 'stale_press_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _r1 = '01a0c1d2-0000-7000-8000-0000000ad001';
const String _r2 = '01a0c1d2-0000-7000-8000-0000000ad002';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 4, 'label': 'كهرباء'}],
};

http.Response _refusal(int status, String code, [String? reason]) => http.Response(
    jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': code, if (reason != null) 'reason': reason}}), status,
    headers: _json);

/// D20's row.
Map<String, dynamic> _row(String id,
        {String customerName = 'عميل التجربة', String reviewNote = '', List<String>? sitePhotos, List<String>? inspiration, bool urgent = true,
          Map<String, dynamic>? previous}) =>
    <String, dynamic>{
      // 0511 (M9): present on a project that REPLACES a refused or taken-down one, null on every other.
      'previous': previous,
      'id': id, 'slug': 'project-$id', 'details': 'ترميم حمام كامل مع تغيير السباكة والبلاط', 'status': 'pending',
      'reviewNote': reviewNote, 'cityId': 7, 'districtId': null, 'projectTypeKey': 'renovation', 'contractScope': 'labourAndMaterials',
      'budgetMin': 5000, 'budgetMax': 12000, 'isUrgent': urgent, 'tradeIds': <int>[4, 3, 99],
      'sitePhotos': sitePhotos ?? <String>[], 'inspirationPhotos': inspiration ?? <String>[],
      'customerId': '01a0c1d2-0000-7000-8000-00000000d001', 'customerName': customerName,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    };

class _Server {
  _Server(this.rows);

  /// D20's answer, read again at every read.
  http.Response Function() rows;
  http.Response Function() decision =
      () => http.Response(jsonEncode(<String, dynamic>{'status': 'open', 'announced': 3}), 200, headers: _json);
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
  late final RequestQueueApi api = RequestQueueApi(client, PlacesApi(client), TradesApi(client));
}

http.Response Function() _items(List<Map<String, dynamic>> rows) =>
    () => http.Response(jsonEncode(<String, dynamic>{'items': rows}), 200, headers: _json);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

const String _read = 'GET /admin/requests?status=pending&limit=50';
const String _needsReason = 'اكتب سبب الرفض أولاً — يصل نصه لصاحب المشروع';

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('RequestQueueApi', () {
    test('D20: the pending fifty as the moderator, each as the card draws it — the city by name, the trades by label in the customer\'s order, both galleries, the customer by D20\'s name, the previous note — and NO phone stamped as its customer', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_r1, reviewNote: 'الصور غير واضحة', sitePhotos: <String>['https://files.test/s1.webp'], inspiration: <String>['https://files.test/i1.webp']),
      ]));
      final List<AskedService> projects = await s.api.pending();
      expect(s.said, <String>[_read]);
      expect(s.requests.single.headers['authorization'], 'Bearer acc');
      final AskedService p = projects.single;
      expect(<Object>[p.apiId, p.location, p.services, p.images, p.inspirationImages, p.customerName, p.customerPhone, p.reviewNote, p.status, p.isOpen, p.isUrgent, p.budgetMin, p.budgetMax, p.date],
          <Object>[_r1, 'الرياض', <String>['كهرباء', 'سباكة'], <String>['https://files.test/s1.webp'], <String>['https://files.test/i1.webp'],
            'عميل التجربة', '', 'الصور غير واضحة', AskedServiceStatus.pending, false, true, 5000, 12000, '2026-11-01T10:00:00.000Z']);
    });

    test('D21: a publication sends `open` and no note; a refusal its reason — trimmed, cut within the column\'s 500', () async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[]));
      await s.api.decide(_r1, publish: true, seen: 'pending');
      await s.api.decide(_r1, publish: false, seen: 'pending', note: '  ${kProjectRejectReasons.first}  ');
      await s.api.decide(_r1, publish: false, seen: 'pending', note: 'س' * 501);
      // Q3: a takedown of a PUBLISHED project says it saw it OPEN (the project's own word for published).
      await s.api.decide(_r1, publish: false, seen: 'open', note: 'مخالف');
      expect(s.said, List<String>.filled(4, 'POST /admin/requests/$_r1/decision'));
      final List<Object?> bodies = <Object?>[for (final http.Request r in s.requests) jsonDecode(r.body)];
      expect(bodies.sublist(0, 2), <Object>[
        <String, dynamic>{'status': 'open', 'seenStatus': 'pending'},
        <String, dynamic>{'status': 'rejected', 'note': kProjectRejectReasons.first, 'seenStatus': 'pending'},
      ]);
      expect((bodies[2]! as Map<String, dynamic>)['note'], 'س' * 500);
      expect((bodies[2]! as Map<String, dynamic>)['seenStatus'], 'pending');
      expect(bodies[3], <String, dynamic>{'status': 'rejected', 'note': 'مخالف', 'seenStatus': 'open'}, reason: 'a takedown says it saw the project open');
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
                      .push(MaterialPageRoute<void>(builder: (_) => RequestQueueApiPage(queue: s.api))),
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

    testWidgets('W7 (modcancel MC-APP-OFFERS, MEDIUM-1): the «المنشورة» tab\'s «إخفاء المحتوى» on a project says what hiding does above the reason field, and the note it sends is the same',
        (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      final _Server s = _Server(_items(<Map<String, dynamic>>[]));
      await pump(tester, s);
      s.rows = _items(<Map<String, dynamic>>[<String, dynamic>{..._row(_r1), 'status': 'open'}]);
      await tester.tap(find.byKey(const ValueKey<String>('queue-tab-published')));
      await _settle(tester);
      expect(find.byKey(const ValueKey<String>('queue-row-hide')), findsOneWidget, reason: 'CONTROL: the published row has its takedown');
      await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
      await tester.pumpAndSettle();
      expect(find.text('إخفاء المشروع يلغيه ويلغي العروض عليه والمعاينات المحجوزة، ويصل إشعار بذلك لصاحبه وللمقاولين، ولا يمكن التراجع عنه'), findsOneWidget);
      expect(tester.getRect(find.byKey(const ValueKey<String>('takedown-warning'))).bottom,
          lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('takedown-note'))).top), reason: 'above the reason field');
      // N4 (the walk of 7 Dec 2026): the reason reaches the project's owner, «صاحب المشروع».
      expect(find.text('سبب الإخفاء (يصل لصاحب المشروع)'), findsOneWidget);
      expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsNothing);
      await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), ' مخالف لشروط النشر ');
      await tester.pump();
      await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
      await _settle(tester);
      expect(jsonDecode(s.requests.firstWhere((http.Request r) => r.url.path.endsWith('/decision')).body),
          <String, dynamic>{'status': 'rejected', 'note': 'مخالف لشروط النشر', 'seenStatus': 'open'});
      await _drainToasts(tester);
    });

    testWidgets('URGENT: a waiting urgent project says so, as the site\'s queue does — the card draws urgency only on an open project, and one waiting here is not open yet (rev22, Q-N2)', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_r1), _row(_r2, customerName: 'عميل ثان', urgent: false)])));
      expect(find.widgetWithText(AppChip, 'عاجل'), findsOneWidget);
    });

    testWidgets('A REPLACEMENT (0511, M9; API-MOD-QUEUE-PREVIOUS): the card says it answers a refusal and what that refusal said — through the link, '
        'since the old project is deleted and in no tab; one with no reason says only that; every other project says neither', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[
        _row(_r1, previous: <String, dynamic>{'reviewNote': 'الصور غير واضحة', 'reviewedAt': '2026-11-01T09:00:00.000Z'}),
        _row(_r2, previous: <String, dynamic>{'reviewNote': '', 'reviewedAt': null}),
        _row('01a0c1d2-0000-7000-8000-00000000c003'),
      ])));
      expect(find.text('أُعيد إرساله بعد رفض سابق: الصور غير واضحة'), findsOneWidget);
      expect(find.text('أُعيد إرساله بعد رفض سابق'), findsOneWidget, reason: 'a refusal with no reason is still said to be one');
      expect(find.textContaining('أُعيد إرساله بعد رفض سابق'), findsNWidgets(2), reason: 'the third project is no replacement');
      expect(find.textContaining('سبب الرفض السابق'), findsNothing);
    });

    testWidgets('A ROW: the card a contractor would see, the previous refusal\'s note, the customer by name and no phone, and the two verdicts, with no «المرفوضة» bucket', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[
        _row(_r1, reviewNote: 'الصور غير واضحة'),
        _row(_r2, customerName: ''),
      ]));
      await pump(tester, s);
      expect(s.said, <String>[_read]);
      expect(find.text('مراجعة المشاريع'), findsOneWidget);
      expect(find.text('سبب الرفض السابق: الصور غير واضحة'), findsOneWidget);
      // A named customer is said once, on the row's line under the card: the card names no poster since design «E»
      // (the owner, 15 Nov 2026). A nameless one is «بدون اسم» there.
      expect(<int>[find.text('عميل التجربة').evaluate().length, find.text('بدون اسم').evaluate().length], <int>[1, 1]);
      expect(find.textContaining('+966'), findsNothing, reason: 'no customer\'s phone is drawn, as D20 sends none');
      expect(<int>[find.text('اعتماد ونشر').evaluate().length, find.text('رفض').evaluate().length], <int>[2, 2]);
      // G5 (owner, 6 Nov): «المرفوضة» is back, as one of four tabs over the same queue.
      expect(<int>[find.text('المرفوضة').evaluate().length, find.byType(ChoiceChip).evaluate().length], <int>[1, 4]);
      expect(find.textContaining('يعرض هذا الجدول'), findsNothing);
    });

    testWidgets('NOTHING WAITING: the Firebase page\'s words', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[])));
      expect(<int>[find.text('لا توجد مشاريع بانتظار المراجعة').evaluate().length, find.text('كل ما وصل تمت مراجعته.').evaluate().length],
          <int>[1, 1]);
    });

    testWidgets('PUBLISHED: one tap sends `open`, the row leaves, «تم نشر المشروع»', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_r1), _row(_r2, customerName: 'عميل ثان')]));
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      expect(<Object?>[s.said.last, jsonDecode(s.requests.last.body)],
          <Object?>['POST /admin/requests/$_r1/decision', <String, dynamic>{'status': 'open', 'seenStatus': 'pending'}]);
      expect(<int>[find.text('عميل التجربة').evaluate().length, find.text('عميل ثان').evaluate().length], <int>[0, 1]);
      expect(find.text('تم نشر المشروع'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED: a cancelled dialog sends nothing; no reason, or only spaces, is refused in the site\'s words and sends nothing; a chip fills the field and clears that; the reason sent is the one in the field; «تم رفض المشروع»', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_r1)]));
      await pump(tester, s);
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a cancelled refusal sent a verdict');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      expect(find.text(_needsReason), findsNothing);
      await tester.tap(find.text('رفض المشروع'));
      await _settle(tester);
      await tester.enterText(find.byType(TextField), '   ');
      await tester.tap(find.text('رفض المشروع'));
      await _settle(tester);
      expect(s.said, <String>[_read], reason: 'a refusal with no reason was sent');
      expect(find.text(_needsReason), findsOneWidget);
      expect(tester.widget<TextField>(find.byType(TextField)).decoration!.errorMaxLines, 2,
          reason: 'one line clipped the sentence beside the counter (rev22, Q-N1)');
      expect(find.text('رفض المشروع'), findsOneWidget, reason: 'the dialog closed on an empty reason');
      await tester.tap(find.text(kProjectRejectReasons[3]));
      await _settle(tester);
      expect(find.text(_needsReason), findsNothing, reason: 'a chosen reason still says none was chosen');
      await tester.tap(find.text('رفض المشروع'));
      await _settle(tester);
      expect(jsonDecode(s.requests.last.body), <String, dynamic>{'status': 'rejected', 'note': kProjectRejectReasons[3], 'seenStatus': 'pending'});
      expect(find.text('عميل التجربة'), findsNothing);
      expect(find.text('تم رفض المشروع'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('REFUSED VERDICTS: gone (404) leaves the row, said in the site\'s words; anything else keeps it with its buttons, said in the Firebase page\'s', (WidgetTester tester) async {
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_r1)]));
      s.decision = () => _refusal(500, 'internal');
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      expect(<int>[find.text('عميل التجربة').evaluate().length, find.text('تعذر حفظ القرار، حاول مرة أخرى').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      s.decision = () => throw http.ClientException('offline');
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text(kProjectRejectReasons.first));
      await _settle(tester);
      await tester.tap(find.text('رفض المشروع'));
      await _settle(tester);
      expect(<int>[find.text('عميل التجربة').evaluate().length, find.text('تعذر حفظ القرار، حاول مرة أخرى').evaluate().length], <int>[1, 1]);
      await _drainToasts(tester);
      expect(find.text('اعتماد ونشر'), findsOneWidget, reason: 'a failed verdict left its row busy');
      s.decision = () => _refusal(404, 'not_found');
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      expect(<int>[find.text('عميل التجربة').evaluate().length, find.text(kRequestQueueGone).evaluate().length], <int>[0, 1]);
      await _drainToasts(tester);
    });

    // Q3 (pwR5-Q3b). A colleague decided the item between this screen's read and the press: the door refuses 409 `state_changed` (the item is
    // held as `approved` now, the screen drew `pending`) and writes nothing. The fake server is the OPT-IN door: a press that names no `seenStatus`
    // would be answered 200, so a client that forgot the field meets no refusal and this test is red.
    testWidgets('Q3: A LATE PRESS (409 state_changed): the project leaves, the owner\'s sentence is said, no done toast, the list is read again, the other row stays', (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      bool movedOn = false;
      late final _Server s;
      s = _Server(() => _items(<Map<String, dynamic>>[if (!movedOn) _row(_r1), _row(_r2, customerName: 'عميل ثان')])());
      s.decision = () {
        final http.Response r = stalePress(s.requests.last, held: 'open', ok: () => http.Response(jsonEncode(<String, dynamic>{'status': 'open', 'announced': 3}), 200, headers: _json));
        if (r.statusCode == 409) movedOn = true;
        return r;
      };
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      final List<http.Request> posts = <http.Request>[for (final http.Request r in s.requests) if (r.method == 'POST') r];
      expect(posts, hasLength(1));
      expect(jsonDecode(posts.single.body), <String, dynamic>{'status': 'open', 'seenStatus': 'pending'});
      expect(find.text('بُتّ في هذا المشروع قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
      expect(<int>[find.text('عميل التجربة').evaluate().length, find.text('عميل ثان').evaluate().length], <int>[0, 1]);
      expect(find.text('تم نشر المشروع'), findsNothing, reason: 'nothing was saved: no done toast');
      expect(find.text('تعذر حفظ القرار، حاول مرة أخرى'), findsNothing, reason: 'a refusal the page understands is not «failed»');
      expect(s.said.where((String l) => l == _read).length, 2, reason: 'the list was read again');
      await _drainToasts(tester);
    });

    testWidgets('THE STEP-UP LAPSED on a verdict (403): the elevation is forgotten and the page leaves', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      final _Server s = _Server(_items(<Map<String, dynamic>>[_row(_r1)]));
      s.decision = () => _refusal(403, 'forbidden', 'not_elevated');
      await pump(tester, s);
      await tester.tap(find.text('اعتماد ونشر'));
      await _settle(tester);
      expect(ModeratorSession.instance.isElevated, isFalse);
      expect(find.byType(RequestQueueApiPage), findsNothing);
      expect(find.text('افتح القائمة'), findsOneWidget);
    });

    testWidgets('THE QUEUE REFUSED (403) on its read is the same lapse; no network is said in the network\'s words; any other failure in the Firebase page\'s, with a retry', (WidgetTester tester) async {
      ModeratorSession.instance.elevatedUntil(DateTime.now().add(const Duration(hours: 1)));
      await pump(tester, _Server(() => _refusal(403, 'forbidden', 'not_elevated')));
      expect(<Object>[ModeratorSession.instance.isElevated, find.byType(RequestQueueApiPage).evaluate().length], <Object>[false, 0]);
      await pump(tester, _Server(() => throw http.ClientException('offline')));
      expect(<int>[find.text('تعذر تحميل القائمة').evaluate().length, find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت').evaluate().length],
          <int>[1, 1]);
      final _Server s = _Server(() => _refusal(500, 'internal'));
      await pump(tester, s);
      expect(find.text('تحقق من الاتصال ثم اسحب للتحديث'), findsOneWidget);
      s.rows = _items(<Map<String, dynamic>>[_row(_r1)]);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(<Object>[s.said.length, find.text('عميل التجربة').evaluate().length], <Object>[2, 1]);
    });

    testWidgets('A FULL PAGE (fifty) says there may be more, in the site\'s words; forty-nine does not', (WidgetTester tester) async {
      final List<Map<String, dynamic>> fifty = <Map<String, dynamic>>[
        for (int i = 0; i < 50; i++) _row('01a0c1d2-0000-7000-8000-0000000ad${i.toString().padLeft(3, '0')}', customerName: 'عميل $i'),
      ];
      final _Server s = _Server(_items(fifty));
      await pump(tester, s);
      expect(find.text('يعرض هذا الجدول 50 مشروعاً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.'), findsOneWidget);
      s.rows = _items(fifty.sublist(1));
      await tester.fling(find.text('يعرض هذا الجدول 50 مشروعاً فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.'), const Offset(0, 400), 1200);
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
          for (int i = 0; i < 52; i++) _row('01a0c1d2-0000-7000-8000-0000000ae${i.toString().padLeft(3, '0')}', customerName: 'عميل $i'),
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
        expect(<bool>[find.text('عميل 50').evaluate().isNotEmpty, find.text('عميل 51').evaluate().isNotEmpty], <bool>[true, true],
            reason: 'the two the server still held');
        expect(find.textContaining('لا توجد'), findsNothing);
        expect(find.textContaining('يعرض هذا الجدول'), findsNothing, reason: 'two is not a full page');
      });
    }

    // PWR5-CPM (CP-UNITS): the box counts and stops in CODE POINTS, as the route does.
    noteBoxTests('the request queue\'s refusal box («سبب الرفض»)', max: 500, open: (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_r1)])));
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      return find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
    });

    // The counter shares a row with the error sentence (errorMaxLines 2, rev22 Q-N1): an empty note refused draws both, side by side and inside the box (a layout check in the test's face).
    testWidgets('AN EMPTY NOTE REFUSED draws the sentence and the «0 / 500» counter on one row, not over each other and inside the box', (WidgetTester tester) async {
      await pump(tester, _Server(_items(<Map<String, dynamic>>[_row(_r1)])));
      await tester.tap(find.text('رفض'));
      await _settle(tester);
      await tester.tap(find.text('رفض المشروع'));
      await _settle(tester);
      final Finder box = find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
      final Finder counter = find.descendant(of: box, matching: find.byType(CodePointCounter));
      expect(find.text(_needsReason), findsOneWidget);
      expect(tester.widget<Text>(find.descendant(of: counter, matching: find.byType(Text))).data, '0 / 500');
      final Rect sentence = tester.getRect(find.text(_needsReason)), count = tester.getRect(counter), frame = tester.getRect(box);
      expect(sentence.overlaps(count), isFalse, reason: 'the counter sits over the sentence');
      expect(<bool>[sentence.left >= frame.left, sentence.right <= frame.right, count.left >= frame.left, count.right <= frame.right], <bool>[true, true, true, true]);
      expect(tester.widget<TextField>(box).decoration!.errorMaxLines, 2, reason: 'two lines for the sentence (rev22, Q-N1)');
      expect(tester.takeException(), isNull);
    });
  });
}
