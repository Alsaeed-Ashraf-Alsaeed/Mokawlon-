// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/property_model.dart';
import '../properties/property_schema.dart';
import '../web_services/users_firestore/properties_firestore.dart' show PropertiesPage;
import 'page.dart';

/// The public reads of قسم العقارات as the cubit consumes them — the board,
/// the home strip, one property by id, and the similar rail — whichever store
/// answers. `PropertiesFirestore` implements it today; `PropertiesApi` against
/// the API; a build chooses by `ApiConfig.enabled`. Writes, the author's own
/// list, the admin queue and the map's pins stay on `PropertiesFirestore` and
/// are not part of this seam (the pins are 53d: a different shape).
abstract class PropertiesReads {
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    num? priceMin,
    num? priceMax,
    PageCursor? startAfter,
    int? limit,
  });

  Future<PropertiesPage> fetchStrip({int? limit});

  Future<Property?> fetchById(String id);

  Future<List<Property>> fetchSimilar(Property property, {int limit = 4});
}
