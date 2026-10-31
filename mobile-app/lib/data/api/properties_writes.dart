// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/asked_service_model.dart' show AskedService;
import '../models/property_model.dart';
import 'api_client.dart';
import 'photo_uploads.dart' show createUploadsToApi, editPhotosToApi;
import 'listings_writes.dart' show contactPhoneE164;
import 'places_api.dart';
import 'secure_token_store.dart';

/// Where an advertiser's property is WRITTEN (H4e-2): Firestore until the write
/// flip, the API's G7/G8 in an API build — the shape `ListingsWrites` set.
abstract class PropertiesWrites {
  /// A new advertisement, born pending. Answers its id.
  Future<String> publish(Property property);

  /// The advertiser's own edit. Answers the status the store left it in: [PropertyStatus.pending] — back
  /// into review — when anything reviewable changed, which on Firestore is every edit (the rules
  /// let an author write content only at pending); on the API an edit that changed nothing keeps
  /// the status it had, an approval or a refusal (0347, the row's own comparison and the
  /// gallery's), and the route answers it (R22-W13-1).
  Future<PropertyStatus> updateContent(Property property);

  /// The advertiser pausing, resuming, or marking the deal reserved or closed
  /// (G9, H4h-1) — NOT an edit: an approved advertisement keeps its approval,
  /// and switching one back on under a lapsed or incomplete licence is the
  /// server's to refuse, naming the term as a create does (`licence_expired`,
  /// `licence_required`, `licence_expiry_required`, `fal_licence_required`;
  /// 0322, PL3, PL4). Nothing to say is nothing sent.
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus});

  /// Off the board, for good (G10): the photographs go with it.
  Future<void> delete(String id);

  /// Whether this store tells the moderators itself (0298 does, on the API).
  bool get moderatorsAreTold;

  /// Whether an advertisement published here with no contact number is called
  /// at the advertiser's own number instead: Firestore's page dials it
  /// ([Property.callablePhone]); the API's shows no call button — a null
  /// contact is no number (0080; the owner's answer BC: only the number typed).
  /// The form promises the account's number only where this holds.
  bool get showsAccountPhoneWithoutContact;
}

/// G7 and G8 over the wire, as the signed-in advertiser.
class PropertiesWritesApi implements PropertiesWrites {
  PropertiesWritesApi(this._client, this._places);

  factory PropertiesWritesApi.fromEnvironment() {
    final ApiClient client = ApiClient.fromEnvironment(tokens: SecureTokenStore());
    return PropertiesWritesApi(client, PlacesApi.shared());
  }

  final ApiClient _client;
  final PlacesApi _places;

  @override
  bool get moderatorsAreTold => true;

  @override
  bool get showsAccountPhoneWithoutContact => false;

  @override
  Future<String> publish(Property property) async {
    final Map<String, dynamic> body = propertyDraftToApi(property, await _places.catalogue());
    final Map<String, dynamic> json = await _client.postJson('/properties', body, auth: true);
    return '${json['id']}';
  }

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    final Map<String, dynamic> body = propertyDraftToApi(property, await _places.catalogue(), edit: true);
    final Map<String, dynamic> answer = await _client.sendJson('PUT', '/properties/${property.id}', body, auth: true);
    // G8 answers {id, status}. A status this build does not know reads as pending, as the model
    // reads one: never as approved.
    return PropertyStatus.values.asNameMap()[answer['status']] ?? PropertyStatus.pending;
  }

  /// G9: `PATCH /properties/:id/flags`, only the fields that changed — the
  /// route refuses an empty body, and Firestore's twin sends nothing too.
  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {
    final Map<String, dynamic> body = <String, dynamic>{
      if (isActive != null) 'isActive': isActive,
      if (dealStatus != null) 'dealStatus': dealStatus.name,
    };
    if (body.isEmpty) return;
    await _client.sendJson('PATCH', '/properties/$id/flags', body, auth: true);
  }

  /// G10: `DELETE /properties/:id`, answered 204.
  @override
  Future<void> delete(String id) => _client.delete('/properties/$id', auth: true);
}

/// The draft → the API's `DRAFT_BODY` (property-routes.ts): the inverse of
/// `propertyJsonFromApi`, one table —
///   offerType / advertiserRole → the enum's NAME (the server's words are the
///   app's) · city/district → ids from the catalogue · contactPhone → E.164 or
///   null · price 0 → null (unpriced) · adLicenseExpiry: the form keeps a
///   `DateTime.toString()`, the column is a DATE, so the day alone goes and ''
///   goes as null · locationUrl through the same maps-only filter the
///   Firestore write uses · images → on a create the uploads behind them; on
///   an [edit], each photograph as its upload or kept by its address (H4i), in
///   the form's order — the floor of three counts both.
///
/// Refused HERE, before a byte is sent: on a create, a photograph with no
/// upload behind it (`photo_not_uploaded` — a new advertisement holds nothing
/// to keep), and a contact number no shape of a phone (`invalid_phone`).
Map<String, dynamic> propertyDraftToApi(Property p, PlaceNames names, {bool edit = false}) {
  final Map<String, dynamic> gallery = edit
      ? <String, dynamic>{'photos': editPhotosToApi(p.images, p.uploadIds)}
      : <String, dynamic>{'uploadIds': createUploadsToApi(p.images, p.uploadIds)};
  final String? contact = contactPhoneE164(p.contactPhone);
  if (p.contactPhone.trim().isNotEmpty && contact == null) throw const ApiException(0, 'invalid_phone');

  final String city = p.city.trim(), district = p.district.trim();
  final int? cityId = city.isEmpty ? null : names.cityId(city);
  final int? districtId = cityId == null || district.isEmpty ? null : names.districtId(cityId, district);

  return <String, dynamic>{
    'title': p.title.trim(),
    'description': p.description.trim(),
    'propertyType': p.propertyType,
    'offerType': p.offerType.name,
    'advertiserRole': p.advertiserRole.name,
    'contactPhone': contact,
    'cityId': cityId,
    'districtId': districtId,
    'lat': p.lat,
    'lng': p.lng,
    'locationUrl': AskedService.mapsUrlOrEmpty(p.locationUrl),
    'nationalAddress': p.nationalAddress.trim(),
    'area': p.area,
    'price': p.price > 0 ? p.price : null,
    'priceNegotiable': p.priceNegotiable,
    'adLicenseNumber': p.adLicenseNumber.trim(),
    'adLicenseExpiry': licenceDay(p.adLicenseExpiry),
    'falLicenseNumber': p.falLicenseNumber.trim(),
    'extraLicenseNumber': p.extraLicenseNumber.trim(),
    'hasDisputes': p.hasDisputes,
    'rightsNotes': p.rightsNotes.trim(),
    'specs': Map<String, dynamic>.from(p.specs),
    ...gallery,
  };
}

/// `YYYY-MM-DD` from what the form keeps — a `DateTime.toString()`, an ISO
/// string, or the day itself — and null for nothing. The column is a DATE and
/// the server compares it against Riyadh's day in SQL; a time or a zone here
/// would be a fourth reader of that rule.
String? licenceDay(String raw) {
  final RegExpMatch? m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})').firstMatch(raw.trim());
  if (m == null) return null;
  // A shape is not a date: '2027-13-45' matches, and Dart's DateTime.parse NORMALISES it rather than
  // refusing it — so the parsed date has to say the same day back. Unreachable from the form, which
  // holds a DateTime, but the function is honest on its own (mokawlon-c8, H4e-2).
  final DateTime? parsed = DateTime.tryParse(m.group(0)!);
  final bool same = parsed != null && parsed.year == int.parse(m.group(1)!) && parsed.month == int.parse(m.group(2)!) && parsed.day == int.parse(m.group(3)!);
  return same ? m.group(0) : null;
}
