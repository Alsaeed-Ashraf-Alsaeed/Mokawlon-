// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «سحب العرض» on a card of «عروضي» when it is refused or never answers (offrw B2, push 4a; plan §13.1 items 6, 7; APP-RE,
// APP-FAIL-TIMEOUT): a 409 or a 404 says its sentence and the list is read again ONCE from its top; a 429 says it and reads
// NOTHING; no answer reads the list BEFORE it speaks, and the offer withdrawn in it is the withdrawal. And a withdrawal ANSWERED
// reads the list again once under its chip, so the offer leaves «نشط» and the chips keep their numbers (pathwalk seedT P13, 9 Dec 2026).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/my_offers_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-000000000001';

/// D19 and D12 as the server answers them, over [statuses] (one offer each, newest first): the list HONOURS its chip and its page
/// (a withdrawn offer is not in «نشط»; an offer past the first page is not in a reset's first page), and D12 answers an offer by its project.
class _Quotes implements ContractorQuotes {
  _Quotes({List<String> statuses = const <String>['pending'], this.pageSize = 50}) : _statuses = <String>[...statuses];

  final List<String> _statuses;
  final int pageSize;
  int _cursor = 0;

  /// The list reads, the D12 reads, the withdrawals asked, and the chip each list read was asked under.
  int reads = 0, quoteReads = 0, withdrawals = 0;
  final List<OfferFilter> filters = <OfferFilter>[];
  ApiException? refusal;
  bool landThenSilent = false;
  bool quoteReadFails = false;
  void Function()? onRead;
  void Function()? onQuoteRead;

  /// The offer the first test of this file withdraws: the only one, or the last.
  String get status => _statuses.last;

  String _projectOf(int i) => '$_project${i.toString().padLeft(2, '0')}';

  PageRow _row(int i) => PageRow(id: 'q-$i', data: <String, dynamic>{
        'contractorPhone': _me, 'contractorName': 'مقاول', 'status': _statuses[i], 'message': 'عرض', 'price': 42000,
        'projectApiId': _projectOf(i), 'date': '2026-11-10T08:00:00.000Z', 'projectSummary': 'مشروع رقم $i',
        'chip': _chipOf(_statuses[i]), 'lostToHire': false,
      });

  static String _chipOf(String status) => switch (status) {
        'pending' => 'open',
        'withdrawn' => 'withdrawn',
        _ => 'accepted',
      };

  @override
  Future<QueryPage> fetchMyOffers(
      {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async {
    reads++;
    filters.add(filter);
    onRead?.call();
    if (reset) _cursor = 0;
    final bool first = _cursor == 0;
    // The chip narrows the list on the server: only what it holds, and a page of it from the cursor.
    final List<int> held = <int>[
      for (int i = 0; i < _statuses.length; i++)
        if (filter == OfferFilter.all || _chipOf(_statuses[i]) == filter.name) i,
    ];
    final List<int> page = held.skip(_cursor).take(pageSize).toList();
    _cursor += page.length;
    return OffersPage(<PageRow>[for (final int i in page) _row(i)], exhausted: _cursor >= held.length, counts: first ? _counts() : null);
  }

  /// Every chip's count over every offer, as D19's first page sends it.
  OfferCounts _counts() => OfferCounts(<OfferFilter, int>{
        OfferFilter.all: _statuses.length,
        for (final OfferFilter f in <OfferFilter>[OfferFilter.open, OfferFilter.accepted, OfferFilter.withdrawn])
          f: _statuses.where((String s) => _chipOf(s) == f.name).length,
      });

  @override
  Future<void> withdrawOffer(MyOffer offer) async {
    withdrawals++;
    if (refusal != null) throw refusal!;
    for (int i = 0; i < _statuses.length; i++) {
      if (_projectOf(i) == offer.projectApiId) _statuses[i] = 'withdrawn';
    }
    if (landThenSilent) throw const ApiException(0, 'network');
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    quoteReads++;
    onQuoteRead?.call();
    if (quoteReadFails) throw const ApiException(0, 'network');
    for (int i = 0; i < _statuses.length; i++) {
      if (_projectOf(i) == project.apiId) return ServiceApplication.fromJson(_row(i).data);
    }
    return null;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
}

class _Contractor extends UsersCubit {
  _Contractor(_Quotes quotes) : super() {
    contractorQuotes = quotes;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _me;
}

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<_Quotes> _open(WidgetTester tester, {List<String> statuses = const <String>['pending'], int pageSize = 50}) async {
  tester.view
    ..physicalSize = const Size(412 * 2.625, 915 * 2.625)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Quotes quotes = _Quotes(statuses: statuses, pageSize: pageSize);
  final _Contractor users = _Contractor(quotes);
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) =>
        MaterialApp(home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage())),
  ));
  await _frames(tester);
  return quotes;
}

/// «سحب العرض» on the card, then the question's answer.
Future<void> _withdraw(WidgetTester tester) async {
  final Finder button = find.text('سحب العرض');
  expect(button, findsOneWidget, reason: 'the card\'s own button, before the question');
  await tester.ensureVisible(button);
  await _frames(tester, 3);
  await tester.tap(button);
  await _frames(tester, 6);
  await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, 'سحب العرض')));
  await _frames(tester, 8);
}

/// The number a chip draws, or null when it draws none.
String? _chipCount(WidgetTester tester, OfferFilter chip) {
  final Finder box = find.byKey(ValueKey<String>('offerChipCount:${chip.wire}'));
  if (box.evaluate().isEmpty) return null;
  return tester.widget<Text>(find.descendant(of: box, matching: find.byType(Text))).data;
}

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

void main() {
  setUp(() => userPhone = _me);

  testWidgets('EVERY 409 reason says ITS sentence and the list is read again once from its top (APP-RE)', (WidgetTester tester) async {
    for (final String reason in kApiConflictMessages.keys) {
      final _Quotes quotes = await _open(tester);
      quotes.refusal = _conflict(reason);
      final int before = quotes.reads;
      await _withdraw(tester);
      expect(quotes.withdrawals, 1, reason: '$reason: asked once');
      expect(find.text(kApiConflictMessages[reason]!), findsOneWidget, reason: '$reason: its sentence');
      expect(quotes.reads - before, 1, reason: '$reason: one read');
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    }
  });

  testWidgets('A 429 says its sentence and reads NOTHING; a 404 reads once', (WidgetTester tester) async {
    final _Quotes meter = await _open(tester);
    meter.refusal = const ApiException(429, 'withdraw_limit');
    final int beforeMeter = meter.reads;
    await _withdraw(tester);
    expect(find.text(kApiMessages['withdraw_limit']!), findsOneWidget);
    expect(meter.reads - beforeMeter, 0);
    await tester.pump(const Duration(seconds: 30));
    expect(meter.withdrawals, 1, reason: 'no automatic retry');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));

    final _Quotes gone = await _open(tester);
    gone.refusal = const ApiException(404, 'not_found');
    final int beforeGone = gone.reads;
    await _withdraw(tester);
    expect(find.text(kApiMessages['not_found']!), findsOneWidget);
    expect(gone.reads - beforeGone, 1);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('NO ANSWER, the withdrawal landed: the list is read first, shows it withdrawn, and the failed line is never said',
      (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    quotes.landThenSilent = true;
    final List<bool> spokenAtRead = <bool>[];
    quotes.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
    final int before = quotes.reads;
    await _withdraw(tester);
    await _frames(tester, 10);
    expect(quotes.withdrawals, 1);
    expect(quotes.reads - before, 1, reason: 'one read, before anything was said');
    expect(spokenAtRead, <bool>[false]);
    expect(find.text(kApiMessages['network']!), findsNothing);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('NO ANSWER, nothing written: the list is read first, still shows it pending, and the failed line is said',
      (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    quotes.refusal = const ApiException(0, 'network');
    final List<bool> spokenAtRead = <bool>[];
    quotes.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
    final int before = quotes.reads;
    await _withdraw(tester);
    expect(quotes.reads - before, 1);
    expect(spokenAtRead, <bool>[false]);
    expect(find.text(kApiMessages['network']!), findsOneWidget);
    expect(quotes.status, 'pending');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  // A-F1 (offrw B2 review): «عروضي»'s own list is FILTERED and PAGED. A withdrawal that landed and got no answer was judged by the offer
  // in the list a reset read: under «نشط» the withdrawn offer is not in it, and an offer past the first page is not in a reset's first
  // page. Both read as «not sent»: the network line was said, the card disappeared, and a retry from the project's page was 409
  // `quote_withdrawn`. The evidence is now a read of the offer ITSELF (one D12 read), then the list is reset.
  testWidgets('NO ANSWER under the «نشط» chip, the withdrawal landed: the offer itself is read, nothing failed is said, the list resets under the chip',
      (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester, statuses: <String>['pending', 'approved']);
    await tester.tap(find.byKey(const ValueKey<String>('offerChip:open')));
    await _frames(tester);
    expect(quotes.filters.last, OfferFilter.open, reason: 'CONTROL: the chip narrowed the list on the server');
    expect(find.text('مشروع رقم 1'), findsNothing, reason: 'CONTROL: the other offer is not held by the chip');
    quotes.landThenSilent = true;
    final List<bool> spokenAtRead = <bool>[];
    quotes.onQuoteRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
    final int listBefore = quotes.reads, quoteBefore = quotes.quoteReads;
    await _withdraw(tester);
    await _frames(tester, 10);
    expect(quotes.withdrawals, 1);
    expect(quotes.quoteReads - quoteBefore, 1, reason: 'one D12 read of the offer itself');
    expect(spokenAtRead, <bool>[false], reason: 'read before anything was said');
    expect(quotes.reads - listBefore, 1, reason: 'then the list is reset, once');
    expect(quotes.filters.last, OfferFilter.open, reason: 'the reset keeps the chip');
    expect(find.text(kApiMessages['network']!), findsNothing, reason: 'the withdrawal landed: nothing failed is said');
    expect(find.text('تعذر سحب العرض، حاول مرة أخرى'), findsNothing);
    expect(find.text('مشروع رقم 0'), findsNothing, reason: 'the withdrawn offer left the «نشط» list');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('NO ANSWER for an offer on the SECOND page, the withdrawal landed: judged by the offer itself, not by the first page a reset reads',
      (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester, statuses: <String>[...List<String>.filled(11, 'approved'), 'pending'], pageSize: 10);
    expect(find.text('مشروع رقم 11'), findsNothing, reason: 'CONTROL: the 12th offer is past the first page');
    await tester.drag(find.byType(ListView), const Offset(0, -8000));
    await _frames(tester, 12);
    expect(find.text('مشروع رقم 11'), findsOneWidget, reason: 'CONTROL: the second page was read as the list was scrolled');
    quotes.landThenSilent = true;
    final int listBefore = quotes.reads, quoteBefore = quotes.quoteReads;
    await _withdraw(tester);
    await _frames(tester, 10);
    expect(quotes.withdrawals, 1);
    expect(quotes.quoteReads - quoteBefore, 1);
    expect(quotes.reads - listBefore, 1, reason: 'the list resets to its first page, which does not hold the offer');
    expect(find.text(kApiMessages['network']!), findsNothing, reason: 'the withdrawal landed: nothing failed is said');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 6));
  });

  // pathwalk seedT P13 (9 Dec 2026), on the phone: a withdrawal the server ANSWERED left the offer under «نشط» (a card is drawn under the
  // chip the SERVER put it in, MyOffer.standing), the chips lost their numbers, and «عرض المزيد» stood under a list that was whole,
  // until the page was opened again.
  testWidgets('ANSWERED under the «نشط» chip: the list is read again once under the chip, the offer leaves «نشط», the chips keep their numbers, no «عرض المزيد»',
      (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester, statuses: <String>['pending', 'approved']);
    await tester.tap(find.byKey(const ValueKey<String>('offerChip:open')));
    await _frames(tester);
    expect(find.text('مشروع رقم 0'), findsOneWidget, reason: 'CONTROL: the offer is under «نشط»');
    expect(_chipCount(tester, OfferFilter.open), '1', reason: 'CONTROL: the chips drew the first page\'s numbers');
    expect(_chipCount(tester, OfferFilter.withdrawn), '0');
    final int before = quotes.reads;
    await _withdraw(tester);
    await _frames(tester, 10);
    expect(quotes.withdrawals, 1);
    expect(find.text('تم سحب عرضك'), findsOneWidget);
    expect(quotes.reads - before, 1, reason: 'the list is read again, once');
    expect(quotes.filters.last, OfferFilter.open, reason: 'under the chip it was on');
    expect(find.text('مشروع رقم 0'), findsNothing, reason: 'the withdrawn offer left «نشط»');
    expect(_chipCount(tester, OfferFilter.open), '0', reason: 'the chips drew the numbers read again');
    expect(_chipCount(tester, OfferFilter.withdrawn), '1');
    expect(find.text('عرض المزيد'), findsNothing, reason: 'the list is whole');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('NO ANSWER and the offer cannot be read either: nothing is known, so the failed line is said (CONTROL)', (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    quotes.landThenSilent = true;
    quotes.quoteReadFails = true;
    await _withdraw(tester);
    await _frames(tester, 10);
    expect(quotes.quoteReads, 1);
    expect(find.text(kApiMessages['network']!), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 6));
  });
}
