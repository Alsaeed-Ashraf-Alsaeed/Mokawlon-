// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
// How the app writes a sum of money in words a reader sees: whole riyals grouped in thousands (pathwalk D2, 6 Dec 2026). Moved here unchanged from
// `ui/widgets/project_plan/plan_widgets.dart`, the retired payment plan's widget file, which every quote, offer and price-talk screen imported for these two
// alone (owner, 27 Nov 2026: «the payemnt plan remove it»): the plan's files can now go without taking the app's money words with them.

/// Groups an integer amount into thousands: `12000` -> `'12,000'`.
///
/// Hand-rolled rather than `NumberFormat`: `intl` is only a transitive
/// dependency here (it is not in `pubspec.yaml`), and importing a package the
/// project does not declare is how a build breaks the first time the dependency
/// tree shifts underneath it.
String formatAmount(num amount) {
  final int rounded = amount.round();
  final String digits = rounded.abs().toString();

  final StringBuffer buffer = StringBuffer();
  for (int i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buffer.write(',');
    buffer.write(digits[i]);
  }

  return rounded < 0 ? '-${buffer.toString()}' : buffer.toString();
}

/// `'12,000 ريال'`.
String formatRiyals(num amount) => '${formatAmount(amount)} ريال';
