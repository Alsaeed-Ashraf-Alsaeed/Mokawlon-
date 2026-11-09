// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../properties/board_ranges.dart';

/// The market board's «المزيد» set — the price window, a quantity floor and «التوصيل متوفر فقط» —
/// as H1 takes them (`priceMin`, `priceMax`, `qtyMin`, `deliveryOnly`) and as the site's board
/// sends them, under every order (webapp/src/app/marketplace/(board)/page.tsx, `posInt`).
///
/// Before this the app sent the price window only under a price order, with a floor of 1 that
/// hid every listing «السعر عند الطلب», and narrowed each fetched page itself for the rest, so a
/// rare match showed an empty board until every page was in. The server has answered all four
/// since the board moved to it. The property board's twin is [BoardRanges].
class MarketRanges {
  const MarketRanges({this.priceMin, this.priceMax, this.qtyMin, this.deliveryOnly = false});

  /// What the sheet's fields held, read by the site's rule ([boardWholeNumber]).
  factory MarketRanges.typed({
    String priceMin = '',
    String priceMax = '',
    String qtyMin = '',
    bool deliveryOnly = false,
  }) =>
      MarketRanges(
        priceMin: boardWholeNumber(priceMin, maxPrice),
        priceMax: boardWholeNumber(priceMax, maxPrice),
        qtyMin: boardWholeNumber(qtyMin, maxQty),
        deliveryOnly: deliveryOnly,
      );

  static const MarketRanges none = MarketRanges();

  /// The site's bounds for the market board (`posInt` in its page.tsx).
  static const int maxPrice = 100000000000;
  static const int maxQty = 100000000;

  final int? priceMin, priceMax, qtyMin;
  final bool deliveryOnly;

  bool get any => priceMin != null || priceMax != null || qtyMin != null || deliveryOnly;

  /// H1's querystring: only what is set.
  Map<String, String> get query => <String, String>{
        if (priceMin != null) 'priceMin': '$priceMin',
        if (priceMax != null) 'priceMax': '$priceMax',
        if (qtyMin != null) 'qtyMin': '$qtyMin',
        if (deliveryOnly) 'deliveryOnly': 'true',
      };

  @override
  bool operator ==(Object other) =>
      other is MarketRanges &&
      other.priceMin == priceMin &&
      other.priceMax == priceMax &&
      other.qtyMin == qtyMin &&
      other.deliveryOnly == deliveryOnly;

  @override
  int get hashCode => Object.hash(priceMin, priceMax, qtyMin, deliveryOnly);

  @override
  String toString() => 'MarketRanges($query)';
}
