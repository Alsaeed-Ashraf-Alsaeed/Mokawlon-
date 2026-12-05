// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The formatter of a box of WHOLE riyals (offrw MONEY B1a, 4 Dec 2026; the owner, first-hand, 4 Dec: «1-a»): the offer's total, a part, a milestone's
// price and «حدد السعر». The old one (`GroupedDigitsFormatter`, pathwalk's, shared with the property and goods filters, left as it is) kept every digit
// and dropped everything else, so «4,5» was 45, «10.5» was 105 and a pasted «4500.50» was 450,050, in the box and in the offer, and nothing said so.
//
// This one never decides what a text MEANS: `readAmountBox` (lib/data/amount_box_text.dart, on goods' reader) does, and the sheet that owns the box
// says what it found. What this does is write what a person typed so they can see it: a text it can read cleanly is grouped the way the app writes a
// thousand («38,000»), and a text it cannot read cleanly is KEPT AS TYPED, point and all, so it can be named under the box instead of being
// turned into a different number first (no regroup ever rewrites a text that holds a point, a letter, a unit word or an invisible mark).
//
// No key is ever refused (the owner's rule for every number box: never `oldValue`, no length limit, no digit cap): a text too long to be a price is
// kept and named «اكتب مبلغًا من … إلى 100,000,000 ريال» under the box. The digits of every script (٠-٩, ۰-۹) and the Arabic decimal mark «٫» are
// folded to 0-9 and «.» one to one here, so the box reads what a keypad in any language sends, and the caret and an open composition stay where they were.
import 'package:flutter/services.dart';

import '../../../data/amount_box_text.dart';
import '../../../data/form_number_text.dart' show FormNumberReading, NumberBoxKind, asciiNumber, readFormNumber;

/// The marks a clean grouping is written with: a comma, the Arabic thousands mark U+066C, the Arabic comma U+060C, and any whitespace.
final RegExp _markRune = RegExp(r'[,٬،\s]');

/// Whether [text] is made of digits and marks alone (0-9 after the fold), with no whitespace at either end: the only texts that are ever regrouped.
/// A point, a letter, a unit word or an invisible mark anywhere keeps the text as typed, and so does a space at an end: a space typed after a digit
/// is the start of «4 500», and eating it would make «4 5» typed key by key read 45.
bool _regroupableText(String text) {
  if (text.isEmpty || text.trim().length != text.length) return false;
  for (final int rune in text.runes) {
    final bool digit = rune >= 0x30 && rune <= 0x39;
    if (!digit && !_markRune.hasMatch(String.fromCharCode(rune))) return false;
  }
  return true;
}

/// How many digits [text] has before [end] (UTF-16 offsets; a text made of digits and marks has one unit per character).
int _digitsBefore(String text, int end) {
  int n = 0;
  final int stop = end < text.length ? end : text.length;
  for (int i = 0; i < stop; i++) {
    if (isAmountDigit(text.codeUnitAt(i))) n++;
  }
  return n;
}

/// The offset in [grouped] (digits and commas) right after its [digits]-th digit; 0 for none, the end for more than it has.
int _offsetAfterDigits(String grouped, int digits) {
  if (digits <= 0) return 0;
  int seen = 0;
  for (int i = 0; i < grouped.length; i++) {
    if (grouped.codeUnitAt(i) != 0x2C) {
      seen++;
      if (seen == digits) return i + 1;
    }
  }
  return grouped.length;
}

/// Whether [after] is [before] with digits taken out or put in at ONE place, and nothing else: the two texts share a prefix and a suffix, and what is
/// left between them, on each side, is digits only. A paste or a replace that brings marks of its own is no digit edit, however its marks happen to line
/// up with the old text's («4,5» pasted over «1,000» is not one: the marks line up, the digits are the person's, and the box must not guess).
bool _onlyDigitsChanged(String before, String after) {
  int p = 0;
  while (p < before.length && p < after.length && before.codeUnitAt(p) == after.codeUnitAt(p)) {
    p++;
  }
  int q = 0;
  while (q < before.length - p && q < after.length - p && before.codeUnitAt(before.length - 1 - q) == after.codeUnitAt(after.length - 1 - q)) {
    q++;
  }
  bool digits(String t) => t.runes.every((int r) => r >= 0x30 && r <= 0x39);
  return digits(before.substring(p, before.length - q)) && digits(after.substring(p, after.length - q));
}

/// Whether the old value's own selection or composing range lies past the end of its text: a value that does not agree with itself (K1-STALE, 5 Dec; the
/// recheck of fix round 2, NIT N1). A range like that says nothing true about what the edit replaced, and the text alone cannot say it either, so no digit
/// edit is judged from it: «4,5» pasted over «4,500» with a stale selection 0..9 was «45», a guess the texts alone make. An invalid range (-1..-1, which is what
/// setting `controller.text` leaves) is NOT stale: its end is -1, it means no range, and a bare caret is judged as it always was.
bool _rangeIsStale(TextEditingValue old) {
  final int end = old.text.length;
  return old.selection.end > end || old.composing.end > end;
}

/// The range the edit from [old] replaced, when the platform says so: what the person had SELECTED (a key, a paste or a cut over a selection replaces exactly
/// it), or, with a bare caret, the text an IME was still COMPOSING (a keyboard that re-writes its in-progress word replaces exactly that). Null for a bare
/// caret with nothing composing: then only the two texts are known. Called only when [_rangeIsStale] is false, so a range here always fits the old text.
TextRange? _replacedRange(TextEditingValue old) {
  final TextSelection s = old.selection;
  if (s.isValid && !s.isCollapsed) return TextRange(start: s.start, end: s.end);
  final TextRange c = old.composing;
  if (c.isValid && !c.isCollapsed) return c;
  return null;
}

/// Whether the edit from [old] to [after] took digits out or put digits in at ONE place, and nothing else. Where the platform says what was replaced (a
/// selection, or a composing range: [_replacedRange]) THAT is the place: the text outside it must be untouched, and what it held and what came in instead
/// must both be digits only. Judging it from the two texts alone is not enough: «4,5» pasted over a selected «4,500» shares the prefix «4,5», so the texts
/// alone call it a backspace of «00» and write 45 (the recheck of fix round 1, 5 Dec; reproduced through Flutter's own select-all and toolbar paste). With
/// a bare caret, and nothing composing, the place is found by the common prefix and suffix ([_onlyDigitsChanged]). A range that lies past the old text's end
/// ([_rangeIsStale]) is no digit edit at all, and is never read as «no range»: the text is read on its own (R4) and, if it cannot be read cleanly, kept as typed and named.
bool _oneDigitsEdit(TextEditingValue old, String after) {
  final String before = old.text;
  if (_rangeIsStale(old)) return false;
  final TextRange? replaced = _replacedRange(old);
  if (replaced == null) return _onlyDigitsChanged(before, after);
  final String head = before.substring(0, replaced.start), tail = before.substring(replaced.end);
  if (after.length < head.length + tail.length || !after.startsWith(head) || !after.endsWith(tail)) return false;
  bool digits(String t) => t.runes.every((int r) => r >= 0x30 && r <= 0x39);
  return digits(before.substring(replaced.start, replaced.end)) && digits(after.substring(head.length, after.length - tail.length));
}

/// Writes a whole-riyal box, key by key and paste by paste; see the file's top for what it does and never does.
///
/// In this order, on the new text:
/// * R1: empty: kept.
/// * R2: the digits of every script and «٫» are folded to 0-9 and «.» one to one. A text that then holds anything but digits and marks (a point, a
///   letter, a unit word, an invisible mark), or a space at either end, is returned with ONLY that fold: its selection and composition kept.
/// * R3: the text the box held was canonical (blank, or exactly its digits grouped) and the edit took digits out or put digits in at ONE place, and
///   nothing else: the digits are grouped again («3,800» + «0» is «38,000»; a pasted «38000» into a blank box is «38,000»). A paste or a replace that
///   brings marks of its own is not that, even over a canonical text whose marks line up with it: «4,5» over «1,000» is read like any other text (R4), and
///   named. Where the platform says what the edit replaced (a SELECTION, or the range an IME was COMPOSING) that range is the place, and what it held and
///   what came in must both be digits only: «4,5» pasted over a selected «4,500», or an IME that re-writes a composing «4,500» as «4,5», is read (R4) and
///   named, while «500» of «4,500» selected and «5» typed is «45». A composing range holding a mark therefore never makes a digit edit: a keyboard that
///   composes across the box's own commas has its next digit named, never guessed at (a sentence under the box, not a wrong price). A selection or a
///   composing range that lies past the end of the old text (a value that does not agree with itself) is no digit edit either: the text is read (R4) and
///   named or written as any other, so «4,5» over a «4,500» holding such a range is kept, never 45 (K1-STALE).
/// * R4: any other text of digits and marks is grouped only when goods' reader reads it as a clean grouping («4500» is «4,500»; a backspace over
///   a comma brings it back); a text it names («4,5», «3,8000», «,000») is kept as typed.
///
/// A digit string that starts with 0 is never grouped (except «0» itself): grouping it would drop zeros the person did not delete («1,000» with its «1»
/// deleted is «,000», and the next «2» must make «2,000», never «20»). The grouping is done on the digit string, so a text of any length is written the
/// same way and none is ever turned into a number here. The caret is placed by counting the digits left of it.
class RiyalAmountFormatter extends TextInputFormatter {
  const RiyalAmountFormatter();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final String typed = newValue.text;
    if (typed.isEmpty) return newValue;
    final String folded = asciiNumber(typed);
    final TextEditingValue kept = folded == typed ? newValue : newValue.copyWith(text: folded);
    if (!_regroupableText(folded)) return kept;
    final String digits = amountDigits(folded);
    if (!regroupableAmountDigits(digits)) return kept;
    final bool digitEdit = isCanonicalAmountText(oldValue.text) && amountNonDigits(oldValue.text) == amountNonDigits(folded) && _oneDigitsEdit(oldValue, folded);
    if (!digitEdit) {
      final FormNumberReading reading = readFormNumber(folded, NumberBoxKind.whole);
      if (reading.value == null || reading.problem != null) return kept;
    }
    final String grouped = groupAmountDigits(digits);
    if (grouped == folded) return kept;
    final TextSelection at = newValue.selection;
    if (!at.isValid) {
      return TextEditingValue(text: grouped, selection: TextSelection.collapsed(offset: grouped.length));
    }
    return TextEditingValue(
      text: grouped,
      selection: TextSelection(
        baseOffset: _offsetAfterDigits(grouped, _digitsBefore(folded, at.baseOffset)),
        extentOffset: _offsetAfterDigits(grouped, _digitsBefore(folded, at.extentOffset)),
        affinity: at.affinity,
        isDirectional: at.isDirectional,
      ),
    );
  }
}
