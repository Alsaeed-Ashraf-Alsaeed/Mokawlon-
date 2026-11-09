// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../listings/market_ranges.dart';
import '../marketplace/listing_schema.dart';
import '../models/listing_model.dart';
import 'page.dart';

/// The public reads of the marketplace — the board, the home strip, one
/// listing by id, one by the old URL — as the cubit consumes them.
/// `ListingsApi` implements it against the API; a seam, so a test hands the
/// cubit a store of its own. The writes and the owner/admin reads are not part
/// of this seam.
abstract class ListingsReads {
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    ListingCondition? condition,
    MarketRanges ranges = MarketRanges.none,
    PageCursor? startAfter,
    int? limit,
  });

  Future<ListingsPage> fetchStrip({int? limit});

  Future<Listing?> fetchOne(String id);

  Future<Listing?> fetchByLegacySlug(String slug);
}

/// One page of listings plus the cursor for the next one.
///
/// The cursor is handed back to the caller rather than cached here — the
/// board, the home strip, «عروضي» and the admin queue are alive at once and
/// walk this collection at different speeds, so each holds its own position.
class ListingsPage {
  const ListingsPage({
    required this.listings,
    required this.cursor,
    required this.exhausted,
  });

  static const ListingsPage end = ListingsPage(
    listings: <Listing>[],
    cursor: null,
    exhausted: true,
  );

  final List<Listing> listings;

  /// Pass back as `startAfter` to advance. `null` once the end is reached.
  final PageCursor? cursor;

  final bool exhausted;

  /// The same page with [listings] narrowed, for callers that post-filter.
  /// Keeps the cursor and the verdict intact.
  ListingsPage withListings(List<Listing> filtered) => ListingsPage(
        listings: filtered,
        cursor: cursor,
        exhausted: exhausted,
      );
}
