// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إلغاء المشروع» (owner, 9 Nov, items 14 and 16; 0390): the customer's other exit from a hired
// project, beside «تم إنجاز المشروع», asked in TWO steps (the owner, 18 Nov 2026): a warning in red
// naming the contractor whose offer was accepted, then «إلغاء المشروع نهائيًا؟». Once it lands the
// project is «ملغي», offers neither exit nor a reopen, and the review is offered where the store
// opens it. The contractor is offered no cancel. The old payment plan's door is drawn on no side:
// the milestones replace it (the owner, 18 Nov 2026).
//
// A-a (the owner, 19 Nov 2026, first-hand: «A-a»; phone/PLAN-audit-decisions.md, «1-yes 2 a»): the card's «تم إنجاز المشروع»
// sends the close request the contractor accepts, in the hire's chat (D10's hireChatId, else the pair's project chat opened then),
// and never finishes the project alone while they can answer; the card follows where the close stands — mine waiting («سحب
// الطلب»), theirs waiting («تأكيد الإغلاق», C-a's warning, the answer naming the close's revision; «فتح المحادثة») — and only a
// contractor who can no longer answer (left or suspended) lets it finish alone (D6), after its own warning. Part 2 (0491): the
// server refuses that finish while the contractor can answer (close_by_both): the card says so and reads the page again.
// E-a (the owner, 19 Nov 2026, first-hand: «E-a»): the page offers its owner «تعديل» and «أضف صورًا» only while no offer is
// accepted (ownerMayEdit); D4 refuses an edit after that `edit_hired`.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, +966552160052).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/milestones_api.dart' show MilestoneStore;
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/taken_down.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/widgets/milestones/milestone_chat_cards.dart' show closeAskWarning;
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee71';
const String _stamp = '2026-11-09T10:00:00.000Z';
const String _planDoor = 'مراحل المشروع والدفعات';

/// The first step's warning for `_hired()`'s contractor, word for word.
const String _warning =
    'انتبه: قبلت عرض \u2068مقاول\u2069. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.';

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async =>
      rows.isEmpty ? null : rows.first;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The review store: by account; what it says may be changed by the test as the server's answer moves.
class _Reviews implements ProjectReviews {
  bool mayWrite = false;
  final List<String> asked = <String>[];
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async {
    asked.add(project.apiId);
    return ReviewStanding(written: false, mayWrite: mayWrite);
  }
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

/// The cancel's door, counted; [refuse] is what it answers instead.
class _Writes implements RequestsWrites {
  _Writes({this.refuse});
  final ApiException? refuse;
  final List<String> cancelled = <String>[];
  @override
  Future<void> cancel(AskedService request) async {
    if (refuse != null) throw refuse!;
    cancelled.add(request.apiId);
  }
  /// D6, the one-sided finish (A-a: the card's state 4 alone); [refuseComplete] is what it answers instead.
  final List<String> completed = <String>[];
  ApiException? refuseComplete;
  @override
  Future<void> complete(AskedService request, {required String completedAt, String? title}) async {
    if (refuseComplete != null) throw refuseComplete!;
    completed.add(request.apiId);
  }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// D10 after a refusal: the project as the server holds it, counted.
class _Mine implements RequestsOwnerReads {
  _Mine(this.detail);
  final AskedService? detail;
  int reads = 0;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    reads++;
    return detail;
  }
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A-a: the hire's chat, where the project's close is asked.
const String _chat = '01a0c1d2-0000-7000-8000-0000000c4a71';

/// The hire's page as its chat answers it (core's threadMilestones): one milestone agreed and not done, «التبليط», so C1's and
/// C-a's warnings name it.
ProjectMilestones _hirePage({Map<String, dynamic>? closing, bool otherGone = false, String hire = 'hired'}) =>
    ProjectMilestones.tryParse(<String, dynamic>{
      'requestId': _p1, 'role': 'customer', 'hire': hire, 'otherGone': otherGone, 'closing': closing, 'canReview': false,
      'milestones': <Map<String, dynamic>>[
        <String, dynamic>{
          'id': 'm-1', 'title': 'التبليط', 'details': '', 'startsOn': '2026-11-20', 'endsOn': '2026-11-30', 'amount': 5000,
          'state': 'active', 'mine': false, 'fromOffer': true, 'createdAt': '2026-11-19T08:00:00.000Z', 'ask': null,
        },
      ],
    })!;

/// A close waiting: the customer's own ([mine]) or the contractor's, at its third revision.
Map<String, dynamic> _close({required bool mine}) => <String, dynamic>{
      'id': 'k-close', 'kind': 'close', 'mine': mine, 'askedAt': '2026-11-19T09:00:00.000Z', 'change': null, 'revision': 3,
    };

/// The hire's milestones: its page, read from [now] (moved by the test as the server's would), and the close's three steps, each
/// recorded in order.
class _Plans implements MilestoneStore {
  _Plans(this.now);
  ProjectMilestones now;
  final List<String> calls = <String>[];
  ApiException? refusePage;
  ApiException? refuseClose;
  ProjectMilestones? afterRefusal;
  @override
  Future<ProjectMilestones> page(String chatId) async {
    calls.add('page $chatId');
    if (refusePage != null) throw refusePage!;
    return now;
  }

  @override
  Future<ProjectMilestones> askClose(String chatId) async {
    calls.add('close $chatId');
    if (refuseClose != null) {
      if (afterRefusal != null) now = afterRefusal!;
      throw refuseClose!;
    }
    return now = _hirePage(closing: _close(mine: true));
  }

  @override
  Future<ProjectMilestones> withdraw(String askId) async {
    calls.add('withdraw $askId');
    return now = _hirePage();
  }

  @override
  Future<ProjectMilestones> answer(String askId, {required bool accept, String reason = '', int? revision}) async {
    calls.add('answer $askId ${accept ? 'yes' : 'no'} r$revision');
    return now = _hirePage(hire: 'done');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// J2: the pair's project chat opened (or found), recorded; [refuse] is what it answers instead.
class _Chats implements ChatStore {
  _Chats({this.refuse});
  final ApiException? refuse;
  final List<String> opened = <String>[];
  @override
  bool canOpen(ChatParty other) => true;
  @override
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) async {
    opened.add('${other.accountId} about $requestId');
    if (refuse != null) throw refuse!;
    return const ChatOpened(chatId: _chat, otherKey: 'c-1');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Cubit extends UsersCubit {
  _Cubit(_Quotes quotes, _Reviews reviews, _Writes writes, _Mine mine, {required bool customer}) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = reviews;
    requestsWrites = writes;
    requestsOwner = mine;
    currentUserModel = UserModel(
      name: customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: customer ? _customer : _contractor, stars: '0',
      wasCustomer: customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => currentUserModel?.phone ?? '';
}

AskedService _project(String status, {String cancelledAt = '', bool takenDown = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': false, 'services': <String>['سباكة'], 'cancelledAt': cancelledAt, 'takenDown': takenDown,
    });

ServiceApplication _hired({num price = 40000}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': 'approved',
      'message': 'عرض', 'price': price, 'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

/// The project page reads D2 on open; this one answers as a read that carries no cancelledAt does (a
/// stranger's, or an older server's): «مغلق» alone.
class _PageCubit extends _Cubit {
  _PageCubit() : super(_Quotes(const <ServiceApplication>[]), _Reviews(), _Writes(), _Mine(null), customer: true);
  final List<String> loaded = <String>[];
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    loaded.add(apiId);
    return _project('closed');
  }
}

Future<void> _pump(WidgetTester tester, UsersCubit cubit, AskedService project,
    {MilestoneStore? milestones, ChatStore? chats, Listenable? readsAgain}) async {
  tester.view.physicalSize = const Size(400, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(store: chats),
            child: Scaffold(
              body: SingleChildScrollView(
                child: ApplicationsSection(askedService: project, milestones: milestones, readsAgain: readsAgain),
              ),
            ),
          ),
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

Future<void> _tap(WidgetTester tester, String text) async {
  await tester.ensureVisible(find.text(text));
  await tester.tap(find.text(text));
  await _settle(tester);
}

Finder _snack(String text) => find.descendant(of: find.byType(SnackBar), matching: find.text(text));

/// A-a: the card's line under its heading, as drawn.
String _line(WidgetTester tester) => tester.widget<Text>(find.byKey(const ValueKey<String>('hireCloseLine'))).data!;

Finder _key(String key) => find.byKey(ValueKey<String>(key));

Future<void> _tapKey(WidgetTester tester, String key) async {
  await tester.ensureVisible(_key(key));
  await tester.tap(_key(key));
  await _settle(tester);
}

/// The top toast's four seconds, waited out before the test ends (its timer would outlive the tree).
Future<void> _toastGone(WidgetTester tester) => tester.pump(const Duration(seconds: 5));

/// The card's close buttons, counted in one order: asked, taken back, confirmed, the chat, finished alone.
List<int> _closeButtons() => <String>['hireCloseAsk', 'hireCloseWithdraw', 'hireCloseAccept', 'hireCloseChat', 'hireFinishAlone']
    .map((String k) => _key(k).evaluate().length)
    .toList();

/// «إلغاء المشروع», then yes at both steps.
Future<void> _cancelBothSteps(WidgetTester tester) async {
  await _tap(tester, kCancelProjectButton);
  await _tap(tester, kCancelProjectContinue);
  await _tap(tester, kCancelProjectConfirm);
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

  testWidgets('UNDER WAY: «إلغاء المشروع» beside «تم إنجاز المشروع», asked in two steps — a red warning naming the contractor, '
      'then the last word; «تراجع» at either sends nothing; «نعم، ألغِ المشروع» sends the cancel, says «تم إلغاء المشروع», and '
      'the card then offers neither exit — and the review the store now opens', (WidgetTester tester) async {
    final _Reviews reviews = _Reviews();
    final _Writes writes = _Writes();
    final AskedService project = _project('inProgress');
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), reviews, writes, _Mine(null), customer: true), project);
    expect(find.text('تم إنجاز المشروع'), findsOneWidget);
    expect(find.text(kCancelProjectButton), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing, reason: 'CONTROL: the store opens no review while the hire is live');
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired: the milestones replace it (owner, 18 Nov)');
    // The offer's «معاينة» icon (design C, 17 Nov 2026): with no visit yet it proposes the first; the visit's card is drawn once
    // one is in play.
    expect(find.text('معاينة'), findsOneWidget, reason: 'CONTROL: a visit may be arranged while the project is under way');

    // Step 1: the warning, in red, names the contractor whose offer was accepted; the rating note under it.
    await _tap(tester, kCancelProjectButton);
    expect(find.text('إلغاء المشروع؟'), findsOneWidget);
    expect(find.text(_warning), findsOneWidget);
    final Text warning = tester.widget<Text>(find.byKey(const ValueKey<String>('cancelProjectBody-1')));
    expect(<Object?>[warning.data, warning.style?.color], <Object?>[_warning, Colors.red.shade700], reason: 'the warning is red');
    expect(find.text('يمكن لكلٍّ منكما تقييم الآخر بعد الإلغاء.'), findsOneWidget);
    expect(<int>[find.text('متابعة الإلغاء').evaluate().length, find.text('تراجع').evaluate().length], <int>[1, 1]);
    expect(find.text('إلغاء المشروع نهائيًا؟'), findsNothing, reason: 'the last word comes second');
    await _tap(tester, kCancelProjectBack);
    expect(find.text('إلغاء المشروع نهائيًا؟'), findsNothing, reason: '«تراجع» at the first step went on to the second');
    expect(writes.cancelled, isEmpty, reason: '«تراجع» at the first step sent the cancel');

    // Step 2: «إلغاء المشروع نهائيًا؟ لا يمكن التراجع عن هذا.»; «تراجع» there sends nothing either.
    await _tap(tester, kCancelProjectButton);
    await _tap(tester, 'متابعة الإلغاء');
    expect(<int>[find.text('إلغاء المشروع؟').evaluate().length, find.text(_warning).evaluate().length], <int>[0, 0],
        reason: 'the first step closed');
    expect(find.text('إلغاء المشروع نهائيًا؟'), findsOneWidget);
    expect(find.text('لا يمكن التراجع عن هذا.'), findsOneWidget);
    expect(<int>[find.text('نعم، ألغِ المشروع').evaluate().length, find.text('تراجع').evaluate().length], <int>[1, 1]);
    await _tap(tester, kCancelProjectBack);
    expect(writes.cancelled, isEmpty, reason: '«تراجع» at the last step sent the cancel');
    expect(project.isCancelled, isFalse);

    // The server's answer moves with the cancel: the hire has ended, so the review may be written (0389).
    reviews.mayWrite = true;
    await _cancelBothSteps(tester);
    expect(writes.cancelled, <String>[_p1]);
    expect(<Object>[project.isCancelled, project.statusLabel], <Object>[true, 'ملغي']);
    expect(_snack(kCancelProjectDone), findsOneWidget);
    expect(find.text('تم إنجاز المشروع'), findsNothing, reason: 'a cancelled project offered the completion');
    expect(find.text(kCancelProjectButton), findsNothing, reason: 'a cancelled project offered the cancel again');
    expect(reviews.asked, <String>[_p1, _p1], reason: 'the store was not asked again after the cancel');
    expect(find.text('قيّم المقاول'), findsOneWidget, reason: 'both sides rate a cancelled project (owner, 9 Nov)');
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'a visit offered on a cancelled project');
    expect(find.text('معاينة'), findsNothing, reason: 'a visit offered on a cancelled project');
  });

  testWidgets('A REFUSED CANCEL is said by its reason, else in the cancel\'s own words; nothing moves, and the project is read '
      'again', (WidgetTester tester) async {
    final _Mine mine = _Mine(null);
    final AskedService project = _project('inProgress');
    await _pump(
        tester,
        _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(),
            _Writes(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_cancellable'})), mine,
            customer: true),
        project);
    // A-a (owner 19 Nov): the card asks D10 once on opening, for the chat the project's close is asked in.
    expect(mine.reads, 1, reason: 'the opening read of the hire\'s chat');
    await _cancelBothSteps(tester);
    expect(_snack('لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن'), findsOneWidget);
    expect(<Object>[project.status, project.isCancelled], <Object>[AskedServiceStatus.inProgress, false]);
    expect(find.text(kCancelProjectButton), findsOneWidget);
    expect(mine.reads, 2, reason: 'the page\'s copy may be the stale one: it is read again');

    await _pump(
        tester,
        _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(refuse: const ApiException(500, 'teapot')), _Mine(null),
            customer: true),
        _project('inProgress'));
    await _cancelBothSteps(tester);
    expect(_snack(kCancelProjectFailed), findsOneWidget);
  });

  testWidgets('CANCELLED (closed with its stamp): neither exit; the card says it was cancelled, and offers the review when the '
      'store opens it', (WidgetTester tester) async {
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: true),
        _project('closed', cancelledAt: _stamp));
    expect(<Finder>[find.text('تم إنجاز المشروع'), find.text(kCancelProjectButton), find.text('قيّم المقاول')]
        .map((Finder f) => f.evaluate().length), <int>[0, 0, 0]);
    expect(find.text(kCancelProjectDone), findsOneWidget, reason: 'the card\'s heading');
    expect(find.text('أُلغي المشروع مع \u2068مقاول\u2069.'), findsOneWidget);
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'a visit offered on a cancelled project');
    expect(find.text('معاينة'), findsNothing, reason: 'a visit offered on a cancelled project');

    final _Reviews open = _Reviews()..mayWrite = true;
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), open, _Writes(), _Mine(null), customer: true),
        _project('closed', cancelledAt: _stamp));
    expect(find.text('قيّم المقاول'), findsOneWidget);
    expect(find.textContaining('كيف كان أداء \u2068مقاول\u2069؟'), findsOneWidget);
  });

  testWidgets('NO CANCEL where there is nothing to cancel: a completed project; and never on the contractor\'s side',
      (WidgetTester tester) async {
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: true),
        _project('completed'));
    expect(find.text('اكتمل المشروع'), findsOneWidget, reason: 'CONTROL: the completion card is drawn');
    expect(find.text(kCancelProjectButton), findsNothing);
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired, on a finished project too');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'a visit offered on a finished project');
    expect(find.text('معاينة'), findsNothing, reason: 'a visit offered on a finished project');

    userPhone = _contractor;
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: false),
        _project('inProgress'));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'CONTROL: the contractor\'s own view is drawn');
    expect(find.text(kCancelProjectButton), findsNothing);
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired, on the hired contractor\'s side too');
    // W5 (the owner, 7 Dec 2026): with no visit yet, the door to propose one is a button at the top of «مسار عرضك», and no step holds a card.
    expect(find.byType(SiteVisitProposeButton), findsOneWidget, reason: 'CONTROL: the hired contractor may arrange a visit');

    // The same project once the customer cancelled it, read with no cancelledAt (an older server's D2): «مغلق» alone.
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: false),
        _project('closed'));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'CONTROL: still the contractor\'s own view');
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'the contractor was offered a visit on a cancelled project');
    expect(find.byType(SiteVisitProposeButton), findsNothing, reason: 'the contractor was offered a visit on a cancelled project');
  });

  testWidgets('«ملغي» on the badge and on the card of «طلباتي», and no reopening a cancelled project (the «إجراءات» menu of '
      '«مشاريعي» asks [ownerMayToggleOpen]; the project page has no such button since 17 Nov 2026); one merely closed '
      'still says «مغلق» and reopens',
      (WidgetTester tester) async {
    final UsersCubit cubit = _Cubit(_Quotes(const <ServiceApplication>[]), _Reviews(), _Writes(), _Mine(null), customer: true);
    Future<void> show(AskedService project) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: BlocProvider<UsersCubit>.value(
              value: cubit,
              child: Scaffold(
                body: SingleChildScrollView(
                  child: Column(children: <Widget>[
                    AskedServiceStatusBadge(status: project.status, label: project.statusLabel),
                    ProjectCard(askedService: project, onTap: () {}),
                  ]),
                ),
              ),
            ),
          ),
        ));
    await show(_project('closed', cancelledAt: _stamp));
    expect(find.text('ملغي'), findsNWidgets(2), reason: 'the badge and the card');
    expect(find.text('مغلق'), findsNothing);
    expect(ownerMayToggleOpen(_project('closed', cancelledAt: _stamp)), isFalse, reason: 'a cancelled project reopened');
    await show(_project('closed'));
    expect(find.text('مغلق'), findsNWidgets(2));
    expect(find.text('ملغي'), findsNothing);
    expect(ownerMayToggleOpen(_project('closed')), isTrue, reason: 'CONTROL: a closed project still reopens');
  });

  testWidgets('THE PROJECT PAGE heads the customer\'s own cancelled project «ملغي» from the row it holds, with no D2 read; one merely '
      'closed says «مغلق»', (WidgetTester tester) async {
    Future<_PageCubit> open(AskedService project) async {
      final _PageCubit cubit = _PageCubit();
      tester.view.physicalSize = const Size(400, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: cubit,
              child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: FullAskedServcePoge(askedService: project)),
            ),
          ),
        ),
      ));
      await _settle(tester);
      return cubit;
    }

    final _PageCubit cubit = await open(_project('closed', cancelledAt: _stamp));
    // The poster's own row is whole, so the page no longer reads D2 for it (the rating that read fetched is
    // gone from this page, owner 10 Nov): D2's «مغلق» can never win over the row's own cancel.
    expect(cubit.loaded, isEmpty, reason: 'the poster\'s own row is not read again');
    expect(find.text('ملغي'), findsOneWidget);
    expect(find.text('مغلق'), findsNothing);
    await open(_project('closed'));
    expect(find.text('مغلق'), findsOneWidget, reason: 'CONTROL: a closed project is still «مغلق»');
    expect(find.text('ملغي'), findsNothing);
  });

  testWidgets('APP-EDIT-GATE (0511; E-a, owner 19 Nov 2026): the project page offers its owner «عدّل وأعد الإرسال» ONLY on a project a '
      'moderator refused or took down, and never one that is hired; it draws no «أضف صورًا» card at all (nobody edits a posted project: the '
      'hint is in the post form); «حذف» is drawn on every one but the project under way, which the server refuses to delete (the owner, '
      '22 Nov 2026, «4-fix it»)', (WidgetTester tester) async {
    Future<void> open(AskedService project) async {
      tester.view.physicalSize = const Size(400, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: _PageCubit(),
              child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: FullAskedServcePoge(askedService: project)),
            ),
          ),
        ),
      ));
      await _settle(tester);
    }

    final Map<String, (AskedService, bool)> states = <String, (AskedService, bool)>{
      'open': (_project('open'), false),
      'closed by hand': (_project('closed'), false),
      'waiting for review': (_project('pending'), false),
      'refused': (_project('rejected'), true),
      'in progress': (_project('inProgress'), false),
      'completed': (_project('completed'), false),
      'cancelled': (_project('closed', cancelledAt: _stamp), false),
      // A report's takedown that still stands (M14): replaceable like a refusal, unless it is hired.
      'taken down': (_project('open', takenDown: true), true),
      'taken down and in progress': (_project('inProgress', takenDown: true), false),
    };
    for (final MapEntry<String, (AskedService, bool)> e in states.entries) {
      final (AskedService project, bool mayEdit) = e.value;
      await open(project);
      expect(find.byTooltip(kEditAndResendLabel), mayEdit ? findsOneWidget : findsNothing, reason: '${e.key}: the top bar\'s edit');
      expect(find.byTooltip('تعديل'), findsNothing, reason: '${e.key}: the old name of the edit is gone');
      expect(find.text('أضف صورًا'), findsNothing, reason: '${e.key}: the «أضف صورًا» card is gone, its hint is in the post form');
      // A project a report's takedown hid is READ-ONLY (0511, L3): its takedown line, no offers door, no hire card, no «حذف» — and only the edit.
      expect(find.byTooltip('حذف'), (e.key.endsWith('in progress') || project.takenDown) ? findsNothing : findsOneWidget,
          reason: '${e.key}: the top bar\'s «حذف»');
      expect(find.byType(TakenDownPill), project.takenDown ? findsOneWidget : findsNothing, reason: '${e.key}: the takedown line');
      if (e.key == 'open') {
        expect(find.byKey(const ValueKey<String>('projectAllOffers'), skipOffstage: false), findsOneWidget, reason: 'CONTROL: a live project draws its offers door, so the absence below measures something');
      }
      if (project.takenDown) {
        expect(find.byKey(const ValueKey<String>('projectAllOffers'), skipOffstage: false), findsNothing, reason: '${e.key}: a hidden project has no offers door');
        expect(find.byKey(const ValueKey<String>('projectAcceptedOffer'), skipOffstage: false), findsNothing);
      }
      expect(find.byTooltip('رجوع'), findsOneWidget, reason: '${e.key}: CONTROL, the top bar is drawn');
    }
  });

  testWidgets('APP-FAIL-TIMEOUT (0511): a save that timed out and was READ to have gone through — the project page says «تم الإرسال» (not the save\'s own line) '
      'and opens the NEW project in its own place, so Back leads to the list and not to a project that answers «not found»', (WidgetTester tester) async {
    final AskedService old = _project('rejected');
    final AskedService made = AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000bb09', 'customerPhone': _customer, 'date': '2026-11-23T12:00:00.000Z',
      'serviceDetails': 'مشروع جديد أُرسل بعد انقطاع الرد', 'status': 'pending', 'isOpen': false, 'services': <String>['سباكة'],
    });
    tester.view.physicalSize = const Size(400, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _PageCubit cubit = _PageCubit()
      ..lastReplacement = made
      ..lastReplacementRecovered = true;
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(
            value: cubit,
            child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: FullAskedServcePoge(askedService: old)),
          ),
        ),
      ),
    ));
    await _settle(tester);
    expect((tester.widget(find.byType(FullAskedServcePoge)) as FullAskedServcePoge).askedService.apiId, old.apiId, reason: 'CONTROL: the old project is open');
    await tester.tap(find.byTooltip(kEditAndResendLabel));
    await _settle(tester);
    // The form closes answering true, as RequestFormPage does once its (recovered) write is a success.
    tester.state<NavigatorState>(find.byType(Navigator).first).pop(true);
    await _settle(tester);
    expect(find.text(kReplaceSentLine), findsOneWidget, reason: 'said once, in the words of a send that was read');
    expect(find.text(kEditResubmittedLine), findsNothing, reason: 'not the save\'s own line');
    expect((tester.widget(find.byType(FullAskedServcePoge)) as FullAskedServcePoge).askedService.apiId, made.apiId, reason: 'the NEW project is open');
    expect(find.text('مشروع جديد أُرسل بعد انقطاع الرد'), findsWidgets);
    await _toastGone(tester);
  });

  testWidgets('THE HIRE\'S CARD on the project page sits right under its status, above the poster and every specification (the '
      'owner, 22 Nov 2026, «4-fix it»: it was the last thing on the page), for its customer; a contractor\'s page draws none',
      (WidgetTester tester) async {
    Future<void> open(UsersCubit cubit, AskedService project) async {
      tester.view.physicalSize = const Size(400, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: cubit,
              child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: FullAskedServcePoge(askedService: project)),
            ),
          ),
        ),
      ));
      await _settle(tester);
    }

    final UsersCubit customer =
        _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: true);
    await open(customer, _project('inProgress'));
    final Finder card = find.text('إنجاز المشروع');
    expect(card, findsOneWidget, reason: 'CONTROL: the hire\'s card is drawn');
    expect(find.text(kCancelProjectButton), findsOneWidget);
    final double top = tester.getTopLeft(card).dy;
    for (final String below in <String>['وصف المشروع', 'ترميم مطبخ']) {
      expect(top, lessThan(tester.getTopLeft(find.text(below).first).dy), reason: 'above «$below»');
    }
    expect(top, lessThan(tester.view.physicalSize.height / 2), reason: 'within the first half of a tall screen');
    expect(find.byTooltip('حذف'), findsNothing, reason: 'no «حذف» while the work is under way');

    userPhone = _contractor;
    final UsersCubit contractor =
        _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: false);
    await open(contractor, _project('inProgress'));
    expect(find.text('إنجاز المشروع'), findsNothing, reason: 'the hire\'s card is the customer\'s');
    expect(find.text(kCancelProjectButton), findsNothing);
  });

  testWidgets('A SAVED EDIT\'S WORD on the project page: «أُعيد إرسال طلبك للمراجعة», always (0511: the only edit is a refused or taken-down '
      'project\'s, which makes a NEW project for the moderators; the owner, 22 Nov 2026, item 7)', (WidgetTester tester) async {
    expect(<String>[for (final AskedServiceStatus s in AskedServiceStatus.values) '${s.name} ${editSavedLine(s)}'], <String>[
      for (final AskedServiceStatus s in AskedServiceStatus.values) '${s.name} أُعيد إرسال طلبك للمراجعة',
    ]);
    for (final (String status, String said, String not) in <(String, String, String)>[
      ('rejected', 'أُعيد إرسال طلبك للمراجعة', 'تم تعديل الطلب'),
    ]) {
      final AskedService project = _project(status);
      tester.view.physicalSize = const Size(400, 2400);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: _PageCubit(),
              child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: FullAskedServcePoge(askedService: project)),
            ),
          ),
        ),
      ));
      await _settle(tester);
      await tester.tap(find.byTooltip(kEditAndResendLabel));
      await _settle(tester);
      // The form saved: it closes answering true, as RequestFormPage does once its write lands.
      final NavigatorState nav = tester.state<NavigatorState>(find.byType(Navigator).first);
      expect(nav.canPop(), isTrue, reason: '$status: CONTROL, the form opened over the page');
      // The page's read again may land first, the refused project now waiting for review: the word is the one the form
      // was opened on.
      if (status == 'rejected') project.status = AskedServiceStatus.pending;
      nav.pop(true);
      await _settle(tester);
      expect(find.text(said), findsOneWidget, reason: status);
      expect(find.text(not), findsNothing, reason: status);
      await _toastGone(tester);
    }
  });

  test('THE WARNING names the contractor, trimmed, and «المقاول» for a quote that names nobody', () {
    expect(cancelProjectWarning('  خالد  '),
        'انتبه: قبلت عرض \u2068خالد\u2069. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.');
    expect(cancelProjectWarning(' '), startsWith('انتبه: قبلت عرض المقاول. '));
  });

  group('A-a: «تم إنجاز المشروع» sends the close request the contractor accepts', () {
    UsersCubit cubit(_Writes writes, _Mine mine) =>
        _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), writes, mine, customer: true);
    const String nothingAsked = 'عندما ينتهي \u2068مقاول\u2069 من العمل، اضغط «تم إنجاز المشروع» ليصله طلب الإغلاق. '
        'يُغلق المشروع بعد موافقته ويُضاف إلى أعماله المنجزة.';

    testWidgets('NOTHING ASKED YET: D10 is asked once on opening for the hire\'s chat (taken though the state did not move) and '
        'its page read; the button reads the page again, warns with C1\'s line, asks the close there, says so at the top, and '
        'the card shows it waiting on the contractor — never D6; «تراجع» asks nothing', (WidgetTester tester) async {
      final _Writes writes = _Writes();
      final _Mine mine = _Mine(_project('inProgress')..hireChatId = _chat);
      final _Plans plans = _Plans(_hirePage());
      final AskedService project = _project('inProgress');
      await _pump(tester, cubit(writes, mine), project, milestones: plans);
      expect(<Object>[mine.reads, project.hireChatId], <Object>[1, _chat]);
      expect(plans.calls, <String>['page $_chat']);
      expect(_line(tester), nothingAsked);
      expect(_closeButtons(), <int>[1, 0, 0, 0, 0]);
      expect(find.text('تم إنجاز المشروع'), findsOneWidget);
      expect(find.text(kCancelProjectButton), findsOneWidget, reason: 'the other exit stays');

      await _tapKey(tester, 'hireCloseAsk');
      expect(find.text('إرسال طلب إغلاق المشروع؟'), findsOneWidget);
      expect(find.text(closeAskWarning(_hirePage(), otherName: 'مقاول')), findsNothing,
          reason: 'E8: the page knows the agreed price, so the warning is not the one without it');
      expect(
          find.text('انتبه: بعد موافقة \u2068مقاول\u2069 يُغلق المشروع نهائيًا، ولا يمكن التراجع. ما زالت مرحلة «التبليط» لم تكتمل. '
              '35,000 ريال من السعر المتفق عليه خارج المراحل.'),
          findsOneWidget,
          reason: 'C1 names the milestone not done; E8: the hired offer of 40,000 against the 5,000 in milestones');
      await _tapKey(tester, 'milestoneConfirmNo');
      expect(plans.calls, <String>['page $_chat', 'page $_chat'], reason: 'read again before the warning; «تراجع» asked nothing');

      await _tapKey(tester, 'hireCloseAsk');
      await _tapKey(tester, 'milestoneConfirmYes');
      expect(plans.calls, <String>['page $_chat', 'page $_chat', 'page $_chat', 'close $_chat']);
      expect(find.text('تم إرسال طلب الإغلاق إلى \u2068مقاول\u2069'), findsOneWidget);
      expect(_line(tester), 'طلبت إغلاق المشروع، وهو بانتظار رد \u2068مقاول\u2069');
      expect(_closeButtons(), <int>[0, 1, 0, 0, 0]);
      expect(writes.completed, isEmpty, reason: 'never finished alone while the contractor can answer');
      expect(project.status, AskedServiceStatus.inProgress, reason: 'it closes when they accept');
      await _toastGone(tester);
    });

    testWidgets('E8, AN OFFER WITH NO PRICE (0, «يحتاج معاينة»): neither close question weighs the milestones against a price',
        (WidgetTester tester) async {
      final _Plans plans = _Plans(_hirePage());
      await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired(price: 0)]), _Reviews(), _Writes(), _Mine(null), customer: true),
          _project('inProgress')..hireChatId = _chat,
          milestones: plans);
      await _tapKey(tester, 'hireCloseAsk');
      expect(find.text('انتبه: بعد موافقة \u2068مقاول\u2069 يُغلق المشروع نهائيًا، ولا يمكن التراجع. ما زالت مرحلة «التبليط» لم تكتمل.'),
          findsOneWidget,
          reason: 'no price: no «تتجاوز السعر المتفق عليه» against a 0');
      expect(find.textContaining('السعر المتفق عليه'), findsNothing);
      await _tapKey(tester, 'milestoneConfirmNo');
    });

    testWidgets('E8, AN OFFER WITH NO PRICE, their close waiting: «تأكيد الإغلاق» weighs nothing either', (WidgetTester tester) async {
      await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired(price: 0)]), _Reviews(), _Writes(), _Mine(null), customer: true),
          _project('inProgress')..hireChatId = _chat,
          milestones: _Plans(_hirePage(closing: _close(mine: false))));
      await _tapKey(tester, 'hireCloseAccept');
      expect(find.text('إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مرحلة «التبليط» لم تكتمل.'), findsOneWidget);
      expect(find.textContaining('السعر المتفق عليه'), findsNothing);
      await _tapKey(tester, 'milestoneConfirmNo');
    });

    testWidgets('MY CLOSE WAITING: the card says so, offers «سحب الطلب» and no second ask; taken back, the button is back',
        (WidgetTester tester) async {
      final _Mine mine = _Mine(null);
      final _Plans plans = _Plans(_hirePage(closing: _close(mine: true)));
      await _pump(tester, cubit(_Writes(), mine), _project('inProgress')..hireChatId = _chat, milestones: plans);
      expect(mine.reads, 0, reason: 'the page\'s copy names the hire\'s chat already');
      expect(_line(tester), 'طلبت إغلاق المشروع، وهو بانتظار رد \u2068مقاول\u2069');
      expect(_closeButtons(), <int>[0, 1, 0, 0, 0]);
      expect(find.text(kCancelProjectButton), findsOneWidget);

      await _tapKey(tester, 'hireCloseWithdraw');
      expect(plans.calls, <String>['page $_chat', 'withdraw k-close']);
      expect(find.text('تم سحب طلب الإغلاق'), findsOneWidget);
      expect(_line(tester), nothingAsked);
      expect(_closeButtons(), <int>[1, 0, 0, 0, 0]);
      await _toastGone(tester);
    });

    testWidgets('THEIR CLOSE WAITING: «طلب مقاول إغلاق المشروع» with «تأكيد الإغلاق» and «فتح المحادثة»; the confirm reads the page '
        'first, warns with C-a\'s line, and answers the close at the revision read; then the project is completed — not by D6; '
        '«تراجع» answers nothing', (WidgetTester tester) async {
      final _Writes writes = _Writes();
      final _Plans plans = _Plans(_hirePage(closing: _close(mine: false)));
      final AskedService project = _project('inProgress')..hireChatId = _chat;
      await _pump(tester, cubit(writes, _Mine(null)), project, milestones: plans);
      expect(_line(tester), 'طلب \u2068مقاول\u2069 إغلاق المشروع');
      expect(_closeButtons(), <int>[0, 0, 1, 1, 0]);
      expect(find.text('فتح المحادثة'), findsOneWidget);
      expect(find.text(kCancelProjectButton), findsOneWidget);

      await _tapKey(tester, 'hireCloseAccept');
      expect(
          find.text('إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مرحلة «التبليط» لم تكتمل. '
              '35,000 ريال من السعر المتفق عليه خارج المراحل.'),
          findsOneWidget,
          reason: 'C-a names the milestone not done; E8: the hired offer of 40,000 against the 5,000 in milestones');
      await _tapKey(tester, 'milestoneConfirmNo');
      expect(plans.calls, <String>['page $_chat', 'page $_chat'], reason: 'read first; «تراجع» answered nothing');

      await _tapKey(tester, 'hireCloseAccept');
      await _tapKey(tester, 'milestoneConfirmYes');
      expect(plans.calls, <String>['page $_chat', 'page $_chat', 'page $_chat', 'answer k-close yes r3']);
      expect(<Object>[project.isCompleted, project.statusLabel], <Object>[true, 'مكتمل']);
      expect(find.text('اكتمل المشروع'), findsOneWidget);
      expect(_closeButtons(), <int>[0, 0, 0, 0, 0]);
      expect(find.text(kCancelProjectButton), findsNothing);
      expect(writes.completed, isEmpty, reason: 'the close the contractor asked completes it, not D6');
    });

    testWidgets('A CONTRACTOR WHO CAN NO LONGER ANSWER (left or suspended, a close waiting on them included): the button '
        'finishes the project alone after its own warning (D6) and asks them nothing; «ليس بعد» sends nothing',
        (WidgetTester tester) async {
      final _Writes writes = _Writes();
      final _Plans plans = _Plans(_hirePage(otherGone: true, closing: _close(mine: true)));
      final AskedService project = _project('inProgress')..hireChatId = _chat;
      await _pump(tester, cubit(writes, _Mine(null)), project, milestones: plans);
      expect(_line(tester), 'عندما ينتهي \u2068مقاول\u2069 من العمل، أكد الإنجاز هنا ليُضاف إلى أعماله المنجزة.');
      expect(_closeButtons(), <int>[0, 0, 0, 0, 1]);

      await _tapKey(tester, 'hireFinishAlone');
      expect(find.text(kFinishAloneWarning), findsOneWidget);
      await _tap(tester, 'ليس بعد');
      expect(writes.completed, isEmpty);

      await _tapKey(tester, 'hireFinishAlone');
      await _tap(tester, 'نعم، اكتمل');
      expect(writes.completed, <String>[_p1]);
      expect(plans.calls, <String>['page $_chat'], reason: 'nothing is asked of a contractor who is gone');
      expect(<Object>[project.isCompleted, find.text('اكتمل المشروع').evaluate().length], <Object>[true, 1]);
    });

    testWidgets('NO CHAT ABOUT THE PROJECT YET: the tap opens the pair\'s project chat, reads its page there and asks the close; '
        'a contractor whose account is gone (J2\'s 404 naming no field) is finished alone after its warning; a block is said as '
        'a block; a project J2 does not hold (404 naming requestId) is not taken for a contractor gone', (WidgetTester tester) async {
      final _Plans plans = _Plans(_hirePage());
      final _Chats chats = _Chats();
      final AskedService project = _project('inProgress');
      await _pump(tester, cubit(_Writes(), _Mine(_project('inProgress'))), project, milestones: plans, chats: chats);
      expect(plans.calls, isEmpty, reason: 'no chat named: no page to read');
      expect(_closeButtons(), <int>[1, 0, 0, 0, 0]);
      await _tapKey(tester, 'hireCloseAsk');
      expect(chats.opened, <String>['c-1 about $_p1'], reason: 'the contractor\'s account, about this project');
      expect(project.hireChatId, _chat);
      await _tapKey(tester, 'milestoneConfirmYes');
      expect(plans.calls, <String>['page $_chat', 'close $_chat']);
      await _toastGone(tester);

      final _Writes gone = _Writes();
      final _Plans none = _Plans(_hirePage());
      await _pump(tester, cubit(gone, _Mine(null)), _project('inProgress'),
          milestones: none, chats: _Chats(refuse: const ApiException(404, 'not_found')));
      await _tapKey(tester, 'hireCloseAsk');
      expect(find.text(kFinishAloneWarning), findsOneWidget);
      await _tap(tester, 'نعم، اكتمل');
      expect(<Object>[gone.completed, none.calls], <Object>[<String>[_p1], <String>[]]);

      for (final ApiException refusal in <ApiException>[
        const ApiException(403, 'blocked'),
        const ApiException(404, 'not_found', extra: <String, dynamic>{'field': 'requestId'}),
      ]) {
        final _Writes writes = _Writes();
        final _Plans untouched = _Plans(_hirePage());
        await _pump(tester, cubit(writes, _Mine(null)), _project('inProgress'), milestones: untouched, chats: _Chats(refuse: refusal));
        await _tapKey(tester, 'hireCloseAsk');
        expect(find.text(kFinishAloneWarning), findsNothing, reason: '${refusal.status}: not a contractor gone');
        expect(<Object>[writes.completed, untouched.calls], <Object>[<String>[], <String>[]]);
        if (refusal.status == 403) expect(_snack('لا يمكن التواصل مع هذا الحساب'), findsOneWidget);
      }
    });

    testWidgets('A PUSH HEARD (the page reads again): the hire\'s page is read again, and a close the contractor asked since shows '
        'with its buttons', (WidgetTester tester) async {
      final ValueNotifier<int> again = ValueNotifier<int>(0);
      addTearDown(again.dispose);
      final _Plans plans = _Plans(_hirePage());
      await _pump(tester, cubit(_Writes(), _Mine(null)), _project('inProgress')..hireChatId = _chat,
          milestones: plans, readsAgain: again);
      expect(_closeButtons(), <int>[1, 0, 0, 0, 0]);
      plans.now = _hirePage(closing: _close(mine: false));
      again.value++;
      await _settle(tester);
      expect(plans.calls, <String>['page $_chat', 'page $_chat']);
      expect(_line(tester), 'طلب \u2068مقاول\u2069 إغلاق المشروع');
      expect(_closeButtons(), <int>[0, 0, 1, 1, 0]);
    });

    testWidgets('A CLOSED HIRE ON THE PAGE READ (accepted in the chat meanwhile): the project is read again and drawn finished',
        (WidgetTester tester) async {
      final _Mine mine = _Mine(_project('completed')..hireChatId = _chat);
      final AskedService project = _project('inProgress')..hireChatId = _chat;
      await _pump(tester, cubit(_Writes(), mine), project, milestones: _Plans(_hirePage(hire: 'done')));
      expect(mine.reads, 1, reason: 'the page said the hire is over');
      expect(<Object>[project.isCompleted, find.text('اكتمل المشروع').evaluate().length], <Object>[true, 1]);
      expect(_closeButtons(), <int>[0, 0, 0, 0, 0]);
    });

    testWidgets('A REFUSED CLOSE is said in its own words and the page read again: the contractor gone meanwhile (other_gone) '
        'turns the card to finishing alone; a page the hire\'s chat no longer serves (a block closed it: 404) is said as a block, '
        'and nothing is asked', (WidgetTester tester) async {
      final _Plans plans = _Plans(_hirePage())
        ..refuseClose = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'other_gone'})
        ..afterRefusal = _hirePage(otherGone: true);
      await _pump(tester, cubit(_Writes(), _Mine(null)), _project('inProgress')..hireChatId = _chat, milestones: plans);
      await _tapKey(tester, 'hireCloseAsk');
      await _tapKey(tester, 'milestoneConfirmYes');
      expect(_snack('حساب الطرف الآخر لم يعد متاحًا، فلا يمكن إرسال طلبات إليه'), findsOneWidget);
      expect(plans.calls, <String>['page $_chat', 'page $_chat', 'close $_chat', 'page $_chat']);
      expect(_closeButtons(), <int>[0, 0, 0, 0, 1]);

      final _Plans shut = _Plans(_hirePage());
      await _pump(tester, cubit(_Writes(), _Mine(null)), _project('inProgress')..hireChatId = _chat, milestones: shut);
      shut.refusePage = const ApiException(404, 'not_found');
      await _tapKey(tester, 'hireCloseAsk');
      expect(_snack('لا يمكن التواصل مع هذا الحساب'), findsOneWidget);
      expect(find.text('إرسال طلب إغلاق المشروع؟'), findsNothing);
      expect(shut.calls, <String>['page $_chat', 'page $_chat']);
    });

    testWidgets('0491: A CONTRACTOR WHO CAN ANSWER AGAIN (a suspension lifted after the card read the page): D6 refuses '
        'close_by_both — its sentence is said, nothing is completed, and the card reads the page again and offers the close '
        'request', (WidgetTester tester) async {
      final _Writes writes = _Writes()
        ..refuseComplete = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'close_by_both'});
      final _Plans plans = _Plans(_hirePage(otherGone: true));
      final AskedService project = _project('inProgress')..hireChatId = _chat;
      await _pump(tester, cubit(writes, _Mine(null)), project, milestones: plans);
      expect(_closeButtons(), <int>[0, 0, 0, 0, 1]);

      await _tapKey(tester, 'hireFinishAlone');
      plans.now = _hirePage();
      await _tap(tester, 'نعم، اكتمل');
      expect(_snack('يُغلق المشروع بموافقة المقاول: أرسل له طلب الإغلاق أولًا'), findsOneWidget);
      expect(<Object>[writes.completed, project.isCompleted], <Object>[<String>[], false]);
      expect(plans.calls, <String>['page $_chat', 'page $_chat'], reason: 'the refusal reads where the close stands again');
      expect(_line(tester), nothingAsked);
      expect(_closeButtons(), <int>[1, 0, 0, 0, 0]);
      await _toastGone(tester);
    });
  });
}
