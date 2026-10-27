// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's review from their own project, on a project the API answered (H6): from the hire,
// finished or not (the owner's decision AI; rev, H6-2 F1), the review is offered where the review
// STORE can address the hired contractor — by account on the API — and filed through it, the composer driven to its button; "already reviewed" reads as the store
// answers it, and a refusal by name is said as its sentence. The control beside each: a store that
// cannot address the quote (Firestore's, by phone) offers nothing, as H5-1c left it.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/reviews_firestore.dart' show AlreadyReviewedException;
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee52';

class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  @override
  bool get negotiates => false;
  @override
  bool get tellsTheCustomer => true;
  @override
  bool get timesTheResponse => true;
  @override
  bool get tellsTheApplicants => true;
  @override
  Future<List<ServiceApplication>> fetchQuotesOn(AskedService project) async => rows;
  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// A review store whose answers the test picks: its address rule — the API's (by account) or
/// Firestore's (by phone) — and what it says of the review: written, may write (by default, may
/// write exactly when nothing is written), or that it cannot be asked; a refusal for `review` to
/// throw, and what the store says after it.
class _Reviews implements ProjectReviews {
  _Reviews({required this.byAccount, this.written = false, bool? mayWrite, this.refusal, this.fails = false, this.afterRefusal})
      : mayWrite = mayWrite ?? !written;
  final bool byAccount;
  final bool written;
  final bool mayWrite;
  final Object? refusal;
  final bool fails;
  final ReviewStanding? afterRefusal;
  bool _refused = false;
  final List<String> asked = <String>[];
  final List<String> reviews = <String>[];
  @override
  bool canAddress(ServiceApplication quote) => byAccount ? quote.contractorId.isNotEmpty : quote.contractorPhone.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async {
    asked.add('${project.apiId}|${quote.contractorId}');
    if (fails) throw const ApiException(0, 'network');
    if (_refused && afterRefusal != null) return afterRefusal!;
    return ReviewStanding(written: written, mayWrite: mayWrite);
  }

  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {
    if (refusal != null) {
      _refused = true;
      throw refusal!;
    }
    reviews.add('${project.apiId}|${quote.contractorId}|${review.rate}');
  }
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner extends UsersCubit {
  _Owner(_Quotes quotes, _Reviews reviews) : super(notificationsFirestore: _Bell()) {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = reviews;
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _customer;
}

/// The customer's own COMPLETED project as «طلباتي» holds it on an API build.
AskedService _completed() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'completed', 'isOpen': false, 'services': <String>['سباكة'],
    });
/// The same project while the work is under way.
AskedService _inProgress() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'inProgress', 'isOpen': false, 'services': <String>['سباكة'],
    });

/// The hire, as D11 answers it: the contractor by account, no phone.
ServiceApplication _hired() => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorId': 'c-1', 'contractorName': 'مقاول', 'contractorPhone': '', 'status': 'approved',
      'message': 'عرض', 'price': 40000, 'date': DateTime.now().subtract(const Duration(days: 3)).toIso8601String(),
    });

Future<void> _pump(WidgetTester tester, UsersCubit cubit, {AskedService? project}) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            // What the app provides above every page; its store is this build's (Firestore's here).
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: project ?? _completed()))),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Opens the composer from the card, gives one star, takes the pledge, and sends.
Future<void> _reviewOneStar(WidgetTester tester) async {
  await tester.ensureVisible(find.text('قيّم المقاول'));
  await tester.tap(find.text('قيّم المقاول'));
  await _settle(tester);
  expect(find.byType(ReviewComposerSheet), findsOneWidget, reason: 'CONTROL: the composer opened');
  // The first star — the one the test surface can reach whatever the layout's direction; the stars'
  // own behaviour is StarInput's, and this test is about where the review goes.
  final Finder star = find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).first;
  await tester.ensureVisible(star);
  await tester.tap(star);
  await tester.pump();
  final Finder pledge = find.byType(CheckboxListTile);
  await tester.ensureVisible(pledge);
  await tester.tap(pledge);
  await tester.pump();
  await tester.ensureVisible(find.text('أرسل التقييم'));
  await tester.tap(find.text('أرسل التقييم'));
  await _settle(tester);
}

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

  testWidgets('A COMPLETED API PROJECT offers the review through a store that addresses the contractor by ACCOUNT — asked once, and filed by the account and the project from the composer\'s own button', (WidgetTester tester) async {
    final _Reviews reviews = _Reviews(byAccount: true);
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), reviews));
    expect(reviews.asked, <String>['$_p1|c-1'], reason: 'where the customer stands was asked of the store, by the account');
    expect(find.text('كيف كان أداء مقاول؟ تقييمك يساعد غيرك على الاختيار.'), findsOneWidget, reason: 'the caption that goes with the offer');
    expect(find.text('قيّم المقاول'), findsOneWidget);
    await _reviewOneStar(tester);
    expect(reviews.reviews, <String>['$_p1|c-1|1.0']);
    expect(find.text('شكرًا على تقييمك'), findsOneWidget);
  });

  testWidgets('THE CONTROL — a store that addresses by PHONE cannot review a quote with none: no question asked, no review offered', (WidgetTester tester) async {
    final _Reviews reviews = _Reviews(byAccount: false);
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), reviews));
    expect(reviews.asked, isEmpty);
    expect(find.text('قيّم المقاول'), findsNothing);
  });

  testWidgets('ALREADY REVIEWED, as the store answers it: the thanks line and no button', (WidgetTester tester) async {
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), _Reviews(byAccount: true, written: true)));
    expect(find.text('شكرًا، تم تسجيل تقييمك لـ مقاول.'), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing);
  });

  testWidgets('A REVIEW REFUSED BY NAME — no hire with this contractor on this project — is said as its sentence, not as a generic failure', (WidgetTester tester) async {
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]),
        _Reviews(byAccount: true, refusal: const ApiException(403, 'not_hired'))));
    await _reviewOneStar(tester);
    expect(find.text('التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة'), findsOneWidget);
    expect(find.text('تعذر إضافة التقييم، حاول مرة أخرى'), findsNothing);
    expect(find.text('قيّم المقاول'), findsOneWidget, reason: 'the review was not written, so it is still offered');
  });

  testWidgets('A REVIEW A MODERATOR TOOK DOWN (rev, H6-1): the store says nothing is shown and none may be written — so no thanks, no offer, only that the project is done', (WidgetTester tester) async {
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), _Reviews(byAccount: true, written: false, mayWrite: false)));
    expect(find.text('تم تسجيل إنجاز المشروع مع مقاول.'), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing);
    expect(find.text('شكرًا، تم تسجيل تقييمك لـ مقاول.'), findsNothing);
  });

  testWidgets('A STORE THAT CANNOT BE ASKED hides the review and nothing else (rev, H6-1): the quotes and the completion card are drawn, no error, no offer', (WidgetTester tester) async {
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), _Reviews(byAccount: true, fails: true)));
    expect(find.text('تم تسجيل إنجاز المشروع مع مقاول.'), findsOneWidget);
    expect(find.text('تعذر تحميل الطلبات، حاول مرة أخرى'), findsNothing);
    expect(find.text('قيّم المقاول'), findsNothing);
  });

  testWidgets('A SEND REFUSED AS "ALREADY REVIEWED" is said, and then the card says what the STORE says — taken down: neither thanks nor offer; shown: the thanks (the control)', (WidgetTester tester) async {
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]),
        _Reviews(byAccount: true, refusal: const AlreadyReviewedException(), afterRefusal: ReviewStanding.none)));
    await _reviewOneStar(tester);
    expect(find.text('سبق أن قيّمت هذا المقاول على هذا المشروع'), findsOneWidget);
    expect(<Finder>[find.text('شكرًا، تم تسجيل تقييمك لـ مقاول.'), find.text('قيّم المقاول')].map((Finder f) => f.evaluate().length), <int>[0, 0]);
    expect(find.text('تم تسجيل إنجاز المشروع مع مقاول.'), findsOneWidget);

    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]),
        _Reviews(byAccount: true, refusal: const AlreadyReviewedException(), afterRefusal: const ReviewStanding(written: true, mayWrite: false))));
    await _reviewOneStar(tester);
    expect(find.text('شكرًا، تم تسجيل تقييمك لـ مقاول.'), findsOneWidget);
  });

  testWidgets('WHILE THE WORK IS UNDER WAY the review is offered — from the hire (the owner\'s decision AI; rev, H6-2 F1): asked once, the composer beside «تم إنجاز المشروع», and filed; a store keyed by phone asks nothing and offers nothing (the control)', (WidgetTester tester) async {
    final _Reviews byAccount = _Reviews(byAccount: true);
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), byAccount), project: _inProgress());
    expect(byAccount.asked, <String>['$_p1|c-1'], reason: 'one question, as for a finished project');
    expect(find.text('تم إنجاز المشروع'), findsOneWidget, reason: 'confirming the job done is still offered, and is not the price of the review');
    expect(find.text('قيّم المقاول'), findsOneWidget);
    expect(find.textContaining('ويمكنك تقييمه الآن.'), findsOneWidget);
    await _reviewOneStar(tester);
    expect(byAccount.reviews, <String>['$_p1|c-1|1.0']);
    expect(find.textContaining('شكرًا، تم تسجيل تقييمك له.'), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing);

    final _Reviews byPhone = _Reviews(byAccount: false);
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), byPhone), project: _inProgress());
    expect(byPhone.asked, isEmpty);
    expect(<Finder>[find.text('قيّم المقاول'), find.textContaining('ويمكنك تقييمه')].map((Finder f) => f.evaluate().length), <int>[0, 0]);
  });

  testWidgets('UNDER WAY, the card says what the STORE says: written — the thanks and no offer; taken down — neither, only the completion step', (WidgetTester tester) async {
    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), _Reviews(byAccount: true, written: true)), project: _inProgress());
    expect(find.textContaining('شكرًا، تم تسجيل تقييمك له.'), findsOneWidget);
    expect(find.text('قيّم المقاول'), findsNothing);

    await _pump(tester, _Owner(_Quotes(<ServiceApplication>[_hired()]), _Reviews(byAccount: true, written: false, mayWrite: false)), project: _inProgress());
    expect(<Finder>[find.textContaining('شكرًا، تم تسجيل تقييمك'), find.textContaining('ويمكنك تقييمه'), find.text('قيّم المقاول')]
        .map((Finder f) => f.evaluate().length), <int>[0, 0, 0]);
    expect(find.text('تم إنجاز المشروع'), findsOneWidget);
  });

  test('A FIRESTORE BUILD\'S CUBIT reviews through Firestore\'s own store — the real one, chosen by the build: a quote with the contractor\'s phone can be reviewed, an API quote with none cannot', () {
    // No store handed in: the cubit chooses as a build without API_URL does.
    final UsersCubit cubit = UsersCubit(notificationsFirestore: _Bell());
    final ServiceApplication phoned = ServiceApplication.fromJson(<String, dynamic>{'contractorPhone': '+966552160050'});
    expect(<bool>[cubit.canReviewQuote(phoned), cubit.canReviewQuote(_hired())], <bool>[true, false]);
  });
}
