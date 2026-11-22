// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The quote section on a row the API answered (H5-1b-3): a contractor reads their own quote and
// files or re-files it through the seam, and a pending quote draws its site visit, thread and round.
// The plan card beside an accepted quote opens the API's schedule by the project's address, as the
// contractor's side (E-2); a guest is drawn nothing.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee03';

class _Quotes implements ContractorQuotes {
  _Quotes({this.mine});
  final ServiceApplication? mine;
  final List<String> asked = <String>[];
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    asked.add('${project.apiId}|$contractorPhone');
    return mine;
  }

  int filed = 0;
  ServiceApplication? last;

  /// Held open by a test that watches the button while the offer is still going.
  Completer<bool>? gate;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    filed++;
    last = application;
    if (gate == null) return true;
    return gate!.future;
  }
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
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

/// [status] `inProgress` once a quote on it is accepted: the hire moves the project there, and the
/// schedule's door is drawn only on a project in progress or completed (the site's rule).
AskedService _apiRow({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });

/// A pending quote with the customer's counter on the table — so a store that negotiates has a
/// round to answer, a site visit to propose and a thread to show.
ServiceApplication _pending() => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر', 'price': 42000, 'status': 'pending',
      'date': '2026-09-25T10:00:00.000Z', 'negotiation': 'countered',
      'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000}],
    });
ServiceApplication _approved() => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر', 'price': 42000, 'status': 'approved',
      'date': '2026-09-25T10:00:00.000Z',
    });

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            // What the app provides above every page; its store is the API's.
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

/// A filed quote's ✓ is held on the sheet for [kQuoteSentHold] before it closes: run that out, so
/// the test ends on a closed sheet and no timer is left pending.
Future<void> _sentAndClosed(WidgetTester tester) async {
  await tester.pump(kQuoteSentHold);
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late bool wasGuest;
  setUp(() => wasGuest = isGuestUser);
  tearDown(() => isGuestUser = wasGuest);

  testWidgets('A CONTRACTOR ON AN API ROW with no quote yet: «تقديم عرض سعر», and their quote asked of the seam by the project\'s address', (WidgetTester tester) async {
    isGuestUser = false;
    final _Quotes quotes = _Quotes();
    await _pump(tester, _apiRow(), _Contractor(quotes));
    expect(find.text('تقديم عرض سعر'), findsOneWidget);
    expect(quotes.asked, <String>['$_p1|$_me']);
  });

  testWidgets('THE CONTROL — the same quote on a store that negotiates: the instrument sees the site visit, the thread and the round', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _apiRow(), _Contractor(_Quotes(mine: _pending())));
    expect(find.byType(SiteVisitCard), findsOneWidget);
    // The exchange is design C's path now («مسار عرضك», 16 Nov 2026): the customer's round is a step of it.
    // price talks (owner 18 Nov): the moves read as sentences, the card's words («اقترح العميل …», «اقترحتَ …», «بانتظار رد المقاول»).
    expect(find.textContaining('اقترح العميل'), findsOneWidget);
    // price talks (owner 18 Nov): «سعر آخر» is one of the three answers, where «اقترح سعراً آخر» stood under two.
    expect(find.text('سعر آخر'), findsOneWidget);
  });

  testWidgets('AN ACCEPTED QUOTE draws no payment plan\'s card: the project\'s milestones replace it, agreed in its chat (the owner, '
      '18 Nov 2026) (API)', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _apiRow(status: 'inProgress'), _Contractor(_Quotes(mine: _approved())));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'CONTROL: the accepted quote itself is still shown');
    expect(find.byType(PlanEntryCard), findsNothing, reason: 'the old plan\'s door, retired');
  });

  testWidgets('A GUEST on an API row is drawn nothing by the section, and nothing is asked', (WidgetTester tester) async {
    isGuestUser = true;
    final _Quotes quotes = _Quotes();
    await _pump(tester, _apiRow(), _Contractor(quotes));
    expect(find.text('تقديم عرض سعر'), findsNothing);
    expect(quotes.asked, isEmpty);
  });


  // The sheet's frame (owner, 14 Nov 2026: «too high … add safe margin above … way better looking»),
  // drawn in the phone's own face: a 1080x2400 screen at 2.625, with its status bar.
  group('THE QUOTE SHEET\'S FRAME, on a phone with a status bar', () {
    const double statusBar = 24; // logical pixels
    Future<void> openOnPhone(WidgetTester tester, _Quotes quotes) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      tester.view.padding = const FakeViewPadding(top: statusBar * 2.625, bottom: 16 * 2.625);
      tester.view.viewPadding = const FakeViewPadding(top: statusBar * 2.625, bottom: 16 * 2.625);
      addTearDown(tester.view.reset);
      isGuestUser = false;
      await _pump(tester, _apiRow(), _Contractor(quotes));
      await tester.scrollUntilVisible(find.text('تقديم عرض سعر'), 200);
      await tester.tap(find.text('تقديم عرض سعر'));
      for (int i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('it stops below the status bar, at most 90% of the screen high, with the project still in view above it', (WidgetTester tester) async {
      await openOnPhone(tester, _Quotes());
      final Size screen = tester.view.physicalSize / tester.view.devicePixelRatio;
      final Rect sheet = tester.getRect(find.byType(QuoteFormSheet));
      expect(sheet.top, greaterThanOrEqualTo(statusBar), reason: 'the title was drawn beside the clock');
      expect(sheet.height, lessThanOrEqualTo(screen.height * 0.9 + 0.5));
      expect(sheet.top, greaterThan(screen.height * 0.1 - 0.5), reason: 'a strip of the project shows above the sheet');
    });

    testWidgets('«إرسال العرض» and what is wrong with the form are on screen without scrolling the form', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      final Size screen = tester.view.physicalSize / tester.view.devicePixelRatio;
      final Finder send = find.text('إرسال العرض');
      expect(tester.getRect(send).bottom, lessThanOrEqualTo(screen.height), reason: 'the send button sat at the end of the scroll');
      await tester.tap(send); // no ensureVisible: it is on screen as the sheet opens
      await tester.pump();
      final Finder error = find.text('اكتب رسالة أوضح للعميل');
      expect(error, findsOneWidget);
      expect(tester.getRect(error).bottom, lessThanOrEqualTo(tester.getRect(send).top), reason: 'the error sits over the button, in view');
      expect(quotes.filed, 0);
    });

    Finder hinted(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
    String textOf(WidgetTester tester, Finder f) => tester.widget<TextField>(f).controller!.text;
    Finder keyed(String key) => find.byKey(ValueKey<String>(key));
    Future<void> typeIn(WidgetTester tester, Finder f, String text) async {
      await tester.ensureVisible(f);
      await tester.enterText(f, text);
      await tester.pump();
    }
    Future<void> tapText(WidgetTester tester, String text) async {
      await tester.ensureVisible(find.text(text));
      await tester.tap(find.text(text));
      for (int i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }
    const String message = 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر وما لا يشمله';

    /// An offer filed with a period and two dated milestones, its start [startsIn] days from today in Riyadh; in «سعر بالبنود»
    /// with two lines, or with [total] a typed total and no lines.
    ServiceApplication dated({int startsIn = 3, String negotiation = 'none', List<Map<String, dynamic>>? rounds, bool total = false}) {
      final String from = quoteDayPlus(riyadhToday(), startsIn), to = quoteDayPlus(from, 29), mid = quoteDayPlus(from, 9);
      return ServiceApplication.fromJson(<String, dynamic>{
        'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر بجودة عالية', 'price': 90000, 'status': 'pending',
        'date': '2026-09-25T10:00:00.000Z', 'priceMode': total ? 'total' : 'parts', 'startsOn': from, 'endsOn': to,
        'warranty': 'سنتان على العزل', 'negotiation': negotiation, if (rounds != null) 'rounds': rounds,
        'priceLines': total
            ? <Map<String, dynamic>>[]
            : <Map<String, dynamic>>[<String, dynamic>{'label': 'المصنعية', 'amount': 50000}, <String, dynamic>{'label': 'المواد', 'amount': 40000}],
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'id': 'p1', 'title': 'الأساسات', 'amount': 30000, 'durationDays': 10, 'note': '', 'endsOn': mid},
          <String, dynamic>{'id': 'p2', 'title': 'التشطيب', 'amount': 60000, 'durationDays': 20, 'note': '', 'endsOn': to},
        ],
      });
    }
    Future<void> openEdit(WidgetTester tester, _Quotes quotes) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      isGuestUser = false;
      await _pump(tester, _apiRow(), _Contractor(quotes));
      await tester.scrollUntilVisible(find.text('تعديل عرضك'), 200);
      await tapText(tester, 'تعديل عرضك');
    }
    Finder amountIn(String key) => keyed(key);

    // The owner, 20 Nov 2026: «two types to decide the price total or parts». Asserted on what is FILED, and on the screen.
    testWidgets('«سعر إجمالي» | «سعر بالبنود»: switching loses nothing typed, a typed total is never overwritten, and «سعر بالبنود» '
        'files its lines\' sum as the price, the lines as the offer\'s own', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      await typeIn(tester, keyed('quote-total'), '100000');
      expect(textOf(tester, keyed('quote-total')), '100,000', reason: 'grouped as it is typed');
      await typeIn(tester, keyed('quote-line-amount-0'), '60000');
      await typeIn(tester, keyed('quote-line-amount-1'), '٣٠٠٠٠');
      expect(textOf(tester, keyed('quote-line-amount-1')), '30,000', reason: 'Arabic digits taken as typed');
      await tapText(tester, 'سعر بالبنود');
      expect(tester.widget<Text>(keyed('quote-parts-total')).data, '90,000 ريال');
      await tapText(tester, 'سعر إجمالي');
      expect(textOf(tester, keyed('quote-total')), '100,000', reason: 'PARTS → TOTAL never overwrites a typed total (§14.11)');
      expect(textOf(tester, keyed('quote-line-amount-0')), '60,000', reason: 'the lines stay as typed');
      await tapText(tester, 'سعر بالبنود');
      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      expect(<Object?>[quotes.last!.priceMode, quotes.last!.price], <Object?>[QuotePriceMode.parts, 90000]);
      expect(quotes.last!.priceLines.map((QuotePriceLine l) => '${l.label}:${l.amount}').toList(), <String>['المصنعية:60000', 'المواد:30000']);
      await _sentAndClosed(tester);
    });

    testWidgets('«سعر بالبنود» → «سعر إجمالي» puts the lines\' sum into an EMPTY total', (WidgetTester tester) async {
      await openOnPhone(tester, _Quotes());
      await tapText(tester, 'سعر بالبنود');
      await typeIn(tester, keyed('quote-line-amount-0'), '45000');
      await typeIn(tester, keyed('quote-line-amount-1'), '5000');
      await tapText(tester, 'سعر إجمالي');
      expect(textOf(tester, keyed('quote-total')), '50,000');
    });

    // The walk on 9 Nov: lines of 910,000 under a price of 950,000 went out with the red line unread. Asked, not refused — a
    // round total over an itemised estimate is an honest offer.
    testWidgets('«سعر إجمالي» with lines that do not add up to it is ASKED about, and «تعديل» files nothing; lines that add up go '
        'without a question', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      await typeIn(tester, keyed('quote-total'), '100000');
      await typeIn(tester, keyed('quote-line-amount-0'), '60000');
      await typeIn(tester, keyed('quote-line-amount-1'), '30000');
      await tapText(tester, 'إرسال العرض');
      expect(find.text(kBreakdownMismatchTitle), findsOneWidget);
      await tapText(tester, kBreakdownEdit);
      expect(quotes.filed, 0, reason: '«تعديل» went back to the sheet');
      await typeIn(tester, keyed('quote-line-amount-1'), '40000');
      await tapText(tester, 'إرسال العرض');
      expect(find.text(kBreakdownMismatchTitle), findsNothing);
      expect(quotes.filed, 1);
      expect(<Object?>[quotes.last!.priceMode, quotes.last!.price, quotes.last!.priceLines.length], <Object?>[QuotePriceMode.total, 100000, 2]);
      await _sentAndClosed(tester);
    });

    testWidgets('THE MILESTONES wait for a price and a period: «أضف مرحلة» is off, with the sentence that says why', (WidgetTester tester) async {
      await openOnPhone(tester, _Quotes());
      await tester.ensureVisible(keyed('quote-add-stage'));
      expect(tester.widget<TextButton>(keyed('quote-add-stage')).onPressed, isNull);
      expect(find.text('حدد السعر والمدة أولًا لتقسيمهما على مراحل'), findsOneWidget);
      expect(find.text('مجموع أسعار المراحل يجب أن يساوي السعر الإجمالي'), findsOneWidget);
      expect(find.text('يمكنك ترك المراحل الآن وإضافتها بعد قبول العرض من المحادثة'), findsOneWidget);
    });

    testWidgets('AN EDIT opens on what was sent — the mode, the lines, the period, each milestone and its end date, the warranty — '
        'and files the same terms back', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(mine: dated());
      await openEdit(tester, quotes);
      expect(tester.widget<Text>(keyed('quote-parts-total')).data, '90,000 ريال');
      expect(textOf(tester, keyed('quote-line-label-0')), 'المصنعية');
      expect(textOf(tester, keyed('stage-title-0')), 'الأساسات', reason: 'in end-date order');
      expect(textOf(tester, keyed('quote-warranty')), 'سنتان على العزل');
      expect(find.byKey(const ValueKey<String>('quote-period-days')), findsOneWidget);
      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      final ServiceApplication sent = quotes.last!;
      final ServiceApplication was = dated();
      expect(<Object?>[sent.priceMode, sent.price, sent.startsOn, sent.endsOn, sent.warranty],
          <Object?>[QuotePriceMode.parts, 90000, was.startsOn, was.endsOn, 'سنتان على العزل']);
      expect(sent.proposedStages.map((ProposedStage s) => '${s.id}:${s.amount}:${s.endsOn}').toList(),
          was.proposedStages.map((ProposedStage s) => '${s.id}:${s.amount}:${s.endsOn}').toList());
      await _sentAndClosed(tester);
    });

    // An offer filed before the sheet of 0501 (an older build, or the loader): days, the four cost lines, no period, and a
    // milestone with days and no end date.
    testWidgets('AN OLDER OFFER opens for an edit as the cards draw it (plan §5): its cost lines as named lines in «سعر إجمالي», '
        'no period with «كانت المدة في عرضك 45 يومًا», its milestone with its days and «اختر تاريخ الانتهاء»',
        (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(mine: ServiceApplication.fromJson(<String, dynamic>{
        'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر بجودة عالية', 'price': 100000, 'status': 'pending',
        'date': '2026-09-25T10:00:00.000Z', 'durationDays': 45, 'costLabour': 60000, 'costEquipment': 40000,
        'proposedStages': <Map<String, dynamic>>[
          <String, dynamic>{'id': 'p1', 'title': 'الأساسات', 'amount': 100000, 'durationDays': 7, 'note': ''},
        ],
      }));
      await openEdit(tester, quotes);
      expect(<String>[
        textOf(tester, keyed('quote-line-label-0')), textOf(tester, keyed('quote-line-amount-0')),
        textOf(tester, keyed('quote-line-label-1')), textOf(tester, keyed('quote-line-amount-1')),
        textOf(tester, keyed('quote-total')),
      ], <String>['المصنعية', '60,000', 'المعدات', '40,000', '100,000']);
      expect(find.text('كانت المدة في عرضك 45 يومًا'), findsOneWidget);
      expect(find.text('كانت 7 أيام · اختر تاريخ الانتهاء'), findsOneWidget);
    });

    testWidgets('MILESTONES THAT DO NOT ADD UP are refused with their sums, and one priced past the bounds is named: nothing filed',
        (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(mine: dated());
      await openEdit(tester, quotes);
      await typeIn(tester, amountIn('stage-amount-0'), '20000');
      expect(tester.widget<Text>(keyed('quote-stages-sum')).data, 'مجموع المراحل 80,000 من 90,000 · المتبقي 10,000 ريال');
      await tapText(tester, 'إرسال العرض');
      expect(find.text('مجموع المراحل 80,000 ريال والسعر الإجمالي 90,000 ريال: يجب أن يتساويا'), findsOneWidget);
      // An extra zero typed on one milestone: named before anything is sent (rev, H5-1b-3a).
      await typeIn(tester, amountIn('stage-amount-0'), '300000000');
      await tapText(tester, 'إرسال العرض');
      expect(find.text('اكتب سعرًا لكل مرحلة'), findsOneWidget);
      expect(quotes.filed, 0);
    });

    // The owner, 18 Nov 2026: no tax anywhere; 20 Nov: «pricing constraints toggel now remove it».
    testWidgets('NO TAX, NO «شروط السعر», NO DAYS FIELD: the sheet asks none of them', (WidgetTester tester) async {
      await openOnPhone(tester, _Quotes());
      expect(find.textContaining('ضريبة'), findsNothing);
      expect(find.textContaining('شروط السعر'), findsNothing);
      expect(find.text('عرض على مراحل'), findsNothing);
      expect(find.text('سعر المشروع كاملًا'), findsNothing);
      expect(find.text('سعر إجمالي'), findsOneWidget);
      expect(find.text('سعر بالبنود'), findsOneWidget);
      expect(find.text('الضمان (اختياري)'), findsOneWidget);
      expect(find.text('مدة التنفيذ'), findsOneWidget);
    });

    testWidgets('A PRICE ROUND THAT WAITS holds the price and every amount, saying why (the server\'s round_open); the rest stays '
        'editable', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(mine: dated(negotiation: 'countered',
          rounds: <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 80000}]));
      await openEdit(tester, quotes);
      expect(find.text('ردّ على السعر المقترح أولًا من «مسار عرضك»'), findsOneWidget);
      expect(tester.widget<TextField>(keyed('quote-line-amount-0')).enabled, isFalse);
      expect(tester.widget<TextField>(amountIn('stage-amount-0')).enabled, isFalse);
      expect(tester.widget<TextField>(keyed('quote-warranty')).enabled, isNot(false), reason: 'the rest stays editable');
      await typeIn(tester, keyed('quote-warranty'), 'سنة على السباكة');
      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      expect(<Object?>[quotes.last!.price, quotes.last!.warranty], <Object?>[90000, 'سنة على السباكة']);
      await _sentAndClosed(tester);
    });

    // The owner, 15 Nov 2026: «the button should animate when pressed, collapse to a circle load,
    // then a true icon appears with your request is sent».
    testWidgets('«إرسال العرض» shrinks to a spinning circle while the offer goes, then a ✓ and «تم إرسال عرضك», then the sheet closes', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..gate = Completer<bool>();
      await openOnPhone(tester, quotes);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      Finder button(Finder inside) => find.ancestor(of: inside, matching: find.byType(AnimatedContainer)).first;
      final Size idle = tester.getSize(button(find.text('إرسال العرض')));
      expect(idle.width, greaterThan(idle.height * 4), reason: 'a full-width button before it is pressed');

      await tester.tap(find.text('إرسال العرض'));
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      final Finder spinner = find.byKey(const ValueKey<String>('quote-sending'));
      expect(spinner, findsOneWidget);
      final Size going = tester.getSize(button(spinner));
      expect(going.width, moreOrLessEquals(going.height, epsilon: 0.5), reason: 'a circle while the offer goes');
      expect(find.text('تم إرسال عرضك'), findsNothing, reason: 'not said before the write completed');

      quotes.gate!.complete(true);
      for (int i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.byKey(const ValueKey<String>('quote-sent')), findsOneWidget);
      expect(find.text('تم إرسال عرضك'), findsOneWidget);
      expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'held open long enough to read');

      await _sentAndClosed(tester);
      expect(find.byType(QuoteFormSheet), findsNothing);
    });

    testWidgets('THE CONTROL — a refused offer opens the button back up, with what went wrong over it, and no ✓', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..gate = Completer<bool>();
      await openOnPhone(tester, quotes);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump(const Duration(milliseconds: 100));
      quotes.gate!.completeError(Exception('network'));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('تعذر إرسال عرضك، حاول مرة أخرى'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('quote-sent')), findsNothing);
      final Size back = tester.getSize(find.ancestor(of: find.text('إرسال العرض'), matching: find.byType(AnimatedContainer)).first);
      expect(back.width, greaterThan(back.height * 4), reason: 'the button is open again for another try');
    });

    Future<void> tapFound(WidgetTester tester, Finder f) async {
      await tester.ensureVisible(f);
      await tester.tap(f);
      await tester.pump();
    }

    // The offer plan, §8 case 2.
    testWidgets('«حذف المرحلة» and «حذف البند» take a row and its amount away; «سعر بالبنود» with every line taken away is refused '
        'at «إرسال العرض», and nothing is filed (plan §8 case 2)', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(mine: dated());
      await openEdit(tester, quotes);
      await tapFound(tester, find.byTooltip('حذف المرحلة').first);
      expect(keyed('quote-stage-p1'), findsNothing, reason: 'the first milestone went');
      expect(keyed('quote-stage-p2'), findsOneWidget, reason: 'the other stays');
      expect(tester.widget<Text>(keyed('quote-stages-sum')).data, 'مجموع المراحل 60,000 من 90,000 · المتبقي 30,000 ريال');
      await tapFound(tester, find.byTooltip('حذف البند').first);
      expect(textOf(tester, keyed('quote-line-label-0')), 'المواد', reason: 'the first line went, the second moved up');
      expect(tester.widget<Text>(keyed('quote-parts-total')).data, '40,000 ريال', reason: 'its amount left the price');
      await tapFound(tester, find.byTooltip('حذف البند').first);
      expect(find.byTooltip('حذف البند'), findsNothing);
      await tapText(tester, 'إرسال العرض');
      expect(find.text('أضف بندًا واحدًا على الأقل بسعره'), findsWidgets);
      expect(quotes.filed, 0);
    });

    // The offer plan, §8 case 5: the caps are the server's (0501's twenty lines, twelve milestones), never said as a count
    // (the owner, 17 Nov 2026).
    testWidgets('TWENTY LINES AND TWELVE MILESTONES at most (plan §8 case 5): at each its add button goes — the milestones saying '
        'more can be added from the chat after the hire — and no count is said', (WidgetTester tester) async {
      await openEdit(tester, _Quotes(mine: dated()));
      for (int i = 2; i < kMaxPriceLines; i++) {
        await tapFound(tester, keyed('quote-add-line'));
      }
      expect(find.byTooltip('حذف البند'), findsNWidgets(kMaxPriceLines));
      expect(keyed('quote-add-line'), findsNothing, reason: 'the twentieth line takes the button away');
      for (int i = 2; i < kMaxProposedStages; i++) {
        await tapFound(tester, keyed('quote-add-stage'));
      }
      expect(find.byTooltip('حذف المرحلة'), findsNWidgets(kMaxProposedStages));
      expect(keyed('quote-add-stage'), findsNothing, reason: 'the twelfth milestone takes the button away');
      // Scoped to the sheet, with a control inside the scope: the page under a sheet is in the tree too (LESSONS, 21 Nov, A3).
      Finder inSheet(Finder f) => find.descendant(of: find.byType(QuoteFormSheet), matching: f);
      expect(inSheet(find.text('يمكنك إضافة المزيد بعد قبول العرض من المحادثة')), findsOneWidget);
      // Every form a count takes: «بند»/«بندًا»/«بنود», «مرحلة»/«مرحلتان» and the plural «مراحل», which «مرحل» does not
      // begin (a planted «12 مراحل» passed the first version of this pattern).
      final RegExp count = RegExp(r'([0-9]+|[٠-٩]+)\s*(بند|بنود|مرحل|مراحل)');
      expect(inSheet(find.byWidgetPredicate((Widget w) => w is Text && count.hasMatch(w.data ?? ''))), findsNothing,
          reason: 'no count is said');
    });

    // The offer plan, §8 case 3 (and case 18's Arabic digits and pasted words, typed into the total and a milestone).
    testWidgets('A PRICE OR A PERIOD TAKEN FROM UNDER THE MILESTONES (plan §8 case 3): a total cleared, or the period, is refused '
        'saying the milestones need both; a period moved so a milestone falls outside turns its row red and is refused naming '
        'it; nothing is filed', (WidgetTester tester) async {
      // The period's last day moves back one day, from under the last milestone (it ends on that day). The day before the end must
      // be in the end's own month, where the picker opens: the start is chosen so the end is never a month's first day.
      final int startsIn = quoteDate(quoteDayPlus(riyadhToday(), 3 + 29)).day == 1 ? 4 : 3;
      final ServiceApplication offer = dated(startsIn: startsIn, total: true);
      final _Quotes quotes = _Quotes(mine: offer);
      await openEdit(tester, quotes);
      const String needBoth = 'حدد السعر والمدة لتبقى المراحل، أو احذفها';
      await typeIn(tester, keyed('quote-total'), '');
      await tapText(tester, 'إرسال العرض');
      expect(find.text(needBoth), findsWidgets, reason: 'the total cleared');
      await typeIn(tester, keyed('quote-total'), '٩٠٠٠٠');
      expect(textOf(tester, keyed('quote-total')), '90,000', reason: 'Arabic digits, grouped');
      await typeIn(tester, amountIn('stage-amount-0'), '30,000 ريال');
      expect(textOf(tester, amountIn('stage-amount-0')), '30,000', reason: 'pasted words: the digits kept, the rest dropped');
      BoxBorder? border(String id) => (tester.widget<Container>(keyed('quote-stage-$id')).decoration! as BoxDecoration).border;
      expect(<BoxBorder?>[border('p1'), border('p2')], <BoxBorder?>[null, null], reason: 'both inside the period as sent');
      final DateTime end = quoteDate(quoteDayPlus(offer.endsOn, -1));
      await tapFound(tester, keyed('quote-ends-on'));
      await tester.pump(const Duration(milliseconds: 400));
      await tapFound(tester, find.text('${end.day}').hitTestable());
      await tapText(tester, 'تم');
      expect(border('p1'), isNull, reason: 'still inside the period');
      expect(border('p2'), isNotNull, reason: 'the row turns red');
      expect(find.descendant(of: keyed('quote-stage-p2'), matching: find.text('تاريخ الانتهاء خارج مدة التنفيذ')), findsOneWidget);
      await tapText(tester, 'إرسال العرض');
      expect(find.text('تاريخ انتهاء «التشطيب» خارج مدة التنفيذ'), findsWidgets);
      await tapFound(tester, find.widgetWithText(TextButton, 'مسح'));
      await tapText(tester, 'إرسال العرض');
      expect(find.text(needBoth), findsWidgets, reason: 'the period cleared');
      expect(quotes.filed, 0);
    });

    // Seen on the device (the offer walk, 22 Nov 2026): a day picked just after an amount was typed raised that amount's keyboard
    // again over the sheet, as the picker closed and handed the focus back. Each of the sheet's three day pickers.
    testWidgets('A DAY PICKED RAISES NO KEYBOARD: after «تم» in the start, the end and a milestone\'s end, no field holds the focus '
        'and no keyboard is asked for', (WidgetTester tester) async {
      await openEdit(tester, _Quotes(mine: dated()));
      Finder focused() => find.byWidgetPredicate((Widget w) => w is EditableText && w.focusNode.hasFocus);
      for (final String picker in <String>['quote-starts-on', 'quote-ends-on', 'stage-ends-0']) {
        await typeIn(tester, amountIn('stage-amount-0'), '30000');
        expect(focused(), findsOneWidget, reason: 'control: the amount holds the focus');
        expect(tester.testTextInput.isVisible, isTrue, reason: 'control: its keyboard is up');
        await tapFound(tester, keyed(picker));
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.byType(DatePickerDialog), findsOneWidget, reason: '$picker: the picker opened');
        await tapText(tester, 'تم');
        await tester.pump(const Duration(milliseconds: 400));
        expect(find.byType(DatePickerDialog), findsNothing, reason: '$picker: the picker closed');
        expect(focused(), findsNothing, reason: '$picker: the focus went back to the amount');
        expect(tester.testTextInput.isVisible, isFalse, reason: '$picker: the keyboard rose again');
      }
    });
  });
}
