// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// The "posted within the last N days" filter, shared by every board.
///
/// The Dart half of `webapp/src/lib/since.ts`. The site gained this on all four
/// of its boards and the app had no date filter at all — no
/// `isGreaterThanOrEqualTo` anywhere in `lib/` — so a contractor who filtered
/// "آخر ٢٤ ساعة" in the browser and then opened the phone found a different
/// product. The two files have to move together; the windows and the Arabic
/// labels below are the site's, verbatim.
///
/// ## Why this filter was free
///
/// Firestore requires a range filter's field to be the first `orderBy`. Every
/// board here already ordered by `date` descending, so a range on `date` rode
/// the composite indexes that existed rather than needing new ones —
/// `status + offerGroup + date DESC` served `date >= x` exactly as it served
/// the plain ordering. That is why this particular filter was the one worth
/// adding: it cost nothing to serve and nothing to index.
///
/// ## Why it compares strings
///
/// `date` is a stringified `DateTime.now()` — "2026-09-04 09:15:22.418000". A
/// `YYYY-MM-DD` prefix compares correctly against that: every stamp from that
/// day sorts after the bare date, so `>= "2026-08-07"` means "from the 7th
/// onward". Nothing here parses the stored value, which is the point — the
/// comparison is done in the type the field actually has.
library;

/// One window the board can be narrowed to.
class PostedSince {
  const PostedSince(this.days, this.label);

  /// How far back the window reaches. `0` is the "any time" option, which is
  /// not a filter at all — [cutoff] returns null for it.
  final int days;

  final String label;

  /// The `date` string a query compares against, or null for "any time".
  ///
  /// Local time, matching how `date` is written: `DateTime.now().toString()`
  /// has no zone, so a UTC cutoff would slide the window by the device's
  /// offset — three hours, in the country this ships to.
  String? get cutoff {
    if (days <= 0) return null;
    final DateTime at = DateTime.now().subtract(Duration(days: days));
    final String month = at.month.toString().padLeft(2, '0');
    final String day = at.day.toString().padLeft(2, '0');
    return '${at.year}-$month-$day';
  }

  @override
  bool operator ==(Object other) =>
      other is PostedSince && other.days == days;

  @override
  int get hashCode => days.hashCode;
}

/// The windows every board offers, widest first so "any time" is the default
/// and the list reads the way the chips are laid out.
const List<PostedSince> kPostedSinceOptions = <PostedSince>[
  PostedSince(0, 'أي وقت'),
  PostedSince(1, 'آخر ٢٤ ساعة'),
  PostedSince(7, 'آخر أسبوع'),
  PostedSince(30, 'آخر ٣٠ يوماً'),
  PostedSince(90, 'آخر ٣ أشهر'),
];

/// The default: no window, every listing.
const PostedSince kAnyTime = PostedSince(0, 'أي وقت');

/// The option [days] names, or [kAnyTime] when it names none.
///
/// Rejecting rather than clamping is deliberate, as on the site: a value no
/// control could have set should behave as "no filter", not as a filter no
/// "clear" button knows how to remove.
PostedSince postedSinceFor(int days) {
  for (final PostedSince option in kPostedSinceOptions) {
    if (option.days == days) return option;
  }
  return kAnyTime;
}
