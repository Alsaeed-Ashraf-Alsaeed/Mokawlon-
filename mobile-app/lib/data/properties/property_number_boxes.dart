// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../form_number_text.dart';

// The number boxes of the property form that are not a question of the catalogue (the area and the price), read by the shared reader ([readFormNumber]) so that the box, the sentence under it, the
// step's gate and the send cannot disagree (pwR5-PROPNUM-A). Pure.
//
// The area and the price are columns of two places (`numeric(12,2)`, `numeric(15,2)`): a third decimal is NAMED, never rounded. The price is a [NumberBoxKind.money] box, whose reader names
// a third decimal itself. The area is a [NumberBoxKind.measure] box, whose reader allows three, so [twoPlaces] names the third one with the same sentence a «ريال» box says for it.

/// The sentence for what the box holds ([text]), or null when it holds nothing the reader names. [label] is the box's own name («السعر», «مساحة الشقة»), put first as it is on a question of the catalogue.
/// Only the words of [numberBoxSentence]: no sentence of its own.
String? propertyBoxSentence(String text, NumberBoxKind kind, String label, {bool twoPlaces = false}) {
  final FormNumberReading reading = readFormNumber(text, kind);
  final NumberTextProblem? problem = reading.problem ?? (twoPlaces && reading.value != null && reading.decimals > 2 ? NumberTextProblem.thousandDot : null);
  if (problem == null) return null;
  // The third decimal of a box that holds two places is said as a «ريال» box says it: «خانتان على الأكثر بعد النقطة».
  return numberBoxSentence(problem, problem == NumberTextProblem.thousandDot ? NumberBoxKind.money : kind, label: label);
}

/// The number the box holds, or null for none: an empty box, a text that is no number, and one [propertyBoxSentence] names (which is never read as a different number).
num? propertyBoxNumber(String text, NumberBoxKind kind, {bool twoPlaces = false}) {
  final FormNumberReading reading = readFormNumber(text, kind);
  if (reading.problem != null || (twoPlaces && reading.decimals > 2)) return null;
  return reading.value;
}

/// A stored number as its box opens it, with the places it has: 4500.46 is «4500.46», 120.5 is «120.5» and 180 is «180», never «180.0» (the goods form's `_plain`).
String plainBoxNumber(num value) => value == value.roundToDouble() ? '${value.toInt()}' : '$value';
