import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/project_plan_firestore.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_states.dart';

const String _customer = '+966500000000';
const String _contractor = '+966500000001';
const String _date = '2026-08-20 10:00:00.000';

/// Overrides every method that would touch Firebase. `dB` is resolved lazily in
/// the real class, so nothing here ever reaches `FirebaseFirestore.instance`.
class _FakePlanFirestore extends ProjectPlanFirestore {
  _FakePlanFirestore(this.plan);

  ProjectPlan? plan;

  /// Ordered log of what was called, which is the thing under test.
  final List<String> calls = <String>[];

  bool failMarkRated = false;

  @override
  Future<ProjectPlan?> fetchPlan({
    required String customerPhone,
    required String serviceDate,
  }) async {
    calls.add('fetchPlan');
    return plan;
  }

  @override
  Future<void> markRated({
    required String customerPhone,
    required String serviceDate,
    required bool byCustomer,
  }) async {
    calls.add(byCustomer ? 'markRated:customer' : 'markRated:contractor');
    if (failMarkRated) throw StateError('boom');
  }
}

/// Notifications are best-effort side effects; this records them and never
/// throws, matching what the real one is allowed to do.
class _FakeNotifications extends NotificationsFirestore {
  final List<NotificationEvent> sent = <NotificationEvent>[];

  @override
  Future<NotificationModel> createEvent({
    required String recipientPhone,
    required NotificationEvent event,
  }) async {
    sent.add(event);
    return NotificationModel(
      id: 'fake',
      type: event.type,
      title: event.title,
      body: event.body,
      read: false,
      createdAt: DateTime.now(),
    );
  }
}

ProjectPlan _paidPlan({bool rated = false}) {
  return ProjectPlan(
    contractorPhone: _contractor,
    contractorName: 'مقاول',
    ratedByCustomer: rated,
    stages: <ProjectStage>[
      ProjectStage(
          id: 's1', title: 'الأساسات', amount: 1000, status: StageStatus.paid),
    ],
  );
}

void main() {
  late _FakePlanFirestore firestore;
  late _FakeNotifications notifications;
  late List<String> rateCalls;
  late List<RateModel> ratings;

  ProjectPlanCubit build({
    required String viewerPhone,
    ProjectPlan? plan,
    bool failRate = false,
  }) {
    firestore = _FakePlanFirestore(plan);
    notifications = _FakeNotifications();
    rateCalls = <String>[];
    ratings = <RateModel>[];

    return ProjectPlanCubit(
      customerPhone: _customer,
      serviceDate: _date,
      contractorPhone: _contractor,
      contractorName: 'مقاول',
      viewerPhone: viewerPhone,
      firestore: firestore,
      notifications: notifications,
      rate: (String phone, RateModel rating) async {
        firestore.calls.add('rate');
        rateCalls.add(phone);
        ratings.add(rating);
        if (failRate) throw StateError('rating failed');
      },
    );
  }

  test('the rating is stored before the plan is flagged', () async {
    // Order is the whole correctness argument: a flag written first would
    // suppress the prompt forever for a rating that never got stored.
    final ProjectPlanCubit cubit =
        build(viewerPhone: _customer, plan: _paidPlan());
    await cubit.load();

    expect(await cubit.rateContractor(5), isTrue);
    expect(
        firestore.calls, <String>['fetchPlan', 'rate', 'markRated:customer']);
  });

  test('a failed rating leaves the plan unflagged and still promptable',
      () async {
    final ProjectPlanCubit cubit = build(
        viewerPhone: _customer, plan: _paidPlan(), failRate: true);
    await cubit.load();

    expect(await cubit.rateContractor(4), isFalse);
    expect(firestore.calls.any((String c) => c.startsWith('markRated')),
        isFalse);

    final ProjectPlanStates state = cubit.state;
    expect(state, isA<ProjectPlanReady>());
    expect((state as ProjectPlanReady).plan!.ratedByCustomer, isFalse);
    expect(state.plan!.shouldRequestRating, isTrue);
    expect(state.actionError, isNotNull);
  });

  test('the rating is filed under the customer looking at the plan', () async {
    final ProjectPlanCubit cubit =
        build(viewerPhone: _customer, plan: _paidPlan());
    await cubit.load();
    await cubit.rateContractor(3);

    expect(rateCalls.single, _contractor);
    // Never empty: an empty rater phone is what a naive default produced.
    expect(ratings.single.rateAdderPhone, _customer);
    expect(ratings.single.rate, 3);
  });

  test('the contractor is told about the rating', () async {
    final ProjectPlanCubit cubit =
        build(viewerPhone: _customer, plan: _paidPlan());
    await cubit.load();
    await cubit.rateContractor(5);

    expect(notifications.sent, hasLength(1));
    expect(notifications.sent.single.body, contains('5.0'));
  });

  test('the contractor cannot file the customer-side rating', () async {
    // Role is re-derived inside the cubit, so a UI bug cannot let one party
    // rate in the other's name.
    final ProjectPlanCubit cubit =
        build(viewerPhone: _contractor, plan: _paidPlan());
    await cubit.load();

    expect(await cubit.rateContractor(5), isFalse);
    expect(firestore.calls, <String>['fetchPlan']);
  });

  test('the contractor rates the customer, and flags their own side',
      () async {
    final ProjectPlanCubit cubit =
        build(viewerPhone: _contractor, plan: _paidPlan());
    await cubit.load();

    expect(await cubit.rateCustomer(4), isTrue);
    expect(firestore.calls,
        <String>['fetchPlan', 'rate', 'markRated:contractor']);
    // The rating goes onto the customer's document, filed by the contractor.
    expect(rateCalls.single, _customer);
    expect(ratings.single.rateAdderPhone, _contractor);
  });

  test('one side rating does not silence the other', () async {
    // Whoever gets there first must not decide whether the other is heard.
    final ProjectPlanCubit cubit =
        build(viewerPhone: _contractor, plan: _paidPlan(rated: true));
    await cubit.load();

    expect(await cubit.rateCustomer(5), isTrue);
  });

  test('submitRating routes on role, and does nothing for an onlooker',
      () async {
    final ProjectPlanCubit asCustomer =
        build(viewerPhone: _customer, plan: _paidPlan());
    await asCustomer.load();
    expect(await asCustomer.submitRating(5), isTrue);
    expect(rateCalls.single, _contractor);

    final ProjectPlanCubit asContractor =
        build(viewerPhone: _contractor, plan: _paidPlan());
    await asContractor.load();
    expect(await asContractor.submitRating(5), isTrue);
    expect(rateCalls.single, _customer);

    final ProjectPlanCubit stranger =
        build(viewerPhone: '+966599999999', plan: _paidPlan());
    await stranger.load();
    expect(await stranger.submitRating(5), isFalse);
    expect(rateCalls, isEmpty);
  });

  test('a guest cannot rate', () async {
    final ProjectPlanCubit cubit = build(viewerPhone: '', plan: _paidPlan());
    await cubit.load();

    expect(await cubit.rateContractor(5), isFalse);
    expect(firestore.calls, <String>['fetchPlan']);
  });

  test('rating twice is refused', () async {
    final ProjectPlanCubit cubit =
        build(viewerPhone: _customer, plan: _paidPlan(rated: true));
    await cubit.load();

    expect(await cubit.rateContractor(5), isFalse);
    expect(firestore.calls, <String>['fetchPlan']);
  });

  test('an out-of-range rating never reaches the network', () async {
    for (final double bad in <double>[0, -1, 6, double.nan, double.infinity]) {
      final ProjectPlanCubit cubit =
          build(viewerPhone: _customer, plan: _paidPlan());
      await cubit.load();

      expect(await cubit.rateContractor(bad), isFalse,
          reason: 'rate $bad must be refused');
      expect(firestore.calls, <String>['fetchPlan']);
    }
  });

  test('a project with no plan cannot be rated', () async {
    final ProjectPlanCubit cubit = build(viewerPhone: _customer, plan: null);
    await cubit.load();

    expect(await cubit.rateContractor(5), isFalse);
  });
}
