// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:real_state/data.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';

import 'listings_states.dart';

/// سوق المواد والمعدات, across all four of its surfaces.
///
/// ## What it replaces
///
/// The marketplace's paging state used to live in `UsersCubit` beside chats,
/// ideas, profiles and everything else, so a goods fetch rebuilt screens with
/// nothing to do with goods. This is the same split `PropertiesCubit` made for
/// the property board, made here for the same reason plus one more: the
/// marketplace now has a review queue, and a queue needs somewhere to hold a
/// moderator's filter that is not the seller's own list.
///
/// ## Why it is shaped on `PropertiesCubit` rather than written fresh
///
/// The two features have the same hard parts — a public board anyone may
/// publish to, reviewed before it shows, paged with filters that cannot all be
/// server-side. Every non-obvious line in that cubit is there because
/// something went wrong once; the filter-before-guard ordering in [loadBoard]
/// is the clearest example. Rediscovering those would have cost the same bugs
/// a second time.
class ListingsCubit extends Cubit<ListingsStates> {
  ListingsCubit({
    ListingsFirestore? listingsFirestore,
    ListingsReads? listingsReads,
    ListingsWrites? listingsWrites,
    ListingsOwnerReads? listingsOwner,
    NotificationsFirestore? notificationsFirestore,
    OwnAdvertCheck? ownAdvert,
  }) : this._(
          listingsFirestore ?? ListingsFirestore(),
          listingsReads,
          listingsWrites,
          listingsOwner,
          notificationsFirestore ?? NotificationsFirestore(),
          ownAdvert,
        );

  // The public reads come from the API when the build names one
  // (`--dart-define=API_URL=…`), else from Firestore — the same instance the
  // writes still use. A test hands in either.
  ListingsCubit._(ListingsFirestore listings, ListingsReads? reads, ListingsWrites? writes, ListingsOwnerReads? owner,
      NotificationsFirestore notifications, OwnAdvertCheck? ownAdvert)
      : _listings = listings,
        _reads = reads ?? (ApiConfig.enabled ? ListingsApi.fromEnvironment() : listings),
        _writes = writes ?? (ApiConfig.enabled ? ListingsWritesApi.fromEnvironment() : listings),
        _owner = owner ?? (ApiConfig.enabled ? ListingsOwnerApi.fromEnvironment() : listings),
        _notifications = notifications,
        _ownAdvert = ownAdvert ?? (ApiConfig.enabled ? OwnAdvertCheck.fromEnvironment() : null),
        super(ListingsInitialState());

  /// Writes and the owner/admin reads: Firestore until the write flip.
  final ListingsFirestore _listings;

  /// The board, the strip, and one listing: whichever store this build reads.
  final ListingsReads _reads;

  /// A seller's publish and edit: the API when the build names one (H4d), else
  /// the same Firestore the owner reads still use. The one that tells the
  /// moderators itself is the one that says so.
  final ListingsWrites _writes;

  /// «عروضي» and one of mine whole (H4d-2): the API when the build names one, else
  /// the same Firestore. The owner's reads are neither the public reads nor the
  /// writes — every state, and on the API the uploads an edit sends back.
  final ListingsOwnerReads _owner;

  /// Whether a listing the board shows is the viewer's own ([ownsOnServer]): the API when the
  /// build names one, else none — a Firestore listing names its seller, and the page reads that.
  final OwnAdvertCheck? _ownAdvert;

  /// The three stores above, by the parameter a test hands one in through — for
  /// the tests that pin each choice in each build (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores =>
      <String, Object>{
        'listingsReads': _reads, 'listingsWrites': _writes, 'listingsOwner': _owner,
        // None on a Firestore build, whose listing names its seller.
        if (_ownAdvert case final OwnAdvertCheck check) 'ownAdvert': check,
      };

  /// The submit doorbell to the admins, and nothing else.
  ///
  /// The SELLER's decision notification is deliberately not written here:
  /// `onListingDecided` writes it server-side with a deterministic id —
  /// idempotent against redelivery, and immune to a moderator whose connection
  /// drops between the decision and the notification. A client copy beside it
  /// would double-push.
  final NotificationsFirestore _notifications;

  /// How long a loaded list is reused before it is re-read. A board this size
  /// does not change minute to minute, and every re-read is billed.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// The most pending listings one account may have in the queue at once.
  ///
  /// Client-side, not a rule: counting a seller's pending documents inside
  /// `firestore.rules` would cost a billed read on every create, and the queue
  /// is the real control. This only stops one enthusiastic supplier papering
  /// it by accident — the old marketplace has an account that posted the same
  /// advert 43 times.
  static const int maxPendingPerUser = 10;

  /// The cap's sentence, wherever a seller meets it: the form's own count before it sends, the
  /// server's refusal after it (H4a's `too_many_pending`, which [_describeError] turns into
  /// `'too-many-pending'`), and «عروضي».
  static const String tooManyPendingText =
      'لديك $maxPendingPerUser عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد';

  /// What a seller is told when a write of theirs failed, the same on the form and in «عروضي»: the
  /// cap's sentence for the cubit's own token, else [writeFailureText] — every other page's table,
  /// where an API refusal names its reason (H4d) and Firestore's codes arrive prefixed (see
  /// [_describeError]) — and [otherwise], the page's own words, for one nothing names.
  static String failureText(String? error, {required String otherwise}) =>
      error == 'too-many-pending' ? tooManyPendingText : writeFailureText(error, otherwise: otherwise);

  /// Phone of the signed-in user, or `''` for a guest.
  ///
  /// Not `late`: the board and the home strip are public, so a guest reaches
  /// this cubit before anything assigns to it, and `late` would make that a
  /// crash rather than an empty «عروضي».
  String phone = '';

  bool get isAdmin => Moderators.canModerate(phone.isEmpty ? null : phone);

  /// The strip page exactly as the server returned it, unfiltered — so an
  /// expiry or a pause re-derives the visible list without another read.
  List<Listing> _stripRaw = <Listing>[];

  List<Listing> board = <Listing>[];
  List<Listing> mine = <Listing>[];
  List<Listing> adminListings = <Listing>[];

  // ---------------------------------------------------------------- filters

  /// The offer group is the TAB, not a filter: it is always in the query, and
  /// that is what holds this collection at fifteen composite indexes instead
  /// of forty-five.
  ListingOfferGroup boardOfferGroup = ListingOfferGroup.sale;

  String boardCity = '';

  /// One rung finer: a حي of [boardCity], through the same one
  /// `array-contains`. Empty means every district of that city. Reset whenever
  /// [boardCity] changes — a حي from الرياض left standing under a newly chosen
  /// جازان is a filter describing a place that does not exist.
  String boardDistrict = '';

  /// A `kListingTypes` key, a `ListingGroup.name`, or `''` for everything.
  String boardCategory = '';

  /// Refined inside the fetched page rather than queried — see [loadBoard].
  ListingCondition? boardCondition;

  PostedSince boardSince = kAnyTime;
  ListingSort boardSort = ListingSort.newest;

  /// The price window. Server-side under a price sort — where `price` is
  /// already the ordering, so the range is free — and post-filtered under the
  /// date sort, because Firestore allows one range field and `date` owns it
  /// there. The site does exactly this in `listings.ts`.
  num? boardPriceMin;
  num? boardPriceMax;

  ListingStatus adminFilter = ListingStatus.pending;

  bool boardCompleted = false;
  bool mineCompleted = false;
  bool adminCompleted = false;

  /// The owner's list came back full from a read that takes a limit and no cursor (the page's
  /// `truncated`): its footer draws no «لا توجد … أخرى», since rows may exist past it.
  bool mineTruncated = false;

  PageCursor? _boardCursor;
  PageCursor? _mineCursor;
  PageCursor? _adminCursor;

  DateTime? _stripLoadedAt;
  DateTime? _boardLoadedAt;
  DateTime? _mineLoadedAt;

  bool _loadingStrip = false;
  bool _loadingBoard = false;
  bool _loadingMine = false;
  bool _loadingAdmin = false;

  /// A filter was tapped while a page was in flight. The finishing fetch
  /// restarts rather than being cancelled — Firestore has already been asked,
  /// and the read is billed whether or not the answer is used.
  bool _boardRefilterPending = false;

  /// Binds the signed-in account. Clears «عروضي» on a change of user, because
  /// the previous account's listings must not survive a sign-out.
  void bind(String signedInPhone) {
    if (phone == signedInPhone) return;
    phone = signedInPhone;
    mine = <Listing>[];
    _mineCursor = null;
    mineCompleted = false;
    _mineLoadedAt = null;
  }

  int get myPendingCount =>
      mine.where((Listing l) => l.status == ListingStatus.pending).length;

  /// The catalogue keys a category filter means.
  ///
  /// The chosen value may be one leaf or a whole group. Only the leaf is ever
  /// stored on a document, so a group expands to its leaves — the same
  /// expansion the site does. Capped at ten because an `in` beside an
  /// `array-contains` runs one query per value.
  List<String> get _boardCategoryKeys {
    if (boardCategory.isEmpty) return const <String>[];
    if (kListingTypes.containsKey(boardCategory)) {
      return <String>[boardCategory];
    }
    for (final ListingGroup g in ListingGroup.values) {
      if (g.name != boardCategory) continue;
      return typesInGroup(g)
          .map((ListingTypeSpec t) => t.key)
          .take(10)
          .toList();
    }
    return const <String>[];
  }

  // ------------------------------------------------------------- home strip

  Future<void> loadStrip({bool reset = false}) async {
    final bool fresh = _stripLoadedAt != null &&
        DateTime.now().difference(_stripLoadedAt!) < cacheTtl;
    if (!reset && fresh) {
      _emitStrip();
      return;
    }
    if (_loadingStrip) return;
    _loadingStrip = true;
    if (_stripRaw.isEmpty) {
      _push(ListingsStripState(listings: const <Listing>[], loading: true));
    }
    try {
      final ListingsPage page = await _reads.fetchStrip();
      _stripRaw = page.listings;
      _stripLoadedAt = DateTime.now();
      _emitStrip();
    } catch (e, s) {
      _logError('loadStrip', e, s);
      _stripLoadedAt = null; // never cache a failure
      _push(ListingsStripState(
        listings: _stripRaw.where((Listing l) => l.isLive).toList(),
        error: _describeError(e),
      ));
    } finally {
      _loadingStrip = false;
    }
  }

  void _emitStrip() {
    _push(ListingsStripState(
      listings: _stripRaw.where((Listing l) => l.isLive).toList(),
    ));
  }

  // ------------------------------------------------------------------ board

  void _emitBoard({
    bool loading = false,
    bool loadingMore = false,
    String? error,
  }) {
    _push(ListingsBoardState(
      // Filtered HERE rather than in the query, for two different reasons.
      //
      // Liveness has to be: `expiresAt` cannot take a range slot while `date`
      // is the ordering, so the server returns a page and this drops what
      // should not be seen.
      //
      // The condition and the price window are a choice: each would be a
      // further optional server-side filter, and the third one doubles this
      // collection's index family from twelve to twenty-four. `board` keeps
      // the server's page untouched so a chip can be re-applied without
      // another billed read.
      listings: board.where(_visible).toList(),
      offerGroup: boardOfferGroup,
      city: boardCity,
      district: boardDistrict,
      categoryFilter: boardCategory,
      condition: boardCondition,
      since: boardSince,
      sort: boardSort,
      completed: boardCompleted,
      loading: loading,
      loadingMore: loadingMore,
      error: error,
    ));
  }

  /// Whether one fetched row belongs on screen under the current filters.
  ///
  /// The price test mirrors the site's, including its treatment of «السعر عند
  /// الطلب»: a listing with no price is not "cheap", so a window excludes it
  /// rather than letting it lead an ascending list.
  bool _visible(Listing l) {
    if (!l.isLive) return false;
    if (boardCondition != null && l.condition != boardCondition) return false;
    if (boardPriceMin != null && (l.price <= 0 || l.price < boardPriceMin!)) {
      return false;
    }
    if (boardPriceMax != null && (l.price <= 0 || l.price > boardPriceMax!)) {
      return false;
    }
    return true;
  }

  /// One page of the public board.
  ///
  /// Pass a filter to change it; pass `more: true` to extend the current one.
  Future<void> loadBoard({
    ListingOfferGroup? offerGroup,
    String? city,
    String? district,
    String? category,
    ListingCondition? condition,
    bool clearCondition = false,
    PostedSince? since,
    ListingSort? sort,
    num? priceMin,
    num? priceMax,
    bool clearPrice = false,
    bool reset = false,
    bool more = false,
  }) async {
    // Record the filter BEFORE the in-flight guard, never after. With the
    // guard first — which is how the property board was written at first — a
    // filter tapped while a page was still loading returned before the field
    // was even assigned: the chip did not take, the list did not change, and
    // nothing said why.
    final bool filterChanged =
        (offerGroup != null && offerGroup != boardOfferGroup) ||
            (city != null && _normalisedCity(city) != boardCity) ||
            (district != null && district != boardDistrict) ||
            (category != null && category != boardCategory) ||
            (condition != null && condition != boardCondition) ||
            (clearCondition && boardCondition != null) ||
            (since != null && since != boardSince) ||
            (sort != null && sort != boardSort) ||
            (priceMin != null && priceMin != boardPriceMin) ||
            (priceMax != null && priceMax != boardPriceMax) ||
            (clearPrice && (boardPriceMin != null || boardPriceMax != null));

    if (offerGroup != null) boardOfferGroup = offerGroup;
    if (city != null) {
      final String next = _normalisedCity(city);
      // The حي belongs to the city above it: changing one without clearing the
      // other silently returns nothing.
      if (next != boardCity) boardDistrict = '';
      boardCity = next;
    }
    if (district != null) boardDistrict = district;
    if (category != null) boardCategory = category;
    if (clearCondition) boardCondition = null;
    if (condition != null) boardCondition = condition;
    if (since != null) boardSince = since;
    if (sort != null) boardSort = sort;
    if (clearPrice) {
      boardPriceMin = null;
      boardPriceMax = null;
    }
    if (priceMin != null) boardPriceMin = priceMin;
    if (priceMax != null) boardPriceMax = priceMax;

    if (_loadingBoard) {
      if (filterChanged) {
        _boardRefilterPending = true;
        // Repaint so the chip the user just pressed reads as chosen while the
        // stale page finishes. Without this the tap looks ignored.
        _emitBoard(loading: true);
      }
      return;
    }

    if (reset || filterChanged) {
      board = <Listing>[];
      _boardCursor = null;
      boardCompleted = false;
      _boardLoadedAt = null;
    }

    final bool fresh = _boardLoadedAt != null &&
        DateTime.now().difference(_boardLoadedAt!) < cacheTtl;
    if (!more && fresh) {
      _emitBoard();
      return;
    }
    if (more && (boardCompleted || _boardCursor == null)) return;

    _loadingBoard = true;
    _emitBoard(loading: board.isEmpty, loadingMore: board.isNotEmpty && more);
    try {
      final ListingsPage page = await _reads.fetchBoard(
        offerGroup: boardOfferGroup,
        place: boardCity,
        district: boardDistrict,
        categories: _boardCategoryKeys,
        // The date window rides a composite index that already exists — `date`
        // is the ordering, so a range on it is free. Under a price sort `date`
        // is no longer first, so the window cannot be sent at all.
        postedAfter: boardSort == ListingSort.newest ? boardSince.cutoff : null,
        sort: boardSort,
        // Under a price sort `price` is the ordering, so the window becomes a
        // server range. Under the date sort it cannot be sent at all, and
        // `_visible` applies it to the fetched page instead.
        priceMin: boardSort == ListingSort.newest ? null : boardPriceMin,
        priceMax: boardSort == ListingSort.newest ? null : boardPriceMax,
        startAfter: more ? _boardCursor : null,
      );
      if (!more) board = <Listing>[];
      final Set<String> known = board.map((Listing l) => l.id).toSet();
      // Kept exactly as the server returned it — `_visible` narrows on the way
      // out, so a chip can be re-applied without another read.
      board.addAll(page.listings.where((Listing l) => known.add(l.id)));
      // Cursor on the last row the SERVER returned, not the last one kept —
      // cursoring on the last row kept would re-read everything the condition
      // filter dropped, on every page, forever.
      _boardCursor = page.cursor ?? _boardCursor;
      boardCompleted = page.exhausted;
      _boardLoadedAt = DateTime.now();
      _emitBoard();
    } catch (e, s) {
      _logError('loadBoard', e, s);
      _boardLoadedAt = null;
      _emitBoard(error: _describeError(e));
    } finally {
      _loadingBoard = false;
      if (_boardRefilterPending) {
        _boardRefilterPending = false;
        unawaited(loadBoard(reset: true));
      }
    }
  }

  /// `'الكل'` is the "no city" sentinel every board in this app uses; stored
  /// as empty so it is never searched for as a place name.
  String _normalisedCity(String value) => AllCities.placeOrNull(value) ?? '';

  // ------------------------------------------------------------ my listings

  /// «عروضي» — every status, on purpose. This is where a seller finds out
  /// something is still in review or was refused, and reads the reason.
  Future<void> loadMine({bool reset = false, bool more = false}) async {
    if (phone.isEmpty) {
      _push(MyListingsState(listings: const <Listing>[], completed: true));
      return;
    }
    if (_loadingMine) return;

    if (reset) {
      mine = <Listing>[];
      _mineCursor = null;
      mineCompleted = false;
      _mineLoadedAt = null;
    }

    final bool fresh = _mineLoadedAt != null &&
        DateTime.now().difference(_mineLoadedAt!) < cacheTtl;
    if (!more && !reset && fresh) {
      _push(MyListingsState(listings: mine, completed: mineCompleted));
      return;
    }
    if (more && (mineCompleted || _mineCursor == null)) return;

    _loadingMine = true;
    _push(MyListingsState(
      listings: mine,
      completed: mineCompleted,
      loading: mine.isEmpty,
      loadingMore: mine.isNotEmpty && more,
    ));
    try {
      final ListingsPage page = await _owner.fetchMine(
        phone,
        startAfter: more ? _mineCursor : null,
      );
      if (!more) mine = <Listing>[];
      final Set<String> known = mine.map((Listing l) => l.id).toSet();
      mine.addAll(page.listings.where((Listing l) => known.add(l.id)));
      _mineCursor = page.cursor ?? _mineCursor;
      mineCompleted = page.exhausted;
      mineTruncated = page.truncated;
      _mineLoadedAt = DateTime.now();
      _push(MyListingsState(listings: mine, completed: mineCompleted));
    } catch (e, s) {
      _logError('loadMine', e, s);
      _mineLoadedAt = null;
      _push(MyListingsState(
        listings: mine,
        completed: mineCompleted,
        error: _describeError(e),
      ));
    } finally {
      _loadingMine = false;
    }
  }

  // ------------------------------------------------------------ admin queue

  /// The review queue. Deliberately not cached: a moderator working it needs
  /// to see what another moderator has already taken, and staleness here means
  /// two people deciding the same listing.
  Future<void> loadAdmin({
    ListingStatus? filter,
    bool reset = false,
    bool more = false,
  }) async {
    if (!isAdmin) return;

    final bool changed = filter != null && filter != adminFilter;
    if (filter != null) adminFilter = filter;
    if (_loadingAdmin) return;

    if (reset || changed) {
      adminListings = <Listing>[];
      _adminCursor = null;
      adminCompleted = false;
    }
    if (more && (adminCompleted || _adminCursor == null)) return;

    _loadingAdmin = true;
    _push(ListingsAdminState(
      listings: adminListings,
      filter: adminFilter,
      completed: adminCompleted,
      loading: adminListings.isEmpty,
      loadingMore: adminListings.isNotEmpty && more,
    ));
    try {
      final ListingsPage page = await _listings.fetchByStatus(
        adminFilter,
        startAfter: more ? _adminCursor : null,
      );
      if (!more) adminListings = <Listing>[];
      final Set<String> known = adminListings.map((Listing l) => l.id).toSet();
      adminListings.addAll(page.listings.where((Listing l) => known.add(l.id)));
      _adminCursor = page.cursor ?? _adminCursor;
      adminCompleted = page.exhausted;
      _push(ListingsAdminState(
        listings: adminListings,
        filter: adminFilter,
        completed: adminCompleted,
      ));
    } catch (e, s) {
      _logError('loadAdmin', e, s);
      _push(ListingsAdminState(
        listings: adminListings,
        filter: adminFilter,
        completed: adminCompleted,
        error: _describeError(e),
      ));
    } finally {
      _loadingAdmin = false;
    }
  }

  // ----------------------------------------------------------------- writes

  /// Publishes a new listing. Returns its id, or `null` when the write failed.
  ///
  /// It goes in at `pending` whatever the caller passed — the data layer
  /// overwrites the field, and `firestore.rules` refuses the create otherwise.
  Future<String?> publish(Listing listing) async {
    if (myPendingCount >= maxPendingPerUser) {
      _push(ListingsActionFailureState(
        operation: 'publish',
        error: 'too-many-pending',
      ));
      return null;
    }
    try {
      final String id = await _writes.publish(listing);

      // Shown immediately, at the top of «عروضي», rather than waiting for a
      // re-read: the seller has just pressed publish, and a list that does not
      // change reads as the write having been lost.
      mine.insert(0, Listing.fromJson(listing.toJson(), id: id));
      _mineLoadedAt = null;
      _push(MyListingsState(listings: mine, completed: mineCompleted));

      if (!_writes.moderatorsAreTold) unawaited(_notifyAdmins(id, listing));

      _push(ListingsActionSuccessState(
        operation: 'publish',
        message: 'تم إرسال عرضك للمراجعة، وسيظهر في السوق بعد اعتماده',
      ));
      return id;
    } catch (e, s) {
      _logError('publish', e, s);
      _push(ListingsActionFailureState(
        operation: 'publish',
        error: _describeError(e),
      ));
      return null;
    }
  }

  /// What the form says when an edit changed nothing, so the store kept the
  /// status it had — an approval or a refusal (R22-W13-1).
  static const String unchangedEditText = 'لم يتغيّر شيء في العرض، فبقي كما كان';

  /// The seller's own edit — back into review whenever it changed anything;
  /// the alternative is an approved listing being edited into something nobody
  /// reviewed. An edit that changed nothing keeps its status on the API (0347),
  /// and the store says so: «عروضي» keeps its row as it was, and the
  /// success's message is [unchangedEditText] rather than «تم إرسال التعديل
  /// للمراجعة», which the form shows.
  Future<bool> resubmit(Listing listing) async {
    if (listing.id.isEmpty) return false;
    try {
      final bool sentBack = await _writes.updateContent(listing) == ListingStatus.pending;

      if (sentBack) {
        final int index = mine.indexWhere((Listing l) => l.id == listing.id);
        if (index >= 0) mine[index] = listing;
        _stripLoadedAt = null;
        _boardLoadedAt = null;
        _mineLoadedAt = null;

        if (!_writes.moderatorsAreTold) unawaited(_notifyAdmins(listing.id, listing));

        _push(MyListingsState(listings: mine, completed: mineCompleted));
      }
      _push(ListingsActionSuccessState(
        operation: 'resubmit',
        message: sentBack ? 'تم إرسال التعديل للمراجعة' : unchangedEditText,
      ));
      return true;
    } catch (e, s) {
      _logError('resubmit', e, s);
      _push(ListingsActionFailureState(
        operation: 'resubmit',
        error: _describeError(e),
      ));
      return false;
    }
  }

  /// Whether the server says this listing is the signed-in viewer's (PRE-2, the owner's answer of
  /// 2 Nov 2026), for the detail page's contact bar: an API row names no seller, so the page's
  /// own test cannot tell. A guest, or a build with no check, asks nothing; any answer but a 200
  /// — a 404, a refusal, no network — is "no", and the bar stays.
  Future<bool> ownsOnServer(String id) async {
    final OwnAdvertCheck? check = _ownAdvert;
    if (check == null || phone.isEmpty) return false;
    try {
      return await check.listing(id);
    } catch (e, s) {
      _logError('ownsOnServer', e, s);
      return false;
    }
  }

  /// One of mine, whole, for the edit form (H4d-2): on the API every field and each
  /// photograph's upload, which the card in «عروضي» does not carry; on Firestore the
  /// document. Null when it could not be read — the caller opens what it has.
  Future<Listing?> mineDetail(String id) async {
    try {
      return await _owner.fetchMineDetail(id, phone: phone);
    } catch (e, s) {
      _logError('mineDetail', e, s);
      return null;
    }
  }

  Future<void> _notifyAdmins(String id, Listing listing) async {
    try {
      await _notifications.createEventForMany(
        recipients: Moderators.phones,
        event: NotificationEvents.listingSubmitted(
          listingId: id,
          title: listing.title,
          ownerName: listing.ownerName,
          ownerPhone: listing.ownerPhone,
        ),
        excludePhone: listing.ownerPhone,
      );
    } catch (e, s) {
      // A doorbell that did not ring is not a reason to fail the publish: the
      // listing is already in the queue, and the queue is the source of truth.
      _logError('_notifyAdmins', e, s);
    }
  }

  /// Records a moderator's decision.
  ///
  /// The seller is told by `onListingDecided`, not from here. The `!isAdmin`
  /// check is a convenience — `firestore.rules` is the boundary — but it stops
  /// a mis-wired screen firing a write that can only be refused.
  Future<bool> decide({
    required Listing listing,
    required ListingStatus status,
    String note = '',
    int runDays = kListingDurationDays,
  }) async {
    if (!isAdmin || phone.isEmpty) {
      _push(ListingsActionFailureState(operation: 'decide', error: 'not-admin'));
      return false;
    }
    try {
      final DateTime now = DateTime.now();
      await _listings.decide(
        id: listing.id,
        status: status,
        reviewedBy: phone,
        reviewedAt: now.toString(),
        reviewNote: note,
        // The run is counted from the DECISION rather than the submission, so
        // a listing that waited a week in the queue is not a week shorter.
        expiresAt: status == ListingStatus.approved
            ? now.add(Duration(days: runDays)).toString()
            : null,
      );

      // Off the queue it goes — the filter it was listed under no longer
      // matches it, and a moderator watching it linger reads the tap as
      // having failed.
      adminListings.removeWhere((Listing l) => l.id == listing.id);
      _stripLoadedAt = null;
      _boardLoadedAt = null;

      _push(ListingsAdminState(
        listings: adminListings,
        filter: adminFilter,
        completed: adminCompleted,
      ));
      _push(ListingsActionSuccessState(
        operation: 'decide',
        message: status == ListingStatus.approved
            ? 'تم اعتماد العرض ونشره'
            : 'تم رفض العرض وإبلاغ صاحبه',
      ));
      return true;
    } catch (e, s) {
      _logError('decide', e, s);
      _push(ListingsActionFailureState(
        operation: 'decide',
        error: _describeError(e),
      ));
      return false;
    }
  }

  /// The seller pausing, resuming, or marking sold.
  ///
  /// Deliberately does NOT re-enter review: marking a load of cement sold must
  /// not need an admin, and the rules allow this narrow pair of fields on
  /// their own for exactly that reason.
  Future<bool> setAvailability(
    Listing listing, {
    bool? isActive,
    ListingDealStatus? dealStatus,
  }) async {
    if (listing.id.isEmpty) return false;
    try {
      await _writes.setAvailability(
        listing.id,
        isActive: isActive,
        dealStatus: dealStatus,
      );
      _stripLoadedAt = null;
      _boardLoadedAt = null;
      await loadMine(reset: true);
      _push(ListingsActionSuccessState(
        operation: 'availability',
        message: dealStatus == ListingDealStatus.sold
            ? 'تم تعليم العرض كمُباع'
            : (isActive == false ? 'تم إيقاف العرض مؤقتاً' : 'تم تفعيل العرض'),
      ));
      return true;
    } catch (e, s) {
      _logError('setAvailability', e, s);
      // Its run ended while «عروضي» was open (H6's 422 `run_ended`): the list is read again, so the
      // card shows the run's notice and no switch, as the site's apiMyListingEngine does — before
      // the failure, which the page hears and says in the server's words.
      if (e is ApiException && e.code == 'run_ended') await loadMine(reset: true);
      _push(ListingsActionFailureState(
        operation: 'availability',
        error: _describeError(e),
      ));
      return false;
    }
  }

  /// The seller's own delete goes through the writes — H7 on the API (H4h-1).
  /// [asModerator] is the queue's takedown, and it stays on Firestore, where
  /// the moderator's queue is read and decided on every build: H7 is the
  /// seller's alone, and it takes the API's ids, which the queue's rows are not.
  Future<bool> deleteListing(Listing listing, {bool asModerator = false}) async {
    if (listing.id.isEmpty) return false;
    try {
      if (asModerator) {
        await _listings.remove(listing.id);
      } else {
        await _writes.remove(listing.id);
      }
      mine.removeWhere((Listing l) => l.id == listing.id);
      board.removeWhere((Listing l) => l.id == listing.id);
      adminListings.removeWhere((Listing l) => l.id == listing.id);
      _stripRaw.removeWhere((Listing l) => l.id == listing.id);
      _push(MyListingsState(listings: mine, completed: mineCompleted));
      _push(ListingsActionSuccessState(
        operation: 'delete',
        message: 'تم حذف العرض',
      ));
      return true;
    } catch (e, s) {
      _logError('delete', e, s);
      _push(ListingsActionFailureState(
        operation: 'delete',
        error: _describeError(e),
      ));
      return false;
    }
  }

  /// Counts one opening of a listing, once per device per listing.
  ///
  /// Deduplicated in `SharedPreferences` rather than server-side: a per-user
  /// "have they seen this" document would be a read and a write on every
  /// detail page open, for a number nobody bills on. The seller's own opens
  /// are not counted at all — a view count a seller can inflate by refreshing
  /// tells them nothing.
  Future<void> registerListingView(Listing listing) async {
    if (phone.isEmpty || listing.id.isEmpty) return;
    if (listing.ownerPhone == phone) return;

    final String key = 'listingViewed|${listing.id}';
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(key) == true) return;
      await _listings.incrementViews(listing.id);
      await prefs.setBool(key, true);
    } catch (e, s) {
      _logError('registerListingView', e, s);
    }
  }

  /// One document read, on tap of a card or a notification. `null` when the
  /// listing has since been deleted — a normal outcome for an old
  /// notification rather than an error.
  Future<Listing?> loadById(String id) async {
    try {
      return await _reads.fetchOne(id);
    } catch (e, s) {
      _logError('loadById', e, s);
      return null;
    }
  }

  /// Resolves a link written before the migration — `{sellerPhone}__{date}`,
  /// which every notification and every shared link from the old marketplace
  /// carries.
  Future<Listing?> loadByLegacySlug(String slug) async {
    try {
      return await _reads.fetchByLegacySlug(slug);
    } catch (e, s) {
      _logError('loadByLegacySlug', e, s);
      return null;
    }
  }

  /// `emit` that survives a screen closing mid-fetch. Every await above can
  /// outlive the widget that started it.
  void _push(ListingsStates state) {
    if (!isClosed) emit(state);
  }

  static String _describeError(Object error) {
    // Firestore's code in a namespace of its own: the API answers some of the same words
    // (`unavailable`), and a page that words a failure has to know whose it is.
    if (error is FirebaseException) return 'firestore-${error.code}';
    if (error is ApiException) {
      // The server's refusal in the app's own token where the page already has a
      // sentence for it: the cap the app counted on its side is the server's now
      // (H4a), and its answer lands on the same line. Every other refusal is its
      // reason or its code, which `kApiMessages` turns into a sentence.
      final Object? reason = error.extra['reason'];
      if (reason == 'too_many_pending') return 'too-many-pending';
      return reason is String ? reason : error.code;
    }
    return error.toString();
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('ListingsCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }
}
