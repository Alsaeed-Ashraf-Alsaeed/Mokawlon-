// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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

  // The call the sheet makes, driven — not the helper alone (rev, H5-1b-3a F1): a milestone typed
  // past the quote's own bounds is named on the sheet, and nothing is filed.
  testWidgets('THE SHEET names a milestone typed past the quote\'s bounds — an extra zero on one stage\'s price — and files nothing', (WidgetTester tester) async {
    isGuestUser = false;
    final _Quotes quotes = _Quotes();
    await _pump(tester, _apiRow(), _Contractor(quotes));
    await tester.tap(find.text('تقديم عرض سعر'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    Finder field(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
    Future<void> type(Finder f, String text) async {
      await tester.ensureVisible(f);
      await tester.enterText(f, text);
      await tester.pump();
    }

    await type(field('خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر'), 'أنفذ العمل خلال شهر بجودة عالية');
    await tester.ensureVisible(find.text('عرض على مراحل'));
    await tester.tap(find.text('عرض على مراحل'));
    await tester.pump();
    await type(field('اسم المرحلة'), 'الأساسات');
    await type(find.descendant(of: find.byKey(const ValueKey<String>('stage-amount-0')), matching: find.byType(TextField)), '150000000');
    await tester.ensureVisible(find.text('إرسال العرض'));
    await tester.tap(find.text('إرسال العرض'));
    await tester.pump();
    expect(find.text('اكتب مبلغًا صحيحًا لكل مرحلة'), findsOneWidget);
    expect(quotes.filed, 0, reason: 'a quote the API would refuse whole was sent');
  });

  // The walk on 9 Nov: lines of 910,000 under a price of 950,000 went out with the red line unread.
  // Asked, not refused — a round price over an itemised estimate is an honest offer.
  testWidgets('THE SHEET asks before an offer whose cost lines do not add up to its price goes, and «تعديل» files nothing', (WidgetTester tester) async {
    isGuestUser = false;
    final _Quotes quotes = _Quotes();
    await _pump(tester, _apiRow(), _Contractor(quotes));
    await tester.tap(find.text('تقديم عرض سعر'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    Finder field(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
    Future<void> type(String hint, String text) async {
      await tester.ensureVisible(field(hint));
      await tester.enterText(field(hint), text);
      await tester.pump();
    }
    Future<void> send() async {
      await tester.ensureVisible(find.text('إرسال العرض'));
      await tester.tap(find.text('إرسال العرض'));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    await type('خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر', 'أنفذ العمل خلال شهر بجودة عالية');
    // The lines first: each one typed fills the total with their sum (owner, 15 Nov 2026), and the
    // contractor then rounds it up by hand — the offer this test asks about.
    await type('المصنعية', '300000');
    await type('المواد', '550000');
    await type('أخرى (نقل، تصاريح)', '60000');
    expect(tester.widget<TextField>(field('اتركه فارغًا إذا كان السعر بعد المعاينة')).controller!.text, '910000',
        reason: 'the lines fill the total');
    await type('اتركه فارغًا إذا كان السعر بعد المعاينة', '950000');
    expect(find.text('مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال', skipOffstage: false), findsOneWidget,
        reason: 'the red line follows the typing, and marks thousands as the site\'s and the customer\'s card do');
    await send();
    expect(find.text('مجموع البنود لا يساوي المبلغ المعلن'), findsOneWidget);
    expect(find.text('مجموع البنود 910,000 ريال، والمبلغ المعلن 950,000 ريال. سيرى العميل هذا الفرق في عرضك.'), findsOneWidget);
    await tester.tap(find.text('تعديل'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(quotes.filed, 0, reason: '«تعديل» went back to the sheet');

    await send();
    await tester.tap(find.text('إرسال كما هو'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(quotes.filed, 1, reason: 'the contractor may send it as it is');
    expect(quotes.last!.price, 950000, reason: 'the price as the contractor rounded it');
    await _sentAndClosed(tester);
  });

  testWidgets('THE CONTROL — lines that add up to the price are sent without a question', (WidgetTester tester) async {
    isGuestUser = false;
    final _Quotes quotes = _Quotes();
    await _pump(tester, _apiRow(), _Contractor(quotes));
    await tester.tap(find.text('تقديم عرض سعر'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    Finder field(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
    Future<void> type(String hint, String text) async {
      await tester.ensureVisible(field(hint));
      await tester.enterText(field(hint), text);
      await tester.pump();
    }

    await type('خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر', 'أنفذ العمل خلال شهر بجودة عالية');
    await type('اتركه فارغًا إذا كان السعر بعد المعاينة', '950000');
    await type('المصنعية', '300000');
    await type('المواد', '550000');
    await type('أخرى (نقل، تصاريح)', '100000');
    await tester.ensureVisible(find.text('إرسال العرض'));
    await tester.tap(find.text('إرسال العرض'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('مجموع البنود لا يساوي المبلغ المعلن'), findsNothing);
    expect(quotes.filed, 1);
    await _sentAndClosed(tester);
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

    // Asserted on what is FILED: the field kept drawing «الأساسات» from its own state while the
    // milestone under it had been replaced with a blank one, so a check on the screen passed either way.
    testWidgets('«عرض على مراحل» tapped again keeps the milestones typed (the quote files); «عرض إجمالي» clears them', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      Finder hinted(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
      await tester.ensureVisible(hinted('خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر'));
      await tester.enterText(hinted('خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر'), 'أنفذ العمل خلال شهر بجودة عالية');
      await tester.pump();
      await tester.ensureVisible(find.text('عرض على مراحل'));
      await tester.tap(find.text('عرض على مراحل'));
      await tester.pump();
      final Finder title = find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == 'اسم المرحلة');
      await tester.ensureVisible(title);
      await tester.enterText(title, 'الأساسات');
      await tester.pump();
      await tester.ensureVisible(find.text('عرض على مراحل'));
      await tester.tap(find.text('عرض على مراحل'));
      await tester.pump();
      await tester.tap(find.text('إرسال العرض'));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(find.text('اكتب اسمًا لكل مرحلة في عرضك'), findsNothing,
          reason: 'the picked answer tapped again replaced the milestone with a blank one');
      expect(quotes.filed, 1);
      await _sentAndClosed(tester);
    });

    testWidgets('«عرض إجمالي» clears the milestones', (WidgetTester tester) async {
      await openOnPhone(tester, _Quotes());
      await tester.ensureVisible(find.text('عرض على مراحل'));
      await tester.tap(find.text('عرض على مراحل'));
      await tester.pump();
      final Finder title = find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == 'اسم المرحلة');
      expect(title, findsOneWidget);
      await tester.tap(find.text('عرض إجمالي'));
      await tester.pump();
      expect(title, findsNothing);
    });

    // The owner, 15 Nov 2026: «the total price should be filled automatically when the user adds
    // price details; they pick by project, then below it the whole project price — the same total
    // price on top; and by milestone they add milestones with prices and the total is the sum».
    Finder hinted(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
    const String top = 'اتركه فارغًا إذا كان السعر بعد المعاينة';
    const String whole = 'اكتب سعر المشروع كاملًا';
    String textOf(WidgetTester tester, Finder f) => tester.widget<TextField>(f).controller!.text;
    Finder stageAmount(int i) =>
        find.descendant(of: find.byKey(ValueKey<String>('stage-amount-$i')), matching: find.byType(TextField));
    Finder stageDays(int i) =>
        find.descendant(of: find.byKey(ValueKey<String>('stage-days-$i')), matching: find.byType(TextField));
    const String days = 'اختياري';
    Finder daysTile(String text) =>
        find.descendant(of: find.byKey(const ValueKey<String>('quote-days-from-stages')), matching: find.text(text));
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
    const String message = 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر';

    testWidgets('THE TOTAL fills from «تفصيل التكلفة», and «سعر المشروع كاملًا» under «عرض إجمالي» is that same number', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      await typeIn(tester, hinted('المصنعية'), '300000');
      expect(textOf(tester, hinted(top)), '300000', reason: 'one line typed is the total so far');
      await typeIn(tester, hinted('المواد'), '550000');
      await typeIn(tester, hinted('أخرى (نقل، تصاريح)'), '100000');
      expect(textOf(tester, hinted(top)), '950000', reason: 'the lines fill the total');
      expect(textOf(tester, hinted(whole)), '950000', reason: 'the project price under «عرض إجمالي» is the total');

      await typeIn(tester, hinted(whole), '940000');
      expect(textOf(tester, hinted(top)), '940000', reason: 'typed under «عرض إجمالي», the total above follows');
      await tapText(tester, 'إرسال العرض');
      await tester.tap(find.text('إرسال كما هو')); // 950,000 of lines under 940,000: asked, as before
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(quotes.last!.price, 940000);
      await _sentAndClosed(tester);
    });

    testWidgets('BY MILESTONE the total and «مدة التنفيذ» are the milestones\' prices and days added up, not typed — and those sums are what is filed', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      await typeIn(tester, hinted(top), '50000');
      await typeIn(tester, hinted(days), '40');
      await tapText(tester, 'عرض على مراحل');
      expect(textOf(tester, stageAmount(0)), '50000', reason: 'the price typed became the first milestone\'s, not lost');
      expect(textOf(tester, stageDays(0)), '40', reason: 'the days typed became the first milestone\'s too');
      expect(daysTile('40 يوم'), findsOneWidget);
      expect(hinted(days), findsNothing, reason: 'a staged duration is the milestones\' days added up, not a field');
      expect(find.text('50,000 ريال'), findsOneWidget);
      expect(hinted(top), findsNothing, reason: 'a staged total is the milestones\' sum, not a field');
      expect(find.byKey(const ValueKey<String>('quote-total-from-stages')), findsOneWidget);

      await typeIn(tester, hinted('اسم المرحلة'), 'الأساسات');
      await tapText(tester, 'أضف مرحلة');
      await typeIn(tester, hinted('اسم المرحلة').at(1), 'الهيكل');
      await typeIn(tester, stageAmount(0), '30000');
      await typeIn(tester, stageAmount(1), '25000');
      expect(find.text('55,000 ريال'), findsOneWidget, reason: 'the total follows each milestone\'s price');
      await typeIn(tester, stageDays(0), '10');
      await typeIn(tester, stageDays(1), '20');
      expect(daysTile('30 يوم'), findsOneWidget, reason: 'the duration follows each milestone\'s days');

      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      expect(quotes.last!.price, 55000);
      expect(quotes.last!.proposedStages.map((ProposedStage s) => s.amount).toList(), <num>[30000, 25000]);
      expect(quotes.last!.durationDays, 30);
      await _sentAndClosed(tester);
    });

    testWidgets('BACK to «عرض إجمالي», the price and the days are the milestones\' sums, not the numbers from before them', (WidgetTester tester) async {
      await openOnPhone(tester, _Quotes());
      await typeIn(tester, hinted(top), '50000');
      await tapText(tester, 'عرض على مراحل');
      await typeIn(tester, stageAmount(0), '30000');
      await typeIn(tester, stageDays(0), '12');
      await tapText(tester, 'عرض إجمالي');
      expect(textOf(tester, hinted(top)), '30000');
      expect(textOf(tester, hinted(days)), '12');
      expect(textOf(tester, hinted(whole)), '30000');
    });

    testWidgets('AN EDIT of a staged offer filed with an older price files its milestones\' sum, the number the sheet showed', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(
        mine: ServiceApplication.fromJson(<String, dynamic>{
          'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر بجودة عالية', 'price': 90000, 'durationDays': 45, 'status': 'pending',
          'date': '2026-09-25T10:00:00.000Z',
          'proposedStages': <Map<String, dynamic>>[
            <String, dynamic>{'id': 'p1', 'title': 'الأساسات', 'amount': 60000, 'durationDays': 10, 'note': ''},
          ],
        }),
      );
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      isGuestUser = false;
      await _pump(tester, _apiRow(), _Contractor(quotes));
      await tester.scrollUntilVisible(find.text('تعديل عرضك'), 200);
      await tapText(tester, 'تعديل عرضك');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('quote-total-from-stages')), matching: find.text('60,000 ريال')),
          findsOneWidget, reason: 'the sheet shows the milestones\' sum');
      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      expect(quotes.last!.price, 60000, reason: 'the 90,000 held from before was filed beside a 60,000 plan');
      expect(quotes.last!.durationDays, 10, reason: 'the 45 days held from before was filed beside a 10-day plan');
      await _sentAndClosed(tester);
    });

    // The owner, 18 Nov 2026: every tax mention removed from the app. The sheet asks nothing about tax, a new offer
    // files the wire's «unspecified», and an edit files back what the offer already held, so nothing stored changes.
    testWidgets('NO TAX: the sheet asks nothing about tax, and a new offer files «unspecified»', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await openOnPhone(tester, quotes);
      await tester.ensureVisible(find.text('شروط السعر'));
      await tester.pump();
      expect(find.text('المواد'), findsWidgets, reason: 'the price terms are drawn, so an absence below is real');
      expect(find.textContaining('ضريب', findRichText: true), findsNothing);
      await typeIn(tester, hinted(message), 'أنفذ العمل خلال شهر بجودة عالية');
      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      expect(quotes.last!.vat, QuoteVat.unspecified);
      await _sentAndClosed(tester);
    });

    testWidgets('NO TAX: an edit of an offer stored «غير شامل» files the stored answer back unchanged, and shows none of it', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes(
        mine: ServiceApplication.fromJson(<String, dynamic>{
          'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر بجودة عالية', 'price': 90000, 'durationDays': 45, 'status': 'pending',
          'date': '2026-09-25T10:00:00.000Z', 'vat': 'excluded', 'vatRate': 15,
        }),
      );
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      isGuestUser = false;
      await _pump(tester, _apiRow(), _Contractor(quotes));
      await tester.scrollUntilVisible(find.text('تعديل عرضك'), 200);
      await tapText(tester, 'تعديل عرضك');
      await tester.ensureVisible(find.text('شروط السعر'));
      await tester.pump();
      expect(find.textContaining('ضريب', findRichText: true), findsNothing);
      await tapText(tester, 'إرسال العرض');
      expect(quotes.filed, 1);
      expect(quotes.last!.vat, QuoteVat.excluded, reason: 'an edit must not overwrite what the offer held');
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
  });
}
