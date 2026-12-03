// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart' show StringCharacters;

/// [text] cut to at most [max] UTF-16 code units — what `String.length` counts, and what every cap
/// it serves here was written against — at a boundary between characters as a reader sees them
/// (grapheme clusters), never inside one.
///
/// `text.substring(0, max)` cut at a UTF-16 index. Where that fell inside a surrogate pair it kept
/// the first half alone, which no encoder can write, so UTF-8 turned it into U+FFFD and a book's
/// title, a saved note or a notification ended in «�». Where it fell between the code points of one
/// character it wrote a different one: a flag left as a lone regional letter, a family as its first
/// member, a skin tone dropped, an Arabic letter without the shadda typed on it. Here the character
/// across the cap is left out whole, so the result is never longer than before and every cap holds.
String cutText(String text, int max) {
  if (text.length <= max) return text;
  final StringBuffer kept = StringBuffer();
  int units = 0;
  for (final String character in text.characters) {
    if (units + character.length > max) break;
    kept.write(character);
    units += character.length;
  }
  return kept.toString();
}

/// How many CODE POINTS [text] holds: what the server's JSON-schema `maxLength` counts (Ajv's rule), so the bound of a
/// review's words. Not `text.length` (UTF-16 units: an emoji is two) and not what a reader sees as one letter (a letter with
/// its marks is one), which is what a text field's own `maxLength` counts.
int codePointCount(String text) => text.runes.length;

/// [text] cut to at most [max] CODE POINTS ([codePointCount]) at a boundary between characters as a reader sees them, never
/// inside one, as [cutText] does for UTF-16 units. A character of more than [max] code points on its own is left out whole.
String cutTextToCodePoints(String text, int max) {
  if (codePointCount(text) <= max) return text;
  final StringBuffer kept = StringBuffer();
  int points = 0;
  for (final String character in text.characters) {
    final int size = codePointCount(character);
    if (points + size > max) break;
    kept.write(character);
    points += size;
  }
  return kept.toString();
}

/// What an edit becomes when its text would be longer than the cap: [text] is the whole new text, [start] is where the
/// part that was typed or pasted begins in it (UTF-16 offset), [inserted] is how many UTF-16 units that part was before it
/// was cut (so an offset up to `start + inserted` was inside it) and [kept] how many of them stayed.
typedef FittedEdit = ({String text, int start, int inserted, int kept});

/// A UTF-16 offset that is not between the two halves of an emoji's surrogate pair. The old selection's start and the new caret are checked; the old
/// selection's END needs no check of its own: the text after it is the text after the new caret, so one is inside a pair exactly when the other is.
bool _isBoundary(String text, int offset) {
  if (offset <= 0 || offset >= text.length) return true;
  final int before = text.codeUnitAt(offset - 1), at = text.codeUnitAt(offset);
  return !(before >= 0xD800 && before <= 0xDBFF && at >= 0xDC00 && at <= 0xDFFF);
}

/// An edit that leaves a text longer than [max] CODE POINTS, fitted to the room it has: the part that was typed or pasted
/// is cut, between characters as a reader sees them, and the text that was there is never touched. Null when no whole
/// character of the new part fits (the edit is refused). The caller has already let through an edit that fits and one that
/// does not grow the text.
///
/// WHAT WAS INSERTED is found by the old selection, not by comparing the two texts. A letter typed at the front of a full
/// box, or a paste that begins with the letters after the caret («ال» starts most Arabic nouns), would otherwise be matched
/// against the box's own text, and the cut would eat the box. When the edit is consistent with the old selection (the text
/// before it is untouched, the text after it is untouched, and the caret sits where the insertion ends) the part replaced
/// is exactly the old selection and the part inserted is what stands between the old selection's start and the new caret ([newCaret]: the END of the new
/// selection, `TextSelection.end`, the larger of its two offsets: a bare caret, or what a keyboard left selected, whichever way round it is).
/// When it is not (an autocorrect of an earlier word, dictation, a selection that was never set: [oldSelectionStart] or
/// [newCaret] -1), the two texts are compared: the longest common start, then the longest common end of what is left, in
/// code points, so no emoji is ever split.
FittedEdit? fitEditToCodePoints({
  required String oldText,
  required int oldSelectionStart,
  required int oldSelectionEnd,
  required String newText,
  required int newCaret,
  required int max,
}) {
  final bool anchored = oldSelectionStart >= 0 &&
      oldSelectionStart <= oldSelectionEnd &&
      oldSelectionEnd <= oldText.length &&
      newCaret >= oldSelectionStart &&
      newCaret <= newText.length &&
      _isBoundary(oldText, oldSelectionStart) &&
      _isBoundary(newText, newCaret) &&
      newText.startsWith(oldText.substring(0, oldSelectionStart)) &&
      newText.substring(newCaret) == oldText.substring(oldSelectionEnd);
  final int start, oldEnd, newEnd;
  if (anchored) {
    start = oldSelectionStart;
    oldEnd = oldSelectionEnd;
    newEnd = newCaret;
  } else {
    final List<int> o = oldText.runes.toList(), n = newText.runes.toList();
    int common = 0;
    while (common < o.length && common < n.length && o[common] == n[common]) {
      common++;
    }
    int tail = 0;
    while (tail < o.length - common && tail < n.length - common && o[o.length - 1 - tail] == n[n.length - 1 - tail]) {
      tail++;
    }
    start = String.fromCharCodes(o.sublist(0, common)).length;
    oldEnd = oldText.length - String.fromCharCodes(o.sublist(o.length - tail)).length;
    newEnd = newText.length - String.fromCharCodes(n.sublist(n.length - tail)).length;
  }
  final String inserted = newText.substring(start, newEnd);
  final int room = max - (codePointCount(oldText) - codePointCount(oldText.substring(start, oldEnd)));
  final String kept = cutTextToCodePoints(inserted, room < 0 ? 0 : room);
  if (kept.isEmpty) return null;
  return (text: oldText.substring(0, start) + kept + oldText.substring(oldEnd), start: start, inserted: inserted.length, kept: kept.length);
}

/// Where a UTF-16 [offset] of the new text (a caret, a selection's end) stands in the fitted text: before the edit, or inside the part
/// that was kept, it stays; inside the part that was cut away it goes to the end of what was kept; after the part that was
/// inserted it moves back by the units that were cut.
int offsetAfterFit(FittedEdit fit, int offset) {
  if (offset <= fit.start + fit.kept) return offset;
  if (offset <= fit.start + fit.inserted) return fit.start + fit.kept;
  return offset - (fit.inserted - fit.kept);
}
