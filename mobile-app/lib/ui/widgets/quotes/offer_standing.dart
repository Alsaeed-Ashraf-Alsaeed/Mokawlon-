// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «وزّع تلقائيًا» (offrw B2; the plan §6.5c, case CO10/CO11, APP-AUTO): the amounts of a list that must add up to a price,
// suggested from the amounts it has. A suggestion only: nothing is saved until the contractor sends, and the sheet's own
// «المجموع X من Y» line says whether what is typed adds up. It is pure and works in HALALAS (whole integers), so a sum is exact:
// a double's rounding never decides whether a list "adds up".
//
//   · proportional by the CURRENT amounts, whole riyals by the largest remainder (ties to the earlier row);
//   · the halala fraction of the price (a price of 1000.50) goes to the LAST row;
//   · an equal split where the current amounts add up to nothing;
//   · every row at least one riyal (a milestone at zero is refused by the terms check once the offer is dated, and a part at
//     zero by the line's own rule): rows below one take it from the largest rows;
//   · a price below one riyal per row cannot be split: null, and the sheet says so («لا يمكن توزيع هذا السعر على كل المراحل»);
//   · a list that already adds up to the price (and has no row under one riyal) comes back as it is, so a second press never
//     moves what the first one suggested.

/// The sentence the sheet says where [suggestSplit] has no answer.
const String kCannotSplitLine = 'لا يمكن توزيع هذا السعر على كل المراحل، عدّل المبالغ يدويًا';

int _halalas(num riyals) => (riyals * 100).round();

num _riyals(int halalas) => halalas % 100 == 0 ? halalas ~/ 100 : halalas / 100;

/// [rows] as amounts of riyals that add up to [price] exactly, or null where the price is under one riyal for each row.
/// An empty list has nothing to split and comes back empty.
List<num>? suggestSplit(List<num> rows, num price) {
  final int n = rows.length;
  if (n == 0) return <num>[];
  final int total = _halalas(price);
  if (total < n * 100) return null;

  final List<int> current = <int>[for (final num r in rows) r < 0 ? 0 : _halalas(r)];
  final int sum = current.fold<int>(0, (int a, int b) => a + b);
  if (sum == total && current.every((int c) => c >= 100)) return <num>[for (final int c in current) _riyals(c)];

  // Whole riyals are shared out; what is left of the price under one riyal goes to the last row.
  final int whole = total ~/ 100;
  final int fraction = total % 100;
  final List<int> weights = sum > 0 ? current : List<int>.filled(n, 1);
  final int weightSum = sum > 0 ? sum : n;

  // `whole * w` is up to ~10^9 x 10^11 at the fields' nine-digit limit: past a 64-bit integer, where it wrapped negative and blanked a
  // field (B-L-3). BigInt cannot overflow; every result is below `whole`, so it fits an int again.
  final BigInt bigWhole = BigInt.from(whole);
  final BigInt bigSum = BigInt.from(weightSum);
  final List<int> share = <int>[for (final int w in weights) (bigWhole * BigInt.from(w) ~/ bigSum).toInt()];
  final List<int> remainder = <int>[for (final int w in weights) (bigWhole * BigInt.from(w) % bigSum).toInt()];
  int left = whole - share.fold<int>(0, (int a, int b) => a + b);
  final List<int> order = <int>[for (int i = 0; i < n; i++) i]
    ..sort((int a, int b) {
      final int byRemainder = remainder[b].compareTo(remainder[a]);
      return byRemainder != 0 ? byRemainder : a.compareTo(b);
    });
  for (final int i in order) {
    if (left <= 0) break;
    share[i] += 1;
    left -= 1;
  }

  // Every row at least one riyal: a row under it takes one from the largest (the earlier of equals). The price is at least
  // one riyal for each row, so there is always one to take.
  for (int i = 0; i < n; i++) {
    while (share[i] < 1) {
      int donor = -1;
      for (int j = 0; j < n; j++) {
        if (share[j] > 1 && (donor < 0 || share[j] > share[donor])) donor = j;
      }
      if (donor < 0) break;
      share[donor] -= 1;
      share[i] += 1;
    }
  }

  return <num>[
    for (int i = 0; i < n; i++) _riyals(share[i] * 100 + (i == n - 1 ? fraction : 0)),
  ];
}
