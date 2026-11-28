// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
    this.hint,
    this.offers,
    this.whenTrue,
    this.forWanted = true,
    this.retired = const <String>[],
    this.missingSentence,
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

  /// The one line drawn under the question: what to enter, and an example where one helps (owner, 19 Nov 2026: «add
  /// hints below each field to describe what the field does»). Form copy only — never stored, never sent, and no
  /// validation reads it. Every question of the property catalogue has one (`property_field_hints_test.dart`); the
  /// marketplace (goods) catalogue has them where its batches have written them: B5's two, and under every question a
  /// materials or an equipment type declares itself and the machine block (B8a, B8b). The questions of the tools and
  /// spare-parts types (B8c), the other shared blocks and the «أخرى» types (B8d) are still to come, and a question
  /// without one is drawn as before.
  final String? hint;

  // WHEN A QUESTION IS ASKED (owner, 19 Nov 2026: «the details we ask should be precisely details that are only
  // related to this type»). Read by the property catalogue's `fieldsFor` / `askedFields`; the project and marketplace
  // catalogues leave all four at their defaults, so their forms are unchanged. The server never reads them: it keeps
  // what a type declares under any offer (spec_fields), and the form sends only what it asked.

  /// The offers, by enum name, this question is asked under; `null` asks it under every offer of the type. A weekend
  /// price is a nightly rental's (`['dailyRent']`), an expiring lease is a تقبيل's (`['keyMoney']`). Names rather
  /// than the enum because this class is shared with catalogues whose offers are other enums.
  final List<String>? offers;

  /// The key of a yes/no question that must be answered yes before this one is asked: مسبح مدفأ after مسبح.
  final String? whenTrue;

  /// Whether a «مطلوب» ad — a need, not a property — is asked this. A seeker has no licence number to give, no deed
  /// to read a plan number from.
  final bool forWanted;

  /// Options still valid in stored answers but never offered again by the form: the catalogue's options are
  /// append-only, so an answer that no longer fits a type is retired, not removed («يومية» for a yearly lease's
  /// payments; «عوائل» for a bed in a shared room).
  final List<String> retired;

  /// What THIS question says when it is required and nothing is answered, for the one whose label the generated
  /// «اختر {label}» / «اكتب {label}» ([missingAnswerSentence]) cannot make a sentence of: the project form's required yes/no
  /// «مطلوب التوصيل للموقع» read «اختر مطلوب التوصيل للموقع» (owner, 27 Nov 2026, through the goods lane: «حدّد إن كان التوصيل
  /// للموقع مطلوبًا»). Carried by the field, never found by its label or its key: the goods catalogue has a question with
  /// both, optional, and it never says it. `null`, the rule for every other question, keeps the generated sentence.
  final String? missingSentence;
}

/// «أخرى» — the choice every select of the property and project forms ends with (owner, 10 Nov 2026: "add
/// other with every select"). It is not one of a field's [SpecField.options] and never was: the options are
/// stored verbatim and are append-only, so «أخرى» is a reserved answer the form adds, not a catalogue edit.
const String kOtherOption = 'أخرى';

/// What a chosen «أخرى» is stored as: this prefix and then what the customer wrote («أخرى: عزل مائي»), so a
/// detail page that prints the stored value prints the words, and the flat `specs` map keeps one entry per
/// question (the API bounds its size, `kMaxProjectSpecEntries`). Bare [kOtherOption] is the half-made answer:
/// «أخرى» chosen and nothing written yet; it is held in the form and refused by [validateSpecField].
const String kOtherPrefix = 'أخرى: ';

/// The longest text after [kOtherPrefix].
const int kOtherTextMax = 100;

/// The stored answer for «أخرى» with [text] written after it; bare [kOtherOption] while it is blank.
String otherAnswer(String text) {
  final String t = text.trim();
  return t.isEmpty ? kOtherOption : '$kOtherPrefix$t';
}

/// Whether [answer] is an «أخرى» answer, written or not.
bool isOtherAnswer(Object? answer) =>
    answer is String && (answer == kOtherOption || answer.startsWith(kOtherPrefix));

/// What follows «أخرى: » in [answer] ('' when nothing does, or when it is not an «أخرى» answer).
String otherText(Object? answer) =>
    answer is String && answer.startsWith(kOtherPrefix) ? answer.substring(kOtherPrefix.length) : '';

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

/// What the SERVER refuses inside a written «أخرى» (`OTHER_FORBIDDEN`, backend/core/src/spec-filter.ts, which drops the whole answer without a word): the control characters (TAB and
/// the newline included), the bidi marks (the right-to-left and left-to-right marks, the embeddings and overrides U+202A-202E, the isolates U+2066-2069, U+061C) and the zero-width
/// marks. The box takes them out as they are typed or pasted ([withoutOtherForbidden]), and [_otherProblem] refuses an answer that still holds one (an old draft).
final RegExp kOtherForbidden = RegExp(r'[\p{Cc}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]', unicode: true);

/// The six characters a seller means as a SPACE or a line break between two words: TAB, LF, CR, VT, FF and the next-line control U+0085. Pasted between two words, taking them out joined the
/// words into one («مع\tسائق» became «معسائق»), so [withoutOtherForbidden] turns each into one space before it takes the rest of [kOtherForbidden] out.
final RegExp _otherWordBreaks = RegExp('\r\n|[\t\n\r\u000B\u000C\u0085]');

/// [text] as the box keeps it: each of the six [_otherWordBreaks] becomes ONE space (a CRLF, the line break Windows and some iPhone apps paste, ONE as well), then the rest of what the server refuses in a written «أخرى» ([kOtherForbidden]) is removed.
/// What it returns holds none of [kOtherForbidden], so the server keeps it whole.
String withoutOtherForbidden(String text) => text.replaceAll(_otherWordBreaks, ' ').replaceAll(kOtherForbidden, '');

/// The server's trim, which is JavaScript's: the white space and line terminators at both ends (`\s`). Dart's `trim` also takes the next-line character U+0085, which the server does not.
final RegExp _serverTrim = RegExp(r'^\s+|\s+$');

/// Why an «أخرى» answer is not acceptable, or null when it is a written one the server keeps: 1 to [kOtherTextMax] UTF-16 units (what `String.length` counts here and what the server counts)
/// after the trim, and none of [kOtherForbidden].
String? _otherProblem(SpecField field, String answer) {
  final String text = otherText(answer).replaceAll(_serverTrim, '');
  if (text.isEmpty) return '${field.label}: اكتب ما تقصده في «أخرى»';
  if (text.length > kOtherTextMax) return '${field.label}: نص «أخرى» أطول من المسموح';
  if (kOtherForbidden.hasMatch(text)) return '${field.label}: في نص «أخرى» رموز مخفية لا تُقبل، امسحه واكتبه من جديد';
  return null;
}

/// What a required question says when nothing is answered: «اختر {label}» for a question answered by picking (a choice, several choices, a yes or a no) and
/// «اكتب {label}» for one answered by typing (a number, a text). The goods plan's §3.2 (F14), after «أدخل {label}» said the same for both: nobody enters a choice.
///
/// A label that is already an order, «حدد الصنف», loses its «حدد» before the verb is put in front of it: «اكتب الصنف», never «اكتب حدد الصنف» (review M1).
///
/// A field that carries its own [SpecField.missingSentence] says that instead, whole: the one place every form, list and summary asks for it
/// (`validateSpecField`), so no screen builds a sentence of its own.
String missingAnswerSentence(SpecField field) {
  final String? own = field.missingSentence;
  if (own != null) return own;
  final String label = field.label.length > _labelOrder.length && field.label.startsWith(_labelOrder) ? field.label.substring(_labelOrder.length) : field.label;
  switch (field.kind) {
    case SpecKind.choice:
    case SpecKind.multiChoice:
    case SpecKind.boolean:
      return 'اختر $label';
    case SpecKind.integer:
    case SpecKind.decimal:
    case SpecKind.text:
      return 'اكتب $label';
  }
}

/// The word a label may open with that is already an order («حدد الصنف», the «أخرى» type of every goods group): a sentence that put its own verb before it
/// would give two orders in a row.
const String _labelOrder = 'حدد ';

/// The one problem to report for `field`, or null when the answer is fine.
///
/// [allowOther] is true only for the property and project catalogues, whose forms add «أخرى» to every choice
/// (see [kOtherOption]): a choice may then be «أخرى: …» as well as one of its options, a multi-choice may hold
/// one such entry among them. The marketplace catalogue leaves it false and is exactly as strict as before.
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
String? validateSpecField(SpecField field, Object? value, {bool allowOther = false}) {
  if (specAnswerMissing(value)) {
    return field.required ? missingAnswerSentence(field) : null;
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
      // A field's own options come first: a few questions already list a plain «أخرى» among them, and that
      // stays a good answer as it always was.
      if (value is String && field.options.contains(value)) return null;
      if (allowOther && isOtherAnswer(value)) return _otherProblem(field, value! as String);
      if (value is! String || !field.options.contains(value)) {
        return '${field.label}: اختر من القائمة';
      }
      return null;
    case SpecKind.multiChoice:
      if (value is! List<dynamic>) return '${field.label}: اختر من القائمة';
      int others = 0;
      for (final dynamic v in value) {
        if (v is String && field.options.contains(v)) continue;
        if (allowOther && isOtherAnswer(v)) {
          if (++others > 1) return '${field.label}: «أخرى» مرة واحدة فقط';
          final String? problem = _otherProblem(field, v as String);
          if (problem != null) return problem;
        } else if (v is! String || !field.options.contains(v)) {
          return '${field.label}: اختر من القائمة';
        }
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
