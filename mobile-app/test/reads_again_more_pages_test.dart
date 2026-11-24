// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// MORE PAGES READ AGAIN WHEN SHOWN AGAIN (the owner, 12 Nov 2026, first-hand: «update any page you navigate to it»,
// «even if the user popped a page then the next page should update»): «المفضلة»'s tabs, «الطلبات المحفوظة», a
// contractor's past works, a project's schedule, and the ratings. The signal itself is held in
// reads_again_when_shown_test.dart; here, what each page does with it.
//
// Every one of these reads QUIETLY: what is drawn stays drawn while the read runs, and a failure keeps it and says
// nothing. So each page's case has the read again, AND what is on screen while it runs or after it fails.
//
// «المفضلة» is a TabBarView, which leaves every tab it built shown to TickerMode: only the tab in view reads on a pop,
// one out of view reads when it is chosen next, and moving between tabs otherwise reads nothing (saved_page_test.dart
// holds that last half). Fixtures: backend/etl/fixtures/known-numbers.txt (the two phones below).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/contractors_reads.dart' show PortfolioPage;
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/plan_store.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_states.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/ratings_cubit/ratings_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/contractor_works_page.dart';
import 'package:real_state/ui/pages/project_plan_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/pages/saved_page.dart';
import 'package:real_state/ui/pages/saved_requests_page.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart';

const String _contractorPhone = '+966552160050', _customerPhone = '+966552160053';

const String _flat = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _flatTwo = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _contractor = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _project = '01a0c1d2-0000-7000-8000-0000000000d1';
const String _projectTwo = '01a0c1d2-0000-7000-8000-0000000000d2';

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

/// Some pages' spinners never stop, so no pumpAndSettle. A second covers a page's transition (300 ms) with room.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// An opaque page over whatever is on top, the way every page of the app is opened.
Future<void> _cover(WidgetTester tester) async {
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
  await _settle(tester);
  expect(find.text('صفحة فوقها'), findsOneWidget, reason: 'the page above is drawn, or nothing was covered');
}

Future<void> _uncover(WidgetTester tester) async {
  _nav.currentState!.pop();
  await _settle(tester);
}

Future<void> _app(WidgetTester tester, Widget home, {List<BlocProvider<dynamic>> providers = const <BlocProvider<dynamic>>[]}) async {
  tester.view.physicalSize = const Size(400, 1600);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  final Widget app = MaterialApp(navigatorKey: _nav, home: home);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => providers.isEmpty ? app : MultiBlocProvider(providers: providers, child: app),
  ));
  await _settle(tester);
}

// ---------------------------------------------------------------------------------------------- «المفضلة»

String _flatTitle(String id, int read) => 'شقة ${id == _flat ? 'الملقا' : 'النرجس'} قراءة $read';

/// G5 by address, counted per advert. [gone]: answered with nothing (a 404, or a read that failed: the same null).
/// [hold]: the next reads wait on it.
class _PropertyReads implements PropertiesReads {
  final List<String> asked = <String>[];
  final Set<String> gone = <String>{};
  Completer<void>? hold;

  @override
  Future<Property?> fetchById(String id) async {
    asked.add(id);
    final int read = asked.where((String a) => a == id).length;
    await hold?.future;
    if (gone.contains(id)) return null;
    return Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': _flatTitle(id, read), 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض',
      'district': 'الملقا', 'area': 180, 'price': 900000, 'images': <String>[],
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
    }, id: id);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _ListingReads implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// C2 and D2 by address, counted. [goneProjects]: D2 answers nothing for these.
class _Users extends UsersCubit {
  final List<String> asked = <String>[];
  final List<String> projects = <String>[];
  final Set<String> goneProjects = <String>{};

  @override
  Future<UserModel?> loadProfile(String address) async {
    asked.add(address);
    return UserModel.fromJson(<String, dynamic>{'apiId': address, 'phone': '', 'name': 'مقاول محفوظ', 'location': 'الرياض'});
  }

  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    projects.add(apiId);
    if (goneProjects.contains(apiId)) return null;
    return AskedService.fromJson(<String, dynamic>{
      'apiId': apiId, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'posterFirstName': '',
      'serviceDetails': 'ترميم مطبخ كامل مع تغيير البلاط', 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': true, 'status': 'open', 'services': <String>['سباكة'], 'photoCount': 0,
    });
  }
}

Future<(_PropertyReads, _Users)> _saved(WidgetTester tester) async {
  final _PropertyReads props = _PropertyReads();
  final _ListingReads goods = _ListingReads();
  final _Users users = _Users();
  final PropertiesCubit properties = PropertiesCubit(propertiesReads: props);
  final ListingsCubit listings = ListingsCubit(listingsReads: goods, listingsWrites: goods, listingsOwner: goods);
  addTearDown(properties.close);
  addTearDown(listings.close);
  addTearDown(users.close);
  await _app(tester, const SavedPage(), providers: <BlocProvider<dynamic>>[
    BlocProvider<PropertiesCubit>.value(value: properties),
    BlocProvider<ListingsCubit>.value(value: listings),
    BlocProvider<UsersCubit>.value(value: users),
  ]);
  return (props, users);
}

Future<void> _chooseTab(WidgetTester tester, String tab) async {
  await tester.tap(find.text(tab));
  await _settle(tester);
}

// ---------------------------------------------------------------------------------------------- past works

/// C4 from a cursor: each first page is one work named by the read that answered it, and goes on to a second page.
class _Works {
  int firstPages = 0;
  final List<String> asked = <String>[];
  Object? fail;

  Future<PortfolioPage> load(PageCursor? cursor) async {
    asked.add(cursor == null ? 'first' : 'more');
    if (fail != null) throw fail!;
    if (cursor == null) {
      firstPages++;
      return PortfolioPage(
        projects: <Map<String, dynamic>>[<String, dynamic>{'id': 'w$firstPages', 'name': 'عمل القراءة $firstPages'}],
        cursor: const PageCursor(<String, dynamic>{'id': 'w'}),
        exhausted: false,
      );
    }
    return const PortfolioPage(
      projects: <Map<String, dynamic>>[<String, dynamic>{'id': 'x', 'name': 'عمل الصفحة الثانية'}],
      cursor: null,
      exhausted: true,
    );
  }
}

// ---------------------------------------------------------------------------------------------- the schedule

ProjectPlan _plan(String title) => ProjectPlan(
      apiRequestId: _project, structureVersion: '5', myRole: 'customer', contractorPhone: '', contractorName: 'مقاول',
      acceptedByContractor: true,
      stages: <ProjectStage>[ProjectStage(id: 's1', title: title, amount: 100000, status: StageStatus.pending)],
    );

/// E1, counted. Each fetch takes the next of [holds] when one is queued, and answers what it is completed with.
class _PlanStore implements PlanStore {
  _PlanStore(this.plan);
  ProjectPlan? plan;
  int fetches = 0;
  final List<Completer<ProjectPlan?>> holds = <Completer<ProjectPlan?>>[];
  Object? fail;

  @override
  num? get maxStageAmount => ProjectStage.maxAmount;

  @override
  Future<ProjectPlan?> fetch() async {
    fetches++;
    if (holds.isNotEmpty) return holds.removeAt(0).future;
    if (fail != null) throw fail!;
    return plan;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ProjectPlanCubit _planCubit(_PlanStore store) => ProjectPlanCubit(
      customerPhone: _customerPhone, serviceDate: '2026-09-24T10:00:00.000Z', contractorPhone: _contractorPhone,
      contractorName: 'مقاول', viewerPhone: _customerPhone, viewerSide: 'customer', store: store,
    );

String? _shownStage(ProjectPlanStates s) => s is ProjectPlanReady ? s.plan?.stages.first.title : null;

// ---------------------------------------------------------------------------------------------- the ratings

class _Ratings implements MyRatingsStore {
  int pages = 0;
  Object? fail;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    pages++;
    if (fail != null) throw fail!;
    return RatingsRead(
      summary: const RatingsSummary(
          overall: KindRating(count: 1, avg: 5), project: KindRating(count: 1, avg: 5), property: KindRating.none, good: KindRating.none),
      items: <RatingItem>[
        RatingItem(
          kind: RatingKind.project, id: 'r1', thingId: 't1', title: 'تقييم القراءة $pages', rate: 5, body: '',
          writtenAt: DateTime.utc(2026, 11, 12, 10), reply: '', repliedAt: null, raterName: 'ناصر',
        ),
      ],
      next: null,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final List<SavedIdStore> _savedStores = <SavedIdStore>[
  SavedContractors.instance, SavedProperties.instance, SavedListings.instance, SavedRequests.instance,
];

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    // Signed in: a guest saves nothing (the owner, 24 Nov 2026), so these are an account's lists; no remote is reached.
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await signInSavedStores(_savedStores);
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    forgetSavedTestRemotes(_savedStores);
  });

  group('«المفضلة»', () {
    testWidgets('a pop reads the tab in view again, and only it; a tab out of view reads when chosen next, once',
        (WidgetTester tester) async {
      await SavedContractors.instance.save(_contractor, ownerPhone: kSavedTestAccount);
      await SavedProperties.instance.save(_flat, ownerPhone: kSavedTestAccount);
      final (_PropertyReads props, _Users users) = await _saved(tester);
      expect(users.asked, <String>[_contractor], reason: 'the contractors\' tab opened first and read once');
      await _chooseTab(tester, kSavedPropertiesTab);
      expect(props.asked, <String>[_flat]);
      expect(find.text(_flatTitle(_flat, 1)), findsOneWidget);

      await _cover(tester);
      expect(props.asked, <String>[_flat], reason: 'covered: nothing read');
      await _uncover(tester);
      expect(props.asked, <String>[_flat, _flat], reason: 'the tab in view reads again on the pop');
      expect(find.text(_flatTitle(_flat, 2)), findsOneWidget, reason: 'and draws what the second read answered');
      expect(users.asked, <String>[_contractor], reason: 'the contractors\' tab, built and out of view, read nothing');

      await _chooseTab(tester, kSavedContractorsTab);
      expect(users.asked, <String>[_contractor, _contractor], reason: 'out of view on the pop: read when chosen next');
      await _chooseTab(tester, kSavedPropertiesTab);
      await _chooseTab(tester, kSavedContractorsTab);
      expect(users.asked, <String>[_contractor, _contractor], reason: 'once: moving between tabs otherwise reads nothing');
      expect(props.asked, <String>[_flat, _flat]);
    });

    testWidgets('the rows stay drawn while the read runs, with no spinner; a drawn advert that answers nothing keeps '
        'its row, one not drawn stays out', (WidgetTester tester) async {
      await SavedProperties.instance.save(_flat, ownerPhone: kSavedTestAccount);
      await SavedProperties.instance.save(_flatTwo, ownerPhone: kSavedTestAccount);
      final (_PropertyReads props, _Users _) = await _saved(tester);
      props.gone.add(_flatTwo);
      await _chooseTab(tester, kSavedPropertiesTab);
      expect(find.text(_flatTitle(_flat, 1)), findsOneWidget);
      expect(find.text(_flatTitle(_flatTwo, 1)), findsNothing, reason: 'answered nothing on the opening read: left out');

      await _cover(tester);
      props.hold = Completer<void>();
      await _uncover(tester);
      expect(props.asked.where((String a) => a == _flat).length, 2, reason: 'the read again is out');
      expect(find.text(_flatTitle(_flat, 1)), findsOneWidget, reason: 'the row stays while it runs');
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'a read again is quiet');

      props.gone
        ..clear()
        ..add(_flat);
      props.hold!.complete();
      await _settle(tester);
      expect(find.text(_flatTitle(_flat, 1)), findsOneWidget,
          reason: 'drawn, then nothing back: kept as drawn (a failed read must not empty the list)');
      expect(find.text(_flatTitle(_flatTwo, 2)), findsOneWidget, reason: 'and the one that answers now is drawn');
      expect(SavedProperties.instance.all.toSet(), <String>{_flat, _flatTwo}, reason: 'no heart taken off');
    });

    testWidgets('«الطلبات المحفوظة» reads again on a pop; a drawn project that answers nothing keeps its card',
        (WidgetTester tester) async {
      await SavedRequests.instance.save(_project, ownerPhone: kSavedTestAccount);
      await SavedRequests.instance.save(_projectTwo, ownerPhone: kSavedTestAccount);
      final _Users users = _Users()..goneProjects.add(_projectTwo);
      addTearDown(users.close);
      await _app(tester, BlocProvider<UsersCubit>.value(value: users, child: const SavedRequestsPage()));
      expect(users.projects.toSet(), <String>{_project, _projectTwo});
      expect(find.byType(ProjectCard), findsOneWidget);

      await _cover(tester);
      users.goneProjects
        ..clear()
        ..add(_project);
      await _uncover(tester);
      expect(users.projects.length, 4, reason: 'both read again on the pop');
      expect(find.byType(ProjectCard), findsNWidgets(2),
          reason: 'the drawn one that answered nothing is kept, the one that answers now is drawn');
    });
  });

  group('a contractor\'s past works', () {
    testWidgets('a pop reads the first page again and it stands in for the pages drawn; a failure keeps them, quietly',
        (WidgetTester tester) async {
      final _Works works = _Works();
      await _app(
        tester,
        ContractorWorksPage(
          contractor: UserModel.fromJson(<String, dynamic>{'apiId': _contractor, 'phone': '', 'name': 'مقاول', 'location': 'الرياض'}),
          total: 2,
          load: works.load,
          onOpen: (_) {},
          onToggleSave: (_) async {},
        ),
      );
      expect(find.text('عمل القراءة 1'), findsOneWidget);
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(find.text('عمل الصفحة الثانية'), findsOneWidget);

      await _cover(tester);
      expect(works.asked, <String>['first', 'more'], reason: 'covered: nothing read');
      await _uncover(tester);
      expect(works.asked, <String>['first', 'more', 'first']);
      expect(find.text('عمل القراءة 2'), findsOneWidget);
      expect(find.text('عمل القراءة 1'), findsNothing, reason: 'the first page read again stands in for what was drawn');
      expect(find.text('عمل الصفحة الثانية'), findsNothing);
      expect(find.text(kLoadMore), findsOneWidget, reason: 'and the list goes on from its cursor');

      works.fail = const ApiException(0, 'network');
      await _cover(tester);
      await _uncover(tester);
      expect(works.asked.last, 'first');
      expect(find.text('عمل القراءة 2'), findsOneWidget, reason: 'a failed read again keeps the works drawn');
      expect(find.text(kWorksUnreadable), findsNothing, reason: 'and says nothing');
    });
  });

  group('a project\'s schedule', () {
    testWidgets('the page reads its schedule again on a pop, and draws the answer', (WidgetTester tester) async {
      final _PlanStore store = _PlanStore(_plan('الأساسات'));
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      await _app(
        tester,
        BlocProvider<UsersCubit>.value(
          value: users,
          child: ProjectPlanPage(
            customerPhone: _customerPhone, serviceDate: '2026-09-24T10:00:00.000Z', contractorPhone: '',
            contractorName: 'مقاول', viewerPhone: _customerPhone, requestId: _project, viewerSide: 'customer', store: store,
          ),
        ),
      );
      expect(store.fetches, 1);
      expect(find.text('الأساسات'), findsOneWidget);
      store.plan = _plan('العظم');
      await _cover(tester);
      expect(store.fetches, 1, reason: 'covered: nothing read');
      await _uncover(tester);
      expect(store.fetches, 2);
      expect(find.text('العظم'), findsOneWidget);
    });

    test('a read again is not asked while the opening read is out, and is dropped if the page moved meanwhile', () async {
      final _PlanStore store = _PlanStore(_plan('الأساسات'));
      final ProjectPlanCubit cubit = _planCubit(store);
      addTearDown(cubit.close);
      final List<String?> drawn = <String?>[];
      final StreamSubscription<ProjectPlanStates> sub = cubit.stream.listen((ProjectPlanStates s) => drawn.add(_shownStage(s)));
      addTearDown(sub.cancel);

      final Completer<ProjectPlan?> opening = Completer<ProjectPlan?>();
      store.holds.add(opening);
      final Future<void> loading = cubit.load();
      await cubit.readAgain();
      expect(store.fetches, 1, reason: 'the opening read is out: no second read');
      opening.complete(_plan('الأساسات'));
      await loading;

      final Completer<ProjectPlan?> again = Completer<ProjectPlan?>();
      final Completer<ProjectPlan?> reopened = Completer<ProjectPlan?>();
      store.holds.addAll(<Completer<ProjectPlan?>>[again, reopened]);
      final Future<void> reading = cubit.readAgain();
      expect(store.fetches, 2, reason: 'settled: the read again is asked');
      final Future<void> reloading = cubit.load();
      again.complete(_plan('قديمة'));
      await reading;
      expect(cubit.state, isA<ProjectPlanLoading>(),
          reason: 'the page moved (read from the top) while the read again was out: its answer is dropped');
      reopened.complete(_plan('العظم'));
      await reloading;
      // The stream hands states on asynchronously: let it catch up before reading what it drew.
      await Future<void>.delayed(Duration.zero);
      expect(drawn, <String?>[null, 'الأساسات', null, 'العظم']);
      expect(_shownStage(cubit.state), 'العظم');
    });

    test('a failed read again keeps the schedule drawn; a page that failed to open is read again', () async {
      final _PlanStore store = _PlanStore(_plan('الأساسات'));
      final ProjectPlanCubit cubit = _planCubit(store);
      addTearDown(cubit.close);
      await cubit.load();
      store.fail = const ApiException(0, 'network');
      await cubit.readAgain();
      expect(store.fetches, 2);
      expect(_shownStage(cubit.state), 'الأساسات');

      await cubit.load();
      expect(cubit.state, isA<ProjectPlanFailure>());
      store.fail = null;
      store.plan = _plan('العظم');
      await cubit.readAgain();
      expect(_shownStage(cubit.state), 'العظم');
    });
  });

  group('the ratings', () {
    testWidgets('a pop reads the shown tab again and draws it; a failure keeps the ratings and says nothing',
        (WidgetTester tester) async {
      final _Ratings store = _Ratings();
      await _app(tester, RatingsPage(store: store));
      expect(store.pages, 1);
      expect(find.text('تقييم القراءة 1'), findsOneWidget);

      await _cover(tester);
      expect(store.pages, 1, reason: 'covered: nothing read');
      await _uncover(tester);
      expect(store.pages, 2);
      expect(find.text('تقييم القراءة 2'), findsOneWidget);

      store.fail = const ApiException(0, 'network');
      await _cover(tester);
      await _uncover(tester);
      expect(store.pages, 3);
      expect(find.text('تقييم القراءة 2'), findsOneWidget, reason: 'the ratings drawn stay');
      expect(find.text(kRatingsLoadFailed), findsNothing, reason: 'a read again says nothing when it fails');
      final RatingsCubit cubit = BlocProvider.of<RatingsCubit>(tester.element(find.text('تقييم القراءة 2')));
      expect(cubit.state.errors, 0);

      // The control: a pull, or «إعادة المحاولة», still says it.
      await cubit.refresh();
      await tester.pump();
      expect(cubit.state.errors, 1);
      await _settle(tester);
      await tester.pump(const Duration(seconds: 4));
    });
  });
}
