// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G4 + G5 (owner, 6 Nov: the old app's queue filters, and "Hide it, keep the record"; server
// 73c95a0d by main2): the four review queues read by status. Decisions stay on «قيد المراجعة»; the
// other tabs are the history, newest changed first, paged by a cursor of their own. A rejected row
// shows its reason; a published one can be opened or hidden; a waiting one under «الكل» shows its
// badge only. The words are the site's.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/queue_tabs.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/api/request_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderation/queue_history.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

/// The site's words, written out so a word that drifts fails here.
const Map<String, String> _siteCopy = <String, String>{
  'empty': 'لا يوجد شيء في هذا التبويب',
  'next': 'الصفحة التالية',
  'first': 'أول القائمة',
  'reason': 'سبب الرفض:',
  'view': 'عرض',
  'loadFailed': 'تعذر تحميل القائمة، تحقق من الاتصال',
  'retry': 'إعادة المحاولة',
};

http.Response _ok(Object body) => http.Response(jsonEncode(body), 200, headers: _json);

/// A server that records every read but the catalogues, and answers [rows] for the queue reads.
class _Server {
  _Server(this.rows);

  http.Response Function(Uri url) rows;
  http.Response Function() decision = () => _ok(<String, dynamic>{'status': 'rejected'});
  final List<String> said = <String>[];
  final List<String> bodies = <String>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') {
        return _ok(<String, dynamic>{
          'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
          'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
          'districts': <Map<String, dynamic>>[],
        });
      }
      if (path == '/trades') return _ok(<String, dynamic>{'items': <Map<String, dynamic>>[]});
      said.add('${req.method} $path${req.url.hasQuery ? '?${req.url.query}' : ''}');
      if (path.endsWith('/decision')) {
        bodies.add(req.body);
        return decision();
      }
      return rows(req.url);
    }),
  );
}

Map<String, dynamic> _property(String id, String title,
        {String status = 'approved', String reviewNote = '', String deal = 'available', String offer = 'sale', String group = 'sale'}) =>
    <String, dynamic>{
      'dealStatus': deal,
      'id': id, 'slug': 'villa-$id', 'title': title, 'description': 'فيلا دورين', 'propertyType': 'villa',
      'offerType': offer, 'offerGroup': group, 'price': 1500000, 'area': 400, 'rooms': 6, 'bedrooms': 5,
      'bathrooms': 4, 'floors': 2, 'status': status, 'reviewNote': reviewNote, 'cityId': 7, 'districtId': null,
      'contactPhone': '+966552160050', 'hasDisputes': false, 'rightsNotes': '', 'adLicenseNumber': '7200000001',
      'adLicenseExpiry': '2099-12-31', 'licenceLapsed': false, 'advertiserRole': 'owner', 'falLicenseNumber': '',
      'photos': <String>[], 'ownerId': '01a0c1d2-0000-7000-8000-00000000c001', 'ownerName': 'مالك',
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-02T10:00:00.000Z',
    };

/// A row of the generic list's own: a title, a status and a note.
typedef _Row = ({String title, String status, String note});

const String _p1 = '01a0c1d2-0000-7000-8000-0000000ac001';
const String _p2 = '01a0c1d2-0000-7000-8000-0000000ac002';

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _host(WidgetTester tester, Widget child) => tester.pumpWidget(ScreenUtilInit(
      key: UniqueKey(),
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: child)),
    ));

void main() {
  setUp(() => ModeratorSession.instance.forget());
  tearDown(() => ModeratorSession.instance.forget());

  test('the tabs, their order and words, and the query each is read with', () {
    expect(<String>[for (final QueueTab t in QueueTab.values) t.label], <String>['الكل', 'قيد المراجعة', 'المنشورة', 'المكتملة', 'المرفوضة']);
    expect(<String>[for (final QueueTab t in QueueTab.values) t.wire], <String>['all', 'pending', 'published', 'completed', 'rejected']);
    expect(QueueTab.withDeal, QueueTab.values);
    expect(QueueTab.withoutDeal, <QueueTab>[QueueTab.all, QueueTab.pending, QueueTab.published, QueueTab.rejected]);
    expect(QueueTab.first, QueueTab.pending);
    expect(queueQuery(QueueTab.pending, 50, cursor: 'c1'), <String, Object?>{'status': 'pending', 'limit': '50'});
    expect(queueQuery(QueueTab.rejected, 50), <String, Object?>{'status': 'rejected', 'limit': '50'});
    expect(queueQuery(QueueTab.all, 50, cursor: ''), <String, Object?>{'status': 'all', 'limit': '50'});
    expect(queueQuery(QueueTab.published, 50, cursor: 'c1'), <String, Object?>{'status': 'published', 'limit': '50', 'cursor': 'c1'});
    expect(kQueueHistoryCopy, _siteCopy);
  });

  test('«المكتملة» (0425): the server\'s two tab sets, read from its source, are the app\'s two', () {
    final String core = File('../backend/core/src/queue-history.ts').readAsStringSync();
    List<String> listOf(String name) {
      final RegExpMatch? m = RegExp('export const $name = \\[([^\\]]*)\\] as const;').firstMatch(core);
      expect(m, isNotNull, reason: '$name is no longer a literal list in queue-history.ts');
      return <String>[for (final RegExpMatch w in RegExp("'([a-z]+)'").allMatches(m!.group(1)!)) w.group(1)!]..sort();
    }
    List<String> wires(List<QueueTab> tabs) => <String>[for (final QueueTab t in tabs) t.wire]..sort();
    expect(listOf('QUEUE_TABS'), wires(QueueTab.withDeal));
    expect(listOf('QUEUE_TABS_WITHOUT_DEAL'), wires(QueueTab.withoutDeal));
    // The two routes that offer it are the two whose pages draw it.
    for (final String route in <String>['property-routes.ts', 'listing-routes.ts']) {
      expect(File('../backend/api/src/$route').readAsStringSync(), contains("status: { type: 'string', enum: [...QUEUE_TABS] }"), reason: route);
    }
    for (final String route in <String>['ad-routes.ts', 'request-routes.ts']) {
      expect(File('../backend/api/src/$route').readAsStringSync(), contains("enum: ['pending', 'published', 'rejected', 'all']"), reason: route);
    }
  });

  testWidgets('the tab row: «المكتملة» where the queue is given it, and not by default', (WidgetTester tester) async {
    await _host(tester, QueueTabBar(selected: QueueTab.pending, onSelected: (_) {}));
    expect(find.text('المكتملة'), findsNothing);
    expect(find.byType(ChoiceChip), findsNWidgets(4));
    final List<QueueTab> picked = <QueueTab>[];
    await _host(tester, QueueTabBar(selected: QueueTab.pending, onSelected: picked.add, tabs: QueueTab.withDeal));
    expect(find.byType(ChoiceChip), findsNWidgets(5));
    await tester.tap(find.text('المكتملة'));
    await tester.pump();
    expect(picked, <QueueTab>[QueueTab.completed]);
  });

  test('«المكتملة» is read as status=completed; a row\'s deal comes through', () async {
    final _Server s = _Server((Uri u) => _ok(<String, dynamic>{
          'items': <Object>[
            <String, dynamic>{'id': 'p1', 'slug': 's', 'title': 'فيلا', 'status': 'approved', 'dealStatus': 'closed', 'photos': <String>[],
              'ownerId': 'o', 'licenceLapsed': false, 'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z'},
          ],
          'nextCursor': null,
        }));
    final PropertyQueueApi properties = PropertyQueueApi(s.client, PlacesApi(s.client));
    final QueuePage<Property> page = await properties.byTab(QueueTab.completed);
    expect(page.items.single.dealStatus, PropertyDealStatus.closed);
    await ListingQueueApi(s.client, PlacesApi(s.client)).byTab(QueueTab.completed, cursor: 'c3');
    expect(s.said.where((String l) => l.startsWith('GET /admin/')).toList(), <String>[
      'GET /admin/properties?status=completed&limit=50',
      'GET /admin/listings?status=completed&limit=50&cursor=c3',
    ]);
  });

  test('a page: its rows, and a next cursor only where one is a non-empty string', () {
    String row(Map<String, dynamic> m) => '${m['id']}';
    final QueuePage<String> p = queuePageFrom<String>(<String, dynamic>{'items': <Object>[<String, dynamic>{'id': 'a'}, 'junk'], 'nextCursor': 'n1'}, row);
    expect(p.items, <String>['a']);
    expect(p.nextCursor, 'n1');
    for (final Object? next in <Object?>[null, '', 7]) {
      expect(queuePageFrom<String>(<String, dynamic>{'items': <Object>[], 'nextCursor': next}, row).nextCursor, isNull);
    }
    expect(queuePageFrom<String>(<String, dynamic>{}, row).items, isEmpty);
  });

  test('each kind reads its own route, by tab, with the cursor only past the first page', () async {
    final _Server s = _Server((Uri u) => _ok(<String, dynamic>{'items': <Object>[], 'nextCursor': 'n2'}));
    final PropertyQueueApi properties = PropertyQueueApi(s.client, PlacesApi(s.client));
    final ListingQueueApi listings = ListingQueueApi(s.client, PlacesApi(s.client));
    final AdQueueApi ads = AdQueueApi(s.client, PlacesApi(s.client), TradesApi(s.client));
    final RequestQueueApi requests = RequestQueueApi(s.client, PlacesApi(s.client), TradesApi(s.client));
    expect((await properties.byTab(QueueTab.rejected)).nextCursor, 'n2');
    await listings.byTab(QueueTab.published, cursor: 'c1');
    await ads.byTab(QueueTab.all);
    await requests.byTab(QueueTab.published, cursor: 'c9');
    await requests.byTab(QueueTab.pending, cursor: 'ignored');
    expect(s.said, <String>[
      'GET /admin/properties?status=rejected&limit=50',
      'GET /admin/listings?status=published&limit=50&cursor=c1',
      'GET /admin/ads?status=all&limit=50',
      'GET /admin/requests?status=published&limit=50&cursor=c9',
      'GET /admin/requests?status=pending&limit=50',
    ]);
  });

  group('a history tab', () {
    late List<String?> asked;
    late List<String> hidden;
    late int lapsed;
    late List<String> opened;

    Widget list(
      QueueTab tab,
      Future<QueuePage<_Row>> Function(String? cursor) read, {
      Future<void> Function(_Row, String)? hide,
      String? hideWarning,
      String? hideReasonLabel,
    }) =>
        QueueHistoryList<_Row>(
          tab: tab,
          read: (QueueTab t, String? cursor) {
            asked.add(cursor);
            return read(cursor);
          },
          tile: (BuildContext ctx, _Row r, Widget footer) => Column(children: <Widget>[Text(r.title), footer]),
          person: (_Row r) => Text('who:${r.title}'),
          badgeOf: (_Row r) => '«${r.status}»',
          isPublished: (_Row r) => r.status == 'approved',
          isRejected: (_Row r) => r.status == 'rejected',
          noteOf: (_Row r) => r.note,
          open: (_Row r) => opened.add(r.title),
          hide: hide ?? (_Row r, String note) async => hidden.add('${r.title}|$note'),
          onLapsed: () => lapsed++,
          hideWarning: hideWarning,
          hideReasonLabel: hideReasonLabel,
        );

    setUp(() {
      asked = <String?>[];
      hidden = <String>[];
      lapsed = 0;
      opened = <String>[];
      ModeratorSession.instance.standing(listed: true, elevated: true);
    });

    testWidgets('nothing in it: the site\'s words', (WidgetTester tester) async {
      await _host(tester, list(QueueTab.rejected, (_) async => const QueuePage<_Row>(<_Row>[], null)));
      await _settle(tester);
      expect(find.text('لا يوجد شيء في هذا التبويب'), findsOneWidget);
      expect(find.text('الصفحة التالية'), findsNothing);
      expect(find.text('أول القائمة'), findsNothing);
    });

    testWidgets('each row\'s footer opens on its publisher, the line its queue hands in, above the badge', (WidgetTester tester) async {
      await _host(tester, list(QueueTab.all, (_) async => const QueuePage<_Row>(<_Row>[
            (title: 'مرفوض', status: 'rejected', note: 'صور غير واضحة'),
            (title: 'بانتظار', status: 'pending', note: ''),
            (title: 'منشور', status: 'approved', note: ''),
          ], null)));
      await _settle(tester);
      final List<Element> badges = find.byKey(const ValueKey<String>('queue-row-badge')).evaluate().toList();
      expect(badges, hasLength(3));
      final List<String> rows = <String>['مرفوض', 'بانتظار', 'منشور'];
      for (int i = 0; i < rows.length; i++) {
        final Finder who = find.text('who:${rows[i]}');
        expect(who, findsOneWidget, reason: 'the ${rows[i]} row names nobody');
        // In its own footer: below its title, above its own badge.
        expect(tester.getTopLeft(who).dy, greaterThan(tester.getTopLeft(find.text(rows[i])).dy));
        expect(tester.getTopLeft(who).dy, lessThan(tester.getTopLeft(find.byElementPredicate((Element e) => e == badges[i])).dy));
      }
    });

    testWidgets('each row its badge; a rejected one its reason and no action; a waiting one its badge only',
        (WidgetTester tester) async {
      await _host(tester, list(QueueTab.all, (_) async => const QueuePage<_Row>(<_Row>[
            (title: 'مرفوض بسبب', status: 'rejected', note: '  صور غير واضحة '),
            (title: 'مرفوض بلا سبب', status: 'rejected', note: '  '),
            (title: 'بانتظار', status: 'pending', note: ''),
            (title: 'منشور', status: 'approved', note: 'قديم'),
          ], null)));
      await _settle(tester);
      expect(find.byKey(const ValueKey<String>('queue-row-badge')), findsNWidgets(4));
      expect(find.text('«rejected»'), findsNWidgets(2));
      expect(find.text('سبب الرفض: صور غير واضحة'), findsOneWidget);
      expect(find.textContaining('سبب الرفض'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('queue-row-hide')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('queue-row-view')), findsOneWidget);
      expect(find.text('إخفاء المحتوى'), findsOneWidget);
      // A published row's old note is not a reason to show.
      expect(find.textContaining('قديم'), findsNothing);
      await tester.tap(find.text('عرض'));
      expect(opened, <String>['منشور']);
    });

    testWidgets('paging: «الصفحة التالية» reads the next page, «أول القائمة» the first again', (WidgetTester tester) async {
      await _host(tester, list(QueueTab.published, (String? c) async => c == null
          ? const QueuePage<_Row>(<_Row>[(title: 'صفحة 1', status: 'approved', note: '')], 'c1')
          : const QueuePage<_Row>(<_Row>[(title: 'صفحة 2', status: 'approved', note: '')], null)));
      await _settle(tester);
      expect(find.text('أول القائمة'), findsNothing);
      await tester.tap(find.text('الصفحة التالية'));
      await _settle(tester);
      expect(find.text('صفحة 2'), findsOneWidget);
      expect(find.text('صفحة 1'), findsNothing);
      expect(find.text('الصفحة التالية'), findsNothing);
      await tester.tap(find.text('أول القائمة'));
      await _settle(tester);
      expect(find.text('صفحة 1'), findsOneWidget);
      expect(asked, <String?>[null, 'c1', null]);
    });

    testWidgets('a hide sends the trimmed reason and reads the same page again', (WidgetTester tester) async {
      await _host(tester, list(QueueTab.published, (String? c) async => c == null
          ? const QueuePage<_Row>(<_Row>[], 'c1')
          : const QueuePage<_Row>(<_Row>[(title: 'منشور', status: 'approved', note: '')], null)));
      await _settle(tester);
      await tester.tap(find.text('الصفحة التالية'));
      await _settle(tester);
      await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), '  مخالف  ');
      await tester.pump();
      await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
      await _settle(tester);
      expect(hidden, <String>['منشور|مخالف']);
      expect(find.text('تم إخفاء المحتوى'), findsOneWidget);
      expect(asked, <String?>[null, 'c1', 'c1']);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('W7 (modcancel MC-APP-OFFERS): a project\'s «المنشورة» row says what hiding does above the reason field when its list is given the warning, and sends the same note; without it the box is today\'s',
        (WidgetTester tester) async {
      const String w7 = 'إخفاء المشروع يلغيه ويلغي العروض عليه والمعاينات المحجوزة، ويصل إشعار بذلك لصاحبه وللمقاولين، ولا يمكن التراجع عنه';
      Future<QueuePage<_Row>> one(String? c) async => const QueuePage<_Row>(<_Row>[(title: 'منشور', status: 'approved', note: '')], null);
      // CONTROL first: no warning, today's box.
      await _host(tester, list(QueueTab.published, one));
      await _settle(tester);
      await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('takedown-note')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('takedown-warning')), findsNothing);
      expect(find.text(w7), findsNothing);
      expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsOneWidget, reason: 'today\'s label');
      await tester.tap(find.text('إلغاء'));
      await tester.pumpAndSettle();
      // With it: W7 above the field, and (N4) the label the list is given.
      await _host(tester, list(QueueTab.published, one, hideWarning: w7, hideReasonLabel: 'سبب الإخفاء (يصل لصاحب المشروع)'));
      await _settle(tester);
      await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
      await tester.pumpAndSettle();
      expect(find.text(w7), findsOneWidget);
      expect(find.text('سبب الإخفاء (يصل لصاحب المشروع)'), findsOneWidget);
      expect(find.text('سبب الإخفاء (يصل لصاحب الإعلان)'), findsNothing);
      expect(tester.getRect(find.byKey(const ValueKey<String>('takedown-warning'))).bottom,
          lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('takedown-note'))).top));
      await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), '  مخالف  ');
      await tester.pump();
      await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
      await _settle(tester);
      expect(hidden, <String>['منشور|مخالف']);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('a hide refused as no longer stepped up leaves for the gate; any other says it failed', (WidgetTester tester) async {
      Future<QueuePage<_Row>> one(String? c) async => const QueuePage<_Row>(<_Row>[(title: 'منشور', status: 'approved', note: '')], null);
      Future<void> hideOnce() async {
        await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
        await tester.pumpAndSettle();
        await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), 'سبب كاف');
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
        await _settle(tester);
      }

      await _host(tester, list(QueueTab.published, one, hide: (_, __) async => throw const ApiException(403, 'forbidden')));
      await _settle(tester);
      await hideOnce();
      expect(lapsed, 1);
      expect(find.text('تم إخفاء المحتوى'), findsNothing);

      await _host(tester, list(QueueTab.published, one, hide: (_, __) async => throw const ApiException(409, 'conflict')));
      await _settle(tester);
      await hideOnce();
      expect(lapsed, 1);
      expect(find.text('تعذر إخفاء المحتوى'), findsOneWidget);
      expect(asked, <String?>[null, null], reason: 'a failed hide reads nothing again');
      await tester.pump(const Duration(seconds: 6));
    });

    // Q3 (pwR5-Q3b, SF-3). The row moved since this tab drew it (a colleague decided it first, or it is gone): the door refuses 409 `state_changed`, or
    // answers 404, and nothing was saved. One sentence, «changed», and never «failed», which would say to try again at a row that is no longer
    // there; the tab is read again, quietly (the rows stay drawn while it runs), so it says what stands now.
    for (final (String, ApiException) refusal in <(String, ApiException)>[
      ('409 state_changed', const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'state_changed'})),
      ('404 not_found', const ApiException(404, 'not_found')),
    ]) {
      testWidgets('Q3: a hide refused as ${refusal.$1} says the content changed, not «failed», and reads the tab again quietly', (WidgetTester tester) async {
        WidgetController.hitTestWarningShouldBeFatal = true;
        addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
        final Completer<void> again = Completer<void>();
        await _host(tester, list(QueueTab.published, (String? c) async {
          if (asked.length == 1) return const QueuePage<_Row>(<_Row>[(title: 'منشور', status: 'approved', note: '')], null);
          await again.future;
          return const QueuePage<_Row>(<_Row>[], null);
        }, hide: (_, __) async => throw refusal.$2));
        await _settle(tester);
        await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
        await tester.pumpAndSettle();
        await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), 'سبب كاف');
        await tester.pump();
        await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
        await _settle(tester);
        expect(find.text('تغيّرت حالة هذا المحتوى قبل قرارك — لم يُحفظ قرارك'), findsOneWidget, reason: 'the owner\'s sentence (COPY-FINAL, Q3), word for word');
        expect(find.text('تعذر إخفاء المحتوى'), findsNothing, reason: 'a refusal the tab understands is not «failed»');
        expect(find.text('تم إخفاء المحتوى'), findsNothing, reason: 'nothing was saved: no done toast');
        expect(asked, <String?>[null, null], reason: 'the tab was read again');
        expect(find.text('منشور'), findsOneWidget, reason: 'quietly: the row stays drawn while the read is out');
        expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'no spinner for a read again');
        expect(lapsed, 0);
        again.complete();
        await _settle(tester);
        expect(find.text('منشور'), findsNothing, reason: 'what stands now: the row is not there');
        expect(find.text(_siteCopy['empty']!), findsOneWidget);
        await tester.pump(const Duration(seconds: 6));
      });
    }

    testWidgets('a read refused as no longer stepped up leaves for the gate; a stale cursor starts the tab again',
        (WidgetTester tester) async {
      await _host(tester, list(QueueTab.rejected, (_) async => throw const ApiException(403, 'forbidden')));
      await _settle(tester);
      expect(lapsed, 1);

      await _host(tester, list(QueueTab.rejected, (String? c) async {
        if (c == 'stale') throw const ApiException(400, 'bad_cursor');
        return QueuePage<_Row>(<_Row>[(title: c == null ? 'أول' : 'x', status: 'rejected', note: '')], 'stale');
      }));
      await _settle(tester);
      await tester.tap(find.text('الصفحة التالية'));
      await _settle(tester);
      expect(find.text('أول'), findsOneWidget);
      expect(asked.sublist(1), <String?>[null, 'stale', null]);

      await _host(tester, list(QueueTab.rejected, (_) async => throw const ApiException(500, 'internal')));
      await _settle(tester);
      expect(find.text('تعذر تحميل القائمة، تحقق من الاتصال'), findsOneWidget);
      expect(find.text('إعادة المحاولة'), findsOneWidget);
    });
  });

  testWidgets('the properties queue: opens on «قيد المراجعة», each tab reads its own, and hides from history',
      (WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    ModeratorSession.instance.standing(listed: true, elevated: true);
    final _Server s = _Server((Uri u) {
      switch (u.queryParameters['status']) {
        case 'rejected':
          return _ok(<String, dynamic>{'items': <Object>[_property(_p1, 'فيلا مرفوضة', status: 'rejected', reviewNote: 'صور غير واضحة')], 'nextCursor': null});
        case 'published':
          return _ok(<String, dynamic>{'items': <Object>[_property(_p2, 'فيلا منشورة')], 'nextCursor': null});
        case 'completed':
          return _ok(<String, dynamic>{
            'items': <Object>[
              _property(_p1, 'فيلا مباعة', deal: 'closed'),
              _property(_p2, 'شقة مؤجرة', deal: 'closed', offer: 'yearlyRent', group: 'rent'),
            ],
            'nextCursor': null,
          });
        default:
          return _ok(<String, dynamic>{'items': <Object>[], 'nextCursor': null});
      }
    });
    await _host(tester, PropertyQueueApiPage(queue: PropertyQueueApi(s.client, PlacesApi(s.client))));
    await _settle(tester);
    expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('queue-tab-pending'))).selected, isTrue);
    expect(find.text('لا توجد إعلانات عقارية بانتظار المراجعة'), findsOneWidget);

    // «المكتملة» (0425): the sold one, badged by its deal, not «منشور».
    await tester.tap(find.byKey(const ValueKey<String>('queue-tab-completed')));
    await _settle(tester);
    expect(find.text('فيلا مباعة'), findsOneWidget);
    // The offer's own verb, one for each (pathwalk, 25 Nov 2026: the combined «تم البيع / التأجير» is no ad's word).
    expect(find.text('تم البيع'), findsOneWidget, reason: 'the sold villa');
    expect(find.text('تم التأجير'), findsOneWidget, reason: 'the rented flat');
    expect(find.text('تم البيع / التأجير'), findsNothing);
    expect(find.text('منشور'), findsNothing);

    await tester.tap(find.byKey(const ValueKey<String>('queue-tab-rejected')));
    await _settle(tester);
    expect(find.text('فيلا مرفوضة'), findsOneWidget);
    expect(find.text('مرفوض'), findsOneWidget);
    expect(find.text('سبب الرفض: صور غير واضحة'), findsOneWidget);
    expect(find.text('إخفاء المحتوى'), findsNothing);
    expect(find.text('اعتماد ونشر'), findsNothing);

    await tester.tap(find.byKey(const ValueKey<String>('queue-tab-published')));
    await _settle(tester);
    expect(find.text('فيلا منشورة'), findsOneWidget);
    expect(find.text('منشور'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey<String>('queue-row-hide')));
    await tester.pumpAndSettle();
    // W7 is a PROJECT's: the properties' takedown box keeps its text.
    expect(find.byKey(const ValueKey<String>('takedown-warning')), findsNothing);
    expect(find.textContaining('يلغي العروض'), findsNothing);
    await tester.enterText(find.byKey(const ValueKey<String>('takedown-note')), ' مخالف لشروط النشر ');
    await tester.pump();
    await tester.tap(find.byKey(const ValueKey<String>('takedown-hide')));
    await _settle(tester);
    expect(s.bodies, <String>[jsonEncode(<String, dynamic>{'status': 'rejected', 'note': 'مخالف لشروط النشر', 'seenStatus': 'approved'})],
        reason: 'Q3: a takedown from «المنشورة» says it saw the advert published');
    // Past the toast, which lies over the tabs while it shows.
    await tester.pump(const Duration(seconds: 6));

    await tester.tap(find.byKey(const ValueKey<String>('queue-tab-pending')));
    await _settle(tester);
    expect(s.said, <String>[
      'GET /admin/properties?status=pending&limit=50',
      'GET /admin/properties?status=completed&limit=50',
      'GET /admin/properties?status=rejected&limit=50',
      'GET /admin/properties?status=published&limit=50',
      'POST /admin/properties/$_p2/decision',
      'GET /admin/properties?status=published&limit=50',
      'GET /admin/properties?status=pending&limit=50',
    ]);
    await tester.pump(const Duration(seconds: 6));
  });
}
