import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';

ServiceApplication _offer({
  num price = 0,
  String date = '2026-08-20 10:00:00.000',
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
}) {
  return ServiceApplication(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    contractorImageUrl: '',
    message: 'عرض',
    date: date,
    status: status,
    price: price,
  );
}

void main() {
  group('withdrawal rules', () {
    test('only a pending offer can be taken back', () {
      expect(_offer().canWithdraw, isTrue);
      // Walking away from work you were awarded is a conversation, not a
      // silent status flip.
      expect(
          _offer(status: ServiceApplicationStatus.approved).canWithdraw,
          isFalse);
      expect(
          _offer(status: ServiceApplicationStatus.rejected).canWithdraw,
          isFalse);
      expect(
          _offer(status: ServiceApplicationStatus.withdrawn).canWithdraw,
          isFalse);
    });

    test('pending and approved offers are live; the rest are history', () {
      expect(_offer().isLive, isTrue);
      expect(_offer(status: ServiceApplicationStatus.approved).isLive, isTrue);
      expect(_offer(status: ServiceApplicationStatus.rejected).isLive, isFalse);
      expect(_offer(status: ServiceApplicationStatus.withdrawn).isLive, isFalse);
    });

    test('withdrawn persists by name and survives a round trip', () {
      final Map<String, dynamic> json =
          _offer(status: ServiceApplicationStatus.withdrawn).toJson();
      expect(json['status'], 'withdrawn');
      expect(ServiceApplication.fromJson(json).isWithdrawn, isTrue);
    });

    test('an unknown status still degrades to pending', () {
      // The forward-compatibility rule the enum depends on, re-checked now that
      // a fourth value exists.
      final ServiceApplication read =
          ServiceApplication.fromJson(<String, dynamic>{'status': 'cancelled'});
      expect(read.status, ServiceApplicationStatus.pending);
    });
  });

  group('a withdrawn offer leaves the comparison', () {
    test('it cannot set the floor of the price range', () {
      // The bug this prevents: a customer negotiating against a cheap price
      // that nobody is willing to honour any more.
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 100000, status: ServiceApplicationStatus.withdrawn),
        _offer(price: 400000),
        _offer(price: 500000),
      ]);

      expect(summary.total, 2);
      expect(summary.quotedCount, 2);
      expect(summary.lowestPrice, 400000);
      expect(summary.highestPrice, 500000);
      expect(summary.averagePrice, 450000);
    });

    test('a rejected offer is excluded on the same rule', () {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 50000, status: ServiceApplicationStatus.rejected),
        _offer(price: 400000),
        _offer(price: 500000),
      ]);
      expect(summary.lowestPrice, 400000);
      expect(summary.total, 2);
    });

    test('withdrawing the second-to-last offer ends the comparison', () {
      final QuoteSummary summary = QuoteSummary.of(<ServiceApplication>[
        _offer(price: 400000, status: ServiceApplicationStatus.withdrawn),
        _offer(price: 500000),
      ]);
      expect(summary.isComparable, isFalse);
    });
  });

  group('sorting keeps withdrawn offers visible but beneath', () {
    test('a withdrawn offer sinks under every live one, even if cheapest', () {
      final ServiceApplication withdrawn =
          _offer(price: 1000, status: ServiceApplicationStatus.withdrawn);
      final ServiceApplication live = _offer(price: 900000);

      final List<ServiceApplication> ordered = sortApplications(
          <ServiceApplication>[withdrawn, live], QuoteSort.cheapest);

      expect(ordered.first, same(live));
      // Still present: the customer may well want to know a bid was pulled.
      expect(ordered.length, 2);
      expect(ordered.last, same(withdrawn));
    });

    test('the approved offer still outranks everything', () {
      final ServiceApplication hired =
          _offer(price: 900000, status: ServiceApplicationStatus.approved);
      final ServiceApplication withdrawn =
          _offer(price: 1000, status: ServiceApplicationStatus.withdrawn);
      final ServiceApplication pending = _offer(price: 500000);

      final List<ServiceApplication> ordered = sortApplications(
        <ServiceApplication>[withdrawn, pending, hired],
        QuoteSort.cheapest,
      );
      expect(ordered[0], same(hired));
      expect(ordered[1], same(pending));
      expect(ordered[2], same(withdrawn));
    });
  });

  group('a withdrawn offer in the contractor pipeline', () {
    MyOffer wrap(ServiceApplication application) => MyOffer(
          application: application,
          customerPhone: '+966500000000',
          serviceDate: '2026-08-20 10:00:00.000',
        );

    test('counts in the total but in neither money figure', () {
      final OffersSummary summary = OffersSummary.of(<MyOffer>[
        wrap(_offer(price: 700000, status: ServiceApplicationStatus.withdrawn)),
        wrap(_offer(price: 300000, status: ServiceApplicationStatus.approved)),
      ]);

      expect(summary.total, 2);
      expect(summary.approved, 1);
      expect(summary.pending, 0);
      expect(summary.approvedValue, 300000);
      expect(summary.pendingValue, 0);
    });

    test('«الكل» and «مسحوبة» show it; no other chip does', () {
      final MyOffer withdrawn = MyOffer(application: _offer(status: ServiceApplicationStatus.withdrawn),
          customerPhone: '', serviceDate: '', projectApiId: 'p', chip: OfferFilter.withdrawn);
      for (final OfferFilter chip in OfferFilter.values) {
        expect(chip.matches(withdrawn), chip == OfferFilter.all || chip == OfferFilter.withdrawn, reason: chip.label);
      }
    });
  });
}
