import 'dart:io';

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
  // An offer never expires (the owner, 16 Nov 2026, first-hand: «the offer should never expire», after
  // «مقاول 1»'s offer on a sports project could not be accepted: filed with seven days, edited five times
  // since, and still read as lapsed from its first filing). A window an older version sent is kept on the
  // row and read back, and decides nothing.
  group('an offer never expires', () {
    test('a pending offer with a window long past can still be accepted', () {
      for (final int days in <int>[0, 1, 7, 14, 365]) {
        final ServiceApplication offer = _offer(price: 100, validDays: days);
        expect(offer.isActionableAt(_now), isTrue, reason: '$days days');
        expect(offer.isActionableAt(DateTime(2099)), isTrue, reason: '$days days');
      }
    });

    test('accepted stays actionable; withdrawn and rejected do not, whatever the window', () {
      expect(_offer(price: 100, validDays: 1, status: ServiceApplicationStatus.approved).isActionableAt(_now), isTrue);
      for (final ServiceApplicationStatus s in <ServiceApplicationStatus>[
        ServiceApplicationStatus.withdrawn,
        ServiceApplicationStatus.rejected,
      ]) {
        expect(_offer(price: 100, validDays: 365, status: s).isActionableAt(_now), isFalse, reason: s.name);
      }
    });

    test('nobody is asked for a window: neither the offer form nor the saved defaults draw one', () {
      String code(String path) =>
          File(path).readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');
      for (final String path in <String>['lib/ui/widgets/quotes/quote_form.dart', 'lib/ui/pages/bid_defaults_page.dart']) {
        for (final String words in <String>['السعر ساري لمدة', 'مدة سريان السعر', 'سريان']) {
          expect(code(path), isNot(contains(words)), reason: '$path: $words');
        }
      }
    });

    test('a window from an older version still round-trips on the row', () {
      final Map<String, dynamic> json = _offer(validDays: 21).toJson();
      expect(json['validDays'], 21);
      expect(ServiceApplication.fromJson(json).validDays, 21);
      expect(ServiceApplication.fromJson(<String, dynamic>{'price': 5}).validDays, 0);
    });

    test('an old window does not take an offer out of the comparison', () {
      final QuoteSummary summary = QuoteSummary.of(
        <ServiceApplication>[
          _offer(price: 100000, validDays: 7),
          _offer(price: 400000),
          _offer(price: 500000),
        ],
        now: _now,
      );
      expect(summary.total, 3);
      expect(summary.lowestPrice, 100000);
    });

    test('nor sinks it under the dearer ones', () {
      final ServiceApplication cheap = _offer(price: 1000, validDays: 1);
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
