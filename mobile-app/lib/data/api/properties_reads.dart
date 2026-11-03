// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/property_model.dart';
import '../properties/property_schema.dart';
import 'page.dart';

/// The public reads of قسم العقارات as the cubit consumes them — the board,
/// the home strip, one property by id, and the similar rail. `PropertiesApi`
/// implements it against the API; a seam, so a test hands the cubit a store
/// of its own. Writes, the author's own list and the admin queue are not part
/// of this seam. The map's pins joined it in 53d, as `List<Property>` with the
/// cap made visible ([PinsResult.truncated]).
///
/// WHAT THE BOARD DOES, ON PURPOSE (c8, 53d):
///   1. the place sentinel — «الكل»/whitespace is normalised first (53b; kept
///      here as the rule);
///   2. [fetchSimilar] on a subject the server does not consider live answers
///      an EMPTY rail (fails toward showing less);
///   3. [PinsResult.truncated] says the pin cap was reached, exact. The count
///      shown is the pins rendered.
abstract class PropertiesReads {
  /// Rows fetched per page of a board.
  static const int pageSize = 15;

  /// How many adverts the home strip asks for — paid on every cold start of
  /// the home screen, so it stays small. Matches the sponsored strip.
  static const int stripSize = 6;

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

  /// On purpose (c8, 53c): the API answers 404 for a subject
  /// `properties_live` does not serve — a seller's own expired or pending
  /// advert — and that is an EMPTY rail, not an error. Empty is the safe
  /// direction.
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

/// One page of listings plus the cursor for the next one.
///
/// The cursor is handed back to the caller rather than cached on the service —
/// the board, the home strip, "عقاراتي" and the admin queue are alive at the
/// same time and walk this collection at different speeds, so each holds its
/// own position. Same contract as `SponsoredAdsPage`.
class PropertiesPage {
  const PropertiesPage({
    required this.properties,
    required this.cursor,
    required this.exhausted,
    this.truncated = false,
  });

  /// Nothing left to read — and no query was issued to find that out.
  static const PropertiesPage end = PropertiesPage(
    properties: <Property>[],
    cursor: null,
    exhausted: true,
  );

  final List<Property> properties;

  /// Pass back as `startAfter` to advance. `null` once the end is reached.
  final PageCursor? cursor;

  final bool exhausted;

  /// The read took a limit and no cursor, and came back FULL: rows may exist past it that no read
  /// reaches yet (G12, H9, I8 and D9 take a limit of fifty and no cursor), so the list is not
  /// known to be whole. [exhausted] says no further page can be read; this says the end is not the
  /// end of the owner's rows (rev22, N-c on RUN-ENDED).
  final bool truncated;

  /// The same page with [properties] narrowed, for callers that post-filter
  /// (liveness, blocks). Keeps the cursor and the verdict intact.
  PropertiesPage withProperties(List<Property> filtered) => PropertiesPage(
        properties: filtered,
        cursor: cursor,
        exhausted: exhausted,
        truncated: truncated,
      );
}
