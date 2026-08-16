/// Tolerant coercion helpers shared by every `fromJson` in the data layer.
///
/// Firestore documents in production are not schema-checked: fields go missing,
/// and numeric-looking values are sometimes stored as `String`, sometimes as
/// `int`, sometimes as `double`. Assigning those straight into non-nullable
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
