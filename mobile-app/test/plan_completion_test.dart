import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';

ProjectStage _stage(String id, StageStatus status, {String note = ''}) {
  return ProjectStage(
    id: id,
    title: 'مرحلة $id',
    amount: 1000,
    status: status,
    note: note,
  );
}

ProjectPlan _plan(List<ProjectStage> stages, {bool rated = false}) {
  return ProjectPlan(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    stages: stages,
    ratedByCustomer: rated,
  );
}

void main() {
  group('completion', () {
    test('a plan is complete only when every stage is paid', () {
      expect(
        _plan(<ProjectStage>[
          _stage('s1', StageStatus.paid),
          _stage('s2', StageStatus.paid),
        ]).isComplete,
        isTrue,
      );

      // Approved is not paid. The whole point of the last step is that the
      // money moved.
      expect(
        _plan(<ProjectStage>[
          _stage('s1', StageStatus.paid),
          _stage('s2', StageStatus.approved),
        ]).isComplete,
        isFalse,
      );
    });

    test('an empty plan is never complete', () {
      // `every` on an empty list is `true`, which would declare a plan complete
      // the instant it was created and ask for a rating before any work began.
      expect(_plan(<ProjectStage>[]).isComplete, isFalse);
      expect(_plan(<ProjectStage>[]).shouldRequestRating, isFalse);
    });

    test('the rating is asked for once and then not again', () {
      final ProjectPlan plan =
          _plan(<ProjectStage>[_stage('s1', StageStatus.paid)]);
      expect(plan.shouldRequestRating, isTrue);

      plan.ratedByCustomer = true;
      expect(plan.shouldRequestRating, isFalse);
      // Still complete — only the prompt goes away.
      expect(plan.isComplete, isTrue);
    });

    test('an unfinished plan never asks for a rating', () {
      expect(
        _plan(<ProjectStage>[
          _stage('s1', StageStatus.paid),
          _stage('s2', StageStatus.inProgress),
        ]).shouldRequestRating,
        isFalse,
      );
    });

    test('ratedByCustomer round-trips and defaults false for old plans', () {
      final ProjectPlan saved =
          _plan(<ProjectStage>[_stage('s1', StageStatus.paid)], rated: true);
      expect(ProjectPlan.fromJson(saved.toJson()).ratedByCustomer, isTrue);

      // A plan written before the flag existed must read as "not yet rated",
      // not as "already rated" — which would silently suppress the prompt for
      // every project already in flight.
      final ProjectPlan legacy = ProjectPlan.fromJson(<String, dynamic>{
        'contractorPhone': '+966500000001',
        'stages': <dynamic>[],
      });
      expect(legacy.ratedByCustomer, isFalse);
    });
  });

  group('stage notes', () {
    test('a note round-trips with its stage', () {
      final ProjectStage stage =
          _stage('s1', StageStatus.submitted, note: 'تم صب السقف الثاني');
      expect(ProjectStage.fromJson(stage.toJson()).note, 'تم صب السقف الثاني');
    });

    test('a stage written before notes existed reads as empty', () {
      final ProjectStage stage = ProjectStage.fromJson(<dynamic, dynamic>{
        'id': 's1',
        'title': 'الأساسات',
        'amount': 5000,
      });
      expect(stage.note, '');
    });

    test('an oversized note is truncated on read, not rendered whole', () {
      // The document is writable by anyone and both parties render this inside
      // a card, so the cap has to hold on the way in.
      final ProjectStage stage = ProjectStage.fromJson(<dynamic, dynamic>{
        'id': 's1',
        'note': 'ا' * 5000,
      });
      expect(stage.note.length, ProjectStage.maxNoteLength);
    });

    test('whitespace in a note is collapsed', () {
      final ProjectStage stage = ProjectStage.fromJson(<dynamic, dynamic>{
        'id': 's1',
        'note': '  تم   الإنجاز \n\n بالكامل  ',
      });
      expect(stage.note, 'تم الإنجاز بالكامل');
    });

    test('a junk note does not take the stage down', () {
      final ProjectStage stage =
          ProjectStage.fromJson(<dynamic, dynamic>{'id': 's1', 'note': 42});
      expect(stage.note, '42');
    });

    test('copyWith carries the note, so renaming a stage never drops it', () {
      final ProjectStage stage =
          _stage('s1', StageStatus.submitted, note: 'ملاحظة');
      expect(stage.copyWith(title: 'اسم جديد').note, 'ملاحظة');
      expect(stage.copyWith(amount: 99).note, 'ملاحظة');
    });
  });
}
