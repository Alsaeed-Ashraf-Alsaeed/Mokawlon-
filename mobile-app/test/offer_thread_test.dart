// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The publisher's project page (the owner, 16 Nov 2026, first-hand; plan approved «1-yes 2-yes 3-ok»): no map card and no
// «جاهز للتسعير» for the publisher (a contractor keeps the readiness). The offers hang off one line from the card above, a
// branch into each offer, ending at the last offer (Facebook-replies style) — on their own page since 17 Nov 2026
// («العروض على هذا المشروع», under the project's strip), and with no cheapest/average bar to branch into (the owner, the
// same day: «remove the offers comparison card»).
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/offer_thread.dart';

const String _me = '+966500000001';

AskedService _project({required bool mine}) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cc01', 'customerName': '', 'customerImageUrl': '',
      'customerPhone': mine ? _me : '', 'date': DateTime.now().toUtc().toIso8601String(), 'isOpen': true, 'status': 'open',
      'location': 'الرياض', 'districtName': 'الملقا', 'projectType': 'bathroom', 'contractScope': 'supplyAndInstall',
      'serviceDetails': 'ترميم حمام', 'services': <String>['سباك'], 'applicationsCount': 3, 'images': <String>[],
      'lat': 24.8, 'lng': 46.6, 'specs': <String, dynamic>{'bathroomSubType': 'حمام عائلي مشترك', 'replumb': true},
    });

ServiceApplication _offer(String id, num price) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': id, 'contractorId': 'c-$id', 'contractorName': 'مقاول $id', 'contractorPhone': '', 'status': 'pending',
      'message': 'عرض', 'price': price, 'durationDays': 21, 'vat': 'included', 'date': DateTime.now().toUtc().toIso8601String(),
    });

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _Cubit extends UsersCubit {
  _Cubit(List<ServiceApplication> rows, {required bool customer}) {
    contractorQuotes = _Quotes(rows);
    customerQuotes = _Quotes(rows);
    currentUserModel =
        UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مستخدم', 'phone': _me, 'wasCustomer': customer});
  }
  @override
  String get phone => _me;
  @override
  Future<AskedService?> mineDetail(AskedService request) async => request;
  @override
  Future<AskedService?> mineDetailById(String id) async => null;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
}

/// The project page; with [offers], the publisher's «العروض على هذا المشروع» instead, where the offers are.
Future<void> _pump(WidgetTester tester, {required bool mine, List<ServiceApplication>? rows, bool offers = false}) async {
  isGuestUser = false;
  userPhone = _me;
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = const Size(400 * 3, 4000 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>(create: (_) => _Cubit(rows ?? <ServiceApplication>[], customer: mine)),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: offers
              ? ProjectOffersPage(askedService: _project(mine: mine))
              : FullAskedServcePoge(askedService: _project(mine: mine)),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Records what a painter draws.
class _Canvas implements Canvas {
  final List<(Offset, Offset)> lines = <(Offset, Offset)>[];
  int paths = 0;
  @override
  void drawLine(Offset p1, Offset p2, Paint paint) => lines.add((p1, p2));
  @override
  void drawPath(ui.Path path, Paint paint) => paths++;
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

void main() {
  final List<ServiceApplication> three = <ServiceApplication>[_offer('a', 36000), _offer('b', 32500), _offer('c', 41000)];

  testWidgets('THE THREAD: the heading on the line, a branch into each offer and into nothing else, the line ending at the '
      'last offer only', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: three, offers: true);
    final List<OfferThreadRow> rows = tester.widgetList<OfferThreadRow>(find.byType(OfferThreadRow)).toList();
    expect(rows.where((OfferThreadRow r) => r.branch).length, 3, reason: 'three offers, and no comparison bar');
    expect(rows.where((OfferThreadRow r) => r.last).length, 1);
    expect(rows.lastWhere((OfferThreadRow r) => r.branch).last, isTrue, reason: 'the line ends at the last offer');
    for (final String id in <String>['a', 'b', 'c']) {
      expect(find.byKey(ValueKey<String>('offerThreadOffer-api:$id')), findsOneWidget, reason: id);
    }
    expect(find.byKey(const ValueKey<String>('offerThreadSummary')), findsNothing, reason: 'no «مقارنة العروض»');
    expect(find.text('مقارنة العروض'), findsNothing);
    // The line starts where the section starts: right under the card above (the project's strip), no gap.
    expect(tester.getRect(find.byKey(const ValueKey<String>('offerThreadHeading'))).top,
        tester.getRect(find.byType(ApplicationsSection)).top);
  });

  testWidgets('NO OFFERS, NO LINE: the heading and «لا توجد عروض بعد» as before', (WidgetTester tester) async {
    await _pump(tester, mine: true, offers: true);
    expect(find.text('لا توجد عروض بعد'), findsOneWidget);
    expect(find.byType(OfferThreadRow), findsNothing);
    expect(find.text('العروض المقدمة (0)'), findsOneWidget);
  });

  testWidgets('ONE OFFER: one branch', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: <ServiceApplication>[_offer('a', 36000)], offers: true);
    expect(tester.widgetList<OfferThreadRow>(find.byType(OfferThreadRow)).where((OfferThreadRow r) => r.branch).length, 1);
    expect(find.byKey(const ValueKey<String>('offerThreadSummary')), findsNothing);
  });

  testWidgets('THE PUBLISHER sees no map card and no «جاهز للتسعير»; a contractor keeps the readiness', (WidgetTester tester) async {
    await _pump(tester, mine: true, rows: three);
    expect(find.byKey(const ValueKey<String>('projectMapCard')), findsNothing);
    expect(find.byKey(const ValueKey<String>('projectReadinessCard')), findsNothing);
    // The publisher's own row carries the pin, and their page draws no location card.
    expect(find.byKey(const ValueKey<String>('projectSiteMapCard')), findsNothing);
    await _pump(tester, mine: false);
    expect(find.byKey(const ValueKey<String>('projectReadinessCard')), findsOneWidget);
    // A contractor whose read carries the pin (the server tells the hired one alone) gets «موقع المشروع».
    expect(find.byKey(const ValueKey<String>('projectSiteMapCard')), findsOneWidget);
  });

  testWidgets('NO OFFER EXPIRES: a seven-day offer sent on 3 Nov still carries «قبول» (the owner, 16 Nov 2026: «the offer '
      'should never expire»)', (WidgetTester tester) async {
    final ServiceApplication old = ServiceApplication.fromJson(<String, dynamic>{
      ..._offer('old', 160000).toJson(), 'apiId': 'old', 'validDays': 7, 'date': '2026-11-03T12:07:33.373Z',
    });
    await _pump(tester, mine: true, rows: <ServiceApplication>[old], offers: true);
    final Finder offer = find.byKey(const ValueKey<String>('offerThreadOffer-api:old'));
    expect(offer, findsOneWidget);
    expect(find.descendant(of: offer, matching: find.text('قبول')), findsOneWidget);
    expect(find.textContaining('انتهى سريان السعر'), findsNothing);
  });

  test('THE PAINTER: a line down the gutter\'s middle on the start side (the right, in Arabic); a branch adds the elbow; '
      'the last branch stops the line at it; a plain row is a straight line through', () {
    OfferThreadPainter p({bool branch = false, bool last = false, bool rtl = true}) => OfferThreadPainter(
        rtl: rtl, gutter: 28, branchAt: 34, branch: branch, last: last, colour: const Color(0xFF000000));
    const Size size = Size(400, 120);
    final _Canvas plain = _Canvas();
    p().paint(plain, size);
    expect(plain.lines, <(Offset, Offset)>[(const Offset(386, 0), const Offset(386, 120))]);
    expect(plain.paths, 0);
    final _Canvas branch = _Canvas();
    p(branch: true).paint(branch, size);
    expect(branch.lines.single.$2.dy, 120, reason: 'a middle branch: the line goes on past it');
    expect(branch.paths, 1);
    final _Canvas last = _Canvas();
    p(branch: true, last: true).paint(last, size);
    expect(last.lines.single.$2.dy, lessThan(34), reason: 'the last branch: the line stops at its elbow');
    final _Canvas ltr = _Canvas();
    p(rtl: false).paint(ltr, size);
    expect(ltr.lines.single.$1.dx, 14);
  });
}
