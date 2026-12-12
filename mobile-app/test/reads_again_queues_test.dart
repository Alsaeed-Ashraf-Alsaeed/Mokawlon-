// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ADMIN QUEUES READ AGAIN WHEN SHOWN AGAIN (the owner, 12 Nov 2026, first-hand: «update any page you navigate to
// it»): an advert, a listing, a project or a reported account opened from a queue, then closed, reads the queue again,
// so a decision taken there, or by another moderator meanwhile, is not left standing. The signal itself is held in
// reads_again_when_shown_test.dart.
//
// Each reads QUIETLY: the rows stay while the read runs (no spinner), and a failure keeps them and says nothing. A
// decision the moderator takes while that read is out is not undone by its answer: the server may have been read
// before the decision landed, and the row must not come back. «قيد المراجعة» reads only when it is the tab shown; a
// history tab reads itself (QueueHistoryList).
//
// AND ON A PUSH (the owner, 22 Nov 2026, pathwalk item 5): a moderator's queue on screen reads «قيد المراجعة» again when a
// moderation push is heard, through PushService's own foreground handler as a real push is — so an item sent back for review
// (0507's «… أُعيد إرساله للمراجعة») appears without a pull. A queue covered by another page reads nothing on the push, and
// reads once when it is shown again. The verification and complaint queues hold the same in their own suites.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/property_queue_filter.dart';
import 'package:real_state/data/api/queue_tabs.dart';
import 'package:real_state/data/api/report_queue_api.dart';
import 'package:real_state/data/api/request_queue_api.dart';
import 'package:real_state/data/marketplace/listing_schema.dart' show kListingDurationDays;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/content_report_model.dart' show ReportStatus;
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/ad_queue_api_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/pages/report_queue_api_page.dart';
import 'package:real_state/ui/pages/request_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderation/property_queue_filters.dart' show propertyQueueShowing;
import 'package:shared_preferences/shared_preferences.dart';

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

/// Some spinners never stop, so no pumpAndSettle. A second covers a page's transition (300 ms) with room.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The queue opened over a first page, as the admin panel opens it, so it is a page that can be covered.
Future<void> _open(WidgetTester tester, Widget queue) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(navigatorKey: _nav, home: const Scaffold(body: Text('اللوحة'))),
  ));
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => queue)));
  await _settle(tester);
}

Future<void> _cover(WidgetTester tester) async {
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
  await _settle(tester);
  expect(find.text('صفحة فوقها'), findsOneWidget, reason: 'the page above is drawn, or nothing was covered');
}

Future<void> _uncover(WidgetTester tester) async {
  _nav.currentState!.pop();
  await _settle(tester);
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

/// «صرف النظر» on [button], and the question it asks answered «تأكيد صرف النظر» (E3): the press then reaches the server, as one tap did
/// before. A press that asks nothing (a disabled button) is left as it is.
Future<void> _dismiss(WidgetTester tester, Finder button) async {
  await tester.tap(button);
  await _settle(tester);
  final Finder yes = find.text(kReportDismissYes);
  if (yes.evaluate().isNotEmpty) {
    await tester.tap(yes);
    await _settle(tester);
  }
}

const ApiException _offline = ApiException(0, 'network');

/// What a queue's reads answer: [rows] for the read numbered n (from 1), held on [hold] when set, failing with [fail].
class _Reads<T> {
  _Reads(this.rows);
  final List<T> Function(int read) rows;
  int reads = 0;
  Completer<void>? hold;
  Object? fail;
  final List<String> decided = <String>[];

  /// What a decision is answered with, when it is refused: 409 `state_changed`, a colleague decided the item first (Q3).
  Object? decideFails;

  /// A decision reached the queue: recorded, then refused when [decideFails] is set.
  void decide(String id) {
    decided.add(id);
    final Object? refusal = decideFails;
    if (refusal != null) throw refusal;
  }

  Future<List<T>> next() async {
    final int n = ++reads;
    final Completer<void>? h = hold;
    if (h != null) await h.future;
    if (fail != null) throw fail!;
    return rows(n);
  }
}

SponsoredAd _ad(String id, String title) => SponsoredAd.fromJson(<String, dynamic>{
      'title': title, 'details': 'تفاصيل الإعلان', 'kind': 'service', 'status': 'pending', 'isActive': true,
      'publisherName': 'مؤسسة التجربة', 'date': '2026-11-01 10:00:00.000000',
    }, id: id);

class _AdQueue implements AdQueueApi {
  _AdQueue(this.pendingReads);
  final _Reads<SponsoredAd> pendingReads;
  final List<QueueTab> tabs = <QueueTab>[];

  @override
  Future<List<SponsoredAd>> pending() => pendingReads.next();

  @override
  Future<QueuePage<SponsoredAd>> byTab(QueueTab tab, {String? cursor}) async {
    tabs.add(tab);
    return QueuePage<SponsoredAd>(<SponsoredAd>[_ad('h1', 'منشور القراءة ${tabs.length}')], null);
  }

  @override
  Future<void> decide(String id, {required bool approve, required String seen, String note = '', int? runDays}) async => pendingReads.decide(id);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Listing _listing(String id, String title) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': title, 'description': 'وصف كافٍ للاختبار', 'category': 'cement',
      'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[],
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id);

class _ListingQueue implements ListingQueueApi {
  _ListingQueue(this.pendingReads);
  final _Reads<Listing> pendingReads;

  @override
  Future<List<Listing>> pending() => pendingReads.next();

  @override
  Future<void> decide(String id, {required bool approve, required String seen, int runDays = 0, String note = ''}) async =>
      pendingReads.decide(id);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

AskedService _project(String id, String details) => AskedService.fromJson(<String, dynamic>{
      'apiId': id, 'customerName': 'عميل', 'customerImageUrl': '', 'customerPhone': '', 'posterFirstName': '',
      'serviceDetails': details, 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true,
      'status': 'pending', 'services': <String>['سباكة'], 'photoCount': 0,
    });

class _RequestQueue implements RequestQueueApi {
  _RequestQueue(this.pendingReads);
  final _Reads<AskedService> pendingReads;

  @override
  Future<List<AskedService>> pending() => pendingReads.next();

  @override
  Future<void> decide(String id, {required bool publish, required String seen, String note = ''}) async => pendingReads.decide(id);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Property _property(String id, String title) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': title, 'description': 'وصف', 'advertiserRole': 'owner',
      'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'district': 'الملقا', 'area': 180,
      'price': 900000, 'images': <String>[], 'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending',
      'isActive': true, 'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
    }, id: id);

class _PropertyQueue implements PropertyQueueApi {
  _PropertyQueue(this.pendingReads, {required this.total});
  final _Reads<Property> pendingReads;
  final int Function(int read) total;

  @override
  Future<PropertyQueuePage<Property>> search(PropertyQueueFilter filter) async {
    final List<Property> rows = await pendingReads.next();
    return PropertyQueuePage<Property>(rows, total: total(pendingReads.reads));
  }

  @override
  Future<void> decide(String id, {required bool approve, required String seen, int runDays = 0, String note = ''}) async =>
      pendingReads.decide(id);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

QueuedReport _report(String id, String details, {String against = 'acc-1', int open = 1}) => QueuedReport.fromJson(<String, dynamic>{
      'id': id, 'kindLabel': 'إعلان', 'reasonLabel': 'محتوى مضلل', 'details': details, 'contentSummary': 'ملخص',
      'filedAt': '2026-11-12T10:00:00.000Z', 'status': 'pending', 'resolutionNote': '', 'reporterName': 'المبلّغ',
      'reportedId': against, 'reportedName': 'المبلغ عنه', 'openAgainstReported': open,
    });

class _ReportQueue implements ReportQueueApi {
  _ReportQueue(this.pendingReads);
  final _Reads<QueuedReport> pendingReads;

  @override
  Future<ReportQueuePage> page(ReportStatus status, {String? cursor}) async =>
      ReportQueuePage(await pendingReads.next(), null);

  @override
  Future<void> decide(String id, {required bool resolved, required String seen, String note = ''}) async => pendingReads.decide(id);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The reports' queue with its cursors: each read from the top answers a first page of its own and the cursor after it,
/// held on [hold] when set; a next page answers one report named for its cursor. Every cursor asked is recorded.
class _PagedReports implements ReportQueueApi {
  final List<String?> asked = <String?>[];
  Completer<void>? hold;
  int _firsts = 0;

  @override
  Future<ReportQueuePage> page(ReportStatus status, {String? cursor}) async {
    asked.add(cursor);
    if (cursor != null) return ReportQueuePage(<QueuedReport>[_report('m-$cursor', 'بلاغ بعد $cursor')], null);
    final int n = ++_firsts;
    final Completer<void>? h = hold;
    if (h != null) await h.future;
    return ReportQueuePage(<QueuedReport>[_report('o$n', 'بلاغ القراءة $n')], 'c$n');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('the sponsored adverts\' queue', () {
    testWidgets('a pop reads «قيد المراجعة» again; the rows stay while it runs, with no spinner; a failure keeps them and '
        'says nothing', (WidgetTester tester) async {
      final _Reads<SponsoredAd> reads = _Reads<SponsoredAd>((int n) => <SponsoredAd>[_ad('a1', 'إعلان القراءة $n')]);
      await _open(tester, AdQueueApiPage(queue: _AdQueue(reads)));
      expect(reads.reads, 1);
      expect(find.text('إعلان القراءة 1'), findsOneWidget);

      await _cover(tester);
      expect(reads.reads, 1, reason: 'covered: nothing read');
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2, reason: 'the pop reads the queue again');
      expect(find.text('إعلان القراءة 1'), findsOneWidget, reason: 'the rows stay while the read runs');
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'a read again is quiet');
      reads.hold!.complete();
      reads.hold = null;
      await _settle(tester);
      expect(find.text('إعلان القراءة 2'), findsOneWidget);

      reads.fail = _offline;
      await _cover(tester);
      await _uncover(tester);
      expect(reads.reads, 3);
      expect(find.text('إعلان القراءة 2'), findsOneWidget, reason: 'a failed read again keeps the rows');
      expect(find.textContaining('تعذر'), findsNothing, reason: 'and says nothing');
    });

    testWidgets('a row decided while the read again is out stays out when its answer comes', (WidgetTester tester) async {
      final _Reads<SponsoredAd> reads =
          _Reads<SponsoredAd>((int n) => <SponsoredAd>[_ad('a1', 'إعلان أول'), _ad('a2', 'إعلان ثان')]);
      await _open(tester, AdQueueApiPage(queue: _AdQueue(reads)));
      await _cover(tester);
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      // «مدة النشر» (pathwalk item 39): an advert with no run yet asks the moderator for one before it is decided.
      await tester.tap(find.text('30 يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(reads.decided, <String>['a1']);
      expect(find.text('إعلان أول'), findsNothing, reason: 'decided: the row leaves at once');
      reads.hold!.complete();
      await _settle(tester);
      expect(find.text('إعلان أول'), findsNothing,
          reason: 'the answer was read before the decision landed: its row must not come back');
      expect(find.text('إعلان ثان'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('on a history tab a pop reads that tab again, and not «قيد المراجعة»', (WidgetTester tester) async {
      final _Reads<SponsoredAd> reads = _Reads<SponsoredAd>((int n) => <SponsoredAd>[_ad('a1', 'إعلان القراءة $n')]);
      final _AdQueue queue = _AdQueue(reads);
      await _open(tester, AdQueueApiPage(queue: queue));
      await tester.tap(find.text(QueueTab.published.label));
      await _settle(tester);
      expect(queue.tabs, <QueueTab>[QueueTab.published]);
      expect(find.text('منشور القراءة 1'), findsOneWidget);

      await _cover(tester);
      await _uncover(tester);
      expect(queue.tabs, <QueueTab>[QueueTab.published, QueueTab.published], reason: 'the history tab reads itself again');
      expect(find.text('منشور القراءة 2'), findsOneWidget);
      expect(reads.reads, 1, reason: '«قيد المراجعة» is not shown: it reads nothing');
    });
  });

  testWidgets('the goods\' queue reads «قيد المراجعة» again on a pop, quietly', (WidgetTester tester) async {
    final _Reads<Listing> reads = _Reads<Listing>((int n) => <Listing>[_listing('l1', 'سلعة القراءة $n')]);
    await _open(tester, ListingQueueApiPage(queue: _ListingQueue(reads)));
    expect(find.text('سلعة القراءة 1'), findsOneWidget);
    await _cover(tester);
    reads.hold = Completer<void>();
    await _uncover(tester);
    expect(reads.reads, 2);
    expect(find.text('سلعة القراءة 1'), findsOneWidget, reason: 'the rows stay while the read runs');
    reads.hold!.complete();
    await _settle(tester);
    expect(find.text('سلعة القراءة 2'), findsOneWidget);
  });

  testWidgets('the projects\' queue reads «قيد المراجعة» again on a pop, quietly', (WidgetTester tester) async {
    final _Reads<AskedService> reads = _Reads<AskedService>((int n) => <AskedService>[_project('p1', 'مشروع القراءة $n')]);
    await _open(tester, RequestQueueApiPage(queue: _RequestQueue(reads)));
    expect(find.textContaining('مشروع القراءة 1'), findsWidgets);
    await _cover(tester);
    reads.hold = Completer<void>();
    await _uncover(tester);
    expect(reads.reads, 2);
    expect(find.textContaining('مشروع القراءة 1'), findsWidgets, reason: 'the rows stay while the read runs');
    reads.hold!.complete();
    await _settle(tester);
    expect(find.textContaining('مشروع القراءة 2'), findsWidgets);
  });

  testWidgets('the properties\' queue reads again on a pop under its filter, with its count; a row decided meanwhile '
      'stays out of both', (WidgetTester tester) async {
    final _Reads<Property> reads = _Reads<Property>((int n) => <Property>[_property('r1', 'عقار أول $n'), _property('r2', 'عقار ثان $n')]);
    await _open(tester, PropertyQueueApiPage(queue: _PropertyQueue(reads, total: (int n) => n == 1 ? 5 : 9)));
    expect(find.text(propertyQueueShowing(2, 5)), findsOneWidget);

    await _cover(tester);
    reads.hold = Completer<void>();
    await _uncover(tester);
    expect(reads.reads, 2);
    expect(find.text('عقار أول 1'), findsOneWidget, reason: 'the rows stay while the read runs');
    await tester.tap(find.text('رفض').first);
    await _settle(tester);
    await tester.tap(find.text('رفض الإعلان'));
    await _settle(tester);
    expect(reads.decided, <String>['r1']);
    reads.hold!.complete();
    await _settle(tester);
    expect(find.text('عقار أول 2'), findsNothing, reason: 'decided while the read was out: its row stays out');
    expect(find.text('عقار ثان 2'), findsOneWidget);
    expect(find.text(propertyQueueShowing(1, 8)), findsOneWidget, reason: 'and out of the count: nine less the one decided');
    await _drainToasts(tester);
  });

  testWidgets('the reports\' queue reads its tab again on a pop; a report decided meanwhile stays out', (WidgetTester tester) async {
    final _Reads<QueuedReport> reads = _Reads<QueuedReport>(
        (int n) => <QueuedReport>[_report('o1', 'بلاغ أول $n', open: 2), _report('o2', 'بلاغ ثان $n', open: 2)]);
    await _open(tester, ReportQueueApiPage(queue: _ReportQueue(reads)));
    expect(find.text('بلاغ أول 1'), findsOneWidget);

    await _cover(tester);
    reads.hold = Completer<void>();
    await _uncover(tester);
    expect(reads.reads, 2);
    expect(find.text('بلاغ أول 1'), findsOneWidget, reason: 'the rows stay while the read runs');
    await _dismiss(tester, find.text('صرف النظر').first);
    expect(reads.decided, <String>['o1']);
    reads.hold!.complete();
    await _settle(tester);
    expect(find.text('بلاغ أول 2'), findsNothing, reason: 'decided while the read was out: it stays out');
    expect(find.text('بلاغ ثان 2'), findsOneWidget);
    await _drainToasts(tester);
  });

  testWidgets('the reports\' queue: «تحميل المزيد» pressed while a read from the top is out reads nothing (the queue is newest '
      'first, and a page from the old walk\'s cursor would land under the new first page); pressed once the read is in, it '
      'reads the cursor that read brought', (WidgetTester tester) async {
    // A press that lands on nothing fails the test: one that missed would pass here without reaching the guard.
    WidgetController.hitTestWarningShouldBeFatal = true;
    addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
    Future<void> more() async {
      await tester.ensureVisible(find.text('تحميل المزيد'));
      await tester.pump();
      await tester.tap(find.text('تحميل المزيد'));
      await _settle(tester);
    }

    final _PagedReports queue = _PagedReports();
    await _open(tester, ReportQueueApiPage(queue: queue));
    expect(queue.asked, <String?>[null]);
    await _cover(tester);
    queue.hold = Completer<void>();
    await _uncover(tester);
    expect(queue.asked, <String?>[null, null], reason: 'the read again is out');
    await more();
    expect(queue.asked, <String?>[null, null], reason: 'a next page asked from the old walk\'s cursor (c1) beside the read');
    queue.hold!.complete();
    queue.hold = null;
    await _settle(tester);
    expect(find.text('بلاغ القراءة 2'), findsOneWidget);
    await more();
    expect(queue.asked, <String?>[null, null, 'c2']);
    expect(find.text('بلاغ بعد c2'), findsOneWidget);
  });

  // Q3 (pwR5-Q3b). A press refused 409 `state_changed` (a colleague decided the item first) while a quiet read of the queue is out: the row leaves
  // at once, the sentence is said, and the queue is read again; neither the read that was out (which listed the row) nor the one the refusal
  // asks for brings it back. The server's truth is modelled: from the read the refusal asked for, the item is no longer waiting.
  group('a press refused as «decided first» while a read again is out', () {
    const ApiException stateChanged = ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'state_changed'});

    testWidgets('the sponsored adverts\' queue', (WidgetTester tester) async {
      final _Reads<SponsoredAd> reads = _Reads<SponsoredAd>((int n) => <SponsoredAd>[if (n < 3) _ad('a1', 'إعلان أول'), _ad('a2', 'إعلان ثان')])
        ..decideFails = stateChanged;
      await _open(tester, AdQueueApiPage(queue: _AdQueue(reads)));
      await _cover(tester);
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2, reason: 'the read again is out, and lists the row');
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text('30 يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(reads.decided, <String>['a1']);
      expect(find.text('إعلان أول'), findsNothing, reason: 'refused: the row leaves at once');
      expect(find.text(kAdQueueChanged), findsOneWidget);
      expect(reads.reads, 3, reason: 'the refusal asks for its own read');
      reads.hold!.complete();
      await _settle(tester);
      expect(find.text('إعلان أول'), findsNothing, reason: 'the read that was out listed it: it must not come back');
      expect(find.text('إعلان ثان'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('the goods\' queue', (WidgetTester tester) async {
      final _Reads<Listing> reads = _Reads<Listing>((int n) => <Listing>[if (n < 3) _listing('l1', 'سلعة أولى'), _listing('l2', 'سلعة ثانية')])
        ..decideFails = stateChanged;
      await _open(tester, ListingQueueApiPage(queue: _ListingQueue(reads)));
      await _cover(tester);
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text('$kListingDurationDays يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(reads.decided, <String>['l1']);
      expect(find.text('سلعة أولى'), findsNothing);
      expect(find.text(kListingQueueChanged), findsOneWidget);
      expect(reads.reads, 3);
      reads.hold!.complete();
      await _settle(tester);
      expect(find.text('سلعة أولى'), findsNothing, reason: 'the read that was out listed it: it must not come back');
      expect(find.text('سلعة ثانية'), findsOneWidget);
      await _drainToasts(tester);
    });

    testWidgets('the projects\' queue', (WidgetTester tester) async {
      final _Reads<AskedService> reads = _Reads<AskedService>(
          (int n) => <AskedService>[if (n < 3) _project('p1', 'مشروع أول'), _project('p2', 'مشروع ثان')])
        ..decideFails = stateChanged;
      await _open(tester, RequestQueueApiPage(queue: _RequestQueue(reads)));
      await _cover(tester);
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      expect(reads.decided, <String>['p1']);
      expect(find.textContaining('مشروع أول'), findsNothing);
      expect(find.text(kRequestQueueChanged), findsOneWidget);
      expect(reads.reads, 3);
      reads.hold!.complete();
      await _settle(tester);
      expect(find.textContaining('مشروع أول'), findsNothing, reason: 'the read that was out listed it: it must not come back');
      expect(find.textContaining('مشروع ثان'), findsWidgets);
      await _drainToasts(tester);
    });

    testWidgets('the properties\' queue, and its count with it', (WidgetTester tester) async {
      final _Reads<Property> reads = _Reads<Property>(
          (int n) => <Property>[if (n < 3) _property('r1', 'عقار أول'), _property('r2', 'عقار ثان')])
        ..decideFails = stateChanged;
      await _open(tester, PropertyQueueApiPage(queue: _PropertyQueue(reads, total: (int n) => n < 3 ? 5 : 4)));
      await _cover(tester);
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2);
      await tester.tap(find.text('اعتماد ونشر').first);
      await _settle(tester);
      await tester.tap(find.text('60 يومًا'));
      await _settle(tester);
      // E4: the chip only chooses; «نشر لمدة …» publishes.
      await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
      await _settle(tester);
      expect(reads.decided, <String>['r1']);
      expect(find.text('عقار أول'), findsNothing);
      expect(find.text(kPropertyQueueChanged), findsOneWidget);
      expect(reads.reads, 3);
      reads.hold!.complete();
      await _settle(tester);
      expect(find.text('عقار أول'), findsNothing, reason: 'the read that was out listed it: it must not come back');
      expect(find.text('عقار ثان'), findsOneWidget);
      expect(find.text(propertyQueueShowing(1, 4)), findsOneWidget, reason: 'the count is the server\'s, as the read again says it');
      await _drainToasts(tester);
    });

    testWidgets('the reports\' queue', (WidgetTester tester) async {
      final _Reads<QueuedReport> reads = _Reads<QueuedReport>(
          (int n) => <QueuedReport>[if (n < 3) _report('o1', 'بلاغ أول', open: 2), _report('o2', 'بلاغ ثان', open: 2)])
        ..decideFails = stateChanged;
      await _open(tester, ReportQueueApiPage(queue: _ReportQueue(reads)));
      await _cover(tester);
      reads.hold = Completer<void>();
      await _uncover(tester);
      expect(reads.reads, 2);
      await _dismiss(tester, find.text('صرف النظر').first);
      expect(reads.decided, <String>['o1']);
      expect(find.text('بلاغ أول'), findsNothing);
      expect(find.text(kReportQueueChanged), findsOneWidget);
      expect(reads.reads, 3);
      reads.hold!.complete();
      await _settle(tester);
      expect(find.text('بلاغ أول'), findsNothing, reason: 'the read that was out listed it: it must not come back');
      expect(find.text('بلاغ ثان'), findsOneWidget);
      await _drainToasts(tester);
    });
  });

  group('a moderation push heard while the queue is shown (pathwalk item 5)', () {
    setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

    /// The push of a return to the queue as the worker sends it (worker.ts: `targetType` is the notice's place, no id).
    RemoteMessage push(String place, String title) => RemoteMessage(
          data: <String, dynamic>{'type': 'system', 'targetType': place},
          notification: RemoteNotification(title: title, body: 'أُعيد إرساله وهو بانتظار المراجعة'),
        );

    /// Shown: the push reads the queue again and draws the item sent back. Covered: the push reads nothing, and showing the
    /// queue again reads it once.
    Future<void> heardOn(WidgetTester tester, {required Widget page, required int Function() reads, required RemoteMessage push,
        required String first, required String back}) async {
      await _open(tester, page);
      expect(reads(), 1);
      expect(find.textContaining(first), findsWidgets);
      expect(find.textContaining(back), findsNothing, reason: 'CONTROL: the item sent back is not drawn before the push');

      PushService.instance.foregroundForTesting(push);
      await _settle(tester);
      expect(reads(), 2, reason: 'the push did not read the queue on screen again');
      expect(find.textContaining(back), findsWidgets, reason: 'the item sent back did not appear without a pull');
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'a read on a push is quiet');

      await _cover(tester);
      PushService.instance.foregroundForTesting(push);
      await _settle(tester);
      expect(reads(), 2, reason: 'a queue covered by another page read on the push');
      await _uncover(tester);
      expect(reads(), 3, reason: 'shown again, the queue reads once');
    }

    testWidgets('the projects\' queue: «مشروع أُعيد إرساله للمراجعة» reads «قيد المراجعة» again', (WidgetTester tester) async {
      final _Reads<AskedService> reads = _Reads<AskedService>((int n) => <AskedService>[
            _project('p1', 'مشروع ينتظر من قبل'),
            if (n > 1) _project('p2', 'ترميم واجهة فيلا بعد الرفض'),
          ]);
      await heardOn(tester, page: RequestQueueApiPage(queue: _RequestQueue(reads)), reads: () => reads.reads,
          push: push('projectQueue', 'مشروع أُعيد إرساله للمراجعة'), first: 'مشروع ينتظر من قبل', back: 'ترميم واجهة فيلا بعد الرفض');
    });

    testWidgets('the properties\' queue: «عقار أُعيد إرساله للمراجعة» reads it again under its filter', (WidgetTester tester) async {
      final _Reads<Property> reads = _Reads<Property>((int n) => <Property>[
            _property('r1', 'شقة تنتظر من قبل'),
            if (n > 1) _property('r2', 'فيلا الملقا بعد الرفض'),
          ]);
      await heardOn(tester, page: PropertyQueueApiPage(queue: _PropertyQueue(reads, total: (int n) => n > 1 ? 7 : 4)),
          reads: () => reads.reads, push: push('propertyQueue', 'عقار أُعيد إرساله للمراجعة'),
          first: 'شقة تنتظر من قبل', back: 'فيلا الملقا بعد الرفض');
      expect(find.text(propertyQueueShowing(2, 7)), findsOneWidget, reason: 'the count was not read with the rows');
    });

    testWidgets('the goods\' queue: «عرض أُعيد إرساله للمراجعة» reads «قيد المراجعة» again', (WidgetTester tester) async {
      final _Reads<Listing> reads = _Reads<Listing>((int n) => <Listing>[
            _listing('l1', 'سلعة تنتظر من قبل'),
            if (n > 1) _listing('l2', 'أسمنت مقاوم بعد الرفض'),
          ]);
      await heardOn(tester, page: ListingQueueApiPage(queue: _ListingQueue(reads)), reads: () => reads.reads,
          push: push('listingQueue', 'عرض أُعيد إرساله للمراجعة'), first: 'سلعة تنتظر من قبل', back: 'أسمنت مقاوم بعد الرفض');
    });

    testWidgets('the sponsored adverts\' queue: «إعلان أُعيد إرساله للمراجعة» reads «قيد المراجعة» again', (WidgetTester tester) async {
      final _Reads<SponsoredAd> reads = _Reads<SponsoredAd>((int n) => <SponsoredAd>[
            _ad('a1', 'إعلان ينتظر من قبل'),
            if (n > 1) _ad('a2', 'تشطيبات بعد الرفض'),
          ]);
      await heardOn(tester, page: AdQueueApiPage(queue: _AdQueue(reads)), reads: () => reads.reads,
          push: push('adQueue', 'إعلان أُعيد إرساله للمراجعة'), first: 'إعلان ينتظر من قبل', back: 'تشطيبات بعد الرفض');
    });

    testWidgets('the reports\' queue: «بلاغ جديد» reads its tab again', (WidgetTester tester) async {
      final _Reads<QueuedReport> reads = _Reads<QueuedReport>((int n) => <QueuedReport>[
            _report('o1', 'بلاغ ينتظر من قبل'),
            if (n > 1) _report('o2', 'بلاغ وصل الآن'),
          ]);
      await heardOn(tester, page: ReportQueueApiPage(queue: _ReportQueue(reads)), reads: () => reads.reads,
          push: push('reportQueue', 'بلاغ جديد'), first: 'بلاغ ينتظر من قبل', back: 'بلاغ وصل الآن');
    });
  });
}
