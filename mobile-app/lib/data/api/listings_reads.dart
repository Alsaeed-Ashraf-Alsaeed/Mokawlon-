// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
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
    num? priceMin,
    num? priceMax,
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
    this.truncated = false,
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

  /// The read took a limit and no cursor, and came back FULL: rows may exist past it that no read
  /// reaches yet (G12, H9, I8 and D9 take a limit of fifty and no cursor), so the list is not
  /// known to be whole. [exhausted] says no further page can be read; this says the end is not the
  /// end of the owner's rows (rev22, N-c on RUN-ENDED).
  final bool truncated;

  /// The same page with [listings] narrowed, for callers that post-filter.
  /// Keeps the cursor and the verdict intact.
  ListingsPage withListings(List<Listing> filtered) => ListingsPage(
        listings: filtered,
        cursor: cursor,
        exhausted: exhausted,
        truncated: truncated,
      );
}
