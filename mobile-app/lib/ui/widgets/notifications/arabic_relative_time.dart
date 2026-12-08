// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// Arabic date/time formatting for the notifications inbox.
///
/// `intl` is not a dependency of this project and adding one is out of scope,
/// so the handful of strings the inbox needs are built here. That keeps the
/// grammar under our control anyway: Arabic counts nouns in four buckets
/// (1 / 2 / 3-10 / 11+), which a naive `'منذ $n دقيقة'` gets wrong for every
/// value except 11 and above.
library;

import '../../../data/riyadh_time.dart';

const List<String> _weekdays = <String>[
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
  'الأحد',
];

const List<String> _months = <String>[
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

// [singular, dual, 3-10, 11+]
const List<String> _minuteForms = <String>[
  'دقيقة',
  'دقيقتين',
  'دقائق',
  'دقيقة',
];
const List<String> arabicHourForms = <String>['ساعة', 'ساعتين', 'ساعات', 'ساعة'];
const List<String> arabicDayForms = <String>['يوم', 'يومين', 'أيام', 'يومًا'];
const List<String> _monthForms = <String>['شهر', 'شهرين', 'أشهر', 'شهرًا'];
const List<String> _yearForms = <String>['سنة', 'سنتين', 'سنوات', 'سنة'];

/// Applies the Arabic counted-noun rules to [count].
///
/// 1 and 2 have their own words and drop the numeral entirely
/// ("دقيقة", "دقيقتين"); 3-10 take the broken plural ("5 دقائق"); 11 and above
/// go back to the singular ("15 دقيقة").
///
/// Past a hundred the last two digits decide, as they do when the number is read
/// out: «103 تقييمات», «112 تقييمًا»; and 100, 101, 102, 200, 1000 take the plain
/// singular, «100 تقييم», never «100 تقييمًا», because the noun after مئة and ألف
/// is in the genitive and loses its tanween (rating's note, 15 Nov 2026; their
/// `ratingsCounted` counts ratings by the same rules, and a test holds the two
/// together). The plain singular is the last form without its tanween. Zero
/// takes it too («0 تقييم»), though no caller asks for zero today.
String arabicCounted(int count, List<String> forms) {
  if (count == 1) return forms[0];
  if (count == 2) return forms[1];
  final int tail = count % 100;
  if (tail >= 3 && tail <= 10) return '$count ${forms[2]}';
  if (tail >= 11) return '$count ${forms[3]}';
  return '$count ${_withoutTanween(forms[3])}';
}

/// «تقييمًا» → «تقييم», «خطأً» → «خطأ»; a word with no tanween («دقيقة») comes back as it is. The fathatan is written either
/// before the alif or after it, and both are found in this app's words.
String _withoutTanween(String word) {
  const String fathatan = 'ً', alif = 'ا';
  if (word.endsWith('$fathatan$alif') || word.endsWith('$alif$fathatan')) return word.substring(0, word.length - 2);
  if (word.endsWith(fathatan)) return word.substring(0, word.length - 1);
  return word;
}

/// "الآن", "منذ 5 دقائق", "منذ ساعتين", ...
///
/// [now] exists so this is testable and so a whole list can be formatted
/// against a single instant.
String arabicRelativeTime(DateTime moment, {DateTime? now}) {
  final DateTime reference = now ?? DateTime.now();
  Duration elapsed = reference.difference(moment);

  // A device clock that runs behind the server (or a serverTimestamp that has
  // not resolved yet) must read as "just now", never as a negative age.
  if (elapsed.isNegative) elapsed = Duration.zero;

  if (elapsed.inMinutes < 1) return 'الآن';
  if (elapsed.inMinutes < 60) {
    return 'منذ ${arabicCounted(elapsed.inMinutes, _minuteForms)}';
  }
  if (elapsed.inHours < 24) {
    return 'منذ ${arabicCounted(elapsed.inHours, arabicHourForms)}';
  }
  if (elapsed.inDays < 30) {
    return 'منذ ${arabicCounted(elapsed.inDays, arabicDayForms)}';
  }
  if (elapsed.inDays < 365) {
    return 'منذ ${arabicCounted(elapsed.inDays ~/ 30, _monthForms)}';
  }
  return 'منذ ${arabicCounted(elapsed.inDays ~/ 365, _yearForms)}';
}

/// The header shown above a day's group of notifications:
/// "اليوم", "أمس", a weekday name within the last week, then "12 مارس 2026".
String arabicDayLabel(DateTime moment, {DateTime? now}) {
  final DateTime reference = now ?? DateTime.now();
  final DateTime today =
      DateTime(reference.year, reference.month, reference.day);
  final DateTime day = DateTime(moment.year, moment.month, moment.day);

  // Whole calendar days, not hours: 23:00 yesterday and 01:00 today are one day
  // apart even though only two hours passed.
  final int daysAgo = today.difference(day).inDays;

  if (daysAgo <= 0) return 'اليوم';
  if (daysAgo == 1) return 'أمس';
  if (daysAgo < 7) return arabicWeekday(day);
  return arabicFullDate(day);
}

/// `DateTime.weekday` is 1 = Monday .. 7 = Sunday.
String arabicWeekday(DateTime moment) {
  final int index = moment.weekday - 1;
  if (index < 0 || index >= _weekdays.length) return '';
  return _weekdays[index];
}

String arabicMonth(int month) {
  if (month < 1 || month > _months.length) return '';
  return _months[month - 1];
}

/// "12 مارس 2026".
String arabicFullDate(DateTime moment) =>
    '${moment.day} ${arabicMonth(moment.month)} ${moment.year}';

final RegExp _isoDay = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

/// A day the server sends, a stored `YYYY-MM-DD` or an instant, as a sentence says a date: «22 نوفمبر 2027», the day in Riyadh
/// ([riyadhDay]). A blank value is ''; a value that is not a date comes back as it was sent, so nothing is lost. The licence rows,
/// the نفاذ date, the ratings and the moderator's path wrote «ينتهي الترخيص في 2027-11-22» inside an Arabic sentence, where every
/// other date in the app names its month (F-sweep F30).
String arabicDayOf(String raw) {
  final String day = riyadhDay(raw);
  final RegExpMatch? m = _isoDay.firstMatch(day);
  final int month = m == null ? 0 : int.parse(m[2]!);
  if (m == null || month < 1 || month > 12) return raw.trim();
  return '${int.parse(m[3]!)} ${arabicMonth(month)} ${m[1]}';
}

/// A stable key for grouping notifications into calendar days, in local time.
int dayBucket(DateTime moment) =>
    moment.year * 10000 + moment.month * 100 + moment.day;
