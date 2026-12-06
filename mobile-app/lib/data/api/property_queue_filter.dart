// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The approval queue's filters and sort, the app's half (owner, 10 Nov 2026: "in the admin app when
// they approve proprties add. a lot of filters ... like the newest the oldest and with letters and
// so on like sorting too"). The server's half is G13's pending read (b1f86760, property-routes.ts):
// PENDING ONLY, every filter server-side, because the queue is fifty rows with no cursor and a
// filter run over them here could only ever look through the fifty oldest.
import '../text_cut.dart';

/// G13's `sort`, by the server's own words (PROPERTY_QUEUE_SORTS). [oldest] is the default and is
/// never sent: the queue read with no parameter is the statement it always was.
enum PropertyQueueSort { oldest, newest, titleAsc, titleDesc, priceAsc, priceDesc, areaAsc, areaDesc, ownerAsc }

/// G13's `licence`: the advertisement's REGA licence still running, or lapsed (the server's word).
enum PropertyQueueLicence { valid, lapsed }

/// Why a filter is not asked: each is the app's own check of what G13 would refuse or answer with
/// nothing. A filter with a problem is never sent.
enum PropertyQueueFilterProblem {
  /// Something was typed and it folds to nothing (only marks, tatweel or spaces): G13 refuses it
  /// with a 400, since it would match every row.
  emptyQuery,

  /// A lowest price above the highest: G13's 400 `bad_range`.
  priceRange,

  /// A smallest area above the largest: G13's 400 `bad_range`.
  areaRange,

  /// "Waiting at least N days" with "waiting under M days" where N >= M: no row can be both, so the
  /// server answers nothing, which would read as an empty queue.
  waitingRange,

  /// More days than G13 takes (3650).
  waitingTooLong,
}

/// What the moderator narrowed the pending queue to, and in what order. Every field is optional and
/// the set given is ANDed, as G13 reads them. Immutable: the page swaps a whole new one in.
class PropertyQueueFilter {
  const PropertyQueueFilter({
    this.q = '',
    this.propertyType,
    this.offerType,
    this.advertiserRole,
    this.regionId,
    this.cityId,
    this.districtId,
    this.licence,
    this.hasDisputes,
    this.hasPhotos,
    this.priceMin,
    this.priceMax,
    this.areaMin,
    this.areaMax,
    this.waitingOverDays,
    this.waitingUnderDays,
    this.sort = PropertyQueueSort.oldest,
  });

  /// G13's bounds on `q` and on the waiting days.
  static const int qMax = 60;
  static const int waitingMaxDays = 3650;

  /// Letters: the title, the advertiser's name and the two licence numbers, folded by the server.
  final String q;

  /// `kPropertyTypes`' key, `PropertyOfferType`'s name and `AdvertiserRole`'s name: the server's
  /// words are the app's (properties_writes.dart).
  final String? propertyType;
  final String? offerType;
  final String? advertiserRole;

  /// The place, as the board asks it (properties_api.dart): a province — a region's own row, the
  /// picker's whole-province rung — is [regionId], every city in it; a city is [cityId], with its
  /// district if one was picked. Never both a region and a city.
  final int? regionId;
  final int? cityId;
  final int? districtId;
  final PropertyQueueLicence? licence;
  final bool? hasDisputes;
  final bool? hasPhotos;
  final num? priceMin;
  final num? priceMax;
  final num? areaMin;
  final num? areaMax;

  /// Waiting at least / less than this many days since it entered the queue.
  final int? waitingOverDays;
  final int? waitingUnderDays;

  final PropertyQueueSort sort;

  /// [q] as G13 will fold it for emptiness: the short-vowel marks (U+064B to U+0652) and the tatweel
  /// dropped, then trimmed — search-key.ts's MARKS, the one set the server strips.
  static String _folded(String q) => q.replaceAll(RegExp('[ً-ْـ]'), '').trim();

  /// The text sent as `q`: trimmed, cut between characters within [qMax] CODE POINTS (the route's own unit: Ajv
  /// `maxLength` 60; the box stops at the same number), or null when there is no search.
  String? get _query {
    final String t = q.trim();
    if (t.isEmpty || _folded(t).isEmpty) return null;
    return cutTextToCodePoints(t, qMax);
  }

  /// How many narrowings are on: the search counts one, the place one, each range one. The sort is
  /// an order, not a filter, and does not count.
  int get activeCount => <bool>[
        q.trim().isNotEmpty,
        propertyType != null,
        offerType != null,
        advertiserRole != null,
        regionId != null || cityId != null || districtId != null,
        licence != null,
        hasDisputes != null,
        hasPhotos != null,
        priceMin != null || priceMax != null,
        areaMin != null || areaMax != null,
        waitingOverDays != null || waitingUnderDays != null,
      ].where((bool on) => on).length;

  /// Whether anything narrows the queue (the sort aside).
  bool get narrows => activeCount > 0;

  /// The first reason this filter cannot be asked, or null when it can.
  PropertyQueueFilterProblem? get problem {
    if (q.trim().isNotEmpty && _folded(q).isEmpty) return PropertyQueueFilterProblem.emptyQuery;
    if (priceMin != null && priceMax != null && priceMin! > priceMax!) return PropertyQueueFilterProblem.priceRange;
    if (areaMin != null && areaMax != null && areaMin! > areaMax!) return PropertyQueueFilterProblem.areaRange;
    if ((waitingOverDays ?? 0) > waitingMaxDays || (waitingUnderDays ?? 0) > waitingMaxDays) {
      return PropertyQueueFilterProblem.waitingTooLong;
    }
    if (waitingOverDays != null && waitingUnderDays != null && waitingOverDays! >= waitingUnderDays!) {
      return PropertyQueueFilterProblem.waitingRange;
    }
    return null;
  }

  /// G13's query beyond `status` and `limit`: only what is set, never an empty `q`, and no `sort`
  /// for the default order. Numbers as Dart writes them (`1500000`, `120.5`).
  Map<String, String> toQuery() => <String, String>{
        if (_query != null) 'q': _query!,
        if (propertyType != null) 'propertyType': propertyType!,
        if (offerType != null) 'offerType': offerType!,
        if (advertiserRole != null) 'advertiserRole': advertiserRole!,
        if (regionId != null) 'regionId': '$regionId',
        if (cityId != null) 'cityId': '$cityId',
        if (districtId != null) 'districtId': '$districtId',
        if (licence != null) 'licence': licence!.name,
        if (hasDisputes != null) 'hasDisputes': '$hasDisputes',
        if (hasPhotos != null) 'hasPhotos': '$hasPhotos',
        if (priceMin != null) 'priceMin': '$priceMin',
        if (priceMax != null) 'priceMax': '$priceMax',
        if (areaMin != null) 'areaMin': '$areaMin',
        if (areaMax != null) 'areaMax': '$areaMax',
        if (waitingOverDays != null) 'waitingOverDays': '$waitingOverDays',
        if (waitingUnderDays != null) 'waitingUnderDays': '$waitingUnderDays',
        if (sort != PropertyQueueSort.oldest) 'sort': sort.name,
      };

  /// This filter with [text] as the search, everything else kept.
  PropertyQueueFilter withQuery(String text) => _with(q: text);

  /// This filter in [order], everything else kept.
  PropertyQueueFilter withSort(PropertyQueueSort order) => _with(sort: order);

  /// Every narrowing off, the search included; the order kept («مسح التصفية» clears what narrows,
  /// not how the rows are ordered).
  PropertyQueueFilter cleared() => PropertyQueueFilter(sort: sort);

  /// [other]'s narrowings with this filter's search and order: what the filter sheet hands back,
  /// since the search box and the sort menu live outside it.
  PropertyQueueFilter narrowedAs(PropertyQueueFilter other) => PropertyQueueFilter(
        q: q,
        propertyType: other.propertyType,
        offerType: other.offerType,
        advertiserRole: other.advertiserRole,
        regionId: other.regionId,
        cityId: other.cityId,
        districtId: other.districtId,
        licence: other.licence,
        hasDisputes: other.hasDisputes,
        hasPhotos: other.hasPhotos,
        priceMin: other.priceMin,
        priceMax: other.priceMax,
        areaMin: other.areaMin,
        areaMax: other.areaMax,
        waitingOverDays: other.waitingOverDays,
        waitingUnderDays: other.waitingUnderDays,
        sort: sort,
      );

  PropertyQueueFilter _with({String? q, PropertyQueueSort? sort}) => PropertyQueueFilter(
        q: q ?? this.q,
        propertyType: propertyType,
        offerType: offerType,
        advertiserRole: advertiserRole,
        regionId: regionId,
        cityId: cityId,
        districtId: districtId,
        licence: licence,
        hasDisputes: hasDisputes,
        hasPhotos: hasPhotos,
        priceMin: priceMin,
        priceMax: priceMax,
        areaMin: areaMin,
        areaMax: areaMax,
        waitingOverDays: waitingOverDays,
        waitingUnderDays: waitingUnderDays,
        sort: sort ?? this.sort,
      );
}

/// G13's pending answer: the rows, how many pending rows match (at most 1000) and whether more do.
/// [total] is null from a server before b1f86760, which sends no count.
class PropertyQueuePage<T> {
  const PropertyQueuePage(this.items, {this.total, this.totalCapped = false});

  final List<T> items;
  final int? total;
  final bool totalCapped;

  /// There are rows behind the ones shown: the server counted more, or (with no count) the page
  /// came back full.
  bool moreThanShown(int pageSize) =>
      total == null ? items.length >= pageSize : (totalCapped || total! > items.length);
}
