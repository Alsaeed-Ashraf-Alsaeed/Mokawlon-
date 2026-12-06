import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';

ServiceApplication _offer({
  String phone = '+966500000001',
  String date = '2026-08-20 10:00:00.000',
  num price = 0,
  int durationDays = 0,
  QuoteMaterials materials = QuoteMaterials.unspecified,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
}) {
  return ServiceApplication(
    contractorPhone: phone,
    contractorName: 'مقاول',
    contractorImageUrl: '',
    message: 'عرض',
    date: date,
    status: status,
    price: price,
    durationDays: durationDays,
    materials: materials,
  );
}

void main() {
  group('ServiceApplication quote parsing', () {
    test('an application written before quotes shipped reads as unpriced', () {
      final ServiceApplication application =
          ServiceApplication.fromJson(<String, dynamic>{
        'contractorPhone': '+966500000001',
        'contractorName': 'أحمد',
        'message': 'لدي خبرة عشر سنوات',
        'date': '2026-01-01 00:00:00.000',
        'status': 'pending',
      });

      expect(application.price, 0);
      expect(application.hasPrice, isFalse);
      expect(application.durationDays, 0);
      expect(application.materials, QuoteMaterials.unspecified);
      expect(application.hasQuote, isFalse);
      // The rest of the document must still survive the missing fields.
      expect(application.contractorName, 'أحمد');
    });

    test('a numeric-looking string price is accepted', () {
      // The data layer already stores several semantically numeric fields as
      // text (hourlyRate, stars), so a price arriving as a string is a real
      // possibility rather than a hypothetical one.
      final ServiceApplication application =
          ServiceApplication.fromJson(<String, dynamic>{'price': '420000'});
      expect(application.price, 420000);
      expect(application.hasPrice, isTrue);
    });

    test('a negative price cannot become the cheapest offer', () {
      final ServiceApplication application =
          ServiceApplication.fromJson(<String, dynamic>{'price': -5000});
      expect(application.price, 0);
      expect(application.hasPrice, isFalse);
    });

    test('an absurd price and duration are clamped, not trusted', () {
      final ServiceApplication application =
          ServiceApplication.fromJson(<String, dynamic>{
        'price': 1e30,
        'durationDays': 999999,
      });
      expect(application.price, kMaxQuotePrice);
      expect(application.durationDays, kMaxQuoteDurationDays);
    });

    test('an unknown materials value degrades to unspecified', () {
      final ServiceApplication application =
          ServiceApplication.fromJson(<String, dynamic>{'materials': 'partial'});
      expect(application.materials, QuoteMaterials.unspecified);
    });

    test('materials round-trip by name, not by index', () {
      final Map<String, dynamic> json =
          _offer(materials: QuoteMaterials.excluded).toJson();
      expect(json['materials'], 'excluded');
      expect(ServiceApplication.fromJson(json).materials,
          QuoteMaterials.excluded);
    });

    test('commission is 1% of the quote, and zero without one', () {
      expect(_offer(price: 400000).commission, 4000);
      expect(_offer().commission, 0);
    });

    test('commission is 1% of the quote in whole halalas, rounded to the nearest halala, half up (the owner, 6 Dec 2026: «1-a»)', () {
      expect(_offer(price: 1050).commission, 10.5);
      expect(_offer(price: 1234.56).commission, 12.35, reason: '12.3456 rounds up to the halala');
      expect(_offer(price: 1234.40).commission, 12.34, reason: '12.344 rounds down');
      expect(_offer(price: 14.50).commission, 0.15, reason: 'exactly half a halala goes up (a product left on doubles is 0.145 and reads 0.14)');
      expect(_offer(price: 0.40).commission, 0, reason: '0.004 of a riyal is under half a halala');
      expect(_offer(price: 0.50).commission, 0.01, reason: 'half a halala goes up');
      expect(_offer(price: 36000).commission, 360);
    });
  });

  group('QuoteSummary', () {
    test('an empty list summarises to nothing comparable', () {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[]);
      expect(summary.total, 0);
      expect(summary.isComparable, isFalse);
    });

    test('unpriced offers are counted but never priced at zero', () {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 500000),
        _offer(price: 380000),
        _offer(), // "after a site visit"
      ]);

      expect(summary.total, 3);
      expect(summary.quotedCount, 2);
      // The whole point: the unpriced offer must not drag the floor to zero.
      expect(summary.lowestPrice, 380000);
      expect(summary.highestPrice, 500000);
      expect(summary.averagePrice, 440000);
      expect(summary.spread, 120000);
    });

    test('an all-unpriced list does not divide by zero', () {
      final QuoteSummary summary =
          QuoteSummary.of(<ServiceApplication>[_offer(), _offer()]);
      expect(summary.averagePrice, 0);
      expect(summary.averagePrice.isNaN, isFalse);
      expect(summary.isComparable, isFalse);
    });

    test('one priced offer is a price, not a comparison', () {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 500000),
        _offer(),
      ]);
      expect(summary.isComparable, isFalse);
    });

    test('shortest duration ignores offers that stated none', () {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(durationDays: 0),
        _offer(durationDays: 120),
        _offer(durationDays: 90),
      ]);
      expect(summary.shortestDurationDays, 90);
    });
  });

  group('sortApplications', () {
    test('newest first is the default order', () {
      final ServiceApplication older = _offer(date: '2026-08-01 09:00:00.000');
      final ServiceApplication newer = _offer(date: '2026-08-20 09:00:00.000');

      final List<ServiceApplication> ordered =
          sortApplications(<ServiceApplication>[older, newer], QuoteSort.newest);
      expect(ordered.first, same(newer));
    });

    test('cheapest first, with unpriced offers sunk to the bottom', () {
      final ServiceApplication dear = _offer(price: 500000);
      final ServiceApplication cheap = _offer(price: 380000);
      final ServiceApplication unpriced = _offer();

      final List<ServiceApplication> ordered = sortApplications(
        <ServiceApplication>[dear, unpriced, cheap],
        QuoteSort.cheapest,
      );

      expect(ordered[0], same(cheap));
      expect(ordered[1], same(dear));
      // Sunk, never dropped: it is still a real offer from a real contractor.
      expect(ordered[2], same(unpriced));
    });

    test('fastest first, with offers that stated no duration last', () {
      final ServiceApplication slow = _offer(durationDays: 200);
      final ServiceApplication quick = _offer(durationDays: 60);
      final ServiceApplication unstated = _offer();

      final List<ServiceApplication> ordered = sortApplications(
        <ServiceApplication>[slow, unstated, quick],
        QuoteSort.fastest,
      );
      expect(ordered[0], same(quick));
      expect(ordered[1], same(slow));
      expect(ordered[2], same(unstated));
    });

    test('the approved offer is pinned above a cheaper rejected one', () {
      final ServiceApplication hired = _offer(
        price: 500000,
        status: ServiceApplicationStatus.approved,
      );
      final ServiceApplication cheaper = _offer(price: 300000);

      final List<ServiceApplication> ordered = sortApplications(
        <ServiceApplication>[cheaper, hired],
        QuoteSort.cheapest,
      );
      expect(ordered.first, same(hired));
    });

    test('ties break by date, so the order is stable across rebuilds', () {
      final ServiceApplication first =
          _offer(price: 400000, date: '2026-08-01 09:00:00.000');
      final ServiceApplication second =
          _offer(price: 400000, date: '2026-08-20 09:00:00.000');

      for (int i = 0; i < 3; i++) {
        final List<ServiceApplication> ordered = sortApplications(
          <ServiceApplication>[first, second],
          QuoteSort.cheapest,
        );
        expect(ordered.first, same(second));
      }
    });

    test('the caller\'s list is never mutated', () {
      final List<ServiceApplication> original = <ServiceApplication>[
        _offer(price: 500000),
        _offer(price: 100000),
      ];
      final ServiceApplication wasFirst = original.first;

      sortApplications(original, QuoteSort.cheapest);
      expect(original.first, same(wasFirst));
    });
  });

  group('ProjectPlan.stagesFromQuote', () {
    test('an accepted quote is split across the customary stages', () {
      final List<ProjectStage> stages = ProjectPlan.stagesFromQuote(1000000);

      expect(stages.length, 5);
      expect(stages[0].amount, 50000); // 5%
      expect(stages[1].amount, 150000); // 15%
      expect(stages[2].amount, 400000); // 40%, the shell
      expect(stages[3].amount, 300000); // 30%
      expect(stages[4].amount, 100000); // 10%
    });

    test('the stages always sum to exactly the accepted price', () {
      // Amounts that do not divide cleanly by the weights are where a plan
      // silently ends up a few riyals off the number both sides agreed.
      for (final int total in <int>[1, 7, 333, 99999, 412345, 1000001]) {
        final List<ProjectStage> stages = ProjectPlan.stagesFromQuote(total);
        num sum = 0;
        for (final ProjectStage stage in stages) {
          sum += stage.amount;
        }
        expect(sum, total, reason: 'stages must sum to $total');
      }
    });

    test('the rounding remainder lands on the largest stage', () {
      final List<ProjectStage> stages = ProjectPlan.stagesFromQuote(333);
      // 40% of 333 rounds to 133; the remainder is carried here, not dropped.
      expect(stages[2].amount, greaterThanOrEqualTo(133));
    });

    test('no quote falls back to the blank template', () {
      for (final num total in <num>[0, -1, double.nan, double.infinity]) {
        final List<ProjectStage> stages = ProjectPlan.stagesFromQuote(total);
        expect(stages.length, 5);
        for (final ProjectStage stage in stages) {
          expect(stage.amount, 0);
        }
      }
    });

    test('seeded stages keep the ids and statuses of a fresh plan', () {
      final List<ProjectStage> stages = ProjectPlan.stagesFromQuote(500000);
      expect(stages.map((ProjectStage s) => s.id).toList(),
          <String>['s1', 's2', 's3', 's4', 's5']);
      for (final ProjectStage stage in stages) {
        expect(stage.status, StageStatus.pending);
        expect(stage.title, isNotEmpty);
      }
    });
  });
}
