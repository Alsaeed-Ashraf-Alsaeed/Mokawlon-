// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Batch B2 (the full walk's bulk pass, 9 Nov): a contractor with 39 reviews showed six of them and
// one with 23 works said «(12)», with no way to the rest; the account's own page said «0 أعمال
// منجزة» because /me carries no count; and واتساب dialled the phone where C2 serves a proved
// WhatsApp number (main2's parity sweep, rule 2). «عرض كل التقييمات (N)» continues C3 from the page
// the profile holds; «عرض كل الأعمال (N)» pages C4; both ask for more only on «عرض المزيد».
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/contractor_reviews_page.dart';
import 'package:real_state/ui/pages/contractor_works_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/profile/portfolio_tile.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart' show jobsDoneLabel;
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc72';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 11, 'name': 'الخرج', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}]};

String _pic(String id) => 'https://files.example.invalid/p/$id.webp';

Map<String, dynamic> _work(String id) => <String, dynamic>{
      'id': id, 'title': 'عمل $id', 'note': 'ملاحظة $id', 'imageUrl': _pic(id), 'photos': <String>[_pic(id)],
      'tradeIds': <int>[3], 'cityId': 11, 'completedOn': '2026-01-0${id.length % 9 + 1}', 'createdAt': '2026-02-01T09:30:00.000Z',
    };

/// A project row as the profile holds it (`projectJsonFromApi`'s shape).
Map<String, dynamic> _row(String id) => <String, dynamic>{
      'name': 'عمل $id', 'comment': '', 'imageUrl': _pic(id), 'date': '', 'id': id, 'photos': <String>[_pic(id)],
    };

RateModel _review(String id, {String reply = ''}) => RateModel.fromJson(<String, dynamic>{
      'rate': 4, 'body': 'تقييم $id', 'date': '2026-02-01T09:30:00.000Z', 'raterName': 'عميل $id', 'raterImageUrl': '',
      'rateAdderPhone': '', 'subjectPhone': '', 'projectDate': 'verified', 'criteria': <String, dynamic>{},
      'reply': reply, 'replyDate': reply.isEmpty ? '' : '2026-02-02',
    }, id: id);

List<RateModel> _reviews(int from, int to) => <RateModel>[for (int i = from; i <= to; i++) _review('r$i')];

ContractorsApi _api(List<http.Request> seen, http.Response Function(http.Request) answer) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    client: MockClient((http.Request req) async {
      if (req.url.path.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
      if (req.url.path.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
      seen.add(req);
      return answer(req);
    }),
  );
  return ContractorsApi(client, PlacesApi(client), TradesApi(client));
}

/// A screen tall enough that every tile of a long list is built, so a count is a count.
Future<void> _pump(WidgetTester tester, Widget page, {UsersCubit? cubit}) async {
  tester.view.physicalSize = const Size(400, 9000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 9000),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: cubit == null ? page : BlocProvider<UsersCubit>.value(value: cubit, child: page),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

List<String> _tileIds(WidgetTester tester) =>
    <String>[for (final ReviewTile t in tester.widgetList<ReviewTile>(find.byType(ReviewTile))) t.review.id];

List<String> _workIds(WidgetTester tester) =>
    <String>[for (final PortfolioTile t in tester.widgetList<PortfolioTile>(find.byType(PortfolioTile))) t.project.id];

class _NoStanding implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) => throw UnimplementedError();
  @override
  Future<void> replyTo(String reviewId, String reply) => throw UnimplementedError();
}

/// C2, C3 and C4 as the profile asks them; each ask recorded with its cursor.
class _Reads implements ContractorsReads {
  _Reads(this.profile, {required this.firstReviews, this.reviewsCursor, this.works = const <Map<String, dynamic>>[]});
  final UserModel profile;
  final List<RateModel> firstReviews;
  final String? reviewsCursor;
  final List<Map<String, dynamic>> works;
  final List<String?> reviewAsks = <String?>[];
  final List<String?> workAsks = <String?>[];

  @override
  Future<UserModel?> fetchProfile(String address) async => profile;
  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async {
    reviewAsks.add(startAfter?.token as String?);
    if (startAfter == null) {
      return ReviewsPage(reviews: firstReviews, cursor: reviewsCursor == null ? null : PageCursor(reviewsCursor!), exhausted: reviewsCursor == null);
    }
    return ReviewsPage(reviews: _reviews(16, 18), cursor: null, exhausted: true);
  }

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async {
    workAsks.add(startAfter?.token as String?);
    return PortfolioPage(projects: works, cursor: null, exhausted: true);
  }

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async => QueryPage.end;
}

UserModel _profile({int ratingCount = 39, int? portfolioTotal = 23, int shelf = 12, String whatsapp = '', String phone = '+966552180146'}) =>
    UserModel.fromJson(<String, dynamic>{
      'apiId': _c1, 'slug': 's', 'name': 'مقاول الاختبار', 'phone': phone, 'wasCustomer': false, 'publicProfile': true,
      'ratingCount': ratingCount, if (portfolioTotal != null) 'portfolioTotal': portfolioTotal, 'whatsapp': whatsapp,
      'projects': <Object>[for (int i = 1; i <= shelf; i++) _row('s$i')],
    });

void main() {
  group('THE READS', () {
    test('C4: /contractors/:id/photos, fifteen a page, each work in the profile\'s row shape; the cursor walks; '
        'a contractor the API does not serve is an empty, exhausted page', () async {
      final List<http.Request> seen = <http.Request>[];
      final ContractorsApi api = _api(seen, (http.Request req) {
        if (req.url.path.endsWith('/gone/photos')) {
          return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
        }
        return http.Response(jsonEncode(<String, dynamic>{
          'items': <dynamic>[_work('w1'), _work('w2')],
          'nextCursor': req.url.queryParameters['cursor'] == null ? 'pf-2' : null,
        }), 200, headers: _json);
      });
      final PortfolioPage first = await api.fetchPortfolio('a');
      expect(seen.last.url.path, '/api/v1/contractors/a/photos');
      expect(seen.last.url.queryParameters, <String, String>{'limit': '15'});
      expect(first.exhausted, isFalse);
      expect(first.cursor?.token, 'pf-2');
      expect(first.projects.first, <String, dynamic>{
        'name': 'عمل w1', 'comment': 'ملاحظة w1', 'imageUrl': _pic('w1'), 'date': '2026-01-03', 'id': 'w1', 'photos': <String>[_pic('w1')],
      });
      final PortfolioPage second = await api.fetchPortfolio('a', startAfter: first.cursor);
      expect(seen.last.url.queryParameters['cursor'], 'pf-2');
      expect(second.exhausted, isTrue);
      expect(second.cursor, isNull);
      final PortfolioPage none = await api.fetchPortfolio('gone');
      expect(<Object>[none.projects.length, none.exhausted], <Object>[0, true]);
      expect(await api.fetchPortfolio('  '), same(PortfolioPage.end), reason: 'no address, no request');
    });

    test('C2\'s detail carries the works total and the WhatsApp number; a directory card carries neither', () {
      final PlaceNames places = PlaceNames.fromJson(_places);
      final TradeNames trades = TradeNames.fromJson(_trades);
      final Map<String, dynamic> wire = <String, dynamic>{
        'id': _c1, 'slug': 's', 'name': 'م', 'phone': '+966552180146', 'whatsapp': '+966552180148', 'portfolioTotal': 23,
        'portfolio': <Object>[_work('w1')],
      };
      final UserModel detail = UserModel.fromJson(contractorJsonFromApi(wire, places, trades, detail: true));
      expect(<Object?>[detail.portfolioTotal, detail.portfolioCount, detail.whatsapp, detail.whatsappNumber],
          <Object?>[23, 23, '+966552180148', '+966552180148']);
      expect(detail.projects.single, _row('w1')..['comment'] = 'ملاحظة w1'..['date'] = '2026-01-03', reason: 'C2 and C4 share one row shape');
      final UserModel card = UserModel.fromJson(contractorJsonFromApi(wire, places, trades));
      expect(<Object?>[card.portfolioTotal, card.whatsapp], <Object?>[null, '']);
    });

    test('the works count is the served total, else the shelf (the profile has no WhatsApp button: contact is through the app)', () {
      expect(_profile(portfolioTotal: null, shelf: 3).portfolioCount, 3);
      expect(_profile(portfolioTotal: 23, shelf: 12).portfolioCount, 23);
    });

    test('the account\'s own «أعمال منجزة»: /me\'s count when it serves one; «—», never a 0 nobody counted, when it does not', () {
      UserModel me(Map<String, dynamic> contractor) =>
          userModelFromMe(<String, dynamic>{'id': _c1, 'name': 'م', 'role': 'contractor', 'contractor': contractor});
      expect(me(<String, dynamic>{'jobsDoneCount': 4}).jobsDoneCount, 4);
      expect(jobsDoneLabel(me(<String, dynamic>{'jobsDoneCount': 4})), '4');
      expect(jobsDoneLabel(me(<String, dynamic>{'jobsDoneCount': 0})), '0', reason: 'a served zero is a zero');
      expect(me(<String, dynamic>{}).jobsDoneCount, isNull);
      expect(jobsDoneLabel(me(<String, dynamic>{})), '—');
      expect(jobsDoneLabel(null), '—');
      expect(jobsDoneLabel(UserModel.fromJson(<String, dynamic>{'jobsDone': <Object>['a', 'b']})), '2', reason: 'a document\'s list still counts');
    });
  });

  group('«عرض كل التقييمات»', () {
    test('THE WORDS, literally (a pin on the names alone would let the text drift): the list is a contractor\'s PROJECT reviews, '
        'and its link is not the overall card\'s «عرض كل التقييمات»', () {
      expect(<String>[kProjectReviewsTitle, kProjectReviewsNone, kAllReviewsLink],
          <String>['تقييمات المشاريع', 'لا توجد تقييمات مشاريع بعد', 'عرض كل تقييمات المشاريع']);
    });

    testWidgets('no project review yet: the card says «تقييمات المشاريع (0)» and that there are no PROJECT reviews, never «التقييمات (0)»',
        (WidgetTester tester) async {
      final UserModel none = _profile(ratingCount: 0, portfolioTotal: 0, shelf: 0);
      final UsersCubit cubit = UsersCubit()
        ..contractorsReads = _Reads(none, firstReviews: const <RateModel>[])
        ..contractorReviews = _NoStanding();
      addTearDown(cubit.close);
      await _pump(tester, EachWorkerPage(worker: none), cubit: cubit);
      await tester.scrollUntilVisible(find.text('$kProjectReviewsTitle (0)'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('$kProjectReviewsTitle (0)'), findsOneWidget);
      expect(find.text(kProjectReviewsNone), findsOneWidget);
      expect(find.text('التقييمات (0)'), findsNothing);
      expect(find.text('لا توجد تقييمات بعد'), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('carries on from the page in hand: nothing read on open; «عرض المزيد» asks C3 after its cursor, '
        'adds what it did not hold, and goes once the list is whole', (WidgetTester tester) async {
      final List<PageCursor> asked = <PageCursor>[];
      await _pump(tester, ContractorReviewsPage(
        total: 18,
        first: _reviews(1, 15),
        cursor: const PageCursor('rv-2'),
        loadMore: (PageCursor at) async {
          asked.add(at);
          return ReviewsPage(reviews: <RateModel>[_review('r15'), ..._reviews(16, 18)], cursor: null, exhausted: true);
        },
      ));
      expect(find.text('$kProjectReviewsTitle (18)'), findsOneWidget);
      expect(_tileIds(tester), <String>[for (int i = 1; i <= 15; i++) 'r$i']);
      expect(asked, isEmpty, reason: 'opening the list reads nothing');
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(asked.single.token, 'rv-2');
      expect(_tileIds(tester), <String>[for (int i = 1; i <= 18; i++) 'r$i'], reason: 'r15 drawn once');
      expect(find.text(kLoadMore), findsNothing);
      expect(find.text('رد على التقييم'), findsNothing, reason: 'nobody but the contractor replies');
    });

    testWidgets('a page that does not come keeps the button and says so; a mangled cursor in the API\'s words', (WidgetTester tester) async {
      Object failure = Exception('down');
      await _pump(tester, ContractorReviewsPage(
        total: 30,
        first: _reviews(1, 15),
        cursor: const PageCursor('rv-2'),
        loadMore: (PageCursor at) async => throw failure,
      ));
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(find.text(kLoadMoreFailed), findsOneWidget);
      expect(find.text(kLoadMore), findsOneWidget);
      expect(_tileIds(tester).length, 15);
      await tester.pump(const Duration(seconds: 5));
      failure = const ApiException(400, 'bad_cursor');
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(find.text('تعذر تحميل المزيد، أعد فتح الصفحة'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('the contractor on his own list: «رد على التقييم» on each review without an answer, through the profile\'s own reply',
        (WidgetTester tester) async {
      final List<String> replied = <String>[];
      await _pump(tester, ContractorReviewsPage(
        total: 2,
        first: <RateModel>[_review('r1', reply: 'شكرا'), _review('r2')],
        cursor: null,
        loadMore: (PageCursor at) async => ReviewsPage.end,
        onReply: (RateModel r) async {
          replied.add(r.id);
          r.reply = 'تم';
        },
      ));
      expect(find.text(kLoadMore), findsNothing, reason: 'no cursor: the list is whole');
      expect(find.text('رد على التقييم'), findsOneWidget);
      await tester.tap(find.text('رد على التقييم'));
      await _settle(tester);
      expect(replied, <String>['r2']);
      expect(find.text('رد على التقييم'), findsNothing, reason: 'answered, redrawn');
    });
  });

  group('«عرض كل الأعمال»', () {
    testWidgets('reads C4 from the top, two up; «عرض المزيد» asks after its cursor; a tile opens its photo', (WidgetTester tester) async {
      final List<String?> asked = <String?>[];
      final List<String> opened = <String>[];
      await _pump(tester, ContractorWorksPage(
        contractor: _profile(),
        total: 23,
        load: (PageCursor? at) async {
          asked.add(at?.token as String?);
          if (at == null) {
            return PortfolioPage(projects: <Map<String, dynamic>>[for (int i = 1; i <= 15; i++) _row('w$i')], cursor: const PageCursor('pf-2'), exhausted: false);
          }
          return PortfolioPage(projects: <Map<String, dynamic>>[_row('w15'), for (int i = 16; i <= 23; i++) _row('w$i')], cursor: null, exhausted: true);
        },
        onOpen: (IdeaPhoto idea) => opened.add(idea.imageUrl),
        onToggleSave: (IdeaPhoto idea) async {},
      ));
      expect(find.text('الأعمال السابقة (23)'), findsOneWidget);
      expect(asked, <String?>[null]);
      expect(_workIds(tester), <String>[for (int i = 1; i <= 15; i++) 'w$i']);
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(asked, <String?>[null, 'pf-2']);
      expect(_workIds(tester), <String>[for (int i = 1; i <= 23; i++) 'w$i'], reason: 'w15 drawn once');
      expect(find.text(kLoadMore), findsNothing);
      await tester.tap(find.byType(RemoteImage).first);
      await tester.pump();
      expect(opened, <String>[_pic('w1')]);
    });

    testWidgets('a first page that does not come says so and asks again on «إعادة المحاولة»; none at all says so', (WidgetTester tester) async {
      int calls = 0;
      await _pump(tester, ContractorWorksPage(
        contractor: _profile(),
        total: 1,
        load: (PageCursor? at) async {
          if (calls++ == 0) throw Exception('down');
          return PortfolioPage(projects: <Map<String, dynamic>>[_row('w1')], cursor: null, exhausted: true);
        },
        onOpen: (IdeaPhoto idea) {},
        onToggleSave: (IdeaPhoto idea) async {},
      ));
      expect(find.text(kWorksUnreadable), findsOneWidget);
      await tester.tap(find.text('إعادة المحاولة'));
      await _settle(tester);
      expect(_workIds(tester), <String>['w1']);
      expect(find.text(kWorksUnreadable), findsNothing);

      await _pump(tester, ContractorWorksPage(
        contractor: _profile(),
        total: 0,
        load: (PageCursor? at) async => PortfolioPage.end,
        onOpen: (IdeaPhoto idea) {},
        onToggleSave: (IdeaPhoto idea) async {},
      ));
      expect(find.text('لم يضف المقاول أعمالاً بعد'), findsOneWidget);
    });
  });

  group('the profile\'s two links', () {
    testWidgets('39 reviews and 23 works: the heading says (23), «عرض كل التقييمات (39)» opens the fifteen in hand and reads '
        'nothing until «عرض المزيد», «عرض كل الأعمال (23)» reads C4 from the top', (WidgetTester tester) async {
      final _Reads reads = _Reads(_profile(), firstReviews: _reviews(1, 15), reviewsCursor: 'rv-2',
          works: <Map<String, dynamic>>[for (int i = 1; i <= 3; i++) _row('w$i')]);
      final UsersCubit cubit = UsersCubit()
        ..contractorsReads = reads
        ..contractorReviews = _NoStanding();
      addTearDown(cubit.close);
      await _pump(tester, EachWorkerPage(worker: _profile()), cubit: cubit);
      expect(find.text('الأعمال السابقة (23)'), findsOneWidget);
      expect(_tileIds(tester).length, kReviewsOnProfile);
      expect(reads.reviewAsks, <String?>[null]);

      await tester.tap(find.text('$kAllReviewsLink (39)'));
      await _settle(tester);
      expect(find.text('$kProjectReviewsTitle (39)'), findsOneWidget);
      expect(_tileIds(tester), <String>[for (int i = 1; i <= 15; i++) 'r$i']);
      expect(reads.reviewAsks, <String?>[null], reason: 'the page in hand, not read again');
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(reads.reviewAsks, <String?>[null, 'rv-2']);
      expect(_tileIds(tester).length, 18);
      Navigator.of(tester.element(find.byType(ContractorReviewsPage))).pop();
      await _settle(tester);

      await tester.tap(find.text('$kAllWorksLink (23)'));
      await _settle(tester);
      expect(reads.workAsks, <String?>[null]);
      expect(_workIds(tester), <String>['w1', 'w2', 'w3']);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('five reviews that are all of them and two works that are all of them: no link to more', (WidgetTester tester) async {
      final UserModel small = _profile(ratingCount: 5, portfolioTotal: 2, shelf: 2);
      final UsersCubit cubit = UsersCubit()
        ..contractorsReads = _Reads(small, firstReviews: _reviews(1, 5))
        ..contractorReviews = _NoStanding();
      addTearDown(cubit.close);
      await _pump(tester, EachWorkerPage(worker: small), cubit: cubit);
      expect(find.text('الأعمال السابقة (2)'), findsOneWidget);
      expect(_tileIds(tester).length, 5);
      expect(find.textContaining(kAllReviewsLink), findsNothing);
      expect(find.textContaining(kAllWorksLink), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('seven reviews on one exhausted page: the link shows, for the seventh', (WidgetTester tester) async {
      final UserModel seven = _profile(ratingCount: 7, portfolioTotal: 0, shelf: 0);
      final UsersCubit cubit = UsersCubit()
        ..contractorsReads = _Reads(seven, firstReviews: _reviews(1, 7))
        ..contractorReviews = _NoStanding();
      addTearDown(cubit.close);
      await _pump(tester, EachWorkerPage(worker: seven), cubit: cubit);
      expect(find.text('$kAllReviewsLink (7)'), findsOneWidget);
      await tester.tap(find.text('$kAllReviewsLink (7)'));
      await _settle(tester);
      expect(_tileIds(tester).length, 7);
      expect(find.text(kLoadMore), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });
  });
}
