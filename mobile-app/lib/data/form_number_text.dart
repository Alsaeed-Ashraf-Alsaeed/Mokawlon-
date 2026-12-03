// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'catalogue/spec_field.dart' show SpecField, SpecKind;

/// What a number box is asked for, which decides what a text with a separator in it means (goods IN-4).
///
/// * [whole]: a whole number: an integer question; the count and the lowest order of a counted unit.
/// * [money]: an amount in riyals, two decimals at most: the goods price and every decimal question whose unit is «ريال» ([specNumberKind]).
/// * [measure]: any other decimal, three decimals at most: a measured quantity, every other decimal question.
enum NumberBoxKind { whole, money, measure }

/// Why a text cannot be read as the number it looks like, or what it must be asked about.
///
/// * [mark]: a thousands mark, a comma or a space that is not a clean grouping («4,5», «10,00», «1.234,5», «0,035», «10,»), or «،» in a [NumberBoxKind.measure] box.
/// * [point]: a second point («1.2.3», «2.000.000»).
/// * [fraction]: a whole-number box that holds a digit after its point («4500.0», «4.000», «4500.5»): a seller who writes thousands with a dot means thousands (R54). The box's own sentence for it
///   is IN-3's, not one of [numberBoxSentence]'s.
/// * [thousandDot]: a money box that holds a third decimal or more («10.000», «10.255»): never a price, and either ten or ten thousand.
/// * [trailingZero]: a measure box that holds «a.bc0», one to three digits, a point, three decimals the last one 0 («2.500», «10.000», «1.250»): a decimal a seller who writes thousands with a dot means as thousands.
enum NumberTextProblem { mark, point, fraction, thousandDot, trailingZero }

/// What [readFormNumber] makes of a text: its [value] (null when it is not a number, or is a [NumberTextProblem.mark] or [NumberTextProblem.point], which are not numbers), the [problem] with it (null when
/// the text is a number that needs no word), and how many digits it has after its point ([decimals]; 0 when the text has no reading).
typedef FormNumberReading = ({num? value, NumberTextProblem? problem, int decimals});

// The marks, written as code points because «٫» and «٬» are one stroke apart and a mutant hides there: U+002C the comma, U+066C the Arabic thousands mark, U+060C the Arabic comma, U+066B the
// Arabic decimal mark (a POINT, not a mark), and any whitespace (a space, a no-break space, a thin space: one kind of mark).
const String _arabicComma = '،';
final RegExp _markChar = RegExp(r'[,٬،\s]');
final RegExp _numberChars = RegExp(r'^[0-9.,٬،\s]*$');
final RegExp _firstGroup = RegExp(r'^[1-9][0-9]{0,2}$');
final RegExp _otherGroup = RegExp(r'^[0-9]{3}$');

/// Whether [tail] (empty, or a point and what follows it) holds another point.
bool _hasSecondPoint(String tail) => tail.length > 1 && tail.indexOf('.', 1) >= 0;

/// [text] with the digits of every script (Arabic-Indic U+0660-0669, Persian and Urdu U+06F0-06F9) as 0-9 and the Arabic decimal mark U+066B as «.». Nothing else is touched: the marks stay.
String asciiNumber(String text) {
  final StringBuffer out = StringBuffer();
  for (final int rune in text.runes) {
    if (rune >= 0x0660 && rune <= 0x0669) {
      out.writeCharCode(0x30 + rune - 0x0660);
    } else if (rune >= 0x06F0 && rune <= 0x06F9) {
      out.writeCharCode(0x30 + rune - 0x06F0);
    } else if (rune == 0x066B) {
      out.write('.');
    } else {
      out.writeCharCode(rune);
    }
  }
  return out.toString();
}

/// THE reader of what a number box holds, so that the box, its answer, the box's sentence and the form's gate cannot disagree (goods IN-4). Pure.
///
/// A text with no mark in it is read as it is, a number or not: one point at most ([NumberTextProblem.point] otherwise). A text with a mark in it (a comma, U+066C, a space, and U+060C where
/// [kind] is not [NumberBoxKind.measure]) is READ only when the marks are a clean grouping, the way the app writes a thousand («1,000», `groupDigits`): a first group of one to three digits that does not
/// start with 0, then groups of exactly three digits, ONE kind of mark throughout, then an optional «.» and digits («10,000», «1,234,567.5», «4 500»). Anything else with a mark in it is
/// [NumberTextProblem.mark], never a number: the comma is not read as a decimal point («4,50» would be 4.5 and «4,500» 4500), and the marks a seller meant to group with are not guessed at.
/// What a mark leaves out is a value that is out by ×10, ×100 or ×1000.
///
/// Then the kind speaks, on a text that has a reading: [NumberTextProblem.fraction], [NumberTextProblem.thousandDot], [NumberTextProblem.trailingZero]. The [FormNumberReading.value] is still given for
/// those three (10.0 for «10.000»), so a caller that only wants a number has one; a caller that sends it must not send it when there is a problem.
FormNumberReading readFormNumber(String text, NumberBoxKind kind) {
  const FormNumberReading none = (value: null, problem: null, decimals: 0);
  final String t = asciiNumber(text).trim();
  if (t.isEmpty || t == '.' || !_numberChars.hasMatch(t)) return none;

  final int dot = t.indexOf('.');
  final String head = dot < 0 ? t : t.substring(0, dot);
  final String tail = dot < 0 ? '' : t.substring(dot);
  final bool marked = _markChar.hasMatch(t);

  String digits;
  if (marked) {
    // A mark after the point, a second point after a mark, and a head with no mark of its own are all «a mark that is not a grouping».
    if (_markChar.hasMatch(tail) || _hasSecondPoint(tail)) return (value: null, problem: NumberTextProblem.mark, decimals: 0);
    final String grouped = head.replaceAll(RegExp(r'\s'), ' ');
    final Set<String> kinds = <String>{for (final int rune in grouped.runes) if (rune < 0x30 || rune > 0x39) String.fromCharCode(rune)};
    if (kinds.length != 1) return (value: null, problem: NumberTextProblem.mark, decimals: 0);
    final String mark = kinds.single;
    if (mark == _arabicComma && kind == NumberBoxKind.measure) return (value: null, problem: NumberTextProblem.mark, decimals: 0);
    final List<String> groups = grouped.split(mark);
    if (groups.length < 2 || !_firstGroup.hasMatch(groups.first) || groups.skip(1).any((String g) => !_otherGroup.hasMatch(g))) {
      return (value: null, problem: NumberTextProblem.mark, decimals: 0);
    }
    digits = '${groups.join()}$tail';
  } else {
    if (_hasSecondPoint(tail)) return (value: null, problem: NumberTextProblem.point, decimals: 0);
    digits = t;
  }

  // A bare trailing point is the whole number («4500.», R54), and a leading one is a zero («.5»).
  if (digits.endsWith('.')) digits = digits.substring(0, digits.length - 1);
  if (digits.startsWith('.')) digits = '0$digits';
  final num? value = num.tryParse(digits);
  if (value == null) return none;
  final int decimals = tail.isEmpty ? 0 : tail.length - 1;

  NumberTextProblem? problem;
  switch (kind) {
    case NumberBoxKind.whole:
      if (decimals > 0) problem = NumberTextProblem.fraction;
    case NumberBoxKind.money:
      if (decimals >= 3) problem = NumberTextProblem.thousandDot;
    case NumberBoxKind.measure:
      // «a.bc0» with no mark in the text: a mark shows that the point is a decimal («1,234.500»), and a lead of four digits or one that starts with 0 is not a thousands lead.
      if (!marked && decimals == 3 && tail.endsWith('0') && _firstGroup.hasMatch(head)) problem = NumberTextProblem.trailingZero;
  }
  return (value: value, problem: problem, decimals: decimals);
}

/// What kind of number box [field] is, or null for a question that is not a number: an integer question is [NumberBoxKind.whole], a decimal question whose unit is «ريال» is [NumberBoxKind.money]
/// (goods `rentDeposit`, property `annualIncome` `weekendPrice` `holidayPrice` `currentRent` `deposit`, project `solarMonthlyBill`: money is money in every form), any other decimal question is
/// [NumberBoxKind.measure].
NumberBoxKind? specNumberKind(SpecField field) => switch (field.kind) {
      SpecKind.integer => NumberBoxKind.whole,
      SpecKind.decimal => field.unit == 'ريال' ? NumberBoxKind.money : NumberBoxKind.measure,
      _ => null,
    };

/// The sentence for [problem] in a box of [kind], one line under the box and the same words at every site (the box, the goods spec gate, the goods step-3 gate): «{label}: » first for a question of the
/// catalogue, bare for a goods step-3 box whose frame carries its label. One notation in every example (4.5 for a fraction and 4500 for thousands), a space never called «الفاصلة», no punctuation
/// after a number (the right-to-left line breaks oddly there), no final «.». Null for [NumberTextProblem.fraction] (IN-3's own sentences, which the unit or the label builds) and for a problem the
/// kind cannot have.
String? numberBoxSentence(NumberTextProblem problem, NumberBoxKind kind, {String? label}) {
  final String? body = switch ((problem, kind)) {
    (NumberTextProblem.mark, NumberBoxKind.whole) => 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500',
    (NumberTextProblem.mark, _) => 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة',
    (NumberTextProblem.point, NumberBoxKind.whole) => 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500',
    (NumberTextProblem.point, _) => 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف',
    (NumberTextProblem.thousandDot, NumberBoxKind.money) => 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف',
    (NumberTextProblem.trailingZero, NumberBoxKind.measure) => 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف',
    _ => null,
  };
  if (body == null) return null;
  return label == null ? body : '$label: $body';
}
