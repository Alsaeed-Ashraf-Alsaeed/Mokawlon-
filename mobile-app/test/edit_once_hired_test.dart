// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// E-a (the owner, 19 Nov 2026, first-hand: «E-a»; phone/PLAN-audit-decisions.md §4): a project is not edited once an offer
// is accepted. In progress, completed and cancelled are past it: D4 refuses the edit `edit_hired`, and every door to the edit
// form asks [ownerMayEdit] — the project page's «تعديل» and «أضف صورًا» (cancel_project_screens_test.dart), «مشاريعي»'s
// «تعديل» (my_project_card_test.dart), and «تعديل» under the board's card (here). A form opened before the hire and sent
// after it is told why, and the board reads again, so the card stops offering it. Each rule with the fixture where the
// wrong answer exists: a project closed by hand (no hire) beside a cancelled one, and a project of mine under the board's
// card that is still drawn as mine («إلغاء المشروع») while it offers no «تعديل». A project of mine in progress offers
// «إلغاء المشروع» under the board's card in place of a «حذف» the server refuses (`request_hired`; the owner, 22 Nov 2026,
// «3-fix it»), the project page's two steps; once cancelled, «حذف» is back.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/api/requests_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:shared_preferences/shared_preferences.dart';

// A number declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _open = '01a0c1d2-0000-7000-8000-00000000ea01';
const String _hired = '01a0c1d2-0000-7000-8000-00000000ea02';
const String _sentence = 'لا يمكن تعديل المشروع بعد قبول أحد العروض';

Map<String, dynamic> _row(String id, String status, String date) => <String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _me,
      'serviceDetails': 'ترميم واجهة المحل التجاري', 'date': date, 'location': 'الرياض',
      'isOpen': status == 'open', 'status': status, 'services': const <String>['سباكة'], 'photoCount': 0,
    };

/// The board as the server holds it: [rows], all on one page; each read recorded (`top` for one from the top).
class _Board implements RequestsReads {
  List<Map<String, dynamic>> rows = <Map<String, dynamic>>[];
  final List<String> asked = <String>[];
  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter,
      List<String> trades = const <String>[]}) async {
    asked.add(reset ? 'top' : 'more');
    return QueryPage(<PageRow>[for (final Map<String, dynamic> r in rows) PageRow(id: '${r['apiId']}', data: r)],
        exhausted: true);
  }

  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;
  @override
  Future<bool> recordView(AskedService project) async => false;
}

/// D10: one of mine, whole, as the details' edit reads it before D4.
class _Mine implements RequestsOwnerReads {
  _Mine(this.board);
  final _Board board;
  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    for (final Map<String, dynamic> r in board.rows) {
      if (r['apiId'] == id) return AskedService.fromJson(r);
    }
    return null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// D4, answering [refuse] when set; each edit sent recorded by its address. And the cancel's door (0390), each recorded.
class _Writes implements RequestsWrites {
  ApiException? refuse;
  final List<String> sent = <String>[];
  final List<String> cancelled = <String>[];
  @override
  Future<void> updateContent(AskedService request) async {
    sent.add(request.apiId);
    if (refuse != null) throw refuse!;
  }

  @override
  Future<void> cancel(AskedService request) async => cancelled.add(request.apiId);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// D11's first page: the hire named wherever it sits ([QuotesOnPage.approved]); each read recorded by the project.
class _Quotes implements CustomerQuotes {
  final List<String> asked = <String>[];
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    asked.add(project.apiId);
    return QuotesOnPage(const <ServiceApplication>[],
        approved: ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'خالد', 'contractorPhone': '', 'status': 'approved',
          'message': 'عرض', 'price': 40000, 'date': '2026-11-10T10:00:00.000Z',
        }));
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

AskedService _project(String status, {String cancelledAt = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _open, 'customerPhone': _me, 'date': '2026-11-19T08:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'cancelledAt': cancelledAt,
    });

void main() {
  test('ownerMayEdit: open, closed by hand, waiting and refused may be edited; in progress, completed and cancelled may not',
      () {
    expect(ownerMayEdit(_project('open')), isTrue);
    expect(ownerMayEdit(_project('closed')), isTrue, reason: 'closed by hand: no offer was accepted');
    expect(ownerMayEdit(_project('pending')), isTrue);
    expect(ownerMayEdit(_project('rejected')), isTrue, reason: 'an edit sends a refused project back for review (0486)');
    expect(ownerMayEdit(_project('inProgress')), isFalse);
    expect(ownerMayEdit(_project('completed')), isFalse);
    expect(ownerMayEdit(_project('closed', cancelledAt: '2026-11-09T10:00:00.000Z')), isFalse,
        reason: 'cancelled (0390): `closed` with cancelledAt');
  });

  test('THE REFUSAL\'S SENTENCE, word for word, through the table every page words a refusal with', () {
    expect(kApiMessages['edit_hired'], _sentence);
    expect(writeFailureText('edit_hired', otherwise: 'تعذر تعديل الطلب، حاول مرة أخرى'), _sentence);
  });

  testWidgets('THE BOARD\'S CARD: «تعديل» under my open project and none under my project in progress (still mine: «إلغاء '
      'المشروع»); '
      'an edit refused `edit_hired` says why and reads the board again, and the card stops offering it',
      (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final bool wasGuest = isGuestUser;
    isGuestUser = false;
    addTearDown(() => isGuestUser = wasGuest);
    final _Board board = _Board()
      ..rows = <Map<String, dynamic>>[
        _row(_open, 'open', '2026-11-19T08:00:00.000Z'),
        _row(_hired, 'inProgress', '2026-11-18T08:00:00.000Z'),
      ];
    final _Writes writes = _Writes();
    final UsersCubit cubit = UsersCubit()
      ..requestsReads = board
      ..requestsOwner = _Mine(board)
      ..requestsWrites = writes
      ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'عميل', 'phone': _me, 'wasCustomer': true});
    addTearDown(cubit.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
        value: cubit,
        child: const MaterialApp(
          home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: AskedServicesPage())),
        ),
      ),
    ));
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    if (cubit.askedServices.isEmpty) await cubit.paginateAllAskedServices(reset: true);
    await tester.pump();
    expect(cubit.askedServices, hasLength(2), reason: 'both projects on the board, or this proves nothing');
    expect(find.text('حذف'), findsOneWidget, reason: 'CONTROL: the open one is drawn as mine');
    expect(find.text(kCancelProjectButton), findsOneWidget, reason: 'CONTROL: the one in progress is drawn as mine');
    expect(find.text('تعديل'), findsOneWidget, reason: 'only the open project offers «تعديل»');

    // An offer is accepted on the open one elsewhere (another phone); this card was drawn before it.
    writes.refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'edit_hired'});
    board.rows = <Map<String, dynamic>>[
      _row(_open, 'inProgress', '2026-11-19T08:00:00.000Z'),
      _row(_hired, 'inProgress', '2026-11-18T08:00:00.000Z'),
    ];
    board.asked.clear();
    await tester.tap(find.text('تعديل'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'ترميم واجهة المحل التجاري مع الإنارة الخارجية');
    await tester.pump();
    await tester.tap(find.text('نشر'));
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    expect(writes.sent, <String>[_open], reason: 'the edit was sent once, for that project');
    expect(find.text(_sentence), findsOneWidget, reason: 'the refusal is said in its own words');
    expect(board.asked, contains('top'), reason: 'the board was not read again after edit_hired');
    expect(find.text('تعديل'), findsNothing, reason: 'the card still offers «تعديل» on a project now in progress');
    expect(find.text(kCancelProjectButton), findsNWidgets(2), reason: 'both in progress now');
    expect(find.text('حذف'), findsNothing);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE BOARD\'S CARD of my project in progress offers «إلغاء المشروع», never «حذف» (the server refuses it, '
      '`request_hired`; the owner, 22 Nov 2026, «3-fix it»): the project page\'s two steps naming the hired contractor; «تراجع» '
      'writes nothing; yes to both cancels that project once, and «حذف» is back under it', (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final bool wasGuest = isGuestUser;
    isGuestUser = false;
    addTearDown(() => isGuestUser = wasGuest);
    final _Board board = _Board()
      ..rows = <Map<String, dynamic>>[
        _row(_open, 'open', '2026-11-19T08:00:00.000Z'),
        _row(_hired, 'inProgress', '2026-11-18T08:00:00.000Z'),
      ];
    final _Writes writes = _Writes();
    final _Quotes quotes = _Quotes();
    final UsersCubit cubit = UsersCubit()
      ..requestsReads = board
      ..requestsOwner = _Mine(board)
      ..requestsWrites = writes
      ..customerQuotes = quotes
      ..currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'عميل', 'phone': _me, 'wasCustomer': true});
    addTearDown(cubit.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<UsersCubit>.value(
        value: cubit,
        child: const MaterialApp(
          home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: AskedServicesPage())),
        ),
      ),
    ));
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
    if (cubit.askedServices.isEmpty) await cubit.paginateAllAskedServices(reset: true);
    await tester.pump();
    expect(cubit.askedServices, hasLength(2), reason: 'both projects on the board, or this proves nothing');
    expect(<int>[find.text('حذف').evaluate().length, find.text(kCancelProjectButton).evaluate().length], <int>[1, 1],
        reason: '«حذف» under the open one alone, «إلغاء المشروع» under the one in progress');

    Future<void> tap(String text) async {
      await tester.tap(find.text(text));
      await tester.pumpAndSettle();
    }

    await tap(kCancelProjectButton);
    expect(quotes.asked, <String>[_hired], reason: 'the hire\'s name, read once, for that project');
    expect(find.text(cancelProjectWarning('خالد')), findsOneWidget);
    await tap(kCancelProjectBack);
    expect(writes.cancelled, isEmpty, reason: '«تراجع»: nothing written');

    await tap(kCancelProjectButton);
    await tap(kCancelProjectContinue);
    expect(find.text(kCancelProjectFinalTitle), findsOneWidget);
    await tester.tap(find.text(kCancelProjectConfirm));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(writes.cancelled, <String>[_hired], reason: 'that project, once');
    expect(find.text(kCancelProjectDone), findsOneWidget, reason: 'said in the toast');
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(<int>[find.text('حذف').evaluate().length, find.text(kCancelProjectButton).evaluate().length], <int>[2, 0],
        reason: 'cancelled: «حذف» is back under it');
  });
}
