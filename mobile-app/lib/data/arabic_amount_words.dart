// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A SUM OF RIYALS IN WORDS (offrw B2; the plan §13.5 LD-2, case CO36, APP-SHEET-BIGJUMP). Before a «سعر جديد» goes, the sheet
// says the amount in words beside the figure: «38,000 ريال: ثمانية وثلاثون ألف ريال». A mistyped zero turns «38,000» into
// «380,000» without a reader noticing the figure; it is harder to miss in a sentence. Nothing else in the app spells a
// number (`arabicCounted` agrees a noun with a count, it does not spell the count), so this is the one place.
//
// The spelling is the cheque-writer's: the nominative, a thousand and a million in their plural by size («ثلاثة آلاف»,
// «أحد عشر ألف»), the riyal after the number in its plain form («ريال»), the dual and the single where the number ends in
// them («ريالان», «ريال واحد»). Halalas follow after «و» the same way. It is a DRAFT of the owner's words (the plan, §13.7.6): the
// figure is always shown beside it, so the words only double-check the figure.

const List<String> _units = <String>['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
const List<String> _teens = <String>[
  'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر',
];
const List<String> _tens = <String>['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const List<String> _hundreds = <String>[
  '', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة',
];

const List<String> _feminine = <String>['ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع', 'عشر'];

/// 1..999 in words: «مئتان وخمسون», «ثمانية وثلاثون», «أحد عشر».
String _below1000(int n) {
  final List<String> parts = <String>[];
  final int h = n ~/ 100;
  final int rest = n % 100;
  if (h > 0) parts.add(_hundreds[h]);
  if (rest >= 10 && rest < 20) {
    parts.add(_teens[rest - 10]);
  } else if (rest > 0) {
    final int u = rest % 10;
    final int t = rest ~/ 10;
    if (u > 0) parts.add(_units[u]);
    if (t > 0) parts.add(_tens[t]);
  }
  return parts.join(' و');
}

/// A group of thousands or millions: one and two have their own words, three to ten take the plural, the rest the singular. The
/// singular follows the group's number directly, so a dual that ends it takes its construct form: «مئتا ألف», «مئتا مليون» (B-L-5).
String _scaled(int n, {required String one, required String two, required String plural, required String singular}) {
  if (n == 1) return one;
  if (n == 2) return two;
  if (n >= 3 && n <= 10) return '${_below1000(n)} $plural';
  return '${_construct(_below1000(n))} $singular';
}

/// A whole number from 0 to 999,999,999 in words; «صفر» for zero.
String arabicNumberWords(int n) {
  if (n <= 0) return 'صفر';
  final int millions = n ~/ 1000000;
  final int thousands = (n ~/ 1000) % 1000;
  final int rest = n % 1000;
  final List<String> parts = <String>[
    if (millions > 0) _scaled(millions, one: 'مليون', two: 'مليونان', plural: 'ملايين', singular: 'مليون'),
    if (thousands > 0) _scaled(thousands, one: 'ألف', two: 'ألفان', plural: 'آلاف', singular: 'ألف'),
    if (rest > 0) _below1000(rest),
  ];
  return parts.join(' و');
}

/// «مئتان» → «مئتا» and the like where what it counts, or a scale word, follows directly: the dual loses its «ن» (the construct).
/// Only a dual that ENDS [words] does: one that a «و» follows stands («مليونان ومئتا ألف»).
String _construct(String words) {
  for (final String dual in const <String>['ألفان', 'مليونان', 'مئتان']) {
    if (words == dual || words.endsWith(' $dual') || words.endsWith('و$dual')) {
      return words.substring(0, words.length - 1);
    }
  }
  return words;
}

/// [amount] riyals in words, halalas after «و»: «ثمانية وثلاثون ألف ريال», «مليون ومئتان وخمسون ألف ريال»,
/// «ألف ريال وخمسون هللة». Zero is «صفر ريال».
String riyalsInWords(num amount) {
  final int total = (amount * 100).round();
  final int riyals = total ~/ 100;
  final int halalas = total % 100;
  final List<String> parts = <String>[
    if (riyals > 0 || halalas == 0) _noun(riyals, single: 'ريال واحد', dual: 'ريالان', plural: 'ريالات', plain: 'ريال', zero: 'صفر ريال'),
    if (halalas > 0) _noun(halalas, single: 'هللة واحدة', dual: 'هللتان', plural: 'هللات', plain: 'هللة', zero: '', feminine: true),
  ];
  return parts.join(' و');
}

/// [n] of a noun: its own word for one and two, the plural for three to ten, the plain noun after the number otherwise.
String _noun(int n,
    {required String single,
    required String dual,
    required String plural,
    required String plain,
    required String zero,
    bool feminine = false}) {
  if (n == 0) return zero;
  if (n == 1) return single;
  if (n == 2) return dual;
  // Three to ten take the opposite gender of what they count: a halala is feminine, so «خمس هللات», where a riyal is «خمسة ريالات».
  if (n <= 10) return '${feminine ? _feminine[n - 3] : arabicNumberWords(n)} $plural';
  final String words = arabicNumberWords(n);
  return '${_construct(words)} $plain';
}
