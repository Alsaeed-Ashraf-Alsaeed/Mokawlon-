// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../posted_since.dart';
import 'board_ranges.dart';
import 'property_schema.dart';
import 'type_filters.dart';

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
    this.specs = TypeSpecFilters.none,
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

  /// The ONE type's own filters (owner, 19 Nov 2026: «the filters should show the filters that are linked to that type
  /// only»): none unless [typeFilter] is one type. The floors count rides here too, and goes out as its own parameter
  /// ([TypeSpecFilters.query]).
  final TypeSpecFilters specs;

  /// Every filter off, the offer tab kept.
  BoardFilters cleared() => BoardFilters(offerGroup: offerGroup);

  /// The filters with the named fields replaced, and always as the board can ask them under the tab:
  ///   * a type with no offer under the tab goes with it, as a حي goes with its city: a bed space is never for sale,
  ///     and a type the drawer does not show would narrow the board out of sight;
  ///   * the type's own filters belong to the type, so a new type starts with none, and any set keeps only what the
  ///     type is asked under the tab («الفئة» is a rent question: it goes when the tab turns to للبيع), so neither the
  ///     drawer nor a tab tapped on the board can send what G1 refuses (400 `bad_spec_filter`);
  ///   * rooms, bathrooms and the area go where the drawer does not offer them ([boardRangesFor]): each could only
  ///     match nothing.
  BoardFilters copyWith({
    PropertyOfferGroup? offerGroup,
    String? city,
    String? district,
    String? typeFilter,
    PostedSince? since,
    PropertySort? sort,
    BoardRanges? ranges,
    TypeSpecFilters? specs,
  }) {
    final PropertyOfferGroup nextOffer = offerGroup ?? this.offerGroup;
    final String nextCity = city ?? this.city;
    final String wantedType = typeFilter ?? this.typeFilter;
    final String nextType = typeFilterOfferedUnder(wantedType, nextOffer) ? wantedType : '';
    final TypeSpecFilters nextSpecs =
        (specs ?? (nextType == this.typeFilter ? this.specs : TypeSpecFilters.none)).keptFor(nextType, nextOffer);
    return BoardFilters(
      offerGroup: nextOffer,
      city: nextCity,
      // A حي belongs to the city above it: a new city drops it unless one is given with it.
      district: district ?? (nextCity == this.city ? this.district : ''),
      typeFilter: nextType,
      since: since ?? this.since,
      sort: sort ?? this.sort,
      ranges: boardRangesFor(nextType, nextOffer, ranges ?? this.ranges),
      specs: nextSpecs,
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

  /// What the «الفلاتر» badge shows: one for each thing that narrows or reorders the board, each of the type's own
  /// filters included (one pill each in [tags]).
  int get activeCount =>
      <bool>[hasPlace, hasType, hasSince, hasSort, hasPrice, hasArea, hasRooms, hasBaths]
          .where((bool on) => on)
          .length +
      specs.values.length;

  /// Whether anything narrows the rows (the order alone narrows nothing): what tells an empty
  /// board «no match for your filters» from «nothing here yet». The type's own filters come only with a type
  /// ([copyWith]), so [hasType] answers for them.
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
    // The drawer's own word for the row (boardCountLabel): «غرف النوم» under a home or a chalet, «الغرف» under an office or a group.
    if (hasRooms) {
      out.add(BoardFilterTag('rooms', '${boardCountPillWord(typeFilter, offerGroup, 'rooms')}: ${ranges.rooms} فأكثر',
          copyWith(ranges: _ranges(rooms: null))));
    }
    if (hasBaths) {
      out.add(BoardFilterTag('baths', '${boardCountPillWord(typeFilter, offerGroup, 'baths')}: ${ranges.baths} فأكثر',
          copyWith(ranges: _ranges(baths: null))));
    }
    // The type's own filters, in the drawer's order.
    for (final TypeFilter f in typeFiltersFor(typeFilter, offerGroup)) {
      final Object? value = specs.values[f.key];
      if (value == null) continue;
      out.add(BoardFilterTag(
        'spec-${f.key}',
        typeFilterTagLabel(f, value),
        copyWith(specs: specs.withValue(f.key, null)),
      ));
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
      other.ranges == ranges &&
      other.specs == specs;

  @override
  int get hashCode => Object.hash(offerGroup, city, district, typeFilter, since, sort, ranges, specs);

  @override
  String toString() =>
      'BoardFilters(${offerGroup.name}, $city/$district, $typeFilter, ${since.days}d, ${sort.name}, $ranges, $specs)';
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

/// Whether [filter] — a type, a group, or `''` for every type — covers a type whose form asks [param] under [offer]:
/// `rooms` («عدد الغرف»: a home's or an office's or a clinic's `rooms`, a hotel's `roomsCount`, a chalet's and a rest
/// house's `bedrooms`, which G1 reads as rooms) or `baths` (`bathrooms`: the residential types, a chalet, a rest house, a
/// camp, an office, a clinic, a gym). This is what the SERVER matches (`greatest(rooms, bedrooms) >= n` and the published
/// count, backend/core/src/properties.ts): once a count is chosen it leaves out every advert whose type states none, so a
/// chip offered where no covered type is asked it could only answer an empty board, and a chip withheld where one is
/// asked leaves real adverts unreachable. So it reads the catalogue's own questions, per offer ([typeFiltersFor], which
/// takes the counts from `fieldsFor` and not from the hand list of filters), one param at a time. The old rule, «not land,
/// not space», offered both under صناعي and قيد الإنشاء, which state none; the first rewrite of it (pathwalk round 5,
/// item 53) read the hand list instead and withheld rooms and bathrooms from ترفيهي and bathrooms from تجاري, whose chalet,
/// rest house, camp, gym, clinic and office are asked them (review H1).
bool boardTypeHasCount(String filter, PropertyOfferGroup offer, String param) {
  return _hasCountMemo.putIfAbsent('$filter|${offer.name}|$param', () {
    final PropertyGroup? group = boardTypeGroup(filter);
    final PropertyTypeSpec? one = kPropertyTypes[filter];
    final Iterable<PropertyTypeSpec> types =
        one != null ? <PropertyTypeSpec>[one] : (group == null ? kPropertyTypes.values : typesInGroup(group));
    return types.any((PropertyTypeSpec t) => typeFiltersFor(t.key, offer).any((TypeFilter f) => f.countParam == param));
  });
}

/// The catalogue is constant, so each (filter, offer, param) is derived once: the drawer asks on every build.
final Map<String, bool> _hasCountMemo = <String, bool>{};

/// The title of the drawer's count row for [param] (`rooms` or `baths`) under [typeFilter] and [offer]: ONE type says its
/// form's own word (a home's and a chalet's «عدد غرف النوم», since Saudi listings count bedrooms; an office's «عدد الغرف»;
/// «عدد دورات المياه»), a group or every type the board's own («عدد الغرف», «دورات المياه»). The row and the applied pill
/// both read it, so a pick is named the same in the drawer and on the board (pathwalk N5-1: the pill said «الغرف» under
/// a chalet's «عدد غرف النوم»).
String boardCountLabel(String typeFilter, PropertyOfferGroup offer, String param) {
  for (final TypeFilter f in typeFiltersFor(typeFilter, offer)) {
    if (f.countParam == param) return f.field.label;
  }
  return param == 'baths' ? 'دورات المياه' : 'عدد الغرف';
}

/// The pill's word for that row: its title without the leading «عدد» — «غرف النوم», «الغرف», «دورات المياه».
String boardCountPillWord(String typeFilter, PropertyOfferGroup offer, String param) {
  final String label = boardCountLabel(typeFilter, offer, param);
  return label.startsWith('عدد ') ? label.substring('عدد '.length) : label;
}

/// The steps the drawer's count chips offer for [param] — `rooms` («عدد الغرف»; a chalet's «عدد غرف النوم») or `baths`
/// («دورات المياه») — under [typeFilter] and [group]; none when the chips are not shown. ONE type reads its own filters
/// ([typeFiltersFor]), so it offers a count exactly when its form asks it: a workers' housing counts its rooms by the tens,
/// a hotel its `roomsCount`, a chalet its `bedrooms`, a gym only its bathrooms, and a room, a bed space or a showroom no
/// such chip at all. A group or every type keeps 1+ … 5+ wherever one of the types it covers is asked the count
/// ([boardTypeHasCount]), rooms and bathrooms each on their own.
List<int> boardCountSteps(String typeFilter, PropertyOfferGroup group, String param) {
  if (kPropertyTypes.containsKey(typeFilter)) {
    for (final TypeFilter f in typeFiltersFor(typeFilter, group)) {
      if (f.countParam == param) return f.spec.steps;
    }
    return const <int>[];
  }
  return boardTypeHasCount(typeFilter, group, param) ? const <int>[1, 2, 3, 4, 5] : const <int>[];
}

/// Whether the board asks an area under [typeFilter]: a group and every type always do, and ONE type only when its form
/// asks one. A bed, a parking bay and an advertising board have none, so the drawer hides its area block for them
/// (titled in the drawer's own words, `boardAreaLabel` in board_filters_sheet.dart), and an area applied before goes,
/// since it could match nothing.
bool boardTypeHasArea(String typeFilter) {
  final PropertyTypeSpec? type = kPropertyTypes[typeFilter];
  return type == null || type.area != null;
}

/// [ranges] as the board can ask them under [typeFilter] and [group]: a count the drawer does not offer there
/// ([boardCountSteps]) and an area the type is not asked ([boardTypeHasArea]) are dropped; the price is every type's.
BoardRanges boardRangesFor(String typeFilter, PropertyOfferGroup group, BoardRanges ranges) {
  final bool rooms = ranges.rooms == null || boardCountSteps(typeFilter, group, 'rooms').isNotEmpty;
  final bool baths = ranges.baths == null || boardCountSteps(typeFilter, group, 'baths').isNotEmpty;
  final bool area = (ranges.areaMin == null && ranges.areaMax == null) || boardTypeHasArea(typeFilter);
  if (rooms && baths && area) return ranges;
  return BoardRanges(
    priceMin: ranges.priceMin,
    priceMax: ranges.priceMax,
    areaMin: area ? ranges.areaMin : null,
    areaMax: area ? ranges.areaMax : null,
    rooms: rooms ? ranges.rooms : null,
    baths: baths ? ranges.baths : null,
  );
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
