// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../posted_since.dart';
import 'board_ranges.dart';
import 'property_schema.dart';

/// Everything that narrows or orders the public property board, as one value: what the drawer
/// behind «الفلاتر» edits as a draft and hands back whole, and what the board's applied pills
/// read (owner, 17 Nov 2026: one drawer — the offer, the place, the type, the time, then the order
/// by time or by price, and the price from–to).
///
/// The offer group is always set — it is the board's primary tab, and there is no «all offers»
/// query to fall back to — so it is never counted as a filter and «مسح الكل» keeps it.
class BoardFilters {
  const BoardFilters({
    required this.offerGroup,
    this.city = '',
    this.district = '',
    this.typeFilter = '',
    this.since = kAnyTime,
    this.sort = PropertySort.newest,
    this.ranges = BoardRanges.none,
  });

  final PropertyOfferGroup offerGroup;

  /// A city or a region, `''` for every place.
  final String city;

  /// A حي of [city], `''` for every district. Meaningless without a city.
  final String district;

  /// A `kPropertyTypes` key, a `PropertyGroup.name`, or `''` for every type.
  final String typeFilter;
  final PostedSince since;
  final PropertySort sort;
  final BoardRanges ranges;

  /// Every filter off, the offer tab kept.
  BoardFilters cleared() => BoardFilters(offerGroup: offerGroup);

  BoardFilters copyWith({
    PropertyOfferGroup? offerGroup,
    String? city,
    String? district,
    String? typeFilter,
    PostedSince? since,
    PropertySort? sort,
    BoardRanges? ranges,
  }) {
    final String nextCity = city ?? this.city;
    return BoardFilters(
      offerGroup: offerGroup ?? this.offerGroup,
      city: nextCity,
      // A حي belongs to the city above it: a new city drops it unless one is given with it.
      district: district ?? (nextCity == this.city ? this.district : ''),
      typeFilter: typeFilter ?? this.typeFilter,
      since: since ?? this.since,
      sort: sort ?? this.sort,
      ranges: ranges ?? this.ranges,
    );
  }

  bool get hasPlace => city.isNotEmpty;
  bool get hasType => typeFilter.isNotEmpty;
  bool get hasSince => since != kAnyTime;
  bool get hasSort => sort != PropertySort.newest;
  bool get hasPrice => ranges.priceMin != null || ranges.priceMax != null;
  bool get hasArea => ranges.areaMin != null || ranges.areaMax != null;
  bool get hasRooms => ranges.rooms != null;
  bool get hasBaths => ranges.baths != null;

  /// What the «الفلاتر» badge shows: one for each thing that narrows or reorders the board.
  int get activeCount => <bool>[hasPlace, hasType, hasSince, hasSort, hasPrice, hasArea, hasRooms, hasBaths]
      .where((bool on) => on)
      .length;

  /// Whether anything narrows the rows (the order alone narrows nothing): what tells an empty
  /// board «no match for your filters» from «nothing here yet».
  bool get narrows => hasPlace || hasType || hasSince || ranges.any;

  /// The place as the board names it: the حي first, the rung the reader is checking.
  String get placeLabel {
    if (city.isEmpty) return 'كل المناطق';
    return district.isEmpty ? city : '$district — $city';
  }

  String get typeLabel => boardTypeLabel(typeFilter);

  /// The applied filters, one pill each, in the drawer's order; each knows the filters without it.
  List<BoardFilterTag> get tags {
    final List<BoardFilterTag> out = <BoardFilterTag>[];
    if (hasPlace) out.add(BoardFilterTag('place', placeLabel, copyWith(city: '', district: '')));
    if (hasType) out.add(BoardFilterTag('type', typeLabel, copyWith(typeFilter: '')));
    if (hasSince) out.add(BoardFilterTag('since', since.label, copyWith(since: kAnyTime)));
    if (hasSort) out.add(BoardFilterTag('sort', kPropertySortLabel[sort]!, copyWith(sort: PropertySort.newest)));
    if (hasPrice) {
      out.add(BoardFilterTag(
        'price',
        'السعر ${boardSpanLabel(ranges.priceMin, ranges.priceMax)} ريال',
        copyWith(ranges: _ranges(priceMin: null, priceMax: null)),
      ));
    }
    if (hasArea) {
      out.add(BoardFilterTag(
        'area',
        'المساحة ${boardSpanLabel(ranges.areaMin, ranges.areaMax)} م²',
        copyWith(ranges: _ranges(areaMin: null, areaMax: null)),
      ));
    }
    if (hasRooms) out.add(BoardFilterTag('rooms', 'الغرف: ${ranges.rooms} فأكثر', copyWith(ranges: _ranges(rooms: null))));
    if (hasBaths) {
      out.add(BoardFilterTag('baths', 'دورات المياه: ${ranges.baths} فأكثر', copyWith(ranges: _ranges(baths: null))));
    }
    return out;
  }

  static const Object _keep = Object();

  /// [ranges] with the named fields replaced (null clears one); the rest kept.
  BoardRanges _ranges({
    Object? priceMin = _keep,
    Object? priceMax = _keep,
    Object? areaMin = _keep,
    Object? areaMax = _keep,
    Object? rooms = _keep,
    Object? baths = _keep,
  }) =>
      BoardRanges(
        priceMin: identical(priceMin, _keep) ? ranges.priceMin : priceMin as int?,
        priceMax: identical(priceMax, _keep) ? ranges.priceMax : priceMax as int?,
        areaMin: identical(areaMin, _keep) ? ranges.areaMin : areaMin as int?,
        areaMax: identical(areaMax, _keep) ? ranges.areaMax : areaMax as int?,
        rooms: identical(rooms, _keep) ? ranges.rooms : rooms as int?,
        baths: identical(baths, _keep) ? ranges.baths : baths as int?,
      );

  @override
  bool operator ==(Object other) =>
      other is BoardFilters &&
      other.offerGroup == offerGroup &&
      other.city == city &&
      other.district == district &&
      other.typeFilter == typeFilter &&
      other.since == since &&
      other.sort == sort &&
      other.ranges == ranges;

  @override
  int get hashCode => Object.hash(offerGroup, city, district, typeFilter, since, sort, ranges);

  @override
  String toString() =>
      'BoardFilters(${offerGroup.name}, $city/$district, $typeFilter, ${since.days}d, ${sort.name}, $ranges)';
}

/// One applied filter as a pill on the board: its [label], and the filters with it removed.
class BoardFilterTag {
  const BoardFilterTag(this.id, this.label, this.without);

  final String id;
  final String label;
  final BoardFilters without;
}

/// A type filter's name: the type, the whole group, or «كل الأنواع».
String boardTypeLabel(String filter) {
  if (filter.isEmpty) return 'كل الأنواع';
  final PropertyTypeSpec? type = kPropertyTypes[filter];
  if (type != null) return type.label;
  for (final PropertyGroup group in PropertyGroup.values) {
    if (group.name == filter) return group.label;
  }
  return 'كل الأنواع';
}

/// The group a type filter sits in — the group itself, or the group of its type — or null.
PropertyGroup? boardTypeGroup(String filter) {
  if (filter.isEmpty) return null;
  final PropertyTypeSpec? type = kPropertyTypes[filter];
  if (type != null) return type.group;
  for (final PropertyGroup group in PropertyGroup.values) {
    if (group.name == filter) return group;
  }
  return null;
}

/// Whether rooms and bathrooms mean anything under a type filter: not for land, nor for a
/// parking space or a bare plot of space, where a «3 rooms or more» would match nothing.
bool boardTypeHasRooms(String filter) {
  final PropertyGroup? group = boardTypeGroup(filter);
  return group != PropertyGroup.land && group != PropertyGroup.space;
}

/// «من 500,000 إلى 900,000», «من 500,000», «حتى 900,000». Words, not a dash: a dash between two
/// numbers in a right-to-left line is read in either order.
String boardSpanLabel(int? min, int? max) {
  if (min != null && max != null) return 'من ${groupDigits(min)} إلى ${groupDigits(max)}';
  if (min != null) return 'من ${groupDigits(min)}';
  if (max != null) return 'حتى ${groupDigits(max)}';
  return '';
}

/// 1250000 → «1,250,000».
String groupDigits(int value) {
  final String raw = value.toString();
  final StringBuffer out = StringBuffer();
  for (int i = 0; i < raw.length; i++) {
    if (i > 0 && (raw.length - i) % 3 == 0) out.write(',');
    out.write(raw[i]);
  }
  return out.toString();
}

/// The digits of [raw], Arabic-Indic (٠–٩) and Eastern Arabic (۰–۹) read as 0–9, everything
/// else dropped: what a Saudi keyboard types into a number field is often not ASCII, and
/// `int.tryParse('٥٠٠')` is null — a filter typed and silently not applied.
String asciiDigits(String raw) {
  final StringBuffer out = StringBuffer();
  for (final int code in raw.runes) {
    if (code >= 0x30 && code <= 0x39) {
      out.writeCharCode(code);
    } else if (code >= 0x660 && code <= 0x669) {
      out.writeCharCode(code - 0x660 + 0x30);
    } else if (code >= 0x6F0 && code <= 0x6F9) {
      out.writeCharCode(code - 0x6F0 + 0x30);
    }
  }
  return out.toString();
}
