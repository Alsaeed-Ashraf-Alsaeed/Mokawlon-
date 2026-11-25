// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// An amount of riyals in words (offrw B2, LD-2): the confirm before a «سعر جديد» says «38,000 ريال» AND «ثمانية وثلاثون ألف
// ريال», so a mistyped zero is read as a sentence. Every expected sentence is written out here, never taken from the code.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/arabic_amount_words.dart';

void main() {
  test('THE AMOUNTS A QUOTE IS MADE OF read as a cheque writes them', () {
    final Map<num, String> expected = <num, String>{
      38000: 'ثمانية وثلاثون ألف ريال',
      1250000: 'مليون ومئتان وخمسون ألف ريال',
      40000: 'أربعون ألف ريال',
      380000: 'ثلاثمئة وثمانون ألف ريال',
      3000: 'ثلاثة آلاف ريال',
      10000: 'عشرة آلاف ريال',
      11000: 'أحد عشر ألف ريال',
      12500: 'اثنا عشر ألف وخمسمئة ريال',
      100000000: 'مئة مليون ريال',
      2500000: 'مليونان وخمسمئة ألف ريال',
    };
    for (final MapEntry<num, String> e in expected.entries) {
      expect(riyalsInWords(e.key), e.value, reason: '${e.key}');
    }
  });

  test('SMALL AMOUNTS: one and two have their own words, three to ten the plural, the rest the plain noun', () {
    final Map<num, String> expected = <num, String>{
      0: 'صفر ريال',
      1: 'ريال واحد',
      2: 'ريالان',
      3: 'ثلاثة ريالات',
      10: 'عشرة ريالات',
      11: 'أحد عشر ريال',
      21: 'واحد وعشرون ريال',
      99: 'تسعة وتسعون ريال',
      100: 'مئة ريال',
      200: 'مئتا ريال',
      1000: 'ألف ريال',
      2000: 'ألفا ريال',
      2000000: 'مليونا ريال',
    };
    for (final MapEntry<num, String> e in expected.entries) {
      expect(riyalsInWords(e.key), e.value, reason: '${e.key}');
    }
  });

  // B-L-5 (the review): the dual takes its construct form — loses its «ن» — wherever it is followed by what it counts or by a scale
  // word: «مئتا ألف ريال», not «مئتان ألف ريال»; «ألفا» and «مليونا» before a noun. (The units' «اثنان» is not touched: «ريالان» is the
// noun's own dual, a grammar call for the owner; 202 riyals reads as it did.)
  test('THE DUAL IS IN THE CONSTRUCT before a noun or a scale word: «مئتا ألف ريال», «مئتا مليون ريال», «ألفا ريال», «مليونا ريال»', () {
    final Map<num, String> expected = <num, String>{
      2000: 'ألفا ريال',
      200000: 'مئتا ألف ريال',
      2000000: 'مليونا ريال',
      200000000: 'مئتا مليون ريال',
      // A dual that ends a number and is followed by what it counts, or sits just before a scale word inside it.
      2200000: 'مليونان ومئتا ألف ريال',
      2002000: 'مليونان وألفا ريال',
      500200: 'خمسمئة ألف ومئتا ريال',
      200200000: 'مئتا مليون ومئتا ألف ريال',
      // A dual that is NOT before a noun or a scale word keeps its «ن»: it stands alone, or a «و» follows it.
      2500000: 'مليونان وخمسمئة ألف ريال',
      200500: 'مئتا ألف وخمسمئة ريال',
      2: 'ريالان',
    };
    for (final MapEntry<num, String> e in expected.entries) {
      expect(riyalsInWords(e.key), e.value, reason: '${e.key}');
    }
    expect(arabicNumberWords(200000), 'مئتا ألف', reason: 'the number alone: the scale word follows the hundreds');
    expect(arabicNumberWords(200), 'مئتان', reason: 'nothing follows: the dual stands');
    expect(arabicNumberWords(2000), 'ألفان');
  });

  test('HALALAS follow after «و»; an amount of halalas alone says only them', () {
    expect(riyalsInWords(1000.50), 'ألف ريال وخمسون هللة');
    expect(riyalsInWords(38000.01), 'ثمانية وثلاثون ألف ريال وهللة واحدة');
    expect(riyalsInWords(5.02), 'خمسة ريالات وهللتان');
    expect(riyalsInWords(7.05), 'سبعة ريالات وخمس هللات', reason: 'a halala is feminine: «خمس», where a riyal takes «خمسة»');
    expect(riyalsInWords(3.10), 'ثلاثة ريالات وعشر هللات');
    expect(riyalsInWords(3.11), 'ثلاثة ريالات وأحد عشر هللة');
    expect(riyalsInWords(0.75), 'خمسة وسبعون هللة');
  });

  test('THE WORDS DIFFER WHERE THE FIGURES DO: a mistyped zero reads as a different sentence', () {
    expect(riyalsInWords(38000), isNot(riyalsInWords(380000)));
    expect(riyalsInWords(380000), contains('ثلاثمئة'));
  });

  test('arabicNumberWords is exact on the group boundaries', () {
    expect(arabicNumberWords(999), 'تسعمئة وتسعة وتسعون');
    expect(arabicNumberWords(1000), 'ألف');
    expect(arabicNumberWords(1001), 'ألف وواحد');
    expect(arabicNumberWords(999999999), 'تسعمئة وتسعة وتسعون مليون وتسعمئة وتسعة وتسعون ألف وتسعمئة وتسعة وتسعون');
    expect(arabicNumberWords(0), 'صفر');
  });
}
