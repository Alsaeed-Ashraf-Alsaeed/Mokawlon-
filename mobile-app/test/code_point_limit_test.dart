// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// goods IN-1 (PLAN-IN §1b, decisions R31 and R46): a FULL box refuses the letter instead of dropping the last one.
// `CodePointLimit` used to cut the NEW text from its END, so a letter typed in the middle of a full box was kept and the box's last
// letter was cut, a shadda typed after the 40th letter deleted that letter (the letter and its mark are one character, two
// code points, left out whole), and a paste in the middle cut the box's tail. It now judges the edit by what was ADDED, found from the old
// selection: what fits is let through, a letter that does not fit is refused (the old value comes back, composing range and
// all), and a paste is cut to the room left, between characters as a reader sees them, with the text on both sides of the
// caret untouched. Every expected value below is a literal worked out by hand from the rule; none is read from the code.
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart';

const String shadda = 'ّ';
const String fatha = 'َ';

TextEditingValue _v(String text, int caret, {TextRange composing = TextRange.empty}) =>
    TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret), composing: composing);

TextEditingValue _sel(String text, int from, int to) =>
    TextEditingValue(text: text, selection: TextSelection(baseOffset: from, extentOffset: to));

TextEditingValue _fmt(int max, TextEditingValue oldValue, TextEditingValue newValue) => CodePointLimit(max).formatEditUpdate(oldValue, newValue);

/// What a keyboard sends when [inserted] goes in at the caret of [old] (or over its selection): the text with it in and the caret
/// after it. The old selection is the one the box had, as a real keyboard's edit is made against it.
TextEditingValue _typed(TextEditingValue old, String inserted) {
  final String text = old.selection.textBefore(old.text) + inserted + old.selection.textAfter(old.text);
  return _v(text, old.selection.start + inserted.length);
}

/// No surrogate without its partner: what UTF-8 can write as it was typed.
bool _whole(String s) {
  for (int i = 0; i < s.length; i++) {
    final int unit = s.codeUnitAt(i);
    if (unit >= 0xDC00 && unit <= 0xDFFF) return false;
    if (unit >= 0xD800 && unit <= 0xDBFF) {
      if (i + 1 >= s.length) return false;
      final int next = s.codeUnitAt(i + 1);
      if (next < 0xDC00 || next > 0xDFFF) return false;
      i++;
    }
  }
  return true;
}

void main() {
  group('what fits, or does not grow the text, is let through as it is (rules 1 and 2)', () {
    test('U1 typed or pasted into a box with room, up to exactly the limit: the very same value comes back', () {
      final TextEditingValue withRoom = _typed(_v('ابج', 3), 'د');
      expect(identical(_fmt(5, _v('ابج', 3), withRoom), withRoom), isTrue);
      final TextEditingValue exact = _typed(_v('ابجد', 2), 'ه');
      expect(identical(_fmt(5, _v('ابجد', 2), exact), exact), isTrue, reason: 'five code points in a box of five, typed in the middle');
      final TextEditingValue fortieth = _typed(_v('ب' * 39, 39), 'ب');
      expect(identical(_fmt(40, _v('ب' * 39, 39), fortieth), fortieth), isTrue, reason: 'the 40th letter');
      final TextEditingValue paste = _typed(_v('ابجد', 4), 'هو');
      expect(paste.text.runes.length, 6);
      final TextEditingValue pasteFits = _typed(_v('ابج', 3), 'هو');
      expect(identical(_fmt(5, _v('ابج', 3), pasteFits), pasteFits), isTrue, reason: 'a paste that fills the box exactly');
    });

    test('U10 a deletion, or a replacement no longer than what it replaces, passes, also in a text that is over the limit', () {
      final String loaded = 'ا' * 450;
      final TextEditingValue deleted = _v('ا' * 449, 449);
      expect(identical(_fmt(400, _v(loaded, 450), deleted), deleted), isTrue, reason: 'one letter deleted from 450: 449, not cut to 400');
      expect(deleted.text.length, 449);
      final TextEditingValue shorter = _v('${'ا' * 440}بببببب', 446);
      expect(identical(_fmt(400, _sel(loaded, 440, 450), shorter), shorter), isTrue, reason: '10 letters replaced by 6');
      final TextEditingValue same = _v('${'ا' * 440}بببببببببب', 450);
      expect(identical(_fmt(400, _sel(loaded, 440, 450), same), same), isTrue, reason: '10 letters replaced by 10 others: 450, no longer');
      final TextEditingValue inBox = _v('ابد', 2);
      expect(identical(_fmt(5, _sel('ابجده', 2, 4), inBox), inBox), isTrue, reason: 'in a full box, two letters replaced by none');
    });

    test('U15 a change of selection alone (the same text) passes, over the limit too', () {
      final String loaded = 'ا' * 450;
      final TextEditingValue moved = _v(loaded, 100);
      expect(identical(_fmt(400, _v(loaded, 450), moved), moved), isTrue);
      final TextEditingValue picked = _sel('ابجده', 1, 3);
      expect(identical(_fmt(5, _v('ابجده', 5), picked), picked), isTrue);
    });
  });

  group('a FULL box refuses what does not fit (rule 4): the old value, exactly as it was', () {
    test('U2 a letter at the end, and a letter typed anywhere in the middle: the box, its last letter and its caret are as they were', () {
      final TextEditingValue full = _v('ابجده', 5);
      final TextEditingValue atEnd = _typed(full, 'و');
      expect(atEnd.text, 'ابجدهو');
      final TextEditingValue out = _fmt(5, full, atEnd);
      expect(identical(out, full), isTrue);
      expect(out.text, 'ابجده');
      expect(out.selection, const TextSelection.collapsed(offset: 5));
      // the case the old rule got wrong: «ز» typed after «اب». The old stop kept it and cut the last letter «ه».
      final TextEditingValue mid = _v('ابجده', 2);
      final TextEditingValue refused = _fmt(5, mid, _typed(mid, 'ز'));
      expect(identical(refused, mid), isTrue);
      expect(refused.text, 'ابجده');
      expect(refused.text.endsWith('ه'), isTrue);
      expect(refused.selection, const TextSelection.collapsed(offset: 2));
      for (int caret = 0; caret <= 5; caret++) {
        final TextEditingValue box = _v('ابجده', caret);
        expect(identical(_fmt(5, box, _typed(box, 'ز')), box), isTrue, reason: 'a letter typed at caret $caret of a full box');
      }
    });

    test('U3 a shadda or a fatha typed after the 40th letter is refused: the 40 letters stay (the old stop deleted the last one)', () {
      for (final String mark in <String>[shadda, fatha]) {
        final TextEditingValue full = _v('ب' * 40, 40);
        final TextEditingValue out = _fmt(40, full, _typed(full, mark));
        expect(identical(out, full), isTrue, reason: 'U+${mark.runes.first.toRadixString(16)}');
        expect(out.text, 'ب' * 40);
        expect(out.text.runes.length, 40);
        final TextEditingValue inside = _v('ب' * 40, 10);
        expect(identical(_fmt(40, inside, _typed(inside, mark)), inside), isTrue, reason: 'a mark typed on the 10th letter of a full box');
      }
    });

    test('U4 one code point short: a mark is accepted and the box is then exactly full', () {
      final TextEditingValue old = _v('ب' * 39, 39);
      final TextEditingValue withMark = _typed(old, shadda);
      final TextEditingValue out = _fmt(40, old, withMark);
      expect(identical(out, withMark), isTrue);
      expect(out.text.runes.length, 40);
      expect(out.text, '${'ب' * 39}$shadda');
    });

    test('U5 one code point short: a paste of «بَ» (two code points) is left out whole, never as the bare letter', () {
      final TextEditingValue old = _v('ب' * 39, 39);
      final TextEditingValue out = _fmt(40, old, _typed(old, 'ب$fatha'));
      expect(identical(out, old), isTrue);
      expect(out.text, 'ب' * 39);
    });

    test('U9 nothing of the paste fits (a seven-code-point family, room 3, or a selection with room 5): refused, a selection stays selected', () {
      const String family = '👨‍👩‍👧‍👦';
      expect(family.runes.length, 7);
      final TextEditingValue caret = _v('abcdefg', 3);
      expect(identical(_fmt(10, caret, _typed(caret, family)), caret), isTrue, reason: 'room 3');
      final TextEditingValue selected = _sel('abcdefg', 1, 3);
      final TextEditingValue out = _fmt(10, selected, _typed(selected, family));
      expect(identical(out, selected), isTrue, reason: 'room 5 (3 left and the 2 selected), the family is 7');
      expect(out.text, 'abcdefg');
      expect(out.selection, const TextSelection(baseOffset: 1, extentOffset: 3));
    });
  });

  group('the paste is cut to the room, and the box\'s own text is never touched (rule 5, the anchored edit)', () {
    test('U-A «ال» starts most Arabic nouns: a paste before «الحفار» that begins with «ال» does not eat the word', () {
      // the old selection is the caret after «ab»; the keyboard's edit is the paste at it.
      final TextEditingValue old = _v('abالحفار', 2);
      final TextEditingValue pasted = _v('abالشيولالحفار', 8);
      final TextEditingValue out = _fmt(10, old, pasted);
      expect(out.text, 'abالالحفار', reason: 'the paste is cut to its first two letters «ال»; the word after the caret keeps its «ال»');
      expect(out.selection, const TextSelection.collapsed(offset: 4));
      expect(out.composing, TextRange.empty);
      final FittedEdit fit = fitEditToCodePoints(
          oldText: old.text, oldSelectionStart: 2, oldSelectionEnd: 2, newText: pasted.text, newCaret: 8, max: 10)!;
      expect((fit.text, fit.start, fit.inserted, fit.kept), ('abالالحفار', 2, 6, 2));
    });

    test('U-B the same in Latin letters: «foo |bar» with «baz qux » pasted', () {
      final TextEditingValue out = _fmt(9, _v('foo bar', 4), _v('foo baz qux bar', 12));
      expect(out.text, 'foo babar', reason: 'the first two letters of the paste; «bar» whole');
      expect(out.selection, const TextSelection.collapsed(offset: 6));
    });

    test('U-C and C2 a selection replaced by a longer text: the room is the free space and the selection\'s own letters', () {
      // «abcde» in a box of 5, «bcd» selected: the three letters give their room back.
      final TextEditingValue overlap = _fmt(5, _sel('abcde', 1, 4), _v('abXYde', 5));
      expect(overlap.text, 'abXYe', reason: 'the paste «bXYd» begins and ends like the box around it; it is cut to «bXY»');
      expect(overlap.selection, const TextSelection.collapsed(offset: 4));
      final TextEditingValue longer = _fmt(5, _sel('abcde', 1, 4), _v('aXYZWe', 5));
      expect(longer.text, 'aXYZe');
      expect(longer.selection, const TextSelection.collapsed(offset: 4));
      // U8 with the box full and one more letter than the selection holds.
      final TextEditingValue eight = _fmt(6, _sel('abcdef', 1, 4), _v('aXYZWef', 5));
      expect(eight.text, 'aXYZef');
      expect(eight.selection, const TextSelection.collapsed(offset: 4));
    });

    test('U6 a paste at every caret of a box with room 3: the first three letters enter at the caret, the text on both sides is intact, the caret follows them', () {
      const String box = 'ابتثجحخدذر';
      expect(box.length, 10);
      for (int caret = 0; caret <= 10; caret++) {
        final TextEditingValue old = _v(box, caret);
        final TextEditingValue out = _fmt(13, old, _typed(old, 'سشصضطظعغفق'));
        expect(out.text, '${box.substring(0, caret)}سشص${box.substring(caret)}', reason: 'caret $caret');
        expect(out.selection, TextSelection.collapsed(offset: caret + 3), reason: 'caret $caret');
        expect(out.composing, TextRange.empty);
      }
    });

    test('U7 a character that straddles the room is left out whole: room 3, the third character «بَ» (two code points): two characters enter', () {
      final TextEditingValue old = _v('abcdefg', 3);
      final TextEditingValue out = _fmt(10, old, _typed(old, 'اا' 'ب$fatha' 'ا'));
      expect(out.text, 'abcااdefg');
      expect(out.selection, const TextSelection.collapsed(offset: 5));
      final TextEditingValue marked = _fmt(10, old, _typed(old, 'ب$fatha' 'ب$fatha' 'ب$fatha'));
      expect(marked.text, 'abcب${fatha}defg', reason: 'one marked letter is two of the three code points; the second does not fit');
    });

    test('U17 the one thing the old rule did and the new must not: a paste in the middle of an almost full box does not drop the box\'s last letters', () {
      final TextEditingValue old = _v('ابتثجحخدذر', 2);
      final TextEditingValue out = _fmt(12, old, _typed(old, 'سشصضط'));
      expect(out.text, 'ابسشتثجحخدذر');
      expect(out.text.endsWith('تثجحخدذر'), isTrue);
      expect(out.text.length, 12);
    });

    test('U-F an autocorrect of an earlier word at the cap (the edit is not at the old selection): the insertion is cut and the box\'s tail kept', () {
      // «x teh y» (7) with the caret at its end; the keyboard rewrites «teh» as «there». Not the selection\'s edit: the texts are compared.
      final TextEditingValue out = _fmt(7, _v('x teh y', 7), _v('x there y', 9));
      expect(out.text, 'x the y', reason: 'cut to the room (2 letters of «here»), the tail « y» is still there');
      expect(out.selection, const TextSelection.collapsed(offset: 7));
    });

    test('U-I a suggestion tap that replaces the composing word by a longer one: cut by the room, the composition ends', () {
      final TextEditingValue old = _v('xx كتا', 6, composing: const TextRange(start: 3, end: 6));
      final TextEditingValue tapped = _v('xx كتابة ', 9);
      final TextEditingValue out = _fmt(7, old, tapped);
      expect(out.text, 'xx كتاب');
      expect(out.selection, const TextSelection.collapsed(offset: 7));
      expect(out.composing, TextRange.empty);
      // when the longer word fits it is taken as it is, with the composing range the keyboard sent.
      final TextEditingValue fits = _v('xx كتابة', 8, composing: const TextRange(start: 3, end: 8));
      expect(identical(_fmt(8, old, fits), fits), isTrue);
    });
  });

  group('a keyboard that leaves what it inserted SELECTED (U20)', () {
    test('U20 the new selection\'s END is where the insertion ended: the paste before «الحفار» is found, not mistaken for the word\'s own letters', () {
      // «ab|الحفار» (max 10) with «الشيول» pasted and left selected (2..8): read by the selection's end, the edit is the selection's; read by its
      // start (2) it would not be consistent and the texts compared would swallow the word's «ال».
      final TextEditingValue out = _fmt(10, _v('abالحفار', 2), _sel('abالشيولالحفار', 2, 8));
      expect(out.text, 'abالالحفار');
      expect(out.selection, const TextSelection(baseOffset: 2, extentOffset: 4), reason: 'both ends of the selection are mapped: the start stays, the end goes to the end of what was kept');
    });

    test('U20b a REVERSED selection (base 8, extent 2) has the same END: the paste is found, and both ends of the selection are mapped, in their order', () {
      // The same paste left selected from its end back to its start. `extentOffset` is the START of such a selection (2): read by it the edit is not consistent
      // and the texts compared would swallow the word's «ال» («abالشيحفار»). The END of the selection is 8 whichever way round it is.
      final TextEditingValue out = _fmt(10, _v('abالحفار', 2), _sel('abالشيولالحفار', 8, 2));
      expect(out.text, 'abالالحفار');
      expect(out.selection, const TextSelection(baseOffset: 4, extentOffset: 2), reason: 'still reversed: its end (8) goes to the end of what was kept (4), its start (2) stays');
    });
  });

  group('a text that was only LOADED over the limit is never cut for the person (rule 2)', () {
    test('U11 typing and pasting more is refused, deleting passes uncut, a select-all paste is cut to the limit', () {
      final String loaded = 'ا' * 450;
      final TextEditingValue old = _v(loaded, 450);
      expect(identical(_fmt(400, old, _typed(old, 'ب')), old), isTrue, reason: 'one more letter');
      final TextEditingValue inside = _v(loaded, 100);
      expect(identical(_fmt(400, inside, _typed(inside, 'سشص')), inside), isTrue, reason: 'a paste in the middle');
      final TextEditingValue ten = _sel(loaded, 100, 110);
      expect(identical(_fmt(400, ten, _typed(ten, 'ب' * 20)), ten), isTrue, reason: '10 selected letters replaced by 20: longer, so refused');
      final TextEditingValue all = _fmt(400, _sel(loaded, 0, 450), _typed(_sel(loaded, 0, 450), 'ب' * 500));
      expect(all.text, 'ب' * 400);
      expect(all.selection, const TextSelection.collapsed(offset: 400));
    });

    test('U18 an UNDO runs the formatter too: undoing a deletion in a loaded text is refused, undoing it in a box with room is verbatim', () {
      final TextEditingValue deleted = _v('ا' * 449, 449);
      expect(identical(_fmt(400, deleted, _v('ا' * 450, 450)), deleted), isTrue, reason: 'it would grow a text that is already over the limit');
      final TextEditingValue shortened = _v('ا' * 100, 100);
      final TextEditingValue back = _v('ا' * 101, 101);
      expect(identical(_fmt(400, shortened, back), back), isTrue);
    });
  });

  group('the composing range is never read (U12), and the units are code points (U13)', () {
    test('U12 a keystroke that fits keeps the composing range the keyboard sent; one at the cap gives back the OLD range; a cut one ends it', () {
      final TextEditingValue old = _v('كتا', 3, composing: const TextRange(start: 0, end: 3));
      final TextEditingValue fits = _v('كتاب', 4, composing: const TextRange(start: 0, end: 4));
      final TextEditingValue kept = _fmt(5, old, fits);
      expect(identical(kept, fits), isTrue);
      expect(kept.composing, const TextRange(start: 0, end: 4));
      final TextEditingValue full = _v('ككككك', 5, composing: const TextRange(start: 0, end: 5));
      final TextEditingValue refused = _fmt(5, full, _v('كككككك', 6, composing: const TextRange(start: 0, end: 6)));
      expect(identical(refused, full), isTrue);
      expect(refused.composing, const TextRange(start: 0, end: 5), reason: 'the platform is sent the old state back, composing and all');
      final TextEditingValue cut = _fmt(
          7, _v('xx كتا', 6, composing: const TextRange(start: 3, end: 6)), _v('xx كتابة ', 9, composing: const TextRange(start: 3, end: 9)));
      expect(cut.composing, TextRange.empty);
    });

    test('U13 the unit is the CODE POINT: 40 emoji pass and the 41st is refused; a flag, a skin tone and a family are counted in code points and never split', () {
      final TextEditingValue thirtyNine = _v('😀' * 39, 78);
      final TextEditingValue fortieth = _v('😀' * 40, 80, composing: const TextRange(start: 76, end: 80));
      expect(identical(_fmt(40, thirtyNine, fortieth), fortieth), isTrue, reason: '40 emoji are 80 UTF-16 units and 40 code points: they fit');
      final TextEditingValue forty = _v('😀' * 40, 80);
      expect(identical(_fmt(40, forty, _typed(forty, '😀')), forty), isTrue, reason: 'the 41st');
      // 🇸🇦 is two code points (two regional letters), 👍🏽 two (a hand and its tone), the family seven: none is cut inside.
      final TextEditingValue three = _v('abc', 3);
      final TextEditingValue flagFits = _fmt(5, three, _typed(three, '🇸🇦'));
      expect(flagFits.text, 'abc🇸🇦', reason: 'a flag in room 2');
      final TextEditingValue four = _v('abcd', 4);
      expect(identical(_fmt(5, four, _typed(four, '🇸🇦')), four), isTrue, reason: 'a flag in room 1: never half a flag, which is a different picture');
      expect(identical(_fmt(5, four, _typed(four, '👍🏽')), four), isTrue, reason: 'a hand with its tone in room 1: never the bare hand');
      // the family (seven code points) is taken whole or not at all: with room 8 it enters with one more letter of what followed it; with room 6 it is
      // the first character of the paste, it does not fit, and nothing enters (never its first members, never the letters after it).
      final TextEditingValue withFamily = _fmt(11, three, _typed(three, '👨‍👩‍👧‍👦ab'));
      expect(withFamily.text, 'abc👨‍👩‍👧‍👦a');
      final TextEditingValue noRoomForFamily = _fmt(9, three, _typed(three, '👨‍👩‍👧‍👦ab'));
      expect(identical(noRoomForFamily, three), isTrue, reason: 'room 6, the family is 7');
    });

    test('U13b a text of code points fits the box that counts code points, not UTF-16 units and not letters as a reader sees them', () {
      // 39 letters and one shadda are 40 code points and 39 letters to a reader; 20 emoji are 40 UTF-16 units and 20 code points.
      final TextEditingValue old = _v('ب' * 38, 38);
      final TextEditingValue two = _typed(old, 'ب$shadda');
      expect(identical(_fmt(40, old, two), two), isTrue, reason: '38 + 2 = 40 code points, 39 letters');
      final TextEditingValue emoji = _v('😀' * 20, 40);
      final TextEditingValue more = _typed(emoji, '😀' * 20);
      expect(identical(_fmt(40, emoji, more), more), isTrue, reason: '40 emoji are 40 code points though 80 units');
      expect(identical(_fmt(40, more, _typed(more, '😀')), more), isTrue, reason: 'the 41st emoji is refused: the old value comes back');
    });
  });

  group('where the caret ends up after a cut (U14)', () {
    test('before the edit and inside the KEPT part it stays; inside the cut-away part it goes to the end of what was kept; after it, it moves back', () {
      // «abcXYZdefg»: «abc|defg» with a ten-letter paste at 3, of which three letters were kept (inserted 10, kept 3).
      const FittedEdit fit = (text: 'abcXYZdefg', start: 3, inserted: 10, kept: 3);
      expect(<int>[for (final int o in <int>[0, 2, 3, 4, 5, 6]) offsetAfterFit(fit, o)], <int>[0, 2, 3, 4, 5, 6]);
      expect(<int>[for (final int o in <int>[7, 8, 12, 13]) offsetAfterFit(fit, o)], <int>[6, 6, 6, 6]);
      expect(<int>[for (final int o in <int>[14, 15, 17]) offsetAfterFit(fit, o)], <int>[7, 8, 10]);
    });

    test('a caret in the middle of a paste that was cut stays in the kept part (review_words_limit_test: old \'\', 450 letters, caret 10)', () {
      final TextEditingValue out = _fmt(400, _v('', 0), _v('ا' * 450, 10));
      expect(out.text, 'ا' * 400);
      expect(out.selection, const TextSelection.collapsed(offset: 10));
    });

    test('a caret at the end of a paste that was cut goes to the end of what was kept; with marks, the end of the 200 letters', () {
      final TextEditingValue out = _fmt(400, _v('', 0), _v('ب$fatha' * 300, 600));
      expect(out.text, 'ب$fatha' * 200);
      expect(out.selection, const TextSelection.collapsed(offset: 400));
    });

    test('an invalid selection becomes a caret at the end of what was kept', () {
      final TextEditingValue out = _fmt(5, _v('ab', 2), const TextEditingValue(text: 'abcdefg'));
      expect(out.text, 'abcde');
      expect(out.selection, const TextSelection.collapsed(offset: 5));
    });
  });

  group('the helper on its own (fitEditToCodePoints)', () {
    test('a selection that was never set, or that is not where the text changed, falls back to comparing the two texts (U16b reaches it)', () {
      // max 3: «a😀» with the caret at its END, then «😁😁» arrives before the 😀 (what `enterText` does: the old selection is not at the edit).
      final FittedEdit fit = fitEditToCodePoints(
          oldText: 'a😀', oldSelectionStart: 3, oldSelectionEnd: 3, newText: 'a😁😁😀', newCaret: 7, max: 3)!;
      expect(fit.text, 'a😁😀', reason: 'the first emoji of the paste is kept, whole, and the old one is untouched');
      expect(fit.text.codeUnits, <int>[0x61, 0xD83D, 0xDE01, 0xD83D, 0xDE00]);
      expect((fit.start, fit.inserted, fit.kept), (1, 4, 2), reason: 'the texts are compared, so the paste is found right after the «a», not at the old caret');
      // the same edit as a keyboard makes it, at the caret after the «a»: the selection's edit gives the same text.
      final FittedEdit viaSelection = fitEditToCodePoints(
          oldText: 'a😀', oldSelectionStart: 1, oldSelectionEnd: 1, newText: 'a😁😁😀', newCaret: 5, max: 3)!;
      expect(viaSelection.text, 'a😁😀');
      expect(<int>[viaSelection.start, viaSelection.inserted, viaSelection.kept], <int>[1, 4, 2]);
      final FittedEdit unset = fitEditToCodePoints(oldText: 'abc', oldSelectionStart: -1, oldSelectionEnd: -1, newText: 'aXbc', newCaret: -1, max: 4)!;
      expect(unset.text, 'aXbc');
    });

    test('U16 control: «😀» replaced by «😁» in a box of one is no longer than before and passes at rule 1 (it cannot tell a UTF-16 diff from a code-point one)', () {
      final TextEditingValue changed = _v('😁', 2);
      expect(identical(_fmt(1, _v('😀', 2), changed), changed), isTrue);
    });

    test('U19 an offset between the two halves of an emoji is not a place an edit was made: the texts are compared, and no half emoji is written', () {
      // «a😀», the caret between the halves of the emoji (offset 2, which no keyboard sets), «a😀😀😀» with the caret at 6. Read as the selection
      // says, it would insert the halves «\uDE00😀\uD83D».
      final FittedEdit fit = fitEditToCodePoints(
          oldText: 'a😀', oldSelectionStart: 2, oldSelectionEnd: 2, newText: 'a😀😀😀', newCaret: 6, max: 3)!;
      expect(fit.text, 'a😀😀');
      expect(_whole(fit.text), isTrue);
    });

    test('U19b a selection that starts between the two halves of an emoji is not an anchor: the replaced part is the whole emoji', () {
      // «a😀» with only the second half of the emoji selected (2..3: no keyboard sets that), and «a😁😁» arriving. Read as the selection says, the part replaced is
      // a lone half; read from the texts it is the emoji, and the insertion starts after the «a».
      final FittedEdit fit = fitEditToCodePoints(oldText: 'a😀', oldSelectionStart: 2, oldSelectionEnd: 3, newText: 'a😁😁', newCaret: 5, max: 2)!;
      expect(fit.text, 'a😁');
      expect(fit.start, 1);
      expect(_whole(fit.text), isTrue);
    });

    test('U19c a new caret between the two halves of an emoji, with the old selection on a boundary, is not an anchor either (and then nothing fits)', () {
      // «😀a» with the selection 0..1 (the first half; no keyboard sets that), «b😀a» with the caret at 2: read as the selection says the insertion is «b» plus a lone half
      // and the text after it begins with a lone half; read from the texts «b» goes in front of the whole «😀a» and, in a box of two, nothing fits.
      expect(fitEditToCodePoints(oldText: '😀a', oldSelectionStart: 0, oldSelectionEnd: 1, newText: 'b😀a', newCaret: 2, max: 2), isNull);
    });

    test('nothing that fits is null, and the old selection can be longer than the box\'s room (the room is what it gives back)', () {
      expect(fitEditToCodePoints(oldText: 'abcde', oldSelectionStart: 5, oldSelectionEnd: 5, newText: 'abcdef', newCaret: 6, max: 5), isNull);
      final FittedEdit? back = fitEditToCodePoints(oldText: 'abcde', oldSelectionStart: 0, oldSelectionEnd: 5, newText: 'vwxyzu', newCaret: 6, max: 5);
      expect(back!.text, 'vwxyz');
    });
  });

  group('U16b a paste of emoji that reaches the code-point diff', () {
    test('max 3, «a😀» with the caret at its end, «😁😁» arriving before the 😀 (the old selection is not at the edit): «a😁😀», in code points, never a lone surrogate', () {
      final TextEditingValue out = _fmt(3, _v('a😀', 3), _v('a😁😁😀', 7));
      expect(out.text, 'a😁😀');
      expect(out.text.codeUnits, <int>[0x61, 0xD83D, 0xDE01, 0xD83D, 0xDE00]);
      expect(_whole(out.text), isTrue);
      expect(out.selection, const TextSelection.collapsed(offset: 5));
    });
  });
}
