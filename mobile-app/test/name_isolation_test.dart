// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's small batch, A-NAME (B6b-hire N-3): a name such as «Al Waha Contracting & Maintenance Est.» was interpolated BARE into four Arabic
// sentences, so its closing full stop was drawn at the wrong end of the Latin run («… Al Waha Contracting & .Maintenance Est بمبلغ» in the
// phone-face render RF1c-longest-720x1480@2-x1.3). The four builders in `applications_section.dart` now trim the name and wrap it as ONE isolate,
// U+2068 … U+2069, and say nothing at all for a name that is empty:
//   * `hireConfirmLine` (both branches: with a price, and with none), `rejectConfirmLine`, `closeSentLine` and `cancelProjectWarning`;
//   * `cancelProjectWarning`'s «المقاول» for a quote that names nobody stays bare: there is no name to isolate.
//
// The expectations below are SPELLED with the escapes U+2068 and U+2069 and never built with `isolated()`: an expectation derived from the code under
// test would stay green with the isolate taken out of it.
//
// offrw A1 (R4 + NAME-SWEEP, 6 Dec 2026) holds the SAME rule in every other sentence that says a person's name inside Arabic text: the completion card's seven
// sentences (`applications_section.dart`), and every one of `milestone_chat_cards.dart` and `milestone_sheets.dart` that says the other side. They isolate the name
// INSIDE their own builder (`isolatedPersonName`, which lives in `step_comment.dart` beside `isolated()` since offrw N2), so a caller hands the raw name: a caller that
// isolated it first would draw two nested pairs, and every row below counts exactly one U+2068 and one U+2069 per name. Rows N4 are driven through the real card or sheet where a widget draws the sentence;
// N5 holds the stop of the completion card's «أُلغي المشروع مع …» where it is DRAWN.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/milestones_api.dart' show MilestoneStore;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/report_queue_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/moderator_offer_page.dart';
import 'package:real_state/ui/pages/project_milestones_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/milestones/milestone_chat_cards.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart';
import 'package:real_state/ui/widgets/request/invite_to_bid_sheet.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart' show CustomerReviewSheet, ReviewComposerSheet, ReviewReplySheet;

const String _fsi = '\u2068';
const String _pdi = '\u2069';

/// The name the render RF1c showed wrong, and an Arabic one, so the isolate is shown to be said whatever the script.
const String _latin = 'Al Waha Contracting & Maintenance Est.';
const String _arabic = 'مؤسسة الواحة';

ServiceApplication _offer(String name, {num price = 40000}) => ServiceApplication(
    contractorPhone: '', contractorName: name, contractorImageUrl: '', message: '', date: '', price: price);

/// The four sentences by name, each as a function of the contractor's name alone. `hireConfirmLine` is held in both of its branches.
final Map<String, String Function(String)> _builders = <String, String Function(String)>{
  'hireConfirmLine (a price)': (String n) => hireConfirmLine(_offer(n), opensChat: true),
  'hireConfirmLine (no price)': (String n) => hireConfirmLine(_offer(n, price: 0), opensChat: true),
  'rejectConfirmLine': rejectConfirmLine,
  'closeSentLine': closeSentLine,
  'cancelProjectWarning': cancelProjectWarning,
};

int _count(String text, String part) => part.allMatches(text).length;

// ---- offrw A1: the milestones' sentences and the completion card (R4 + NAME-SWEEP) ----

const String _customer = '+966552160053'; // backend/etl/fixtures/known-numbers.txt
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee71';
const String _chatId = '01a0c1d2-0000-7000-8000-0000000c4a71';
const String _stamp = '2026-11-09T10:00:00.000Z';

/// The names every sentence of A1 is held to, each with what the sentence must say for it, spelled by hand: the name trimmed and as ONE isolate, and nothing
/// at all for a name that is empty or blank (no pair of marks round nothing).
final List<(String, String)> _cases = <(String, String)>[
  (_latin, '$_fsi$_latin$_pdi'),
  (_arabic, '$_fsi$_arabic$_pdi'),
  ('  $_latin \n', '$_fsi$_latin$_pdi'),
  ('', ''),
  ('   ', ''),
];

/// [drawn] is [expected] and holds exactly one pair of marks for a name, none for an empty one: nothing nested, nothing doubled. A sentence that says the
/// name [times] times holds [times] pairs: one per occurrence, never more.
void _holds(String drawn, String expected, String name, String id, {int times = 1}) {
  final int pairs = name.trim().isEmpty ? 0 : times;
  expect(drawn, expected, reason: '$id, name of ${name.length} characters');
  expect(_count(drawn, _fsi), pairs, reason: '$id: opening marks in «$drawn»');
  expect(_count(drawn, _pdi), pairs, reason: '$id: closing marks in «$drawn»');
}

/// One sentence of A1: what it says for the isolated name [w] (hand-written), and how to get it drawn for a name.
class _Line {
  const _Line(this.id, this.expected, this.draw, {this.times = 1});
  final String id;
  final String Function(String w) expected;
  final Future<String> Function(WidgetTester tester, String name) draw;

  /// How many times the sentence says the name (the milestones page's two dialogs say it twice).
  final int times;
}

Finder _k(String key) => find.byKey(ValueKey<String>(key));

String _textAt(WidgetTester tester, Finder finder) => tester.widget<Text>(finder).data!;

/// [child] alone over a phone-sized screen, as the chat's cards are drawn in the milestone tests.
Future<void> _pumpAlone(WidgetTester tester, Widget child) async {
  tester.view
    ..physicalSize = const Size(400, 2400)
    ..devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: SingleChildScrollView(child: child))),
    ),
  ));
  await tester.pump();
}

Map<String, dynamic> _vals({String title = 'التبليط'}) =>
    <String, dynamic>{'title': title, 'details': '', 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'amount': 12000};

/// A request as a card of the chat carries it (core's messageAsk), asked by the other side unless [mine].
MessageAsk _ask(String kind, {String step = 'asked', bool mine = false}) => MessageAsk.tryParse(<String, dynamic>{
      'id': 'k1', 'step': step, 'kind': kind, 'state': 'open', 'mine': mine, 'latest': true,
      'milestoneId': kind == 'close' ? null : 'ms-k1',
      'values': kind == 'close' ? null : _vals(),
      'was': kind == 'change' ? _vals(title: 'التبليط القديم') : null,
      'reason': null,
    })!;

Future<String> _cardText(WidgetTester tester, MessageAsk ask, String name, String key) async {
  await _pumpAlone(tester, MilestoneAskCard(messageId: 'm1', ask: ask, state: AskState.open, otherName: name, thisYear: 2026));
  return _textAt(tester, _k(key));
}

/// The hire's page as its chat answers it: one milestone agreed and not done; [closing] a close waiting.
ProjectMilestones _page({Map<String, dynamic>? closing, bool otherGone = false, bool milestones = true}) =>
    ProjectMilestones.tryParse(<String, dynamic>{
      'requestId': _p1, 'role': 'customer', 'hire': 'hired', 'otherGone': otherGone, 'closing': closing, 'canReview': false,
      'milestones': <Map<String, dynamic>>[
        if (milestones)
          <String, dynamic>{
            'id': 'm-1', 'title': 'التبليط', 'details': '', 'startsOn': '2026-11-20', 'endsOn': '2026-11-30', 'amount': 5000,
            'state': 'active', 'mine': false, 'fromOffer': true, 'createdAt': '2026-11-19T08:00:00.000Z', 'ask': null,
          },
      ],
    })!;

OpenAsk _openClose({required bool mine}) =>
    OpenAsk(id: 'k-close', kind: ProjectAskKind.close, mine: mine, askedAt: DateTime(2026, 11, 19, 9), revision: 3);

/// The «+» beside the camera's sheet over a host button, opened, for [name].
Future<void> _openPlanSheet(WidgetTester tester, String name) async {
  tester.view
    ..physicalSize = const Size(400, 2400)
    ..devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                key: const ValueKey<String>('open-plan'),
                onPressed: () => showChatPlanSheet(context, projectTitle: 'ترميم مطبخ', otherName: name),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  await tester.tap(_k('open-plan'));
  await tester.pumpAndSettle();
}

/// The words of a plan row's second line (its «sub»).
String _planSub(WidgetTester tester, String key) => tester.widget<Text>(find.descendant(of: _k(key), matching: find.byType(Text)).last).data!;

Future<String> _sheetNote(WidgetTester tester, MilestoneSheetMode mode, String name, String lead) async {
  await _pumpAlone(tester, MilestoneSheet(mode: mode, otherName: name, send: (_) async => throw StateError('this test sends nothing')));
  return _textAt(tester, find.textContaining(lead));
}

// ---- the completion card's fixtures: a trimmed copy of cancel_project_screens_test.dart's, with the contractor's name and the review's standing as parameters

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => rows.isEmpty ? null : rows.first;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ProjectReviews {
  _Reviews({this.mayWrite = false, this.written = false});
  final bool mayWrite, written;
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async => ReviewStanding(written: written, mayWrite: mayWrite);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Writes implements RequestsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Mine implements RequestsOwnerReads {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The hire's page, read once on opening.
class _Plans implements MilestoneStore {
  _Plans(this.now);
  final ProjectMilestones now;
  @override
  Future<ProjectMilestones> page(String chatId) async => now;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Cubit extends UsersCubit {
  _Cubit(_Quotes quotes, _Reviews reviews) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = reviews;
    requestsWrites = _Writes();
    requestsOwner = _Mine();
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => currentUserModel?.phone ?? '';
}

AskedService _project(String status, {String cancelledAt = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': false, 'services': <String>['سباكة'], 'cancelledAt': cancelledAt,
    })
      ..hireChatId = _chatId;

ServiceApplication _hired(String name) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': name, 'contractorPhone': '', 'status': 'approved', 'message': 'عرض', 'price': 40000,
      'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

/// What the completion card says under its heading for a contractor called [name], through the real section: the project's [status], the review store's
/// standing, and the hire's page ([closing] a close waiting, [gone] a contractor who can no longer answer).
Future<String> _cardLine(WidgetTester tester, String name,
    {required String status, String cancelledAt = '', bool mayWrite = false, bool written = false, Map<String, dynamic>? closing, bool gone = false}) async {
  tester.view
    ..physicalSize = const Size(400, 2400)
    ..devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final _Cubit cubit = _Cubit(_Quotes(<ServiceApplication>[_hired(name)]), _Reviews(mayWrite: mayWrite, written: written));
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(
              body: SingleChildScrollView(
                child: ApplicationsSection(
                    askedService: _project(status, cancelledAt: cancelledAt), milestones: _Plans(_page(closing: closing, otherGone: gone))),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return _textAt(tester, _k('hireCloseLine'));
}

Map<String, dynamic> _closeWire({required bool mine}) =>
    <String, dynamic>{'id': 'k-close', 'kind': 'close', 'mine': mine, 'askedAt': '2026-11-19T09:00:00.000Z', 'change': null, 'revision': 3};

// ---- offrw N2: the milestones PAGE's sentences (project_milestones_page.dart), through the real page

/// The page's own clock: 30 seconds after `createdAt` below, so a proposal reads «الآن» whatever time zone the machine is in.
DateTime _pageClock() => DateTime.utc(2026, 12, 15, 7, 0, 30);

Map<String, dynamic> _pm(String id, {String state = 'active', bool mine = false, Map<String, dynamic>? ask, String created = '2026-12-15T07:00:00.000Z'}) =>
    <String, dynamic>{
      'id': id, 'title': 'التبليط', 'details': '', 'startsOn': '2026-12-10', 'endsOn': '2026-12-20', 'amount': 12000, 'state': state,
      'mine': mine, 'fromOffer': false, 'createdAt': created, 'ask': ask,
    };

Map<String, dynamic> _pAsk(String kind, {bool mine = false}) => <String, dynamic>{
      'id': 'a-$kind', 'kind': kind, 'mine': mine, 'askedAt': '2026-12-15T07:00:00.000Z', 'revision': 3,
      'change': kind == 'change' ? <String, dynamic>{..._vals(), 'amount': 13500} : null,
    };

ProjectMilestones _pageOf(List<Map<String, dynamic>> milestones, {Map<String, dynamic>? closing}) => ProjectMilestones.tryParse(<String, dynamic>{
      'requestId': _p1, 'role': 'customer', 'hire': 'hired', 'otherGone': false, 'closing': closing, 'canReview': false, 'milestones': milestones,
    })!;

Future<void> _pageFrames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The real page over [page], for the other side called [name], the way project_milestones_page_test.dart draws it.
Future<void> _pumpPage(WidgetTester tester, String name, ProjectMilestones page) async {
  tester.view
    ..physicalSize = const Size(400, 800) * 3
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ProjectMilestonesPage(chatId: _chatId, otherName: name, store: _Plans(page), clock: _pageClock),
      ),
    ),
  ));
  await _pageFrames(tester);
}

/// One Text of the page, found by what it starts with (the name is where the finder is not looking).
Future<String> _pageText(WidgetTester tester, String name, ProjectMilestones page, Finder Function() finder) async {
  await _pumpPage(tester, name, page);
  return _textAt(tester, finder());
}

/// The page's confirm dialog after a tap on [button] of milestone m1: the body that begins [lead].
Future<String> _pageDialog(WidgetTester tester, String name, String button, String lead) async {
  await _pumpPage(tester, name, _pageOf(<Map<String, dynamic>>[_pm('m1')]));
  final Finder tap = _k(button);
  await tester.ensureVisible(tap);
  await tester.pump();
  await tester.tap(tap);
  await _pageFrames(tester);
  return _textAt(tester, find.textContaining(lead));
}

Finder _chipText(String id) => find.descendant(of: _k('milestoneChip-$id'), matching: find.byType(Text));

// ---- offrw N2: the invite sheet and the moderator's offer page, through the real sheet and page

/// The customer's cubit for the invite sheet: one project that is not open, so the sheet's own load asks nothing of any store.
class _InviteCubit extends UsersCubit {
  _InviteCubit() : super() {
    myAskedServices = <AskedService>[_project('inProgress')];
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _customer;
}

Future<String> _inviteTitle(WidgetTester tester, String name) async {
  final _InviteCubit cubit = _InviteCubit();
  addTearDown(cubit.close);
  tester.view
    ..physicalSize = const Size(400, 2400)
    ..devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: InviteToBidSheet(
              cubit: cubit, contractor: UserModel.fromJson(<String, dynamic>{'apiId': 'c-1', 'name': name, 'phone': '', 'wasCustomer': false})),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return _textAt(tester, find.byWidgetPredicate((Widget w) => w is Text && (w.data ?? '').startsWith('دعوة ') && (w.data ?? '').endsWith(' للتقديم')));
}

/// What the moderator's read answers (a trimmed copy of moderator_offer_path_test.dart's), with the two names as parameters.
Map<String, dynamic> _moderatorAnswer(String contractor, String customer) => <String, dynamic>{
      'quote': <String, dynamic>{
        'id': _p1, 'status': 'pending', 'price': 38000, 'filedAt': '2026-11-10T08:00:00.000Z',
        'contractor': <String, dynamic>{'id': 'c1', 'name': contractor},
      },
      'rounds': <Map<String, dynamic>>[],
      'changes': <Map<String, dynamic>>[],
      'schedule': <dynamic>[],
      'messages': <Map<String, dynamic>>[],
      'request': <String, dynamic>{'id': 'r1', 'slug': 'kitchen', 'status': 'open', 'deleted': false, 'customerId': 'u1', 'customerName': customer},
    };

class _ModUsers extends UsersCubit {
  _ModUsers() : super();
}

/// The moderator's offer page, the header line that starts [lead], for an offer between [contractor] and [customer].
Future<String> _moderatorLine(WidgetTester tester, {required String contractor, required String customer, required String lead}) async {
  final _ModUsers users = _ModUsers();
  addTearDown(users.close);
  final ReportQueueApi api = ReportQueueApi(ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(
        accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async => http.Response(jsonEncode(_moderatorAnswer(contractor, customer)), 200,
        headers: <String, String>{'content-type': 'application/json; charset=utf-8'})),
  ));
  tester.view
    ..physicalSize = const Size(400, 2600) * 3
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: BlocProvider<UsersCubit>.value(value: users, child: ModeratorOfferPage(offerId: _p1, queue: api))),
      ),
    ),
  ));
  await _pageFrames(tester);
  return _textAt(tester, find.descendant(of: _k('moderatorOfferHeader'), matching: find.textContaining(lead)));
}

/// Every sentence of A1, by name. Each expectation is the sentence as the owner's words have it, with [w] where the name goes.
final List<_Line> _lines = <_Line>[
  // ---- the completion card (applications_section.dart): R4's seven, through the real section
  _Line('card: review written', (String w) => 'شكرًا، تم تسجيل تقييمك لـ $w.',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'completed', written: true)),
  _Line('card: may review (completed)', (String w) => 'كيف كان أداء $w؟ تقييمك يساعد غيرك على الاختيار.',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'completed', mayWrite: true)),
  _Line('card: may review (cancelled)', (String w) => 'كيف كان أداء $w؟ تقييمك يساعد غيرك على الاختيار.',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'closed', cancelledAt: _stamp, mayWrite: true)),
  _Line('card: completed', (String w) => 'تم تسجيل إنجاز المشروع مع $w.', (WidgetTester t, String n) => _cardLine(t, n, status: 'completed')),
  _Line('card: cancelled', (String w) => 'أُلغي المشروع مع $w.',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'closed', cancelledAt: _stamp)),
  _Line(
      'card: stands none',
      (String w) => 'عندما ينتهي $w من العمل، اضغط «تم إنجاز المشروع» ليصله طلب الإغلاق. يُغلق المشروع بعد موافقته ويُضاف إلى أعماله المنجزة.',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'inProgress')),
  _Line('card: stands mine (closeWaitsLine)', (String w) => 'طلبت إغلاق المشروع، وهو بانتظار رد $w',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'inProgress', closing: _closeWire(mine: true))),
  _Line('card: stands theirs', (String w) => 'طلب $w إغلاق المشروع',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'inProgress', closing: _closeWire(mine: false))),
  _Line('card: stands gone', (String w) => 'عندما ينتهي $w من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة.',
      (WidgetTester t, String n) => _cardLine(t, n, status: 'inProgress', gone: true)),
  // ---- the ask card (milestone_chat_cards.dart)
  _Line('ask card heading: add, asked', (String w) => 'طلب مرحلة جديدة من $w',
      (WidgetTester t, String n) => _cardText(t, _ask('add'), n, 'milestoneCardHeading-m1')),
  _Line('ask card heading: add, revised', (String w) => 'تعديل المرحلة المقترحة من $w',
      (WidgetTester t, String n) => _cardText(t, _ask('add', step: 'revised'), n, 'milestoneCardHeading-m1')),
  _Line('ask card heading: change', (String w) => 'طلب تعديل مرحلة من $w',
      (WidgetTester t, String n) => _cardText(t, _ask('change'), n, 'milestoneCardHeading-m1')),
  _Line('ask card heading: remove', (String w) => 'طلب حذف مرحلة من $w',
      (WidgetTester t, String n) => _cardText(t, _ask('remove'), n, 'milestoneCardHeading-m1')),
  _Line('ask card heading: done', (String w) => 'طلب تأكيد إنجاز مرحلة من $w',
      (WidgetTester t, String n) => _cardText(t, _ask('done'), n, 'milestoneCardHeading-m1')),
  _Line('ask card heading: close', (String w) => 'طلب إغلاق المشروع من $w',
      (WidgetTester t, String n) => _cardText(t, _ask('close'), n, 'milestoneCardHeading-m1')),
  _Line('ask card note: my close waits', (String w) => 'بعد موافقة $w يُغلق المشروع نهائيًا.',
      (WidgetTester t, String n) => _cardText(t, _ask('close', mine: true), n, 'milestoneCardNote-m1')),
  _Line('ask card state: mine, waiting on their approval', (String w) => 'بانتظار موافقة $w',
      (WidgetTester t, String n) => _cardText(t, _ask('add', mine: true), n, 'milestoneCardState-m1')),
  _Line('ask card state: mine, waiting on their confirmation', (String w) => 'بانتظار تأكيد $w',
      (WidgetTester t, String n) => _cardText(t, _ask('done', mine: true), n, 'milestoneCardState-m1')),
  _Line('ask card change line: mine, the current one stands until they approve', (String w) => 'يبقى الحالي ساريًا حتى موافقة $w',
      (WidgetTester t, String n) async {
    await _pumpAlone(
        t, MilestoneAskCard(messageId: 'm1', ask: _ask('change', mine: true), state: AskState.open, otherName: n, thisYear: 2026));
    return _textAt(t, find.textContaining('يبقى الحالي ساريًا حتى موافقة'));
  }),
  // ---- the plan sheet (the «+» beside the camera)
  _Line('plan sheet: add a milestone', (String w) => 'عنوان وتفاصيل وتاريخ ومبلغ، وتُضاف بعد موافقة $w', (WidgetTester t, String n) async {
    await _openPlanSheet(t, n);
    return _planSub(t, 'chatPlanAdd');
  }),
  _Line('plan sheet: is the project done', (String w) => 'سيتم تحديد المشروع كمنجز بعد موافقة $w', (WidgetTester t, String n) async {
    await _openPlanSheet(t, n);
    return _planSub(t, 'chatPlanClose');
  }),
  // ---- the close's warning and its waiting line, and the rating card
  _Line('closeAskWarning: no milestones', (String w) => 'انتبه: بعد موافقة $w يُغلق المشروع نهائيًا، ولا يمكن التراجع. لم تُسجّل مراحل لهذا المشروع.',
      (WidgetTester t, String n) async => closeAskWarning(_page(milestones: false), otherName: n)),
  _Line('closeWaitsLine: mine', (String w) => 'طلبت إغلاق المشروع، وهو بانتظار رد $w',
      (WidgetTester t, String n) async => closeWaitsLine(_openClose(mine: true), otherName: n)),
  _Line('closeWaitsLine: theirs', (String w) => 'طلب $w إغلاق المشروع، ردّ على طلبه أولًا',
      (WidgetTester t, String n) async => closeWaitsLine(_openClose(mine: false), otherName: n)),
  _Line('chatRateQuestion', (String w) => 'كيف كان تعاملك مع $w؟', (WidgetTester t, String n) async => chatRateQuestion(n)),
  _Line('chatRateLabel', (String w) => 'قيّم $w', (WidgetTester t, String n) async => chatRateLabel(n)),
  _Line('rating card: the question', (String w) => 'كيف كان تعاملك مع $w؟', (WidgetTester t, String n) async {
    await _pumpAlone(t, ChatRateCard(otherName: n));
    return _textAt(t, _k('chatRateQuestion'));
  }),
  _Line('rating card: the button', (String w) => 'قيّم $w', (WidgetTester t, String n) async {
    await _pumpAlone(t, ChatRateCard(otherName: n));
    return _textAt(t, find.descendant(of: _k('chatRateButton'), matching: find.byType(Text)));
  }),
  // ---- milestone_sheets.dart
  _Line('milestone sheet: add', (String w) => 'لا تُسجّل المرحلة إلا بموافقة $w.',
      (WidgetTester t, String n) => _sheetNote(t, MilestoneSheetMode.add, n, 'لا تُسجّل المرحلة إلا بموافقة')),
  _Line('milestone sheet: revise', (String w) => 'تبقى المرحلة بانتظار موافقة $w.',
      (WidgetTester t, String n) => _sheetNote(t, MilestoneSheetMode.revise, n, 'تبقى المرحلة بانتظار موافقة')),
  _Line('milestone sheet: change', (String w) => 'يبقى الحالي ساريًا حتى موافقة $w على التعديل.',
      (WidgetTester t, String n) => _sheetNote(t, MilestoneSheetMode.change, n, 'يبقى الحالي ساريًا حتى موافقة')),
  _Line('reason sheet', (String w) => 'يصل السبب إلى $w مع الرفض.', (WidgetTester t, String n) async {
    await _pumpAlone(t, MilestoneReasonSheet(heading: 'رفض المرحلة', otherName: n, send: (_) async => throw StateError('this test sends nothing')));
    return _textAt(t, find.textContaining('يصل السبب إلى'));
  }),
  // ---- offrw N2: the milestones page (project_milestones_page.dart), one row per distinct sentence, through the real page
  _Line('page: the «تم الإنجاز» question', (String w) => 'نرسل إلى $w طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة $w.',
      (WidgetTester t, String n) => _pageDialog(t, n, 'milestoneDone-m1', 'نرسل إلى'),
      times: 2),
  _Line('page: the «حذف المرحلة» question', (String w) => 'نرسل إلى $w طلب الحذف، وتُحذف المرحلة بعد موافقة $w.',
      (WidgetTester t, String n) => _pageDialog(t, n, 'milestoneRemove-m1', 'نرسل إلى'),
      times: 2),
  _Line('page: the close box, their request', (String w) => 'طلب إغلاق المشروع من $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1')], closing: _closeWire(mine: false)), () => _k('milestonesClosingTitle'))),
  _Line('page: the close box, mine waits', (String w) => 'بانتظار رد $w. بعد الموافقة يُغلق المشروع نهائيًا.',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1')], closing: _closeWire(mine: true)),
          () => find.textContaining('بانتظار رد'))),
  _Line('page: the empty page\'s hint', (String w) => 'قسّم العمل إلى مراحل: لكل مرحلة عنوان وتفاصيل وتاريخ ومبلغ. لا تُسجّل المرحلة إلا بموافقة $w.',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[]), () => find.textContaining('قسّم العمل إلى مراحل'))),
  _Line('page: chip, my proposal waits on their approval', (String w) => 'بانتظار موافقة $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', state: 'proposed', mine: true, ask: _pAsk('add', mine: true))]),
          () => _chipText('m1'))),
  _Line('page: chip, my change waits on their approval', (String w) => 'تعديل بانتظار $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', ask: _pAsk('change', mine: true))]), () => _chipText('m1'))),
  _Line('page: chip, my «تم الإنجاز» waits on their confirmation', (String w) => 'بانتظار تأكيد $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', ask: _pAsk('done', mine: true))]), () => _chipText('m1'))),
  _Line('page: chip, my removal waits on their approval', (String w) => 'حذف بانتظار $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', ask: _pAsk('remove', mine: true))]), () => _chipText('m1'))),
  _Line('page: «proposed by» under a milestone, with when', (String w) => 'مقترحة من $w · الآن',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', state: 'proposed', ask: _pAsk('add'))]),
          () => _k('milestoneSub-m1'))),
  _Line('page: «proposed by» under a milestone, when unknown', (String w) => 'مقترحة من $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', state: 'proposed', ask: _pAsk('add'), created: '')]),
          () => _k('milestoneSub-m1'))),
  _Line('page: my change, the current one stands until they approve', (String w) => 'يبقى الحالي ساريًا حتى موافقة $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', ask: _pAsk('change', mine: true))]),
          () => find.textContaining('يبقى الحالي ساريًا حتى موافقة'))),
  _Line('page: their «تم الإنجاز» asks me to confirm', (String w) => 'من $w: هذه المرحلة اكتملت. هل تؤكد؟',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', ask: _pAsk('done'))]),
          () => find.textContaining('هذه المرحلة اكتملت'))),
  _Line('page: their removal asks me', (String w) => 'طلب حذف هذه المرحلة من $w',
      (WidgetTester t, String n) => _pageText(t, n, _pageOf(<Map<String, dynamic>>[_pm('m1', ask: _pAsk('remove'))]),
          () => find.textContaining('طلب حذف هذه المرحلة من'))),
  // ---- offrw N2: the rating boxes' titles (review_widgets.dart), through the real boxes. The chat's «قيّم …» button isolates the name (A1): the box it opens says it the same way.
  _Line('rating box: the customer\'s box names the contractor', (String w) => 'قيّم $w', (WidgetTester t, String n) async {
    await _pumpAlone(t, ReviewComposerSheet(contractorName: n, raterPhone: '', raterName: '', raterImageUrl: '', projectDate: ''));
    return _textAt(t, _k('rating-box-title'));
  }),
  _Line('rating box: the contractor\'s box names the customer (no name: «قيّم العميل», bare)',
      (String w) => w.isEmpty ? 'قيّم العميل' : 'قيّم $w', (WidgetTester t, String n) async {
    await _pumpAlone(t, CustomerReviewSheet(raterName: '', customerName: n));
    return _textAt(t, _k('rating-box-title'));
  }),
  _Line('rating box: the reply box names the rater (no name: «عميل», bare)',
      (String w) => 'ردك على تقييم ${w.isEmpty ? 'عميل' : w}', (WidgetTester t, String n) async {
    await _pumpAlone(t, ReviewReplySheet(review: RateModel(rateAdderPhone: _customer, date: '2026-12-01', rate: 4, raterName: n)));
    return _textAt(t, find.textContaining('ردك على تقييم'));
  }),
  // ---- offrw N2: the invite sheet's title and the moderator's offer page
  _Line('invite sheet: «دعوة … للتقديم»', (String w) => 'دعوة $w للتقديم', (WidgetTester t, String n) => _inviteTitle(t, n)),
  _Line('moderator offer page: «المقاول: …»', (String w) => 'المقاول: $w',
      (WidgetTester t, String n) => _moderatorLine(t, contractor: n, customer: 'خالد القحطاني', lead: 'المقاول: ')),
  _Line('moderator offer page: «العميل: …»', (String w) => 'العميل: $w',
      (WidgetTester t, String n) => _moderatorLine(t, contractor: 'مقاول التجربة', customer: n, lead: 'العميل: ')),
];


void main() {
  group('N1: a name is said as ONE isolate, trimmed, in all four sentences', () {
    for (final MapEntry<String, String Function(String)> b in _builders.entries) {
      test('${b.key}: a Latin name, an Arabic name, a name with spaces round it', () {
        for (final String name in <String>[_latin, _arabic]) {
          final String said = b.value(name);
          expect(_count(said, '$_fsi$name$_pdi'), 1, reason: '${b.key}: «$name» is said once, as one isolate: $said');
          expect(_count(said, _fsi), 1, reason: '${b.key}: one opening mark in all: $said');
          expect(_count(said, _pdi), 1, reason: '${b.key}: one closing mark in all: $said');
          expect(said.replaceFirst('$_fsi$name$_pdi', ''), isNot(contains(name)), reason: '${b.key}: the name is said nowhere else');
        }
        // Spaces round the name are trimmed BEFORE the isolate, in all four (the review's LOW-4): never a space inside the marks.
        final String spaced = b.value('  $_latin \n');
        expect(_count(spaced, '$_fsi$_latin$_pdi'), 1, reason: '${b.key}: trimmed, then isolated: $spaced');
        expect(spaced, isNot(contains('$_fsi ')), reason: '${b.key}: no space after the opening mark');
        expect(spaced, isNot(contains(' $_pdi')), reason: '${b.key}: no space before the closing mark');
        expect(spaced, b.value(_latin), reason: '${b.key}: «  name  » says what «name» says');
      });

      test('${b.key}: a name that is already isolated is isolated once more, never trimmed away (two nested pairs: a defect, so a caller hands the raw name)', () {
        const String once = '$_fsi$_latin$_pdi';
        final String said = b.value(once);
        expect(said.contains('$_fsi$once$_pdi'), isTrue, reason: '${b.key}: wrapped again: $said');
        expect(_count(said, _fsi), 2, reason: '${b.key}: two opening marks, the name\'s own and the sentence\'s: $said');
        expect(_count(said, _pdi), 2, reason: '${b.key}: two closing marks: $said');
      });
    }

    test('the four sentences keep every word round the name, byte for byte (a mark added, nothing else moved)', () {
      expect(hireConfirmLine(_offer('x'), opensChat: true), 'سيتم قبول عرض ${_fsi}x$_pdi بمبلغ 40,000 ريال، وفتح محادثة بينكما.');
      expect(hireConfirmLine(_offer('x'), opensChat: false), 'سيتم قبول عرض ${_fsi}x$_pdi بمبلغ 40,000 ريال.');
      expect(hireConfirmLine(_offer('x', price: 0), opensChat: true), 'سيتم قبول عرض ${_fsi}x$_pdi وفتح محادثة بينكما.');
      expect(hireConfirmLine(_offer('x', price: 0), opensChat: false), 'سيتم قبول عرض ${_fsi}x$_pdi.');
      expect(
          rejectConfirmLine('x'),
          'سيتم رفض عرض ${_fsi}x$_pdi وإبلاغه بذلك، ويُغلق العرض: لا يمكن للمقاول تعديله أو إرسال عرض آخر على مشروعك، '
          'ولا يمكنك دعوته إليه مرة أخرى. ويبقى مشروعك مفتوحًا لبقية العروض. هل تريد المتابعة؟');
      expect(closeSentLine('x'), 'تم إرسال طلب الإغلاق إلى ${_fsi}x$_pdi');
      expect(cancelProjectWarning('x'),
          'انتبه: قبلت عرض ${_fsi}x$_pdi. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.');
    });
  });

  group('N2 (denial): a name that is empty or blank gets NO isolate', () {
    for (final MapEntry<String, String Function(String)> b in _builders.entries) {
      test('${b.key}: an empty name and a blank one carry no pair of invisible marks round nothing', () {
        for (final String name in <String>['', ' ', ' \t\n ']) {
          final String said = b.value(name);
          expect(said, isNot(contains(_fsi)), reason: '${b.key}: «${name.length}» blank characters: no opening mark: $said');
          expect(said, isNot(contains(_pdi)), reason: '${b.key}: no closing mark: $said');
        }
      });
    }

    test('«المقاول» is cancelProjectWarning\'s word for a quote that names nobody, said bare', () {
      for (final String name in <String>['', ' ', '   ']) {
        expect(cancelProjectWarning(name),
            'انتبه: قبلت عرض المقاول. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.');
      }
    });
  });

  group('N3: where the name\'s full stop is DRAWN (the engine under flutter_test lays out right-to-left text as the phone does)', () {
    /// The box of the character at [index] in [text] laid out right to left on one line, as the sentence's dialog or toast does.
    TextBox boxAt(String text, int index) {
      final TextPainter painter = TextPainter(
        text: TextSpan(text: text, style: const TextStyle(fontSize: 14)),
        textDirection: TextDirection.rtl,
      )..layout(maxWidth: 10000);
      final List<TextBox> boxes = painter.getBoxesForSelection(TextSelection(baseOffset: index, extentOffset: index + 1));
      expect(boxes, hasLength(1), reason: 'one box for one character at $index of «$text»');
      return boxes.single;
    }

    for (final MapEntry<String, String Function(String)> b in _builders.entries) {
      test('${b.key}: isolated, the stop is drawn straight after the name\'s last letter; bare, it is drawn at the other end of the run', () {
        final String said = b.value(_latin);
        // Isolated: the stop is the name's last character, and the last letter ‹t› is the one before it.
        final int stop = said.indexOf('$_fsi$_latin$_pdi') + 1 + _latin.length - 1;
        expect(said[stop], '.', reason: 'the index is the name\'s own full stop: $said');
        final TextBox isolatedStop = boxAt(said, stop);
        final TextBox isolatedLetter = boxAt(said, stop - 1);
        expect(isolatedStop.left, closeTo(isolatedLetter.right, 0.01), reason: '${b.key}: the stop follows the letter it ends: $said');

        // CONTROL: the very same sentence with its marks taken out. The engine moves the stop to the wrong side of the Latin run, so the
        // assertion above is not vacuous (a probe that cannot fail proves nothing).
        final String bare = said.replaceAll(_fsi, '').replaceAll(_pdi, '');
        final int bareStop = bare.indexOf(_latin) + _latin.length - 1;
        expect(bare[bareStop], '.', reason: bare);
        final TextBox bareStopBox = boxAt(bare, bareStop);
        final TextBox bareLetter = boxAt(bare, bareStop - 1);
        expect(bareStopBox.left, lessThan(bareLetter.left), reason: '${b.key}: CONTROL, bare: the stop is left of the whole run: $bare');
      });
    }
  });

  group('N4 (offrw A1): every other sentence that says a person is held the same way: ONE isolate, trimmed, nothing for an empty name', () {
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

    for (final _Line line in _lines) {
      testWidgets('${line.id}: a Latin name, an Arabic name, spaces round it, an empty name and a blank one', (WidgetTester tester) async {
        for (final (String, String) c in _cases) {
          _holds(await line.draw(tester, c.$1), line.expected(c.$2), c.$1, line.id, times: line.times);
        }
      });
    }

    testWidgets('CONTROL: a request I asked says no name at all, so it carries no mark (nothing is isolated that is not a name)', (WidgetTester tester) async {
      final String heading = await _cardText(tester, _ask('add', mine: true), _latin, 'milestoneCardHeading-m1');
      expect(heading, 'طلب مرحلة جديدة');
      expect(<int>[_count(heading, _fsi), _count(heading, _pdi)], <int>[0, 0]);
    });

    testWidgets('a name that is already isolated is isolated once more by the new builders too, never trimmed away (two nested pairs: a defect, so a caller hands the raw name)', (WidgetTester tester) async {
      const String once = '$_fsi$_latin$_pdi';
      final String said = chatRateQuestion(once);
      expect(said, 'كيف كان تعاملك مع $_fsi$once$_pdi؟');
      expect(<int>[_count(said, _fsi), _count(said, _pdi)], <int>[2, 2]);
    });
  });

  group('N5 (offrw A1): where the completion card\'s full stop is DRAWN, through the real card', () {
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

    TextBox boxAt(String text, int index) {
      final TextPainter painter = TextPainter(
        text: TextSpan(text: text, style: const TextStyle(fontSize: 14)),
        textDirection: TextDirection.rtl,
      )..layout(maxWidth: 10000);
      final List<TextBox> boxes = painter.getBoxesForSelection(TextSelection(baseOffset: index, extentOffset: index + 1));
      expect(boxes, hasLength(1), reason: 'one box for one character at $index of «$text»');
      return boxes.single;
    }

    testWidgets('«أُلغي المشروع مع …»: the stop follows the name\'s last letter; the same sentence bare draws it at the other end (CONTROL)', (WidgetTester tester) async {
      final String said = await _cardLine(tester, _latin, status: 'closed', cancelledAt: _stamp);
      final int stop = said.indexOf('$_fsi$_latin$_pdi') + 1 + _latin.length - 1;
      expect(said[stop], '.', reason: 'the index is the name\'s own full stop: $said');
      expect(boxAt(said, stop).left, closeTo(boxAt(said, stop - 1).right, 0.01), reason: 'the stop follows the letter it ends: $said');
      // The sentence's OWN stop (after the name's closing mark) is the last character, and stands at the sentence's end, the left edge of the line.
      expect(said.endsWith('$_pdi.'), isTrue, reason: said);
      final String bare = said.replaceAll(_fsi, '').replaceAll(_pdi, '');
      final int bareStop = bare.indexOf(_latin) + _latin.length - 1;
      expect(bare[bareStop], '.', reason: bare);
      expect(boxAt(bare, bareStop).left, lessThan(boxAt(bare, bareStop - 1).left), reason: 'CONTROL, bare: the stop is left of the whole run: $bare');
    });
  });
}
