// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The payment schedule on a project the API answered (E-2). No phone on the quote says who is
// looking, so the page is opened as a SIDE — and once the schedule is read, the side the store
// names wins. The page offers only what the store can file: no evidence picker where photographs
// cannot be attached yet, no stars where the completion ratings are not filed yet — each absence
// beside its control over a store that can. A project with an address opens the API's store; the
// editor stops at the thirty milestones every store enforces.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/plan_store.dart';
import 'package:real_state/data/api/plans_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/project_plan_editor_page.dart';
import 'package:real_state/ui/pages/project_plan_page.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';

const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee91';
const String _st1 = '01a0c1d2-0000-7000-8000-00000000aa91';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

/// A store whose answers and capabilities the test picks — the API's shape (`api: true`: it
/// tells, completes, files its own ratings and caps a milestone's amount) or Firestore's; both take
/// photographs and offer the completion stars unless [photos] or [rates] says otherwise.
class _Store implements PlanStore {
  _Store({this.plan, required this.api, this.photos = true, this.rates = true});
  ProjectPlan? plan;
  final bool api;
  final bool photos;
  final bool rates;
  final List<String> calls = <String>[];
  @override
  bool get tellsTheOtherParty => api;
  @override
  bool get completesTheProject => api;
  @override
  bool get takesPhotos => photos;
  @override
  bool get ratesAtCompletion => rates;
  @override
  bool get filesRatings => api;
  @override
  Future<void> rate(RateModel review) async => calls.add('rate ${review.rate}');
  @override
  num? get maxStageAmount => api ? ProjectStage.maxAmount : null;
  @override
  bool get editsFinished => !api;
  @override
  Future<ProjectPlan?> fetch() async {
    calls.add('fetch');
    return plan;
  }

  @override
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance}) async {
    calls.add('save');
    return draft;
  }

  @override
  Future<String> accept(ProjectPlan p) async {
    calls.add('accept v${p.structureVersion}');
    return 'now';
  }

  @override
  Future<String> move(ProjectStage s, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]}) async {
    calls.add('move ${s.apiId.isNotEmpty ? s.apiId : s.id} ${next.name} photos=${photos.length}');
    return 'now';
  }

  @override
  Future<void> markRated({required bool byCustomer}) async => calls.add('rated');
  @override
  Future<void> markJobRecorded() async => calls.add('recorded');
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A schedule as E1 answers it (or as Firestore holds it, with no side): two milestones.
/// A schedule: on the API when [role] names a side. [completed] is the server's completion (E1's
/// `completedAt`), which on the API alone makes a schedule finished — all paid does not (E-1 fix).
ProjectPlan _plan({String role = '', bool accepted = true, bool completed = false,
        List<StageStatus> statuses = const <StageStatus>[StageStatus.inProgress, StageStatus.pending]}) =>
    ProjectPlan(
      apiRequestId: role.isEmpty ? '' : _p1, structureVersion: role.isEmpty ? '' : '5', myRole: role,
      contractorPhone: role.isEmpty ? _contractor : '', contractorName: 'مقاول', acceptedByContractor: accepted,
      jobRecorded: completed,
      stages: <ProjectStage>[
        ProjectStage(id: 's1', apiId: role.isEmpty ? '' : _st1, title: 'الأساسات', amount: 100000, status: statuses[0]),
        ProjectStage(id: 's2', title: 'العظم', amount: 200000, status: statuses[1]),
      ],
    );

Future<void> _pump(WidgetTester tester, Widget page) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: BlocProvider<UsersCubit>(create: (_) => UsersCubit(notificationsFirestore: _Bell()), child: page),
    ),
  ));
  await _settle(tester);
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A project the API answered, opened as [side]: the owner's own project carries their phone, the
/// accepted quote carries none.
ProjectPlanPage _apiPage(_Store store, {required String side, String viewer = _customer, bool inProgress = true}) => ProjectPlanPage(
      customerPhone: side == 'customer' ? _customer : '', serviceDate: '2026-09-24T10:00:00.000Z',
      contractorPhone: '', contractorName: 'مقاول', viewerPhone: viewer,
      requestId: _p1, viewerSide: side, store: store, projectInProgress: inProgress,
    );

/// The same page over Firestore: no address, no side — the phones decide.
ProjectPlanPage _firestorePage(_Store store, {required String viewer, bool inProgress = true}) => ProjectPlanPage(
      customerPhone: _customer, serviceDate: '2026-09-24 10:00:00', contractorPhone: _contractor, contractorName: 'مقاول',
      viewerPhone: viewer, store: store, projectInProgress: inProgress,
    );

void main() {
  testWidgets('OPENED AS THE CUSTOMER with no phone on the quote to compare: the customer\'s empty state and its create button; with no side, the phones decide it is an onlooker\'s (the control)', (WidgetTester tester) async {
    await _pump(tester, _apiPage(_Store(api: true), side: 'customer'));
    expect(find.text('لا توجد خطة دفعات بعد'), findsOneWidget);
    expect(find.text('إنشاء خطة الدفعات'), findsOneWidget);

    await _pump(tester, ProjectPlanPage(customerPhone: '', serviceDate: 'd', contractorPhone: '', contractorName: 'مقاول',
        viewerPhone: _customer, store: _Store(api: true)));
    expect(find.text('لم يضع العميل خطة دفعات بعد'), findsOneWidget);
    expect(find.text('إنشاء خطة الدفعات'), findsNothing);
  });

  testWidgets('THE STORE\'S SIDE WINS: opened as the customer, the schedule says CONTRACTOR — the acceptance is offered, no edit, and it accepts at the version shown', (WidgetTester tester) async {
    final _Store store = _Store(api: true, plan: _plan(role: 'contractor', accepted: false));
    await _pump(tester, _apiPage(store, side: 'customer'));
    expect(find.byTooltip('تعديل الخطة'), findsNothing, reason: 'editing is the customer\'s');
    await tester.tap(find.text('أوافق على الخطة'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'accept v5', 'fetch'],
        reason: 'and read back: the database recounts on acceptance (E-1 fix 2)');
    expect(find.text('تم تسجيل موافقتك على الخطة'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE CONTRACTOR SEES THE ALL-PAID LINE TOO, beside their own acceptance — the act it names (rev, E-2 LOW 1)', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'contractor', accepted: false, statuses: paid)), side: 'contractor', viewer: _contractor));
    expect(find.text(kPlanPaidAwaitingAcceptance), findsOneWidget);
    expect(find.text('أوافق على الخطة'), findsOneWidget, reason: 'the acceptance the line names is offered beside it');
    expect(find.byTooltip('1'), findsNothing);
  });

  testWidgets('A FINISHED API SCHEDULE OFFERS NO EDIT — its store refuses one (`finished`); an API schedule still open does; a finished Firestore schedule does, as its callable saves it (the control) (rev, E-2 LOW 2)', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer', statuses: paid, completed: true)), side: 'customer'));
    expect(find.text('اكتمل المشروع'), findsOneWidget, reason: 'CONTROL: the schedule is finished');
    expect(find.byTooltip('تعديل الخطة'), findsNothing);

    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer'));
    expect(find.byTooltip('تعديل الخطة'), findsOneWidget);

    await _pump(tester, _firestorePage(_Store(api: false, plan: _plan(statuses: paid)), viewer: _customer));
    expect(find.text('اكتمل المشروع'), findsOneWidget);
    expect(find.byTooltip('تعديل الخطة'), findsOneWidget);
  });

  testWidgets('THE EDITOR OPENS WITH THE STORE\'S CAP: on the API a milestone over 100,000,000 is refused before anything is saved; on Firestore the same milestone is saved, as it always was (E-1 fix 2, N5 and N6)', (WidgetTester tester) async {
    ProjectPlan big(String role) => ProjectPlan(
          apiRequestId: role.isEmpty ? '' : _p1, structureVersion: role.isEmpty ? '' : '5', myRole: role,
          contractorPhone: role.isEmpty ? _contractor : '', contractorName: 'مقاول', acceptedByContractor: true,
          stages: <ProjectStage>[ProjectStage(id: 's1', apiId: role.isEmpty ? '' : _st1, title: 'الأساسات', amount: 100000001)],
        );
    Future<void> saveFromTheEditor() async {
      await tester.tap(find.byTooltip('تعديل الخطة'));
      await _settle(tester);
      await tester.tap(find.text('حفظ الخطة'));
      await _settle(tester);
    }

    final _Store api = _Store(api: true, plan: big('customer'));
    await _pump(tester, _apiPage(api, side: 'customer'));
    await saveFromTheEditor();
    expect(find.text(kPlanStageAmountTooLarge), findsOneWidget);
    expect(api.calls, <String>['fetch'], reason: 'refused in the editor: nothing reached the store');

    final _Store fs = _Store(api: false, plan: big(''));
    await _pump(tester, _firestorePage(fs, viewer: _customer));
    await saveFromTheEditor();
    expect(fs.calls, contains('save'));
    expect(find.text(kPlanStageAmountTooLarge), findsNothing);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('ALL PAID BUT NOT COMPLETED on the API — a schedule redrafted below what the contractor agreed — says what completes it: no «اكتمل», no stars; on Firestore all paid IS complete (the control)', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer', accepted: false, statuses: paid)), side: 'customer'));
    expect(find.text(kPlanPaidAwaitingAcceptance), findsOneWidget);
    expect(<Finder>[find.text('اكتمل المشروع'), find.byTooltip('1')].map((Finder f) => f.evaluate().length), <int>[0, 0]);

    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer', statuses: <StageStatus>[StageStatus.paid, StageStatus.approved])), side: 'customer'));
    expect(find.text(kPlanPaidAwaitingAcceptance), findsNothing, reason: 'CONTROL: a milestone still to pay is no such state');

    await _pump(tester, _firestorePage(_Store(api: false, plan: _plan(statuses: paid)), viewer: _customer));
    expect(find.text('اكتمل المشروع'), findsOneWidget);
    expect(find.text(kPlanPaidAwaitingAcceptance), findsNothing);
  });

  testWidgets('A FINISHED SCHEDULE ON A STORE THAT FILES NO RATINGS says so and asks for no stars; over Firestore the same schedule offers them (the control)', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    await _pump(tester, _apiPage(_Store(api: true, rates: false, plan: _plan(role: 'customer', statuses: paid, completed: true)), side: 'customer'));
    expect(find.text('اكتمل المشروع'), findsOneWidget);
    expect(find.text('تم اعتماد كل المراحل وسدادها.'), findsOneWidget);
    expect(find.byTooltip('1'), findsNothing);

    await _pump(tester, _firestorePage(_Store(api: false, plan: _plan(statuses: paid)), viewer: _customer));
    expect(find.text('اكتمل المشروع'), findsOneWidget);
    expect(find.byTooltip('1'), findsOneWidget);
  });

  testWidgets('A STORE THAT TAKES NO PHOTOGRAPHS is asked for a note and none, and the move goes by the milestone\'s own id; where the store takes them the evidence dialog opens (the control) — backing out of it cancels, confirming with none submits', (WidgetTester tester) async {
    final _Store api = _Store(api: true, photos: false, plan: _plan(role: 'contractor'));
    await _pump(tester, _apiPage(api, side: 'contractor', viewer: _contractor));
    await tester.tap(find.text('تم إنجاز المرحلة'));
    await _settle(tester);
    await tester.tap(find.text('متابعة'));
    await _settle(tester);
    expect(find.text('صور الإنجاز'), findsNothing);
    expect(api.calls, <String>['fetch', 'move $_st1 submitted photos=0', 'fetch'],
        reason: 'and read back: an API move is shown as the server holds it (E-1 fix)');
    expect(find.text('تم تحديث المرحلة'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));

    final _Store fs = _Store(api: false, plan: _plan());
    await _pump(tester, _firestorePage(fs, viewer: _contractor));
    await tester.tap(find.text('تم إنجاز المرحلة'));
    await _settle(tester);
    await tester.tap(find.text('متابعة'));
    await _settle(tester);
    expect(find.text('صور الإنجاز'), findsOneWidget);
    await tester.tap(find.text('إلغاء'));
    await _settle(tester);
    expect(fs.calls, <String>['fetch'], reason: 'backing out of the evidence cancels the move');

    // The other arm: confirming with no photographs is a real answer, and submits.
    await tester.tap(find.text('تم إنجاز المرحلة'));
    await _settle(tester);
    await tester.tap(find.text('متابعة'));
    await _settle(tester);
    await tester.tap(find.text('تأكيد الإنجاز'));
    await _settle(tester);
    expect(fs.calls, <String>['fetch', 'move s1 submitted photos=0']);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('A FINISHED API SCHEDULE offers its stars, and a star is filed THROUGH THE STORE (F4, the other party unnamed) — then the thanks, and nothing asked again', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    final _Store store = _Store(api: true, plan: _plan(role: 'contractor', statuses: paid, completed: true));
    // The hired contractor, holding no phone of the customer's: the store knows who is rated.
    await _pump(tester, _apiPage(store, side: 'contractor', viewer: _contractor));
    await tester.tap(find.byTooltip('5'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0', 'rated']);
    expect(find.text('شكرا على تقييمك'), findsOneWidget);
    expect(find.byTooltip('5'), findsNothing, reason: 'the prompt stops asking once the say is on record');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE EDITOR stops at the thirty milestones every store enforces — said, and not added', (WidgetTester tester) async {
    await _pump(tester, ProjectPlanEditorPage(initialStages: <ProjectStage>[
      for (int i = 1; i <= ProjectPlan.maxStages; i++) ProjectStage(id: 's$i', title: 'مرحلة $i', amount: 1000),
    ]));
    final Finder add = find.text('إضافة مرحلة');
    await tester.scrollUntilVisible(add, 400, scrollable: find.byType(Scrollable).first);
    await tester.tap(add);
    await _settle(tester);
    expect(find.text('يمكن تقسيم الخطة إلى 30 مرحلة كحد أقصى'), findsOneWidget);
    expect(find.text('مرحلة 31'), findsNothing);
    expect(find.textContaining('مرحلة 30'), findsWidgets, reason: 'CONTROL: the thirtieth is there');
  });

  testWidgets('THE CARD hands the page the project\'s address and the side it was drawn for; a Firestore project\'s card hands no address', (WidgetTester tester) async {
    Future<ProjectPlanPage> opened(AskedService project, String side) async {
      await _pump(tester, Scaffold(body: PlanEntryCard(askedService: project, viewerSide: side, contractorPhone: '', contractorName: 'مقاول')));
      await tester.tap(find.byType(PlanEntryCard));
      await _settle(tester);
      return tester.widget<ProjectPlanPage>(find.byType(ProjectPlanPage));
    }

    final ProjectPlanPage api = await opened(AskedService.fromJson(<String, dynamic>{'apiId': _p1, 'customerPhone': '', 'date': 'd', 'status': 'inProgress'}), 'contractor');
    expect(<Object>[api.requestId, api.viewerSide, api.projectInProgress], <Object>[_p1, 'contractor', true]);
    final ProjectPlanPage ended = await opened(AskedService.fromJson(<String, dynamic>{'apiId': _p1, 'customerPhone': '', 'date': 'd', 'status': 'completed'}), 'customer');
    expect(ended.projectInProgress, isFalse, reason: 'the card hands the page the project\'s own state');
    final ProjectPlanPage fs = await opened(AskedService.fromJson(<String, dynamic>{'customerPhone': _customer, 'date': 'd'}), 'customer');
    expect(<String>[fs.requestId, fs.viewerSide], <String>['', 'customer']);
  });

  testWidgets('A PROJECT WHOSE WORK HAS ENDED offers no create and no edit on the API — E2 drafts only while it is in progress (`no_hire`, `finished`); in progress the API offers both; ended, Firestore still offers both, as its callable checks no status (the control) (rev, E-2 fix\'s LOW)', (WidgetTester tester) async {
    await _pump(tester, _apiPage(_Store(api: true), side: 'customer', inProgress: false));
    expect(find.text('لا توجد خطة دفعات بعد'), findsOneWidget, reason: 'CONTROL: the empty view, as the customer');
    expect(find.text('إنشاء خطة الدفعات'), findsNothing);
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer', inProgress: false));
    expect(find.byTooltip('تعديل الخطة'), findsNothing);

    await _pump(tester, _apiPage(_Store(api: true), side: 'customer'));
    expect(find.text('إنشاء خطة الدفعات'), findsOneWidget);
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer'));
    expect(find.byTooltip('تعديل الخطة'), findsOneWidget);

    await _pump(tester, _firestorePage(_Store(api: false), viewer: _customer, inProgress: false));
    expect(find.text('إنشاء خطة الدفعات'), findsOneWidget);
    await _pump(tester, _firestorePage(_Store(api: false, plan: _plan()), viewer: _customer, inProgress: false));
    expect(find.byTooltip('تعديل الخطة'), findsOneWidget);
  });

  testWidgets('ON FIRESTORE the phones decide even when a side is passed: the contractor by phone, opened as the customer, is offered the contractor\'s move', (WidgetTester tester) async {
    await _pump(tester, ProjectPlanPage(customerPhone: _customer, serviceDate: 'd', contractorPhone: _contractor, contractorName: 'مقاول',
        viewerPhone: _contractor, viewerSide: 'customer', store: _Store(api: false, plan: _plan())));
    expect(find.text('تم إنجاز المرحلة'), findsOneWidget);
    expect(find.byTooltip('تعديل الخطة'), findsNothing);
  });

  test('A PROJECT WITH AN ADDRESS opens the API\'s store for that address; one without opens none, and the cubit makes Firestore\'s', () {
    final PlanStore? api = planStoreFor(_p1);
    expect(api, isA<ApiPlanStore>());
    expect((api! as ApiPlanStore).requestId, _p1);
    expect(planStoreFor(''), isNull);
  });

  group('the cubit\'s sides and what the store files', () {
    ProjectPlanCubit cubit(_Store store, {String side = '', String viewer = _customer, List<String>? rated}) => ProjectPlanCubit(
          customerPhone: '', serviceDate: 'd', contractorPhone: '', contractorName: 'مقاول', viewerPhone: viewer,
          viewerSide: side, store: store, notifications: _Bell(),
          rate: (String phone, RateModel rating) async => rated?.add(phone),
        );

    test('OPENED AS A SIDE, it is that side until the store names one — then the store\'s', () async {
      final _Store none = _Store(api: true);
      final ProjectPlanCubit c = cubit(none, side: 'contractor');
      expect(<bool>[c.isContractor, c.isCustomer], <bool>[true, false]);
      await c.load();
      expect(<bool>[c.isContractor, c.isCustomer], <bool>[true, false], reason: 'no schedule, no side from the store');

      final ProjectPlanCubit named = cubit(_Store(api: true, plan: _plan(role: 'customer')), side: 'contractor');
      await named.load();
      expect(<bool>[named.isCustomer, named.isContractor], <bool>[true, false]);
    });

    test('WITH NO SIDE, the phones decide, as they always have on Firestore', () {
      final ProjectPlanCubit byPhone = ProjectPlanCubit(customerPhone: _customer, serviceDate: 'd', contractorPhone: _contractor,
          contractorName: 'مقاول', viewerPhone: _contractor, store: _Store(api: false), notifications: _Bell());
      expect(<bool>[byPhone.isContractor, byPhone.isCustomer], <bool>[true, false]);
    });

    test('A STORE THAT FILES NO COMPLETION RATINGS is never handed one — even by the contractor who can see the customer\'s phone; a store that does is (the control)', () async {
      const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
      final List<String> rated = <String>[];
      final _Store api = _Store(api: true, rates: false, plan: _plan(role: 'contractor', statuses: paid, completed: true));
      // The hired contractor on a project whose customer's phone they were given, on a schedule the
      // server completed: every other check in the rating passes, so the store's answer is the only
      // thing that stops it.
      final ProjectPlanCubit c = ProjectPlanCubit(customerPhone: _customer, serviceDate: 'd', contractorPhone: '',
          contractorName: 'مقاول', viewerPhone: _contractor, viewerSide: 'contractor', store: api, notifications: _Bell(),
          rate: (String phone, RateModel rating) async => rated.add(phone));
      await c.load();
      expect(<Object>[c.ratesAtCompletion, await c.submitRating(5)], <Object>[false, false]);
      expect(<Object>[rated, api.calls], <Object>[<String>[], <String>['fetch']]);

      final _Store fs = _Store(api: false, plan: _plan(statuses: paid));
      final ProjectPlanCubit f = ProjectPlanCubit(customerPhone: _customer, serviceDate: 'd', contractorPhone: _contractor,
          contractorName: 'مقاول', viewerPhone: _customer, store: fs, notifications: _Bell(),
          rate: (String phone, RateModel rating) async => rated.add(phone));
      await f.load();
      expect(<Object>[f.ratesAtCompletion, await f.submitRating(5)], <Object>[true, true]);
      expect(<Object>[rated, fs.calls.last], <Object>[<String>[_contractor], 'rated']);
    });

    test('OVER FIRESTORE a rating is filed by the other party\'s PHONE — so none is filed without one, or against the rater\'s own; with a real other party it is (the control)', () async {
      const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
      final List<String> rated = <String>[];
      // The customer rates the contractor on a Firestore schedule; only the contractor's phone varies.
      Future<String> rateWith(String contractorPhone) async {
        final _Store fs = _Store(api: false, plan: _plan(statuses: paid));
        final ProjectPlanCubit c = ProjectPlanCubit(customerPhone: _customer, serviceDate: 'd', contractorPhone: contractorPhone,
            contractorName: 'مقاول', viewerPhone: _customer, store: fs, notifications: _Bell(),
            rate: (String phone, RateModel rating) async => rated.add(phone));
        await c.load();
        return '${await c.submitRating(5)} flagged=${fs.calls.contains('rated')}';
      }
      expect(<String>[await rateWith(''), await rateWith(_customer), await rateWith(_contractor)],
          <String>['false flagged=false', 'false flagged=false', 'true flagged=true']);
      expect(rated, <String>[_contractor], reason: 'the phone\'s rater is reached only with a real other party');
    });
  });
}
