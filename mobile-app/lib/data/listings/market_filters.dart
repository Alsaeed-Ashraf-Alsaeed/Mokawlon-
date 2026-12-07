// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../marketplace/listing_form_plan.dart' show typeIsRented;
import '../marketplace/listing_schema.dart';
import '../marketplace/listing_words.dart' show kListingUnitWords, listingPeriodWords, listingUnitPill;
import '../models/listing_model.dart';
import '../posted_since.dart';
import '../properties/board_filters.dart' show boardSpanLabel, groupDigits;
import 'market_ranges.dart';

/// Everything that narrows or orders the goods board («السوق»), as one value: what the drawer behind
/// «الفلاتر» edits as a draft and hands back whole, and what the board's applied pills read (owner,
/// 17 Nov 2026: «do the same for the goods» as the property board's drawer, «cover everything»).
///
/// The offer group is always set — it is the board's primary tab, and H1 is always asked for one —
/// so it is never counted as a filter and «مسح الكل» keeps it. The property board's twin is
/// [BoardFilters].
///
/// Each tab has its own filters (goods B9, goods/PLAN.md §7.5; owner GO 25 Nov 2026). «للإيجار» has «مدة الإيجار» and no quantity
/// floor (a hire has none), and compares prices only within a period: a price per hour against a price per month is no order. «للبيع»
/// has «وحدة البيع» once ONE type is chosen. «مطلوب» has no delivery (a wish has none). [fitted] drops what a tab does not have, and
/// [copyWith] always fits, so a value made from another never carries a filter its tab cannot draw.
class MarketFilters {
  const MarketFilters({
    required this.offerGroup,
    this.city = '',
    this.district = '',
    this.category = '',
    this.condition,
    this.since = kAnyTime,
    this.sort = ListingSort.newest,
    this.ranges = MarketRanges.none,
  });

  final ListingOfferGroup offerGroup;

  /// A city or a region, `''` for every place.
  final String city;

  /// A حي of [city], `''` for every district. Meaningless without a city.
  final String district;

  /// A `kListingTypes` key, a `ListingGroup.name`, or `''` for every category. Never a family: a
  /// family's types outnumber the ten H1 takes at once (مواد بناء has 74), so the drawer uses one to
  /// reach its groups and filters by nothing until a group or a type is picked.
  final String category;

  /// `null` for every condition. Never [ListingCondition.unstated]: nobody shops for «not said».
  final ListingCondition? condition;
  final PostedSince since;
  final ListingSort sort;

  /// The price window, the quantity floor, the brand and delivery.
  final MarketRanges ranges;

  /// Every filter off, the offer tab kept.
  MarketFilters cleared() => MarketFilters(offerGroup: offerGroup);

  bool get _rent => offerGroup == ListingOfferGroup.rent;

  /// «مدة الإيجار»: the rent tab's.
  bool get offersPeriod => _rent;

  /// The quantity floor: not a hire's, which has none.
  bool get offersQty => !_rent;

  /// «التوصيل متوفر فقط»: not a wish's, which delivers nothing.
  bool get offersDelivery => offerGroup != ListingOfferGroup.wanted;

  /// «الأرخص» / «الأغلى» and the price range: on the rent tab only within a period.
  bool get offersPrice => !_rent || ranges.period != null;

  /// «وحدة البيع»: the chosen type's units, on the sale tab only ([marketUnitChoices]).
  List<String> get unitChoices => marketUnitChoices(offerGroup, category);

  /// This set with what its tab does not have dropped: a category the rent tab does not offer, a period off the rent tab, a unit that
  /// is not one of the chosen type's, the quantity floor on the rent tab, delivery on the wanted tab, and on the rent tab with no
  /// period the price range and a price order (which goes back to the newest).
  MarketFilters fitted() {
    final String fitCategory = marketCategoryOffered(category, offerGroup) ? category : '';
    final ListingPriceUnit? period = _rent && ranges.period != null && ranges.period!.isTimed ? ranges.period : null;
    final String unit = marketUnitChoices(offerGroup, fitCategory).contains(ranges.unit) ? ranges.unit : '';
    final bool priced = !_rent || period != null;
    final bool priceOrder = sort == ListingSort.cheapest || sort == ListingSort.dearest;
    return MarketFilters(
      offerGroup: offerGroup,
      city: city,
      district: district,
      category: fitCategory,
      condition: condition,
      since: since,
      sort: priced || !priceOrder ? sort : ListingSort.newest,
      ranges: MarketRanges(
        priceMin: priced ? ranges.priceMin : null,
        priceMax: priced ? ranges.priceMax : null,
        qtyMin: _rent ? null : ranges.qtyMin,
        brand: ranges.brand,
        deliveryOnly: offersDelivery && ranges.deliveryOnly,
        period: period,
        unit: unit,
      ),
    );
  }

  /// [clearCondition] lifts the condition: a `null` [condition] means «keep it», as every other
  /// field's does. The result is [fitted] to its tab.
  MarketFilters copyWith({
    ListingOfferGroup? offerGroup,
    String? city,
    String? district,
    String? category,
    ListingCondition? condition,
    bool clearCondition = false,
    PostedSince? since,
    ListingSort? sort,
    MarketRanges? ranges,
  }) {
    final String nextCity = city ?? this.city;
    return MarketFilters(
      offerGroup: offerGroup ?? this.offerGroup,
      city: nextCity,
      // A حي belongs to the city above it: a new city drops it unless one is given with it.
      district: district ?? (nextCity == this.city ? this.district : ''),
      category: category ?? this.category,
      condition: clearCondition ? null : condition ?? this.condition,
      since: since ?? this.since,
      sort: sort ?? this.sort,
      ranges: ranges ?? this.ranges,
    ).fitted();
  }

  /// This set with «مدة الإيجار» [period] (null: every period), fitted.
  MarketFilters withPeriod(ListingPriceUnit? period) => copyWith(ranges: _ranges(period: period));

  /// This set with «وحدة البيع» [unit] ('': every unit), fitted.
  MarketFilters withUnit(String unit) => copyWith(ranges: _ranges(unit: unit));

  bool get hasPlace => city.isNotEmpty;
  bool get hasCategory => category.isNotEmpty;
  bool get hasCondition => condition != null;
  bool get hasSince => since != kAnyTime;
  bool get hasSort => sort != ListingSort.newest;
  bool get hasPrice => ranges.priceMin != null || ranges.priceMax != null;
  bool get hasQty => ranges.qtyMin != null;
  bool get hasBrand => ranges.brand.isNotEmpty;
  bool get hasDelivery => ranges.deliveryOnly;
  bool get hasPeriod => ranges.period != null;
  bool get hasUnit => ranges.unit.isNotEmpty;

  /// What the «الفلاتر» badge shows: one for each thing that narrows or reorders the board.
  int get activeCount => <bool>[
        hasPeriod,
        hasPlace,
        hasCategory,
        hasCondition,
        hasUnit,
        hasSince,
        hasSort,
        hasPrice,
        hasQty,
        hasBrand,
        hasDelivery,
      ].where((bool on) => on).length;

  /// Whether anything narrows the rows (the order alone narrows nothing): what tells an empty
  /// board «no match for your filters» from «nothing here yet».
  bool get narrows => hasPlace || hasCategory || hasCondition || hasSince || ranges.any;

  /// The place as the board names it: the حي first, the rung the reader is checking.
  String get placeLabel {
    if (city.isEmpty) return 'كل المناطق';
    return district.isEmpty ? city : '$district — $city';
  }

  String get categoryLabel => marketCategoryLabel(category);

  /// The applied filters, one pill each, in the drawer's order; each knows the filters without it. Lifting «مدة الإيجار» lifts what
  /// compares prices with it too ([fitted]).
  List<MarketFilterTag> get tags {
    final List<MarketFilterTag> out = <MarketFilterTag>[];
    if (hasPeriod) out.add(MarketFilterTag('period', 'مدة الإيجار: ${listingPeriodWords(ranges.period!)!.chip}', withPeriod(null)));
    if (hasPlace) out.add(MarketFilterTag('place', placeLabel, copyWith(city: '', district: '')));
    if (hasCategory) out.add(MarketFilterTag('category', categoryLabel, copyWith(category: '')));
    if (hasUnit) out.add(MarketFilterTag('unit', 'وحدة البيع: ${listingUnitPill(ranges.unit)}', withUnit('')));
    if (hasCondition) out.add(MarketFilterTag('condition', condition!.label, copyWith(clearCondition: true)));
    if (hasSince) out.add(MarketFilterTag('since', since.label, copyWith(since: kAnyTime)));
    if (hasSort) out.add(MarketFilterTag('sort', kListingSortLabel[sort]!, copyWith(sort: ListingSort.newest)));
    if (hasPrice) {
      out.add(MarketFilterTag(
        'price',
        'السعر ${boardSpanLabel(ranges.priceMin, ranges.priceMax)} ريال',
        copyWith(ranges: _ranges(priceMin: null, priceMax: null)),
      ));
    }
    if (hasQty) {
      out.add(MarketFilterTag('qty', 'الكمية: ${groupDigits(ranges.qtyMin!)} فأكثر', copyWith(ranges: _ranges(qtyMin: null))));
    }
    if (hasBrand) out.add(MarketFilterTag('brand', 'الماركة: ${ranges.brand}', copyWith(ranges: _ranges(brand: ''))));
    if (hasDelivery) {
      out.add(MarketFilterTag('delivery', 'التوصيل متوفر', copyWith(ranges: _ranges(deliveryOnly: false))));
    }
    return out;
  }

  static const Object _keep = Object();

  /// [ranges] with the named fields replaced (null clears a number); the rest kept.
  MarketRanges _ranges({
    Object? priceMin = _keep,
    Object? priceMax = _keep,
    Object? qtyMin = _keep,
    String? brand,
    bool? deliveryOnly,
    Object? period = _keep,
    String? unit,
  }) =>
      MarketRanges(
        priceMin: identical(priceMin, _keep) ? ranges.priceMin : priceMin as int?,
        priceMax: identical(priceMax, _keep) ? ranges.priceMax : priceMax as int?,
        qtyMin: identical(qtyMin, _keep) ? ranges.qtyMin : qtyMin as int?,
        brand: brand ?? ranges.brand,
        deliveryOnly: deliveryOnly ?? ranges.deliveryOnly,
        period: identical(period, _keep) ? ranges.period : period as ListingPriceUnit?,
        unit: unit ?? ranges.unit,
      );

  @override
  bool operator ==(Object other) =>
      other is MarketFilters &&
      other.offerGroup == offerGroup &&
      other.city == city &&
      other.district == district &&
      other.category == category &&
      other.condition == condition &&
      other.since == since &&
      other.sort == sort &&
      other.ranges == ranges;

  @override
  int get hashCode => Object.hash(offerGroup, city, district, category, condition, since, sort, ranges);

  @override
  String toString() =>
      'MarketFilters(${offerGroup.name}, $city/$district, $category, ${condition?.name}, ${since.days}d, ${sort.name}, $ranges)';
}

/// One applied filter as a pill on the board: its [label], and the filters with it removed.
class MarketFilterTag {
  const MarketFilterTag(this.id, this.label, this.without);

  final String id;
  final String label;
  final MarketFilters without;
}

/// A category filter's name: the type, the whole group, or «كل الأصناف».
String marketCategoryLabel(String filter) {
  if (filter.isEmpty) return 'كل الأصناف';
  final ListingTypeSpec? type = kListingTypes[filter];
  if (type != null) return type.label;
  final ListingGroup? group = _groupNamed(filter);
  return group?.label ?? 'كل الأصناف';
}

/// The group a category filter sits in — the group itself, or the group of its type — or null.
ListingGroup? marketCategoryGroup(String filter) {
  if (filter.isEmpty) return null;
  return kListingTypes[filter]?.group ?? _groupNamed(filter);
}

/// The family a category filter sits in, or null.
ListingFamily? marketCategoryFamily(String filter) => marketCategoryGroup(filter)?.family;

/// Whether [tab] offers the category filter [filter] (goods B9): the rent tab only a type that is hired (its catalogue offers include
/// `rent`, [typeIsRented]) and a group with one; the sale and wanted tabs every one (every type is sold and wished for). '' is every
/// category, and a filter the catalogue does not know is left as it is.
bool marketCategoryOffered(String filter, ListingOfferGroup tab) {
  if (tab != ListingOfferGroup.rent || filter.isEmpty) return true;
  final ListingTypeSpec? type = kListingTypes[filter];
  if (type != null) return typeIsRented(type);
  final ListingGroup? group = _groupNamed(filter);
  return group == null || typesInGroup(group).any(typeIsRented);
}

/// «وحدة البيع»'s choices (goods B9): on the sale tab with ONE type chosen, the units it is sold in (its catalogue `units`, those with
/// words in `kListingUnitWords`, so never the two old time words), when there is more than one to choose from. Otherwise none.
List<String> marketUnitChoices(ListingOfferGroup tab, String category) {
  if (tab != ListingOfferGroup.sale) return const <String>[];
  final ListingTypeSpec? type = kListingTypes[category];
  if (type == null) return const <String>[];
  final List<String> units = type.units.where(kListingUnitWords.containsKey).toList();
  return units.length > 1 ? units : const <String>[];
}

ListingGroup? _groupNamed(String name) {
  for (final ListingGroup group in ListingGroup.values) {
    if (group.name == name) return group;
  }
  return null;
}
