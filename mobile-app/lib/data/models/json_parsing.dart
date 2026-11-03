// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// Tolerant coercion helpers shared by every `fromJson` in the data layer.
///
/// Written for Firestore documents, which were not schema-checked: fields went
/// missing, and numeric-looking values were sometimes stored as `String`,
/// sometimes as `int`, sometimes as `double`. Assigning those straight into non-nullable
/// model fields throws inside `.map()` and takes down a whole page, so every
/// model funnels its reads through these helpers instead.
library;

/// Reads [value] as a `String`.
///
/// Numbers and booleans are stringified rather than rejected, which covers the
/// fields that are semantically numeric but stored as text (`hourlyRate`,
/// `stars`, `price`) and may legitimately arrive as either type.
String asString(dynamic value, {String fallback = ''}) {
  if (value == null) return fallback;
  if (value is String) return value;
  if (value is num) {
    if (!value.isFinite) return fallback;
    return value.toString();
  }
  if (value is bool) return value.toString();
  return fallback;
}

/// Reads [value] as a `String`, falling back when it is missing *or* empty.
String asNonEmptyString(dynamic value, {required String fallback}) {
  final String result = asString(value);
  return result.isEmpty ? fallback : result;
}

/// Reads [value] as a finite `num`.
///
/// Accepts numbers, numeric strings and booleans. Non-finite values (`NaN`,
/// `Infinity` — which older builds wrote into `commulativeRating`) are treated
/// as corrupt and replaced by [fallback].
num asNum(dynamic value, {num fallback = 0}) {
  if (value is num) return value.isFinite ? value : fallback;
  if (value is bool) return value ? 1 : 0;
  if (value is String) {
    final num? parsed = num.tryParse(value.trim());
    if (parsed != null && parsed.isFinite) return parsed;
  }
  return fallback;
}

/// Reads [value] as a finite `double`.
double asDouble(dynamic value, {double fallback = 0}) =>
    asNum(value, fallback: fallback).toDouble();

/// Reads [value] as a finite `num`, preserving the difference between "absent"
/// (`null`) and "present but corrupt" (returns [corruptFallback]).
///
/// Nullability is load-bearing here: the UI uses `commulativeRating == null` to
/// mean "not rated yet" and force-unwraps it everywhere else, so a stored `NaN`
/// must not become `null`.
num? asNullableNum(dynamic value, {num corruptFallback = 0}) {
  if (value == null) return null;
  if (value is num) return value.isFinite ? value : corruptFallback;
  if (value is String && value.trim().isEmpty) return null;
  return asNum(value, fallback: corruptFallback);
}

/// Reads [value] as a `bool`, accepting the `0`/`1` and `'true'`/`'false'`
/// encodings that legacy documents contain.
bool asBool(dynamic value, {bool fallback = false}) {
  if (value is bool) return value;
  if (value is num) return value != 0;
  if (value is String) {
    final String normalized = value.trim().toLowerCase();
    if (normalized == 'true') return true;
    if (normalized == 'false') return false;
  }
  return fallback;
}

/// Reads [value] as a growable `List`.
///
/// Always returns a fresh growable list: the UI mutates `services`,
/// `assessments` and `projects` in place after deserialization.
List<dynamic> asList(dynamic value) {
  if (value is List) return List<dynamic>.from(value);
  if (value is Iterable) return value.toList();
  return <dynamic>[];
}

/// Reads a price out of the free text a seller actually typed, or `null` when
/// no usable number is in it.
///
/// The old approach — strip everything but `[0-9.]` and parse the residue —
/// had two failure modes with real listings behind them:
///
/// * digit groups CONCATENATED: "من 500 إلى 1000 ريال" became `5001000`, a
///   fictional five-million-riyal listing sorted to the top of الأعلى سعرًا;
/// * Arabic-Indic digits vanished entirely: "٥٠٠٠ ريال" — typed on the
///   keyboard most of this app's users hold — parsed as `null` and sank to
///   the bottom of both price sorts as "unpriced".
///
/// This reads the FIRST number in the text (a range sorts by its lower
/// bound), folds ٠-٩ and ۰-۹ into ASCII first, and treats separator groups of
/// exactly three digits ("5,000", "٥٬٠٠٠", "5.000.000") as thousands marks.
num? parseLoosePrice(String raw) {
  final String trimmed = raw.trim();
  if (trimmed.isEmpty) return null;

  // Fold Arabic-Indic (٠-٩) and Eastern Arabic (۰-۹) digits into ASCII, and
  // the Arabic decimal/thousands separators into their ASCII equivalents.
  final StringBuffer folded = StringBuffer();
  for (final int rune in trimmed.runes) {
    if (rune >= 0x0660 && rune <= 0x0669) {
      folded.writeCharCode(rune - 0x0660 + 0x30);
    } else if (rune >= 0x06F0 && rune <= 0x06F9) {
      folded.writeCharCode(rune - 0x06F0 + 0x30);
    } else if (rune == 0x066B) {
      folded.write('.'); // ٫ Arabic decimal separator
    } else if (rune == 0x066C || rune == 0x0027) {
      folded.write(','); // ٬ Arabic thousands separator
    } else {
      folded.writeCharCode(rune);
    }
  }

  final RegExpMatch? match =
      RegExp(r'\d+(?:[.,]\d+)*').firstMatch(folded.toString());
  if (match == null) return null;
  String number = match.group(0)!;

  // Every comma with a three-digit group after it is a thousands mark;
  // anything else comma-shaped is a decimal comma.
  if (number.contains(',')) {
    final bool thousands =
        RegExp(r'^\d{1,3}(?:,\d{3})+(?:\.\d+)?$').hasMatch(number);
    number = thousands ? number.replaceAll(',', '') : number.replaceAll(',', '.');
  }
  // "5.000.000" is European-style thousands; "1.2.3" is not a number at all.
  if ('.'.allMatches(number).length > 1) {
    if (!RegExp(r'^\d{1,3}(?:\.\d{3})+$').hasMatch(number)) return null;
    number = number.replaceAll('.', '');
  }

  final num? parsed = num.tryParse(number);
  if (parsed == null || !parsed.isFinite || parsed <= 0) return null;
  return parsed;
}
