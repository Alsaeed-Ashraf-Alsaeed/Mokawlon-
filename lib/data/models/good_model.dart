import '../arabic_text.dart';
import 'json_parsing.dart';

class GoodModel {
  String name, user, date, phone, comment, price, imagesUrl;
  bool wasLargeEquipment;
 String? location;

  /// Whether this listing is still for sale.
  ///
  /// Service requests have had [AskedService.isOpen] since before this app
  /// shipped; goods never got the equivalent, so a bulldozer sold three months
  /// ago sits in the feed looking exactly like one available today. It costs
  /// the buyer a wasted call and the seller a call they have to keep taking.
  ///
  /// **Defaults to `true`, and every listing written before this field existed
  /// reads as available.** The opposite default would mark the entire
  /// marketplace sold the moment this shipped.
  bool isAvailable;
  GoodModel({
    required this.name,
    required this.date,
    required this.phone,
    required this.comment,
    required this.price,
    required this.user,
    required this.wasLargeEquipment,
    required this.location,
    required this.imagesUrl,
    this.isAvailable = true,
  });

  Map<String, dynamic> toJson() {
    return {
      'name': name,
      'date': date,
      'phone': phone,
      'comment': comment,
      'price': price,
      'imagesUrl': imagesUrl,
      'user': user,
      'wasLargeEquipment': wasLargeEquipment,
      'location': location,
      'isAvailable': isAvailable,
    };
  }

  factory GoodModel.fromJson(Map e) {
    return GoodModel(
      name: asString(e['name']),
      date: asString(e['date']),
      phone: asString(e['phone']),
      comment: asString(e['comment']),
      // Stored as a String but semantically numeric: some documents hold a
      // number here, which used to throw and kill the whole goods page.
      price: asString(e['price']),
      imagesUrl: asString(e['imagesUrl']),
      user: asString(e['user']),
      wasLargeEquipment: asBool(e['wasLargeEquipment']),
      // Nullable by design — the UI treats a missing location as "unfiltered".
      location: e['location'] == null ? null : asString(e['location']),
      // Absent field => available. See [isAvailable].
      isAvailable: asBool(e['isAvailable'], fallback: true),
    );
  }
}

/// Price helpers for a field that is stored as text.
///
/// `price` is a `String` because production documents hold both numbers and
/// free text ("قابل للتفاوض", "٥٠٠٠ ريال"), and parsing it eagerly used to take
/// the whole goods page down. These read it defensively instead, so the
/// marketplace can sort and filter on price without changing what is stored or
/// rejecting a listing whose seller wrote words.
extension GoodPrice on GoodModel {
  /// The numeric price, or `null` when the field holds no usable number.
  ///
  /// Digits are pulled out of whatever is there, so "5,000 ريال" reads as 5000
  /// and "حسب الطلب" reads as `null` — which sorts last rather than as free.
  num? get numericPrice {
    final String raw = price.trim();
    if (raw.isEmpty) return null;

    final String digits = raw.replaceAll(RegExp(r'[^0-9.]'), '');
    if (digits.isEmpty) return null;

    final num? parsed = num.tryParse(digits);
    if (parsed == null || !parsed.isFinite || parsed <= 0) return null;
    return parsed;
  }

  bool get hasNumericPrice => numericPrice != null;

  /// Whether this listing matches a free-text [query].
  ///
  /// Runs over the name, the description and the city through
  /// `normalizeArabic`, so "حفاره" finds "حفارة". An empty query matches
  /// everything, so clearing the box restores the feed rather than emptying it.
  ///
  /// Client-side over the pages already fetched, like every other search in
  /// this app: Firestore has no substring search, and the alternatives are far
  /// outside this project's read budget.
  bool matchesQuery(String query) {
    final String needle = normalizeArabic(query.trim());
    if (needle.isEmpty) return true;

    if (normalizeArabic(name).contains(needle)) return true;
    if (normalizeArabic(comment).contains(needle)) return true;
    final String? city = location;
    if (city != null && normalizeArabic(city).contains(needle)) return true;
    return false;
  }
}

/// How the goods list is ordered.
enum GoodSort {
  /// Newest listing first. The order the marketplace has always had.
  newest,
  cheapest,
  dearest;

  String get label {
    switch (this) {
      case GoodSort.newest:
        return 'الأحدث';
      case GoodSort.cheapest:
        return 'الأقل سعرًا';
      case GoodSort.dearest:
        return 'الأعلى سعرًا';
    }
  }
}

/// Orders [goods] without mutating the caller's list.
///
/// Two rules, both matching how the offers list already behaves:
///
///  * a sold listing sinks below every available one, whatever the sort — it is
///    still worth seeing (it tells a buyer what this equipment goes for) but it
///    is not something they can buy;
///  * a listing whose price is not a number sinks to the bottom of a price sort
///    rather than being dropped or treated as free. "حسب الطلب" is a real
///    answer, and sorting it as zero would put it above every genuine bargain.
List<GoodModel> sortGoods(List<GoodModel> goods, GoodSort sort) {
  final List<GoodModel> ordered = List<GoodModel>.from(goods);

  ordered.sort((GoodModel a, GoodModel b) {
    if (a.isAvailable != b.isAvailable) return a.isAvailable ? -1 : 1;

    if (sort != GoodSort.newest) {
      final num? pa = a.numericPrice;
      final num? pb = b.numericPrice;
      if ((pa == null) != (pb == null)) return pa == null ? 1 : -1;
      if (pa != null && pb != null && pa != pb) {
        return sort == GoodSort.cheapest
            ? pa.compareTo(pb)
            : pb.compareTo(pa);
      }
    }

    // Dates are the app-wide `DateTime.now().toString()` format, which is
    // lexicographically ordered, so comparing the strings compares the
    // instants — and cannot throw on a malformed one the way `parse` can.
    return b.date.compareTo(a.date);
  });

  return ordered;
}
