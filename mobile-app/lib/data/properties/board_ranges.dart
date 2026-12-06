// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/// The property board's six ranges — price, area, rooms, bathrooms — as G1 takes them
/// (`priceMin`, `priceMax`, `areaMin`, `areaMax`, `rooms`, `baths`) and as the site's board sends
/// them, under every order (main2's parity sweep, rule 4).
///
/// Before this the app sent the price window only under a price order and narrowed each fetched
/// page itself for the rest, so a filter that matched three adverts in four hundred showed an
/// empty list until the user had scrolled every page in, and the page bought each of them. The
/// server has answered all six since the board moved to it; the narrowing is its job.
class BoardRanges {
  const BoardRanges({this.priceMin, this.priceMax, this.areaMin, this.areaMax, this.rooms, this.baths});

  /// What the four fields of «الفلاتر» held, read by the site's rule ([boardWholeNumber]).
  factory BoardRanges.typed({
    String priceMin = '',
    String priceMax = '',
    String areaMin = '',
    String areaMax = '',
    String rooms = '',
    String baths = '',
  }) =>
      BoardRanges(
        priceMin: boardWholeNumber(priceMin, maxPrice),
        priceMax: boardWholeNumber(priceMax, maxPrice),
        areaMin: boardWholeNumber(areaMin, maxArea),
        areaMax: boardWholeNumber(areaMax, maxArea),
        rooms: boardWholeNumber(rooms, maxCount),
        baths: boardWholeNumber(baths, maxCount),
      );

  static const BoardRanges none = BoardRanges();

  /// The site's bounds (`posInt` in webapp/src/app/properties/(board)/page.tsx); G1 refuses a
  /// rooms or bathrooms threshold past 50, so a number past it would turn the board into an error.
  static const int maxPrice = 100000000000;
  static const int maxArea = 10000000;
  static const int maxCount = 50;

  final int? priceMin, priceMax, areaMin, areaMax, rooms, baths;

  bool get any =>
      priceMin != null || priceMax != null || areaMin != null || areaMax != null || rooms != null || baths != null;

  /// G1's querystring: only what is set.
  Map<String, String> get query => <String, String>{
        if (priceMin != null) 'priceMin': '$priceMin',
        if (priceMax != null) 'priceMax': '$priceMax',
        if (areaMin != null) 'areaMin': '$areaMin',
        if (areaMax != null) 'areaMax': '$areaMax',
        if (rooms != null) 'rooms': '$rooms',
        if (baths != null) 'baths': '$baths',
      };

  @override
  bool operator ==(Object other) =>
      other is BoardRanges &&
      other.priceMin == priceMin &&
      other.priceMax == priceMax &&
      other.areaMin == areaMin &&
      other.areaMax == areaMax &&
      other.rooms == rooms &&
      other.baths == baths;

  @override
  int get hashCode => Object.hash(priceMin, priceMax, areaMin, areaMax, rooms, baths);

  @override
  String toString() => 'BoardRanges($query)';
}

/// Decided by the lead (pathwalk, 6 Dec 2026, under the owner's «use the best» for the words of a refusal): what the filter's area boxes say of a number past [BoardRanges.maxArea]. It is K1's owner-approved range template
/// («اكتب مبلغًا من 0 إلى N ريال», `kAmountRangeFromZeroSentence`) with the area's noun, this board's own ceiling and the unit «م²». The zero is true: an area of 0 is read
/// and means no filter ([boardWholeNumber]).
const String kBoardAreaRangeSentence = 'اكتب مساحة من 0 إلى 10,000,000 م²';

/// The site's rule for a board range: a whole number above zero and within [max], or no filter at
/// all — never clamped. A zero, a fraction or a number past the bound is what a control could not
/// have meant, and the site drops it rather than guessing.
int? boardWholeNumber(String raw, int max) {
  final int? n = int.tryParse(raw.trim());
  return n != null && n > 0 && n <= max ? n : null;
}
