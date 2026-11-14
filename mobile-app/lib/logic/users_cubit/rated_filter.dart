// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/foundation.dart';

/// «الأفضل تقييماً»'s filters (the owner, 14 Nov 2026, first-hand: «in the all contractors best rated ones the page does not
/// have any filtering add all the filters available»): the directory's filters (C1) that go with the rating order, in the
/// site's own words (webapp/src/components/ContractorFilters.tsx): the trade, the place (a city or a whole region), a rating
/// floor and the verified accounts only. The joined-since window is not one of them: the site leaves it out with the rating
/// order too («غير متاح مع تصفية التقييم — الترتيب بالتقييم»).
@immutable
class RatedFilter {
  const RatedFilter({this.trade, this.place, this.minRating, this.verifiedOnly = false});

  /// A trade's label from `jobs`; null for «كل التخصصات».
  final String? trade;

  /// A city's or a region's name; null for «كل المناطق».
  final String? place;

  /// One of [ratingSteps]' floors; null for «أي تقييم».
  final double? minRating;

  /// «الحسابات الموثّقة فقط».
  final bool verifiedOnly;

  static const RatedFilter none = RatedFilter();

  /// The floors offered, highest first, each with the site's words (ContractorFilters.tsx's RATING_STEPS).
  static const List<(double, String)> ratingSteps = <(double, String)>[
    (4.5, '٤٫٥ نجوم فأعلى'),
    (4, '٤ نجوم فأعلى'),
    (3, '٣ نجوم فأعلى'),
  ];

  static const String anyTrade = 'كل التخصصات';
  static const String anyPlace = 'كل المناطق';
  static const String anyRating = 'أي تقييم';
  static const String verifiedLabel = 'الحسابات الموثّقة فقط';
  static const String clearLabel = 'مسح الفلاتر';

  /// The words of [minRating]'s floor, or [anyRating].
  String get ratingLabel {
    for (final (double floor, String label) in ratingSteps) {
      if (floor == minRating) return label;
    }
    return anyRating;
  }

  bool get isNone => trade == null && place == null && minRating == null && !verifiedOnly;

  /// The list this filter reads, as one key: a page of one filter is never continued under another.
  String get key => '$trade|$place|$minRating|$verifiedOnly';

  RatedFilter copyWith({
    String? Function()? trade,
    String? Function()? place,
    double? Function()? minRating,
    bool? verifiedOnly,
  }) =>
      RatedFilter(
        trade: trade == null ? this.trade : trade(),
        place: place == null ? this.place : place(),
        minRating: minRating == null ? this.minRating : minRating(),
        verifiedOnly: verifiedOnly ?? this.verifiedOnly,
      );

  @override
  bool operator ==(Object other) =>
      other is RatedFilter &&
      other.trade == trade &&
      other.place == place &&
      other.minRating == minRating &&
      other.verifiedOnly == verifiedOnly;

  @override
  int get hashCode => Object.hash(trade, place, minRating, verifiedOnly);

  @override
  String toString() => 'RatedFilter($key)';
}
