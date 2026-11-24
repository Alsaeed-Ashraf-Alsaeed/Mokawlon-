// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «سحب العرض» on a card of «عروضي» when it is refused or never answers (offrw B2, push 4a; plan §13.1 items 6, 7; APP-RE,
// APP-FAIL-TIMEOUT): a 409 or a 404 says its sentence and the list is read again ONCE from its top; a 429 says it and reads
// NOTHING; no answer reads the list BEFORE it speaks, and the offer withdrawn in it is the withdrawal.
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

class _Quotes implements ContractorQuotes {
  String status = 'pending';
  int reads = 0, withdrawals = 0;
  ApiException? refusal;
  bool landThenSilent = false;
  void Function()? onRead;

  PageRow get _row => PageRow(id: 'q-1', data: <String, dynamic>{
        'contractorPhone': _me, 'contractorName': 'مقاول', 'status': status, 'message': 'عرض', 'price': 42000,
        'projectApiId': _project, 'date': '2026-11-10T08:00:00.000Z', 'projectSummary': 'تركيب مظلة سيارات',
        'chip': status == 'pending' ? 'open' : 'withdrawn', 'lostToHire': false,
      });

  @override
  Future<QueryPage> fetchMyOffers(
      {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async {
    reads++;
    onRead?.call();
    return OffersPage(<PageRow>[_row], exhausted: true);
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async {
    withdrawals++;
    if (refusal != null) throw refusal!;
    status = 'withdrawn';
    if (landThenSilent) throw const ApiException(0, 'network');
  }

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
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

Future<_Quotes> _open(WidgetTester tester) async {
  tester.view
    ..physicalSize = const Size(412 * 2.625, 915 * 2.625)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Quotes quotes = _Quotes();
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
}
