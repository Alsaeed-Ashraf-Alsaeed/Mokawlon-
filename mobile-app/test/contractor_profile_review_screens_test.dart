// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The customer's review from a contractor's own profile (H6-2). The page asks the review store
// where the customer stands — by the contractor's ACCOUNT, which a directory card already
// carries, so it asks once, at once — and draws the store's answer: the button when a
// review is due — once the hire has ended, done or cancelled (owner, 9 Nov, item 13; 0389) — and
// «قيّمت هذا المقاول» when written. The review is filed through the store with the store's own
// address of the project; a refusal by name is said as its sentence, and "already reviewed" at the
// door turns the card to «قيّمت». Controls: a guest asks nothing, and a card with no address yet
// is asked about once the page has fetched one.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/data/api/my_ratings_api.dart' show MyRatingsStore;
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/ui/pages/public_profile_page.dart' show PublicListsSection;
import 'package:real_state/ui/widgets/moderation/report_sheet.dart' show debugReportFiler;
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';
const String _c1 = '01a0c1d2-0000-7000-8000-00000000cc71';
const String _r1 = '01a0c1d2-0000-7000-8000-00000000ee71';

/// A review store with the API's address rule — by account — whose answer the test sets.
class _Stand implements ContractorReviews {
  _Stand({this.answer, this.refusal});
  final HireStanding? answer;
  final Object? refusal;
  final List<String> asked = <String>[];
  final List<String> filed = <String>[];
  final List<String> replied = <String>[];

  @override
  Future<void> replyTo(String reviewId, String reply) async => replied.add('$reviewId $reply');

  @override
  bool canAsk(UserModel contractor) => contractor.apiId.isNotEmpty;

  @override
  Future<HireStanding?> standingWith(UserModel contractor) async {
    asked.add(contractor.apiId);
    return answer;
  }

  @override
  Future<RateModel> reviewContractor(UserModel contractor, HireStanding standing, RateModel review) async {
    if (refusal != null) throw refusal!;
    filed.add('${contractor.apiId}|${standing.project}|stamped ${review.projectDate}|${review.rate}');
    return RateModel(id: 'v-1', rateAdderPhone: '', date: review.date, rate: review.rate, raterName: review.raterName,
        body: 'كتبته للتو', projectDate: 'verified');
  }
}

/// A signed-in customer. The profile read answers [fetched] (null: the page keeps its card), and
/// the review list is empty — this test is about the review button, not the list.
class _Customer extends UsersCubit {
  _Customer(_Stand stand, {this.fetched}) : super() {
    contractorReviews = stand;
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final UserModel? fetched;
  final List<String> profileReads = <String>[];
  final List<String> reviewReads = <String>[];

  @override
  String get phone => _customer;

  @override
  Future<UserModel?> loadProfile(String address) async {
    profileReads.add(address);
    return fetched;
  }

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async {
    reviewReads.add(address);
    return ReviewsPage.end;
  }
}

/// The contractor on their own profile, with one review of them by [_customer]: a reply is
/// theirs to write.
class _Self extends UsersCubit {
  _Self(_Stand stand) : super() {
    contractorReviews = stand;
    currentUserModel = UserModel(
      name: 'مقاول الاختبار', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _contractor, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }

  @override
  String get phone => _contractor;

  @override
  Future<UserModel?> loadProfile(String address) async => null;

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async => ReviewsPage(reviews: <RateModel>[
        RateModel(id: _r1, rateAdderPhone: _customer, date: '2026-10-01 10:00:00.000', rate: 4, raterName: 'عميل', body: 'عمل جيد'),
      ], cursor: null, exhausted: true);
}

/// C3 answers at once with one review; C2 answers when the test completes [profile] (rev22, O-1).
class _Race extends _Customer {
  _Race(this.profile, [_Stand? stand]) : super(stand ?? _Stand());
  final Future<UserModel?> profile;

  @override
  Future<UserModel?> loadProfile(String address) {
    profileReads.add(address);
    return profile;
  }

  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async {
    reviewReads.add(address);
    return ReviewsPage(reviews: <RateModel>[
      RateModel(id: _r1, rateAdderPhone: _customer, date: '2026-10-01 10:00:00.000', rate: 4, raterName: 'عميل', body: 'عمل جيد'),
    ], cursor: null, exhausted: true);
  }
}

/// The inbox cubit the page reads.
class _Told extends NotificationsCubit {
  _Told() : super();
}

/// A directory card from the API: the contractor's account, their name, no phone.
UserModel _apiCard() => UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': '', 'wasCustomer': false});

/// [cubit]'s customer as B1 names a signed-in account: on an API build a block is offered to an account only.
void _asAccount(UsersCubit cubit) => cubit.currentUserModel =
    UserModel.fromJson(<String, dynamic>{'apiId': '01a0c1d2-0000-7000-8000-00000000cc53', 'name': 'عميل', 'phone': _customer, 'wasCustomer': true});

/// The profile C2 answers: the same account, and the phone the owner decided to publish.
UserModel _apiProfile() =>
    UserModel.fromJson(<String, dynamic>{'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false, 'publicProfile': true});

Future<void> _pump(WidgetTester tester, UsersCubit cubit, UserModel worker) async {
  // Unmounted first: the same page pumped again would keep its State from the pump before.
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>.value(value: cubit, child: EachWorkerPage(worker: worker)),
        ),
      ),
    ),
  ));
  await _settle(tester);
  // Down to the reviews card: the page is a lazy list.
  await tester.scrollUntilVisible(find.textContaining('تقييمات المشاريع ('), 300, scrollable: find.byType(Scrollable).first);
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Lets the page's toasts run out, so no timer outlives the test.
Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

/// From the profile's button: the composer, one star, the pledge, and send.
Future<void> _reviewOneStar(WidgetTester tester) async {
  await tester.tap(find.text('اكتب تقييمًا'));
  await _settle(tester);
  expect(find.byType(ReviewComposerSheet), findsOneWidget, reason: 'CONTROL: the composer opened');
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

  // The owner, 12 Nov 2026: «for contractor the current profile page is good but also add their listings with the status of
  // all the listings». Under the portfolio, the three tabs any public profile has, read through the contractor's own door.
  testWidgets('THE CONTRACTOR\'S ADS: under the page, through the contractor\'s own door; none for a profile with no slug',
      (WidgetTester tester) async {
    for (final String slug in <String>['sultan-1', '']) {
      final _Lists store = _Lists();
      final UserModel worker = UserModel.fromJson(<String, dynamic>{
        'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': '', 'wasCustomer': false, 'publicProfile': true, 'slug': slug,
      });
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: BlocProvider<UsersCubit>.value(
                value: _Customer(_Stand()),
                child: EachWorkerPage(worker: worker, profiles: store),
              ),
            ),
          ),
        ),
      ));
      await _settle(tester);
      if (slug.isEmpty) {
        expect(find.byKey(const ValueKey<String>('contractorListsTitle'), skipOffstage: false), findsNothing);
        expect(find.byType(PublicListsSection, skipOffstage: false), findsNothing);
        expect(store.calls, isEmpty);
        continue;
      }
      await tester.scrollUntilVisible(find.byKey(const ValueKey<String>('contractorListsTitle')), 300,
          scrollable: find.byType(Scrollable).first);
      await _settle(tester);
      expect(find.text(kContractorListsTitle), findsOneWidget);
      final PublicListsSection lists = tester.widget<PublicListsSection>(find.byType(PublicListsSection));
      expect((lists.door, lists.thing), (ProfileDoor.contractor, 'sultan-1'));
      expect(store.calls, isNotEmpty, reason: 'the first tab is read');
      expect(store.calls.every((String c) => c.endsWith('by-contractor sultan-1')), isTrue, reason: '${store.calls}');
    }
    await _drainToasts(tester);
  });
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

  testWidgets('THE REVIEWS are read by the address the store answers to — the ACCOUNT for anything the API served, a phone beside it or not (C2 and C3 resolve an id or a slug, never a phone), the phone for Firestore\'s — once (API)', (WidgetTester tester) async {
    // A directory card (the account, no phone), whose profile then arrives WITH the phone.
    final _Customer card = _Customer(_Stand(), fetched: _apiProfile());
    await _pump(tester, card, _apiCard());
    expect(<Object>[card.profileReads, card.reviewReads], <Object>[<String>[_c1], <String>[_c1]],
        reason: 'the phone the profile arrived with is not an address C3 answers to (404), and the account was asked already');
    // C2's detail handed in whole (a quote's «عرض الملف», a notification's opener): not read again.
    final _Customer whole = _Customer(_Stand());
    await _pump(tester, whole, _apiProfile());
    expect(<Object>[whole.profileReads, whole.reviewReads], <Object>[<String>[], <String>[_c1]]);
    await _drainToasts(tester);
  });

  testWidgets('THE CONTRACTOR\'S OWN PAGE as a customer sees it (rev22, API-ONLY W-1): «صفحتي كما تظهر لطالب الخدمه» hands in '
      'the /me model, which carries the phone and no portfolio, so the page reads C2 by the account and draws the projects',
      (WidgetTester tester) async {
    final UserModel me = userModelFromMe(<String, dynamic>{
      'id': _c1, 'phone': _contractor, 'name': 'مقاول الاختبار', 'role': 'contractor', 'verificationStatus': 'unverified',
      'contractor': <String, dynamic>{'trades': <dynamic>[], 'isAvailable': true},
    });
    expect(<Object>[me.phone, me.projects, me.isPublicProfile], <Object>[_contractor, <dynamic>[], false], reason: 'CONTROL: the /me model');
    final _Customer page = _Customer(_Stand(), fetched: UserModel.fromJson(<String, dynamic>{
      'apiId': _c1, 'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false, 'publicProfile': true,
      'projects': <dynamic>[<String, dynamic>{'name': 'ترميم فيلا في الملقا', 'comment': 'تشطيب كامل', 'imageUrl': '', 'date': '2026-10-01'}],
    }));
    await _pump(tester, page, me);
    expect(page.profileReads, <String>[_c1], reason: 'C2, once, by the account');
    await tester.scrollUntilVisible(find.textContaining('الأعمال السابقة'), 300, scrollable: find.byType(Scrollable).first);
    await _settle(tester);
    expect(find.text('الأعمال السابقة (1)'), findsOneWidget);
    expect(find.text('ترميم فيلا في الملقا'), findsOneWidget);
    expect(find.text('لم يضف المقاول أعمالاً بعد'), findsNothing);
    await _drainToasts(tester);
  });

  testWidgets('THE REVIEWS SURVIVE A PROFILE THAT ARRIVES AFTER THEM (rev22, O-1): C3 answered before C2, and the profile\'s array — empty on the API — no longer replaces the page C3 served', (WidgetTester tester) async {
    final Completer<UserModel?> profile = Completer<UserModel?>();
    final _Race race = _Race(profile.future);
    // «تقييمات المشاريع (1)» («التقييمات (1)» as rev22 walked it): the card lists the served page only when its count says there is one.
    UserModel counted(UserModel m) => m..ratingCount = 1;
    await _pump(tester, race, counted(_apiCard()));
    await tester.scrollUntilVisible(find.text('عمل جيد'), 300, scrollable: find.byType(Scrollable).first);
    expect(find.text('عمل جيد'), findsOneWidget, reason: 'CONTROL: C3 answered first, and its review is drawn');
    profile.complete(counted(_apiProfile()));
    await _settle(tester);
    expect(<Object>[race.profileReads, race.reviewReads], <Object>[<String>[_c1], <String>[_c1]]);
    expect(find.text('عمل جيد'), findsOneWidget, reason: 'the profile that arrived after C3 put its empty array back over the served page');
    await _drainToasts(tester);
  });

  testWidgets('A REVIEW FILED BEFORE THE PROFILE ARRIVES STAYS LISTED (rev22, O-1): the row the store handed back joins the served page, so C2 answering afterwards does not draw the page without it', (WidgetTester tester) async {
    final Completer<UserModel?> profile = Completer<UserModel?>();
    final _Race race = _Race(profile.future, _Stand(answer: const HireStanding(project: _r1, reviewDue: true)));
    await _pump(tester, race, _apiCard()..ratingCount = 1);
    await _reviewOneStar(tester);
    expect(find.text('كتبته للتو'), findsOneWidget, reason: 'CONTROL: the filed review is listed before the profile arrives');
    // C2 counts it now.
    profile.complete(_apiProfile()..ratingCount = 2);
    await _settle(tester);
    expect(find.text('كتبته للتو'), findsOneWidget, reason: 'the profile that arrived after the filing drew the served page without it');
    await _drainToasts(tester);
  });

  testWidgets('A REPLY goes through the store — F3 tells the reviewer inside the reply', (WidgetTester tester) async {
    userPhone = _contractor;
    final _Stand stand = _Stand();
    final _Told bell = _Told();
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpWidget(BlocProvider<NotificationsCubit>.value(
      value: bell,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: _Self(stand),
              // One review on the profile: the card lists the served page only when its count says there is one.
              child: EachWorkerPage(worker: UserModel.fromJson(<String, dynamic>{'name': 'مقاول الاختبار', 'phone': _contractor, 'wasCustomer': false, 'ratingCount': 1})),
            ),
          ),
        ),
      ),
    ));
    await _settle(tester);
    await tester.scrollUntilVisible(find.text('رد على التقييم'), 300, scrollable: find.byType(Scrollable).first);
    await tester.tap(find.text('رد على التقييم'));
    await _settle(tester);
    await tester.enterText(find.descendant(of: find.byType(ReviewReplySheet), matching: find.byType(TextField)), 'شكرًا لك');
    await tester.tap(find.text('نشر الرد'));
    await _settle(tester);
    expect(stand.replied, <String>['$_r1 شكرًا لك'], reason: 'the reply went through the store the build chose');
    await _drainToasts(tester);
  });

  testWidgets('AN API CARD is asked about by the contractor\'s ACCOUNT, once — not again when the profile arrives — and a DUE review is filed through the store against its project, then said', (WidgetTester tester) async {
    final _Stand stand = _Stand(answer: const HireStanding(project: _r1, reviewDue: true));
    final _Customer cubit = _Customer(stand, fetched: _apiProfile());
    await _pump(tester, cubit, _apiCard());
    expect(cubit.profileReads, <String>[_c1], reason: 'CONTROL: the profile arrived, which is when a phone-keyed page used to ask');
    expect(stand.asked, <String>[_c1]);
    expect(find.text('اكتب تقييمًا'), findsOneWidget);

    await _reviewOneStar(tester);
    expect(stand.filed, <String>['$_c1|$_r1|stamped $_r1|1.0']);
    expect(find.text('قيّمت هذا المقاول'), findsOneWidget);
    expect(find.text('اكتب تقييمًا'), findsNothing);
    expect(find.text('كتبته للتو'), findsOneWidget, reason: 'the row the store handed back is the one listed');
    expect(find.text('شكرًا على تقييمك'), findsOneWidget);
    await _drainToasts(tester);
  });

  testWidgets('WRITTEN, the page says so and offers none', (WidgetTester tester) async {
    await _pump(tester, _Customer(_Stand(answer: const HireStanding(project: _r1, reviewed: true))), _apiCard());
    expect(find.text('قيّمت هذا المقاول'), findsOneWidget);
    expect(find.text('اكتب تقييمًا'), findsNothing);
  });

  testWidgets('A HIRE THAT ENTITLES NOTHING — neither due nor written (one still under way, 0389; or a review taken down) — draws nothing, and sends the customer to no completion step of its own', (WidgetTester tester) async {
    await _pump(tester, _Customer(_Stand(answer: const HireStanding(project: _r1))), _apiCard());
    expect(find.text('اكتب تقييمًا'), findsNothing);
    expect(find.text('قيّمت هذا المقاول'), findsNothing);
    // Written out rather than trusted to have gone with the widget that drew it.
    expect(find.textContaining('بعد تأكيد إنجاز المشروع'), findsNothing);
  });

  testWidgets('ALREADY REVIEWED AT THE DOOR (409: a review written since the page asked, on another device say — rev, H6-2 F3): said as its sentence, and the card turns to «قيّمت» with no button and no thanks', (WidgetTester tester) async {
    final _Stand stand = _Stand(answer: const HireStanding(project: _r1, reviewDue: true), refusal: const AlreadyReviewedException());
    await _pump(tester, _Customer(stand), _apiCard());
    expect(find.text('اكتب تقييمًا'), findsOneWidget, reason: 'CONTROL: offered before the send');
    await _reviewOneStar(tester);
    expect(find.text('سبق أن قيّمت هذا المقاول على هذا المشروع'), findsOneWidget);
    expect(find.text('قيّمت هذا المقاول'), findsOneWidget);
    expect(find.text('اكتب تقييمًا'), findsNothing);
    expect(<Finder>[find.text('شكرًا على تقييمك'), find.text('تعذر إضافة التقييم، حاول مرة أخرى')].map((Finder f) => f.evaluate().length),
        <int>[0, 0]);
    expect(stand.filed, isEmpty);
    await _drainToasts(tester);
  });

  testWidgets('A REVIEW REFUSED BY NAME — no hire there — is said as its sentence, not as a generic failure, and is still offered', (WidgetTester tester) async {
    final _Stand stand = _Stand(answer: const HireStanding(project: _r1, reviewDue: true), refusal: const ApiException(403, 'not_hired'));
    await _pump(tester, _Customer(stand), _apiCard());
    await _reviewOneStar(tester);
    expect(find.text('التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة'), findsOneWidget);
    expect(find.text('تعذر إضافة التقييم، حاول مرة أخرى'), findsNothing);
    expect(find.text('اكتب تقييمًا'), findsOneWidget);
    await _drainToasts(tester);
  });

  testWidgets('THE CONTROL — a store keyed by PHONE cannot ask about a card with none, and asks nothing; a GUEST asks nothing either (API)', (WidgetTester tester) async {
    isGuestUser = true;
    final _Stand guest = _Stand(answer: const HireStanding(project: _r1, reviewDue: true));
    await _pump(tester, _Customer(guest), _apiCard());
    expect(guest.asked, isEmpty);
    expect(find.text('اكتب تقييمًا'), findsNothing);
  });

  testWidgets('A CARD WITH NO ADDRESS YET (a slug alone) is asked about once the page has fetched one', (WidgetTester tester) async {
    final _Stand stand = _Stand(answer: const HireStanding(project: _r1, reviewDue: true));
    final _Customer cubit = _Customer(stand, fetched: _apiProfile());
    await _pump(tester, cubit, UserModel.fromJson(<String, dynamic>{'slug': 'muqawil-abc123', 'name': 'مقاول الاختبار', 'wasCustomer': false}));
    expect(cubit.profileReads, <String>['muqawil-abc123']);
    expect(stand.asked, <String>[_c1]);
    expect(find.text('اكتب تقييمًا'), findsOneWidget);
    // A slug alone is an address the page waits on: the reviews are read once the fetch gives it the account.
    expect(cubit.reviewReads, <String>[_c1]);
  });

  testWidgets("ON THE API BUILD the profile's menu blocks the contractor by the account the page holds, even with no phone (M2)", (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _Blocks blocks = _Blocks();
    BlockedUsers.instance.remoteForTesting = blocks;
    addTearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
    });
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _customer);
    final _Customer card = _Customer(_Stand(), fetched: _apiCard());
    _asAccount(card);
    await _pump(tester, card, _apiCard());
    await tester.tap(find.descendant(of: find.byType(AppBar), matching: find.byIcon(Icons.more_vert)));
    await _settle(tester);
    await tester.tap(find.text('حظر هذا الحساب'));
    await _settle(tester);
    await tester.tap(find.text('حظر'));
    await _settle(tester);
    expect(blocks.calls, <String>['PUT $_c1']);
    expect(BlockedUsers.instance.nameOf(_c1), 'مقاول الاختبار');
    await _drainToasts(tester);
  });

  testWidgets("ON THE API BUILD the profile's report names its account as the content, never the phone C2 carries (O1 would keep it in the report)", (WidgetTester tester) async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _Blocks blocks = _Blocks();
    final _Reports reports = _Reports();
    BlockedUsers.instance.remoteForTesting = blocks;
    debugReportFiler = reports;
    addTearDown(() {
      BlockedUsers.instance.remoteForTesting = null;
      BlockedUsers.instance.clearInMemory();
      debugReportFiler = null;
    });
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _customer);
    final _Customer card = _Customer(_Stand(), fetched: _apiProfile());
    _asAccount(card);
    await _pump(tester, card, _apiProfile());
    await tester.tap(find.descendant(of: find.byType(AppBar), matching: find.byIcon(Icons.more_vert)));
    await _settle(tester);
    await tester.tap(find.text('الإبلاغ عن حساب'));
    await _settle(tester);
    await tester.tap(find.text('إرسال البلاغ'));
    await _settle(tester);
    expect(reports.filed, <String>['profile|$_c1|$_c1']);
    await tester.tap(find.text('إلغاء'));
    await _settle(tester);
    expect(blocks.calls, isEmpty);
    await _drainToasts(tester);
  });

}

/// O1 as the report sheet sees it: the kind, the account, the content.
class _Reports implements ReportFiler {
  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async =>
      throw UnimplementedError('this test reports by account only');

  final List<String> filed = <String>[];
  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async =>
      filed.add('${report.kind.name}|$reportedId|${report.contentId}');
}

/// M2 as the block list sees it, where the server holds the list (the API build).
class _Blocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  final List<String> calls = <String>[];
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async => calls.add('PUT $blockedId');
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async => calls.add('DELETE $blockedId');
}


/// What a contractor publishes, as empty pages, recording each read.
class _Lists implements PublicProfileStore {
  final List<String> calls = <String>[];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async => null;
  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) async {
    calls.add('properties ${door.segment} $key');
    return const ProfileItems<Property>(<Property>[], null);
  }

  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) async {
    calls.add('listings ${door.segment} $key');
    return const ProfileItems<Listing>(<Listing>[], null);
  }

  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) async {
    calls.add('projects ${door.segment} $key');
    return const ProfileItems<AskedService>(<AskedService>[], null);
  }

  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => throw UnimplementedError('not opened here');
}
