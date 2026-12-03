// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Goods IN-4: THE reader of what a number box holds (`readFormNumber`), as a table. Every expected value and every sentence is written out here, never read from the reader or the words file;
// the one second source is the app's own writer of a thousand, `groupDigits`.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/form_number_text.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart' show askedFor;
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/projects/project_schema.dart' as project;
import 'package:real_state/data/properties/board_filters.dart' show groupDigits;
import 'package:real_state/data/properties/property_schema.dart' as property;

const NumberBoxKind _whole = NumberBoxKind.whole;
const NumberBoxKind _money = NumberBoxKind.money;
const NumberBoxKind _measure = NumberBoxKind.measure;
const List<NumberBoxKind> _allThree = <NumberBoxKind>[_whole, _money, _measure];

// The marks, as code points: «,» U+002C, «٬» U+066C, «،» U+060C, a space U+0020, a no-break space U+00A0.
const String _arabicThousands = '٬';
const String _arabicComma = '،';
const String _nbsp = ' ';

void _reads(String text, NumberBoxKind kind, num value, {int decimals = 0}) {
  final FormNumberReading r = readFormNumber(text, kind);
  expect(r.problem, isNull, reason: '«$text» in a $kind box is a number');
  expect(r.value, value, reason: '«$text» in a $kind box');
  expect(r.decimals, decimals, reason: '«$text» decimals');
}

void _names(String text, NumberBoxKind kind, NumberTextProblem problem, {num? value}) {
  final FormNumberReading r = readFormNumber(text, kind);
  expect(r.problem, problem, reason: '«$text» in a $kind box');
  expect(r.value, value, reason: '«$text» in a $kind box: the value it carries');
}

void _neither(String text, NumberBoxKind kind) {
  final FormNumberReading r = readFormNumber(text, kind);
  expect(r.problem, isNull, reason: '«$text» in a $kind box is no number and names nothing: the shared check owns it');
  expect(r.value, isNull, reason: '«$text» in a $kind box');
}

void main() {
  group('T1 a text that is a number is READ, in every kind of box', () {
    // (text, value, decimals), each written for every one of the three kinds.
    final List<(String, num, int)> rows = <(String, num, int)>[
      ('4500', 4500, 0),
      ('4500.5', 4500.5, 1),
      ('4500.', 4500, 0),
      ('.5', 0.5, 1),
      ('10,000', 10000, 0),
      ('1,234,567', 1234567, 0),
      ('1,234,567.5', 1234567.5, 1),
      ('1,000.', 1000, 0),
      ('10 000', 10000, 0),
      ('10${_nbsp}000', 10000, 0),
      (' 4500 ', 4500, 0),
      ('٤٬٥٠٠', 4500, 0),
      ('4${_arabicThousands}500', 4500, 0),
      ('999,999,999,999', 999999999999, 0),
      ('12,345.75', 12345.75, 2),
      ('1٬234٬567', 1234567, 0),
      ('4500٫5', 4500.5, 1),
    ];
    for (final NumberBoxKind kind in _allThree) {
      for (final (String, num, int) row in rows) {
        // «4500.5», «4500٫5» and «12,345.75» are fractions in a whole-number box: the kind speaks (T5); the reader still gives the value.
        if (kind == _whole && row.$3 > 0) continue;
        test('«${row.$1}» is ${row.$2} in a $kind box', () => _reads(row.$1, kind, row.$2, decimals: row.$3));
      }
    }
    test('the empty text and a lone point are nothing, in every kind', () {
      for (final NumberBoxKind kind in _allThree) {
        _neither('', kind);
        _neither('   ', kind);
        _neither('.', kind);
      }
    });
  });

  group('T1b «،» (U+060C) is read where no three-decimal reading exists, and named in a measure box', () {
    test('«4،500» is 4500 in a whole box and in a money box, and a mark in a measure box', () {
      _reads('4${_arabicComma}500', _whole, 4500);
      _reads('4${_arabicComma}500', _money, 4500);
      _names('4${_arabicComma}500', _measure, NumberTextProblem.mark);
    });
    test('«4،5» is a mark in all three', () {
      for (final NumberBoxKind kind in _allThree) {
        _names('4${_arabicComma}5', kind, NumberTextProblem.mark);
      }
    });
    test('«،» after the point is a mark in all three', () {
      for (final NumberBoxKind kind in _allThree) {
        _names('1.5${_arabicComma}5', kind, NumberTextProblem.mark);
      }
    });
  });

  group('T2 a mark that is no clean grouping is a MARK, and never a number', () {
    final List<String> marks = <String>[
      '4,5', '4,50', '10,00', '10,0000', '1,2345', '1,5,0', ',5', '5,', '10,', ',', '1234,567', '1,234,56', '0,500', '0,035', '1.234,5', '1.000,000', '1.234,50', '4 5', '1,234 567',
      '1.2.3,4',
      // W2: a clean head with a mark after the point, so only the tail check can name them (M7).
      '1,234.5,6', '1,000.000,5', '10,000.5 0',
      // Each of the marks alone in the grouping's place, and a mix of two kinds.
      '4${_arabicThousands}5', '1,234${_arabicThousands}567', '1${_nbsp}234,567', '12,345,75', '٤،٥',
    ];
    for (final NumberBoxKind kind in _allThree) {
      for (final String text in marks) {
        test('«$text» is a mark in a $kind box', () => _names(text, kind, NumberTextProblem.mark));
      }
    }
    test('the lead of a grouping starts with 1-9 and has up to three digits', () {
      for (final NumberBoxKind kind in _allThree) {
        _reads('1,000', kind, 1000);
        _reads('999,000', kind, 999000);
        _names('0,000', kind, NumberTextProblem.mark);
        _names('1000,000', kind, NumberTextProblem.mark);
        _names('01,000', kind, NumberTextProblem.mark);
      }
    });
  });

  group('T3 a second point is a POINT; a second point after a mark is a mark', () {
    for (final NumberBoxKind kind in _allThree) {
      for (final String text in <String>['1.2.3', '1..5', '2.000.000', '١٫٢٫٣', '4500.5.']) {
        test('«$text» is a point in a $kind box', () => _names(text, kind, NumberTextProblem.point));
      }
    }
    test('«1,000.5.5» is a mark: the marks are checked first', () {
      for (final NumberBoxKind kind in _allThree) {
        _names('1,000.5.5', kind, NumberTextProblem.mark);
      }
    });
  });

  group('T4 what is no number and carries no mark is nothing', () {
    for (final NumberBoxKind kind in _allThree) {
      for (final String text in <String>['abc', '12a', '-5', '+5', '1e5', '10 ريال', '4,5a']) {
        test('«$text» is neither in a $kind box', () => _neither(text, kind));
      }
    }
  });

  group('T5 the kind speaks on a text that has a reading', () {
    test('whole: a digit after the point is a fraction, even when it is a zero; a bare point is not', () {
      _names('4500.5', _whole, NumberTextProblem.fraction, value: 4500.5);
      _names('4500.0', _whole, NumberTextProblem.fraction, value: 4500);
      _names('4.000', _whole, NumberTextProblem.fraction, value: 4);
      _names('10.000', _whole, NumberTextProblem.fraction, value: 10);
      _names('4,500.5', _whole, NumberTextProblem.fraction, value: 4500.5);
      _reads('4500.', _whole, 4500);
    });
    test('money: a third decimal, any digit, is thousandDot; two decimals are a price', () {
      _names('10.000', _money, NumberTextProblem.thousandDot, value: 10);
      _names('10.255', _money, NumberTextProblem.thousandDot, value: 10.255);
      _names('0.125', _money, NumberTextProblem.thousandDot, value: 0.125);
      _names('1,234.500', _money, NumberTextProblem.thousandDot, value: 1234.5);
      _reads('10.25', _money, 10.25, decimals: 2);
      _reads('4500.0', _money, 4500, decimals: 1);
      _reads('10.5', _money, 10.5, decimals: 1);
    });
    test('measure: «a.bc0» with a lead of one to three digits, no 0 first and no mark, is trailingZero', () {
      _names('2.500', _measure, NumberTextProblem.trailingZero, value: 2.5);
      _names('10.000', _measure, NumberTextProblem.trailingZero, value: 10);
      _names('1.250', _measure, NumberTextProblem.trailingZero, value: 1.25);
      _names('250.500', _measure, NumberTextProblem.trailingZero, value: 250.5);
      _names('٢٫٥٠٠', _measure, NumberTextProblem.trailingZero, value: 2.5);
    });
    test('measure: what is not that is read as written', () {
      _reads('0.500', _measure, 0.5, decimals: 3);
      _reads('1234.500', _measure, 1234.5, decimals: 3);
      _reads('1.125', _measure, 1.125, decimals: 3);
      _reads('1.50', _measure, 1.5, decimals: 2);
      _reads('1,234.500', _measure, 1234.5, decimals: 3);
      _reads('2.5', _measure, 2.5, decimals: 1);
      _reads('.500', _measure, 0.5, decimals: 3);
    });
  });

  group('T6 decimals', () {
    test('the digits after the point of a reading, 0 for a text with no reading', () {
      expect(readFormNumber('4500.0', _money).decimals, 1);
      expect(readFormNumber('4.000', _whole).decimals, 3);
      expect(readFormNumber('4500.', _whole).decimals, 0);
      expect(readFormNumber('1,234.56', _money).decimals, 2);
      expect(readFormNumber('4,5', _money).decimals, 0);
      expect(readFormNumber('abc', _money).decimals, 0);
    });
  });

  group('T7 the round trip with the app\'s own writer of a thousand', () {
    test('groupDigits(n) is read as n in a whole box and in a money box', () {
      for (final int n in <int>[1, 999, 1000, 12345, 1234567, 99999999999]) {
        expect(readFormNumber(groupDigits(n), _whole).value, n, reason: groupDigits(n));
        expect(readFormNumber(groupDigits(n), _money).value, n, reason: groupDigits(n));
        expect(readFormNumber(groupDigits(n), _measure).value, n, reason: groupDigits(n));
      }
    });
  });

  group('T8 the words: six sentences, each a literal', () {
    const String s1 = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
    const String s2 = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
    const String s3 = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
    const String s4 = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
    const String s5 = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
    const String s6 = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';

    test('bare', () {
      expect(numberBoxSentence(NumberTextProblem.mark, _money), s1);
      expect(numberBoxSentence(NumberTextProblem.mark, _measure), s1);
      expect(numberBoxSentence(NumberTextProblem.mark, _whole), s2);
      expect(numberBoxSentence(NumberTextProblem.point, _money), s3);
      expect(numberBoxSentence(NumberTextProblem.point, _measure), s3);
      expect(numberBoxSentence(NumberTextProblem.point, _whole), s4);
      expect(numberBoxSentence(NumberTextProblem.thousandDot, _money), s5);
      expect(numberBoxSentence(NumberTextProblem.trailingZero, _measure), s6);
    });
    test('with the label first, one colon and none of their own after it', () {
      expect(numberBoxSentence(NumberTextProblem.thousandDot, _money, label: 'مبلغ التأمين (الضمان)'), 'مبلغ التأمين (الضمان): $s5');
      expect(numberBoxSentence(NumberTextProblem.mark, _whole, label: 'ساعات التشغيل'), 'ساعات التشغيل: $s2');
      expect(numberBoxSentence(NumberTextProblem.point, _measure, label: 'الحمولة'), 'الحمولة: $s3');
      expect(numberBoxSentence(NumberTextProblem.trailingZero, _measure, label: 'الحمولة'), 'الحمولة: $s6');
    });
    test('fraction has no sentence here (IN-3 words it), and a problem a kind cannot have has none', () {
      for (final NumberBoxKind kind in _allThree) {
        expect(numberBoxSentence(NumberTextProblem.fraction, kind), isNull);
      }
      expect(numberBoxSentence(NumberTextProblem.thousandDot, _whole), isNull);
      expect(numberBoxSentence(NumberTextProblem.thousandDot, _measure), isNull);
      expect(numberBoxSentence(NumberTextProblem.trailingZero, _money), isNull);
      expect(numberBoxSentence(NumberTextProblem.trailingZero, _whole), isNull);
    });
    test('every body is at most 60 characters, has no final «.», and holds no Arabic-Indic digit and no ASCII comma', () {
      for (final String body in <String>[s1, s2, s3, s4, s5, s6]) {
        expect(body.length <= 60, isTrue, reason: '$body is ${body.length}');
        expect(body.endsWith('.'), isFalse, reason: body);
        expect(RegExp('[٠-٩,]').hasMatch(body), isFalse, reason: body);
      }
    });
  });

  group('T9 specNumberKind: the seven «ريال» questions are money, and the set is held', () {
    // The decimal questions whose unit is «ريال» in the three catalogues: written out, so a new one fails this test and asks its lane.
    const Set<String> riyalKeys = <String>{'rentDeposit', 'annualIncome', 'weekendPrice', 'holidayPrice', 'currentRent', 'deposit', 'solarMonthlyBill'};

    Iterable<SpecField> everyField() sync* {
      for (final ListingTypeSpec t in kListingTypes.values) {
        for (final ListingOfferType offer in t.offerTypes) {
          yield* askedFor(t, offer);
        }
      }
      for (final property.PropertyTypeSpec t in property.kPropertyTypes.values) {
        for (final property.PropertyOfferType offer in property.PropertyOfferType.values) {
          yield* property.fieldsFor(t, offer);
        }
      }
      for (final project.ProjectTypeSpec t in project.kProjectTypes.values) {
        for (final project.ProjectScope scope in project.ProjectScope.values) {
          yield* project.fieldsFor(t, scope);
        }
      }
    }

    test('the questions that are money are exactly the seven', () {
      final Set<String> found = <String>{
        for (final SpecField f in everyField())
          if (f.kind == SpecKind.decimal && f.unit == 'ريال') f.key,
      };
      expect(found, riyalKeys);
      for (final SpecField f in everyField()) {
        final NumberBoxKind? kind = specNumberKind(f);
        if (f.kind == SpecKind.integer) expect(kind, _whole, reason: f.key);
        if (f.kind == SpecKind.decimal) expect(kind, riyalKeys.contains(f.key) ? _money : _measure, reason: f.key);
        if (f.kind != SpecKind.integer && f.kind != SpecKind.decimal) expect(kind, isNull, reason: f.key);
      }
    });
    test('the unit decides, nothing else', () {
      expect(specNumberKind(const SpecField(key: 'a', label: 'أ', kind: SpecKind.decimal, unit: 'ريال')), _money);
      expect(specNumberKind(const SpecField(key: 'a', label: 'ريال', kind: SpecKind.decimal, unit: 'طن')), _measure);
      expect(specNumberKind(const SpecField(key: 'a', label: 'أ', kind: SpecKind.decimal)), _measure);
      expect(specNumberKind(const SpecField(key: 'a', label: 'أ', kind: SpecKind.integer, unit: 'ريال')), _whole);
    });
  });
}
