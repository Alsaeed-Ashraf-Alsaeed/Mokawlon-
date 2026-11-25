// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-AUTO (offrw B2; plan §6.5c): «وزّع تلقائيًا» suggests the amounts of a list that must add up to a price. It is pure, so
// every claim is a number: the sum is exact (compared in HALALAS, as integers: never by a double's tolerance), no row is under
// one riyal, a second press moves nothing, and a price too small for the rows has no answer.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/quotes/offer_standing.dart';

int _sumHalalas(List<num> rows) => rows.fold<int>(0, (int a, num b) => a + (b * 100).round());

void main() {
  test('THE SUM IS THE PRICE, exactly: proportional by the current amounts, whole riyals by the largest remainder', () {
    final List<num>? out = suggestSplit(<num>[20000, 20000], 38000);
    expect(out, <num>[19000, 19000]);
    // 3:1 at 1001 riyals: quotas 750.75 / 250.25, so the first row's larger remainder takes the extra riyal.
    expect(suggestSplit(<num>[3000, 1000], 1001), <num>[751, 250]);
    // Three equal rows at 100: one row takes the leftover riyal, the earlier of equals.
    expect(suggestSplit(<num>[10, 10, 10], 100), <num>[34, 33, 33]);
    for (final (List<num> rows, num price) in <(List<num>, num)>[
      (<num>[7, 11, 13], 1234),
      (<num>[50000, 25000, 25000], 99999),
      (<num>[1, 1, 1, 1, 1], 100000000),
    ]) {
      final List<num> got = suggestSplit(rows, price)!;
      expect(_sumHalalas(got), (price * 100).round(), reason: '$rows at $price');
    }
  });

  test('EVERY ROW IS AT LEAST ONE RIYAL, even where its share rounds to nothing or its current amount is zero', () {
    // 1 : 1 : 1000 at 10 riyals: the two small shares are 0.0099…, raised to 1 each and taken from the big row.
    expect(suggestSplit(<num>[1, 1, 1000], 10), <num>[1, 1, 8]);
    // A zero row in a list that otherwise adds up: not left at zero.
    final List<num> got = suggestSplit(<num>[0, 100], 100)!;
    expect(got.every((num v) => v >= 1), isTrue);
    expect(_sumHalalas(got), 10000);
    // Exactly one riyal each is the smallest price that splits.
    expect(suggestSplit(<num>[5, 9, 2], 3), <num>[1, 1, 1]);
  });

  // B-L-3 (the review): the fields take nine digits, so a row of 999,999,999 riyals is 99,999,999,900 halalas and `whole * weight` was past
  // a 64-bit integer: it wrapped NEGATIVE (rows [999999999, 1] at 100,000,000 -> [-84467439, 1]) and the sheet blanked the field.
  test('AT THE FIELDS\' NINE-DIGIT LIMIT nothing overflows: every row is positive and the sum is the price, exactly', () {
    for (final (List<num> rows, num price) in <(List<num>, num)>[
      (<num>[999999999, 1], 100000000),
      (<num>[999999999, 999999999, 999999999], 999999999),
      (<num>[999999999, 999999999], 100000000),
      (<num>[1, 999999999], 999999999),
      (<num>[999999999, 1, 1, 1], 999999999.50),
    ]) {
      final List<num> got = suggestSplit(rows, price)!;
      expect(got.every((num v) => v >= 1), isTrue, reason: '$rows at $price: $got');
      expect(got.every((num v) => v <= 999999999), isTrue, reason: 'a row must fit the field\'s nine digits: $got');
      expect(_sumHalalas(got), (price * 100).round(), reason: '$rows at $price: $got');
    }
    // The case the review printed: proportional by the current amounts, the huge row keeping nearly everything.
    expect(suggestSplit(<num>[999999999, 1], 100000000), <num>[99999999, 1]);
    // The leftover riyal goes to the larger REMAINDER. At 638,888,934 the exact remainders send it to the SECOND row; wrapped remainders
    // sent it to the first (found by comparing against exact integer arithmetic).
    expect(suggestSplit(<num>[449467786, 625923578], 638888934), <num>[267028362, 371860572]);
  });

  test('A CURRENT SUM OF ZERO splits equally; a single row takes the whole price', () {
    expect(suggestSplit(<num>[0, 0, 0], 100), <num>[34, 33, 33]);
    expect(suggestSplit(<num>[0, 0], 40000), <num>[20000, 20000]);
    expect(suggestSplit(<num>[12345], 777), <num>[777]);
    expect(suggestSplit(<num>[0], 777), <num>[777]);
  });

  test('THE HALALA FRACTION goes to the LAST row, and the sum is still exact', () {
    final List<num> got = suggestSplit(<num>[500, 500], 1000.50)!;
    expect(got, <num>[500, 500.5]);
    expect(_sumHalalas(got), 100050);
    final List<num> three = suggestSplit(<num>[1, 2, 3], 7.25)!;
    expect(three.last - three.last.floor(), moreOrLessEquals(0.25, epsilon: 1e-9));
    expect(three.take(2).every((num v) => v == v.floor()), isTrue, reason: 'whole riyals before the last row');
    expect(_sumHalalas(three), 725);
    // A single row with a fraction.
    expect(suggestSplit(<num>[3], 10.5), <num>[10.5]);
  });

  test('A PRICE UNDER ONE RIYAL PER ROW CANNOT BE SPLIT: null, so the sheet says so', () {
    expect(suggestSplit(<num>[1, 1, 1], 2), isNull);
    expect(suggestSplit(<num>[1, 1, 1], 2.99), isNull);
    expect(suggestSplit(<num>[10, 20], 1), isNull);
    expect(suggestSplit(<num>[1, 1, 1], 3), isNotNull, reason: 'CONTROL: one riyal each');
    expect(kCannotSplitLine, 'لا يمكن توزيع هذا السعر على كل المراحل، عدّل المبالغ يدويًا');
  });

  test('A SECOND PRESS MOVES NOTHING: the suggestion of a suggestion is itself; a list that already adds up comes back as it is',
      () {
    for (final (List<num> rows, num price) in <(List<num>, num)>[
      (<num>[20000, 20000], 38000),
      (<num>[3, 5, 7, 11], 1001),
      (<num>[500, 500], 1000.50),
      (<num>[0, 0, 0], 100),
    ]) {
      final List<num> once = suggestSplit(rows, price)!;
      expect(suggestSplit(once, price), once, reason: '$rows at $price');
    }
    expect(suggestSplit(<num>[18000, 20000], 38000), <num>[18000, 20000], reason: 'already adds up: unchanged, not re-proportioned');
    expect(suggestSplit(<num>[1, 99999], 100000), <num>[1, 99999], reason: 'adds up with a row at the one-riyal floor');
    // With a halala fraction the proportional share of the same rows would be [100, 100.5]: the list as it is wins.
    expect(suggestSplit(<num>[100.5, 100], 200.5), <num>[100.5, 100], reason: 'already adds up: not re-proportioned');
  });

  test('TWELVE ROWS at an awkward price: exact, every row at least one, the same answer twice', () {
    final List<num> rows = <num>[for (int i = 1; i <= 12; i++) i * 137];
    final List<num> got = suggestSplit(rows, 98765)!;
    expect(got.length, 12);
    expect(_sumHalalas(got), 9876500);
    expect(got.every((num v) => v >= 1 && v == v.floor()), isTrue);
    // Roughly proportional: a larger current amount never gets a smaller share.
    for (int i = 1; i < 12; i++) {
      expect(got[i], greaterThanOrEqualTo(got[i - 1]), reason: 'row $i');
    }
    expect(suggestSplit(got, 98765), got);
    // The largest a quote may be, over the most milestones a quote carries.
    final List<num> big = suggestSplit(<num>[for (int i = 0; i < 12; i++) 1], 100000000)!;
    expect(_sumHalalas(big), 10000000000);
  });

  test('NO ROWS has nothing to split', () {
    expect(suggestSplit(<num>[], 5000), isEmpty);
  });
}
