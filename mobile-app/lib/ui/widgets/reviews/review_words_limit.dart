// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' as math;

import 'package:flutter/services.dart';

import '../../../data/models/rate__model.dart' show kMaxReviewBodyChars;
import '../../../data/text_cut.dart';

// THE BOUND OF A REVIEW'S WORDS, COUNTED AS THE SERVER COUNTS IT. The routes that take a review's `body` (a project's, a
// property's) refuse more than [kMaxReviewBodyChars] CODE POINTS with a 400. A text field's own `maxLength` counts what a
// reader sees as one letter instead, so a body of letters with their marks (every Arabic letter typed with a shadda or a
// fatha is two code points) or of emoji (a skin tone, a heart's selector) could pass the field at 400 "letters" and be
// refused by the server at 450 or 800 code points, after the sheet had closed. The field below keeps the count itself.
// The counter under a field still counts letters as a reader sees them; only the stop is in code points.

/// Cuts what is typed or pasted past [kMaxReviewBodyChars] code points, between letters as a reader sees them.
class ReviewWordsLimit extends TextInputFormatter {
  const ReviewWordsLimit();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    if (codePointCount(newValue.text) <= kMaxReviewBodyChars) return newValue;
    final String kept = cutTextToCodePoints(newValue.text, kMaxReviewBodyChars);
    return TextEditingValue(
      text: kept,
      selection: newValue.selection.copyWith(
        baseOffset: math.min(newValue.selection.baseOffset, kept.length),
        extentOffset: math.min(newValue.selection.extentOffset, kept.length),
      ),
    );
  }
}

/// [ReviewWordsLimit] as a field takes it, so a screen needs no import for the type.
const List<TextInputFormatter> kReviewWordsFormatters = <TextInputFormatter>[ReviewWordsLimit()];
