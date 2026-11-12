// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
