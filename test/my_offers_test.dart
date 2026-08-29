import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';

ServiceApplication _application({
  num price = 0,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  String projectSummary = '',
  String projectLocation = '',
  String customerName = '',
}) {
  return ServiceApplication(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    contractorImageUrl: '',
    message: 'عرض',
    date: '2026-08-20 10:00:00.000',
    status: status,
    price: price,
    projectSummary: projectSummary,
    projectLocation: projectLocation,
    customerName: customerName,
  );
}

MyOffer _offer({
  num price = 0,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
  String projectSummary = '',
  String serviceDate = '2026-08-20 10:00:00.000',
}) {
  return MyOffer(
    application: _application(
      price: price,
      status: status,
      projectSummary: projectSummary,
    ),
    customerPhone: '+966500000000',
    serviceDate: serviceDate,
  );
}

void main() {
  group('MyOffer', () {
    test('titles the row with the denormalised project excerpt', () {
      final MyOffer offer = _offer(projectSummary: 'بناء فيلا دورين');
      expect(offer.title, 'بناء فيلا دورين');
      expect(offer.hasContext, isTrue);
    });

    test('an offer filed before the excerpt existed still titles itself', () {
      // These rows must stay openable and legible rather than rendering blank
      // or costing a read of the parent request just to fill one line.
      final MyOffer offer = _offer(serviceDate: '2026-01-15 08:30:00.000');
      expect(offer.title, contains('2026-01-15'));
      expect(offer.hasContext, isFalse);
    });

    test('a malformed service date does not crash the title', () {
      final MyOffer offer = _offer(serviceDate: '2026');
      expect(offer.title, contains('2026'));
    });
  });

  group('project context round-trip', () {
    test('the excerpt, city and customer survive Firestore', () {
      final ServiceApplication written = _application(
        projectSummary: 'تشطيب شقة',
        projectLocation: 'الرياض',
        customerName: 'سعد',
      );
      final ServiceApplication read =
          ServiceApplication.fromJson(written.toJson());

      expect(read.projectSummary, 'تشطيب شقة');
      expect(read.projectLocation, 'الرياض');
      expect(read.customerName, 'سعد');
    });

    test('an offer written before the fields existed reads as blank', () {
      final ServiceApplication read =
          ServiceApplication.fromJson(<String, dynamic>{'price': 1000});
      expect(read.projectSummary, '');
      expect(read.projectLocation, '');
      expect(read.customerName, '');
    });
  });

  group('OfferFilter', () {
    test('الكل keeps every status', () {
      for (final ServiceApplicationStatus status
          in ServiceApplicationStatus.values) {
        expect(OfferFilter.all.matches(_application(status: status)), isTrue);
      }
    });

    test('قيد المراجعة and مقبولة select exactly their own status', () {
      final ServiceApplication pending = _application();
      final ServiceApplication approved =
          _application(status: ServiceApplicationStatus.approved);
      final ServiceApplication rejected =
          _application(status: ServiceApplicationStatus.rejected);

      expect(OfferFilter.pending.matches(pending), isTrue);
      expect(OfferFilter.pending.matches(approved), isFalse);
      expect(OfferFilter.pending.matches(rejected), isFalse);

      expect(OfferFilter.approved.matches(approved), isTrue);
      expect(OfferFilter.approved.matches(pending), isFalse);
      expect(OfferFilter.approved.matches(rejected), isFalse);
    });
  });

  group('OffersSummary', () {
    test('an empty pipeline is all zeros, not a division by zero', () {
      const OffersSummary summary = OffersSummary.empty;
      expect(summary.total, 0);
      expect(summary.approvedValue, 0);
      expect(summary.commissionOnWon, 0);
      expect(OffersSummary.of(<MyOffer>[]).total, 0);
    });

    test('won and waiting work are totalled separately', () {
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(price: 400000, status: ServiceApplicationStatus.approved),
        _offer(price: 250000, status: ServiceApplicationStatus.approved),
        _offer(price: 100000),
        _offer(price: 60000),
      ]);

      expect(summary.total, 4);
      expect(summary.approved, 2);
      expect(summary.pending, 2);
      expect(summary.approvedValue, 650000);
      expect(summary.pendingValue, 160000);
    });

    test('a rejected offer counts in the total and in neither value', () {
      // Folding it into either figure would overstate the pipeline: it is
      // neither won work nor work still in play.
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(price: 900000, status: ServiceApplicationStatus.rejected),
        _offer(price: 100000, status: ServiceApplicationStatus.approved),
      ]);

      expect(summary.total, 2);
      expect(summary.approved, 1);
      expect(summary.pending, 0);
      expect(summary.approvedValue, 100000);
      expect(summary.pendingValue, 0);
    });

    test('offers with no price are counted but add nothing to the money', () {
      // Silently adding zero for a "price after a site visit" offer would make
      // the totals read low rather than read honestly, so the screen reports
      // how many are excluded.
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(status: ServiceApplicationStatus.approved),
        _offer(price: 300000, status: ServiceApplicationStatus.approved),
        _offer(),
      ]);

      expect(summary.total, 3);
      expect(summary.approved, 2);
      expect(summary.approvedValue, 300000);
      expect(summary.unpricedCount, 2);
    });

    test('commission is 1% of the work actually won', () {
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        _offer(price: 400000, status: ServiceApplicationStatus.approved),
        // Still pending: not owed, and must not be billed for.
        _offer(price: 1000000),
      ]);

      expect(summary.approvedValue, 400000);
      expect(summary.commissionOnWon, 4000);
    });
  });
}
