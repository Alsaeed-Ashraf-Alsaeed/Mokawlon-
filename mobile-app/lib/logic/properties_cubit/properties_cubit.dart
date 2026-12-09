// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/api/properties_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/views_api.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/board_filters.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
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
    PropertiesReads? propertiesReads,
    PropertiesWrites? propertiesWrites,
    PropertiesOwnerReads? propertiesOwner,
    OwnAdvertCheck? ownAdvert,
    ViewCounter? views,
  })  : _reads = propertiesReads ?? PropertiesApi.fromEnvironment(),
        _writes = propertiesWrites ?? PropertiesWritesApi.fromEnvironment(),
        _owner = propertiesOwner ?? PropertiesOwnerApi.fromEnvironment(),
        _ownAdvert = ownAdvert ?? OwnAdvertCheck.fromEnvironment(),
        _views = views ?? ViewCounter.fromEnvironment(),
        super(PropertiesInitialState());

  /// The board, the strip, one property, the similar rail and the map's pins.
  final PropertiesReads _reads;

  /// An advertiser's publish and edit (H4e-2), and «عقاراتي» with one of mine whole
  /// (H4e-3).
  final PropertiesWrites _writes;
  final PropertiesOwnerReads _owner;

  /// Whether a property the board shows is the viewer's own ([ownsOnServer]).
  final OwnAdvertCheck _ownAdvert;

  /// G11, a property's page opened ([registerPropertyView]).
  final ViewCounter _views;

  /// The stores above, by the parameter a test hands one in through — for the
  /// tests that pin each choice (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{
        'propertiesReads': _reads, 'propertiesWrites': _writes, 'propertiesOwner': _owner, 'ownAdvert': _ownAdvert, 'views': _views,
      };

  /// How long a loaded list is reused before it is re-read. Matches
  /// `SponsoredCubit.cacheTtl` and the feeds beneath it.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// The most pending listings one account may have in the queue at once.
  ///
  /// Client-side, not a rule: counting per-author in rules would cost a read
  /// on the hot path, and the moderators' queue is the real control. This just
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

  /// The board's order.
  PropertySort boardSort = PropertySort.newest;

  /// The board's price, area, rooms and bathrooms ranges — all six sent to G1
  /// under every order, as the site's board sends them (main2's parity sweep,
  /// rule 4). See [BoardRanges].
  BoardRanges boardRanges = BoardRanges.none;

  /// The ONE type's own filters (owner, 19 Nov 2026: «the filters should show the filters that are linked to that
  /// type only»): none unless [boardTypeFilter] is one type. Sent to G1 and the map's pins beside that type alone.
  TypeSpecFilters boardSpecs = TypeSpecFilters.none;

  /// The board's filters as one value: what the drawer behind «الفلاتر» opens on, on the list and on the map alike
  /// (owner, 17 Nov 2026: the map's «الفلاتر» «does the exact same as the listings properties»).
  BoardFilters get boardFilters => BoardFilters(
        offerGroup: boardOfferGroup,
        city: boardCity,
        district: boardDistrict,
        typeFilter: boardTypeFilter,
        since: boardSince,
        sort: boardSort,
        ranges: boardRanges,
        specs: boardSpecs,
      );

  /// The whole set at once — the drawer's «عرض النتائج», a pill's «×», «مسح الكل» — from the list or the map: one
  /// new walk of the board, and the map's next [loadPins] asks for the same filters.
  Future<void> applyBoardFilters(BoardFilters next) => loadBoard(
        offerGroup: next.offerGroup,
        city: next.city,
        district: next.district,
        typeFilter: next.typeFilter,
        since: next.since,
        sort: next.sort,
        ranges: next.ranges,
        specs: next.specs,
      );

  /// The map's pins, held for [cacheTtl] so opening the map twice in a minute
  /// is one read, not two — and held under the filters they were read for, so a
  /// filter changed on the list or on the map is a new read, never a stale map.
  PinsResult? _pins;
  DateTime? _pinsLoadedAt;
  BoardFilters? _pinsFilters;

  /// The filters the pins depend on: the order is not one of them (the map's
  /// list orders what it holds).
  BoardFilters get _pinsKey => boardFilters.copyWith(sort: PropertySort.newest);

  /// The live, pinned listings the board's filters keep, for the map. One
  /// bounded read; [PinsResult.truncated] says the cap bit.
  Future<PinsResult> loadPins({bool reset = false}) async {
    final BoardFilters key = _pinsKey;
    final bool fresh = _pinsLoadedAt != null &&
        DateTime.now().difference(_pinsLoadedAt!) < cacheTtl;
    if (!reset && fresh && _pins != null && _pinsFilters == key) return _pins!;
    final PinsResult pins = await _reads.fetchPins(
      offerGroup: key.offerGroup,
      place: key.city,
      district: key.district,
      propertyTypes: _typeKeysOf(key.typeFilter),
      postedAfter: key.since.cutoff,
      ranges: key.ranges,
      specs: key.specs,
    );
    // Kept under the filters it was ASKED for: an answer that lands after the
    // filters moved is never served as the new filters' pins.
    _pins = pins;
    _pinsFilters = key;
    _pinsLoadedAt = DateTime.now();
    return pins;
  }

  PageCursor? _boardCursor;
  PageCursor? _mineCursor;

  bool boardCompleted = false;
  bool mineCompleted = false;

  /// Whether «عقاراتي» as drawn ends on a failed page: the last [PropertiesMineState] emitted
  /// carries an error. The page's scroll listener asks for nothing while it is true, so only
  /// «إعادة المحاولة» or a refresh asks again; the listener fired on every scroll frame near the
  /// end, a fetch a frame against a server already failing (rev22's F-1 on MINE-CURSOR-APP).
  /// Kept by [emit] from the state itself, never set beside it: the failed page's state said
  /// `completed: true` while [mineCompleted] stayed false, two copies of one fact that
  /// disagreed on this path alone.
  bool get mineFailed => _mineFailed;
  bool _mineFailed = false;

  /// The home strip as last emitted, whatever this cubit emitted since. The cubit's state is
  /// whichever of its lists it read last: after a block or an unblock reads the strip and the board
  /// again, it is the board's. The home feed is a plain ListView, so a strip scrolled away is
  /// disposed, and one built again drew from that state: the section stayed away until the next
  /// strip read (rev22's O-1 on REPORT-BY-CONTENT-app, «عقارات» gone after a lift). The strip
  /// widget draws this instead. Null until the first strip is emitted.
  PropertiesStripState? get strip => _strip;
  PropertiesStripState? _strip;

  @override
  void emit(PropertiesStates state) {
    if (state is PropertiesMineState) _mineFailed = state.error != null;
    if (state is PropertiesStripState) _strip = state;
    super.emit(state);
  }

  /// Whether [mine] has ever been filled by an actual fetch — `publish`
  /// prepends locally, and serving that as "loaded" hides the older rows.
  /// Same trap, same fix, as `SponsoredCubit._mineFetched`.
  bool _mineFetched = false;

  DateTime? _stripLoadedAt;
  DateTime? _boardLoadedAt;

  /// Whether the board was ever asked for ([loadBoard]): [readBoardAgain] reads nothing before that. Not
  /// [_boardLoadedAt], which a write of the viewer's own clears to say «read me again» ([resubmit], [setOwnerFlags]),
  /// as a failed read does: a return after either is the one that most needs the read.
  bool _boardOpened = false;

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
  Completer<void>? _mineLoad;

  /// Writes of the advertiser's own that changed what «عقاراتي» holds (a publish, an edit, a pause or a deal state, a delete), counted so that a read
  /// of the list ([readMineAgain], or a first page) can tell its answer was asked for BEFORE one: the server answered with the list as it stood, and
  /// swapping it in would undo the write (a deleted advert back, a closed deal «مفتوحة» again). Such an answer is dropped and [_mineAgain] asks for the
  /// read again. The goods list's rule ([ListingsCubit], review of goods batch GO, M2), here too.
  int _mineWrites = 0;

  /// «عقاراتي» is to be read again once the read out lands: a write was made while it was out ([_mineWrites]), or a push or a return was heard while it was
  /// ([readMineAgain]).
  bool _mineAgain = false;

  bool _watchingBlocks = false;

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
  /// ([Property.isLive] is the single definition). Capped AFTER filtering, so
  /// expired rows among the newest do not shrink the carousel.
  List<Property> get visibleStrip {
    final List<Property> live = _stripRaw.where((Property p) => p.isLive).toList();
    return live.length > PropertiesReads.stripSize
        ? live.sublist(0, PropertiesReads.stripSize)
        : live;
  }

  /// The board rows that are actually shown: the fetched page minus dead rows.
  /// Price/area/text narrowing happens in the page widget over this list — the
  /// server answers the equality filters, the client answers the ranges.
  List<Property> get visibleBoard => board.where((Property p) => p.isLive).toList();

  // ---------------------------------------------------------------- the strip

  /// Loads the newest live listings for the home screen. One query, at most
  /// once per [cacheTtl] unless [reset] forces it. Over-fetches a full page
  /// for liveness headroom; `visibleStrip` still shows at most
  /// [PropertiesReads.stripSize].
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
        limit: PropertiesReads.pageSize,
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
  List<String> get _boardTypeKeys => _typeKeysOf(boardTypeFilter);

  static List<String> _typeKeysOf(String filter) {
    if (filter.isEmpty) return const <String>[];
    if (kPropertyTypes.containsKey(filter)) {
      return <String>[filter];
    }
    for (final PropertyGroup group in PropertyGroup.values) {
      if (group.name == filter) {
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
    BoardRanges? ranges,
    TypeSpecFilters? specs,
    bool reset = false,
    bool more = false,
  }) async {
    _boardOpened = true;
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
    //
    // The new set is made from the one in hand by BoardFilters.copyWith, the one place a set is made consistent: a
    // new city drops its حي (a حي left under another city names a place that does not exist, and the board would
    // return nothing, silently); a type with no offer under the tab goes with it (a tab tapped with a bed space
    // picked); a new type drops the old one's own filters; those filters keep only what the type is asked under the
    // tab («الفئة» goes when the tab turns to للبيع); and a count or an area the type has none of goes. So a tap can
    // never send what G1 refuses (400 `bad_spec_filter`), nor a filter that could only match nothing. The ranges and
    // the type's filters are whole sets, replaced: one emptied in the sheet is gone, not kept from before.
    final BoardFilters before = boardFilters;
    final BoardFilters asked = before.copyWith(
      offerGroup: offerGroup,
      city: city == null ? null : (city == 'الكل' ? '' : city),
      district: district,
      typeFilter: typeFilter,
      since: since,
      sort: sort,
      ranges: ranges,
      specs: specs,
    );
    final bool filterChanged = asked != before;
    boardOfferGroup = asked.offerGroup;
    boardCity = asked.city;
    boardDistrict = asked.district;
    boardTypeFilter = asked.typeFilter;
    boardSince = asked.since;
    boardSort = asked.sort;
    boardRanges = asked.ranges;
    boardSpecs = asked.specs;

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
        ranges: boardRanges,
        specs: boardSpecs,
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

  /// The most rows [readBoardAgain] reads back in one return: three requests at the server's cap of 50.
  static const int boardAgainMaxRows = 150;

  /// The rows one request of [readBoardAgain] asks for: the server's cap.
  static const int boardAgainChunk = 50;

  /// The board read again, quietly, when its tab is shown again or a push is heard while it is on screen (the owner,
  /// 12 Nov 2026: «update any page you navigate to it», «every push FCM notification should refresh its relevant page»).
  /// The rows already walked are read again from the top, as many as the list holds, in requests of
  /// [boardAgainChunk], and swapped in when they land: the list stays drawn meanwhile (no skeleton), the place a
  /// person scrolled to keeps its rows under it, and the cursor goes on from the new last row. A failure keeps what
  /// was shown and says nothing. Nothing is read before the board was first asked for, while another read is out, or
  /// for a walk past [boardAgainMaxRows] rows (pull to refresh reads that one again from the top). A board a write of
  /// the viewer's own marked stale, or whose last read failed, is read: that return is the one that most needs it.
  Future<void> readBoardAgain() async {
    if (_loadingBoard || !_boardOpened || board.length > boardAgainMaxRows) return;
    final int want = board.length < PropertiesReads.pageSize ? PropertiesReads.pageSize : board.length;
    _loadingBoard = true;
    try {
      final List<Property> fresh = <Property>[];
      final Set<String> known = <String>{};
      PageCursor? cursor;
      bool exhausted = false;
      while (fresh.length < want) {
        final int left = want - fresh.length;
        final PropertiesPage page = await _reads.fetchBoard(
          offerGroup: boardOfferGroup,
          place: boardCity,
          district: boardDistrict,
          propertyTypes: _boardTypeKeys,
          postedAfter: boardSince.cutoff,
          sort: boardSort,
          ranges: boardRanges,
          specs: boardSpecs,
          startAfter: cursor,
          limit: left < boardAgainChunk ? left : boardAgainChunk,
        );
        fresh.addAll(page.properties.where((Property p) => known.add(p.id)));
        cursor = page.cursor ?? cursor;
        exhausted = page.exhausted;
        if (exhausted || page.properties.isEmpty) break;
      }
      // A filter chosen while this read was out: these rows answer the old one; the reset below reads the new.
      if (_boardRefilterPending) return;
      board = fresh;
      _boardCursor = cursor;
      boardCompleted = exhausted;
      _boardLoadedAt = DateTime.now();
      _emitBoard();
    } catch (e, s) {
      _logError('readBoardAgain', e, s);
    } finally {
      _loadingBoard = false;
      if (_boardRefilterPending) {
        _boardRefilterPending = false;
        unawaited(loadBoard(reset: true));
      }
    }
  }

  // ------------------------------------------------------------- my listings

  /// «عقاراتي»'s chip: [kMineDealClosed], [kMineDealOpen], or null for every one (owner, 12 Nov 2026). The server filters, so a
  /// page of fifty is fifty of the chip's, not fifty read and some hidden.
  String? get mineDeal => _mineDeal;
  String? _mineDeal;

  /// Switches the chip and reads the list again from its first page. The same chip again reads nothing.
  Future<void> filterMine(String? deal) async {
    if (deal == _mineDeal && _mineFetched) return;
    _mineDeal = deal;
    await loadMine(reset: true);
  }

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
    final int writes = _mineWrites;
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
        deal: _mineDeal,
      );
      // A write of the advertiser's own was made while this page was out: it answers with the list as it stood before it, so it is not applied; the list
      // is read again, after the write ([_mineAgain]).
      if (_mineWrites != writes) {
        _mineAgain = true;
        // The footer's spinner of a next page that did not land goes with it; the rows drawn are the ones held.
        if (!isClosed && mine.isNotEmpty) emit(PropertiesMineState(properties: mine, completed: mineCompleted));
        return;
      }
      final Set<String> known = mine.map((Property p) => p.id).toSet();
      mine.addAll(page.properties.where((Property p) => known.add(p.id)));
      // The page's own: an owner list's cursor is the next page's, and null at the end.
      _mineCursor = page.cursor;
      mineCompleted = page.exhausted;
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
      _readMineAgainIfAsked();
    }
  }

  /// The read [_mineAgain] asked for, started once the one that was out has ended. Each read it starts asks again only if a write was made while IT was
  /// out, so the loop ends the moment the advertiser stops writing.
  void _readMineAgainIfAsked() {
    if (_mineAgain && !isClosed) {
      _mineAgain = false;
      unawaited(readMineAgain());
    }
  }

  /// The most requests [readMineAgain] makes in one return: three pages of the advertiser's list (150 rows).
  static const int mineAgainMaxPages = 3;

  /// «عقاراتي» opened (pathwalk, 27 Nov 2026, the goods review's M4: after a property deal closed, reopening the list showed the old state). ROOT CAUSE: the
  /// page read through [loadMine], which hands back what the cubit holds with NO time limit once it was read (`_mineFetched`), and the cubit lives for the
  /// whole app; nothing a deal or a moderator does reaches it, since the deal is answered in a chat and the decision is taken elsewhere. Now what the
  /// cubit holds is drawn at once and the server is asked every time, quietly ([readMineAgain]); with nothing read yet, the first read, as ever.
  Future<void> openMine() async {
    if (!isClosed && phone.isNotEmpty && _mineFetched) {
      emit(PropertiesMineState(properties: mine, completed: mineCompleted));
    }
    await readMineAgain();
  }

  /// The advertiser's own adverts read again, quietly, when «عقاراتي» is opened, shown again (a page above it popped) or a push is heard while it is on
  /// screen: the rows already walked are read again from the top, under the chip chosen ([mineDeal]), as many as the list holds up to
  /// [mineAgainMaxPages] requests, and swapped in when they land. The list stays drawn meanwhile (no skeleton), and the cursor goes on from the new last
  /// row. A failure keeps what was shown and says nothing. With nothing read yet it is the first read, [loadMine]'s. Never skipped for a read that is
  /// fresh: the point is that the server's state is not the cubit's.
  ///
  /// An answer is NOT swapped in when it was asked before something that changed what it says: a write of the advertiser's own ([_mineWrites]), a chip
  /// chosen meanwhile, or another account. The first is read again after the write; the second is read by the chip's own reset, which waits for this read.
  Future<void> readMineAgain() async {
    // Nobody signed in has nothing to read, and the page is told so ([loadMine]).
    if (phone.isEmpty) return loadMine();
    if (_loadingMine) {
      // A push or a return heard while a read is out: that read may have been asked before what the signal is about, so it is read once more when this one
      // lands ([_mineAgain]; however many signals come, one read), never started on top of it.
      _mineAgain = true;
      return;
    }
    if (!_mineFetched) return loadMine();
    final String reader = phone;
    final String? deal = _mineDeal;
    final int writes = _mineWrites;
    _loadingMine = true;
    // Held as any other read is, so a reset asked meanwhile (a chip, a pull, a stale switch) waits for it rather than starting on top of it.
    final Completer<void> load = Completer<void>();
    _mineLoad = load;
    try {
      final List<Property> fresh = <Property>[];
      final Set<String> known = <String>{};
      PageCursor? cursor;
      bool exhausted = false;
      int requests = 0;
      do {
        final PropertiesPage page = await _owner.fetchByOwner(reader, startAfter: cursor, deal: deal);
        requests++;
        fresh.addAll(page.properties.where((Property p) => known.add(p.id)));
        cursor = page.cursor;
        exhausted = page.exhausted;
      } while (!exhausted && cursor != null && fresh.length < mine.length && requests < mineAgainMaxPages);
      if (isClosed) return;
      // Another account signed in, or another chip was chosen, while this was out: these rows are not the list now asked for.
      if (phone != reader || _mineDeal != deal) return;
      // A write of the advertiser's own was made while this was out: the answer is the list as it stood before it, so it is not swapped in; the read is
      // asked again, after the write ([_mineAgain]).
      if (_mineWrites != writes) {
        _mineAgain = true;
        return;
      }
      mine = fresh;
      _mineCursor = cursor;
      mineCompleted = exhausted;
      emit(PropertiesMineState(properties: mine, completed: mineCompleted));
    } catch (e, s) {
      _logError('readMineAgain', e, s);
    } finally {
      _loadingMine = false;
      _mineLoad = null;
      load.complete();
      _readMineAgainIfAsked();
    }
  }

  // ------------------------------------------------------------------- writes

  /// Publishes [property]; the server tells the moderators it is waiting.
  /// Returns the new id, or `null` on failure — the form must know, because
  /// closing on a failed publish leaves the user believing in a listing that
  /// does not exist.
  Future<String?> publish(Property property) async {
    try {
      final String id = await _writes.publish(property);
      _mineWrites++;

      // Unless a read asked after the server's commit has already brought it (the answer of this write can come after that read landed): the server's row
      // is the truer one, and the list holds each id once.
      if (!mine.any((Property other) => other.id == id)) {
        mine.insert(
          0,
          Property.fromJson(property.toJson(), id: id)
            ..status = PropertyStatus.pending,
        );
      }
      if (!isClosed) {
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
      }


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
      _mineWrites++;

      if (sentBack) {
        final int index =
            mine.indexWhere((Property other) => other.id == property.id);
        if (index >= 0) mine[index] = property;

        _stripLoadedAt = null;
        _boardLoadedAt = null;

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
      _mineWrites++;
      // The flags go onto the row «عقاراتي» holds under this id as well as onto the object the page passed, as the sponsored list's renewal does: a read of the
      // list may have replaced every object of [mine] since the card (or the sheet over it) was built from one, and the answer of this write can come AFTER
      // that read landed (the read asked first is answered first), so the object passed is no longer the row drawn.
      for (final Property one in <Property>[property, ...mine.where((Property m) => m.id == property.id)]) {
        if (isActive != null) one.isActive = isActive;
        if (dealStatus != null) one.dealStatus = dealStatus;
      }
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
      // cubit's last state. A «مطلوب» post met in the chat since (0570: `409 conflict`, reason `wish_met`) is the same: its
      // fresh card offers no deal status and no switch.
      if (e is ApiException && (staleSwitchCodes.contains(e.code) || (e.code == 'conflict' && e.reason == 'wish_met'))) {
        await loadMine(reset: true);
      }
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

  /// Removes a listing: the advertiser's own delete, G10 (H4h-1). A
  /// moderator's takedown is the queue's (G14).
  Future<bool> deleteProperty(Property property) async {
    try {
      await _writes.delete(property.id);
      _mineWrites++;
      mine.removeWhere((Property other) => other.id == property.id);
      _stripRaw.removeWhere((Property other) => other.id == property.id);
      board.removeWhere((Property other) => other.id == property.id);
      if (!isClosed) {
        emit(PropertiesStripState(properties: visibleStrip));
        emit(PropertiesMineState(properties: mine, completed: mineCompleted));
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

  /// One document read, on tap of a notification. `null` when deleted since.
  Future<Property?> loadById(String id) async {
    try {
      final Property? found = await _reads.fetchById(id);
      if (found == null) {
        _heardGone.add(id);
      } else {
        _heardGone.remove(id);
      }
      return found;
    } catch (e, s) {
      _logError('loadById', e, s);
      return null;
    }
  }

  /// Whether the last [loadById] of [id] was answered «no such advert» (the server's 404), not a failed read: an advert this viewer can
  /// no longer open (closed with someone else, withdrawn, taken down, expired). A read that failed, or one never made, is not that, and
  /// says false. The page drawn as live uses it to stop offering «مراسلة» on it (pathwalk, 9 Dec 2026; goods' note).
  bool heardGone(String id) => _heardGone.contains(id);
  final Set<String> _heardGone = <String>{};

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
  /// of 2 Nov 2026), for the detail page's contact bar: the row names no author, so the page's
  /// own test cannot tell. A guest asks nothing; any answer but a 200 — a 404, a refusal, no
  /// network — is "no", and the bar stays.
  /// Counts one opening of [property]'s page (VIEW-COUNTS, the owner, 6 Nov 2026): G11, once per device,
  /// signed-in viewers only, the owner's own never (the server's answer) — see [countOpening].
  /// A counted view adds the one it made to the property the page holds. Never throws.
  Future<void> registerPropertyView(Property property) => countOpening(
        counter: _views,
        target: ViewTarget.property,
        id: property.id,
        signedIn: phone.isNotEmpty,
        onCounted: () => property.views++,
        onError: (Object e, StackTrace s) => _logError('registerPropertyView', e, s),
      );

  Future<bool> ownsOnServer(String id) async {
    if (phone.isEmpty) return false;
    try {
      return await _ownAdvert.property(id);
    } catch (e, s) {
      _logError('ownsOnServer', e, s);
      return false;
    }
  }

  /// One of mine, whole, for the edit form (H4e-3): every field and each photograph's upload,
  /// which the card in «عقاراتي» does not carry. Null when it could not be read — the caller
  /// opens what it has.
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
