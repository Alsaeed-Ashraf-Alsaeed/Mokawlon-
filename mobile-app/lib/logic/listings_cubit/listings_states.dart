// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

import '../../data/posted_since.dart';

/// States emitted by `ListingsCubit`.
///
/// Four surfaces listen to this one cubit — the home strip, the public board,
/// the seller's own «عروضي», and the admin queue — so each narrows with
/// `buildWhen` to the state class it cares about. One class per surface: they
/// hold genuinely different sets, and a shared list would have each rebuilding
/// on the others' fetches. The same arrangement `PropertiesStates` uses.
abstract class ListingsStates {}

class ListingsInitialState extends ListingsStates {}

/// The home strip: already filtered to what belongs on screen — live by every
/// gate at once, and not published by somebody this user has blocked. An empty
/// list is a normal state for a young section, not an error.
class ListingsStripState extends ListingsStates {
  ListingsStripState({
    required this.listings,
    this.loading = false,
    this.error,
  });

  final List<Listing> listings;

  /// The first fetch is in flight — distinguished from "loaded and empty" so
  /// the strip holds its place instead of appearing after a beat.
  final bool loading;
  final String? error;

  bool get isEmpty => listings.isEmpty;
}

/// The public board, for whichever tab and filters are selected.
class ListingsBoardState extends ListingsStates {
  ListingsBoardState({
    required this.listings,
    required this.offerGroup,
    required this.completed,
    this.city = '',
    this.district = '',
    this.categoryFilter = '',
    this.condition,
    this.since = kAnyTime,
    this.sort = ListingSort.newest,
    this.loading = false,
    this.loadingMore = false,
    this.error,
  });

  final List<Listing> listings;

  /// The filters this list was fetched for, carried ON the state so a page
  /// arriving after the user switched tabs is recognised as stale by the
  /// widget rather than rendered under the wrong heading.
  final ListingOfferGroup offerGroup;
  final String city;

  /// A حي of [city], or `''` for all of them. Carried for the same reason the
  /// city is: the chip repaints from the state, not from a local field.
  final String district;

  /// A group key, a leaf key, or empty. The board expands a group to its
  /// leaves before querying, because only the leaf is stored.
  final String categoryFilter;
  final ListingCondition? condition;
  final PostedSince since;
  final ListingSort sort;

  /// Nothing more to fetch — the end of the collection under these filters.
  final bool completed;
  final bool loading;
  final bool loadingMore;
  final String? error;

  bool get isEmpty => listings.isEmpty;
}

/// «عروضي» — every status, because this is where a seller learns something is
/// still in review or was refused, and reads the reason.
class MyListingsState extends ListingsStates {
  MyListingsState({
    required this.listings,
    required this.completed,
    this.loading = false,
    this.loadingMore = false,
    this.error,
  });

  final List<Listing> listings;
  final bool completed;
  final bool loading;
  final bool loadingMore;
  final String? error;

  bool get isEmpty => listings.isEmpty;

  int get pendingCount =>
      listings.where((Listing l) => l.status == ListingStatus.pending).length;
}

/// The moderator's queue.
class ListingsAdminState extends ListingsStates {
  ListingsAdminState({
    required this.listings,
    required this.filter,
    required this.completed,
    this.loading = false,
    this.loadingMore = false,
    this.error,
  });

  final List<Listing> listings;
  final ListingStatus filter;
  final bool completed;
  final bool loading;
  final bool loadingMore;
  final String? error;

  bool get isEmpty => listings.isEmpty;
}

/// A write landed. Carried as its own state rather than a flag on the list
/// states so a screen can show it once, on transition, instead of every
/// rebuild.
class ListingsActionSuccessState extends ListingsStates {
  ListingsActionSuccessState({required this.operation, required this.message});

  /// `publish`, `resubmit`, `decide`, `availability`, `delete`.
  final String operation;
  final String message;
}

class ListingsActionFailureState extends ListingsStates {
  ListingsActionFailureState({required this.operation, required this.error, this.field});

  final String operation;

  /// The field of the body the server named in a refusal (`field`, listing-routes.ts: `unitKey`, `offerType`, `uploadIds`…), when it named one: what lets the
  /// publish form mark that field red and take the seller to it (goods plan §8.1.6). Null for a refusal that names none, and for every failure that is not the
  /// server's answer to a write of a listing.
  final String? field;

  /// The API's refusal, by its reason or its code, as `kApiMessages` keys it —
  /// a screen that says «تعذّر الحفظ» for every refusal teaches the seller
  /// nothing; and `too-many-pending`, the cubit's own token for the cap.
  final String error;
}
