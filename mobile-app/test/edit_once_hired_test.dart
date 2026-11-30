// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// E-a (the owner, 19 Nov 2026, first-hand: «E-a»; phone/PLAN-audit-decisions.md §4) and 0511 (the owner, 23 Nov 2026, first-hand: «a user
// can't edit a project unless a moderator took it down»): nobody edits a project but one a moderator refused or took down, and a hired
// one never — D4 refuses it `edit_hired`, and every door to the edit form asks [ownerMayEdit]: the project page's top bar
// (cancel_project_screens_test.dart), «مشاريعي»'s card (my_project_card_test.dart), and the board's card (here: none). The board shows
// open and closed projects, which nobody edits, so its own card offers «حذف» or «إلغاء المشروع» and no «تعديل», and the one-field
// details dialog that used to sit under it is gone. A project of mine in progress offers «إلغاء المشروع» under the board's card in
// place of a «حذف» the server refuses (`request_hired`; the owner, 22 Nov 2026, «3-fix it»), the project page's two steps; once
// cancelled, «حذف» is back.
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
import 'no_adverts.dart';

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
  Future<String> updateContent(AskedService request) async {
    sent.add(request.apiId);
    if (refuse != null) throw refuse!;
    return 'new-${request.apiId}';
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

AskedService _project(String status,
        {String cancelledAt = '', bool takenDown = false, Object? replaceable, bool cancelledByModerator = false}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': _open, 'customerPhone': _me, 'date': '2026-11-19T08:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'cancelledAt': cancelledAt, 'takenDown': takenDown,
      if (replaceable != null) 'replaceable': replaceable,
      if (cancelledByModerator) 'cancelledByModerator': true,
    });

void main() {
  test('ownerMayEdit (0511): ONLY a project a moderator refused or took down, and never one that is hired — open, closed by hand and waiting '
      'for its first review are not edited', () {
    expect(ownerMayEdit(_project('rejected')), isTrue, reason: 'refused (a first-review refusal, or an open project taken down)');
    expect(ownerMayEdit(_project('open', takenDown: true)), isTrue, reason: 'hidden after a report, still standing (M14)');
    expect(ownerMayEdit(_project('closed', takenDown: true)), isTrue);
    expect(ownerMayEdit(_project('open')), isFalse);
    expect(ownerMayEdit(_project('closed')), isFalse, reason: 'closed by hand: nobody edits it');
    expect(ownerMayEdit(_project('pending')), isFalse, reason: 'waiting for its first review: locked too (owner question 16)');
    // Hired is past it even where it was refused or taken down: D4 asks `edit_hired` first.
    expect(ownerMayEdit(_project('inProgress')), isFalse);
    expect(ownerMayEdit(_project('inProgress', takenDown: true)), isFalse);
    expect(ownerMayEdit(_project('completed', takenDown: true)), isFalse);
    expect(ownerMayEdit(_project('closed', cancelledAt: '2026-11-09T10:00:00.000Z')), isFalse,
        reason: 'cancelled (0390): `closed` with cancelledAt');
    expect(ownerMayEdit(_project('closed', cancelledAt: '2026-11-09T10:00:00.000Z', takenDown: true)), isFalse);
  });

  // MOD-CANCEL (MC-APP-PROJECT, plan 2.6; delta MEDIUM-3): a moderator's takedown of an open project CANCELS it, so a taken-down row may be
  // `closed` with a cancel time and still be replaceable where no hire stood. Only the server knows (`replaceable`), so the app asks it for a
  // CANCELLED row ALONE: every other row keeps today's answer, whatever `replaceable` says or does not say, so an app installed before the
  // server's half (the field absent) loses nothing it draws now.
  test('ownerMayEdit asks `replaceable` ONLY for a cancelled row: every other row keeps today\'s answer with the field absent, false or true', () {
    const String stamp = '2026-11-30T10:00:00.000Z';
    for (final Object? sent in <Object?>[null, false, true, 'yes', 1]) {
      final String says = 'replaceable sent as $sent';
      // Today's refusals and takedowns: the button STAYS, whatever the field says (MC-35: an app that asks it of every row loses it).
      expect(ownerMayEdit(_project('rejected', replaceable: sent)), isTrue, reason: '$says: refused');
      expect(ownerMayEdit(_project('open', takenDown: true, replaceable: sent)), isTrue, reason: '$says: hidden, open');
      expect(ownerMayEdit(_project('closed', takenDown: true, replaceable: sent)), isTrue, reason: '$says: hidden, closed by hand');
      // Never the hired: the server is not asked, so a wrong `true` cannot open the edit.
      expect(ownerMayEdit(_project('inProgress', takenDown: true, replaceable: sent)), isFalse, reason: '$says: in progress');
      expect(ownerMayEdit(_project('completed', takenDown: true, replaceable: sent)), isFalse, reason: '$says: completed');
      // Not refused, not taken down: nothing to replace, whatever the field says.
      expect(ownerMayEdit(_project('open', replaceable: sent)), isFalse, reason: '$says: open');
      expect(ownerMayEdit(_project('closed', replaceable: sent)), isFalse, reason: '$says: closed by hand');
      expect(ownerMayEdit(_project('closed', cancelledAt: stamp, replaceable: sent)), isFalse, reason: '$says: cancelled, not hidden');
    }
    // A CANCELLED row, hidden: the button only where the server says `true` (and only a true is one).
    for (final (Object? sent, bool may) in <(Object?, bool)>[(null, false), (false, false), ('true', false), (1, false), (true, true)]) {
      expect(ownerMayEdit(_project('closed', cancelledAt: stamp, takenDown: true, replaceable: sent)), may, reason: 'customer-cancelled and hidden, replaceable $sent');
      expect(ownerMayEdit(_project('closed', cancelledAt: stamp, takenDown: true, cancelledByModerator: true, replaceable: sent)), may,
          reason: 'cancelled by a moderator, replaceable $sent');
    }
  });

  test('`cancelledByModerator` and `replaceable` read only a true; absent (a server before MC-S1) is false; neither is ever written', () {
    final AskedService absent = _project('open');
    expect(<bool>[absent.cancelledByModerator, absent.replaceable], <bool>[false, false]);
    for (final Object? sent in <Object?>[false, 'true', 1, 'yes']) {
      final AskedService read = AskedService.fromJson(<String, dynamic>{'cancelledByModerator': sent, 'replaceable': sent});
      expect(<bool>[read.cancelledByModerator, read.replaceable], <bool>[false, false], reason: 'sent as $sent');
    }
    final AskedService yes = _project('closed', cancelledAt: '2026-11-30T10:00:00.000Z', takenDown: true, cancelledByModerator: true, replaceable: true);
    expect(<bool>[yes.cancelledByModerator, yes.replaceable], <bool>[true, true]);
    expect(yes.toJson().containsKey('cancelledByModerator'), isFalse, reason: 'the server\'s word, never written back');
    expect(yes.toJson().containsKey('replaceable'), isFalse);
  });

  test('THE REFUSALS\' SENTENCES, word for word, through the table every page words a refusal with: a hired project keeps its own', () {
    expect(kApiMessages['edit_hired'], _sentence);
    expect(writeFailureText('edit_hired', otherwise: 'تعذر تعديل الطلب، حاول مرة أخرى'), _sentence);
    expect(writeFailureText('edit_locked', otherwise: 'x'), 'لا يمكن تعديل المشروع. يمكنك تعديله بعد أن يرفضه المشرف أو يوقف نشره');
  });

  testWidgets('THE BOARD\'S CARD (0511): no «تعديل» under my open project and none under my project in progress (still mine: «حذف» and '
      '«إلغاء المشروع»); the one-field details dialog is gone', (WidgetTester tester) async {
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
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: cubit), noAdvertsProvider()],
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
    expect(find.text('تعديل'), findsNothing, reason: 'nobody edits an open project');
    expect(find.text(kEditAndResendLabel), findsNothing, reason: 'a project on the board is not refused or taken down');
    expect(writes.sent, isEmpty);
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
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: cubit), noAdvertsProvider()],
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
