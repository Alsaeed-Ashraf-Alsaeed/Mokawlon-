// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/listing_model.dart' show ListingPriceUnit, ListingPriceUnitTimed;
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
///
/// The period and the unit joined it in goods B9 (goods/PLAN.md §7.5; owner GO 25 Nov 2026): «مدة الإيجار» on the rent tab and
/// «وحدة البيع» on the sale tab with ONE type, so a price order or a price range compares prices of one period, or of one unit. They
/// ride here, inside the set H1 is sent whole (`...ranges.query`), and not as new arguments of `fetchBoard`. Which tab offers each is
/// `MarketFilters`' to decide: it drops them off their tab, and H1 refuses them there.
class MarketRanges {
  const MarketRanges({
    this.priceMin,
    this.priceMax,
    this.qtyMin,
    this.brand = '',
    this.deliveryOnly = false,
    this.period,
    this.unit = '',
  });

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

  /// A hire's period, one of the six time units (`kListingPeriods`), null for every period. H1's `period`.
  final ListingPriceUnit? period;

  /// A sale's unit, a stored unit key of the chosen type («طن»), '' for every unit. H1's `unit`.
  final String unit;

  bool get any =>
      priceMin != null || priceMax != null || qtyMin != null || brand.isNotEmpty || deliveryOnly || period != null || unit.isNotEmpty;

  /// H1's querystring: only what is set.
  Map<String, String> get query => <String, String>{
        if (priceMin != null) 'priceMin': '$priceMin',
        if (priceMax != null) 'priceMax': '$priceMax',
        if (qtyMin != null) 'qtyMin': '$qtyMin',
        if (brand.isNotEmpty) 'brand': brand,
        if (deliveryOnly) 'deliveryOnly': 'true',
        // Only a time unit is a period: anything else would be a 400 from H1's enum, a board that never loads.
        if (period != null && period!.isTimed) 'period': period!.name,
        if (unit.isNotEmpty) 'unit': unit,
      };

  @override
  bool operator ==(Object other) =>
      other is MarketRanges &&
      other.priceMin == priceMin &&
      other.priceMax == priceMax &&
      other.qtyMin == qtyMin &&
      other.brand == brand &&
      other.deliveryOnly == deliveryOnly &&
      other.period == period &&
      other.unit == unit;

  @override
  int get hashCode => Object.hash(priceMin, priceMax, qtyMin, brand, deliveryOnly, period, unit);

  @override
  String toString() => 'MarketRanges($query)';
}

/// «اكتب مبلغًا من 0 إلى 100,000,000,000 ريال»: what the goods filter's price boxes say of a number past [MarketRanges.maxPrice]. It is K1's
/// owner-approved range template (`kAmountRangeFromZeroSentence`, lib/data/amount_box_text.dart) with THIS board's own ceiling, the server's (the
/// listing price's `maximum` in `backend/api/src/listing-routes.ts`, the `price` CHECK in `0090_listings.sql`): K1's own line names 100,000,000, which
/// would be false for a box that reads up to 1e11. The zero is true here, because a price of 0 is read and means no filter. A new sentence, under the
/// owner's 26 Nov 2026 «approve all of them but make sure they are descriptive».
const String kMarketPriceRangeSentence = 'اكتب مبلغًا من 0 إلى 100,000,000,000 ريال';
