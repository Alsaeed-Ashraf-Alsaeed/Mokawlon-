// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// One question, and one answer in a document's `specs` map.
///
/// This started inside `properties/property_schema.dart` and moved here when
/// the marketplace grew a catalogue of its own. The two catalogues are
/// separate — a villa and a tower crane share no questions — but they must
/// share the *shape* of a question, because `SpecFieldInput` renders any
/// [SpecField] as a form control and a second, structurally identical class
/// would mean a second, structurally identical widget.
///
/// `property_schema.dart` re-exports both declarations, so every file that
/// imported them from there still compiles unchanged.
library;

/// How one question is asked and stored.
enum SpecKind { integer, decimal, boolean, choice, multiChoice, text }

/// One question in a type's form, and one entry in the document's `specs` map.
class SpecField {
  const SpecField({
    required this.key,
    required this.label,
    required this.kind,
    this.options = const <String>[],
    this.unit,
    this.min,
    this.max,
    this.required = false,
  });

  /// The `specs` map key. Latin, stable, never renamed once documents carry it
  /// — renaming a key orphans every stored answer, the `AllCities` rule again.
  final String key;

  /// The question, as the form shows it.
  final String label;

  final SpecKind kind;

  /// The answers a [SpecKind.choice] / [SpecKind.multiChoice] field offers.
  /// Stored verbatim (Arabic), so they are append-only too.
  final List<String> options;

  /// Drawn after the input: 'م²'، 'م'، 'سنة'.
  final String? unit;

  /// Bounds for numeric kinds. Checked by each catalogue's `validateSpecs` —
  /// the rules cannot see inside the map, so this is a client + admin check by
  /// design.
  final num? min;
  final num? max;

  final bool required;
}

/// Whether an answer counts as given.
///
/// Shared because both catalogues need the same reading of "missing": an empty
/// string is a field the user tabbed through, and an empty list is a
/// multi-choice nobody ticked. Treating either as an answer is how a required
/// question passes with nothing in it.
bool specAnswerMissing(Object? value) =>
    value == null ||
    (value is String && value.trim().isEmpty) ||
    (value is List<dynamic> && value.isEmpty);

/// The one problem to report for `field`, or null when the answer is fine.
///
/// Returns a single Arabic sentence, the house style for every form in this
/// app: a list of errors is a list nobody reads, and the first one is the one
/// the user is about to fix.
///
/// The wording is exactly what `validateSpecs` in `property_schema.dart` has
/// always produced, because that feature is shipped and its messages are what
/// users have learned to read. This exists so the marketplace catalogue says
/// the same things rather than inventing a second dialect, and so the property
/// catalogue could adopt it without changing a single string.
///
/// Each catalogue wraps this in its own `validateSpecs`, which adds the map
/// size ceiling and iterates `fieldsFor(...)`.
String? validateSpecField(SpecField field, Object? value) {
  if (specAnswerMissing(value)) {
    return field.required ? 'أدخل ${field.label}' : null;
  }

  switch (field.kind) {
    case SpecKind.integer:
    case SpecKind.decimal:
      final num? number = value is num ? value : num.tryParse('$value');
      if (number == null || !number.isFinite) {
        return '${field.label}: أدخل رقمًا صحيحًا';
      }
      if (field.min != null && number < field.min!) {
        return '${field.label}: أقل قيمة ${field.min}';
      }
      if (field.max != null && number > field.max!) {
        return '${field.label}: أعلى قيمة ${field.max}';
      }
      return null;
    case SpecKind.choice:
      if (value is! String || !field.options.contains(value)) {
        return '${field.label}: اختر من القائمة';
      }
      return null;
    case SpecKind.multiChoice:
      if (value is! List<dynamic> ||
          value.any(
              (dynamic v) => v is! String || !field.options.contains(v))) {
        return '${field.label}: اختر من القائمة';
      }
      return null;
    case SpecKind.boolean:
      if (value is! bool) return '${field.label}: قيمة غير صالحة';
      return null;
    case SpecKind.text:
      if (value is! String || value.length > 500) {
        return '${field.label}: نص أطول من المسموح';
      }
      return null;
  }
}
