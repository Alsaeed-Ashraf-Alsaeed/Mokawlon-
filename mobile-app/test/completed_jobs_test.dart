import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/project_plan_firestore.dart';
import 'package:real_state/logic/project_plan_cubit/project_plan_cubit.dart';

const String _customer = '+966500000000';
const String _contractor = '+966500000001';
const String _date = '2026-08-20 10:00:00.000';

class _FakePlanFirestore extends ProjectPlanFirestore {
  _FakePlanFirestore(this.plan);

  ProjectPlan? plan;
  final List<String> calls = <String>[];

  @override
  Future<ProjectPlan?> fetchPlan({
    required String customerPhone,
    required String serviceDate,
  }) async {
    calls.add('fetchPlan');
    return plan;
  }

  @override
  Future<String> updateStageStatus({
    required String customerPhone,
    required String serviceDate,
    required String stageId,
    required StageStatus next,
    String note = '',
    List<String> photos = const <String>[],
  }) async {
    calls.add('updateStage:${next.name}');
    return DateTime.now().toString();
  }

  @override
  Future<void> markJobRecorded({
    required String customerPhone,
    required String serviceDate,
  }) async {
    calls.add('markJobRecorded');
  }

  @override
  Future<void> markRated({
    required String customerPhone,
    required String serviceDate,
    required bool byCustomer,
  }) async {
    calls.add('markRated');
  }
}

class _FakeNotifications extends NotificationsFirestore {
  @override
  Future<NotificationModel> createEvent({
    required String recipientPhone,
    required NotificationEvent event,
  }) async {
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

ProjectPlan _plan(List<StageStatus> statuses, {bool jobRecorded = false}) {
  return ProjectPlan(
    contractorPhone: _contractor,
    contractorName: 'مقاول',
    jobRecorded: jobRecorded,
    stages: <ProjectStage>[
      for (int i = 0; i < statuses.length; i++)
        ProjectStage(
          id: 's${i + 1}',
          title: 'مرحلة ${i + 1}',
          // Ascending, so the last stage is always the largest and the job
          // title is predictable.
          amount: (i + 1) * 1000,
          status: statuses[i],
        ),
    ],
  );
}

void main() {
  late _FakePlanFirestore firestore;
  late List<List<String>> recorded;

  ProjectPlanCubit build(ProjectPlan? plan, {bool failRecord = false}) {
    firestore = _FakePlanFirestore(plan);
    recorded = <List<String>>[];

    return ProjectPlanCubit(
      customerPhone: _customer,
      serviceDate: _date,
      contractorPhone: _contractor,
      contractorName: 'مقاول',
      viewerPhone: _customer,
      firestore: firestore,
      notifications: _FakeNotifications(),
      rate: (String phone, RateModel rating) async {},
      recordJob: (String phone, String jobId, String title) async {
        firestore.calls.add('recordJob');
        recorded.add(<String>[phone, jobId, title]);
        if (failRecord) throw StateError('boom');
      },
      markRequestCompleted: (String customerPhone, String serviceDate) async {
        firestore.calls.add('markRequestCompleted');
      },
    );
  }

  test('paying the last stage records the completed job', () async {
    // The number "أعمال منجزة" shows was previously always zero: nothing in the
    // app ever wrote to `jobsDone`.
    final ProjectPlan plan = _plan(<StageStatus>[
      StageStatus.paid,
      StageStatus.approved,
    ]);
    final ProjectPlanCubit cubit = build(plan);
    await cubit.load();

    expect(await cubit.advanceStage(plan.stages[1], StageStatus.paid), isTrue);
    expect(firestore.calls, contains('recordJob'));
    expect(firestore.calls.indexOf('recordJob'),
        lessThan(firestore.calls.indexOf('markJobRecorded')));
    // The plan finishing is what finishes the request itself, and it happens
    // before the flag for the same self-healing reason the count does.
    expect(firestore.calls, contains('markRequestCompleted'));
    expect(firestore.calls.indexOf('markRequestCompleted'),
        lessThan(firestore.calls.indexOf('markJobRecorded')));
    expect(plan.jobRecorded, isTrue);
  });

  test('the job id is unique per project and stable', () async {
    final ProjectPlan plan = _plan(<StageStatus>[StageStatus.approved]);
    final ProjectPlanCubit cubit = build(plan);
    await cubit.load();
    await cubit.advanceStage(plan.stages[0], StageStatus.paid);

    expect(recorded.single[0], _contractor);
    expect(recorded.single[1], '$_customer|$_date');
  });

  test('the job is titled after its largest stage', () async {
    final ProjectPlan plan = _plan(<StageStatus>[
      StageStatus.paid,
      StageStatus.approved,
    ]);
    final ProjectPlanCubit cubit = build(plan);
    await cubit.load();
    await cubit.advanceStage(plan.stages[1], StageStatus.paid);

    expect(recorded.single[2], 'مرحلة 2');
  });

  test('an unfinished plan records nothing', () async {
    final ProjectPlan plan = _plan(<StageStatus>[
      StageStatus.approved,
      StageStatus.approved,
    ]);
    final ProjectPlanCubit cubit = build(plan);
    await cubit.load();

    await cubit.advanceStage(plan.stages[0], StageStatus.paid);
    expect(firestore.calls, isNot(contains('recordJob')));
    expect(plan.jobRecorded, isFalse);
  });

  test('an already-recorded plan is never counted twice', () async {
    final ProjectPlan plan =
        _plan(<StageStatus>[StageStatus.approved], jobRecorded: true);
    final ProjectPlanCubit cubit = build(plan);
    await cubit.load();

    await cubit.advanceStage(plan.stages[0], StageStatus.paid);
    expect(firestore.calls, isNot(contains('recordJob')));
  });

  test('a failed count does not fail the payment confirmation', () async {
    // The stage move has already committed. Reporting this as a failure would
    // tell the customer their payment confirmation did not go through.
    final ProjectPlan plan = _plan(<StageStatus>[StageStatus.approved]);
    final ProjectPlanCubit cubit = build(plan, failRecord: true);
    await cubit.load();

    expect(await cubit.advanceStage(plan.stages[0], StageStatus.paid), isTrue);
    expect(firestore.calls, isNot(contains('markJobRecorded')));
    // Left unrecorded rather than falsely flagged — the safe direction for a
    // number that must never over-report.
    expect(plan.jobRecorded, isFalse);
  });

  test('jobRecorded round-trips, and old plans read as uncounted', () {
    final ProjectPlan saved =
        _plan(<StageStatus>[StageStatus.paid], jobRecorded: true);
    expect(ProjectPlan.fromJson(saved.toJson()).jobRecorded, isTrue);

    final ProjectPlan legacy = ProjectPlan.fromJson(<String, dynamic>{
      'contractorPhone': _contractor,
      'stages': <dynamic>[],
    });
    expect(legacy.jobRecorded, isFalse);
  });
}
