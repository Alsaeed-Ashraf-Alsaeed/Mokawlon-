// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// CLOCK-2027 (offrw, pathwalk's review-dates F1): the page's minute clock reads the APP's clock, `quoteNow`, wherever it was not given a moment of its
// own. It once fell back to `DateTime.now()`, so a test that pinned `quoteNow` was not heard by the page, and from 1 January 2027 17 rows went red.
// `quoteNow` is `DateTime.now` in production, so the page reads the same moment there. Every moment below is written here by hand, in a year (2031) no
// real clock stands in, never read back from the code under test.
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/quotes/minute_clock.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' as terms;

void main() {
  final DateTime pinned = DateTime.utc(2031, 6, 10, 9);
  late DateTime Function() wasNow;
  setUp(() {
    wasNow = terms.quoteNow;
    terms.quoteNow = () => pinned;
  });
  tearDown(() => terms.quoteNow = wasNow);

  /// Draws nothing, and tells [seen] the moment [MinuteClockScope.nowOf] gives at its place in the tree, on every build.
  Widget probe(List<DateTime> seen) => Builder(builder: (BuildContext context) {
        seen.add(MinuteClockScope.nowOf(context));
        return const SizedBox.shrink();
      });

  testWidgets('CLOCK-2027 row 2: outside any scope, nowOf is the app\'s clock (quoteNow), not the phone\'s', (tester) async {
    final List<DateTime> seen = <DateTime>[];
    await tester.pumpWidget(probe(seen));
    expect(seen, <DateTime>[pinned]);
  });

  testWidgets('CLOCK-2027 row 3: under a scope given no moment, nowOf is the app\'s clock (quoteNow), not the phone\'s', (tester) async {
    final List<DateTime> seen = <DateTime>[];
    await tester.pumpWidget(MinuteClockScope(child: probe(seen)));
    expect(seen, <DateTime>[pinned]);
  });

  testWidgets('CLOCK-2027 row 3b: that clock is read afresh at each minute, so a clock that moved is heard at the next tick', (tester) async {
    final List<DateTime> seen = <DateTime>[];
    await tester.pumpWidget(MinuteClockScope(child: probe(seen)));
    terms.quoteNow = () => DateTime.utc(2031, 6, 10, 9, 7);
    await tester.pump(kMinuteTick);
    expect(seen, <DateTime>[pinned, DateTime.utc(2031, 6, 10, 9, 7)]);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('CLOCK-2027 row 3c: a MinuteClock with no scope above it and no moment of its own draws against the app\'s clock', (tester) async {
    final List<DateTime> seen = <DateTime>[];
    await tester.pumpWidget(MinuteClock(builder: (BuildContext context, DateTime now) {
      seen.add(now);
      return const SizedBox.shrink();
    }));
    expect(seen, <DateTime>[pinned]);
  });

  testWidgets('CONTROL: a moment GIVEN to the scope still wins over the app\'s clock, and moves on by a minute at the tick', (tester) async {
    final List<DateTime> seen = <DateTime>[];
    final DateTime given = DateTime.utc(2030, 1, 2, 3, 4);
    await tester.pumpWidget(MinuteClockScope(now: given, child: probe(seen)));
    await tester.pump(kMinuteTick);
    expect(seen, <DateTime>[given, DateTime.utc(2030, 1, 2, 3, 5)]);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
