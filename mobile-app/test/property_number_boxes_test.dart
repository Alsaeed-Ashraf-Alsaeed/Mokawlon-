// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY FORM'S PURE NUMBER HELPERS (pwR5-PROPNUM-A + PROP-AR): `propertyBoxSentence`, `propertyBoxNumber`, `plainBoxNumber` (property_number_boxes.dart) and `propertyAnswerProblem` (property_schema.dart).
// They hold no sentence of their own: the words are the shared reader's (`numberBoxSentence`, form_number_text.dart; S1, S3 and S5 are the owner's), copied here so a change of a word shows.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/form_number_text.dart' show NumberBoxKind;
import 'package:real_state/data/properties/property_number_boxes.dart';
import 'package:real_state/data/properties/property_schema.dart';

const String _markMoney = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _thousandDot = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _trailingZero = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
const String _markWhole = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _pointWhole = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _wholeWords = 'أدخل رقمًا صحيحًا بلا كسور';

void main() {
  group('THE PURE PIECES', () {
    test('propertyBoxSentence and propertyBoxNumber: the reader\'s words, two places for an area, and a named text is no number', () {
      expect(propertyBoxSentence('4,5', NumberBoxKind.money, 'السعر'), 'السعر: $_markMoney');
      expect(propertyBoxSentence('10.255', NumberBoxKind.money, 'السعر'), 'السعر: $_thousandDot');
      expect(propertyBoxSentence('120.555', NumberBoxKind.measure, 'المساحة'), isNull, reason: 'a measure reads three places: only an area, which is two, names the third');
      expect(propertyBoxSentence('120.555', NumberBoxKind.measure, 'المساحة', twoPlaces: true), 'المساحة: $_thousandDot');
      expect(propertyBoxSentence('120.55', NumberBoxKind.measure, 'المساحة', twoPlaces: true), isNull);
      expect(propertyBoxSentence('', NumberBoxKind.money, 'السعر'), isNull);
      expect(propertyBoxNumber('٤٥٠٠٫٤٦', NumberBoxKind.money), 4500.46);
      expect(propertyBoxNumber('١٠٬٠٠٠', NumberBoxKind.money), 10000);
      expect(propertyBoxNumber('4,5', NumberBoxKind.money), isNull, reason: '«4,5» is no number: it was 45');
      expect(propertyBoxNumber('10.000', NumberBoxKind.money), isNull, reason: '«10.000» is ten or ten thousand: never 10');
      expect(propertyBoxNumber('120.555', NumberBoxKind.measure, twoPlaces: true), isNull);
      expect(propertyBoxNumber('120.555', NumberBoxKind.measure), 120.555);
      expect(plainBoxNumber(4500.46), '4500.46');
      expect(plainBoxNumber(120.5), '120.5');
      expect(plainBoxNumber(180), '180');
      expect(plainBoxNumber(180.0), '180');
    });

    test('propertyAnswerProblem: a kept text, a stored 3rd decimal of a «ريال» question and a fraction in a whole question are named; a clean number and a missing optional answer are not', () {
      const SpecField whole = SpecField(key: 'k', label: 'عدد', kind: SpecKind.integer, min: 0, max: 100);
      const SpecField money = SpecField(key: 'm', label: 'المبلغ', kind: SpecKind.decimal, unit: 'ريال', min: 0, max: 1000000);
      const SpecField measure = SpecField(key: 'n', label: 'الطول', kind: SpecKind.decimal, unit: 'م', min: 0, max: 1000);
      expect(propertyAnswerProblem(whole, 2.5), 'عدد: $_wholeWords');
      expect(propertyAnswerProblem(whole, 4.0), 'عدد: $_wholeWords', reason: '«4.000» typed is a thousand written with a dot, never 4');
      expect(propertyAnswerProblem(whole, '2.5'), 'عدد: $_wholeWords');
      expect(propertyAnswerProblem(whole, '4,5'), 'عدد: $_markWhole');
      expect(propertyAnswerProblem(whole, '1.2.3'), 'عدد: $_pointWhole');
      expect(propertyAnswerProblem(whole, 2), isNull);
      expect(propertyAnswerProblem(whole, '45.'), isNull, reason: 'a bare point is whole');
      expect(propertyAnswerProblem(money, '10.000'), 'المبلغ: $_thousandDot');
      expect(propertyAnswerProblem(money, 10.125), 'المبلغ: $_thousandDot');
      expect(propertyAnswerProblem(money, '4,5'), 'المبلغ: $_markMoney');
      expect(propertyAnswerProblem(money, 4500.5), isNull);
      expect(propertyAnswerProblem(measure, '2.500'), 'الطول: $_trailingZero');
      expect(propertyAnswerProblem(measure, 2.5), isNull);
      expect(propertyAnswerProblem(measure, 'abc'), 'الطول: أدخل رقمًا صحيحًا', reason: 'a text that is no number keeps the shared sentence');
      expect(propertyAnswerProblem(whole, null), isNull);
    });
  });
}
