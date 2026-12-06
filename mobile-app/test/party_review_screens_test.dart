// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «قيّم العميل» (C2; owner, 9 Nov, item 13; 0389): the hired contractor's review of the customer, on
// the project's own page under their quote, once the hire has ended — done, or cancelled (a closed
// project under their approved quote: the page reads that and the hire alone, with or without the
// cancel's time D2 also sends them). Whether one may be written is
// F5's answer, never the page's; F5 is not asked on a live hire. The customer's side is unchanged.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, +966552160052).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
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
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee72';

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async =>
      rows.isEmpty ? null : rows.first;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The customer's review of the contractor (F2/F1): asked, never opened here.
class _Reviews implements ProjectReviews {
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async => ReviewStanding.none;
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

/// F5 and F4, counted: what F5 says ([standing], or [fails]), a refusal for F4 to throw, and what
/// F5 says after it.
class _Party implements PartyReviews {
  _Party({this.standing = const ReviewStanding(written: false, mayWrite: true), this.fails = false, this.refusal, this.afterRefusal});
  ReviewStanding standing;
  final bool fails;
  final Object? refusal;
  final ReviewStanding? afterRefusal;
  final List<String> asked = <String>[];
  final List<RateModel> written = <RateModel>[];
  @override
  Future<ReviewStanding> partyStanding(AskedService project) async {
    asked.add(project.apiId);
    if (fails) throw const ApiException(0, 'network');
    return standing;
  }

  @override
  Future<void> reviewParty(AskedService project, RateModel review) async {
    if (refusal != null) {
      if (afterRefusal != null) standing = afterRefusal!;
      throw refusal!;
    }
    written.add(review);
  }
}

class _Cubit extends UsersCubit {
  _Cubit(_Quotes quotes, _Party party, {bool customer = false}) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    partyReviews = party;
    currentUserModel = UserModel(
      name: customer ? 'عميل' : 'مؤسسة المقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: customer ? _customer : _contractor, stars: '0',
      wasCustomer: customer, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => currentUserModel?.phone ?? '';
}

AskedService _project(String status, {String poster = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': false, 'services': <String>['سباكة'], if (poster.isNotEmpty) 'posterFirstName': poster,
    });

ServiceApplication _quote({String status = 'approved'}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مؤسسة المقاول', 'contractorPhone': '', 'status': status,
      'message': 'عرض', 'price': 40000, 'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

Future<void> _pump(WidgetTester tester, UsersCubit cubit, AskedService project) async {
  tester.view.physicalSize = const Size(400, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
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
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: project))),
          ),
        ),
      ),
    ),
  ));
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _rateButton = find.widgetWithText(OutlinedButton, kRateCustomerTitle);
Finder _snack(String text) => find.descendant(of: find.byType(SnackBar), matching: find.text(text));

Future<void> _openSheet(WidgetTester tester) async {
  await tester.ensureVisible(_rateButton);
  await tester.tap(_rateButton);
  await _settle(tester);
}

Future<void> _rateAndSend(WidgetTester tester, {int stars = 4, String words = '', bool pledge = true}) async {
  await tester.tap(find.descendant(of: find.byType(StarInput), matching: find.byType(InkResponse)).at(stars - 1));
  await _settle(tester);
  if (words.isNotEmpty) {
    await tester.enterText(find.descendant(of: find.byType(CustomerReviewSheet), matching: find.byType(TextField)), words);
    await _settle(tester);
  }
  // The confirmation the box asks before a send (0505's box, the contractor's box's own words).
  if (pledge) {
    await tester.ensureVisible(find.byType(CheckboxListTile));
    await tester.tap(find.byType(CheckboxListTile));
    await _settle(tester);
  }
  await tester.ensureVisible(find.widgetWithText(ElevatedButton, kRateCustomerSend));
  await tester.tap(find.widgetWithText(ElevatedButton, kRateCustomerSend));
  await _settle(tester);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _contractor;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets('THE BOX NAMES THE CUSTOMER AND THE PROJECT as the customer\'s box names the contractor: «قيّم <the poster\'s first name>», its line, the chip with the project; «قيّم العميل» where the project names no one',
      (WidgetTester tester) async {
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), _Party()), _project('completed', poster: 'سلطان'));
    await _openSheet(tester);
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('rating-box-title'))).data, 'قيّم \u2068سلطان\u2069');
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('rating-box-purpose'))).data, kRateCustomerPurpose);
    expect(find.descendant(of: find.byKey(const ValueKey<String>('rating-box-project')), matching: find.text('ترميم مطبخ')), findsOneWidget,
        reason: 'the project\'s label, as the customer\'s box draws it');

    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), _Party()), _project('completed'));
    await _openSheet(tester);
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('rating-box-title'))).data, kRateCustomerTitle, reason: 'a project that names no customer');
    expect(find.byKey(const ValueKey<String>('rating-box-project')), findsOneWidget);
  });

  testWidgets('COMPLETED: «قيّم العميل» under the hired quote in the agreed words; the composer waits for a star, says the '
      'hint and the note, and sends the stars and the words by the project (F4); the card then thanks them in place',
      (WidgetTester tester) async {
    final _Party party = _Party();
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), party), _project('completed'));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'CONTROL: the contractor\'s own view is drawn');
    expect(party.asked, <String>[_p1], reason: 'F5 was not asked once, by the project');
    expect(find.text(kRateCustomerCompletedBody), findsOneWidget);
    expect(find.text(kRateCustomerCancelledBody), findsNothing);
    expect(_rateButton, findsOneWidget);

    await _openSheet(tester);
    expect(find.byType(CustomerReviewSheet), findsOneWidget);
    for (final String words in <String>[kRateCustomerHint, kRateCustomerNote, kRateCustomerSend]) {
      expect(find.text(words), findsOneWidget, reason: words);
    }
    // «أرسل التقييم» before a star sends nothing and says why, in the box (the contractor's box's way since the rating walk).
    await tester.ensureVisible(find.widgetWithText(ElevatedButton, kRateCustomerSend));
    await tester.tap(find.widgetWithText(ElevatedButton, kRateCustomerSend));
    await _settle(tester);
    expect(find.text(kReviewNeedsStars), findsOneWidget, reason: '«أرسل التقييم» before a star was chosen');
    expect(party.written, isEmpty);
    await _rateAndSend(tester, words: '  التزم بالدفعات في وقتها  ');
    expect(find.byType(CustomerReviewSheet), findsNothing);
    expect(<Object>[party.written.single.rate, party.written.single.body], <Object>[4.0, 'التزم بالدفعات في وقتها']);
    expect(party.written.single.criteria, isEmpty, reason: 'a detailed score nobody chose was sent');
    expect(find.text(kRateCustomerDone), findsOneWidget);
    expect(_rateButton, findsNothing, reason: 'the composer was offered again after the review was written');
    expect(party.asked, <String>[_p1], reason: 'F5 was asked again on the store\'s own success');
  });

  testWidgets('CANCELLED: a closed project under the approved quote — all D2 tells the contractor — is the cancelled one, '
      'and the card says so', (WidgetTester tester) async {
    final _Party party = _Party();
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), party), _project('closed'));
    expect(party.asked, <String>[_p1]);
    expect(find.text(kRateCustomerCancelledBody), findsOneWidget);
    expect(find.text(kRateCustomerCompletedBody), findsNothing);
    expect(_rateButton, findsOneWidget);
  });

  testWidgets('NOT ASKED where the hire has not ended, or was never theirs: a live hire, and a closed or completed project '
      'under a quote that was not hired', (WidgetTester tester) async {
    final _Party live = _Party();
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), live), _project('inProgress'));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'CONTROL: the contractor\'s own view is drawn');
    expect(live.asked, isEmpty, reason: 'F5 was asked on a live hire');
    expect(find.text(kRateCustomerTitle), findsNothing);

    for (final String status in <String>['pending', 'rejected']) {
      for (final String project in <String>['closed', 'completed']) {
        final _Party never = _Party();
        await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote(status: status)]), never), _project(project));
        expect(never.asked, isEmpty, reason: 'F5 was asked under a $status quote on a $project project');
        expect(find.text(kRateCustomerTitle), findsNothing, reason: '$status on $project');
      }
    }
  });

  testWidgets('BY F5\'s ANSWER: written — the thank-you alone; neither written nor writable, or F5 failed — no card at all',
      (WidgetTester tester) async {
    await _pump(tester,
        _Cubit(_Quotes(<ServiceApplication>[_quote()]), _Party(standing: const ReviewStanding(written: true, mayWrite: false))),
        _project('completed'));
    expect(find.text(kRateCustomerDone), findsOneWidget);
    expect(find.text(kRateCustomerTitle), findsNothing);

    for (final _Party party in <_Party>[_Party(standing: ReviewStanding.none), _Party(fails: true)]) {
      await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), party), _project('completed'));
      expect(party.asked, <String>[_p1], reason: 'CONTROL: F5 was asked');
      expect(find.text(kRateCustomerTitle), findsNothing);
      expect(find.text(kRateCustomerDone), findsNothing);
      expect(find.text(kRateCustomerCompletedBody), findsNothing);
    }
  });

  testWidgets('ALREADY WRITTEN: F4\'s already_reviewed is «سبق أن قيّمت هذا المشروع», F5 is asked again and the card is '
      'what it says; any other refusal is said in the API\'s words and the card stays', (WidgetTester tester) async {
    final _Party taken = _Party(
        refusal: const AlreadyReviewedException(), afterRefusal: const ReviewStanding(written: true, mayWrite: false));
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), taken), _project('completed'));
    await _openSheet(tester);
    await _rateAndSend(tester);
    expect(_snack(kRateCustomerAlready), findsOneWidget);
    expect(taken.asked, <String>[_p1, _p1], reason: 'F5 was not asked again after the refusal');
    expect(find.text(kRateCustomerDone), findsOneWidget);
    expect(_rateButton, findsNothing);

    const ApiException gone = ApiException(404, 'not_found');
    final _Party refused = _Party(refusal: gone);
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), refused), _project('closed'));
    await _openSheet(tester);
    await _rateAndSend(tester);
    expect(_snack(apiMessage(gone)), findsOneWidget);
    expect(refused.written, isEmpty);
    expect(find.text(kRateCustomerDone), findsNothing, reason: 'a refusal was drawn as recorded');
    expect(_rateButton, findsOneWidget);
  });

  testWidgets('THE CUSTOMER\'S SIDE is unchanged: F5 is never asked on their own project', (WidgetTester tester) async {
    userPhone = _customer;
    final _Party party = _Party();
    await _pump(tester, _Cubit(_Quotes(<ServiceApplication>[_quote()]), party, customer: true), _project('completed'));
    expect(find.text('اكتمل المشروع'), findsOneWidget, reason: 'CONTROL: the customer\'s completion card is drawn');
    expect(party.asked, isEmpty);
    expect(find.text(kRateCustomerTitle), findsNothing);
  });
}
