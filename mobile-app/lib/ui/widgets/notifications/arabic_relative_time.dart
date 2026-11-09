// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// Arabic date/time formatting for the notifications inbox.
///
/// `intl` is not a dependency of this project and adding one is out of scope,
/// so the handful of strings the inbox needs are built here. That keeps the
/// grammar under our control anyway: Arabic counts nouns in four buckets
/// (1 / 2 / 3-10 / 11+), which a naive `'منذ $n دقيقة'` gets wrong for every
/// value except 11 and above.
library;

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
String arabicCounted(int count, List<String> forms) {
  if (count == 1) return forms[0];
  if (count == 2) return forms[1];
  if (count >= 3 && count <= 10) return '$count ${forms[2]}';
  return '$count ${forms[3]}';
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

/// A stable key for grouping notifications into calendar days, in local time.
int dayBucket(DateTime moment) =>
    moment.year * 10000 + moment.month * 100 + moment.day;
