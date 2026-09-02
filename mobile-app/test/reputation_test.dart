import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/request/reputation_badge.dart';

UserModel _user({num? cumulative, String stars = '', List<dynamic>? assessments}) {
  return UserModel(
    name: 'مستخدم',
    location: 'الرياض',
    date: '',
    serial: '',
    services: <dynamic>[],
    comments: <dynamic>[],
    phone: '+966500000000',
    stars: stars,
    wasCustomer: true,
    jobsDone: <dynamic>[],
    assessments: assessments ?? <dynamic>[],
    imageUrl: '',
    hourlyRate: '',
    goods: <dynamic>[],
    projects: <dynamic>[],
    commulativeRating: cumulative,
  );
}

ProjectPlan _plan({
  bool ratedByCustomer = false,
  bool ratedByContractor = false,
  StageStatus status = StageStatus.paid,
}) {
  return ProjectPlan(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    ratedByCustomer: ratedByCustomer,
    ratedByContractor: ratedByContractor,
    stages: <ProjectStage>[
      ProjectStage(id: 's1', title: 'مرحلة', amount: 100, status: status),
    ],
  );
}

void main() {
  group('two-sided rating flags', () {
    test('both sides are asked independently', () {
      final ProjectPlan plan = _plan();
      expect(plan.shouldRequestRatingFrom(asCustomer: true), isTrue);
      expect(plan.shouldRequestRatingFrom(asCustomer: false), isTrue);
    });

    test('one side rating does not silence the other', () {
      // Otherwise whoever gets there first decides whether the other is heard.
      final ProjectPlan plan = _plan(ratedByCustomer: true);
      expect(plan.shouldRequestRatingFrom(asCustomer: true), isFalse);
      expect(plan.shouldRequestRatingFrom(asCustomer: false), isTrue);
    });

    test('nobody is asked before the work is finished', () {
      final ProjectPlan plan = _plan(status: StageStatus.approved);
      expect(plan.shouldRequestRatingFrom(asCustomer: true), isFalse);
      expect(plan.shouldRequestRatingFrom(asCustomer: false), isFalse);
    });

    test('both flags round-trip, and old plans read as unrated', () {
      final ProjectPlan saved =
          _plan(ratedByCustomer: true, ratedByContractor: true);
      final ProjectPlan back = ProjectPlan.fromJson(saved.toJson());
      expect(back.ratedByCustomer, isTrue);
      expect(back.ratedByContractor, isTrue);

      final ProjectPlan legacy = ProjectPlan.fromJson(<String, dynamic>{
        'contractorPhone': '+966500000001',
        'stages': <dynamic>[],
      });
      expect(legacy.ratedByCustomer, isFalse);
      expect(legacy.ratedByContractor, isFalse);
    });
  });

  group('ratingOf', () {
    test('prefers the computed average', () {
      expect(ratingOf(_user(cumulative: 4.25)), 4.25);
    });

    test('falls back to the legacy free-text stars field', () {
      expect(ratingOf(_user(stars: '3.5')), 3.5);
    });

    test('an unrated user is null, never 0.0', () {
      // "لا يوجد تقييم" and "0.0" mean opposite things to a contractor
      // deciding whether to quote.
      expect(ratingOf(_user()), isNull);
      expect(ratingOf(_user(cumulative: 0)), isNull);
      expect(ratingOf(_user(stars: 'ممتاز')), isNull);
    });

    test('an out-of-range rating is clamped, never rendered raw', () {
      expect(ratingOf(_user(cumulative: 9)), 5);
      expect(ratingOf(_user(stars: '12')), 5);
    });

    test('the rating count comes from the assessments actually stored', () {
      expect(ratingCountOf(_user()), 0);
      expect(
        ratingCountOf(_user(assessments: <dynamic>[
          <String, dynamic>{'rate': 5},
          <String, dynamic>{'rate': 4},
        ])),
        2,
      );
    });
  });

  group('project age', () {
    final DateTime now = DateTime(2026, 8, 29, 12);

    test('the app\'s own date format parses', () {
      // Requests store `DateTime.now().toString()`; if this stopped parsing,
      // every card would silently fall back to a raw timestamp.
      final String stored = DateTime(2026, 8, 20, 10).toString();
      expect(DateTime.tryParse(stored), isNotNull);
    });

    test('ages read the way a person says them', () {
      expect(arabicRelativeTime(DateTime(2026, 8, 29, 11, 59, 30), now: now),
          'الآن');
      expect(arabicRelativeTime(DateTime(2026, 8, 29, 11, 59), now: now),
          'منذ دقيقة');
      expect(arabicRelativeTime(DateTime(2026, 8, 29, 10), now: now),
          'منذ ساعتين');
      expect(arabicRelativeTime(DateTime(2026, 8, 26, 12), now: now),
          'منذ 3 أيام');
      expect(arabicRelativeTime(DateTime(2026, 4, 29, 12), now: now),
          'منذ 4 أشهر');
    });

    test('a malformed stored date yields null rather than throwing', () {
      expect(DateTime.tryParse('not a date'), isNull);
      expect(DateTime.tryParse(''), isNull);
    });
  });
}
