import 'json_parsing.dart';

/// Which requests a listing should show, driven by the الكل / المفتوحة /
/// المغلقة selector on the asked-services page.
enum AskedServiceFilter {
  /// Everything, open and closed alike.
  all,

  /// Only requests still looking for a contractor. The browsing default.
  open,

  /// Only requests the owner has already closed.
  closed;

  /// Whether a request with [isOpen] belongs in this listing.
  bool matches(bool isOpen) {
    switch (this) {
      case AskedServiceFilter.all:
        return true;
      case AskedServiceFilter.open:
        return isOpen;
      case AskedServiceFilter.closed:
        return !isOpen;
    }
  }
}

class AskedService {
  String customerName, customerImageUrl, customerPhone, serviceDetails, date,location;

  /// Whether the request is still accepting contractors.
  ///
  /// The owner of the request closes it once they have hired somebody
  /// ("تم العثور على مقاول") so contractors stop calling them, and can reopen it
  /// again later.
  ///
  /// Defaults to `true` when the field is absent. Every `askedServices`
  /// document written before this feature shipped has no `isOpen` key at all,
  /// and those requests must keep reading as open rather than silently
  /// disappearing from the list.
  bool isOpen;

  /// How many contractors have applied.
  ///
  /// Denormalised onto the request document and maintained with
  /// `FieldValue.increment`, so the owner's card can show a count without a
  /// `count()` aggregation or a subcollection read per card. Legacy documents
  /// have no field and read as 0.
  int applicationsCount;

  /// How many distinct signed-in users have opened this request.
  ///
  /// Counted going forward only — documents that predate the field read as 0
  /// and are never backfilled. Deduplicated per user in `shared_preferences`
  /// and incremented with `FieldValue.increment`, so it costs at most one write
  /// per user per request, ever.
  int views;

  AskedService({
    required this.customerName,
    required this.customerImageUrl,
    required this.customerPhone,
    required this.serviceDetails,
    required this.date,
    required this.location,
    this.isOpen = true,
    this.applicationsCount = 0,
    this.views = 0,
  });

  Map<String,dynamic> toJson() {
    return {
      'customerName': customerName,
      'customerImageUrl': customerImageUrl,
      'customerPhone': customerPhone,
      'serviceDetails': serviceDetails,
      'date': date,
      'location': location,
      'isOpen': isOpen,
      'applicationsCount': applicationsCount,
      'views': views,
    };
  }

  factory AskedService.fromJson(Map e) {
    return AskedService(
      customerName: asString(e['customerName']),
      customerImageUrl: asString(e['customerImageUrl']),
      customerPhone: asString(e['customerPhone']),
      serviceDetails: asString(e['serviceDetails']),
      date: asString(e['date']),
      location: asNonEmptyString(e['location'], fallback: 'الرياض'),
      // Absent field => open. See [isOpen].
      isOpen: asBool(e['isOpen'], fallback: true),
      applicationsCount: asNum(e['applicationsCount']).toInt(),
      views: asNum(e['views']).toInt(),
    );
  }
}
