// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// A count with its noun, in the agreement Arabic gives a number: one and two
/// are phrases of their own («مشروع واحد», «مشروعان»), three to ten take the
/// plural («5 مشاريع»), eleven to ninety-nine the accusative singular
/// («14 مشروعاً»), and a hundred and up whose last two digits are 0, 1 or 2
/// the singular again («100 مشروع»). «3 مشروع» was drawn where every count took
/// the singular (rev22, API-ONLY NIT).
///
/// [one] and [two] are whole phrases, drawn without the digit; [few], [many]
/// and [single] follow it.
String arabicCount(
  int n, {
  required String one,
  required String two,
  required String few,
  required String many,
  required String single,
}) {
  if (n == 1) return one;
  if (n == 2) return two;
  final int r = n % 100;
  if (r >= 3 && r <= 10) return '$n $few';
  if (r >= 11 && r <= 99) return '$n $many';
  return '$n $single';
}

/// «حسابي»'s count of the contractor's past projects.
String projectsCount(int n) =>
    arabicCount(n, one: 'مشروع واحد', two: 'مشروعان', few: 'مشاريع', many: 'مشروعاً', single: 'مشروع');

/// «حسابي»'s count of the projects a contractor saved.
String savedProjectsCount(int n) => arabicCount(n,
    one: 'مشروع واحد محفوظ',
    two: 'مشروعان محفوظان',
    few: 'مشاريع محفوظة',
    many: 'مشروعاً محفوظاً',
    single: 'مشروع محفوظ');

/// The count of what narrows or orders a board, as the drawers' header and the «الفلاتر» buttons say it aloud (owner, 27
/// Nov 2026, item 52): «فلتر واحد مفعّل», «فلتران مفعّلان», «3 فلاتر مفعّلة», «11 فلترًا مفعّلًا». The sentence is the
/// owner's (pathwalk round 5, COPY-FINAL), tanween written fathatan then alif.
String activeFiltersCount(int n) =>
    arabicCount(n, one: 'فلتر واحد مفعّل', two: 'فلتران مفعّلان', few: 'فلاتر مفعّلة', many: 'فلترًا مفعّلًا', single: 'فلتر مفعّل');
