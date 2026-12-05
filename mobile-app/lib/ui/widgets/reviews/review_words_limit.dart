// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/rate__model.dart' show kMaxReviewBodyChars;
import '../../../data/text_cut.dart';

// THE BOUND OF A REVIEW'S WORDS, COUNTED AS THE SERVER COUNTS IT. The routes that take a review's `body` (a project's, a
// property's) refuse more than [kMaxReviewBodyChars] CODE POINTS with a 400. A text field's own `maxLength` counts what a
// reader sees as one letter instead, so a body of letters with their marks (every Arabic letter typed with a shadda or a
// fatha is two code points) or of emoji (a skin tone, a heart's selector) could pass the field at 400 "letters" and be
// refused by the server at 450 or 800 code points, after the sheet had closed. The field below keeps the count itself.
// A text field's own counter (the one `maxLength` draws) still counts letters as a reader sees them; only the stop is in code points. A box that wants its
// counter in the server's unit too draws a [CodePointCounter] instead of `maxLength`'s.

/// Stops a text at [max] CODE POINTS, and keeps the letters that were already there. What decides is WHAT THE EDIT ADDED, found
/// from the old selection ([fitEditToCodePoints]), never the end of the new text:
///  - an edit that fits is left as it is, and so is one that does not grow the text (a deletion, a replacement no longer than what
///    it replaces, an undo that does not grow it). A text that was merely LOADED over the limit is never cut for the person: it can
///    only be made shorter;
///  - a letter, or a mark (a shadda, a fatha), typed into a FULL box is refused: the box, the caret and the composing range stay as
///    they were, and the last letter stays;
///  - a paste into a box with some room is cut to that room, between characters as a reader sees them (a letter is never left without
///    its mark, an emoji never split), and the text on both sides of the caret is not touched;
///  - a selection replaced by something longer may use the room the selection itself gives back.
/// The bound of a review's words is [kMaxReviewBodyChars]; the bounds of the answers to a rating are 300 for a project's and 400 for
/// a property's. The composing range is never read: an edit that fits keeps it, a refused one gives back the old one, a cut one ends it.
///
/// The caret after a cut: before the part that was added, or inside the part that was kept, it stays; inside the part that was cut away
/// it goes to the end of what was kept; after the part that was added it moves back by what was cut.
class CodePointLimit extends TextInputFormatter {
  const CodePointLimit(this.max);

  final int max;

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final int now = codePointCount(newValue.text);
    if (now <= max) return newValue;
    if (now <= codePointCount(oldValue.text)) return newValue;
    final TextSelection was = oldValue.selection, caret = newValue.selection;
    final FittedEdit? fit = fitEditToCodePoints(
      oldText: oldValue.text,
      oldSelectionStart: was.isValid ? was.start : -1,
      oldSelectionEnd: was.isValid ? was.end : -1,
      newText: newValue.text,
      newCaret: caret.isValid ? caret.end : -1,
      max: max,
    );
    if (fit == null) return oldValue;
    return TextEditingValue(
      text: fit.text,
      selection: caret.isValid
          ? caret.copyWith(baseOffset: offsetAfterFit(fit, caret.baseOffset), extentOffset: offsetAfterFit(fit, caret.extentOffset))
          : TextSelection.collapsed(offset: fit.start + fit.kept),
    );
  }
}

/// Cuts what is typed or pasted past [kMaxReviewBodyChars] code points, between letters as a reader sees them.
class ReviewWordsLimit extends CodePointLimit {
  const ReviewWordsLimit() : super(kMaxReviewBodyChars);
}

/// [ReviewWordsLimit] as a field takes it, so a screen needs no import for the type.
const List<TextInputFormatter> kReviewWordsFormatters = <TextInputFormatter>[ReviewWordsLimit()];

/// «N / max» for a box that stops at [max] CODE POINTS ([CodePointLimit]): N is what the server counts of what the box holds, so a letter with its fatha reads 2 and an emoji 1,
/// and the number a reader sees under the box is the one the server will judge. A text field's own counter (the one `maxLength` draws) counts what a reader sees as one letter,
/// and is gone with `maxLength`. Left-to-right as the quote message's counter is (in a right-to-left column it read «500 / 49» for 49 of 500), grey, and bold red past the limit,
/// which only a text that was LOADED over it (a restored draft) can be: the box itself never grows past [max].
///
/// It reads the controller, so a text set from outside the field (a restored draft, an old row's title) is counted too; and it counts the RAW text, the same count that stops the
/// box, which is never less than what is sent (the app sends the trimmed text). It is a bare line of text: the caller places it, under a box in a column or as an
/// `InputDecoration.counter`.
class CodePointCounter extends StatelessWidget {
  const CodePointCounter({super.key, required this.controller, required this.max});

  final TextEditingController controller;
  final int max;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: controller,
      builder: (BuildContext context, TextEditingValue value, Widget? _) {
        final int n = codePointCount(value.text);
        final bool over = n > max;
        return Text(
          '$n / $max',
          textDirection: TextDirection.ltr,
          style: TextStyle(fontSize: 10.r, color: over ? Colors.red.shade700 : Colors.black38, fontWeight: over ? FontWeight.bold : FontWeight.normal),
        );
      },
    );
  }
}
