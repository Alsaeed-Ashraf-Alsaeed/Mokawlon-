// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What an AMOUNT box of riyals holds, and what the sheet that owns it may do with it (offrw MONEY, 4 Dec 2026; the owner, first-hand, 4 Dec:
// «1-a»: every money field keeps what it cannot read, shows its message, and does not send, never a guess). A box that cannot read its text keeps
// it as typed, names it under itself, and refuses the send: «4,5» was 45, «10.5» was 105, «4500.50» was 450,050 and a pasted «10.000» was ten
// thousand or ten, in the box and in the offer, and nothing said so.
//
// This file is PURE (no Flutter) and is the one place an amount box's text is read. The reading itself is goods' (`readFormNumber`, IN-4, one
// reader for every number box); what is added here is what goods' reader leaves to its caller: the invisible marks a pasted price carries (the
// bidi controls the platform's own currency format puts at both ends), the unit word a person copies with the number, the range, and the three
// answers a sheet needs besides a number (the text is empty, it is named, it is not a number at all).
//
// NO `int.parse` and NO `toInt` on a box's text anywhere: no key limit exists (a box never refuses a key, never drops what it was given), so a text
// can be a hundred thousand digits long, and a number type would throw or answer with one nobody typed. The grouping and the range are decided on
// the DIGIT STRING.
import 'form_number_text.dart' show FormNumberReading, NumberBoxKind, NumberTextProblem, asciiNumber, readFormNumber;

/// What an amount box holds.
enum AmountBoxState {
  /// Nothing, or only invisible marks: the box is blank.
  empty,

  /// A number the box can send ([AmountBoxReading.value]).
  readable,

  /// A text that is a number written two ways («4,5», «10.5», «4500.50», «10.000», «1.000.000», a lone point): kept as typed, never sent.
  named,

  /// A text that is no number at all (letters, a unit word alone, any character a number is not written with): kept as typed, never sent.
  notNumber,

  /// A number the sheet's range does not take: kept as typed, never sent.
  overRange,
}

/// The answer [readAmountBox] gives: the state, and the number only where the state is [AmountBoxState.readable].
typedef AmountBoxReading = ({AmountBoxState state, num? value});

/// What [readAmountBoxWhy] gives: the same two, and goods' own problem for a text that is [AmountBoxState.named] (null for every other state, and for a lone point,
/// which no problem names).
typedef AmountBoxFinding = ({AmountBoxState state, num? value, NumberTextProblem? problem});

/// Whether the box holds something it cannot send as the number the person meant: the sheet refuses by name while any box it draws does.
bool amountBoxHoldsProblem(AmountBoxState state) =>
    state == AmountBoxState.named || state == AmountBoxState.notNumber || state == AmountBoxState.overRange;

/// The number a box gives the sheet: its own where it is [AmountBoxState.readable], 0 for a blank one, and 0 for one that holds a problem (the sheet
/// has refused the send by name before any number is used, and a draft keeps the text, not this 0).
num amountBoxValueOf(AmountBoxReading reading) => reading.state == AmountBoxState.readable ? reading.value! : 0;

/// «اكتب المبلغ بالريال الكامل بلا كسور مثل 4500»: a whole-riyal box that holds a text written two ways (a fraction, a mark that is no clean grouping,
/// a second point, a lone point). The owner's words, 4 Dec 2026 (the sentence table, row 1); one sentence for all four on purpose.
const String kAmountWholeRiyalSentence = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';

/// «اكتب المبلغ بالأرقام فقط»: a text that is no number at all (what a refused paste used to be: nothing said). The owner's words, 4 Dec 2026
/// (row 2); the milestone box says the same.
const String kAmountNotNumberSentence = 'اكتب المبلغ بالأرقام فقط';

/// «اكتب مبلغًا من 0 إلى 100,000,000 ريال»: the range where 0 is valid (an offer's total at the first send, a part of an offer). The words the milestone
/// sheet already ships (`kMilestoneFieldMessages['bad_amount']`, row 3).
const String kAmountRangeFromZeroSentence = 'اكتب مبلغًا من 0 إلى 100,000,000 ريال';

/// «اكتب مبلغًا من 1 إلى 100,000,000 ريال»: the range where 0 is refused (the price «حدد السعر» sets, a stage's price). The owner's words, 4 Dec 2026 (row 4).
const String kAmountRangeFromOneSentence = 'اكتب مبلغًا من 1 إلى 100,000,000 ريال';

/// The one sentence for [state] (null where there is none to say: blank or readable). [zeroValid] says which range the box is held to.
String? amountBoxSentence(AmountBoxState state, {required bool zeroValid}) => switch (state) {
      AmountBoxState.named => kAmountWholeRiyalSentence,
      AmountBoxState.notNumber => kAmountNotNumberSentence,
      AmountBoxState.overRange => zeroValid ? kAmountRangeFromZeroSentence : kAmountRangeFromOneSentence,
      AmountBoxState.empty || AmountBoxState.readable => null,
    };

/// The words a price is copied with, skipped when a pasted text has one at an end and a number beside it: «ريال», «ر.س.» (the platform's own
/// currency format ends with the dot), «ر.س», «﷼» (U+FDFC), «SAR», «SR» (Latin ones in any case). A text that is the word alone is no number.
const List<String> kAmountUnitWords = <String>['ريال', 'ر.س.', 'ر.س', '\uFDFC', 'SAR', 'SR'];

/// Whether [rune] is a bidirectional control: a right-to-left mark at both ends of a copied price, and its kin. Invisible, so never a number.
bool _isBidiControl(int rune) =>
    rune == 0x200E ||
    rune == 0x200F ||
    rune == 0x061C ||
    (rune >= 0x202A && rune <= 0x202E) ||
    (rune >= 0x2066 && rune <= 0x2069);

/// [text] without its bidirectional controls (U+200E, U+200F, U+061C, U+202A-U+202E, U+2066-U+2069).
String stripBidi(String text) {
  final StringBuffer out = StringBuffer();
  for (final int rune in text.runes) {
    if (!_isBidiControl(rune)) out.writeCharCode(rune);
  }
  return out.toString();
}

/// Whether [rune] is a digit of any script a box reads: 0-9, Arabic-Indic U+0660-0669, Persian and Urdu U+06F0-06F9.
bool isAmountDigit(int rune) => (rune >= 0x30 && rune <= 0x39) || (rune >= 0x0660 && rune <= 0x0669) || (rune >= 0x06F0 && rune <= 0x06F9);

/// Whether [text] holds a direction OVERRIDE (U+202D, U+202E): it makes the box draw every letter after it in the order it forces (a «4500» pasted after a
/// U+202E draws «0054»), no keyboard types one and no copied price carries one, so a text holding one is not a number (offrw AMOUNT-BIDI-DRAW, 9 Dec 2026).
bool holdsDirectionOverride(String text) => text.runes.any((int r) => r == 0x202D || r == 0x202E);

/// Whether [rune] is a direction EMBEDDING or ISOLATE, an override, or the end of one (U+202A-U+202E, U+2066-U+2069): invisible, and each changes where the
/// characters around it are drawn.
bool _isDirectionControl(int rune) => (rune >= 0x202A && rune <= 0x202E) || (rune >= 0x2066 && rune <= 0x2069);

/// Whether [rune] is drawn right to left by its own nature: a Hebrew or Arabic letter (the unit words «ريال», «ر.س», «﷼»), and the right-to-left and Arabic
/// letter marks (U+200F, U+061C).
bool _isStrongRightToLeft(int rune) =>
    rune == 0x200F ||
    (rune >= 0x0590 && rune <= 0x08FF) ||
    (rune >= 0xFB1D && rune <= 0xFDFF) ||
    (rune >= 0xFE70 && rune <= 0xFEFE) ||
    (rune >= 0x10800 && rune <= 0x10FFF) ||
    (rune >= 0x1E800 && rune <= 0x1EFFF);

/// Whether [rune] is drawn left to right by its own nature: a Latin letter («SAR», «SR») and the left-to-right mark (U+200E).
bool _isStrongLeftToRight(int rune) => rune == 0x200E || (rune >= 0x41 && rune <= 0x5A) || (rune >= 0x61 && rune <= 0x7A) || (rune >= 0xC0 && rune <= 0x24F);

/// Whether [rune] ends a line where it stands (a line feed, a line tab, a form feed, a carriage return, U+0085, U+2028, U+2029): a box of one line does
/// not draw what comes after it.
bool _breaksTheLine(int rune) => rune == 0x0A || rune == 0x0B || rune == 0x0C || rune == 0x0D || rune == 0x85 || rune == 0x2028 || rune == 0x2029;

/// Whether [rune] may stand between the digits of a number the reader takes: a point («.», «٫») or a mark («,», «٬», «،», any whitespace).
bool _isPointOrMark(int rune) => rune == 0x2E || rune == 0x066B || rune == 0x2C || rune == 0x066C || rune == 0x060C || RegExp(r'\s').hasMatch(String.fromCharCode(rune));

/// Whether a mark [rune] between two numbers drawn right to left lets them be drawn as two («4 500» after «ريال» draws «500 4»): every whitespace but the
/// two no-break spaces (U+00A0, U+202F), which a number holds together the way a comma does, the tab (U+0009: drawn at the box's own direction, so the
/// two numbers keep their places) and the zero-width no-break space (U+FEFF: not drawn, the two are one number).
bool _splitsTwoNumbers(int rune) =>
    rune != 0x2E &&
    rune != 0x066B &&
    rune != 0x2C &&
    rune != 0x066C &&
    rune != 0x060C &&
    rune != 0xA0 &&
    rune != 0x202F &&
    rune != 0x09 &&
    rune != 0xFEFF;

/// Whether a box that writes LEFT TO RIGHT on one line (every amount box, and the days box) may DRAW other digits than it holds and reads, or the same in
/// another order: «ريال 4 500» is read 4500 and drawn «500 4 ريال», «4 500» after a right-to-left mark (U+200F) is drawn «500 4», «٤ ٥٠٠» is drawn «٥٠٠ ٤»,
/// and «4» then a form feed then «500» shows only «4» (offrw AMOUNT-BIDI-DRAW, 9 Dec 2026, from the B2 review's N1). A text it answers true for is never
/// sent as a number: the person would see one number and send another. A direction override ([holdsDirectionOverride]) is refused before this is asked.
///
/// It answers true when any of these holds; each is held by the drawing test (test/amount_box_bidi_draw_test.dart), which draws every text in the boxes'
/// own field and reads the digits' places on the screen:
/// * a line or paragraph break comes before the last digit ([_breaksTheLine]): the box draws one line, and what follows the break is not on it;
/// * between the first digit and the last there is something that is neither a digit nor a point nor a mark (an invisible mark between two groups,
///   U+200F in «12 345 678» before its «345», moves the groups after it);
/// * the number mixes Arabic-Indic digits (٠-٩) with others;
/// * a mark that splits two numbers (a space of any width; [_splitsTwoNumbers]) stands between two digits, AND the digits are
///   drawn right to left: Arabic-Indic digits, or the last letter or mark before the first digit is a right-to-left one (an Arabic word, U+200F, U+061C),
///   or the text holds a direction embedding or isolate anywhere (its effect on the digits depends on what it encloses, so it is not guessed at).
/// A comma, «٬», «،», a point, a no-break space, a tab and U+FEFF keep a number whole, so «ريال 4,500» and the platform's own «4,500 ر.س.» between
/// two U+200F are drawn as they are read; so is «4 500» with nothing right to left before it, and «4 500 ريال» (the word after the number does not
/// move it).
bool amountTextDrawnOtherThanRead(String text) {
  final List<int> runes = text.runes.toList();
  final int first = runes.indexWhere(isAmountDigit);
  if (first < 0) return false;
  final int last = runes.lastIndexWhere(isAmountDigit);
  for (int i = 0; i < last; i++) {
    if (_breaksTheLine(runes[i])) return true;
  }
  bool arabicIndic = false;
  bool otherDigits = false;
  bool splits = false;
  for (int i = first; i <= last; i++) {
    final int rune = runes[i];
    if (rune >= 0x0660 && rune <= 0x0669) {
      arabicIndic = true;
    } else if (isAmountDigit(rune)) {
      otherDigits = true;
    } else if (_isPointOrMark(rune)) {
      if (_splitsTwoNumbers(rune)) splits = true;
    } else {
      return true;
    }
  }
  if (arabicIndic && otherDigits) return true;
  if (!splits) return false;
  if (arabicIndic || runes.any(_isDirectionControl)) return true;
  bool rightToLeft = false;
  for (int i = 0; i < first; i++) {
    if (_isStrongRightToLeft(runes[i])) {
      rightToLeft = true;
    } else if (_isStrongLeftToRight(runes[i])) {
      rightToLeft = false;
    }
  }
  return rightToLeft;
}

/// The digits of [text] as 0-9, everything else dropped: a STRING, never a number.
String amountDigits(String text) {
  final StringBuffer out = StringBuffer();
  for (final int rune in asciiNumber(text).runes) {
    if (rune >= 0x30 && rune <= 0x39) out.writeCharCode(rune);
  }
  return out.toString();
}

/// What is left of [text] when its digits (of any script) are taken out: the marks, in order.
String amountNonDigits(String text) {
  final StringBuffer out = StringBuffer();
  for (final int rune in text.runes) {
    if (!isAmountDigit(rune)) out.writeCharCode(rune);
  }
  return out.toString();
}

/// The grouping the app writes, «1,234,567», done on the digit string: any length, no number type. [digits] is 0-9 only.
String groupAmountDigits(String digits) {
  final StringBuffer out = StringBuffer();
  for (int i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) out.write(',');
    out.write(digits[i]);
  }
  return out.toString();
}

/// Whether a digit string may be written grouped: it has a digit, and it does not start with 0 unless it is «0» itself. A string that starts with
/// 0 is never regrouped, because grouping it would drop zeros the person did not delete: «1,000» with its «1» deleted is «,000», and the next
/// «2» must make «2,000», never «20».
bool regroupableAmountDigits(String digits) => digits.isNotEmpty && (digits == '0' || !digits.startsWith('0'));

/// Whether [text] is exactly what the box writes for its own digits: blank, or those digits grouped («38,000»). No point, no other mark, no digit of
/// another script, no zero in front.
bool isCanonicalAmountText(String text) {
  if (text.isEmpty) return true;
  final String digits = amountDigits(text);
  return regroupableAmountDigits(digits) && text == groupAmountDigits(digits);
}

/// [text] with one unit word taken off an end, and whether there was one. The word is matched at the very end of the text (after the bidi
/// controls were taken out and the text trimmed), Latin ones in any case, the longest word first so «ر.س.» is not left with its dot.
({String rest, bool hadUnit}) _withoutUnit(String text) {
  final List<String> words = List<String>.of(kAmountUnitWords)..sort((String a, String b) => b.length.compareTo(a.length));
  for (final String word in words) {
    final String upper = word.toUpperCase();
    if (text.length >= word.length && text.substring(0, word.length).toUpperCase() == upper) {
      return (rest: text.substring(word.length).trim(), hadUnit: true);
    }
    if (text.length >= word.length && text.substring(text.length - word.length).toUpperCase() == upper) {
      return (rest: text.substring(0, text.length - word.length).trim(), hadUnit: true);
    }
  }
  return (rest: text, hadUnit: false);
}

/// Whether the number written in [folded] (a clean reading: digits, marks, at most one point, 0-9 only) is above [max], decided on its digit string
/// with the zeros in front taken off. A number of any length is compared the same way; a fraction above [max] exactly is above it.
bool _beyondMax(String folded, num max) {
  final int dot = folded.indexOf('.');
  final String head = dot < 0 ? folded : folded.substring(0, dot);
  final String tail = dot < 0 ? '' : folded.substring(dot + 1);
  final String whole = amountDigits(head).replaceFirst(RegExp(r'^0+'), '');
  final String top = max.truncate().toString();
  if (whole.length != top.length) return whole.length > top.length;
  final int order = whole.compareTo(top);
  if (order != 0) return order > 0;
  return tail.contains(RegExp('[1-9]'));
}

/// Reads what an amount box holds: its state, and its number where it has one.
///
/// In this order: the bidi controls are taken out and the text trimmed; nothing left is [AmountBoxState.empty]. A text holding a direction override
/// ([holdsDirectionOverride]) is [AmountBoxState.notNumber]. One unit word at an end is skipped, and a unit word alone is [AmountBoxState.notNumber]. A
/// lone point is [AmountBoxState.named]. Then goods' reader says: a problem of its own («4,5», «1.2.3», a digit after the point in a [NumberBoxKind.whole]
/// box, a third decimal in a [NumberBoxKind.money] one) is [AmountBoxState.named]; no reading at all is [AmountBoxState.notNumber]. A number the box would
/// draw in another order than it reads it ([amountTextDrawnOtherThanRead], «ريال 4 500») is [AmountBoxState.named] with goods' «a mark that is not a
/// grouping» ([NumberTextProblem.mark]); a number is [AmountBoxState.overRange] when it is above [max] and [AmountBoxState.readable] otherwise. The
/// number is taken ONLY when the reader reports no problem: a reader's value is also given for «10.000» (ten), and sending it is the ÷1000.
AmountBoxReading readAmountBox(String text, NumberBoxKind kind, {required num max}) {
  final AmountBoxFinding found = readAmountBoxWhy(text, kind, max: max);
  return (state: found.state, value: found.value);
}

/// [readAmountBox] with the reason a text is [AmountBoxState.named]: goods' problem for it, for a box (the milestone sheet's) that says WHICH way the text is
/// written two ways. It is the one reading: [readAmountBox] is this with the problem dropped, so the state and the number can never differ between them.
AmountBoxFinding readAmountBoxWhy(String text, NumberBoxKind kind, {required num max}) {
  final String clean = stripBidi(text).trim();
  if (clean.isEmpty) return (state: AmountBoxState.empty, value: null, problem: null);
  if (holdsDirectionOverride(text)) return (state: AmountBoxState.notNumber, value: null, problem: null);
  final ({String rest, bool hadUnit}) split = _withoutUnit(clean);
  if (split.hadUnit && split.rest.isEmpty) return (state: AmountBoxState.notNumber, value: null, problem: null);
  final String folded = asciiNumber(split.rest).trim();
  if (folded == '.') return (state: AmountBoxState.named, value: null, problem: null);
  final FormNumberReading reading = readFormNumber(split.rest, kind);
  if (reading.problem != null) return (state: AmountBoxState.named, value: null, problem: reading.problem);
  final num? value = reading.value;
  if (value == null) return (state: AmountBoxState.notNumber, value: null, problem: null);
  if (amountTextDrawnOtherThanRead(text)) return (state: AmountBoxState.named, value: null, problem: NumberTextProblem.mark);
  if (_beyondMax(folded, max)) return (state: AmountBoxState.overRange, value: null, problem: null);
  return (state: AmountBoxState.readable, value: value, problem: null);
}
