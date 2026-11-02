// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/properties_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../data/posted_since.dart';

/// Owns قسم العقارات: the home strip, the public board, the author's own
/// list, and the admin review queue.
///
/// Four lists, four cursors, one collection — kept apart for the reason
/// `SponsoredCubit` keeps three: the surfaces are alive at the same time and
/// walk the same documents at different speeds, and a shared position has
/// each skipping the other's pages, every skip a billed read.
///
/// Nothing here polls. Every list is fetched once per [cacheTtl] or on an
/// explicit refresh, the rule the whole home feed follows.
class PropertiesCubit extends Cubit<PropertiesStates> {
  PropertiesCubit({
    PropertiesFirestore? propertiesFirestore,
    PropertiesReads? propertiesReads,
    PropertiesWrites? propertiesWrites,
    PropertiesOwnerReads? propertiesOwner,
    NotificationsFirestore? notificationsFirestore,
    OwnAdvertCheck? ownAdvert,
  }) : this._(
          propertiesFirestore ?? PropertiesFirestore(),
          propertiesReads,
          propertiesWrites,
          propertiesOwner,
          notificationsFirestore ?? NotificationsFirestore(),
          ownAdvert,
        );

  // The public reads come from the API when the build names one
  // (`--dart-define=API_URL=…`), else from Firestore — the same instance the
  // writes still use. A test hands in either. (`ListingsCubit._` is the twin.)
  PropertiesCubit._(PropertiesFirestore properties, PropertiesReads? reads, PropertiesWrites? writes, PropertiesOwnerReads? owner,
      NotificationsFirestore notifications, OwnAdvertCheck? ownAdvert)
      : _properties = properties,
        _reads = reads ?? (ApiConfig.enabled ? PropertiesApi.fromEnvironment() : properties),
        _writes = writes ?? (ApiConfig.enabled ? PropertiesWritesApi.fromEnvironment() : properties),
        _owner = owner ?? (ApiConfig.enabled ? PropertiesOwnerApi.fromEnvironment() : properties),
        _notifications = notifications,
        _ownAdvert = ownAdvert ?? (ApiConfig.enabled ? OwnAdvertCheck.fromEnvironment() : null),
        super(PropertiesInitialState());

  /// Writes, the author's list and the admin queue: Firestore until the write
  /// flip.
  final PropertiesFirestore _properties;

  /// The board, the strip, one property, the similar rail and the map's pins:
  /// whichever store this build reads.
  final PropertiesReads _reads;

  /// An advertiser's publish and edit (H4e-2), and «عقاراتي» with one of mine whole
  /// (H4e-3): the API when the build names one, else the same Firestore.
  final PropertiesWrites _writes;
  final PropertiesOwnerReads _owner;

  /// Whether a property the board shows is the viewer's own ([ownsOnServer]): the API when the
  /// build names one, else none — a Firestore property names its author, and the page reads that.
  final OwnAdvertCheck? _ownAdvert;

  /// The three stores above, by the parameter a test hands one in through — for
  /// the tests that pin each choice in each build (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores =>
      <String, Object>{
        'propertiesReads': _reads, 'propertiesWrites': _writes, 'propertiesOwner': _owner,
        // None on a Firestore build, whose property names its author.
        if (_ownAdvert case final OwnAdvertCheck check) 'ownAdvert': check,
      };

  /// The submit doorbell to the admins. The AUTHOR's decision notification
  /// is deliberately NOT sent from here: `onPropertyDecided` writes it
  /// server-side with a deterministic id — idempotent against redelivery,
  /// and immune to a moderator's flaky connection — exactly as the
  /// verification flow does. A client copy beside it would double-push.
  final NotificationsFirestore _notifications;

  /// How long a loaded list is reused before it is re-read. Matches
  /// `SponsoredCubit.cacheTtl` and the feeds beneath it.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// The most pending listings one account may have in the queue at once.
  ///
  /// Client-side, not a rule: counting per-author in rules would cost a read
  /// on the hot path, and the admin queue is the real control. This just
  /// keeps one enthusiastic publisher from papering the queue by accident.
  static const int maxPendingPerUser = 5;

  /// Phone of the signed-in user, or `''` for a guest. Not `late` — guests
  /// never sign in, and `late` would make every guest call a crash.
  String phone = '';

  /// The strip page exactly as the server returned it, unfiltered — so a
  /// block or an expiry re-derives the visible list for free.
  List<Property> _stripRaw = <Property>[];

  List<Property> board = <Property>[];
  List<Property> mine = <Property>[];
  List<Property> adminProperties = <Property>[];

  // The board's server-side filters. Offer group is always present — it is
  // the primary tab — and defaults to sale, which is how every Saudi
  // property surface opens.
  PropertyOfferGroup boardOfferGroup = PropertyOfferGroup.sale;

  /// The place the board is narrowed to: a city OR a region, both answered by
  /// one `array-contains` over `placeTags`. Empty means every place.
  String boardCity = '';

  /// One rung finer: a حي of [boardCity], through the same one
  /// `array-contains`. Empty means every district of that city.
  ///
  /// Reset whenever [boardCity] changes — a حي from الرياض left standing under
  /// a newly chosen جازان is a filter describing a place that does not exist,
  /// and the chip above would not show it.
  String boardDistrict = '';

  /// A `kPropertyTypes` key, a `PropertyGroup.name`, or `''` for everything.
  String boardTypeFilter = '';

  /// The "posted within" window the board is narrowed to. A range on `date`,
  /// already the ordered field, so it rides the existing composite indexes —
  /// see `data/posted_since.dart`.
  PostedSince boardSince = kAnyTime;

  /// The board's order and price window. Under a price order the window is a
  /// server range on the ordered field; under the date order it is applied to
  /// each fetched page by the board, like area and rooms. See `fetchBoard`.
  PropertySort boardSort = PropertySort.newest;
  num? boardPriceMin;
  num? boardPriceMax;

  /// The map's pins, held for [cacheTtl] so opening the map twice in a minute
  /// is one read of the collection, not two.
  PinsResult? _pins;
  DateTime? _pinsLoadedAt;

  /// Every live, pinned listing for the map, whichever store this build
  /// reads. One bounded read; [PinsResult.truncated] says the cap bit.
  Future<PinsResult> loadPins({bool reset = false}) async {
    final bool fresh = _pinsLoadedAt != null &&
        DateTime.now().difference(_pinsLoadedAt!) < cacheTtl;
    if (!reset && fresh && _pins != null) return _pins!;
    final PinsResult pins = await _reads.fetchPins();
    _pins = pins;
    _pinsLoadedAt = DateTime.now();
    return pins;
  }

  PropertyFilter adminFilter = PropertyFilter.pending;

  PageCursor? _boardCursor;
  PageCursor? _mineCursor;
  PageCursor? _adminCursor;

  bool boardCompleted = false;
  bool mineCompleted = false;
  bool adminCompleted = false;

  /// The owner's list came back full from a read that takes a limit and no cursor (the page's
  /// `truncated`): its footer draws no «لا توجد … أخرى», since rows may exist past it.
  bool mineTruncated = false;

  /// Whether [mine] has ever been filled by an actual fetch — `publish`
  /// prepends locally, and serving that as "loaded" hides the older rows.
  /// Same trap, same fix, as `SponsoredCubit._mineFetched`.
  bool _mineFetched = false;

  /// Whether the admin queue has been fetched for the current filter. The
  /// serve-from-memory guard used to key on `adminProperties.isNotEmpty`, so
  /// a legitimately empty queue — the normal steady state — re-queried on
  /// every open of the tab.
  bool _adminFetched = false;

  DateTime? _stripLoadedAt;
  DateTime? _boardLoadedAt;

  bool _loadingStrip = false;
  bool _loadingBoard = false;

  /// A filter was chosen while a board fetch was in flight; rerun when it
  /// lands. See [loadBoard].
  bool _boardRefilterPending = false;

  /// The server's block list moved while a strip fetch was in flight, which
  /// may have been answered before it; read again when it lands. See
  /// [_onServerListChanged].
  bool _stripAgain = false;
  bool _loadingMine = false;
  bool _loadingAdmin = false;

  /// A queue filter chosen while an admin fetch was in flight. See [loadBoard].
  bool _adminRefilterPending = false;
  Completer<void>? _mineLoad;

  bool _watchingBlocks = false;

  bool get isAdmin => Moderators.canModerate(phone.isEmpty ? null : phone);

  /// Whether an advertisement left without a contact number is called at the
  /// advertiser's own: the store's to say ([PropertiesWrites]), for the form.
  bool get showsAccountPhoneWithoutContact => _writes.showsAccountPhoneWithoutContact;

  bool get _stripIsFresh {
    final DateTime? loadedAt = _stripLoadedAt;
    return loadedAt != null && DateTime.now().difference(loadedAt) < cacheTtl;
  }

  /// How many of the signed-in user's listings are waiting on an admin. Fed
  /// by whatever [mine] holds; the form refuses past [maxPendingPerUser].
  int get myPendingCount =>
      mine.where((Property p) => p.isAwaitingReview).length;

  void bind(String phone) {
    this.phone = phone;
    if (!_watchingBlocks) {
      BlockedUsers.instance.addListener(_onBlocksChanged);
      BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
      _watchingBlocks = true;
    }
  }

  /// Where the server holds the block list ([BlockedUsers.serverListChanged]),
  /// the strip (G2) and the board (G1) leave out the advertisers the caller
  /// blocked, and no row there carries a phone for [visibleStrip] to match —
  /// so one read before the list moved is read again: the first page, with
  /// the board's filters as they stand, behind any fetch still out. One not
  /// loaded is read when it is opened.
  void _onServerListChanged() {
    if (isClosed) return;
    if (_loadingStrip) {
      _stripAgain = true;
    } else if (_stripLoadedAt != null) {
      unawaited(loadStrip(reset: true));
    }
    if (_loadingBoard) {
      _boardRefilterPending = true;
    } else if (_boardLoadedAt != null) {
      unawaited(loadBoard(reset: true));
    }
  }

  void _onBlocksChanged() {
    if (isClosed) return;
    if (_stripLoadedAt != null) {
      emit(PropertiesStripState(properties: visibleStrip));
    }
    if (_boardLoadedAt != null) _emitBoard();
  }

  /// What the home strip should draw right now: live by every gate at once
  /// ([Property.isLive] is the single definition) and not published by
  /// somebody this user blocked. Capped AFTER filtering, so expired rows
  /// among the newest do not shrink the carousel.
  List<Property> get visibleStrip {
    final List<Property> live = _stripRaw
        .where((Property p) =>
            p.isLive && !BlockedUsers.instance.contains(p.ownerPhone))
        .toList();
    return live.length > PropertiesFirestore.stripSize
        ? live.sublist(0, PropertiesFirestore.stripSize)
        : live;
  }

  /// The board rows that are actually shown: the fetched page minus dead and
  /// blocked rows. Price/area/text narrowing happens in the page widget over
  /// this list — Firestore answered the equality filters, the client answers
  /// the ranges, exactly as the plan and the indexes were designed.
  List<Property> get visibleBoard => board
      .where((Property p) =>
          p.isLive && !BlockedUsers.instance.contains(p.ownerPhone))
      .toList();

  // ---------------------------------------------------------------- the strip

  /// Loads the newest live listings for the home screen. One query, at most
  /// once per [cacheTtl] unless [reset] forces it. Over-fetches a full page
  /// for liveness headroom; `visibleStrip` still shows at most
  /// [PropertiesFirestore.stripSize].
  Future<void> loadStrip({bool reset = false}) async {
    if (_loadingStrip) return;
    if (!reset && _stripIsFresh) {
      if (!isClosed) emit(PropertiesStripState(properties: visibleStrip));
      return;
    }

    _loadingStrip = true;
    if (!isClosed && _stripLoadedAt == null) {
      emit(PropertiesStripState(properties: const <Property>[], loading: true));
    }
    try {
      final PropertiesPage page = await _reads.fetchStrip(
        limit: PropertiesFirestore.pageSize,
      );
      _stripRaw = page.properties;
      _stripLoadedAt = DateTime.now();
      if (!isClosed) emit(PropertiesStripState(properties: visibleStrip));
    } catch (e, s) {
      _logError('loadStrip', e, s);
      _stripLoadedAt = null; // never cache a failure
      if (!isClosed) {
        emit(PropertiesStripState(
          properties: visibleStrip,
          error: _describeError(e),
        ));
      }
    } finally {
      _loadingStrip = false;
      if (_stripAgain) {
        _stripAgain = false;
        unawaited(loadStrip(reset: true));
      }
    }
  }

  // ---------------------------------------------------------------- the board

  /// The type keys the current filter asks the query for: one key, a whole
  /// group's keys (≤13, inside the 30-value `whereIn` ceiling), or none.
  List<String> get _boardTypeKeys {
    if (boardTypeFilter.isEmpty) return const <String>[];
    if (kPropertyTypes.containsKey(boardTypeFilter)) {
      return <String>[boardTypeFilter];
    }
    for (final PropertyGroup group in PropertyGroup.values) {
      if (group.name == boardTypeFilter) {
        return typesInGroup(group).map((PropertyTypeSpec t) => t.key).toList();
      }
    }
    return const <String>[];
  }

  void _emitBoard({bool loading = false, bool loadingMore = false, String? error}) {
    if (isClosed) return;
    emit(PropertiesBoardState(
      properties: visibleBoard,
      offerGroup: boardOfferGroup,
      city: boardCity,
      district: boardDistrict,
      typeFilter: boardTypeFilter,
      since: boardSince,
      completed: boardCompleted,
      loading: loading,
      loadingMore: loadingMore,
      error: error,
    ));
  }

  /// One page of the public board.
  ///
  /// Changing any filter restarts the walk — a cursor carried between two
  /// different queries starts the new list partway down a collection it never
  /// read. [more] advances; anything else serves what is in hand within
  /// [cacheTtl]. Same discipline as every list in the app.
  Future<void> loadBoard({
    PropertyOfferGroup? offerGroup,
    String? city,
    String? district,
    String? typeFilter,
    PostedSince? since,
    PropertySort? sort,
    num? priceMin,
    num? priceMax,
    bool clearPrice = false,
    bool reset = false,
    bool more = false,
  }) async {
    // Record the filter BEFORE the in-flight guard, never after.
    //
    // The guard used to be the first line, so a filter tapped while a page was
    // still loading returned before the field was even assigned: the chip did
    // not take, the list did not change, and nothing said why. On a slow
    // connection that is the whole first second of the tab, and it reads as a
    // filter row that does not work.
    //
    // Now the choice always sticks, the chips repaint from it immediately, and
    // if a fetch is in flight the reload is remembered and run when that fetch
    // returns — see the `finally` below.
    final bool filterChanged = (offerGroup != null && offerGroup != boardOfferGroup) ||
        (city != null && city != boardCity) ||
        (district != null && district != boardDistrict) ||
        (typeFilter != null && typeFilter != boardTypeFilter) ||
        (since != null && since != boardSince) ||
        (sort != null && sort != boardSort) ||
        (priceMin != null && priceMin != boardPriceMin) ||
        (priceMax != null && priceMax != boardPriceMax) ||
        (clearPrice && (boardPriceMin != null || boardPriceMax != null));
    if (offerGroup != null) boardOfferGroup = offerGroup;
    if (city != null) {
      final String next = city == 'الكل' ? '' : city;
      // The district belongs to the city above it. Changing one without
      // clearing the other is how a filter comes to name a place that does not
      // exist — and the board would simply return nothing, silently.
      if (next != boardCity) boardDistrict = '';
      boardCity = next;
    }
    if (district != null) boardDistrict = district;
    if (typeFilter != null) boardTypeFilter = typeFilter;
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
        // Repaint so the chip the user just pressed shows as chosen while the
        // old page finishes; the list under it is replaced a moment later.
        _emitBoard(loading: true);
      }
      return;
    }

    if (reset || filterChanged) {
      board = <Property>[];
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
    if (boardCompleted && _boardLoadedAt != null && more) return;

    _loadingBoard = true;
    if (board.isEmpty) {
      _emitBoard(loading: true);
    } else {
      _emitBoard(loadingMore: more);
    }
    try {
      final PropertiesPage page = await _reads.fetchBoard(
        offerGroup: boardOfferGroup,
        place: boardCity,
        district: boardDistrict,
        propertyTypes: _boardTypeKeys,
        postedAfter: boardSince.cutoff,
        sort: boardSort,
        priceMin: boardSort == PropertySort.newest ? null : boardPriceMin,
        priceMax: boardSort == PropertySort.newest ? null : boardPriceMax,
        startAfter: more ? _boardCursor : null,
      );
      if (!more) board = <Property>[];
      final Set<String> known = board.map((Property p) => p.id).toSet();
      board.addAll(page.properties.where((Property p) => known.add(p.id)));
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
      // A filter chosen while that fetch was running. Restart the walk against
      // it rather than leaving the user looking at results for a filter they
      // have already changed.
      if (_boardRefilterPending) {
        _boardRefilterPending = false;
        unawaited(loadBoard(reset: true));
      }
    }
  }

  // ------------------------------------------------------------- my listings

  /// The signed-in user's listings, newest first, in every status. Guests get
  /// an empty list rather than a billed no-op query. Only an explicit [more]
  /// advances the cursor — see `SponsoredCubit.loadMine` for the read-cost
  /// post-mortem this rule comes from.
  Future<void> loadMine({bool reset = false, bool more = false}) async {
    if (_loadingMine) {
      if (!reset) return;
      while (_mineLoad != null) {
        await _mineLoad!.future;
      }
    }
    if (phone.isEmpty) {
      if (!isClosed) {
        emit(PropertiesMineState(properties: const <Property>[], completed: true));
      }
      return;
    }
    if (reset) {
      mine = <Property>[];
      _mineCursor = null;
      mineCompleted = false;
      _mineFetched = false;
    }
    if (!reset && (mineCompleted || !more) && _mineFetched) {
      if (!isClosed) {
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
      }
      return;
    }
    if (mineCompleted && _mineFetched) return;

    _loadingMine = true;
    final Completer<void> load = Completer<void>();
    _mineLoad = load;
    if (!isClosed && mine.isNotEmpty) {
      emit(PropertiesMineState(
        properties: mine,
        completed: mineCompleted,
        loadingMore: true,
      ));
    }
    try {
      final PropertiesPage page = await _owner.fetchByOwner(
        phone,
        startAfter: _mineCursor,
      );
      final Set<String> known = mine.map((Property p) => p.id).toSet();
      mine.addAll(page.properties.where((Property p) => known.add(p.id)));
      _mineCursor = page.cursor ?? _mineCursor;
      mineCompleted = page.exhausted;
      mineTruncated = page.truncated;
      _mineFetched = true;
      if (!isClosed) {
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
      }
    } catch (e, s) {
      _logError('loadMine', e, s);
      if (!isClosed) {
        emit(PropertiesMineState(
          properties: mine,
          completed: true,
          error: _describeError(e),
        ));
      }
    } finally {
      _loadingMine = false;
      _mineLoad = null;
      load.complete();
    }
  }

  // ------------------------------------------------------------ the admin queue

  /// One page of the admin queue for [filter]. Changing the filter restarts
  /// the walk; only [more] advances it.
  Future<void> loadAdmin({
    PropertyFilter? filter,
    bool reset = false,
    bool more = false,
  }) async {
    if (!isAdmin) {
      if (!isClosed) {
        emit(PropertiesAdminState(
          properties: const <Property>[],
          filter: adminFilter,
          completed: true,
        ));
      }
      return;
    }

    // Assigned before the in-flight guard, for the reason spelled out in
    // [loadBoard]: a queue filter tapped while a page is loading must not be
    // silently discarded.
    final bool filterChanged = filter != null && filter != adminFilter;
    if (filter != null) adminFilter = filter;

    if (_loadingAdmin) {
      if (filterChanged) _adminRefilterPending = true;
      return;
    }
    if (reset || filterChanged) {
      adminProperties = <Property>[];
      _adminCursor = null;
      adminCompleted = false;
      _adminFetched = false;
    }
    if (!reset && !filterChanged && (adminCompleted || !more) && _adminFetched) {
      if (!isClosed) {
        emit(PropertiesAdminState(
          properties: adminProperties,
          filter: adminFilter,
          completed: adminCompleted,
        ));
      }
      return;
    }
    if (adminCompleted && _adminFetched) return;

    _loadingAdmin = true;
    if (!isClosed && adminProperties.isNotEmpty) {
      emit(PropertiesAdminState(
        properties: adminProperties,
        filter: adminFilter,
        completed: adminCompleted,
        loadingMore: true,
      ));
    }
    try {
      final PropertiesPage page = await _properties.fetchByStatus(
        status: _statusForFilter(adminFilter),
        startAfter: _adminCursor,
      );
      adminProperties.addAll(page.properties);
      _adminCursor = page.cursor ?? _adminCursor;
      adminCompleted = page.exhausted;
      _adminFetched = true;
      if (!isClosed) {
        emit(PropertiesAdminState(
          properties: adminProperties,
          filter: adminFilter,
          completed: adminCompleted,
        ));
      }
    } catch (e, s) {
      _logError('loadAdmin', e, s);
      if (!isClosed) {
        emit(PropertiesAdminState(
          properties: adminProperties,
          filter: adminFilter,
          completed: true,
          error: _describeError(e),
        ));
      }
    } finally {
      _loadingAdmin = false;
      if (_adminRefilterPending) {
        _adminRefilterPending = false;
        unawaited(loadAdmin(reset: true));
      }
    }
  }

  /// Total over the enum on purpose — see `SponsoredCubit._statusForFilter`
  /// for why `all` must not be foldable into another case by accident.
  static PropertyStatus? _statusForFilter(PropertyFilter filter) {
    switch (filter) {
      case PropertyFilter.all:
        return null;
      case PropertyFilter.pending:
        return PropertyStatus.pending;
      case PropertyFilter.approved:
        return PropertyStatus.approved;
      case PropertyFilter.rejected:
        return PropertyStatus.rejected;
    }
  }

  // ------------------------------------------------------------------- writes

  /// Publishes [property] and tells the admins it is waiting. Returns the new
  /// document id, or `null` on failure — the form must know, because closing
  /// on a failed publish leaves the user believing in a listing that does not
  /// exist. The admin fan-out is not awaited into the result: a listing that
  /// saved but failed to ring the doorbell is still in the queue.
  Future<String?> publish(Property property) async {
    try {
      final String id = await _writes.publish(property);

      mine.insert(
        0,
        Property.fromJson(property.toJson(), id: id)
          ..status = PropertyStatus.pending,
      );
      if (!isClosed) {
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
      }

      if (!_writes.moderatorsAreTold) unawaited(_notifyAdmins(id, property));

      if (!isClosed) {
        emit(PropertiesActionSuccessState(
          operation: 'publish',
          message: 'تم إرسال إعلانك العقاري للمراجعة، وسيظهر بعد اعتماده',
        ));
      }
      return id;
    } catch (e, s) {
      _logError('publish', e, s);
      if (!isClosed) {
        emit(PropertiesActionFailureState(
          operation: 'publish',
          error: _describeError(e),
        ));
      }
      return null;
    }
  }

  /// What the form says when an edit changed nothing, so the store kept the
  /// status it had — an approval or a refusal (R22-W13-1).
  static const String unchangedEditText = 'لم يتغيّر شيء في الإعلان، فبقي كما كان';

  /// Saves an edit — or a renewal, which is an edit with a fresh licence —
  /// and sends the listing back to review whenever it changed anything; the
  /// alternative is unreviewed content on a public board. An edit that
  /// changed nothing keeps its status on the API (0347), and the store says
  /// so: «عقاراتي» keeps its row as it was, and the success's message is
  /// [unchangedEditText], which the form shows.
  Future<bool> resubmit(Property property) async {
    if (property.id.isEmpty) return false;
    try {
      final bool sentBack = await _writes.updateContent(property) == PropertyStatus.pending;

      if (sentBack) {
        final int index =
            mine.indexWhere((Property other) => other.id == property.id);
        if (index >= 0) mine[index] = property;

        _stripLoadedAt = null;
        _boardLoadedAt = null;

        if (!_writes.moderatorsAreTold) unawaited(_notifyAdmins(property.id, property));
      }

      if (!isClosed) {
        if (sentBack) emit(PropertiesMineState(properties: mine, completed: mineCompleted));
        emit(PropertiesActionSuccessState(
          operation: 'resubmit',
          message: sentBack ? 'تم إرسال التعديل للمراجعة' : unchangedEditText,
        ));
      }
      return true;
    } catch (e, s) {
      _logError('resubmit', e, s);
      if (!isClosed) {
        emit(PropertiesActionFailureState(
          operation: 'resubmit',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  Future<void> _notifyAdmins(String id, Property property) async {
    try {
      await _notifications.createEventForMany(
        recipients: Moderators.phones,
        event: NotificationEvents.propertySubmitted(
          propertyId: id,
          title: property.title,
          ownerName: property.ownerName,
          ownerPhone: property.ownerPhone,
        ),
        excludePhone: property.ownerPhone,
      );
    } catch (e, s) {
      _logError('_notifyAdmins', e, s);
    }
  }

  /// Records an admin's decision and tells the author. The `!isAdmin` check
  /// is a convenience — `firestore.rules` is the boundary — but it stops a
  /// mis-wired screen from firing a doomed write plus a notification about a
  /// decision that never landed.
  Future<bool> decide({
    required Property property,
    required PropertyStatus status,
    String note = '',
    int? runDays,
  }) async {
    if (!isAdmin) {
      if (!isClosed) {
        emit(PropertiesActionFailureState(operation: 'decide', error: 'not-admin'));
      }
      return false;
    }
    try {
      await _properties.decide(
        id: property.id,
        status: status,
        adminPhone: phone,
        note: note,
        runDays: runDays,
      );

      property.status = status;
      if (status == PropertyStatus.approved && runDays != null) {
        property.expiresAt =
            DateTime.now().add(Duration(days: runDays)).toString();
      }
      property.reviewNote =
          status == PropertyStatus.rejected ? note.trim() : '';
      property.reviewedAt = DateTime.now().toString();
      property.reviewedBy = phone;
      _applyFilterToAdminList();

      _stripLoadedAt = null;
      _boardLoadedAt = null;

      if (!isClosed) {
        emit(PropertiesAdminState(
          properties: adminProperties,
          filter: adminFilter,
          completed: adminCompleted,
        ));
        emit(PropertiesActionSuccessState(
          operation: 'decide',
          message: status == PropertyStatus.approved
              ? 'تم اعتماد الإعلان العقاري ونشره'
              : 'تم رفض الإعلان العقاري',
        ));
      }
      return true;
    } catch (e, s) {
      _logError('decide', e, s);
      if (!isClosed) {
        emit(PropertiesActionFailureState(
          operation: 'decide',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  /// Approving from the pending tab must make the row leave — the only thing
  /// a review queue is for.
  void _applyFilterToAdminList() {
    adminProperties = adminProperties
        .where((Property p) => adminFilter.matches(p.status))
        .toList();
  }

  /// The author's pause switch and deal marker. Touches neither status nor
  /// content, so no re-review — exactly the write the rules carve out.
  Future<bool> setOwnerFlags({
    required Property property,
    bool? isActive,
    PropertyDealStatus? dealStatus,
  }) async {
    try {
      await _writes.setOwnerFlags(
        id: property.id,
        isActive: isActive,
        dealStatus: dealStatus,
      );
      if (isActive != null) property.isActive = isActive;
      if (dealStatus != null) property.dealStatus = dealStatus;
      _stripLoadedAt = null;
      _boardLoadedAt = null;
      if (!isClosed) {
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
        emit(PropertiesActionSuccessState(
          operation: 'setOwnerFlags',
          message: dealStatus == PropertyDealStatus.closed
              ? 'تم تحديث حالة الصفقة'
              : (isActive == false
                  ? 'تم إيقاف الإعلان مؤقتًا'
                  : 'تم تحديث الإعلان'),
        ));
      }
      return true;
    } catch (e, s) {
      _logError('setOwnerFlags', e, s);
      // The page's reading of the ad was stale: its run ended, or its licence lapsed, after
      // «عقاراتي» was read, and a fresh card draws no switch. So the list is read again, as the
      // site's apiMyPropertyEngine does, and only then the failure, which the page reads as the
      // cubit's last state.
      if (e is ApiException && staleSwitchCodes.contains(e.code)) await loadMine(reset: true);
      if (!isClosed) {
        emit(PropertiesActionFailureState(
          operation: 'setOwnerFlags',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  /// The flags route's refusals that mean the page's copy of the ad is out of date — the site's
  /// `STALE` in apiMyPropertyEngine: `run_ended` (rev22's N1) and `licence_expired`, each a state
  /// in which the card offers no switch at all.
  static const Set<String> staleSwitchCodes = <String>{'run_ended', 'licence_expired'};

  /// Removes a listing — the author's delete and the admin's takedown.
  ///
  /// The advertiser's own goes through the writes — G10 on the API (H4h-1).
  /// [asModerator] is the queue's takedown, and it stays on Firestore, where
  /// the moderator's queue is read and decided on every build: G10 is the
  /// advertiser's alone, and it takes the API's ids, which the queue's rows are not.
  Future<bool> deleteProperty(Property property, {bool asModerator = false}) async {
    try {
      if (asModerator) {
        await _properties.delete(property.id);
      } else {
        await _writes.delete(property.id);
      }
      mine.removeWhere((Property other) => other.id == property.id);
      adminProperties.removeWhere((Property other) => other.id == property.id);
      _stripRaw.removeWhere((Property other) => other.id == property.id);
      board.removeWhere((Property other) => other.id == property.id);
      if (!isClosed) {
        emit(PropertiesStripState(properties: visibleStrip));
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
        emit(PropertiesAdminState(
          properties: adminProperties,
          filter: adminFilter,
          completed: adminCompleted,
        ));
        emit(PropertiesActionSuccessState(
          operation: 'delete',
          message: 'تم حذف الإعلان العقاري',
        ));
      }
      return true;
    } catch (e, s) {
      _logError('deleteProperty', e, s);
      if (!isClosed) {
        emit(PropertiesActionFailureState(
          operation: 'delete',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  /// Counts one opening of the detail page, once per device, ever — the
  /// preferences flag lands only after the write, the author does not count,
  /// guests do not count. Byte for byte `SponsoredCubit.registerAdView`.
  Future<void> registerPropertyView(Property property) async {
    if (phone.isEmpty || property.id.isEmpty) return;
    if (property.ownerPhone == phone) return;

    final String key = 'propertyViewed|${property.id}';
    try {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(key) == true) return;

      await _properties.incrementViews(property.id);

      await prefs.setBool(key, true);
      property.views++;
    } catch (e, s) {
      _logError('registerPropertyView', e, s);
    }
  }

  /// One document read, on tap of a notification. `null` when deleted since.
  Future<Property?> loadById(String id) async {
    try {
      return await _reads.fetchById(id);
    } catch (e, s) {
      _logError('loadById', e, s);
      return null;
    }
  }

  /// Up to four live lookalikes for the detail page. Bounded, best-effort.
  Future<List<Property>> loadSimilar(Property property) async {
    try {
      return await _reads.fetchSimilar(property);
    } catch (e, s) {
      _logError('loadSimilar', e, s);
      return <Property>[];
    }
  }

  static String _describeError(Object error) {
    // Firestore's code in a namespace of its own: the API answers some of the same words
    // (`unavailable`), and a page that words a failure has to know whose it is (R22-P45-3).
    if (error is FirebaseException) return 'firestore-${error.code}';
    if (error is ApiException) {
      // The server's refusal by its reason or its code (H4e-2) — licence_required,
      // licence_expired, needs_photos, unknown_type… — which `kApiMessages` turns into
      // the sentence the form shows.
      final Object? reason = error.extra['reason'];
      return reason is String ? reason : error.code;
    }
    return error.toString();
  }

  /// Whether the server says this property is the signed-in viewer's (PRE-2, the owner's answer
  /// of 2 Nov 2026), for the detail page's contact bar: an API row names no author, so the page's
  /// own test cannot tell. A guest, or a build with no check, asks nothing; any answer but a 200
  /// — a 404, a refusal, no network — is "no", and the bar stays.
  Future<bool> ownsOnServer(String id) async {
    final OwnAdvertCheck? check = _ownAdvert;
    if (check == null || phone.isEmpty) return false;
    try {
      return await check.property(id);
    } catch (e, s) {
      _logError('ownsOnServer', e, s);
      return false;
    }
  }

  /// One of mine, whole, for the edit form (H4e-3): on the API every field and each
  /// photograph's upload, which the card in «عقاراتي» does not carry; on Firestore the
  /// document. Null when it could not be read — the caller opens what it has.
  Future<Property?> mineDetail(String id) async {
    try {
      return await _owner.fetchMineDetail(id, phone: phone);
    } catch (e, s) {
      debugPrint('PropertiesCubit.mineDetail failed: $e');
      debugPrintStack(stackTrace: s);
      return null;
    }
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('PropertiesCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  @override
  Future<void> close() {
    if (_watchingBlocks) {
      BlockedUsers.instance.removeListener(_onBlocksChanged);
      BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
      _watchingBlocks = false;
    }
    return super.close();
  }
}
