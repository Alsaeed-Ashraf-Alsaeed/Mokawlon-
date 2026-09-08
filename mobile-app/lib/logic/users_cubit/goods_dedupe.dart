// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/models/good_model.dart';

/// Collapses reposts out of the goods feed as it is paginated.
///
/// ## What it is for
///
/// The goods board is the largest content pool in the app — around 880
/// listings — and it is ordered `date desc`, so the cheapest way for a seller
/// to stay visible is to post the same listing again. They do. One Jeddah
/// contractor's "مقاولات عامه جده مكه" held five of the newest twenty-five
/// slots by itself, and several others repeat two or three times.
///
/// The result reads as a spam board rather than a marketplace, to customers and
/// to App Review alike: it is a large part of why the app was read as a
/// classifieds aggregator under Guideline 4.2.2, which refuses apps that are
/// "primarily marketing materials, advertisements ... content aggregators".
///
/// ## Why collapsing rather than deleting
///
/// The listings belong to real sellers who are entitled to keep them, and
/// nothing here writes to Firestore. Because the query is newest-first, the
/// copy that survives is the most recent one — which is the one the seller
/// reposted in order to have seen. Turning this off restores the old feed
/// exactly; no data is lost and none is rewritten.
///
/// ## Scope
///
/// One instance per feed list, cleared whenever that list is. It has to persist
/// across pages, because the duplicates are usually pages apart: a repost from
/// March and its original from December are 200 listings away from each other,
/// so a per-page filter would catch almost none of them.
class GoodsDedupe {
  final Set<String> _seen = <String>{};

  /// How many listings have been admitted so far. Diagnostics only.
  int get seenCount => _seen.length;

  void clear() => _seen.clear();

  /// Whether [good] is the first listing this seller has shown under this
  /// title — and records it either way.
  ///
  /// Keyed on seller **and** title together, never on title alone: two
  /// different suppliers both selling "حديد تسليح" are two real listings, and
  /// collapsing them would hide a competitor's stock instead of a repost.
  ///
  /// The title is compared with its whitespace squeezed and its case folded,
  /// because a repost is usually retyped rather than copied — `'مقاولات عامه '`
  /// and `'مقاولات  عامه'` are the same listing to everybody except a string
  /// comparison. Arabic has no case, but the fold costs nothing and the field
  /// accepts Latin text too.
  ///
  /// An untitled listing is never collapsed. An empty key would make every
  /// untitled listing by one seller a duplicate of the first, and "untitled" is
  /// a data-quality problem rather than a repost.
  bool admit(GoodModel good) {
    final String title =
        good.name.trim().replaceAll(RegExp(r'\s+'), ' ').toLowerCase();
    if (title.isEmpty) return true;
    return _seen.add('${good.phone}|$title');
  }
}
