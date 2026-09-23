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
/// list and the admin queue stay on `PropertiesFirestore` and are not part of
/// this seam. The map's pins joined it in 53d, as `List<Property>` with the
/// cap made visible ([PinsResult.truncated]).
///
/// WHERE THE TWO IMPLEMENTATIONS DIFFER, ON PURPOSE — one list, so the next
/// divergence arrives as the fourth and not as a first, and so the day the
/// Firestore half is deleted this is the list of behaviours that stop being
/// divergences and become the behaviour (c8, 53d):
///   1. the place sentinel — both normalise «الكل»/whitespace first (was a
///      divergence in 53b, closed; kept here as the rule);
///   2. [fetchSimilar] on a subject the server does not consider live —
///      Firestore answers neighbours, the API answers an EMPTY rail (fails
///      toward showing less);
///   3. [PinsResult.truncated]'s basis — Firestore: the document cap was
///      reached before the liveness filter (may say «أول» when N is all there
///      is, never under-claims); API: the pin cap was reached, exact. The
///      count shown is the pins rendered on both.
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

  /// The two implementations DIFFER here on purpose (c8, 53c): Firestore
  /// answers neighbours for a subject in any state; the API answers 404 for a
  /// subject `properties_live` does not serve — a seller's own expired or
  /// pending advert — and that is an EMPTY rail, not an error. Empty is the
  /// safe direction; the seam's promise holds everywhere else.
  Future<List<Property>> fetchSimilar(Property property, {int limit = 4});

  /// Every live, pinned advert — one bounded read. [truncated] says the cap
  /// was reached, so the map can say «the first 500» instead of implying
  /// completeness.
  Future<PinsResult> fetchPins({PropertyOfferGroup? offerGroup, int limit = 500});
}

class PinsResult {
  const PinsResult({required this.pins, required this.truncated});

  final List<Property> pins;

  /// The cap was reached: there are pins the map is not showing.
  final bool truncated;
}
