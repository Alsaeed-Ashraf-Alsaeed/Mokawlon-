// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The payment schedule on a project the API answered (E-2). No phone on the quote says who is
// looking, so the page is opened as a SIDE — and once the schedule is read, the side the store
// names wins. A finished schedule or an ended project offers no edit, a star is filed through the
// store, a project with an address opens the API's store, and the editor holds the store's cap
// and stops at the thirty milestones.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/plan_store.dart';
import 'package:real_state/data/api/plans_api.dart';
import 'package:real_state/data/api/project_reviews.dart' show AlreadyReviewedException;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';
import 'package:real_state/ui/pages/project_plan_editor_page.dart';
import 'package:real_state/ui/pages/project_plan_page.dart';
import 'package:real_state/ui/widgets/project_plan/add_work_dialog.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';

const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee91';
const String _st1 = '01a0c1d2-0000-7000-8000-00000000aa91';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _contractor = '+966552160050', _customer = '+966552160053';

/// A store whose answers the test picks — the API's shape (`api: true`: it caps a milestone's
/// amount).
class _Store implements PlanStore {
  _Store({this.plan, required this.api});
  ProjectPlan? plan;
  final bool api;
  final List<String> calls = <String>[];
  /// The milestone keys each save sent, in order (G6).
  final List<List<String>> saved = <List<String>>[];
  /// Thrown by the next save, when set.
  Object? refuse;
  /// What reached F4, as the box composed it.
  final List<RateModel> reviews = <RateModel>[];
  /// Thrown by the next rating, when set.
  Object? refuseRate;
  /// When set, the next rating waits for it (a send that is out while the test does something else).
  Completer<void>? holdRate;
  @override
  Future<void> rate(RateModel review) async {
    calls.add('rate ${review.rate}');
    reviews.add(review);
    final Completer<void>? hold = holdRate;
    if (hold != null) {
      holdRate = null;
      await hold.future;
    }
    final Object? no = refuseRate;
    if (no != null) {
      refuseRate = null;
      throw no;
    }
  }
  @override
  num? get maxStageAmount => api ? ProjectStage.maxAmount : null;
  @override
  Future<ProjectPlan?> fetch() async {
    calls.add('fetch');
    return plan;
  }

  @override
  Future<ProjectPlan> save(ProjectPlan draft, {required bool resetAcceptance}) async {
    calls.add('save');
    saved.add(<String>[for (final ProjectStage s in draft.stages) s.id]);
    final Object? no = refuse;
    if (no != null) {
      refuse = null;
      throw no;
    }
    return draft;
  }

  @override
  Future<String> accept(ProjectPlan p) async {
    calls.add('accept v${p.structureVersion}');
    return 'now';
  }

  /// Thrown by the next close, when set (E6).
  Object? refuseClose;
  @override
  Future<void> close() async {
    calls.add('close');
    final Object? no = refuseClose;
    if (no != null) {
      refuseClose = null;
      throw no;
    }
    plan = null;
  }

  /// E7: thrown by the next ask, withdrawal or answer, when set; else [after] names the schedule
  /// the server then holds (an agreement always holds none).
  Object? refuseClosing;
  final Map<String, ProjectPlan?> after = <String, ProjectPlan?>{};
  /// The reason a refusal carried (R2), the last one.
  String? refusalReason;
  void _closing(String call) {
    calls.add(call);
    final Object? no = refuseClosing;
    if (no != null) {
      refuseClosing = null;
      throw no;
    }
    if (call == 'agree') {
      plan = null;
    } else if (after.containsKey(call)) {
      plan = after[call];
    }
  }

  @override
  Future<void> askToClose() async => _closing('ask');
  @override
  Future<void> withdrawCloseAsk() async => _closing('withdraw');
  @override
  Future<void> answerCloseAsk({required bool agree, String reason = ''}) async {
    refusalReason = reason;
    _closing(agree ? 'agree' : 'refuse');
  }

  @override
  Future<String> move(ProjectStage s, StageStatus next, {String note = '', List<PickedPhoto> photos = const <PickedPhoto>[]}) async {
    calls.add('move ${s.apiId.isNotEmpty ? s.apiId : s.id} ${next.name} photos=${photos.length}');
    return 'now';
  }
}

/// A schedule as E1 answers it (or as Firestore holds it, with no side): two milestones.
/// A schedule: on the API when [role] names a side. [completed] is the server's completion (E1's
/// `completedAt`), which on the API alone makes a schedule finished — all paid does not (E-1 fix).
ProjectPlan _plan({String role = '', bool accepted = true, bool completed = false, num? agreed, bool asked = false,
        List<StageStatus> statuses = const <StageStatus>[StageStatus.inProgress, StageStatus.pending]}) =>
    ProjectPlan(
      acceptedTotal: agreed,
      closeAskedAt: asked ? '2026-11-08T10:00:00.000Z' : null,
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
      home: BlocProvider<UsersCubit>(create: (_) => UsersCubit(), child: page),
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
ProjectPlanPage _apiPage(_Store store,
        {required String side, String viewer = _customer, bool inProgress = true, bool completed = false, String customerName = '', String projectLabel = ''}) =>
    ProjectPlanPage(
      customerPhone: side == 'customer' ? _customer : '', serviceDate: '2026-09-24T10:00:00.000Z',
      contractorPhone: '', contractorName: 'مقاول', viewerPhone: viewer,
      requestId: _p1, viewerSide: side, store: store, projectInProgress: inProgress, projectCompleted: completed,
      customerName: customerName, projectLabel: projectLabel,
    );

/// A window tall enough that the whole schedule is built — a ListView builds only what shows.
void _tall(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 7200);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
}

/// G6: a handed-over schedule — two paid milestones — with [added] after the handover.
ProjectPlan _handedOver({String role = 'customer', List<StageStatus> added = const <StageStatus>[StageStatus.pending]}) => ProjectPlan(
      apiRequestId: _p1, structureVersion: '7', myRole: role, contractorPhone: '', contractorName: 'مقاول',
      acceptedByContractor: true, jobRecorded: added.every((StageStatus s) => s == StageStatus.paid),
      stages: <ProjectStage>[
        ProjectStage(id: 's1', apiId: _st1, title: 'الأساسات', amount: 100000, status: StageStatus.paid),
        ProjectStage(id: 's2', title: 'العظم', amount: 200000, status: StageStatus.paid),
        for (int i = 0; i < added.length; i++)
          ProjectStage(id: 'a${i + 1}', title: 'مظلة ${i + 1}', amount: 5000, status: added[i], afterHandover: true),
      ],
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

  testWidgets('A FINISHED API SCHEDULE OFFERS NO EDIT — its store refuses one (`finished`); an API schedule still open does; a finished Firestore schedule does, as its callable saves it (the control) (rev, E-2 LOW 2) (API)', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer', statuses: paid, completed: true)), side: 'customer'));
    expect(find.text('اكتمل المشروع'), findsOneWidget, reason: 'CONTROL: the schedule is finished');
    expect(find.byTooltip('تعديل الخطة'), findsNothing);

    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer'));
    expect(find.byTooltip('تعديل الخطة'), findsOneWidget);
  });

  testWidgets('THE EDITOR OPENS WITH THE STORE\'S CAP: on the API a milestone over 100,000,000 is refused before anything is saved; on Firestore the same milestone is saved, as it always was (E-1 fix 2, N5 and N6) (API)', (WidgetTester tester) async {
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
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('ALL PAID BUT NOT COMPLETED on the API — a schedule redrafted below what the contractor agreed — says what completes it: no «اكتمل», no stars; on Firestore all paid IS complete (the control) (API)', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer', accepted: false, statuses: paid)), side: 'customer'));
    expect(find.text(kPlanPaidAwaitingAcceptance), findsOneWidget);
    expect(<Finder>[find.text('اكتمل المشروع'), find.byTooltip('1')].map((Finder f) => f.evaluate().length), <int>[0, 0]);

    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer', statuses: <StageStatus>[StageStatus.paid, StageStatus.approved])), side: 'customer'));
    expect(find.text(kPlanPaidAwaitingAcceptance), findsNothing, reason: 'CONTROL: a milestone still to pay is no such state');
  });

  testWidgets('A MILESTONE MARKED DONE asks for a note, then the evidence: backing out of the evidence cancels the move; confirming with none submits it by the milestone\'s own id, and it is read back', (WidgetTester tester) async {
    final _Store store = _Store(api: true, plan: _plan(role: 'contractor'));
    await _pump(tester, _apiPage(store, side: 'contractor', viewer: _contractor));
    await tester.tap(find.text('تم إنجاز المرحلة'));
    await _settle(tester);
    await tester.tap(find.text('متابعة'));
    await _settle(tester);
    expect(find.text('صور الإنجاز'), findsOneWidget);
    await tester.tap(find.text('إلغاء'));
    await _settle(tester);
    expect(store.calls, <String>['fetch'], reason: 'backing out of the evidence cancels the move');

    // The other arm: confirming with no photographs is a real answer, and submits.
    await tester.tap(find.text('تم إنجاز المرحلة'));
    await _settle(tester);
    await tester.tap(find.text('متابعة'));
    await _settle(tester);
    await tester.tap(find.text('تأكيد الإنجاز'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'move $_st1 submitted photos=0', 'fetch'],
        reason: 'and read back: an API move is shown as the server holds it (E-1 fix)');
    expect(find.text('تم تحديث المرحلة'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('A FINISHED API SCHEDULE offers «قيّم العميل» (the contractor) and «قيّم المقاول» (the customer), each opening the app\'s one box with that side\'s four; «أرسل التقييم» files stars, words and scores THROUGH THE STORE (F4, the other party unnamed) — then the thanks, and nothing asked again', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    _tall(tester);
    final _Store store = _Store(api: true, plan: _plan(role: 'contractor', statuses: paid, completed: true));
    // The hired contractor, holding no phone of the customer's: the store knows who is rated.
    await _pump(tester, _apiPage(store, side: 'contractor', viewer: _contractor));
    expect(find.byType(StarInput), findsNothing, reason: 'the card draws no form of its own: the box is the app\'s');
    await tester.tap(find.byKey(const ValueKey<String>('planRateButton')));
    await _settle(tester);
    expect(find.byType(CustomerReviewSheet), findsOneWidget);
    for (final String label in <String>['وضوح المتطلبات', 'الالتزام بالدفعات', 'سرعة التجاوب', 'الالتزام بالاتفاق']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    await tester.tap(find.descendant(of: find.byType(StarInput).first, matching: find.byType(InkResponse)).at(4));
    await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('review-criterion-paymentCommitment')), matching: find.byType(InkResponse)).at(3));
    await _settle(tester);
    expect(store.calls, <String>['fetch'], reason: 'a star is a choice, not a send (R1)');
    await tester.tap(find.byType(Checkbox));
    await tester.pump();
    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0']);
    expect(store.reviews.single.criteria, <ReviewCriterion, double>{ReviewCriterion.paymentCommitment: 4});
    expect(find.text('شكرًا على تقييمك'), findsOneWidget);
    expect(find.byType(CustomerReviewSheet), findsNothing, reason: 'the box closes on a send that is done');
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsNothing, reason: 'the prompt stops asking once the say is on record');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE BOXES NAME WHO IS RATED AND THE PROJECT, from what the page was opened with: the contractor\'s «قيّم <the customer>» with the chip, «قيّم العميل» where the page was handed no name, the customer\'s chip too',
      (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    _tall(tester);
    Future<void> openBox(String side, {String name = '', String label = ''}) async {
      final _Store store = _Store(api: true, plan: _plan(role: side, statuses: paid, completed: true));
      await _pump(tester, _apiPage(store, side: side, viewer: side == 'customer' ? _customer : _contractor, customerName: name, projectLabel: label));
      await tester.tap(find.byKey(const ValueKey<String>('planRateButton')));
      await _settle(tester);
    }

    String title() => tester.widget<Text>(find.byKey(const ValueKey<String>('rating-box-title'))).data!;
    Finder chip(String label) => find.descendant(of: find.byKey(const ValueKey<String>('rating-box-project')), matching: find.text(label));

    await openBox('contractor', name: 'سلطان', label: 'ترميم حمامين');
    expect(find.byType(CustomerReviewSheet), findsOneWidget);
    expect(title(), 'قيّم \u2068سلطان\u2069');
    expect(chip('ترميم حمامين'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));

    await openBox('contractor', label: 'ترميم حمامين');
    expect(title(), kRateCustomerTitle, reason: 'a page opened with no name');
    expect(chip('ترميم حمامين'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));

    await openBox('customer', name: 'سلطان', label: 'ترميم حمامين');
    expect(find.byType(ReviewComposerSheet), findsOneWidget);
    expect(title(), 'قيّم \u2068مقاول\u2069', reason: 'the customer\'s box names the contractor, as it did');
    expect(chip('ترميم حمامين'), findsOneWidget, reason: 'and now the project, as the other doors\' customer boxes do');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE CUSTOMER\'S card opens «قيّم هذا المقاول»: the contractor\'s four, filed through the same door', (WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    _tall(tester);
    final _Store store = _Store(api: true, plan: _plan(role: 'customer', statuses: paid, completed: true));
    await _pump(tester, _apiPage(store, side: 'customer'));
    await tester.tap(find.byKey(const ValueKey<String>('planRateButton')));
    await _settle(tester);
    expect(find.byType(ReviewComposerSheet), findsOneWidget);
    for (final String label in <String>['جودة التنفيذ', 'الالتزام بالمواعيد', 'نظافة الموقع', 'مطابقة السعر للعرض']) {
      expect(find.text(label), findsOneWidget, reason: label);
    }
    await tester.tap(find.descendant(of: find.byType(StarInput).first, matching: find.byType(InkResponse)).at(3));
    await tester.tap(find.descendant(of: find.byKey(const ValueKey<String>('review-criterion-workmanship')), matching: find.byType(InkResponse)).at(4));
    await tester.enterText(find.byType(TextField), 'نفّذ بإتقان');
    await tester.tap(find.byType(Checkbox));
    await tester.pump();
    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 4.0']);
    expect(store.reviews.single.body, 'نفّذ بإتقان');
    expect(store.reviews.single.criteria, <ReviewCriterion, double>{ReviewCriterion.workmanship: 5});
    expect(find.text('شكرًا على تقييمك'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
  });

  /// The customer's box on a finished schedule, filled and ready to send: a star, words, the confirmation.
  Future<_Store> openedAsCustomer(WidgetTester tester) async {
    const List<StageStatus> paid = <StageStatus>[StageStatus.paid, StageStatus.paid];
    _tall(tester);
    final _Store store = _Store(api: true, plan: _plan(role: 'customer', statuses: paid, completed: true));
    await _pump(tester, _apiPage(store, side: 'customer'));
    await tester.tap(find.byKey(const ValueKey<String>('planRateButton')));
    await _settle(tester);
    await tester.tap(find.descendant(of: find.byType(StarInput).first, matching: find.byType(InkResponse)).at(4));
    await tester.enterText(find.byType(TextField), 'ممتاز');
    await tester.tap(find.byType(Checkbox));
    await tester.pump();
    return store;
  }

  testWidgets('A RATING THE STORE FAILED keeps the box open with everything in it and says the store\'s sentence ONCE — in the box, never also as the page\'s alert, on the first try or the next — and the try that files it closes the box and thanks', (WidgetTester tester) async {
    final _Store store = await openedAsCustomer(tester);
    store.refuseRate = StateError('تعذر حفظ التقييم');
    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0']);
    expect(tester.widget<Text>(find.byKey(const ValueKey<String>('box-send-failure'))).data, 'تعذر حفظ التقييم');
    expect(find.text('تعذر حفظ التقييم'), findsOneWidget, reason: 'the box says it; the page\'s alert does not say it again');
    expect(find.byType(ReviewComposerSheet), findsOneWidget, reason: 'the box stays open');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'ممتاز', reason: 'with what was written');
    expect(find.text('شكرًا على تقييمك'), findsNothing);
    await tester.pump(const Duration(seconds: 6));

    // The same failure again, from the same box: still said once.
    store.refuseRate = StateError('تعذر حفظ التقييم');
    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0', 'rate 5.0']);
    expect(find.text('تعذر حفظ التقييم'), findsOneWidget, reason: 'a retry that fails again does not toast');
    await tester.pump(const Duration(seconds: 6));

    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0', 'rate 5.0', 'rate 5.0']);
    expect(find.byType(ReviewComposerSheet), findsNothing);
    expect(find.text('شكرًا على تقييمك'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('A REFUSAL BY NAME (F6: not hired, a conflict) closes the box — nothing it keeps open could ever succeed — and the page says it once; the card still offers the rating', (WidgetTester tester) async {
    final _Store store = await openedAsCustomer(tester);
    store.refuseRate = const RatingRefusedException('التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة');
    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0']);
    expect(find.byType(ReviewComposerSheet), findsNothing, reason: 'a retry could never succeed: the box closes');
    expect(find.text('التقييم متاح فقط لمن تعامل مع المقاول عبر المنصة'), findsOneWidget, reason: 'said once, by the page');
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsOneWidget, reason: 'nothing was taken: the card is as it was');
    expect(find.text('شكرًا على تقييمك'), findsNothing);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE SERVER SAYS «ALREADY REVIEWED» (a customer who rated from another phone or the site, then sends new words from this still-open page, G1): the box closes, the page says «سبق أن قيّمت هذا المشروع» once and does NOT thank for words the server did not keep, and the prompt stops asking', (WidgetTester tester) async {
    final _Store store = await openedAsCustomer(tester);
    store.refuseRate = const AlreadyReviewedException();
    await tester.tap(find.text('أرسل التقييم'));
    await _settle(tester);
    expect(store.calls, <String>['fetch', 'rate 5.0']);
    expect(find.byType(ReviewComposerSheet), findsNothing, reason: 'a retry could never succeed: the box closes');
    expect(find.text('سبق أن قيّمت هذا المشروع'), findsOneWidget, reason: 'said once, by the page');
    expect(find.text('شكرًا على تقييمك'), findsNothing, reason: 'not thanked for words the server did not keep');
    expect(find.byKey(const ValueKey<String>('planRateButton')), findsNothing, reason: 'the side is marked rated: the prompt stops');
    expect(find.text('شكرًا، تم تسجيل تقييمك لهذا المقاول.'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('A BOX SWIPED AWAY WHILE ITS SEND IS OUT, and the send then fails: nobody is left to say it but the page — ONCE', (WidgetTester tester) async {
    final _Store store = await openedAsCustomer(tester);
    final Completer<void> hold = Completer<void>();
    store.holdRate = hold;
    store.refuseRate = StateError('تعذر حفظ التقييم');
    await tester.tap(find.text('أرسل التقييم'));
    await tester.pump();
    Navigator.of(tester.element(find.byType(ReviewComposerSheet))).pop();
    await tester.pumpAndSettle();
    expect(find.byType(ReviewComposerSheet), findsNothing);
    expect(find.text('تعذر حفظ التقييم'), findsNothing, reason: 'the send is still out');
    hold.complete();
    await _settle(tester);
    expect(find.text('تعذر حفظ التقييم'), findsOneWidget, reason: 'the box is gone, so the page says it, once');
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

  testWidgets('THE CARD hands the page the project\'s address and the side it was drawn for; a Firestore project\'s card hands no address (API)', (WidgetTester tester) async {
    Future<ProjectPlanPage> opened(AskedService project, String side) async {
      await _pump(tester, Scaffold(body: PlanEntryCard(askedService: project, viewerSide: side, contractorPhone: '', contractorName: 'مقاول')));
      await tester.tap(find.byType(PlanEntryCard));
      await _settle(tester);
      return tester.widget<ProjectPlanPage>(find.byType(ProjectPlanPage));
    }

    final ProjectPlanPage api = await opened(
        AskedService.fromJson(<String, dynamic>{
          'apiId': _p1, 'customerPhone': '', 'date': 'd', 'status': 'inProgress', 'posterFirstName': 'سلطان', 'serviceDetails': '  ترميم   حمامين  ',
        }),
        'contractor');
    expect(<Object>[api.requestId, api.viewerSide, api.projectInProgress], <Object>[_p1, 'contractor', true]);
    expect(<String>[api.customerName, api.projectLabel], <String>['سلطان', 'ترميم حمامين'],
        reason: 'the rating box the page opens names the customer and the project from the project this card was drawn from');
    final ProjectPlanPage ended = await opened(AskedService.fromJson(<String, dynamic>{'apiId': _p1, 'customerPhone': '', 'date': 'd', 'status': 'completed'}), 'customer');
    expect(ended.projectInProgress, isFalse, reason: 'the card hands the page the project\'s own state');
    expect(<bool>[api.projectCompleted, ended.projectCompleted], <bool>[false, true], reason: 'G6: the card says when the project was handed over');
  });

  testWidgets('A PROJECT WHOSE WORK HAS ENDED offers no create and no edit on the API — E2 drafts only while it is in progress (`no_hire`, `finished`); in progress the API offers both; ended, Firestore still offers both, as its callable checks no status (the control) (rev, E-2 fix\'s LOW) (API)', (WidgetTester tester) async {
    await _pump(tester, _apiPage(_Store(api: true), side: 'customer', inProgress: false));
    expect(find.text('لا توجد خطة دفعات بعد'), findsOneWidget, reason: 'CONTROL: the empty view, as the customer');
    expect(find.text('إنشاء خطة الدفعات'), findsNothing);
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer', inProgress: false));
    expect(find.byTooltip('تعديل الخطة'), findsNothing);

    await _pump(tester, _apiPage(_Store(api: true), side: 'customer'));
    expect(find.text('إنشاء خطة الدفعات'), findsOneWidget);
    await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer'));
    expect(find.byTooltip('تعديل الخطة'), findsOneWidget);
  });

  test('A PROJECT WITH AN ADDRESS opens the API\'s store for that address; one without opens none, and the cubit makes Firestore\'s (API)', () {
    final PlanStore api = planStoreFor(_p1);
    expect(api, isA<ApiPlanStore>());
    expect((api as ApiPlanStore).requestId, _p1);
  });

  group('G6, work after the handover (owner, 7 Nov: "Additions as own phase")', () {
    testWidgets('THE CUSTOMER of a handed-over project sees the additions under their own heading, «حذف» on the one not started, the add button, and no editor', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: _handedOver(added: <StageStatus>[StageStatus.inProgress, StageStatus.pending]));
      await _pump(tester, _apiPage(store, side: 'customer', inProgress: false, completed: true));
      expect(find.text('أعمال إضافية بعد التسليم'), findsOneWidget);
      expect(find.text('مظلة 1'), findsOneWidget, reason: 'CONTROL: the additions are drawn');
      expect(find.text('حذف'), findsOneWidget, reason: 'only the addition not yet started');
      expect(find.text('إضافة أعمال إضافية'), findsOneWidget);
      expect(find.byTooltip('تعديل الخطة'), findsNothing, reason: 'the handed-over milestones are not the editor\'s');
      final double heading = tester.getTopLeft(find.text('أعمال إضافية بعد التسليم')).dy;
      expect(tester.getTopLeft(find.text('العظم')).dy, lessThan(heading), reason: 'the handover first');
      expect(tester.getTopLeft(find.text('مظلة 1')).dy, greaterThan(heading));

      await tester.tap(find.text('حذف'));
      await _settle(tester);
      expect(store.saved.single, <String>['s1', 's2', 'a1'], reason: 'every other milestone sent back as it was');
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('THE CONTRACTOR sees the same heading, and neither the add button nor «حذف»; with no addition there is no heading (the control)', (WidgetTester tester) async {
      _tall(tester);
      await _pump(tester, _apiPage(_Store(api: true, plan: _handedOver(role: 'contractor')), side: 'contractor', viewer: _contractor, inProgress: false, completed: true));
      expect(find.text('أعمال إضافية بعد التسليم'), findsOneWidget);
      expect(find.text('إضافة أعمال إضافية'), findsNothing);
      expect(find.text('حذف'), findsNothing);
      await _pump(tester, _apiPage(_Store(api: true, plan: _handedOver(role: 'contractor', added: const <StageStatus>[])), side: 'contractor', viewer: _contractor, inProgress: false, completed: true));
      expect(find.text('أعمال إضافية بعد التسليم'), findsNothing);
    });

    testWidgets('A PROJECT IN PROGRESS offers no additions, only its editor (the control)', (WidgetTester tester) async {
      _tall(tester);
      await _pump(tester, _apiPage(_Store(api: true, plan: _plan(role: 'customer')), side: 'customer'));
      expect(find.byTooltip('تعديل الخطة'), findsOneWidget);
      expect(find.text('إضافة أعمال إضافية'), findsNothing);
      await _pump(tester, _apiPage(_Store(api: true), side: 'customer'));
      expect(find.text('إضافة أعمال إضافية'), findsNothing);
    });

    testWidgets('THE FORM says what is missing before anything is sent, then sends every milestone as it was with the new one after them, and closes', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: _handedOver());
      await _pump(tester, _apiPage(store, side: 'customer', inProgress: false, completed: true));
      await tester.tap(find.text('إضافة أعمال إضافية'));
      await _settle(tester);
      expect(find.widgetWithText(AlertDialog, 'إضافة أعمال إضافية'), findsOneWidget);
      await tester.tap(find.text('حفظ'));
      await _settle(tester);
      expect(find.text('اكتب اسمًا لكل مرحلة'), findsOneWidget);
      await tester.enterText(find.widgetWithText(TextField, 'اسم المرحلة'), 'ملحق السطح');
      await tester.tap(find.text('حفظ'));
      await _settle(tester);
      expect(find.text('اكتب مبلغًا صحيحًا لكل مرحلة'), findsOneWidget);
      expect(store.saved, isEmpty, reason: 'nothing sent while the form is wrong');

      await tester.enterText(find.widgetWithText(TextField, '0'), '12000');
      await tester.tap(find.text('حفظ'));
      await _settle(tester);
      expect(store.saved.single.take(3), <String>['s1', 's2', 'a1']);
      expect(store.saved.single, hasLength(4), reason: 'the new one last');
      expect(find.byType(AlertDialog), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('A REFUSED ADDITION keeps the form open with what was typed; with no schedule yet the addition is its first milestone', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: _handedOver())..refuse = StateError(kPlanTooManyStages);
      await _pump(tester, _apiPage(store, side: 'customer', inProgress: false, completed: true));
      await tester.tap(find.text('إضافة أعمال إضافية'));
      await _settle(tester);
      await tester.enterText(find.widgetWithText(TextField, 'اسم المرحلة'), 'ملحق السطح');
      await tester.enterText(find.widgetWithText(TextField, '0'), '12000');
      await tester.tap(find.text('حفظ'));
      await _settle(tester);
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text('ملحق السطح'), findsOneWidget);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);

      final _Store none = _Store(api: true);
      await _pump(tester, _apiPage(none, side: 'customer', inProgress: false, completed: true));
      expect(find.text('لا توجد خطة دفعات بعد'), findsOneWidget);
      expect(find.text('إنشاء خطة الدفعات'), findsNothing);
      await tester.tap(find.text('إضافة أعمال إضافية'));
      await _settle(tester);
      await tester.enterText(find.widgetWithText(TextField, 'اسم المرحلة'), 'ملحق السطح');
      await tester.enterText(find.widgetWithText(TextField, '0'), '12000');
      await tester.tap(find.text('حفظ'));
      await _settle(tester);
      expect(none.saved.single, hasLength(1));
      await tester.pump(const Duration(seconds: 6));
    });

    test('THE FORM\'S RULES: a name, a whole number of riyals, and the one-milestone cap', () {
      expect(addWorkError(' ', '5', null), 'اكتب اسمًا لكل مرحلة');
      expect(addWorkError('x', '', null), 'اكتب مبلغًا صحيحًا لكل مرحلة');
      expect(addWorkError('x', '1.5', null), 'اكتب مبلغًا صحيحًا لكل مرحلة');
      expect(addWorkError('x', '${ProjectStage.maxAmount + 1}', ProjectStage.maxAmount), kPlanStageAmountTooLarge);
      expect(addWorkError('x', '${ProjectStage.maxAmount}', ProjectStage.maxAmount), isNull);
      expect(addWorkError('x', '0', null), isNull, reason: 'the editor takes zero too');
    });
  });

  group('E6, «حذف الخطة» (owner, 8 Nov, first-hand to main2: "Add «حذف الخطة»")', () {
    // plan_close's rule: nobody accepted it, and every milestone is pending.
    ProjectPlan open({String role = 'customer', bool accepted = false, num? agreed,
            List<StageStatus> statuses = const <StageStatus>[StageStatus.pending, StageStatus.pending]}) =>
        _plan(role: role, accepted: accepted, agreed: agreed, statuses: statuses);
    final Finder button = find.widgetWithText(OutlinedButton, 'حذف الخطة');
    final Finder confirm = find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, 'حذف الخطة'));

    testWidgets('THE CUSTOMER of a schedule nobody accepted and nothing started on is offered it; asked first, «إلغاء» sends nothing; confirmed, the store closes it once, reads it back, and the page says there is none', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: open());
      await _pump(tester, _apiPage(store, side: 'customer'));
      expect(button, findsOneWidget);

      await tester.tap(button);
      await _settle(tester);
      expect(find.text('هل تريد حذف خطة الدفعات؟ سيُبلَّغ المقاول بذلك.'), findsOneWidget);
      expect(confirm, findsOneWidget);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(store.calls, isNot(contains('close')));
      expect(find.text('الأساسات'), findsOneWidget, reason: 'cancelled: the schedule is as it was');

      await tester.tap(button);
      await _settle(tester);
      await tester.tap(confirm);
      await _settle(tester);
      expect(store.calls, <String>['fetch', 'close', 'fetch'], reason: 'one close, then read back, never predicted');
      expect(find.text('لا توجد خطة دفعات بعد'), findsOneWidget);
      expect(find.text('الأساسات'), findsNothing);
      expect(button, findsNothing);
    });

    testWidgets('NOT OFFERED once any milestone started, or to the contractor; the open schedule to its customer is (the control). An agreed schedule offers it as E7\'s ask (below)', (WidgetTester tester) async {
      _tall(tester);
      Future<void> offered(ProjectPlan p, String side, Matcher m, String why) async {
        await _pump(tester, _apiPage(_Store(api: true, plan: p), side: side, viewer: side == 'contractor' ? _contractor : _customer));
        expect(button, m, reason: why);
      }

      await offered(open(), 'customer', findsOneWidget, 'CONTROL: open, and the customer');
      await offered(open(accepted: true), 'customer', findsNothing, 'accepted (with no agreed total on record: neither door)');
      await offered(open(statuses: const <StageStatus>[StageStatus.inProgress, StageStatus.pending]), 'customer', findsNothing, 'the first started');
      await offered(open(statuses: const <StageStatus>[StageStatus.pending, StageStatus.submitted]), 'customer', findsNothing, 'the last submitted');
      await offered(open(role: 'contractor'), 'contractor', findsNothing, 'the contractor');
    });

    testWidgets('A REFUSAL is the page\'s toast in the plan\'s words, and the schedule is READ AGAIN: the contractor accepted it since the page drew it, so the button goes and the waiting line with it (found on the phones, 8 Nov); the schedule itself stays', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: open())..refuseClose = StateError('وافق المقاول على الخطة، فلا تُحذف إلا بموافقته');
      await _pump(tester, _apiPage(store, side: 'customer'));
      expect(find.text('بانتظار موافقة مقاول على الخطة'), findsOneWidget, reason: 'CONTROL: the page drew it unaccepted');
      store.plan = open(accepted: true, agreed: 300000); // the contractor accepts on their phone
      await tester.tap(button);
      await _settle(tester);
      await tester.tap(confirm);
      await _settle(tester);
      expect(find.text('وافق المقاول على الخطة، فلا تُحذف إلا بموافقته'), findsOneWidget);
      expect(store.calls, <String>['fetch', 'close', 'fetch']);
      expect(find.text('الأساسات'), findsOneWidget, reason: 'the schedule stays');
      expect(find.text('بانتظار موافقة مقاول على الخطة'), findsNothing, reason: 'read again: accepted');
      await tester.pump(const Duration(seconds: 6));
      await tester.tap(button);
      await _settle(tester);
      expect(find.text(kAskClosePlanQuestion), findsOneWidget, reason: 'read again: the button now asks the contractor (E7)');
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(store.calls, <String>['fetch', 'close', 'fetch']);
    });

    test('THE CUBIT sends nothing for a schedule that is not closable, or for the contractor; the control closes, and holds no schedule after', () async {
      Future<_Store> tried(ProjectPlan p, String side, bool expected) async {
        final _Store s = _Store(api: true, plan: p);
        final ProjectPlanCubit c = ProjectPlanCubit(
          customerPhone: '', serviceDate: 'd', contractorPhone: '', contractorName: 'مقاول',
          viewerPhone: side == 'contractor' ? _contractor : _customer, viewerSide: side, store: s,
        );
        await c.load();
        expect(await c.closePlan(), expected, reason: '$side ${p.acceptedByContractor} ${p.stages.map((ProjectStage x) => x.status.name)}');
        if (expected) expect((c.state as ProjectPlanReady).plan, isNull);
        await c.close();
        return s;
      }

      expect((await tried(open(accepted: true), 'customer', false)).calls, isNot(contains('close')));
      expect((await tried(open(agreed: 31900), 'customer', false)).calls, isNot(contains('close')), reason: 'agreed once, then redrafted');
      expect((await tried(open(statuses: const <StageStatus>[StageStatus.pending, StageStatus.paid]), 'customer', false)).calls, isNot(contains('close')));
      expect((await tried(open(role: 'contractor'), 'contractor', false)).calls, isNot(contains('close')));
      expect((await tried(open(), 'customer', true)).calls, <String>['fetch', 'close', 'fetch']);
    });
  });

  group('E7, an agreed schedule is deleted only if the contractor agrees (owner, 8 Nov, first-hand to main2: "the contractor should accept it otherwise it should be the same")', () {
    ProjectPlan agreed({String role = 'customer', bool asked = false,
            List<StageStatus> statuses = const <StageStatus>[StageStatus.pending, StageStatus.pending]}) =>
        _plan(role: role, accepted: true, agreed: 300000, asked: asked, statuses: statuses);
    final Finder button = find.widgetWithText(OutlinedButton, 'حذف الخطة');
    final Finder send = find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, kAskClosePlanSend));
    final Finder agree = find.widgetWithText(ElevatedButton, kAgreeClose);
    final Finder agreeInDialog = find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, kAgreeClose));
    final Finder refuse = find.widgetWithText(OutlinedButton, kRefuseClose);
    final Finder refuseInDialog = find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, kRefuseClose));
    final Finder reasonBox = find.descendant(of: find.byType(AlertDialog), matching: find.byType(TextField));
    final Finder withdraw = find.widgetWithText(OutlinedButton, kWithdrawCloseAsk);
    final Finder start = find.text('بدء التنفيذ');
    ProjectPlanPage page(_Store store, String side) =>
        _apiPage(store, side: side, viewer: side == 'contractor' ? _contractor : _customer);

    testWidgets('THE CUSTOMER of an agreed schedule is offered «حذف الخطة» as a REQUEST: its own words, «إلغاء» sends nothing; sent, the store asks once, reads back, and the page says it waits, with «سحب طلب الحذف» and no second button', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: agreed())..after['ask'] = agreed(asked: true);
      await _pump(tester, page(store, 'customer'));
      expect(button, findsOneWidget);
      await tester.tap(button);
      await _settle(tester);
      expect(<int>[find.text(kAskClosePlanTitle).evaluate().length, find.text(kAskClosePlanQuestion).evaluate().length], <int>[1, 1]);
      expect(find.text(kClosePlanQuestion), findsNothing, reason: 'not E6\'s direct delete');
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(store.calls, <String>['fetch']);

      await tester.tap(button);
      await _settle(tester);
      await tester.tap(send);
      await _settle(tester);
      expect(store.calls, <String>['fetch', 'ask', 'fetch'], reason: 'one ask, then read back, never predicted');
      expect(find.text(kCloseAskedToCustomer), findsOneWidget);
      expect(withdraw, findsOneWidget);
      expect(button, findsNothing, reason: 'an ask stands: nothing to ask again');
      expect(find.text('الأساسات'), findsOneWidget, reason: 'the schedule stays until the contractor agrees');
    });

    testWidgets('THE CUSTOMER WITHDRAWS: the store withdraws once, reads back, and the button is back', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: agreed(asked: true))..after['withdraw'] = agreed();
      await _pump(tester, page(store, 'customer'));
      await tester.tap(withdraw);
      await _settle(tester);
      expect(store.calls, <String>['fetch', 'withdraw', 'fetch']);
      expect(<int>[find.text(kCloseAskedToCustomer).evaluate().length, button.evaluate().length], <int>[0, 1]);
    });

    testWidgets('THE CONTRACTOR, with an ask standing, is told and answers; no «بدء التنفيذ» until then (the control without one has it). «رفض الحذف» refuses once and the schedule stays as it was, startable again', (WidgetTester tester) async {
      _tall(tester);
      await _pump(tester, page(_Store(api: true, plan: agreed(role: 'contractor')), 'contractor'));
      expect(<int>[start.evaluate().length, agree.evaluate().length, button.evaluate().length], <int>[2, 0, 0],
          reason: 'CONTROL: no ask, both pending milestones startable, and no delete for the contractor');

      final _Store store = _Store(api: true, plan: agreed(role: 'contractor', asked: true))..after['refuse'] = agreed(role: 'contractor');
      await _pump(tester, page(store, 'contractor'));
      expect(find.text(kCloseAskedToContractor), findsOneWidget);
      expect(<int>[agree.evaluate().length, refuse.evaluate().length, start.evaluate().length], <int>[1, 1, 0]);
      // R2: «رفض الحذف» asks why first; «إلغاء» refuses nothing.
      await tester.tap(refuse);
      await _settle(tester);
      expect(<int>[find.text(kRefusalReasonTitle).evaluate().length, find.text(kRefusalReasonLede).evaluate().length], <int>[1, 1]);
      expect(tester.widget<TextField>(reasonBox).maxLength, kCloseRefusalReasonMax);
      await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.text('إلغاء')));
      await _settle(tester);
      expect(store.calls, <String>['fetch'], reason: '«إلغاء» refuses nothing');
      await tester.tap(refuse);
      await _settle(tester);
      await tester.enterText(reasonBox, '  بدأنا التجهيز في الموقع  ');
      await tester.tap(refuseInDialog);
      await _settle(tester);
      expect(store.calls, <String>['fetch', 'refuse', 'fetch']);
      expect(store.refusalReason, 'بدأنا التجهيز في الموقع', reason: 'the reason goes, trimmed');
      expect(<int>[find.text(kCloseAskedToContractor).evaluate().length, start.evaluate().length], <int>[0, 2]);
      expect(find.text('الأساسات'), findsOneWidget);
    });

    testWidgets('«الموافقة على الحذف» asks first: «إلغاء» sends nothing; confirmed, the store agrees once, reads back, and the page says there is no schedule', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: agreed(role: 'contractor', asked: true));
      await _pump(tester, page(store, 'contractor'));
      await tester.tap(agree);
      await _settle(tester);
      expect(find.text(kAgreeCloseQuestion), findsOneWidget);
      await tester.tap(find.text('إلغاء'));
      await _settle(tester);
      expect(store.calls, <String>['fetch']);
      await tester.tap(agree);
      await _settle(tester);
      await tester.tap(agreeInDialog);
      await _settle(tester);
      expect(store.calls, <String>['fetch', 'agree', 'fetch']);
      expect(find.text('لم يضع العميل خطة دفعات بعد'), findsOneWidget, reason: 'the contractor\'s words for no schedule');
      expect(find.text('الأساسات'), findsNothing);
    });

    testWidgets('A REFUSED ANSWER — the customer withdrew meanwhile — is the toast in the plan\'s words, and the schedule is read again: the ask line goes, the milestones are startable', (WidgetTester tester) async {
      _tall(tester);
      final _Store store = _Store(api: true, plan: agreed(role: 'contractor', asked: true))
        ..refuseClosing = StateError('لم يعد هناك طلب لحذف الخطة');
      await _pump(tester, page(store, 'contractor'));
      store.plan = agreed(role: 'contractor'); // the customer withdraws on their phone
      await tester.tap(refuse);
      await _settle(tester);
      await tester.tap(refuseInDialog); // an empty box still refuses, with no reason
      await _settle(tester);
      expect(store.refusalReason, '');
      expect(find.text('لم يعد هناك طلب لحذف الخطة'), findsOneWidget);
      expect(store.calls, <String>['fetch', 'refuse', 'fetch']);
      expect(<int>[find.text(kCloseAskedToContractor).evaluate().length, start.evaluate().length], <int>[0, 2]);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('NOT OFFERED on an agreed schedule once a milestone started (the all-pending control is)', (WidgetTester tester) async {
      _tall(tester);
      await _pump(tester, page(_Store(api: true, plan: agreed()), 'customer'));
      expect(button, findsOneWidget, reason: 'CONTROL');
      await _pump(tester, page(_Store(api: true, plan: agreed(statuses: const <StageStatus>[StageStatus.inProgress, StageStatus.pending])), 'customer'));
      expect(button, findsNothing, reason: 'a milestone started');
    });

    testWidgets('AN ONLOOKER is shown no ask and no answer: the panel is the two parties\' (the customer\'s is the control)', (WidgetTester tester) async {
      _tall(tester);
      ProjectPlan seen(String role) => ProjectPlan(
            apiRequestId: _p1, structureVersion: '5', myRole: role, contractorPhone: '', contractorName: 'مقاول',
            acceptedByContractor: true, acceptedTotal: 300000, closeAskedAt: '2026-11-08T10:00:00.000Z',
            stages: <ProjectStage>[ProjectStage(id: 's1', apiId: _st1, title: 'الأساسات', amount: 100000)],
          );
      await _pump(tester, page(_Store(api: true, plan: seen('customer')), 'customer'));
      expect(withdraw, findsOneWidget, reason: 'CONTROL');
      await _pump(tester, _apiPage(_Store(api: true, plan: seen('')), side: '', viewer: '+966500000001'));
      expect(find.text('أنت تشاهد الخطة للاطلاع فقط.'), findsOneWidget, reason: 'an onlooker, as the page says');
      expect(<int>[find.text(kCloseAskedToCustomer).evaluate().length, withdraw.evaluate().length, agree.evaluate().length, refuse.evaluate().length],
          <int>[0, 0, 0, 0]);
    });

    test('THE CUBIT sends nothing the rule refuses: no ask on a schedule never agreed, started, already asked, or by the contractor; no withdrawal without an ask or by the contractor; no answer without one or by the customer; and NO MOVE while an ask stands (the controls do each)', () async {
      Future<List<String>> tried(ProjectPlan p, String side, Future<bool> Function(ProjectPlanCubit c) act, bool expected, String why) async {
        final _Store s = _Store(api: true, plan: p);
        final ProjectPlanCubit c = ProjectPlanCubit(
          customerPhone: '', serviceDate: 'd', contractorPhone: '', contractorName: 'مقاول',
          viewerPhone: side == 'contractor' ? _contractor : _customer, viewerSide: side, store: s,
        );
        await c.load();
        expect(await act(c), expected, reason: why);
        await c.close();
        return s.calls;
      }

      Future<bool> ask(ProjectPlanCubit c) => c.askToClosePlan();
      Future<bool> back(ProjectPlanCubit c) => c.withdrawCloseAsk();
      Future<bool> yes(ProjectPlanCubit c) => c.answerCloseAsk(agree: true);
      Future<bool> no(ProjectPlanCubit c) => c.answerCloseAsk(agree: false);
      Future<bool> startFirst(ProjectPlanCubit c) =>
          c.advanceStage((c.state as ProjectPlanReady).plan!.stages.first, StageStatus.inProgress);

      expect(await tried(agreed(), 'customer', ask, true, 'CONTROL ask'), <String>['fetch', 'ask', 'fetch']);
      expect(await tried(_plan(role: 'customer', accepted: false, statuses: const <StageStatus>[StageStatus.pending, StageStatus.pending]), 'customer', ask, false, 'never agreed: E6 deletes'), <String>['fetch']);
      expect(await tried(agreed(statuses: const <StageStatus>[StageStatus.pending, StageStatus.paid]), 'customer', ask, false, 'started'), <String>['fetch']);
      expect(await tried(agreed(asked: true), 'customer', ask, false, 'already asked'), <String>['fetch']);
      expect(await tried(agreed(role: 'contractor'), 'contractor', ask, false, 'the contractor'), <String>['fetch']);

      expect(await tried(agreed(asked: true), 'customer', back, true, 'CONTROL withdraw'), <String>['fetch', 'withdraw', 'fetch']);
      expect(await tried(agreed(), 'customer', back, false, 'nothing asked'), <String>['fetch']);
      expect(await tried(agreed(role: 'contractor', asked: true), 'contractor', back, false, 'the contractor'), <String>['fetch']);

      expect(await tried(agreed(role: 'contractor', asked: true), 'contractor', yes, true, 'CONTROL agree'), <String>['fetch', 'agree', 'fetch']);
      expect(await tried(agreed(role: 'contractor', asked: true), 'contractor', no, true, 'CONTROL refuse'), <String>['fetch', 'refuse', 'fetch']);
      // R2: the cubit hands the store no reason with an agreement, trims a refusal's, and refuses one past 300.
      Future<String?> reasonSent(bool agreeing, String reason) async {
        final _Store s = _Store(api: true, plan: agreed(role: 'contractor', asked: true));
        final ProjectPlanCubit c = ProjectPlanCubit(
          customerPhone: '', serviceDate: 'd', contractorPhone: '', contractorName: 'مقاول',
          viewerPhone: _contractor, viewerSide: 'contractor', store: s,
        );
        await c.load();
        await c.answerCloseAsk(agree: agreeing, reason: reason);
        await c.close();
        return s.refusalReason;
      }
      expect(<String?>[await reasonSent(true, 'سبب'), await reasonSent(false, '  سبب  '), await reasonSent(false, 'س' * (kCloseRefusalReasonMax + 1))],
          <String?>['', 'سبب', null]);
      expect(await tried(agreed(role: 'contractor'), 'contractor', yes, false, 'nothing asked'), <String>['fetch']);
      expect(await tried(agreed(asked: true), 'customer', no, false, 'the customer'), <String>['fetch']);

      expect(await tried(agreed(role: 'contractor'), 'contractor', startFirst, true, 'CONTROL start')
          , contains('move $_st1 inProgress photos=0'));
      expect(await tried(agreed(role: 'contractor', asked: true), 'contractor', startFirst, false, 'an ask stands'), <String>['fetch']);
    });
  });

  group('the cubit\'s sides and what the store files', () {
    ProjectPlanCubit cubit(_Store store, {String side = '', String viewer = _customer}) => ProjectPlanCubit(
          customerPhone: '', serviceDate: 'd', contractorPhone: '', contractorName: 'مقاول', viewerPhone: viewer,
          viewerSide: side, store: store,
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
  });
}
