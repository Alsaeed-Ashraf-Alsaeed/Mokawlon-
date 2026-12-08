// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the tests of the schedule talk's pages share (offrw B2c, push 4b): the offer as JSON the store keeps and every read parses again (so a
// move the fake lands changes what the page reads next, as the server does), one store for both sides, a cubit for each, and the page.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/api/schedule_moves.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/schedule_round_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/applications_section.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String schedContractor = '+966552160050', schedCustomer = '+966552160053';
const String schedProject = '01a0c1d2-0000-7000-8000-00000000ee41';

/// «Today» of every schedule test: 25 November 2026, 12:00 in Riyadh.
final DateTime schedNow = DateTime.utc(2026, 11, 25, 9);

String schedAgo(int h) => schedNow.subtract(Duration(hours: h)).toIso8601String();

Map<String, dynamic> schedRow(int ordinal, String kind, String by,
        {String? start, String? end, String note = '', List<List<String>>? stages, Map<String, dynamic>? more}) =>
    <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'by': by, 'startsOn': start, 'endsOn': end, 'wasStartsOn': null, 'wasEndsOn': null, 'shiftDays': null,
      'stageDates': stages == null ? null : <Map<String, dynamic>>[for (final List<String> s in stages) <String, dynamic>{'stageKey': s[0], 'endsOn': s[1]}],
      'note': note, 'at': schedAgo(10 - ordinal), ...?more,
    };

/// The offer as the server holds it: 40,000, from 1 to 31 December, two milestones; [talk] is its schedule.
Map<String, dynamic> schedOffer({
  List<Map<String, dynamic>> talk = const <Map<String, dynamic>>[],
  String id = 'q1',
  String status = 'pending',
  num price = 40000,
  String start = '2026-12-01',
  String end = '2026-12-31',
  bool stages = true,
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
}) =>
    <String, dynamic>{
      'apiId': id, 'contractorId': '01a0c1d2-0000-7000-8000-00000000ee51', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': status,
      'message': 'عرض $id', 'price': price, 'date': schedAgo(40), 'negotiation': rounds.isEmpty ? 'none' : 'countered', 'rounds': rounds,
      if (start.isNotEmpty) 'startsOn': start,
      if (end.isNotEmpty) 'endsOn': end,
      'schedule': talk,
      if (stages)
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 20000, 'endsOn': '2026-12-15'},
          <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 20000, 'endsOn': end.isEmpty ? '' : end},
        ],
    };

/// What the server does with a move (0514's `application_schedule`), on the offer as JSON: a proposal appends its row (a contractor's with every
/// milestone's end); a refusal appends its row; an ACCEPTANCE appends its row (the dates it adopted, the ones it replaced, the days a lapsed start
/// moved them by) and writes the proposal's dates onto the offer, and the milestones' ends it carries (the contractor's proposal's, or his fit of the
/// customer's), each moved by the same days. The actor is the side the waiting proposal was not from; a first proposal is the contractor's page's.
void schedServerTakes(SchedStore store) => store.onMove = (ScheduleDraft d, Map<String, dynamic> offer) {
      final List<Map<String, dynamic>> talk = <Map<String, dynamic>>[...(offer['schedule'] as List<dynamic>).cast<Map<String, dynamic>>()];
      final Map<String, dynamic>? last = talk.isEmpty ? null : talk.last;
      final String by = last == null ? 'contractor' : (last['by'] == 'customer' ? 'contractor' : 'customer');
      final int n = talk.length + 1;
      List<List<String>>? listOf(Iterable<StageDate>? s) => s == null ? null : <List<String>>[for (final StageDate x in s) <String>[x.stageKey, x.endsOn]];
      switch (d.kind) {
        case ScheduleKind.proposed:
          talk.add(schedRow(n, 'proposed', by, start: d.startsOn, end: d.endsOn, note: d.note, stages: by == 'contractor' ? listOf(d.stageDates) : null));
        case ScheduleKind.refused:
          talk.add(schedRow(n, 'refused', by, note: d.note));
        case ScheduleKind.accepted:
          final String start = last!['startsOn'] as String, end = last['endsOn'] as String;
          final String wasStart = offer['startsOn'] as String, wasEnd = offer['endsOn'] as String;
          // A proposal accepted after its START has passed moves every date forward to start today; a start it did not move is the offer's own.
          final int shift = start != wasStart && start.compareTo(schedToday) < 0 ? schedDaysBetween(start, schedToday) : 0;
          final List<StageDate> src = by == 'contractor'
              ? (d.stageDates ?? const <StageDate>[])
              : <StageDate>[
                  for (final Map<String, dynamic> e in (last['stageDates'] as List<dynamic>? ?? const <dynamic>[]).cast<Map<String, dynamic>>())
                    StageDate(e['stageKey'] as String, e['endsOn'] as String),
                ];
          final List<StageDate> adopted = <StageDate>[for (final StageDate x in src) StageDate(x.stageKey, schedDayPlus(x.endsOn, shift))];
          talk.add(schedRow(n, 'accepted', by, start: schedDayPlus(start, shift), end: schedDayPlus(end, shift), note: d.note,
              stages: adopted.isEmpty ? null : listOf(adopted),
              more: <String, dynamic>{'wasStartsOn': wasStart, 'wasEndsOn': wasEnd, 'shiftDays': shift}));
          offer['startsOn'] = schedDayPlus(start, shift);
          offer['endsOn'] = schedDayPlus(end, shift);
          final Map<String, String> ends = <String, String>{for (final StageDate x in adopted) x.stageKey: x.endsOn};
          if (offer['proposedStages'] case final List<dynamic> stages) {
            offer['proposedStages'] = <Map<String, dynamic>>[
              for (final Map<String, dynamic> s in stages.cast<Map<String, dynamic>>()) <String, dynamic>{...s, if (ends[s['id']] case final String e) 'endsOn': e},
            ];
          }
      }
      offer['schedule'] = talk;
    };

/// [schedNow]'s day in Riyadh, and day arithmetic on `YYYY-MM-DD` days.
const String schedToday = '2026-11-25';
String schedDayPlus(String day, int n) => DateTime.utc(int.parse(day.substring(0, 4)), int.parse(day.substring(5, 7)), int.parse(day.substring(8, 10)) + n)
    .toIso8601String()
    .substring(0, 10);
int schedDaysBetween(String from, String to) => DateTime.parse('${to}T00:00:00Z').difference(DateTime.parse('${from}T00:00:00Z')).inDays;

/// One store for both sides of the quote and the schedule door. The offer is JSON; a move runs [onMove] (what the server does to it), and
/// every read parses it again.
class SchedStore implements ContractorQuotes, CustomerQuotes, QuoteNegotiation, ScheduleMoves {
  SchedStore(this.offer);
  Map<String, dynamic> offer;
  final List<ScheduleDraft> sent = <ScheduleDraft>[];
  final List<String> approved = <String>[];
  int reads = 0;

  /// 0515 (B3): every hire the page SENT, and the refusals the server answers the next ones with, in order (each may move the server's offer as it
  /// refuses: the contractor filed something a moment ago). With none queued a hire lands.
  int approveAttempts = 0;
  final List<({ApiException refusal, void Function()? during})> approveRefusals = <({ApiException refusal, void Function()? during})>[];

  /// The next reads fail (no answer), or answer a list without the offer in it (it is gone from the page's list).
  bool failReads = false;
  bool readsBringNoOffer = false;

  /// Reads held ON THE WIRE (0515, B-L-2): each read of the list takes the next gate and waits for it before it answers, so a test can start a newer
  /// read while an older one is out and let them end in the order it chooses. `failReads` is looked at AFTER the gate, when the read answers.
  final List<Completer<void>> holds = <Completer<void>>[];

  /// The project's list as PAGES (JSON, parsed on every read), a cursor naming the next one: for a list in which the offer sits past the first page.
  List<List<Map<String, dynamic>>>? pages;
  ApiException? failWith;
  bool landThenSilent = false;
  void Function(ScheduleDraft draft, Map<String, dynamic> offer)? onMove;
  final List<String> rounds = <String>[];

  ServiceApplication get parsed => ServiceApplication.fromJson(offer);

  @override
  Future<List<ScheduleRound>> moveSchedule(AskedService project, ServiceApplication quote, ScheduleDraft draft) async {
    if (failWith != null) throw failWith!;
    sent.add(draft);
    onMove?.call(draft, offer);
    if (landThenSilent) throw const ApiException(0, 'network');
    return scheduleRoundsFrom(offer['schedule']);
  }

  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    reads++;
    if (holds.isNotEmpty) await holds.removeAt(0).future;
    if (failReads) throw const ApiException(0, 'network');
    final List<List<Map<String, dynamic>>>? paged = pages;
    if (paged != null) {
      final int at = after == null ? 0 : after.token as int;
      return QuotesOnPage(
        <ServiceApplication>[for (final Map<String, dynamic> m in paged[at]) ServiceApplication.fromJson(m)],
        next: at + 1 < paged.length ? PageCursor(at + 1) : null,
      );
    }
    return QuotesOnPage(readsBringNoOffer ? <ServiceApplication>[] : <ServiceApplication>[parsed]);
  }

  /// D18 (offrw B6b): the hire's checked read, ONE offer by its id, apart from the page's list reads (`reads`: a hire's check reads no list). [holdsOne]
  /// holds the next reads on the wire as [holds] does the list's; [failOneRead] throws (no answer); [oneReadFindsNothing] answers 404 (null).
  int oneReads = 0;
  final List<String> asked = <String>[];
  final List<Completer<void>> holdsOne = <Completer<void>>[];
  bool failOneRead = false;
  bool oneReadFindsNothing = false;
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async {
    oneReads++;
    asked.add(quote.apiId);
    if (holdsOne.isNotEmpty) await holdsOne.removeAt(0).future;
    if (failOneRead) throw const ApiException(0, 'network');
    return oneReadFindsNothing || quote.apiId != offer['apiId'] ? null : parsed;
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    return ServiceApplication.fromJson(<String, dynamic>{...offer, 'contractorPhone': schedContractor});
  }

  @override
  Future<void> fileRound(AskedService project, ServiceApplication quote, QuoteRound round, NegotiationStatus next,
      {List<ProposedStage>? stages, List<num>? lineAmounts, int? seenRounds}) async {
    rounds.add('${round.by.name}|${round.kind.name}|${round.price}');
    final List<Map<String, dynamic>> r = <Map<String, dynamic>>[...(offer['rounds'] as List<dynamic>).cast<Map<String, dynamic>>()];
    r.add(<String, dynamic>{'by': round.by.name, 'kind': round.kind.name, 'price': round.price, 'note': round.note, 'at': schedAgo(0)});
    offer['rounds'] = r;
  }

  @override
  Future<void> setVisit(AskedService project, ServiceApplication quote,
          {required SiteVisitStatus status, required String visitAt, required String proposedBy}) async {}
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {
    approveAttempts++;
    if (approveRefusals.isNotEmpty) {
      final ({ApiException refusal, void Function()? during}) next = approveRefusals.removeAt(0);
      next.during?.call();
      throw next.refusal;
    }
    approved.add(quote.quoteKey);
    offer['status'] = 'approved';
  }

  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {}
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class SchedCubit extends UsersCubit {
  SchedCubit(SchedStore store, this.me) : super() {
    contractorQuotes = store;
    customerQuotes = store;
    quoteNegotiation = store;
    scheduleMoves = store;
    currentUserModel = UserModel(
      name: me == schedCustomer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: me, stars: '0', wasCustomer: me == schedCustomer, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final String me;
  @override
  String get phone => me;
}

AskedService schedOwnProject({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': schedProject, 'customerPhone': schedCustomer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });

AskedService schedPublicProject({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': schedProject, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });

Future<void> schedFrames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> schedPump(WidgetTester tester, AskedService row, UsersCubit cubit,
    {Size size = const Size(400, 900), double scale = 1.0, Listenable? readsAgain}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = size;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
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
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row, readsAgain: readsAgain))),
          ),
        ),
      ),
    ),
  ));
  await schedFrames(tester, 4);
}

Future<void> schedTap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await schedFrames(tester, 4);
  await tester.tap(f);
  await schedFrames(tester);
}

Finder key(String k) => find.byKey(ValueKey<String>(k));
