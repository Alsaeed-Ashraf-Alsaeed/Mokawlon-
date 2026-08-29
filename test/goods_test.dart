import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/good_model.dart';

GoodModel _good({
  String name = 'حفارة',
  String price = '5000',
  String date = '2026-08-20 10:00:00.000',
  bool isAvailable = true,
}) {
  return GoodModel(
    name: name,
    date: date,
    phone: '+966500000001',
    comment: '',
    price: price,
    user: 'بائع',
    wasLargeEquipment: true,
    location: 'الرياض',
    imagesUrl: '',
    isAvailable: isAvailable,
  );
}

void main() {
  group('availability', () {
    test('a listing written before the field reads as available', () {
      // The opposite default would mark the whole marketplace sold the moment
      // this shipped.
      final GoodModel legacy =
          GoodModel.fromJson(<String, dynamic>{'name': 'حفارة'});
      expect(legacy.isAvailable, isTrue);
    });

    test('the flag round-trips both ways', () {
      expect(
        GoodModel.fromJson(_good(isAvailable: false).toJson()).isAvailable,
        isFalse,
      );
      expect(
        GoodModel.fromJson(_good().toJson()).isAvailable,
        isTrue,
      );
    });
  });

  group('numericPrice', () {
    test('reads a plain number', () {
      expect(_good(price: '5000').numericPrice, 5000);
    });

    test('reads a number written the way sellers write it', () {
      expect(_good(price: '5,000 ريال').numericPrice, 5000);
      expect(_good(price: '  12000  ').numericPrice, 12000);
    });

    test('free text has no price rather than a price of zero', () {
      // "حسب الطلب" is a real answer. Reading it as 0 would put it above every
      // genuine bargain in a cheapest-first sort.
      expect(_good(price: 'حسب الطلب').numericPrice, isNull);
      expect(_good(price: '').numericPrice, isNull);
      expect(_good(price: 'قابل للتفاوض').numericPrice, isNull);
      expect(_good(price: '0').numericPrice, isNull);
      expect(_good(price: 'حفارة').hasNumericPrice, isFalse);
    });

    test('a price stored as a number still parses', () {
      // Production documents hold both; this used to take the page down.
      final GoodModel good =
          GoodModel.fromJson(<String, dynamic>{'price': 7500});
      expect(good.numericPrice, 7500);
    });
  });

  group('sortGoods', () {
    test('newest first is the default order', () {
      final GoodModel older = _good(date: '2026-08-01 09:00:00.000');
      final GoodModel newer = _good(date: '2026-08-25 09:00:00.000');
      expect(
        sortGoods(<GoodModel>[older, newer], GoodSort.newest).first,
        same(newer),
      );
    });

    test('cheapest first, with unpriced listings last', () {
      final GoodModel cheap = _good(price: '1000');
      final GoodModel dear = _good(price: '9000');
      final GoodModel unpriced = _good(price: 'حسب الطلب');

      final List<GoodModel> ordered =
          sortGoods(<GoodModel>[dear, unpriced, cheap], GoodSort.cheapest);
      expect(ordered[0], same(cheap));
      expect(ordered[1], same(dear));
      expect(ordered[2], same(unpriced));
    });

    test('dearest first reverses only the priced ones', () {
      final GoodModel cheap = _good(price: '1000');
      final GoodModel dear = _good(price: '9000');
      final GoodModel unpriced = _good(price: 'حسب الطلب');

      final List<GoodModel> ordered =
          sortGoods(<GoodModel>[cheap, unpriced, dear], GoodSort.dearest);
      expect(ordered[0], same(dear));
      expect(ordered[1], same(cheap));
      // Still last: it has no price to be dearest by.
      expect(ordered[2], same(unpriced));
    });

    test('a sold listing sinks below every available one, even if cheapest',
        () {
      final GoodModel sold = _good(price: '10', isAvailable: false);
      final GoodModel available = _good(price: '90000');

      final List<GoodModel> ordered =
          sortGoods(<GoodModel>[sold, available], GoodSort.cheapest);
      expect(ordered.first, same(available));
      // Still present: it tells a buyer what this equipment goes for.
      expect(ordered.last, same(sold));
    });

    test('the caller\'s list is never mutated', () {
      final List<GoodModel> original = <GoodModel>[
        _good(price: '9000'),
        _good(price: '1000'),
      ];
      final GoodModel wasFirst = original.first;
      sortGoods(original, GoodSort.cheapest);
      expect(original.first, same(wasFirst));
    });

    test('ties fall back to newest, so the order is stable', () {
      final GoodModel older = _good(price: '500', date: '2026-08-01 09:00:00.000');
      final GoodModel newer = _good(price: '500', date: '2026-08-25 09:00:00.000');
      for (int i = 0; i < 3; i++) {
        expect(
          sortGoods(<GoodModel>[older, newer], GoodSort.cheapest).first,
          same(newer),
        );
      }
    });

    test('an empty list sorts to an empty list', () {
      expect(sortGoods(<GoodModel>[], GoodSort.cheapest), isEmpty);
    });
  });
}
