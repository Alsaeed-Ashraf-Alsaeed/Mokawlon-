// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer's path as the REAL pages hand it its words (offrw B6 fix; Design A, the owner, 23 Nov 2026: «I pick design A»): the
// customer's «العروض على هذا المشروع» (`ProjectOffersPage` over `ApplicationsSection`) and the contractor's «عرضي على هذا المشروع»
// (`MyQuotePage`). The widgets' own tests hand `QuoteJourney` and `NegotiationThread` a photograph directly, so a page that forgot to
// pass it on drew the stock picture with every one of them green (review B, L-8, mutants R5 and R6). Held here:
//   * B-L-8: the reader's OWN photograph reaches the bubbles the reader wrote, on both pages, and nobody else's does;
//   * A-F6: the customer's page holds ONE minute timer for the whole list of offers, not one per card;
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, +966552160052).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar;
import 'package:real_state/ui/widgets/quotes/minute_clock.dart' show kMinuteTick;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ef81';

const String _own = 'https://img.invalid/own.jpg';
const String _theirs = 'https://img.invalid/contractor-photo.jpg';
const String _posterSecret = 'https://img.invalid/poster-secret.jpg';

AskedService _row({required bool own}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerPhone': own ? _customer : '', 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'], 'applicationsCount': 3, 'posterFirstName': 'خالد',
      'customerImageUrl': _posterSecret,
    });

/// An offer with a message of each side: the contractor's counter, then the customer's, ten and five minutes before the page opens.
ServiceApplication _offer(int n) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-$n', 'contractorId': '01a0c1d2-0000-7000-8000-00000000ef8$n', 'contractorName': 'مقاول التجربة $n', 'contractorPhone': _contractor,
      'contractorImageUrl': _theirs, 'status': 'pending', 'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': 38000,
      'filedPrice': 40000, 'date': DateTime.now().subtract(const Duration(days: 2)).toUtc().toIso8601String(), 'negotiation': 'countered',
      'rounds': <Map<String, dynamic>>[
        <String, dynamic>{
          'by': 'contractor', 'kind': 'counter', 'price': 38000, 'note': 'هذا أقل سعر', 'durationDays': 0,
          'at': DateTime.now().subtract(const Duration(minutes: 10)).toUtc().toIso8601String(),
        },
        <String, dynamic>{
          'by': 'customer', 'kind': 'counter', 'price': 36000, 'note': 'ميزانيتي محدودة', 'durationDays': 0,
          'at': DateTime.now().subtract(const Duration(minutes: 5)).toUtc().toIso8601String(),
        },
      ],
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.count);
  final int count;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async =>
      QuotesOnPage(<ServiceApplication>[for (int n = 1; n <= count; n++) _offer(n)]);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => _offer(1);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ProjectReviews {
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async => const ReviewStanding(written: false, mayWrite: false);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Users extends UsersCubit {
  _Users(this.me, this.quotes) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    currentUserModel = UserModel(
      name: 'حساب', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: me,
      stars: '0', wasCustomer: me == _customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: _own, hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[],
    );
  }
  final String me;
  final _Quotes quotes;
  @override
  String get phone => me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => _row(own: false);
  @override
  Future<bool> refreshProjectState(AskedService project) async => false;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => me == _customer;
}

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, _Users users, Widget page) async {
  addTearDown(users.close);
  tester.view
    ..physicalSize = const Size(400 * 3, 6000 * 3)
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[BlocProvider<UsersCubit>.value(value: users), BlocProvider<ChatCubit>(create: (_) => ChatCubit())],
      child: MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: page)),
    ),
  ));
  await _frames(tester);
}

/// The picture urls of the bubbles the page draws, by the key their comment has: `talkNote<n>` on the customer's card, `quoteNote<n>` on
/// the contractor's page.
Map<String, String> _bubbleUrls(WidgetTester tester) => <String, String>{
      for (final Element e in find
          .byWidgetPredicate((Widget w) => w.key is ValueKey<String> && ((w.key! as ValueKey<String>).value.startsWith('talkNote') || (w.key! as ValueKey<String>).value.startsWith('quoteNote')))
          .evaluate())
        (e.widget.key! as ValueKey<String>).value:
            tester.widget<RemoteAvatar>(find.descendant(of: find.byWidget(e.widget), matching: find.byType(RemoteAvatar))).url,
    };

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  group('B-L-8: the reader\'s OWN photograph reaches the bubbles the reader wrote, on the real pages', () {
    testWidgets('the customer\'s page: her bubble draws her own photograph, the contractor\'s draws his', (WidgetTester tester) async {
      userPhone = _customer;
      await _pump(tester, _Users(_customer, _Quotes(1)), ProjectOffersPage(askedService: _row(own: true)));
      final Map<String, String> urls = _bubbleUrls(tester);
      // The offer sent (0), the contractor's counter (1), the customer's counter (2).
      expect(urls, <String, String>{'talkNote1': _theirs, 'talkNote2': _own});
      expect(urls.values, isNot(contains(_posterSecret)), reason: 'the project\'s poster photograph is nobody\'s bubble');
    });

    testWidgets('the contractor\'s page: his bubble draws his own photograph, the customer\'s draws the stock picture (no url at all)', (WidgetTester tester) async {
      userPhone = _contractor;
      await _pump(tester, _Users(_contractor, _Quotes(1)), MyQuotePage(askedService: _row(own: false)));
      final Map<String, String> urls = _bubbleUrls(tester);
      expect(urls, <String, String>{'quoteNote1': _own, 'quoteNote2': ''});
      expect(urls.values, isNot(contains(_posterSecret)), reason: 'the project carries it; the contractor\'s side is never given it');
    });
  });

  group('A-F6: the customer\'s offers page holds ONE minute timer however many offers it lists', () {
    /// The periodic timers of a minute that are made while [body] runs.
    Future<int> minuteTimersMade(Future<void> Function() body) async {
      int made = 0;
      await runZoned(
        body,
        zoneSpecification: ZoneSpecification(
          createPeriodicTimer: (Zone self, ZoneDelegate parent, Zone zone, Duration period, void Function(Timer) f) {
            if (period == kMinuteTick) made++;
            return parent.createPeriodicTimer(zone, period, f);
          },
        ),
      );
      return made;
    }

    for (final int offers in <int>[1, 3]) {
      testWidgets('$offers offer${offers == 1 ? '' : 's'} listed: one timer', (WidgetTester tester) async {
        userPhone = _customer;
        final int made = await minuteTimersMade(
            () => _pump(tester, _Users(_customer, _Quotes(offers)), ProjectOffersPage(askedService: _row(own: true))));
        expect(find.byKey(const ValueKey<String>('talkMove1')), findsNWidgets(offers), reason: 'CONTROL: every offer drew its path');
        expect(made, 1, reason: '$offers cards, one clock above them');
        // A minute later every card is drawn again by that one timer, and nothing breaks (what the dates SAY after a minute is the path
        // tests' to hold, on a clock they can move: the real clock does not move under a fake one).
        await tester.pump(const Duration(minutes: 1));
        expect(find.byKey(const ValueKey<String>('talkMove1')), findsNWidgets(offers));
        expect(tester.takeException(), isNull);
      });
    }
  });
}
