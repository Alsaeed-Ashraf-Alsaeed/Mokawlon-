// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The quote section on a row the API answered (H5-1b-3): a contractor reads their own quote and
// files or re-files it through the seam, and a pending quote draws its site visit, thread and round.
// The plan card beside an accepted quote opens the API's schedule by the project's address, as the
// contractor's side (E-2); a guest is drawn nothing.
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
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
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
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    filed++;
    return true;
  }
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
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
    expect(find.byType(NegotiationThread), findsOneWidget);
    expect(find.text('اقترح سعراً آخر'), findsOneWidget);
  });

  testWidgets('AN ACCEPTED QUOTE draws the plan card on an API row too — the API\'s schedule, by the project\'s address, opened as the CONTRACTOR; a Firestore row\'s card has no address (the control) (API)', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _apiRow(status: 'inProgress'), _Contractor(_Quotes(mine: _approved())));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'the accepted quote itself is still shown');
    final PlanEntryCard api = tester.widget(find.byType(PlanEntryCard));
    expect(<String>[api.askedService.apiId, api.viewerSide], <String>[_p1, 'contractor']);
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
    await type('اتركه فارغًا إذا كان السعر بعد المعاينة', '950000');
    await type('المصنعية', '300000');
    await type('المواد', '550000');
    await type('أخرى (نقل، تصاريح)', '60000');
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
  });
}
