import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/ui/widgets/project_plan/plan_share.dart';

AskedService _request({
  String details = 'بناء فيلا دورين',
  String location = 'الرياض',
  List<String>? services,
}) {
  return AskedService(
    customerName: 'عميل',
    customerImageUrl: '',
    customerPhone: '+966500000000',
    serviceDetails: details,
    date: '2026-08-20 10:00:00.000',
    location: location,
    services: services,
  );
}

void main() {
  group('feed search', () {
    test('an empty query matches everything', () {
      // A cleared search box must restore the feed, not empty it.
      final AskedService request = _request();
      expect(request.matchesQuery(''), isTrue);
      expect(request.matchesQuery('   '), isTrue);
    });

    test('matches on the project details', () {
      expect(_request().matchesQuery('فيلا'), isTrue);
      expect(_request().matchesQuery('مسبح'), isFalse);
    });

    test('matches on the city and on a trade', () {
      final AskedService request =
          _request(location: 'جازان', services: <String>['كهربائي']);
      expect(request.matchesQuery('جازان'), isTrue);
      expect(request.matchesQuery('كهربائي'), isTrue);
    });

    test('folds Arabic, so a realistic typo still finds the project', () {
      // Raw string comparison fails nearly every real Arabic query — which is
      // why the app already folds text for the contractor directory.
      final AskedService request =
          _request(details: 'صيانة وتشطيب', services: <String>['كهربائي']);
      expect(request.matchesQuery('كهربايي'), isTrue);
      expect(request.matchesQuery('صيانه'), isTrue);
    });

    test('ignores surrounding whitespace in the query', () {
      expect(_request().matchesQuery('  فيلا  '), isTrue);
    });
  });

  group('planAsText', () {
    ProjectPlan plan() => ProjectPlan(
          contractorPhone: '+966500000001',
          contractorName: 'مؤسسة البناء',
          acceptedByContractor: true,
          stages: <ProjectStage>[
            ProjectStage(
              id: 's1',
              title: 'الأساسات',
              amount: 50000,
              status: StageStatus.paid,
            ),
            ProjectStage(
              id: 's2',
              title: 'العظم',
              amount: 150000,
              status: StageStatus.approved,
              note: 'بانتظار الصرف',
            ),
          ],
        );

    test('carries every stage with its amount and status', () {
      final String text = planAsText(plan());
      expect(text, contains('الأساسات'));
      expect(text, contains('50,000 ريال'));
      expect(text, contains('العظم'));
      expect(text, contains('150,000 ريال'));
      expect(text, contains(StageStatus.paid.label));
    });

    test('carries the totals a reader actually asks about', () {
      final String text = planAsText(plan());
      expect(text, contains('الإجمالي: 200,000 ريال'));
      expect(text, contains('المسدد: 50,000 ريال'));
      expect(text, contains('مستحق للسداد: 150,000 ريال'));
    });

    test('includes a stage note when there is one', () {
      expect(planAsText(plan()), contains('بانتظار الصرف'));
    });

    test('says what the document is not', () {
      // Pasted into a group chat, a payment schedule could easily be read as a
      // payment instrument. No money moves through this app.
      expect(planAsText(plan()), contains('وليس مستند دفع'));
    });

    test('reports the contractor acceptance state honestly', () {
      expect(planAsText(plan()), contains('موافقة المقاول: تمت'));

      final ProjectPlan unaccepted = ProjectPlan(
        contractorPhone: '+966500000001',
        contractorName: 'مقاول',
        stages: <ProjectStage>[
          ProjectStage(id: 's1', title: 'مرحلة', amount: 10),
        ],
      );
      expect(planAsText(unaccepted), contains('موافقة المقاول: لم تتم بعد'));
    });

    test('an optional project title is included only when given', () {
      expect(planAsText(plan(), projectTitle: 'فيلا العليا'),
          contains('فيلا العليا'));
      expect(planAsText(plan(), projectTitle: '   '), isNot(contains('   \n')));
    });

    test('an empty plan still produces readable text', () {
      final ProjectPlan empty = ProjectPlan(
        contractorPhone: '+966500000001',
        contractorName: 'مقاول',
        stages: <ProjectStage>[],
      );
      final String text = planAsText(empty);
      expect(text, contains('الإجمالي: 0 ريال'));
      expect(text, isNot(contains('مستحق للسداد')));
    });
  });
}
