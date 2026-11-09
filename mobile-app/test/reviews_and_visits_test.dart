import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/hire_record.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';

/// The three things a customer's decision now rests on: who is allowed to
/// review, what a review carries, and whether a site visit is agreed.
void main() {
  group('canReviewContractor', () {
    const String me = '+966500000001';
    const String project = '2026-08-01 10:00:00.000';

    test('refuses a customer who never hired this contractor', () {
      // The whole point of the gate. Before it, this returned the equivalent
      // of `true` for every customer account in the directory.
      expect(
        canReviewContractor(
          customerPhone: me,
          hiredForProject: null,
          existingReviews: const <RateModel>[],
        ),
        isFalse,
      );
    });

    test('allows a customer who hired them and has not reviewed yet', () {
      expect(
        canReviewContractor(
          customerPhone: me,
          hiredForProject: project,
          existingReviews: const <RateModel>[],
        ),
        isTrue,
      );
    });

    test('refuses a second review of the same project', () {
      expect(
        canReviewContractor(
          customerPhone: me,
          hiredForProject: project,
          existingReviews: <RateModel>[
            RateModel(rateAdderPhone: me, date: 'x', rate: 5,
                projectDate: project),
          ],
        ),
        isFalse,
      );
    });

    test('allows a review of a second project with the same contractor', () {
      // Re-hiring moves `HireRecord.serviceDate` on, and a second job is a
      // second experience worth hearing about.
      expect(
        canReviewContractor(
          customerPhone: me,
          hiredForProject: '2026-09-01 09:00:00.000',
          existingReviews: <RateModel>[
            RateModel(rateAdderPhone: me, date: 'x', rate: 5,
                projectDate: project),
          ],
        ),
        isTrue,
      );
    });

    test('another customer\'s review of the same project does not block me',
        () {
      expect(
        canReviewContractor(
          customerPhone: me,
          hiredForProject: project,
          existingReviews: <RateModel>[
            RateModel(rateAdderPhone: '+966500000009', date: 'x', rate: 1,
                projectDate: project),
          ],
        ),
        isTrue,
      );
    });

    test('a legacy review carrying no project does not block a real one', () {
      // Reviews written before the gate have no `projectDate`. Treating an
      // empty one as a match would lock out every customer who had already
      // left a star rating.
      expect(
        canReviewContractor(
          customerPhone: me,
          hiredForProject: project,
          existingReviews: <RateModel>[
            RateModel(rateAdderPhone: me, date: 'x', rate: 4),
          ],
        ),
        isTrue,
      );
    });

    test('refuses a signed-out caller', () {
      expect(
        canReviewContractor(
          customerPhone: '',
          hiredForProject: project,
          existingReviews: const <RateModel>[],
        ),
        isFalse,
      );
    });
  });

  group('RateModel', () {
    test('round-trips a full review', () {
      final RateModel review = RateModel(
        rateAdderPhone: '+966500000001',
        date: '2026-08-14T10:00:00.000',
        rate: 4,
        raterName: 'سعيد',
        raterImageUrl: 'https://example.test/a.jpg',
        body: 'عمل ممتاز',
        criteria: const <ReviewCriterion, double>{
          ReviewCriterion.workmanship: 5,
          ReviewCriterion.priceAccuracy: 4,
        },
        reply: 'شكرًا لك',
        replyDate: '2026-08-15T10:00:00.000',
        projectDate: '2026-08-01 10:00:00.000',
      );

      final RateModel parsed = RateModel.fromJson(review.toJson());

      expect(parsed.rate, 4);
      expect(parsed.raterName, 'سعيد');
      expect(parsed.body, 'عمل ممتاز');
      expect(parsed.criteria[ReviewCriterion.workmanship], 5);
      expect(parsed.criteria[ReviewCriterion.priceAccuracy], 4);
      expect(parsed.criteria.containsKey(ReviewCriterion.cleanliness), isFalse);
      expect(parsed.reply, 'شكرًا لك');
      expect(parsed.isVerified, isTrue);
    });

    test('reads a legacy three-key rating', () {
      // Exactly what every rating in the production database looks like.
      final RateModel parsed = RateModel.fromJson(<String, dynamic>{
        'rateAdderPhone': '+966500000002',
        'date': '2026-07-13 12:00:00.000',
        'rate': 5,
      });

      expect(parsed.rate, 5);
      expect(parsed.hasBody, isFalse);
      expect(parsed.hasReply, isFalse);
      expect(parsed.criteria, isEmpty);
      // Unverified, and it must stay that way: backdating trust onto ratings
      // written before the gate is the one thing the badge must never do.
      expect(parsed.isVerified, isFalse);
      expect(parsed.displayName, 'عميل');
    });

    test('omits empty fields, but never the author', () {
      final Map<String, dynamic> json = RateModel(
        rateAdderPhone: '+966500000002',
        date: 'd',
        rate: 5,
      ).toJson();

      // `raterPhone` is what `firestore.rules.next` matches against
      // `request.auth.uid`, so it is the one field that is never optional.
      expect(json['raterPhone'], '+966500000002');
      expect(json.containsKey('body'), isFalse);
      expect(json.containsKey('reply'), isFalse);
      expect(json.containsKey('criteria'), isFalse);
      expect(json.containsKey('subjectPhone'), isFalse);
    });

    test('carries the document id it was read under', () {
      // Derived ids are wrong for exactly the rows the migration creates:
      // legacy rows are "{rater}|legacy-{date}" and collisions get "|2".
      // Replying against a derived id would address nothing.
      final RateModel migrated = RateModel.fromJson(
        <String, dynamic>{'raterPhone': 'p', 'date': 'd', 'rate': 4},
        id: 'p|legacy-d',
      );
      expect(migrated.id, 'p|legacy-d');

      // With no id in hand, the shape a fresh review would be written under.
      final RateModel fresh = RateModel(
        rateAdderPhone: 'p', date: 'd', rate: 4, projectDate: 'proj');
      expect(fresh.id, 'p|proj');
    });

    test('reads either wire name for the author', () {
      expect(
        RateModel.fromJson(
          <String, dynamic>{'rateAdderPhone': 'old', 'date': 'd', 'rate': 3},
        ).rateAdderPhone,
        'old',
      );
      expect(
        RateModel.fromJson(
          <String, dynamic>{'raterPhone': 'new', 'date': 'd', 'rate': 3},
        ).rateAdderPhone,
        'new',
      );
    });

    test('drops an unknown criterion instead of throwing', () {
      final RateModel parsed = RateModel.fromJson(<String, dynamic>{
        'rateAdderPhone': 'p',
        'date': 'd',
        'rate': 3,
        'criteria': <String, dynamic>{'workmanship': 4, 'telepathy': 5},
      });

      expect(parsed.criteria.length, 1);
      expect(parsed.criteria[ReviewCriterion.workmanship], 4);
    });

    test('clamps a criterion to the star range', () {
      final RateModel parsed = RateModel.fromJson(<String, dynamic>{
        'rateAdderPhone': 'p',
        'date': 'd',
        'rate': 3,
        'criteria': <String, dynamic>{'workmanship': 99},
      });

      expect(parsed.criteria[ReviewCriterion.workmanship], 5);
    });
  });

  group('HireRecord', () {
    test('round-trips', () {
      const HireRecord hire = HireRecord(
        contractorPhone: '+966500000002',
        serviceDate: '2026-08-01 10:00:00.000',
        contractorName: 'مؤسسة الإتقان',
        projectSummary: 'تأسيس كهرباء فيلا',
        hiredAt: '2026-08-02 09:00:00.000',
      );

      final HireRecord parsed = HireRecord.fromJson(hire.toJson());

      expect(parsed.contractorPhone, '+966500000002');
      expect(parsed.serviceDate, '2026-08-01 10:00:00.000');
      expect(parsed.projectSummary, 'تأسيس كهرباء فيلا');
    });

    test('survives an empty document', () {
      final HireRecord parsed = HireRecord.fromJson(<String, dynamic>{});
      expect(parsed.contractorPhone, '');
      expect(parsed.serviceDate, '');
    });

    test('covers every project hired for, not just the most recent', () {
      // The failure this prevents: a customer hires the same contractor twice,
      // the record's `serviceDate` moves to the second job, and the review for
      // the FIRST is refused forever because the rule matches on the project.
      const HireRecord twice = HireRecord(
        contractorPhone: '+966500000002',
        serviceDate: 'project-b',
        serviceDates: <String>['project-a', 'project-b'],
      );

      expect(twice.covers('project-a'), isTrue);
      expect(twice.covers('project-b'), isTrue);
      expect(twice.covers('never-hired-for-this'), isFalse);
      expect(twice.latestProject, 'project-b');
    });

    test('a record written before serviceDates falls back to the single date',
        () {
      const HireRecord legacy = HireRecord(
        contractorPhone: '+966500000002', serviceDate: 'project-a');
      expect(legacy.covers('project-a'), isTrue);
      expect(legacy.covers('project-b'), isFalse);
    });
  });

  group('site visit', () {
    ServiceApplication offer({
      required SiteVisitStatus status,
      String proposedBy = '',
      String visitAt = '',
    }) {
      return ServiceApplication(
        contractorPhone: '+966500000002',
        contractorName: 'مقاول',
        contractorImageUrl: '',
        message: '',
        date: '2026-08-01 10:00:00.000',
        visitAt: visitAt,
        visitStatus: status,
        visitProposedBy: proposedBy,
      );
    }

    test('an offer with no visit reads as none', () {
      final ServiceApplication parsed =
          ServiceApplication.fromJson(<String, dynamic>{
        'contractorPhone': '+966500000002',
        'date': 'd',
      });

      expect(parsed.visitStatus, SiteVisitStatus.none);
      expect(parsed.hasVisit, isFalse);
      expect(parsed.visitDateTime, isNull);
    });

    test('an unrecognised status degrades to none', () {
      // Forward compatibility: a build shipped before a future status must
      // show no visit rather than misread one.
      final ServiceApplication parsed =
          ServiceApplication.fromJson(<String, dynamic>{
        'contractorPhone': '+966500000002',
        'date': 'd',
        'visitStatus': 'teleported',
      });

      expect(parsed.visitStatus, SiteVisitStatus.none);
    });

    test('round-trips a proposed visit', () {
      final ServiceApplication parsed = ServiceApplication.fromJson(
        offer(
          status: SiteVisitStatus.proposed,
          proposedBy: '+966500000001',
          visitAt: '2026-09-01T10:00:00.000',
        ).toJson(),
      );

      expect(parsed.visitStatus, SiteVisitStatus.proposed);
      expect(parsed.visitProposedBy, '+966500000001');
      expect(parsed.visitDateTime, DateTime.parse('2026-09-01T10:00:00.000'));
      expect(parsed.hasVisit, isTrue);
    });

    test('only the side that did not propose is asked to answer', () {
      final ServiceApplication application = offer(
        status: SiteVisitStatus.proposed,
        proposedBy: '+966500000001',
        visitAt: '2026-09-01T10:00:00.000',
      );

      expect(application.awaitingReplyFrom('+966500000002'), isTrue);
      // The proposer waits; they are never asked to confirm their own time.
      expect(application.awaitingReplyFrom('+966500000001'), isFalse);
    });

    test('a confirmed visit is nobody\'s to answer', () {
      final ServiceApplication application = offer(
        status: SiteVisitStatus.confirmed,
        proposedBy: '+966500000001',
        visitAt: '2026-09-01T10:00:00.000',
      );

      expect(application.awaitingReplyFrom('+966500000002'), isFalse);
      expect(application.hasVisit, isTrue);
    });

    test('a visit with an unparseable date is not a visit', () {
      final ServiceApplication application = offer(
        status: SiteVisitStatus.confirmed,
        visitAt: 'الثلاثاء القادم',
      );

      expect(application.visitDateTime, isNull);
      expect(application.hasVisit, isFalse);
    });
  });

  group('response time', () {
    UserModel contractor({required int responses, required num minutes}) {
      return UserModel(
        name: 'مقاول',
        location: '',
        date: '',
        serial: '',
        services: <dynamic>[],
        comments: <dynamic>[],
        phone: '+966500000002',
        stars: '0',
        wasCustomer: false,
        jobsDone: <dynamic>[],
        assessments: <dynamic>[],
        imageUrl: '',
        hourlyRate: '',
        goods: <dynamic>[],
        projects: <dynamic>[],
        quoteResponses: responses,
        quoteResponseMinutes: minutes,
      );
    }

    test('says nothing below three answers', () {
      // One fast reply is luck and two is a coincidence. The badge is shown to
      // customers choosing who to call, so it may not be built on either.
      expect(contractor(responses: 2, minutes: 40).responseLabel, isNull);
      expect(contractor(responses: 2, minutes: 40).respondsFast, isFalse);
    });

    test('says nothing for an account that has never quoted', () {
      expect(contractor(responses: 0, minutes: 0).responseLabel, isNull);
    });

    test('reads an hour, hours and days', () {
      expect(contractor(responses: 3, minutes: 90).responseLabel, 'خلال ساعة');
      expect(contractor(responses: 3, minutes: 540).responseLabel,
          'خلال 3 ساعات');
      expect(contractor(responses: 3, minutes: 4320).responseLabel, 'خلال يوم');
      expect(contractor(responses: 3, minutes: 8640).responseLabel,
          'خلال يومين');
      expect(contractor(responses: 3, minutes: 21600).responseLabel,
          'خلال 5 أيام');
    });

    test('counts hours and days the Arabic way: two is its own word, 11 and up the singular', () {
      // The walk's «خلال 23 ساعات» and «خلال 2 ساعات» (J1, 9 Nov). [responses: 3] divides each total by three.
      expect(contractor(responses: 3, minutes: 360).responseLabel, 'خلال ساعتين');
      expect(contractor(responses: 3, minutes: 1800).responseLabel, 'خلال 10 ساعات');
      expect(contractor(responses: 3, minutes: 1980).responseLabel, 'خلال 11 ساعة');
      expect(contractor(responses: 3, minutes: 4140).responseLabel, 'خلال 23 ساعة');
      expect(contractor(responses: 3, minutes: 47520).responseLabel, 'خلال 11 يومًا');
    });

    test('only a same-day average counts as fast', () {
      expect(contractor(responses: 4, minutes: 240).respondsFast, isTrue);
      expect(contractor(responses: 4, minutes: 4800).respondsFast, isFalse);
    });

    test('survives a document written before the counters existed', () {
      final UserModel parsed = UserModel.fromJson(<String, dynamic>{
        'phone': '+966500000002',
      });

      expect(parsed.quoteResponses, 0);
      expect(parsed.responseLabel, isNull);
    });
  });
}
