// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../models/property_model.dart';
import '../properties/board_ranges.dart';
import '../properties/property_schema.dart';
import '../properties/type_filters.dart';
import 'page.dart';

// Every implementation of this seam names the type of [PropertiesReads.fetchBoard]'s `specs`; it comes with the seam.
export '../properties/type_filters.dart' show TypeSpecFilters;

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
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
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
  ///
  /// With an [offerGroup], the board's filters narrow the pins on the server exactly as they narrow [fetchBoard]
  /// (owner, 17 Nov 2026: the map's «الفلاتر» «does the exact same as the listings properties»); a place the
  /// catalogue does not know is no pins, without a request. No order and no cursor: the pins come newest first under
  /// the cap. [specs], the one type's own filters, go only beside that one type, as on [fetchBoard].
  Future<PinsResult> fetchPins({
    PropertyOfferGroup? offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    int limit = 500,
  });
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

  /// The same page with [properties] narrowed, for callers that post-filter
  /// (liveness, blocks). Keeps the cursor and the verdict intact.
  PropertiesPage withProperties(List<Property> filtered) => PropertiesPage(
        properties: filtered,
        cursor: cursor,
        exhausted: exhausted,
      );
}
