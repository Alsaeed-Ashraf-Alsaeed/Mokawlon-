// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';

/// Due dates, photographic evidence, and the per-trade schedules.
void main() {
  ProjectStage stage({
    String id = 's1',
    StageStatus status = StageStatus.inProgress,
    String dueAt = '',
    List<String>? photos,
  }) =>
      ProjectStage(
          id: id, title: 'مرحلة', amount: 100, status: status, dueAt: dueAt,
          photos: photos);

  group('due dates', () {
    test('a past date on unfinished work is late', () {
      final DateTime now = DateTime.parse('2026-09-09T00:00:00Z');
      expect(stage(dueAt: '2026-09-01').isOverdueAt(now), isTrue);
      expect(stage(dueAt: '2026-12-01').isOverdueAt(now), isFalse);
    });

    test('finished work is never late', () {
      // Colouring a completed stage red for having taken a week longer than
      // planned is a complaint, not information.
      final DateTime now = DateTime.parse('2026-09-09T00:00:00Z');
      expect(
          stage(dueAt: '2026-09-01', status: StageStatus.approved)
              .isOverdueAt(now),
          isFalse);
      expect(
          stage(dueAt: '2026-09-01', status: StageStatus.paid).isOverdueAt(now),
          isFalse);
    });

    test('no date, or an unparseable one, is never late', () {
      final DateTime now = DateTime.parse('2026-09-09T00:00:00Z');
      expect(stage().isOverdueAt(now), isFalse);
      expect(stage(dueAt: 'nonsense').isOverdueAt(now), isFalse);
      expect(stage(dueAt: 'nonsense').dueDate, isNull);
    });

    test('it round-trips, and a legacy stage reads as having none', () {
      final ProjectStage s = ProjectStage.fromJson(
          stage(dueAt: '2026-10-01').toJson());
      expect(s.dueAt, '2026-10-01');
      expect(
          ProjectStage.fromJson(<String, dynamic>{'id': 's1'}).dueAt, '');
    });
  });

  group('photographic evidence', () {
    test('capped, trimmed, and junk elements dropped', () {
      // The rules cannot look inside a stage at all — they can only bound the
      // `stages` list itself.
      final ProjectStage s = ProjectStage.fromJson(<String, dynamic>{
        'photos': <dynamic>['a', '', 7, null, ' b ', 'c', 'd'],
      });
      expect(s.photos, <String>['a', 'b', 'c']);
      expect(s.photos.length, lessThanOrEqualTo(ProjectStage.maxStagePhotos));
    });

    test('the constructor caps too, so no path can exceed it', () {
      expect(
          stage(photos: <String>['a', 'b', 'c', 'd', 'e']).photos.length,
          ProjectStage.maxStagePhotos);
    });

    test('a legacy stage has none, and says so', () {
      final ProjectStage s =
          ProjectStage.fromJson(<String, dynamic>{'id': 's1'});
      expect(s.photos, isEmpty);
      expect(s.hasPhotos, isFalse);
    });

    test('copyWith carries the evidence and the deadline', () {
      // `copyWith` is what the plan editor rebuilds stages through, and losing
      // either here would silently drop them on any amount edit.
      final ProjectStage s = stage(dueAt: '2026-10-01', photos: <String>['a']);
      final ProjectStage next = s.copyWith(amount: 500);
      expect(next.photos, <String>['a']);
      expect(next.dueAt, '2026-10-01');
      expect(next.amount, 500);
    });
  });

  group('per-trade schedules', () {
    test('a known trade gets its own stages, not a villa\'s', () {
      final List<ProjectStage> s =
          ProjectPlan.stagesForTrade('تشطيب', 100000);
      expect(s.map((ProjectStage x) => x.title), contains('البلاط والأرضيات'));
      expect(s.map((ProjectStage x) => x.title),
          isNot(contains('الأساسات والقواعد')));
    });

    test('every template sums to exactly the total', () {
      // A schedule whose parts do not add up to the price both sides agreed is
      // a record of something neither agreed to.
      for (final String trade in <String>[
        'تشطيب',
        'كهربائي',
        'سباك',
        'مبلط',
        'صيانة و تشغيل',
        'نقل عفش',
        'مهنة لا نعرفها',
      ]) {
        for (final num total in <num>[100000, 333333, 7]) {
          final num sum = ProjectPlan.stagesForTrade(trade, total)
              .fold<num>(0, (num n, ProjectStage s) => n + s.amount);
          expect(sum, total.round(), reason: '$trade at $total');
        }
      }
    });

    test('an unknown trade falls back to the villa default', () {
      // `jobs` is append-only free text with 1,234 distinct strings in
      // production, so a lookup must tolerate a miss.
      expect(
          ProjectPlan.stagesForTrade('مهنة لا نعرفها', 100000)
              .map((ProjectStage s) => s.title),
          ProjectPlan.stagesFromQuote(100000).map((ProjectStage s) => s.title));
      // Compared trimmed, because `jobs` has an entry with a leading space.
      expect(ProjectPlan.stagesForTrade('  تشطيب  ', 100000).length, 5);
    });

    test('a non-positive or non-finite total leaves the amounts at zero', () {
      for (final num total in <num>[0, -5, double.nan, double.infinity]) {
        for (final ProjectStage s
            in ProjectPlan.stagesForTrade('تشطيب', total)) {
          expect(s.amount, 0, reason: '$total');
        }
      }
    });

    test('ids are stable, so reordering never moves a status onto another', () {
      expect(
          ProjectPlan.stagesForTrade('سباك', 1000)
              .map((ProjectStage s) => s.id),
          <String>['s1', 's2', 's3', 's4']);
    });
  });
}
