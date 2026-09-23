// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import '../marketplace/listing_schema.dart';
import '../models/listing_model.dart';
import '../web_services/users_firestore/listings_firestore.dart' show ListingsPage;
import 'page.dart';

/// The public reads of the marketplace — the board, the home strip, one
/// listing by id, one by the old URL — as the cubit consumes them, whichever
/// store answers. `ListingsFirestore` implements it today; `ListingsApi`
/// implements it against the API; a build chooses by [ApiConfig.enabled].
/// The writes and the owner/admin reads stay on `ListingsFirestore` until the
/// write flip and are not part of this seam.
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
