// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../properties/board_ranges.dart';

/// The market board's «المزيد» set — the price window, a quantity floor, the brand and «التوصيل
/// متوفر فقط» — as H1 takes them (`priceMin`, `priceMax`, `qtyMin`, `brand`, `deliveryOnly`), under
/// every order. The price window and the floor are read by the site's rule
/// (webapp/src/app/marketplace/(board)/page.tsx, `posInt`).
///
/// The brand joined it on 17 Nov 2026 (the owner: the goods board's drawer, «cover everything»). It
/// was a `contains` over the pages already fetched, so a rare brand showed an empty board until every
/// page was scrolled in; H1 now matches it from its first letters on the server (0478: «سامس» finds
/// «سامسونج»), folded there by `ar_fold`.
///
/// Before this the app sent the price window only under a price order, with a floor of 1 that
/// hid every listing «السعر عند الطلب», and narrowed each fetched page itself for the rest, so a
/// rare match showed an empty board until every page was in. The server has answered every one
/// since the board moved to it. The property board's twin is [BoardRanges].
class MarketRanges {
  const MarketRanges({this.priceMin, this.priceMax, this.qtyMin, this.brand = '', this.deliveryOnly = false});

  /// What the sheet's fields held, read by the site's rule ([boardWholeNumber]).
  factory MarketRanges.typed({
    String priceMin = '',
    String priceMax = '',
    String qtyMin = '',
    String brand = '',
    bool deliveryOnly = false,
  }) =>
      MarketRanges(
        priceMin: boardWholeNumber(priceMin, maxPrice),
        priceMax: boardWholeNumber(priceMax, maxPrice),
        qtyMin: boardWholeNumber(qtyMin, maxQty),
        brand: typedBrand(brand),
        deliveryOnly: deliveryOnly,
      );

  /// The brand as typed, made one the server takes: blanks at either end gone and runs of them one
  /// space (as `ar_fold` reads it), and no more than [maxBrand] code points — H1 refuses a longer
  /// one with a 400, which would be a board that never loads. Blanks only are no brand.
  static String typedBrand(String raw) {
    final String tidy = raw.trim().replaceAll(RegExp(r'\s+'), ' ');
    final List<int> runes = tidy.runes.toList();
    return runes.length <= maxBrand ? tidy : String.fromCharCodes(runes.take(maxBrand)).trimRight();
  }

  static const MarketRanges none = MarketRanges();

  /// The site's bounds for the market board (`posInt` in its page.tsx).
  static const int maxPrice = 100000000000;
  static const int maxQty = 100000000;

  /// H1's `brand` schema: `maxLength: 60`.
  static const int maxBrand = 60;

  final int? priceMin, priceMax, qtyMin;

  /// From its first letters, '' for every brand.
  final String brand;
  final bool deliveryOnly;

  bool get any => priceMin != null || priceMax != null || qtyMin != null || brand.isNotEmpty || deliveryOnly;

  /// H1's querystring: only what is set.
  Map<String, String> get query => <String, String>{
        if (priceMin != null) 'priceMin': '$priceMin',
        if (priceMax != null) 'priceMax': '$priceMax',
        if (qtyMin != null) 'qtyMin': '$qtyMin',
        if (brand.isNotEmpty) 'brand': brand,
        if (deliveryOnly) 'deliveryOnly': 'true',
      };

  @override
  bool operator ==(Object other) =>
      other is MarketRanges &&
      other.priceMin == priceMin &&
      other.priceMax == priceMax &&
      other.qtyMin == qtyMin &&
      other.brand == brand &&
      other.deliveryOnly == deliveryOnly;

  @override
  int get hashCode => Object.hash(priceMin, priceMax, qtyMin, brand, deliveryOnly);

  @override
  String toString() => 'MarketRanges($query)';
}
