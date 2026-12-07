// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// MOD-CANCEL, MC-APP-PROJECT (offrw plan modcancel v2.4): a moderator's takedown of a project CANCELS it, its offers and its visits. The
// customer's rows of that: a project a moderator cancelled is `closed` with a cancel time, hidden (`takenDown`) and marked
// (`cancelledByModerator`), and every place that drew «أُخفي بعد مراجعة بلاغ» for a hidden project now says plain «ملغي» for it, the word a
// project its customer cancelled already says. This app ships BEFORE the server: every field below is absent from today's answers, and a
// row from today's server must draw exactly what it drew yesterday.
//
// The words are written out here and never read from the code: an expectation read from the code agrees with whatever it says.
// Fixtures: backend/etl/fixtures/known-numbers.txt.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/accepted_offer_page.dart' show projectHasHire;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/pages/request_form_page.dart' show RequestFormRejectedEdit;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/widgets/my_project_card.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:real_state/ui/widgets/taken_down.dart';

const String _customer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000fc01';
const String _stamp = '2026-11-30T10:00:00.000Z';

// The words, as the owner has them (they exist already: nothing here is new Arabic).
const String _cancelled = 'ملغي';
const String _byReport = 'أُخفي بعد مراجعة بلاغ';
// The customer's notice's title (0533), drawn again under the offers page's pill for a moderator's cancel (offrw walkfix N3).
const String _ownerLine = 'تم إلغاء مشروعك بقرار من المشرف';
const String _banner = 'تم إلغاء هذا المشروع';
const String _open = 'مفتوح';
const String _editAndResend = 'عدّل وأعد الإرسال';

Map<String, dynamic> _json({
  String id = _id,
  String status = 'open',
  bool takenDown = false,
  bool marked = false,
  Object? replaceable,
  String cancelledAt = '',
  String reviewNote = '',
}) =>
    <String, dynamic>{
      'apiId': id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': _customer,
      'serviceDetails': 'ترميم مطبخ كامل', 'date': '2026-11-20T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': status == 'open', 'status': status, 'services': <String>['سباكة'], 'images': <String>[],
      'projectType': 'bathroom', 'contractScope': 'supplyAndInstall', 'applicationsCount': 0, 'views': 0,
      'cancelledAt': cancelledAt, 'takenDown': takenDown, 'reviewNote': reviewNote,
      if (marked) 'cancelledByModerator': true,
      if (replaceable != null) 'replaceable': replaceable,
    };

AskedService _live({String id = _id}) => AskedService.fromJson(_json(id: id));

/// A project a moderator cancelled, as D9 and D10 will serve it: closed, cancelled, hidden, marked.
AskedService _marked({String id = _id, Object? replaceable = true, String reviewNote = ''}) =>
    AskedService.fromJson(_json(id: id, status: 'closed', takenDown: true, marked: true, cancelledAt: _stamp, replaceable: replaceable, reviewNote: reviewNote));

/// A report's takedown that still stands, as today's server serves it: open, hidden, no mark.
AskedService _reported({String id = _id}) => AskedService.fromJson(_json(id: id, takenDown: true));

/// A project its customer cancelled and a report then hid (the hide-only branch, API-only): cancelled and hidden, and NOT marked.
AskedService _cancelledThenReported({String id = _id}) =>
    AskedService.fromJson(_json(id: id, status: 'closed', takenDown: true, cancelledAt: _stamp));

UserModel _me() => UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'عميل', 'phone': _customer, 'wasCustomer': true});

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pumpWidget(WidgetTester tester, Widget child, {UsersCubit? cubit, bool withChat = false}) async {
  tester.view.physicalSize = const Size(400, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  Widget body = child;
  if (withChat) body = BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: body);
  if (cubit != null) body = BlocProvider<UsersCubit>.value(value: cubit, child: body);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: body)),
    ),
  ));
  await _frames(tester);
  expect(tester.takeException(), isNull);
}

/// D9 and D10 as the server holds them now: [rows] the list (in the app's own document shape), [detail] the one project, each read counted.
class _Server implements RequestsOwnerReads {
  _Server(this.rows, this.detail);
  List<Map<String, dynamic>> rows;
  AskedService detail;
  int detailReads = 0, listReads = 0;
  @override
  Future<QueryPage> fetchMine({required String phone, bool reset = false, AskedServiceFilter filter = AskedServiceFilter.all}) async {
    if (!reset) return QueryPage.end;
    listReads++;
    return QueryPage(<PageRow>[for (final Map<String, dynamic> r in rows) PageRow(id: '${r['apiId']}', data: r)], exhausted: true);
  }

  @override
  Future<AskedService?> fetchMineDetail({required String phone, required String id}) async {
    detailReads++;
    return detail;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Board implements RequestsReads {
  @override
  Future<QueryPage> fetchBoard({bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter,
          List<String> trades = const <String>[]}) async =>
      QueryPage.end;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The project's quotes: none. Every read counted.
class _Quotes implements ContractorQuotes, CustomerQuotes {
  int reads = 0;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    reads++;
    return const QuotesOnPage(<ServiceApplication>[]);
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ProjectReviews {
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async =>
      const ReviewStanding(written: false, mayWrite: false);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Cubit extends UsersCubit {
  _Cubit(this.server, this.quotes) : super() {
    requestsOwner = server;
    requestsReads = _Board();
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    currentUserModel = _me();
  }
  final _Server server;
  final _Quotes quotes;
  @override
  String get phone => _customer;
}

_Cubit _cubit({List<Map<String, dynamic>>? rows, AskedService? detail}) =>
    _Cubit(_Server(rows ?? <Map<String, dynamic>>[], detail ?? _live()), _Quotes());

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

  group('THE ONE PILL (plan 4, delta LOW-9; mutant MC-39)', () {
    test('which hidden rows read as a report\'s takedown: only one a moderator did NOT cancel — and a server before MC-S1 never says it did', () {
      expect(takenDownByReport(_reported()), isTrue, reason: 'a report\'s takedown that still stands (today\'s)');
      expect(takenDownByReport(_cancelledThenReported()), isTrue,
          reason: 'cancelled by its customer and then hidden by a report: hide-only, so the report is true of it, and today\'s server says nothing more');
      expect(takenDownByReport(_marked()), isFalse, reason: 'a moderator cancelled it: no report is true of it (a review-door cancel has none)');
      expect(takenDownByReport(_live()), isFalse, reason: 'not hidden at all');
    });

    testWidgets('the function draws «أُخفي بعد مراجعة بلاغ» for a report\'s takedown and plain «ملغي» for a moderator\'s cancel — and nothing else', (WidgetTester tester) async {
      for (final (String name, AskedService row, bool cancelled) in <(String, AskedService, bool)>[
        ('a report\'s takedown', _reported(), false),
        ('cancelled by its customer, then hidden', _cancelledThenReported(), false),
        ('cancelled by a moderator', _marked(), true),
        ('cancelled by a moderator, the server not saying `replaceable`', _marked(replaceable: null), true),
      ]) {
        await _pumpWidget(tester, Align(alignment: Alignment.topLeft, child: takenDownProjectPill(row)));
        expect(find.text(_cancelled), cancelled ? findsOneWidget : findsNothing, reason: '$name: «ملغي»');
        expect(find.text(_byReport), cancelled ? findsNothing : findsOneWidget, reason: '$name: «بلاغ»');
        expect(find.byType(TakenDownPill), cancelled ? findsNothing : findsOneWidget, reason: name);
      }
    });

    // SITE 1 of 4: the board's own card, which a stale list may still hold.
    testWidgets('SITE 1, `project_card`: the card of a hidden project says «ملغي» for a moderator\'s cancel and «بلاغ» for a report\'s; a live one says neither', (WidgetTester tester) async {
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      Future<void> draw(AskedService row) => _pumpWidget(tester, ListView(children: <Widget>[ProjectCard(askedService: row, onTap: () {})]), cubit: users);
      await draw(_marked());
      expect(find.text(_cancelled), findsOneWidget, reason: 'plain «ملغي»');
      expect(find.text(_byReport), findsNothing, reason: 'a review-door cancel has no report');
      expect(find.byType(TakenDownPill), findsNothing);
      await draw(_reported());
      expect(find.text(_byReport), findsOneWidget, reason: 'CONTROL: a report\'s takedown still says so');
      expect(find.text(_cancelled), findsNothing);
      await draw(_live());
      expect(<bool>[find.text(_byReport).evaluate().isEmpty, find.text(_cancelled).evaluate().isEmpty], <bool>[true, true], reason: 'CONTROL: a live project says neither');
    });

    // SITE 2 of 4: «مشاريعي»'s own card.
    testWidgets('SITE 2, `my_project_card`: the owner\'s card of a hidden project says «ملغي» for a moderator\'s cancel and «بلاغ» for a report\'s', (WidgetTester tester) async {
      Future<void> draw(AskedService row) => _pumpWidget(tester, ListView(children: <Widget>[MyProjectCard(askedService: row, onTap: () {}, takenDown: true)]));
      await draw(_marked());
      expect(find.text(_cancelled), findsOneWidget);
      expect(find.text(_byReport), findsNothing);
      await draw(_reported());
      expect(find.text(_byReport), findsOneWidget, reason: 'CONTROL');
      expect(find.text(_cancelled), findsNothing);
      await draw(_cancelledThenReported());
      expect(find.text(_byReport), findsOneWidget, reason: 'CONTROL: hide-only keeps its words');
      expect(find.text(_cancelled), findsNothing);
    });

    // SITE 3 of 4: «مشاريعي», the list, where a hidden row takes the read-only card and the one edit.
    testWidgets('SITE 3, `my_requests_page`: «طلباتي» draws a moderator\'s cancel as a read-only card saying «ملغي», with «عدّل وأعد الإرسال» only where the server says `replaceable`',
        (WidgetTester tester) async {
      final _Cubit users = _cubit(rows: <Map<String, dynamic>>[
        _json(id: 'a1', status: 'closed', takenDown: true, marked: true, cancelledAt: _stamp, replaceable: true),
        _json(id: 'a2', status: 'closed', takenDown: true, marked: true, cancelledAt: _stamp, replaceable: false),
        _json(id: 'a3', status: 'closed', takenDown: true, marked: true, cancelledAt: _stamp),
        _json(id: 'a4', takenDown: true),
        _json(id: 'a5', status: 'closed', takenDown: true, cancelledAt: _stamp),
      ]);
      addTearDown(users.close);
      await _pumpWidget(tester, const MyRequestsPage(onlyMine: true), cubit: users);
      Finder card(String id) => find.byKey(ValueKey<String>('myProjectCard-$id'));
      for (final String id in <String>['a1', 'a2', 'a3']) {
        expect(card(id), findsOneWidget, reason: id);
        expect(find.descendant(of: card(id), matching: find.text(_cancelled)), findsOneWidget, reason: '$id: «ملغي»');
        expect(find.descendant(of: card(id), matching: find.text(_byReport)), findsNothing, reason: '$id: no report');
      }
      expect(find.descendant(of: card('a4'), matching: find.text(_byReport)), findsOneWidget, reason: 'CONTROL: today\'s report takedown');
      expect(find.descendant(of: card('a4'), matching: find.text(_cancelled)), findsNothing);
      expect(find.descendant(of: card('a5'), matching: find.text(_byReport)), findsOneWidget,
          reason: 'CONTROL: cancelled by its customer, then hidden by a report: not a moderator\'s cancel');
      // The edit: one under a1 (the server says replaceable), one under a4 (today\'s answer for a report\'s takedown), and none under the others.
      expect(find.byKey(const ValueKey<String>('myProjectEdit')), findsNWidgets(2), reason: 'a1 and a4 alone');
      expect(find.text(_editAndResend), findsNWidgets(2));
      // The row takes no tap and holds no menu: it is read-only.
      expect(find.byKey(const ValueKey<String>('myProjectMenu')), findsNothing);
    });

    // SITE 4 of 4: the offers page, the floor under a stale route.
    testWidgets('SITE 4, `project_offers_page`: the offers page of a hidden project says «ملغي» for a moderator\'s cancel and «بلاغ» for a report\'s, and draws no offers either way',
        (WidgetTester tester) async {
      final _Cubit users = _cubit();
      addTearDown(users.close);
      Future<void> draw(AskedService row) async {
        await _pumpWidget(tester, const SizedBox.shrink(), cubit: users);
        await _pumpWidget(tester, ProjectOffersPage(askedService: row), cubit: users);
      }

      await draw(_marked());
      final Finder line = find.byKey(const ValueKey<String>('projectOffersTakenDown'));
      expect(line, findsOneWidget);
      expect(find.descendant(of: line, matching: find.text(_cancelled)), findsOneWidget);
      expect(find.descendant(of: line, matching: find.text(_byReport)), findsNothing);
      // N3 (the walk of 7 Dec 2026: the page was empty under its pill): the moderator's cancel says what happened, under the pill.
      expect(find.descendant(of: line, matching: find.text(_ownerLine)), findsOneWidget);
      expect(tester.getTopLeft(find.text(_ownerLine)).dy, greaterThan(tester.getTopLeft(find.text(_cancelled)).dy), reason: 'under the pill');
      expect(find.byType(ApplicationsSection), findsNothing);
      await draw(_reported());
      expect(find.descendant(of: find.byKey(const ValueKey<String>('projectOffersTakenDown')), matching: find.text(_byReport)), findsOneWidget, reason: 'CONTROL');
      expect(find.text(_cancelled), findsNothing);
      expect(find.text(_ownerLine), findsNothing, reason: 'a report\'s takedown keeps its pill alone');
      expect(find.byType(ApplicationsSection), findsNothing);
      await draw(_live());
      expect(find.byType(ApplicationsSection), findsOneWidget, reason: 'CONTROL: a live project draws its offers');
      expect(find.byKey(const ValueKey<String>('projectOffersTakenDown')), findsNothing);
    });

    // THE PAGE: the banner is the customer's own cancel's, and the takedown line is a report's alone.
    testWidgets('THE PROJECT PAGE: a moderator\'s cancel draws the cancelled band and «ملغي» on the photo, no «بلاغ» line, no offers door — and «عدّل وأعد الإرسال» only where replaceable; a report\'s takedown keeps its line',
        (WidgetTester tester) async {
      Future<_Cubit> open(AskedService row) async {
        final _Cubit users = _cubit(detail: row);
        addTearDown(users.close);
        await _pumpWidget(tester, const SizedBox.shrink(), cubit: users, withChat: true);
        await _pumpWidget(tester, FullAskedServcePoge(askedService: row), cubit: users, withChat: true);
        return users;
      }

      await open(_marked());
      expect(find.text(_banner), findsOneWidget, reason: 'the band a cancelled project draws');
      expect(find.text(_cancelled), findsOneWidget, reason: 'the photo\'s status');
      expect(find.text(_byReport), findsNothing, reason: 'no report is true of it');
      expect(find.byType(TakenDownPill), findsNothing);
      expect(find.byKey(const ValueKey<String>('projectAllOffers'), skipOffstage: false), findsNothing, reason: 'a hidden project has no offers door');
      expect(find.byKey(const ValueKey<String>('projectAcceptedOffer'), skipOffstage: false), findsNothing);
      expect(find.byTooltip(_editAndResend), findsOneWidget, reason: 'replaceable: the top bar\'s edit');
      expect(find.byTooltip('حذف'), findsNothing, reason: 'read-only');

      await open(_marked(replaceable: false));
      expect(find.text(_banner), findsOneWidget);
      expect(find.byTooltip(_editAndResend), findsNothing, reason: 'the server says no (a hire stood)');

      await open(_marked(replaceable: null));
      expect(find.text(_banner), findsOneWidget);
      expect(find.byTooltip(_editAndResend), findsNothing, reason: 'a server that does not say');

      await open(_reported());
      expect(find.byType(TakenDownPill), findsOneWidget, reason: 'CONTROL: a report\'s takedown keeps its line');
      expect(find.text(_byReport), findsOneWidget);
      expect(find.text(_banner), findsNothing);
      expect(find.byTooltip(_editAndResend), findsOneWidget, reason: 'CONTROL: today\'s edit on a report\'s takedown, the field absent');
    });
  });

  group('THE EDIT\'S REASON (plan 2.6, §4: «the form reads the moderator\'s review_note when there is one»)', () {
    test('a moderator\'s cancel says its note; with none, and for every other hidden row, the takedown line stands; a refusal says its own', () {
      expect(RequestFormRejectedEdit.reasonOf(_marked(reviewNote: '  الصور غير واضحة  ')), 'الصور غير واضحة', reason: 'the moderator\'s note, trimmed');
      expect(RequestFormRejectedEdit.reasonOf(_marked(reviewNote: '   ')), RequestFormRejectedEdit.takenDown, reason: 'a blank note is none');
      expect(RequestFormRejectedEdit.reasonOf(_marked()), RequestFormRejectedEdit.takenDown, reason: 'no note: as it was for every hidden row');
      // Today's rows, whatever their note: a report's takedown says so (the note is an older review's, not this takedown's).
      expect(RequestFormRejectedEdit.reasonOf(AskedService.fromJson(_json(takenDown: true, reviewNote: 'ملاحظة قديمة'))), RequestFormRejectedEdit.takenDown);
      expect(RequestFormRejectedEdit.reasonOf(_cancelledThenReported()), RequestFormRejectedEdit.takenDown);
      // A refusal (not hidden): its own reason, '' when none (the form words that itself).
      expect(RequestFormRejectedEdit.reasonOf(AskedService.fromJson(_json(status: 'rejected', reviewNote: 'غير مكتمل'))), 'غير مكتمل');
      expect(RequestFormRejectedEdit.reasonOf(AskedService.fromJson(_json(status: 'rejected'))), '');
      // The two sentences themselves, written out: they are the form's and unchanged.
      expect(RequestFormRejectedEdit.takenDown, 'أُخفي هذا المشروع بعد مراجعة بلاغ.');
    });
  });

  group('A READER THAT TESTS «CANCELLED» TO MEAN «HIRED» (plan 11.2)', () {
    test('projectHasHire: a customer\'s cancel stood on a hire; a moderator\'s cancel says nothing of one (it may have had pending offers only)', () {
      expect(projectHasHire(AskedService.fromJson(_json(status: 'closed', cancelledAt: _stamp))), isTrue, reason: 'cancelled by its customer: a hire stood');
      expect(projectHasHire(_marked()), isFalse);
      expect(projectHasHire(_cancelledThenReported()), isTrue, reason: 'no mark: as before');
      expect(projectHasHire(AskedService.fromJson(_json(status: 'inProgress'))), isTrue);
      expect(projectHasHire(AskedService.fromJson(_json(status: 'completed'))), isTrue);
      expect(projectHasHire(_live()), isFalse);
    });
  });

  group('EVERY ACTION UPDATES THE PAGE THAT SHOWS IT (AGENTS.md; the owner, 12 Nov 2026)', () {
    test('refreshMyProjectState takes the mark and `replaceable` into the copy the page holds, and says it moved; a read that moves nothing says so', () async {
      final _Cubit users = _cubit(detail: _marked());
      addTearDown(users.close);
      final AskedService held = _live();
      expect(await users.refreshMyProjectState(held), isTrue);
      expect(<Object>[held.status.name, held.cancelledAt.isNotEmpty, held.takenDown, held.cancelledByModerator, held.replaceable, held.isCancelled],
          <Object>['closed', true, true, true, true, true]);
      expect(await users.refreshMyProjectState(held), isFalse, reason: 'nothing moved the second time');
      // `replaceable` alone moving (the same project, the same state): still a move, and the page repaints its edit.
      users.server.detail = _marked(replaceable: false);
      expect(await users.refreshMyProjectState(held), isTrue, reason: 'the edit goes: a repaint');
      expect(held.replaceable, isFalse);
      // A server before MC-S1 answers neither: the page holds false, false, and nothing moves.
      final AskedService plain = _live();
      users.server.detail = _live();
      expect(await users.refreshMyProjectState(plain), isFalse);
      expect(<bool>[plain.cancelledByModerator, plain.replaceable], <bool>[false, false]);
    });

    testWidgets('THE PROJECT PAGE, a push heard while it is on screen after a moderator cancelled the project: it reads the project again and draws the cancelled project — band, «ملغي», no offers door, the edit',
        (WidgetTester tester) async {
      final _Cubit users = _cubit(detail: _live());
      addTearDown(users.close);
      final AskedService held = _live();
      await _pumpWidget(tester, FullAskedServcePoge(askedService: held), cubit: users, withChat: true);
      expect(find.byKey(const ValueKey<String>('projectAllOffers'), skipOffstage: false), findsOneWidget, reason: 'CONTROL: live, it draws its offers door');
      expect(find.text(_banner), findsNothing);
      expect(find.text(_cancelled), findsNothing);

      users.server.detail = _marked();
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(find.text(_banner), findsOneWidget);
      expect(find.text(_cancelled), findsOneWidget);
      expect(find.text(_byReport), findsNothing);
      expect(find.byKey(const ValueKey<String>('projectAllOffers'), skipOffstage: false), findsNothing);
      expect(find.byTooltip(_editAndResend), findsOneWidget);
    });

    testWidgets('THE OFFERS PAGE, a push heard while it is on screen after a moderator cancelled the project: it reads the PROJECT again, not only the offers, and swaps the offers for «ملغي»',
        (WidgetTester tester) async {
      final _Cubit users = _cubit(detail: _live());
      addTearDown(users.close);
      await _pumpWidget(tester, ProjectOffersPage(askedService: _live()), cubit: users);
      expect(find.byType(ApplicationsSection), findsOneWidget, reason: 'CONTROL: live, it draws its offers');
      final int readsBefore = users.server.detailReads;

      users.server.detail = _marked();
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(users.server.detailReads, greaterThan(readsBefore), reason: 'the project was read again');
      expect(find.byType(ApplicationsSection), findsNothing);
      final Finder line = find.byKey(const ValueKey<String>('projectOffersTakenDown'));
      expect(find.descendant(of: line, matching: find.text(_cancelled)), findsOneWidget);
      expect(find.descendant(of: line, matching: find.text(_byReport)), findsNothing);
      expect(find.descendant(of: line, matching: find.text(_ownerLine)), findsOneWidget, reason: 'the page read again says what happened');
    });

    testWidgets('«طلباتي», a push heard while it is on screen after a moderator cancelled a project: the list is read again and the card says «ملغي», read-only, with the edit where replaceable',
        (WidgetTester tester) async {
      final _Cubit users = _cubit(rows: <Map<String, dynamic>>[_json(id: 'q1'), _json(id: 'q2')]);
      addTearDown(users.close);
      await _pumpWidget(tester, const MyRequestsPage(onlyMine: true), cubit: users);
      Finder card(String id) => find.byKey(ValueKey<String>('myProjectCard-$id'));
      expect(find.descendant(of: card('q1'), matching: find.text(_open)), findsOneWidget, reason: 'CONTROL: live');
      expect(find.byKey(const ValueKey<String>('myProjectEdit')), findsNothing);

      users.server.rows = <Map<String, dynamic>>[
        _json(id: 'q1', status: 'closed', takenDown: true, marked: true, cancelledAt: _stamp, replaceable: true),
        _json(id: 'q2'),
      ];
      final int readsBefore = users.server.listReads;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(users.server.listReads, greaterThan(readsBefore), reason: 'the list was read again');
      expect(find.descendant(of: card('q1'), matching: find.text(_cancelled)), findsOneWidget);
      expect(find.descendant(of: card('q1'), matching: find.text(_open)), findsNothing);
      expect(find.descendant(of: card('q1'), matching: find.text(_byReport)), findsNothing);
      expect(find.descendant(of: card('q2'), matching: find.text(_open)), findsOneWidget, reason: 'the other project is untouched');
      expect(find.byKey(const ValueKey<String>('myProjectEdit')), findsOneWidget, reason: 'the edit under the cancelled card alone');
    });
  });
}
