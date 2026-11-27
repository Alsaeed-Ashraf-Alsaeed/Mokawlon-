// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:convert';

import 'property_schema.dart';

// THE FILTERS OF ONE TYPE (owner, 19 Nov 2026, first-hand: «this will affect the filters in all the properties so that
// now the user will pick a room in the filters so the filters should show the filters that are linked to that type
// only»). Once ONE type is picked, the board's drawer shows that type's own questions as filters, beside price, area,
// rooms and bathrooms; a group or «كل الأنواع» shows none of them. Plan: .git/mokawlon-2a/pfields/PLAN-property-
// fields.md §4 (each type's list) and §11.
//
// What the server takes (batch 4, migration 0490): G1 and the map's pins read `floors` on its own and the rest as ONE
// `spec` object, only beside a single `type`, and refuse (400 `bad_spec_filter`) a key the type does not declare
// under the tab's offer group, an option it does not offer, a number outside its declared range, a text question, the
// room and bathroom counts (they have their own parameters), and more than [kSpecFilterMaxKeys] keys. So this file
// never offers a filter the type is not asked under the tab: [typeFiltersFor] reads availability from the catalogue
// the server's rows are generated from.

/// The most keys one `spec` may carry: the server's `SPEC_FILTER_MAX` (backend/core/src/property-spec-filter.ts) and
/// the map function's bound (0490). The largest list here applies ten at once; a test holds every type under every
/// tab to this number, so a person who taps every filter is answered, never refused.
const int kSpecFilterMaxKeys = 12;

/// The longest `spec` the server takes, in characters (G1's and G3's querystring schema, `maxLength: 2000`).
const int kSpecFilterMaxLength = 2000;

/// How one question narrows the board.
enum TypeFilterMode {
  /// The answer is at least this number: «3 فأكثر».
  atLeast,

  /// The answer is at most this number: «حتى 3».
  atMost,

  /// The answer is one of the options chosen.
  anyOf,

  /// The answer is yes.
  has,
}

/// One filter in a type's list: the question it reads, how, and — for a number — the steps the drawer offers.
class TypeFilterSpec {
  const TypeFilterSpec(this.key, this.mode, [this.steps = const <int>[]]);

  final String key;
  final TypeFilterMode mode;

  /// For [TypeFilterMode.atLeast] / [TypeFilterMode.atMost]: the numbers offered as chips, each inside the question's
  /// declared range (a test holds every one there, and the room count's at most 50: G1's own bound).
  final List<int> steps;
}

/// The counts the board takes as parameters of their own, never inside `spec` (the server refuses all four there): the
/// question's key → the parameter. A hotel's rooms are `roomsCount`, and G1's `rooms` reads them (0209); a chalet's and a
/// rest house's are `bedrooms`, which G1's `rooms` reads as well (`greatest(rooms, bedrooms)`, backend/core/src/
/// properties.ts, and the shared case «a chalet's bedrooms meet a rooms threshold»). So the chips of all three send
/// `rooms`, never `bedrooms`, which the server refuses inside `spec` and has no parameter for.
const Map<String, String> kCountFilterParams = <String, String>{
  'rooms': 'rooms',
  'roomsCount': 'rooms',
  'bedrooms': 'rooms',
  'bathrooms': 'baths',
  'floors': 'floors',
};

const List<int> _countSteps = <int>[1, 2, 3, 4, 5];

const TypeFilterSpec _rooms = TypeFilterSpec('rooms', TypeFilterMode.atLeast, _countSteps);
const TypeFilterSpec _bathrooms = TypeFilterSpec('bathrooms', TypeFilterMode.atLeast, _countSteps);
const TypeFilterSpec _furnished = TypeFilterSpec('furnished', TypeFilterMode.anyOf);
const TypeFilterSpec _occupants = TypeFilterSpec('allowedOccupants', TypeFilterMode.anyOf);
const TypeFilterSpec _condition = TypeFilterSpec('condition', TypeFilterMode.anyOf);
const TypeFilterSpec _facing = TypeFilterSpec('facing', TypeFilterMode.anyOf);
const TypeFilterSpec _elevator = TypeFilterSpec('elevator', TypeFilterMode.has);
const TypeFilterSpec _privateEntrance = TypeFilterSpec('privateEntrance', TypeFilterMode.has);
const TypeFilterSpec _streetWidth = TypeFilterSpec('streetWidth', TypeFilterMode.atLeast, <int>[10, 15, 20, 30, 40]);
const TypeFilterSpec _streetsCount = TypeFilterSpec('streetsCount', TypeFilterMode.atLeast, <int>[2, 3, 4]);
const TypeFilterSpec _floorAtMost = TypeFilterSpec('floorNumber', TypeFilterMode.atMost, <int>[0, 1, 2, 3, 5]);

const List<TypeFilterSpec> _villa = <TypeFilterSpec>[
  _rooms,
  _bathrooms,
  TypeFilterSpec('floors', TypeFilterMode.atLeast, <int>[2, 3]),
  TypeFilterSpec('pool', TypeFilterMode.has),
  _elevator,
  TypeFilterSpec('driverRoom', TypeFilterMode.has),
  TypeFilterSpec('maidRoom', TypeFilterMode.has),
  _furnished,
  _facing,
  _streetWidth,
  _streetsCount,
  _condition,
  _occupants,
];

const List<TypeFilterSpec> _land = <TypeFilterSpec>[
  _facing,
  _streetWidth,
  _streetsCount,
  TypeFilterSpec('approvedPlan', TypeFilterMode.has),
];

const List<TypeFilterSpec> _leisure = <TypeFilterSpec>[
  TypeFilterSpec('pool', TypeFilterMode.has),
  TypeFilterSpec('twoSections', TypeFilterMode.has),
  _occupants,
  TypeFilterSpec('capacity', TypeFilterMode.atLeast, <int>[20, 50, 100, 200]),
  TypeFilterSpec('playground', TypeFilterMode.has),
];

/// Each type's filters, written by hand from the plan's §4: a question added to a type is not a filter until somebody
/// decides that people choosing this type decide by it. Listed in any order; the drawer shows them in the catalogue's
/// ([typeFiltersFor]). A type absent here has no filters beyond price and area, and the rooms and bathroom counts the type
/// is asked (pathwalk round 5, item 53; lead's decision 27 Nov): the counts are the exception, derived by
/// [typeFiltersFor] from the catalogue because they are what the SERVER matches (a chalet's bedrooms, a clinic's rooms, a
/// gym's bathrooms answer a count threshold, so a list that forgot them left a type with adverts the group's chips find
/// and the type's own cannot). An entry here for a count only gives it its own steps (a workers' housing counts its
/// rooms by the tens, a hotel its rooms from ten).
const Map<String, List<TypeFilterSpec>> kTypeFilters = <String, List<TypeFilterSpec>>{
  // سكني
  'apartment': <TypeFilterSpec>[_rooms, _bathrooms, _furnished, _elevator, _occupants, _condition, _floorAtMost],
  'floor': <TypeFilterSpec>[_rooms, _bathrooms, _privateEntrance, _floorAtMost, _furnished, _occupants],
  'villa': _villa,
  'duplex': <TypeFilterSpec>[
    _rooms, _bathrooms, TypeFilterSpec('pool', TypeFilterMode.has), _elevator,
    TypeFilterSpec('driverRoom', TypeFilterMode.has), TypeFilterSpec('maidRoom', TypeFilterMode.has),
    _furnished, _facing, _streetWidth, _streetsCount, _condition, _occupants,
  ],
  // D2: a villa's set less the pool, which a townhouse does not have.
  'townhouse': <TypeFilterSpec>[
    _rooms, _bathrooms, TypeFilterSpec('floors', TypeFilterMode.atLeast, <int>[2, 3]), _elevator,
    TypeFilterSpec('driverRoom', TypeFilterMode.has), TypeFilterSpec('maidRoom', TypeFilterMode.has),
    _furnished, _facing, _streetWidth, _streetsCount, _condition, _occupants,
  ],
  'traditionalHouse': <TypeFilterSpec>[_rooms, _bathrooms, _streetWidth],
  'palace': _villa,
  'residentialBuilding': <TypeFilterSpec>[
    TypeFilterSpec('apartmentsCount', TypeFilterMode.atLeast, <int>[4, 8, 12, 20]),
    TypeFilterSpec('floors', TypeFilterMode.atLeast, <int>[2, 3, 4, 5]),
    _condition,
    _streetWidth,
  ],
  'annex': <TypeFilterSpec>[_privateEntrance, _furnished, _occupants],
  'studio': <TypeFilterSpec>[_furnished, TypeFilterSpec('kitchenInstalled', TypeFilterMode.has), _occupants],
  'room': <TypeFilterSpec>[
    _occupants, TypeFilterSpec('privateBathroom', TypeFilterMode.has), _privateEntrance, _furnished,
    TypeFilterSpec('kitchenAccess', TypeFilterMode.has),
  ],
  'bedSpace': <TypeFilterSpec>[
    _occupants,
    TypeFilterSpec('bedsInRoom', TypeFilterMode.atMost, <int>[2, 3, 4]),
    TypeFilterSpec('residentKind', TypeFilterMode.anyOf),
    TypeFilterSpec('privateBathroom', TypeFilterMode.has),
    TypeFilterSpec('mealsIncluded', TypeFilterMode.has),
    TypeFilterSpec('internet', TypeFilterMode.has),
  ],
  'hotelApartment': <TypeFilterSpec>[_rooms, TypeFilterSpec('housekeeping', TypeFilterMode.has)],
  'compound': <TypeFilterSpec>[
    TypeFilterSpec('unitTypes', TypeFilterMode.anyOf),
    TypeFilterSpec('amenities', TypeFilterMode.anyOf),
  ],
  // D2: the beds are what a company counts, then the rooms.
  'workerHousing': <TypeFilterSpec>[
    TypeFilterSpec('capacity', TypeFilterMode.atLeast, <int>[10, 20, 50, 100, 200]),
    TypeFilterSpec('rooms', TypeFilterMode.atLeast, <int>[5, 10, 20, 50]),
  ],
  // ترفيهي وموسمي
  'restHouse': _leisure,
  'chalet': _leisure,
  'camp': <TypeFilterSpec>[
    TypeFilterSpec('capacity', TypeFilterMode.atLeast, <int>[10, 20, 50, 100]),
    TypeFilterSpec('tentsCount', TypeFilterMode.atLeast, <int>[2, 4, 6, 10]),
  ],
  'farm': <TypeFilterSpec>[TypeFilterSpec('well', TypeFilterMode.has), TypeFilterSpec('housing', TypeFilterMode.has)],
  // تجاري
  'shop': <TypeFilterSpec>[
    TypeFilterSpec('locationKind', TypeFilterMode.anyOf),
    TypeFilterSpec('mezzanine', TypeFilterMode.has),
  ],
  'office': <TypeFilterSpec>[_furnished, TypeFilterSpec('businessCenter', TypeFilterMode.has)],
  'commercialBuilding': <TypeFilterSpec>[
    TypeFilterSpec('floors', TypeFilterMode.atLeast, <int>[3, 5, 10]),
    _streetWidth,
  ],
  'tower': <TypeFilterSpec>[
    TypeFilterSpec('floors', TypeFilterMode.atLeast, <int>[10, 20, 30, 40]),
    _streetWidth,
  ],
  // A hotel's rooms are many: steps up to G1's own bound on `rooms` (50).
  'hotel': <TypeFilterSpec>[
    TypeFilterSpec('starRating', TypeFilterMode.anyOf),
    TypeFilterSpec('roomsCount', TypeFilterMode.atLeast, <int>[10, 20, 30, 50]),
  ],
  'restaurant': <TypeFilterSpec>[
    TypeFilterSpec('equippedKitchen', TypeFilterMode.has),
    TypeFilterSpec('outdoorSeating', TypeFilterMode.has),
  ],
  'weddingHall': <TypeFilterSpec>[
    TypeFilterSpec('capacity', TypeFilterMode.atLeast, <int>[100, 300, 500, 1000]),
    TypeFilterSpec('twoSections', TypeFilterMode.has),
  ],
  // صناعي ولوجستي
  'warehouse': <TypeFilterSpec>[
    TypeFilterSpec('ceilingHeight', TypeFilterMode.atLeast, <int>[6, 8, 10, 12]),
    TypeFilterSpec('coldStorage', TypeFilterMode.has),
    TypeFilterSpec('loadingYard', TypeFilterMode.has),
  ],
  'workshop': <TypeFilterSpec>[TypeFilterSpec('threePhasePower', TypeFilterMode.has)],
  'factory': <TypeFilterSpec>[
    TypeFilterSpec('threePhasePower', TypeFilterMode.has),
    TypeFilterSpec('ceilingHeight', TypeFilterMode.atLeast, <int>[6, 8, 10, 12]),
  ],
  // أراضٍ
  'residentialLand': _land,
  'commercialLand': _land,
  'industrialLand': _land,
  'mixedUseLand': _land,
  'agriculturalLand': <TypeFilterSpec>[TypeFilterSpec('well', TypeFilterMode.has)],
  // مواقف ومساحات
  'parking': <TypeFilterSpec>[
    TypeFilterSpec('covered', TypeFilterMode.has),
    TypeFilterSpec('guarded', TypeFilterMode.has),
    TypeFilterSpec('carsCount', TypeFilterMode.atLeast, <int>[2, 5, 10, 20]),
  ],
  'adSpace': <TypeFilterSpec>[TypeFilterSpec('lit', TypeFilterMode.has)],
  // قيد الإنشاء
  'offPlanProject': <TypeFilterSpec>[TypeFilterSpec('unitTypes', TypeFilterMode.anyOf)],
};

/// One filter as the drawer draws it: the entry of [kTypeFilters] and the question it reads for this type under this
/// tab — the type's own declaration first, then the blocks', as the server composes them.
class TypeFilter {
  const TypeFilter(this.spec, this.field);

  final TypeFilterSpec spec;
  final SpecField field;

  String get key => spec.key;
  TypeFilterMode get mode => spec.mode;

  /// The parameter G1 takes this count as, or null for a filter that rides in `spec`.
  String? get countParam => kCountFilterParams[spec.key];

  /// The options a [TypeFilterMode.anyOf] offers: the question's, less those retired (still valid in stored answers,
  /// never offered again — the form does not offer them either).
  List<String> get options =>
      <String>[for (final String o in field.options) if (!field.retired.contains(o)) o];
}

/// Whether [filter] — a type key, a group's name, or `''` — can be offered under [group]: a type with an offer in it,
/// a group with such a type, or every type. A bed space is never for sale; an off-plan project is never for rent.
bool typeFilterOfferedUnder(String filter, PropertyOfferGroup group) {
  if (filter.isEmpty) return true;
  final PropertyTypeSpec? type = kPropertyTypes[filter];
  if (type != null) return _offered(type, group);
  for (final PropertyGroup g in PropertyGroup.values) {
    if (g.name == filter) return typesInGroup(g).any((PropertyTypeSpec t) => _offered(t, group));
  }
  return false;
}

bool _offered(PropertyTypeSpec type, PropertyOfferGroup group) =>
    type.offerTypes.any((PropertyOfferType o) => o.group == group);

/// The questions [type] is asked under some offer of [group], first declaration of each key kept, in the form's order.
Map<String, SpecField> _askedUnder(PropertyTypeSpec type, PropertyOfferGroup group) {
  final Map<String, SpecField> out = <String, SpecField>{};
  for (final PropertyOfferType offer in type.offerTypes) {
    if (offer.group != group) continue;
    for (final SpecField f in fieldsFor(type, offer)) {
      out.putIfAbsent(f.key, () => f);
    }
  }
  return out;
}

/// The counts the server matches by a type's own question: `rooms`, `roomsCount` and `bedrooms` (all sent as `rooms`) and
/// `bathrooms` (sent as `baths`). The floors are a hand-listed filter ([kTypeFilters]) and not among them.
bool _isRoomOrBathCount(String key) {
  final String? param = kCountFilterParams[key];
  return param == 'rooms' || param == 'baths';
}

/// The filters [typeFilter] offers under [group], in the catalogue's order: empty unless [typeFilter] is ONE type,
/// and only those whose question the type is asked under the tab (so «الفئة» shows under للإيجار alone, and nothing
/// the server would refuse is ever offered).
///
/// The rooms and bathroom counts are not read from the hand list ([kTypeFilters]) but from the catalogue, so every one
/// the type's form asks is a filter, per offer: a chalet's `bedrooms` (sent as `rooms`, in the form's own words «عدد غرف
/// النوم»), an office's or a clinic's `rooms` and `bathrooms`, a gym's `bathrooms`. They are what the server's rooms and
/// baths thresholds match, whatever the hand list chose. The hand list's entry for a count only decides its steps.
List<TypeFilter> typeFiltersFor(String typeFilter, PropertyOfferGroup group) {
  final PropertyTypeSpec? type = kPropertyTypes[typeFilter];
  if (type == null) return const <TypeFilter>[];
  final List<TypeFilterSpec> specs = kTypeFilters[typeFilter] ?? const <TypeFilterSpec>[];
  final Map<String, SpecField> asked = _askedUnder(type, group);
  final List<String> order = asked.keys.toList();
  final List<TypeFilter> out = <TypeFilter>[
    for (final TypeFilterSpec s in specs)
      if (asked[s.key] != null) TypeFilter(s, asked[s.key]!),
  ];
  for (final MapEntry<String, SpecField> q in asked.entries) {
    if (_isRoomOrBathCount(q.key) && !out.any((TypeFilter f) => f.key == q.key)) {
      out.add(TypeFilter(TypeFilterSpec(q.key, TypeFilterMode.atLeast, _countSteps), q.value));
    }
  }
  out.sort((TypeFilter a, TypeFilter b) => order.indexOf(a.key).compareTo(order.indexOf(b.key)));
  return out;
}

/// The one filter [key] of [typeFilter] under [group], or null when it is not offered there.
TypeFilter? typeFilterOf(String typeFilter, PropertyOfferGroup group, String key) {
  for (final TypeFilter f in typeFiltersFor(typeFilter, group)) {
    if (f.key == key) return f;
  }
  return null;
}

/// The values applied to one type's filters (not rooms and bathrooms: those are [BoardRanges]'), each held as the
/// server reads it: a list of options, `true`, `{'min': n}` or `{'max': n}`. Floors sit here too, and go out as their
/// own parameter.
class TypeSpecFilters {
  const TypeSpecFilters([this.values = const <String, Object>{}]);

  static const TypeSpecFilters none = TypeSpecFilters();

  final Map<String, Object> values;

  bool get isEmpty => values.isEmpty;

  /// [values] with [key] set to [value], or removed when [value] is null or an empty list.
  TypeSpecFilters withValue(String key, Object? value) {
    final Map<String, Object> next = Map<String, Object>.of(values);
    if (value == null || (value is List && value.isEmpty)) {
      next.remove(key);
    } else {
      next[key] = value;
    }
    return TypeSpecFilters(Map<String, Object>.unmodifiable(next));
  }

  /// What still applies to [typeFilter] under [group]: a key the type is not asked there goes, an option it does not
  /// offer goes, a number outside the question's range goes. A tab tapped on the board runs this, so it can never send
  /// a filter the server refuses.
  TypeSpecFilters keptFor(String typeFilter, PropertyOfferGroup group) {
    if (values.isEmpty) return this;
    final Map<String, TypeFilter> offered = <String, TypeFilter>{
      for (final TypeFilter f in typeFiltersFor(typeFilter, group))
        if (f.countParam == null || f.countParam == 'floors') f.key: f,
    };
    final Map<String, Object> kept = <String, Object>{};
    for (final MapEntry<String, Object> e in values.entries) {
      final TypeFilter? f = offered[e.key];
      if (f == null) continue;
      final Object? v = _kept(f, e.value);
      if (v != null) kept[e.key] = v;
    }
    return kept.length == values.length ? this : TypeSpecFilters(Map<String, Object>.unmodifiable(kept));
  }

  static Object? _kept(TypeFilter f, Object value) {
    switch (f.mode) {
      case TypeFilterMode.has:
        return value == true ? true : null;
      case TypeFilterMode.anyOf:
        if (value is! List) return null;
        final List<String> options = f.options;
        final List<String> chosen = <String>[for (final String o in options) if (value.contains(o)) o];
        return chosen.isEmpty ? null : chosen;
      case TypeFilterMode.atLeast:
      case TypeFilterMode.atMost:
        final String bound = f.mode == TypeFilterMode.atLeast ? 'min' : 'max';
        final Object? n = value is Map ? value[bound] : null;
        final num? min = f.field.min, max = f.field.max;
        if (n is! int || min == null || max == null || n < min || n > max) return null;
        return <String, int>{bound: n};
    }
  }

  /// The number applied to [key] ([TypeFilterMode.atLeast]'s `min`, [TypeFilterMode.atMost]'s `max`), or null.
  int? numberOf(String key) {
    final Object? v = values[key];
    if (v is! Map) return null;
    final Object? n = v['min'] ?? v['max'];
    return n is int ? n : null;
  }

  /// The options applied to [key], or none.
  List<String> optionsOf(String key) {
    final Object? v = values[key];
    return v is List ? <String>[for (final Object? o in v) if (o is String) o] : const <String>[];
  }

  /// One canonical text for the set: the keys sorted, so the same filters are always the same querystring (and the
  /// same key of the map's pins cache).
  String get _canonical {
    final List<String> keys = values.keys.toList()..sort();
    return jsonEncode(<String, Object>{for (final String k in keys) k: values[k]!});
  }

  /// What G1 and the map's pins take, sent only beside ONE type: `floors` as its own parameter, the rest as `spec`.
  Map<String, String> get query {
    final Map<String, Object> spec = <String, Object>{};
    int? floors;
    final List<String> keys = values.keys.toList()..sort();
    for (final String k in keys) {
      if (k == 'floors') {
        floors = numberOf(k);
      } else {
        spec[k] = values[k]!;
      }
    }
    return <String, String>{
      if (floors != null) 'floors': '$floors',
      if (spec.isNotEmpty) 'spec': jsonEncode(spec),
    };
  }

  @override
  bool operator ==(Object other) => other is TypeSpecFilters && other._canonical == _canonical;

  @override
  int get hashCode => _canonical.hashCode;

  @override
  String toString() => 'TypeSpecFilters($_canonical)';
}

/// The pill a type filter's applied value reads as on the board: «مسبح», «مفروشة بالكامل», «التأثيث: مفروشة،
/// مفروشة بالكامل», «عرض الشارع: 15 م فأكثر», «عدد الأشخاص في الغرفة: حتى 3», «الدور: الأرضي».
String typeFilterTagLabel(TypeFilter f, Object value) {
  final String unit = f.field.unit == null ? '' : ' ${f.field.unit}';
  switch (f.mode) {
    case TypeFilterMode.has:
      return f.field.label;
    case TypeFilterMode.anyOf:
      final List<String> chosen = value is List ? <String>[for (final Object? o in value) if (o is String) o] : <String>[];
      return chosen.length == 1 ? chosen.first : '${f.field.label}: ${chosen.join('، ')}';
    case TypeFilterMode.atLeast:
      final Object? n = value is Map ? value['min'] : null;
      return '${f.field.label}: $n$unit فأكثر';
    case TypeFilterMode.atMost:
      final Object? n = value is Map ? value['max'] : null;
      if (f.key == 'floorNumber' && n == 0) return '${f.field.label}: الأرضي';
      return '${f.field.label}: حتى $n$unit';
  }
}
