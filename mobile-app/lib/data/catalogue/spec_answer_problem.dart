// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE ONE CHECK OF A NUMBER QUESTION'S ANSWER, for the forms whose boxes KEEP what they cannot read (goods E10, PLAN-E10 §2b; the move of pathwalk's
// `propertyAnswerProblem` out of `property_schema.dart`, decided R85 and R87: the body is moved VERBATIM, only the name differs, and `propertyAnswerProblem`
// stays as a one-line delegate with its old signature). The property form and the project form both call it, and so does goods' `listingAnswerProblem` (E12b), which adds its
// own «أخرى» rules: a «4,5» the box kept is refused by the step with the box's own words, whichever form the question is on.
import '../form_number_text.dart';
import 'spec_field.dart';

/// The one problem with the answer to [field], or null: the shared check ([validateSpecField]) with «أخرى: …» a good answer, and a number the box KEPT and could not read (every form's number boxes keep what
/// they cannot read) refused by name (pwR5-PROPNUM-A). The property and project forms call it as it stands; goods' `listingAnswerProblem` calls it too and adds its own «أخرى» rules.
///
/// A number the box KEPT and named: a String holding a mark or a second point («4,5», «1.2.3»), and the numbers the shared check reads as something else: «10.000» in a «ريال» question (it
/// parses as 10.0 and the shared check passes it), a stored 10.125 in a «ريال» question. Said by name with the label, before the shared check, which has no sentence for them. A String that is no number at all
/// keeps the shared sentence. A whole-number question that holds a fraction («2.5» bathrooms) is said after it: the shared check reads a number and a range, never whether it is whole, and the server refuses a
/// fraction there (`400 spec_not_whole`). A fraction is a DOUBLE, whole-valued or not: «4.000» typed in the box is 4.0, and a seller who writes thousands with a dot means four thousand, so it is refused,
/// never read as 4. A numeric String with a digit after its point is a fraction here too; «4500.» (a bare point) is whole.
String? specAnswerProblem(SpecField field, Object? value) {
  final NumberBoxKind? numberKind = specNumberKind(field);
  if (numberKind != null && !specAnswerMissing(value) && (value is String || (value is num && numberKind == NumberBoxKind.money))) {
    final NumberTextProblem? named = readFormNumber('$value', numberKind).problem;
    if (named != null && named != NumberTextProblem.fraction) return numberBoxSentence(named, numberKind, label: field.label);
  }
  final String? problem = validateSpecField(field, value, allowOther: true);
  if (problem != null) return problem;
  if (field.kind == SpecKind.integer) {
    final bool fraction = value is double || (value is String && RegExp(r'\.\d').hasMatch(value) && num.tryParse(value) != null);
    if (fraction) return '${field.label}: أدخل رقمًا صحيحًا بلا كسور';
  }
  return null;
}
