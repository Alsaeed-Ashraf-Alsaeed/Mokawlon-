import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/quote_comparison.dart';
import 'package:real_state/data/models/service_application_model.dart';

final DateTime _filed = DateTime(2026, 8, 1, 9);
final DateTime _now = DateTime(2026, 8, 29, 12);

ServiceApplication _offer({
  num price = 0,
  int validDays = 0,
  DateTime? date,
  ServiceApplicationStatus status = ServiceApplicationStatus.pending,
}) {
  return ServiceApplication(
    contractorPhone: '+966500000001',
    contractorName: 'مقاول',
    contractorImageUrl: '',
    message: 'عرض',
    date: (date ?? _filed).toString(),
    status: status,
    price: price,
    validDays: validDays,
  );
}

void main() {
  group('validity window', () {
    test('an open-ended offer never lapses', () {
      final ServiceApplication offer = _offer(price: 100);
      expect(offer.validUntil, isNull);
      expect(offer.isExpiredAt(DateTime(2099)), isFalse);
      expect(offer.isActionableAt(DateTime(2099)), isTrue);
    });

    test('the window runs from when the offer was filed', () {
      final ServiceApplication offer = _offer(price: 100, validDays: 30);
      expect(offer.validUntil, DateTime(2026, 8, 31, 9));
    });

    test('a price held for 14 days has lapsed 28 days later', () {
      final ServiceApplication offer = _offer(price: 100, validDays: 14);
      expect(offer.isExpiredAt(_now), isTrue);
      expect(offer.isActionableAt(_now), isFalse);
    });

    test('a price held for 60 days still stands', () {
      final ServiceApplication offer = _offer(price: 100, validDays: 60);
      expect(offer.isExpiredAt(_now), isFalse);
      expect(offer.isActionableAt(_now), isTrue);
    });

    test('an unparseable filing date leaves the offer open-ended', () {
      // Better to treat a broken date as "no deadline" than to expire an
      // offer the contractor never put a deadline on.
      final ServiceApplication offer = ServiceApplication(
        contractorPhone: '+966500000001',
        contractorName: 'مقاول',
        contractorImageUrl: '',
        message: 'عرض',
        date: 'not a date',
        price: 100,
        validDays: 7,
      );
      expect(offer.validUntil, isNull);
      expect(offer.isExpiredAt(_now), isFalse);
    });

    test('validity round-trips, and legacy offers are open-ended', () {
      final Map<String, dynamic> json = _offer(validDays: 21).toJson();
      expect(json['validDays'], 21);
      expect(ServiceApplication.fromJson(json).validDays, 21);

      expect(
        ServiceApplication.fromJson(<String, dynamic>{'price': 5}).validDays,
        0,
      );
    });

    test('a negative or absurd window is refused', () {
      expect(
        ServiceApplication.fromJson(<String, dynamic>{'validDays': -5})
            .validDays,
        0,
      );
      expect(
        ServiceApplication.fromJson(<String, dynamic>{'validDays': 999999})
            .validDays,
        kMaxQuoteDurationDays,
      );
    });

    test('a withdrawn offer is not actionable regardless of its window', () {
      final ServiceApplication offer = _offer(
        price: 100,
        validDays: 365,
        status: ServiceApplicationStatus.withdrawn,
      );
      expect(offer.isExpiredAt(_now), isFalse);
      expect(offer.isActionableAt(_now), isFalse);
    });
  });

  group('a lapsed price leaves the comparison', () {
    test('it cannot set the floor of the range', () {
      // The reason the window exists: the Saudi Contractors Authority put rebar up
      // 25-28% inside five months, so a stale quote is not a live price.
      final QuoteSummary summary = QuoteSummary.of(
        <ServiceApplication>[
          _offer(price: 100000, validDays: 7), // lapsed
          _offer(price: 400000),
          _offer(price: 500000),
        ],
        now: _now,
      );

      expect(summary.total, 2);
      expect(summary.lowestPrice, 400000);
      expect(summary.averagePrice, 450000);
    });

    test('it sinks below every standing offer, even as the cheapest', () {
      final ServiceApplication lapsed = _offer(price: 1000, validDays: 1);
      final ServiceApplication standing = _offer(price: 900000);

      final List<ServiceApplication> ordered = sortApplications(
        <ServiceApplication>[lapsed, standing],
        QuoteSort.cheapest,
        now: _now,
      );
      expect(ordered.first, same(standing));
      // Still shown: the customer should see that a bid was made.
      expect(ordered.last, same(lapsed));
    });

    test('before it lapses it competes normally', () {
      final ServiceApplication cheap = _offer(price: 1000, validDays: 90);
      final ServiceApplication dear = _offer(price: 900000);

      final List<ServiceApplication> ordered = sortApplications(
        <ServiceApplication>[dear, cheap],
        QuoteSort.cheapest,
        now: _now,
      );
      expect(ordered.first, same(cheap));
    });
  });

  group('contractor availability', () {
    UserModel user({bool? available}) {
      return UserModel.fromJson(<String, dynamic>{
        'name': 'مقاول',
        'phone': '+966500000001',
        if (available != null) 'isAvailable': available,
      });
    }

    test('an account written before the field reads as available', () {
      // The opposite default would mark the entire existing contractor base
      // unavailable the moment this shipped.
      expect(user().isAvailable, isTrue);
    });

    test('the flag round-trips both ways', () {
      expect(user(available: false).isAvailable, isFalse);
      expect(user(available: true).isAvailable, isTrue);
      expect(
        UserModel.fromJson(user(available: false).toJson()).isAvailable,
        isFalse,
      );
    });
  });
}
