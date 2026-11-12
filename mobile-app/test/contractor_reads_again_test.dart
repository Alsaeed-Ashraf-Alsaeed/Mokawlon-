// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A CONTRACTOR'S PAGE AND ITS REVIEWS, SHOWN AGAIN (owner, 12 Nov 2026: «update any page you navigate to it», and every push
// refreshes the page it is heard on). The page reads its three things again — the profile (C2), the first page of project
// reviews (C3), where this customer stands (B7) — when a page above it closes or a push is heard while it is on screen,
// quietly: what is drawn stays, a failure keeps it, and an answer asked before a write of the page's own (a review, a reply,
// «already reviewed» at the door) is dropped, so it cannot draw the page as it was before the write. The list of every
// project review reads again from the top, as far as it was walked, on a push.
//
// The fakes answer what was true WHEN ASKED, and a read can be held, so the guard against a stale answer is tested with two
// reads of a kind in flight at once (docs/LESSONS.md, 12 Nov 2026).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart' show AlreadyReviewedException;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/contractor_reviews_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc74';
const String _me = '01a0c1d2-0000-7000-8000-00000000cc54';
const String _r1 = '01a0c1d2-0000-7000-8000-00000000ee74';
const String _before = 'مقاول الاختبار';
const String _after = 'مقاول بعد التعديل';

RateModel _review(String id, {String reply = ''}) => RateModel.fromJson(<String, dynamic>{
      'rate': 4, 'body': 'تقييم $id', 'date': '2026-02-01T09:30:00.000Z', 'raterName': 'عميل $id', 'raterImageUrl': '',
      'rateAdderPhone': '', 'subjectPhone': '', 'projectDate': 'verified', 'criteria': <String, dynamic>{},
      'reply': reply, 'replyDate': reply.isEmpty ? '' : '2026-02-02',
    }, id: id);

/// C3 over [rows] (ids, newest first): fifteen a page; the cursor is the id of the page's last review.
ReviewsPage _pageOf(List<String> rows, String? after, Map<String, String> replies) {
  final int from = after == null ? 0 : rows.indexOf(after) + 1;
  final List<String> ids = rows.skip(from).take(ContractorReviews.pageSize).toList();
  final bool more = from + ids.length < rows.length;
  return ReviewsPage(
    reviews: <RateModel>[for (final String id in ids) _review(id, reply: replies[id] ?? '')],
    cursor: more ? PageCursor(ids.last) : null,
    exhausted: !more,
  );
}

/// The server behind the page: C2 and C3 here, B7 and the writes in [stand]. Every ask is recorded in [calls]; each kind
/// can be held (the next hold in its queue) or made to fail; an answer is what was true when it was ASKED.
class _Server extends UsersCubit {
  _Server({bool self = false}) : super() {
    stand = _Stand(this);
    contractorReviews = stand;
    currentUserModel = UserModel.fromJson(<String, dynamic>{
      'apiId': self ? _c1 : _me, 'name': self ? _before : 'عميل', 'phone': self ? '' : _customer, 'wasCustomer': !self,
    });
  }

  late final _Stand stand;
  String name = _before;
  final List<String> rows = <String>['r1'];
  final Map<String, String> replies = <String, String>{};
  final List<String> calls = <String>[];
  final List<Completer<void>> profileHolds = <Completer<void>>[];
  final List<Completer<void>> reviewHolds = <Completer<void>>[];
  bool profileFails = false;
  bool reviewsFails = false;

  @override
  String get phone => _customer;

  @override
  Future<UserModel?> loadProfile(String address) async {
    calls.add('profile');
    final UserModel answer = UserModel.fromJson(<String, dynamic>{
      'apiId': _c1, 'name': name, 'phone': '', 'wasCustomer': false, 'publicProfile': true, 'ratingCount': rows.length,
    });
    final bool failing = profileFails;
    if (profileHolds.isNotEmpty) await profileHolds.removeAt(0).future;
    if (failing) throw StateError('the network went away');
    return answer;
  }

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async {
    final String? after = startAfter?.token as String?;
    calls.add('reviews ${after ?? '-'}');
    final ReviewsPage answer = _pageOf(List<String>.of(rows), after, Map<String, String>.of(replies));
    final bool failing = reviewsFails;
    if (reviewHolds.isNotEmpty) await reviewHolds.removeAt(0).future;
    if (failing) throw StateError('the network went away');
    return answer;
  }
}

class _Stand implements ContractorReviews {
  _Stand(this.server);
  final _Server server;
  HireStanding? answer;
  final List<Completer<void>> holds = <Completer<void>>[];
  bool fails = false;

  /// The store has a review of this project already: the write is refused as «already reviewed».
  bool written = false;

  @override
  bool canAsk(UserModel contractor) => contractor.apiId.isNotEmpty;

  @override
  Future<HireStanding?> standingWith(UserModel contractor) async {
    server.calls.add('hire');
    final HireStanding? now = answer;
    final bool failing = fails;
    if (holds.isNotEmpty) await holds.removeAt(0).future;
    if (failing) throw StateError('the network went away');
    return now;
  }

  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) async {
    server.calls.add('write');
    if (written) {
      answer = HireStanding(project: standing.project, reviewed: true);
      throw const AlreadyReviewedException();
    }
    server.rows.insert(0, 'v1');
    answer = HireStanding(project: standing.project, reviewed: true);
    return _review('v1');
  }

  @override
  Future<void> replyTo(String reviewId, String reply) async {
    server.calls.add('reply');
    server.replies[reviewId] = reply;
  }
}

/// A directory card: the contractor's account and name, one review counted, no slug (so the page's own lists stay out).
UserModel _card() => UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': _before, 'phone': '', 'wasCustomer': false, 'ratingCount': 1});

/// A screen tall enough that every section and tile is built, so an absence is an absence.
Future<GlobalKey<NavigatorState>> _pump(WidgetTester tester, Widget page, {UsersCubit? cubit}) async {
  tester.view.physicalSize = const Size(400, 9000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 9000),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        navigatorKey: nav,
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: cubit == null ? page : BlocProvider<UsersCubit>.value(value: cubit, child: page),
        ),
      ),
    ),
  ));
  await _frames(tester);
  return nav;
}

Future<GlobalKey<NavigatorState>> _pumpProfile(WidgetTester tester, _Server server) {
  addTearDown(server.close);
  return _pump(tester, EachWorkerPage(worker: _card()), cubit: server);
}

/// Frames enough for a route to come and go and the reads after it to land.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _coverAndReturn(WidgetTester tester, GlobalKey<NavigatorState> nav, {void Function()? whileCovered}) async {
  unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
  await _frames(tester);
  whileCovered?.call();
  await _frames(tester);
  nav.currentState!.pop();
  await _frames(tester);
}

/// Lets the page's toasts run out, so no timer outlives the test.
Future<void> _drain(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

List<String> _tileIds(WidgetTester tester) =>
    <String>[for (final ReviewTile t in tester.widgetList<ReviewTile>(find.byType(ReviewTile))) t.review.id];

String _replyOn(WidgetTester tester, String id) =>
    tester.widgetList<ReviewTile>(find.byType(ReviewTile)).firstWhere((ReviewTile t) => t.review.id == id).review.reply;

List<String> _sorted(Iterable<String> calls) => List<String>.of(calls)..sort();

const List<String> _three = <String>['hire', 'profile', 'reviews -'];

/// From the profile's button: the composer, one star, the pledge, and send.
Future<void> _reviewOneStar(WidgetTester tester) async {
  await tester.tap(find.text('اكتب تقييمًا'));
  await _frames(tester);
  expect(find.byType(ReviewComposerSheet), findsOneWidget, reason: 'CONTROL: the composer opened');
  final Finder star = find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).first;
  await tester.ensureVisible(star);
  await tester.tap(star);
  await tester.pump();
  final Finder pledge = find.byType(CheckboxListTile);
  await tester.ensureVisible(pledge);
  await tester.tap(pledge);
  await tester.pump();
  await tester.ensureVisible(find.text('أرسل التقييم'));
  await tester.tap(find.text('أرسل التقييم'));
  await _frames(tester);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  group('the contractor\'s page', () {
    testWidgets('a page above it closed: the profile, the reviews and the standing are read again, and drawn — a new name, a new '
        'review at the top, and a review now due offers «اكتب تقييمًا»', (WidgetTester tester) async {
      final _Server server = _Server();
      final GlobalKey<NavigatorState> nav = await _pumpProfile(tester, server);
      expect(_sorted(server.calls), _three, reason: 'CONTROL: the first reads');
      expect(_tileIds(tester), <String>['r1']);
      expect(find.text('اكتب تقييمًا'), findsNothing, reason: 'CONTROL: never hired');

      await _coverAndReturn(tester, nav, whileCovered: () {
        server
          ..name = _after
          ..rows.insert(0, 'r2');
        server.stand.answer = const HireStanding(project: _r1, reviewDue: true);
        expect(server.calls.length, 3, reason: 'a covered page reads nothing');
      });
      expect(_sorted(server.calls.sublist(3)), _three);
      expect(find.text(_after), findsWidgets);
      expect(find.text(_before), findsNothing);
      expect(_tileIds(tester), <String>['r2', 'r1']);
      expect(find.text('$kProjectReviewsTitle (2)'), findsOneWidget);
      expect(find.text('اكتب تقييمًا'), findsOneWidget, reason: 'the hire ended since: the review is due now');
    });

    testWidgets('a push heard while it is on screen reads it again; heard while covered, nothing until it is shown',
        (WidgetTester tester) async {
      final _Server server = _Server();
      final GlobalKey<NavigatorState> nav = await _pumpProfile(tester, server);
      server.name = _after;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(_sorted(server.calls.sublist(3)), _three);
      expect(find.text(_after), findsWidgets);

      unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await _frames(tester);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.calls.length, 6, reason: 'a covered page ignores a push');
      nav.currentState!.pop();
      await _frames(tester);
      expect(server.calls.length, 9);
    });

    testWidgets('while the reads are out the page keeps what it draws; a failure of each keeps it and says nothing — a due review '
        'is not taken away by a standing that did not come', (WidgetTester tester) async {
      final _Server server = _Server();
      server.stand.answer = const HireStanding(project: _r1, reviewDue: true);
      await _pumpProfile(tester, server);
      expect(find.text('اكتب تقييمًا'), findsOneWidget, reason: 'CONTROL');
      final List<Completer<void>> held = <Completer<void>>[Completer<void>(), Completer<void>(), Completer<void>()];
      server
        ..profileHolds.add(held[0])
        ..reviewHolds.add(held[1])
        ..profileFails = true
        ..reviewsFails = true;
      server.stand
        ..holds.add(held[2])
        ..fails = true;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(_sorted(server.calls.sublist(3)), _three);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(<Object>[_tileIds(tester), find.text('اكتب تقييمًا').evaluate().length], <Object>[<String>['r1'], 1]);
      for (final Completer<void> c in held) {
        c.complete();
      }
      await _frames(tester);
      expect(find.text(_before), findsWidgets);
      expect(_tileIds(tester), <String>['r1'], reason: 'reviews that did not come are not an empty page');
      expect(find.text('اكتب تقييمًا'), findsOneWidget, reason: 'a standing that did not come is not «never hired»');
      expect(find.text('$kProjectReviewsTitle (1)'), findsOneWidget);
    });

    testWidgets('nothing is read again while the first reads are out; once they answered, a push reads all three',
        (WidgetTester tester) async {
      final _Server server = _Server();
      final List<Completer<void>> first = <Completer<void>>[Completer<void>(), Completer<void>(), Completer<void>()];
      server
        ..profileHolds.add(first[0])
        ..reviewHolds.add(first[1]);
      server.stand.holds.add(first[2]);
      await _pumpProfile(tester, server);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(_sorted(server.calls), _three, reason: 'each read is out: none is asked twice');
      for (final Completer<void> c in first) {
        c.complete();
      }
      await _frames(tester);
      // The quiet reads held out now, and a second push heard: the page is still reading again, and reads nothing more.
      final List<Completer<void>> quiet = <Completer<void>>[Completer<void>(), Completer<void>(), Completer<void>()];
      server
        ..profileHolds.add(quiet[0])
        ..reviewHolds.add(quiet[1]);
      server.stand.holds.add(quiet[2]);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(_sorted(server.calls.sublist(3)), _three);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.calls.length, 6, reason: 'a quiet read out is not asked a second time');
      for (final Completer<void> c in quiet) {
        c.complete();
      }
      await _frames(tester);
    });

    testWidgets('a review written while the quiet reads are out: they are asked again after it, and their older answers, landing '
        'last, neither take the review away nor offer «اكتب تقييمًا» again nor count one review fewer', (WidgetTester tester) async {
      final _Server server = _Server();
      server.stand.answer = const HireStanding(project: _r1, reviewDue: true);
      await _pumpProfile(tester, server);
      final List<Completer<void>> held = <Completer<void>>[Completer<void>(), Completer<void>(), Completer<void>()];
      server
        ..profileHolds.add(held[0])
        ..reviewHolds.add(held[1]);
      server.stand.holds.add(held[2]);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(_sorted(server.calls.sublist(3)), _three, reason: 'CONTROL: the quiet reads are out, holding the page before the review');

      await _reviewOneStar(tester);
      expect(server.calls.sublist(6), <String>['write', 'profile', 'reviews -', 'hire'], reason: 'asked again, after the write');
      expect(_tileIds(tester), <String>['v1', 'r1']);
      expect(find.text('قيّمت هذا المقاول'), findsOneWidget);

      for (final Completer<void> c in held) {
        c.complete();
      }
      await _frames(tester);
      expect(_tileIds(tester), <String>['v1', 'r1'], reason: 'the older reviews answer would draw the page without the review');
      expect(find.text('قيّمت هذا المقاول'), findsOneWidget);
      expect(find.text('اكتب تقييمًا'), findsNothing, reason: 'the older standing would offer a review the store refuses');
      expect(find.text('$kProjectReviewsTitle (2)'), findsOneWidget, reason: 'the older profile counts one review');
      await _drain(tester);
    });

    testWidgets('«already reviewed» at the door while the standing is being read again: the older standing, landing last, does not '
        'bring «اكتب تقييمًا» back; and the standing asked again after it, while out, is not asked a second time by a push',
        (WidgetTester tester) async {
      final _Server server = _Server();
      server.stand.answer = const HireStanding(project: _r1, reviewDue: true);
      await _pumpProfile(tester, server);
      final Completer<void> stale = Completer<void>();
      final Completer<void> again = Completer<void>();
      server.stand
        ..holds.addAll(<Completer<void>>[stale, again])
        ..written = true;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      await _reviewOneStar(tester);
      expect(find.text('قيّمت هذا المقاول'), findsOneWidget, reason: 'CONTROL: the refusal turned the card');
      expect(server.calls.sublist(6), <String>['write', 'hire'], reason: 'only the standing was still out');
      stale.complete();
      await _frames(tester);
      expect(find.text('اكتب تقييمًا'), findsNothing);
      expect(find.text('قيّمت هذا المقاول'), findsOneWidget);

      // The read asked after the write is still out (held), and the push's own read again has ended: a push now asks the
      // profile and the reviews, and not the standing a second time.
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(_sorted(server.calls.sublist(8)), <String>['profile', 'reviews -']);
      again.complete();
      await _frames(tester);
      expect(find.text('قيّمت هذا المقاول'), findsOneWidget);
      await _drain(tester);
    });

    testWidgets('the contractor answers a review while the reviews are being read again: the older answer, landing last, does not '
        'take the reply away', (WidgetTester tester) async {
      final _Server server = _Server(self: true);
      await _pumpProfile(tester, server);
      expect(find.text('رد على التقييم'), findsOneWidget, reason: 'CONTROL: his own page, one review without an answer');
      final Completer<void> held = Completer<void>();
      server.reviewHolds.add(held);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      await tester.tap(find.text('رد على التقييم'));
      await _frames(tester);
      await tester.enterText(find.descendant(of: find.byType(ReviewReplySheet), matching: find.byType(TextField)), 'شكرًا لك');
      await tester.tap(find.text('نشر الرد'));
      await _frames(tester);
      expect(server.calls.where((String c) => c == 'reply'), hasLength(1), reason: 'CONTROL: the reply was written');
      held.complete();
      await _frames(tester);
      expect(_replyOn(tester, 'r1'), 'شكرًا لك');
      expect(find.text('رد على التقييم'), findsNothing);
      await _drain(tester);
    });

    testWidgets('«عرض كل تقييمات المشاريع» opens a list that reads itself again on a push — the profile under it, covered, reads nothing '
        '— and closing it reads the profile again', (WidgetTester tester) async {
      final _Server server = _Server();
      server.rows
        ..clear()
        ..addAll(<String>[for (int i = 1; i <= 7; i++) 'r$i']);
      await _pumpProfile(tester, server);
      await tester.tap(find.textContaining(kAllReviewsLink));
      await _frames(tester);
      expect(find.byType(ContractorReviewsPage), findsOneWidget, reason: 'CONTROL: the list opened');
      final int before = server.calls.length;
      server.rows.insert(0, 'r0');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(server.calls.sublist(before), <String>['reviews -'], reason: 'the list, once; the covered profile, nothing');
      expect(_tileIds(tester).first, 'r0');
      Navigator.of(tester.element(find.byType(ContractorReviewsPage))).pop();
      await _frames(tester);
      expect(_sorted(server.calls.sublist(before + 1)), _three);
    });
  });

  group('every project review (the list)', () {
    late List<String> rows;
    late Map<String, String> replies;
    late List<String> calls;
    late List<Completer<void>> holds;
    late bool fails;

    Future<ReviewsPage> read(String? after) async {
      calls.add(after == null ? 'first' : 'after $after');
      final ReviewsPage answer = _pageOf(List<String>.of(rows), after, Map<String, String>.of(replies));
      final bool failing = fails;
      if (holds.isNotEmpty) await holds.removeAt(0).future;
      if (failing) throw StateError('the network went away');
      return answer;
    }

    Widget list({int handed = 15, bool readsAgain = true, Future<void> Function(RateModel)? onReply}) => ContractorReviewsPage(
          total: rows.length,
          first: <RateModel>[for (final String id in rows.take(handed)) _review(id)],
          cursor: rows.length > handed ? PageCursor(rows[handed - 1]) : null,
          loadMore: (PageCursor at) => read(at.token as String),
          readFirst: readsAgain ? () => read(null) : null,
          onReply: onReply,
        );

    setUp(() {
      rows = <String>[for (int i = 1; i <= 18; i++) 'r$i'];
      replies = <String, String>{};
      calls = <String>[];
      holds = <Completer<void>>[];
      fails = false;
    });

    testWidgets('walked to the end (18), a review added on top: a push reads from the top as far as walked, and the list is whole',
        (WidgetTester tester) async {
      await _pump(tester, list());
      await tester.tap(find.text(kLoadMore));
      await _frames(tester);
      expect(<Object>[calls, _tileIds(tester).length], <Object>[<String>['after r15'], 18], reason: 'CONTROL');
      rows.insert(0, 'r0');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls.sublist(1), <String>['first', 'after r14']);
      expect(_tileIds(tester), <String>[for (int i = 0; i <= 18; i++) 'r$i']);
      expect(find.text(kLoadMore), findsNothing);
    });

    testWidgets('walked one page (15): a push reads that one page again, and «عرض المزيد» goes on from its new last review',
        (WidgetTester tester) async {
      await _pump(tester, list());
      rows.insert(0, 'r0');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls, <String>['first'], reason: 'fifteen asked for, fifteen in hand: no second page');
      expect(_tileIds(tester), <String>[for (int i = 0; i <= 14; i++) 'r$i']);
      await tester.tap(find.text(kLoadMore));
      await _frames(tester);
      expect(calls.last, 'after r14');
      expect(_tileIds(tester), <String>[for (int i = 0; i <= 18; i++) 'r$i'], reason: 'r15 drawn once, nothing skipped');
    });

    testWidgets('a reply written while the walk is out: the walk\'s older answer, landing last, does not take it away',
        (WidgetTester tester) async {
      rows = <String>['r1'];
      final Completer<void> held = Completer<void>();
      await _pump(tester, list(onReply: (RateModel review) async {
        review
          ..reply = 'شكرًا لك'
          ..replyDate = '2026-11-12';
        replies[review.id] = 'شكرًا لك';
      }));
      holds.add(held);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls, <String>['first'], reason: 'CONTROL: the walk is out');
      await tester.tap(find.text('رد على التقييم'));
      await _frames(tester);
      held.complete();
      await _frames(tester);
      expect(_replyOn(tester, 'r1'), 'شكرًا لك');
      expect(find.text('رد على التقييم'), findsNothing);
    });

    testWidgets('«عرض المزيد» while the walk is out reads nothing, and a push while «عرض المزيد» is out walks nothing',
        (WidgetTester tester) async {
      await _pump(tester, list());
      final Completer<void> walk = Completer<void>();
      holds.add(walk);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      await tester.tap(find.text(kLoadMore));
      await _frames(tester);
      expect(calls, <String>['first']);
      walk.complete();
      await _frames(tester);

      final Completer<void> more = Completer<void>();
      holds.add(more);
      await tester.tap(find.text(kLoadMore));
      await _frames(tester);
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls, <String>['first', 'after r15']);
      more.complete();
      await _frames(tester);
      expect(_tileIds(tester).length, 18);
    });

    testWidgets('no read again when the list was handed no first page, or holds more than 90; a walk that fails keeps the list '
        'and says nothing', (WidgetTester tester) async {
      await _pump(tester, list(readsAgain: false));
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls, isEmpty);

      rows = <String>[for (int i = 1; i <= kReviewsAgainMaxRows + 1; i++) 'r$i'];
      await _pump(tester, list(handed: kReviewsAgainMaxRows + 1));
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls, isEmpty);

      rows = <String>[for (int i = 1; i <= 18; i++) 'r$i'];
      await _pump(tester, list());
      fails = true;
      rows.insert(0, 'r0');
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(calls, <String>['first']);
      expect(_tileIds(tester), <String>[for (int i = 1; i <= 15; i++) 'r$i']);
      expect(find.text(kLoadMoreFailed), findsNothing);
      expect(find.text(kLoadMore), findsOneWidget);
    });
  });
}
