// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إلغاء المشروع» (owner, 9 Nov, items 14 and 16; 0390): the customer's other exit from a hired
// project, beside «تم إنجاز المشروع», asked in TWO steps (the owner, 18 Nov 2026): a warning in red
// naming the contractor whose offer was accepted, then «إلغاء المشروع نهائيًا؟». Once it lands the
// project is «ملغي», offers neither exit nor a reopen, and the review is offered where the store
// opens it. The contractor is offered no cancel. The old payment plan's door is drawn on no side:
// the milestones replace it (the owner, 18 Nov 2026).
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, +966552160052).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee71';
const String _stamp = '2026-11-09T10:00:00.000Z';
const String _planDoor = 'مراحل المشروع والدفعات';

/// The first step's warning for `_hired()`'s contractor, word for word.
const String _warning =
    'انتبه: قبلت عرض مقاول. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.';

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

AskedService _project(String status, {String cancelledAt = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': false, 'services': <String>['سباكة'], 'cancelledAt': cancelledAt,
    });

ServiceApplication _hired() => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': 'approved',
      'message': 'عرض', 'price': 40000, 'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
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

Future<void> _pump(WidgetTester tester, UsersCubit cubit, AskedService project) async {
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
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: project))),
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
    await _cancelBothSteps(tester);
    expect(_snack('لا يمكن إلغاء المشروع: ليس قيد التنفيذ الآن'), findsOneWidget);
    expect(<Object>[project.status, project.isCancelled], <Object>[AskedServiceStatus.inProgress, false]);
    expect(find.text(kCancelProjectButton), findsOneWidget);
    expect(mine.reads, 1, reason: 'the page\'s copy may be the stale one: it is read again');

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
    expect(find.text('أُلغي المشروع مع مقاول.'), findsOneWidget);
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'a visit offered on a cancelled project');
    expect(find.text('معاينة'), findsNothing, reason: 'a visit offered on a cancelled project');

    final _Reviews open = _Reviews()..mayWrite = true;
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), open, _Writes(), _Mine(null), customer: true),
        _project('closed', cancelledAt: _stamp));
    expect(find.text('قيّم المقاول'), findsOneWidget);
    expect(find.textContaining('كيف كان أداء مقاول؟'), findsOneWidget);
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
    expect(find.byType(SiteVisitCard), findsOneWidget, reason: 'CONTROL: the hired contractor may arrange a visit');

    // The same project once the customer cancelled it, read with no cancelledAt (an older server's D2): «مغلق» alone.
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_hired()]), _Reviews(), _Writes(), _Mine(null), customer: false),
        _project('closed'));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'CONTROL: still the contractor\'s own view');
    expect(find.text(_planDoor), findsNothing, reason: 'the old plan\'s door, retired');
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'the contractor was offered a visit on a cancelled project');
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

  test('THE WARNING names the contractor, trimmed, and «المقاول» for a quote that names nobody', () {
    expect(cancelProjectWarning('  خالد  '),
        'انتبه: قبلت عرض خالد. إذا ألغيت المشروع يتوقف العمل معه نهائيًا، ويصله إشعار بذلك، ولا يمكن إعادة فتح المشروع.');
    expect(cancelProjectWarning(' '), startsWith('انتبه: قبلت عرض المقاول. '));
  });
}
