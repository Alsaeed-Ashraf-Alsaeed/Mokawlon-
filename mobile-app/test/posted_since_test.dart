import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/posted_since.dart';

/// The "posted within" window, and the two properties that make it safe to put
/// in a Firestore query: it produces a `YYYY-MM-DD` string that compares
/// correctly against a stored `DateTime.now().toString()`, and "any time" is
/// not a filter at all.
void main() {
  group('cutoff', () {
    test('any time is not a filter', () {
      // `null` is what makes the caller omit the `where` clause entirely,
      // rather than sending a range that matches everything and costs an index.
      expect(kAnyTime.cutoff, isNull);
      expect(const PostedSince(0, 'x').cutoff, isNull);
      expect(const PostedSince(-3, 'x').cutoff, isNull);
    });

    test('is a zero-padded YYYY-MM-DD', () {
      for (final PostedSince option in kPostedSinceOptions) {
        final String? cutoff = option.cutoff;
        if (option.days <= 0) continue;
        expect(cutoff, isNotNull);
        expect(RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(cutoff!), isTrue,
            reason: '${option.days} produced "$cutoff"');
      }
    });

    test('sorts before every stamp written inside the window', () {
      // The whole trick: `date` is "2026-09-04 09:15:22.418000", and a bare
      // date compares lexicographically against it. A stamp from the cutoff day
      // itself must still be included, which is why the comparison is `>=` and
      // why the cutoff carries no time.
      final PostedSince week = postedSinceFor(7);
      final String cutoff = week.cutoff!;
      final DateTime justInside =
          DateTime.now().subtract(const Duration(days: 6));
      final DateTime wellOutside =
          DateTime.now().subtract(const Duration(days: 30));

      expect(justInside.toString().compareTo(cutoff) >= 0, isTrue);
      expect(wellOutside.toString().compareTo(cutoff) >= 0, isFalse);
    });

    test('a stamp from the cutoff day itself is inside the window', () {
      final PostedSince day = postedSinceFor(1);
      final String cutoff = day.cutoff!;
      // Midnight on the cutoff day — the earliest stamp that date can carry.
      expect('$cutoff 00:00:00.000000'.compareTo(cutoff) >= 0, isTrue);
    });

    test('uses local time, matching how date is written', () {
      // `DateTime.now().toString()` has no zone, so a UTC cutoff would slide
      // the window by the device's offset — three hours in Saudi Arabia.
      final DateTime local = DateTime.now().subtract(const Duration(days: 7));
      final String expected = '${local.year}-'
          '${local.month.toString().padLeft(2, '0')}-'
          '${local.day.toString().padLeft(2, '0')}';
      expect(postedSinceFor(7).cutoff, expected);
    });
  });

  group('the option list', () {
    test('offers any time first, then the site\'s four windows', () {
      // These must stay in step with SINCE_OPTIONS in webapp/src/lib/since.ts —
      // a contractor who filters "آخر أسبوع" in the browser and then opens the
      // phone has to find the same board.
      expect(kPostedSinceOptions.first, kAnyTime);
      expect(
        kPostedSinceOptions.map((PostedSince o) => o.days).toList(),
        <int>[0, 1, 7, 30, 90],
      );
    });

    test('resolves a known window and falls back to any time', () {
      // Rejecting rather than clamping, as the site does: a value no control
      // could have set behaves as "no filter", not as a filter no reset knows
      // how to clear.
      expect(postedSinceFor(30).days, 30);
      expect(postedSinceFor(99999), kAnyTime);
      expect(postedSinceFor(2), kAnyTime);
    });

    test('compares by window, so a rebuilt option still reads as selected', () {
      // The chip rows test `cubit.boardSince == option` against a fresh const
      // from the list, so equality has to be by value.
      expect(const PostedSince(7, 'x'), const PostedSince(7, 'anything else'));
      expect(const PostedSince(7, 'x') == const PostedSince(30, 'x'), isFalse);
    });
  });
}
