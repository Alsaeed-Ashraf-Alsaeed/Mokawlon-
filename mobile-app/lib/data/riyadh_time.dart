// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// Riyadh is UTC+3 all year: the Kingdom keeps no daylight saving.
const Duration _riyadh = Duration(hours: 3);

/// A stamp that names its zone — `Z` or an offset — is an instant, which the API sends in UTC.
final RegExp _instant = RegExp(r'(Z|[+-]\d{2}:?\d{2})$');

/// [raw] in Riyadh's wall clock as `YYYY-MM-DDTHH:MM…`, or null where it is not an instant.
String? _wall(String raw) {
  final String s = raw.trim();
  if (!_instant.hasMatch(s)) return null;
  final DateTime? at = DateTime.tryParse(s);
  return at?.toUtc().add(_riyadh).toIso8601String();
}

/// The DAY of a server instant in Riyadh, `YYYY-MM-DD`, as the site shows it. The API's stamps are
/// UTC, and cutting the string gives the UTC day, which between midnight and three in the morning
/// in Riyadh is the day before. A value that is not an instant — a stored day, a stamp from before
/// the new backend, written in local time with no zone — is cut as it is.
String riyadhDay(String raw) {
  final String s = _wall(raw) ?? raw.trim();
  return s.length >= 10 ? s.substring(0, 10) : s;
}

/// Today in Riyadh as a date (its year, month and day at the phone's own midnight), for a day picker and for «late» or
/// «under way»: the day the server's doors count from, whatever zone the phone is set to (the offer plan, §14.10; the
/// phone's own day ran up to three hours on either side of it). [now] is an instant, the phone's clock by default.
DateTime riyadhDate([DateTime? now]) {
  final DateTime at = (now ?? DateTime.now()).toUtc().add(_riyadh);
  return DateTime(at.year, at.month, at.day);
}

/// Riyadh's wall clock at [instant]: a value whose year, month, day, weekday, hour and minute read as a clock in Riyadh reads
/// them, whatever zone the phone is set to. For DRAWING a moment, never for comparing one: it is flagged UTC only so that no
/// phone's zone moves its fields again, and is not itself the instant. A site visit is a time at the site, in the Kingdom (the
/// path walk of 22 Nov 2026: «10:00 ص» picked, «7:00 ص» drawn on both phones once the API's UTC was read back as the clock).
DateTime riyadhClock(DateTime instant) => instant.toUtc().add(_riyadh);

/// The instant at which Riyadh's clock reads [year]-[month]-[day] [hour]:[minute], in UTC as the API's stamps are: what a day
/// and a time picked for Riyadh mean on any phone. A phone on UTC+1 that built the same picks as its own local time sent a
/// moment two hours off.
DateTime riyadhMoment(int year, int month, int day, [int hour = 0, int minute = 0]) =>
    DateTime.utc(year, month, day, hour, minute).subtract(_riyadh);

/// The day and the minute of a server instant in Riyadh, `YYYY-MM-DD HH:MM`; anything else as
/// [riyadhDay] treats it, to the minute where it has one.
String riyadhMinute(String raw) {
  final String s = _wall(raw) ?? raw.trim();
  return (s.length >= 16 ? s.substring(0, 16) : s).replaceFirst('T', ' ');
}
