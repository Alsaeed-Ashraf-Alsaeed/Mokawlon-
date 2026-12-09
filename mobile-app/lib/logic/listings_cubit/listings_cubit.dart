// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:real_state/data.dart';
import 'package:real_state/data/listings/market_filters.dart' show MarketFilters;
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/views_api.dart';
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/logic/moderation/blocked_users.dart';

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
    ListingsReads? listingsReads,
    ListingsWrites? listingsWrites,
    ListingsOwnerReads? listingsOwner,
    OwnAdvertCheck? ownAdvert,
    ViewCounter? views,
  })  : _reads = listingsReads ?? ListingsApi.fromEnvironment(),
        _writes = listingsWrites ?? ListingsWritesApi.fromEnvironment(),
        _owner = listingsOwner ?? ListingsOwnerApi.fromEnvironment(),
        _ownAdvert = ownAdvert ?? OwnAdvertCheck.fromEnvironment(),
        _views = views ?? ViewCounter.fromEnvironment(),
        super(ListingsInitialState());

  /// The board, the strip, and one listing.
  final ListingsReads _reads;

  /// A seller's publish and edit (H4d).
  final ListingsWrites _writes;

  /// «عروضي» and one of mine whole (H4d-2). The owner's reads are neither the public
  /// reads nor the writes — every state, and the uploads an edit sends back.
  final ListingsOwnerReads _owner;

  /// Whether a listing the board shows is the viewer's own ([ownsOnServer]).
  final OwnAdvertCheck _ownAdvert;

  /// H8, a listing's page opened ([registerListingView]).
  final ViewCounter _views;

  /// The stores above, by the parameter a test hands one in through — for the
  /// tests that pin each choice (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{
        'listingsReads': _reads, 'listingsWrites': _writes, 'listingsOwner': _owner, 'ownAdvert': _ownAdvert, 'views': _views,
      };

  /// How long a loaded list is reused before it is re-read. A board this size
  /// does not change minute to minute, and every re-read is billed.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// The most pending listings one account may have in the queue at once.
  ///
  /// The server counts it too (H4a's `too_many_pending`); this is the form's own
  /// count before it sends, and the queue is the real control. This only stops one enthusiastic supplier papering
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
  /// where an API refusal names its reason (H4d) — and [otherwise], the page's own words, for one nothing names.
  static String failureText(String? error, {required String otherwise}) =>
      error == 'too-many-pending' ? tooManyPendingText : writeFailureText(error, otherwise: otherwise);

  /// Phone of the signed-in user, or `''` for a guest.
  ///
  /// Not `late`: the board and the home strip are public, so a guest reaches
  /// this cubit before anything assigns to it, and `late` would make that a
  /// crash rather than an empty «عروضي».
  String phone = '';


  /// The strip page exactly as the server returned it, unfiltered — so an
  /// expiry or a pause re-derives the visible list without another read.
  List<Listing> _stripRaw = <Listing>[];

  List<Listing> board = <Listing>[];
  List<Listing> mine = <Listing>[];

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

  /// «المزيد»: the price window, the quantity floor and delivery — sent whole under every order,
  /// as the site's board sends them, and replaced whole by [loadBoard] (an emptied field is gone,
  /// not kept from before).
  MarketRanges boardRanges = MarketRanges.none;

  bool boardCompleted = false;
  bool mineCompleted = false;

  /// Whether «عروضي في السوق» as drawn ends on a failed page: the last [MyListingsState] emitted
  /// carries an error. The page's scroll listener asks for nothing while it is true, so only
  /// «إعادة المحاولة» or a refresh asks again; the listener fired on every scroll frame near the
  /// end, a fetch a frame against a server already failing (rev22's F-1 on MINE-CURSOR-APP).
  /// Kept by [_push], the one door every state leaves by, from the state itself, never set beside it: the failed page's state said
  /// `completed: true` while [mineCompleted] stayed false, two copies of one fact that
  /// disagreed on this path alone.
  bool get mineFailed => _mineFailed;
  bool _mineFailed = false;

  PageCursor? _boardCursor;
  PageCursor? _mineCursor;

  DateTime? _stripLoadedAt;
  DateTime? _boardLoadedAt;
  DateTime? _mineLoadedAt;

  /// Whether the board was ever asked for ([loadBoard]): [readBoardAgain] reads nothing before that. Not
  /// [_boardLoadedAt], which a write of the seller's own clears to say «read me again» ([resubmit],
  /// [setAvailability]), as a failed read does: a return after either is the one that most needs the read.
  bool _boardOpened = false;

  bool _loadingStrip = false;
  bool _loadingBoard = false;
  bool _loadingMine = false;

  /// Writes of the owner's own that changed what «عروضي» holds (a publish, an edit, a delete, a pause or a deal state), counted so that a quiet read
  /// ([readMineAgain]) can tell its answer was asked for BEFORE one: the server answered with the list as it stood, and swapping it in would undo the write
  /// (a deleted good back, a sold one «متاح» again). Such an answer is dropped and [_mineAgain] asks for the read again.
  int _mineWrites = 0;

  /// «عروضي» is to be read again once the read out lands: a write was made while it was out ([_mineWrites]), a reset was asked of [loadMine] while it was, or a push or a return
  /// asked [readMineAgain] while it was (the read out may have been answered before what the push is about).
  bool _mineAgain = false;

  /// The server's block list moved while the strip was being read: the read out may have been
  /// answered before the block was taken, so another follows it ([_onServerListChanged]).
  bool _stripAgain = false;

  bool _watchingBlocks = false;

  /// A filter was tapped while a page was in flight. The finishing fetch
  /// restarts rather than being cancelled — the server has already been asked,
  /// and the answer comes whether or not it is used.
  bool _boardRefilterPending = false;

  /// Binds the signed-in account. Clears «عروضي» on a change of user, because
  /// the previous account's listings must not survive a sign-out.
  void bind(String signedInPhone) {
    // Before the early return: a guest's first bind is '' and returns there.
    if (!_watchingBlocks) {
      BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
      _watchingBlocks = true;
    }
    if (phone == signedInPhone) return;
    phone = signedInPhone;
    mine = <Listing>[];
    _mineCursor = null;
    mineCompleted = false;
    _mineLoadedAt = null;
  }

  /// The market board (H1) and its home strip (H2) are read as whoever is signed in, as the property
  /// board is, and leave out the sellers the caller blocked once the server reads them as the caller
  /// (rev22's F-1 on REPORT-BY-CONTENT-app: a block made on a listing's own page left that seller on
  /// the board the page closed onto). No row carries a phone to match here, so when the server's
  /// block list moves ([BlockedUsers.serverListChanged]) a strip or a board read before it is read
  /// again: the board from its first page with its filters as they stand, and a read still out is
  /// followed by another. One never loaded is read when it is opened.
  void _onServerListChanged() {
    if (isClosed) return;
    if (_loadingStrip) {
      _stripAgain = true;
    } else if (_stripLoadedAt != null || _stripRaw.isNotEmpty) {
      unawaited(loadStrip(reset: true));
    }
    if (_loadingBoard) {
      _boardRefilterPending = true;
    } else if (_boardLoadedAt != null || board.isNotEmpty) {
      unawaited(loadBoard(reset: true));
    }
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
      if (_stripAgain) {
        _stripAgain = false;
        unawaited(loadStrip(reset: true));
      }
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

  /// Whether one fetched row belongs on screen. The condition and the «المزيد» set are the
  /// server's to answer (H1, as the site's board asks it); a second narrowing here would hide
  /// what the server returned and show an empty board while matches are still unfetched.
  bool _visible(Listing l) => l.isLive;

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
    MarketRanges? ranges,
    bool reset = false,
    bool more = false,
  }) async {
    _boardOpened = true;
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
            (ranges != null && ranges != boardRanges);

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
    // The whole set, replaced: a field emptied in the sheet is no filter, not the old value kept.
    if (ranges != null) boardRanges = ranges;
    // Fitted to the tab (goods B9, MarketFilters.fitted): the board's own tab chips land here without the drawer, so a quantity floor,
    // a price order with no period or a unit would otherwise ride onto a tab that has none of them, and H1 refuses a period or a unit
    // off its tab.
    final MarketFilters fit = MarketFilters(
      offerGroup: boardOfferGroup,
      city: boardCity,
      district: boardDistrict,
      category: boardCategory,
      condition: boardCondition,
      since: boardSince,
      sort: boardSort,
      ranges: boardRanges,
    ).fitted();
    boardCategory = fit.category;
    boardSort = fit.sort;
    boardRanges = fit.ranges;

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
        // Every filter under every order, as the site's board sends them: the date window stays
        // under a price order (Firestore's one-range rule dropped it there), and the condition
        // and «المزيد» are the server's to narrow, never the fetched page's.
        postedAfter: boardSince.cutoff,
        sort: boardSort,
        condition: boardCondition,
        ranges: boardRanges,
        startAfter: more ? _boardCursor : null,
      );
      if (!more) board = <Listing>[];
      final Set<String> known = board.map((Listing l) => l.id).toSet();
      // Kept exactly as the server returned it — `_visible` drops only a row no longer live.
      board.addAll(page.listings.where((Listing l) => known.add(l.id)));
      // Cursor on the last row the SERVER returned, not the last one kept —
      // cursoring on the last row kept would re-read everything `_visible`
      // dropped, on every page, forever.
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

  /// The most rows [readBoardAgain] reads back in one return: three requests at the server's cap of 50.
  static const int boardAgainMaxRows = 150;

  /// The rows one request of [readBoardAgain] asks for: the server's cap.
  static const int boardAgainChunk = 50;

  /// The board read again, quietly, when its page is shown again or a push is heard while it is on screen (the owner,
  /// 12 Nov 2026: «update any page you navigate to it», «every push FCM notification should refresh its relevant
  /// page»), as the property board is ([PropertiesCubit.readBoardAgain]). The rows already walked are read again from
  /// the top, as many as the list holds, in requests of [boardAgainChunk], and swapped in when they land: the list
  /// stays drawn meanwhile (no skeleton), the place a person scrolled to keeps its rows under it, and the cursor goes
  /// on from the new last row. A failure keeps what was shown and says nothing. Nothing is read before the board was
  /// first asked for, while another read is out, or for a walk past [boardAgainMaxRows] rows (pull to refresh reads
  /// that one again from the top). A board a write of the seller's own marked stale, or whose last read failed, is
  /// read: that return is the one that most needs it.
  Future<void> readBoardAgain() async {
    if (_loadingBoard || !_boardOpened || board.length > boardAgainMaxRows) return;
    final int want = board.length < ListingsApi.pageSize ? ListingsApi.pageSize : board.length;
    _loadingBoard = true;
    try {
      final List<Listing> fresh = <Listing>[];
      final Set<String> known = <String>{};
      PageCursor? cursor;
      bool exhausted = false;
      while (fresh.length < want) {
        final int left = want - fresh.length;
        final ListingsPage page = await _reads.fetchBoard(
          offerGroup: boardOfferGroup,
          place: boardCity,
          district: boardDistrict,
          categories: _boardCategoryKeys,
          postedAfter: boardSince.cutoff,
          sort: boardSort,
          condition: boardCondition,
          ranges: boardRanges,
          startAfter: cursor,
          limit: left < boardAgainChunk ? left : boardAgainChunk,
        );
        fresh.addAll(page.listings.where((Listing l) => known.add(l.id)));
        cursor = page.cursor ?? cursor;
        exhausted = page.exhausted;
        if (exhausted || page.listings.isEmpty) break;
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
    if (_loadingMine) {
      // A reset asked while a read is out is not lost: the list is read again when that one has landed ([_mineAgain]).
      if (reset) _mineAgain = true;
      return;
    }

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
      // The page's own: an owner list's cursor is the next page's, and null at the end.
      _mineCursor = page.cursor;
      mineCompleted = page.exhausted;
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
      _readMineAgainIfAsked();
    }
  }

  /// The read [_mineAgain] asked for, started once the one that was out has ended. Each read it starts asks again only if a write was made while IT was
  /// out, so the loop ends the moment the seller stops writing.
  void _readMineAgainIfAsked() {
    if (_mineAgain && !isClosed) {
      _mineAgain = false;
      unawaited(readMineAgain());
    }
  }

  /// The most requests [readMineAgain] makes in one return: three pages of the owner's list (150 rows).
  static const int mineAgainMaxPages = 3;

  /// «عروضي» opened (the owner's pathwalk, 25 Nov 2026, «5-fix it»: after a deal closed the list opened showing the offer still «منشور», and only a pull
  /// showed «تم البيع»). ROOT CAUSE: the page read through [loadMine], which serves what the cubit holds for [cacheTtl] (five minutes) without asking the
  /// server, and nothing a deal does reaches this cubit: the deal is answered in a chat, the push that says so is heard by the page ON SCREEN (the
  /// chat), never by a list that was closed, so a «عروضي» opened a minute after the one before drew the one before. Now what the cubit holds is drawn
  /// at once and the server is asked every time, quietly ([readMineAgain]); with nothing held, the first read with its skeleton, as ever.
  Future<void> openMine() async {
    if (phone.isNotEmpty && mine.isNotEmpty) _push(MyListingsState(listings: mine, completed: mineCompleted));
    await readMineAgain();
  }

  /// The viewer's goods read again, quietly, when «عروضي» is opened, shown again (a page above it popped) or a push is heard while it is on screen
  /// (the owner, 12 Nov 2026: «every push FCM notification should refresh its relevant page»): the rows already walked are read again from the top, as
  /// many as the list holds up to [mineAgainMaxPages] requests, and swapped in when they land. The list stays drawn meanwhile (no skeleton, which
  /// [loadMine] with `reset` shows), and the cursor goes on from the new last row. A failure keeps what was shown and says nothing. With nothing
  /// held it is the first read, [loadMine]'s. Never skipped for a read that is fresh: the point is that the server's state is not the cubit's.
  Future<void> readMineAgain() async {
    // Nobody signed in has nothing to read, and the page is told so ([loadMine]).
    if (phone.isEmpty) return loadMine();
    // A push or a return heard while a read is out is not lost: the read out may have been answered before what the push is about, so one more follows it ([_mineAgain]).
    if (_loadingMine) {
      _mineAgain = true;
      return;
    }
    if (mine.isEmpty) return loadMine(reset: true);
    final String reader = phone;
    final int writes = _mineWrites;
    _loadingMine = true;
    try {
      final List<Listing> fresh = <Listing>[];
      final Set<String> known = <String>{};
      PageCursor? cursor;
      bool exhausted = false;
      int requests = 0;
      do {
        final ListingsPage page = await _owner.fetchMine(reader, startAfter: cursor);
        requests++;
        fresh.addAll(page.listings.where((Listing l) => known.add(l.id)));
        cursor = page.cursor;
        exhausted = page.exhausted;
      } while (!exhausted && cursor != null && fresh.length < mine.length && requests < mineAgainMaxPages);
      // Another account signed in while this was out: these rows are not its.
      if (phone != reader) return;
      // A write of the seller's own was made while this was out: the answer is the list as it stood before it, so it is not swapped in; the read is asked
      // again, after the write ([_mineAgain]).
      if (_mineWrites != writes) {
        _mineAgain = true;
        return;
      }
      mine = fresh;
      _mineCursor = cursor;
      mineCompleted = exhausted;
      _mineLoadedAt = DateTime.now();
      _push(MyListingsState(listings: mine, completed: mineCompleted));
    } catch (e, s) {
      _logError('readMineAgain', e, s);
    } finally {
      _loadingMine = false;
      _readMineAgainIfAsked();
    }
  }

  // ----------------------------------------------------------------- writes

  /// Publishes a new listing. Returns its id, or `null` when the write failed.
  ///
  /// It goes in at `pending` whatever the caller passed — the database forces
  /// it on every insert (`trg_listings_publish`), and H4 answers 400 to a body
  /// that names a status (listing-routes.ts).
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
      _mineWrites++;

      // Shown immediately, at the top of «عروضي», rather than waiting for a
      // re-read: the seller has just pressed publish, and a list that does not
      // change reads as the write having been lost.
      // BY ID: a quiet read asked after the server wrote this good may have landed before this answer did, and then holds it already.
      mine.removeWhere((Listing l) => l.id == id);
      mine.insert(0, Listing.fromJson(listing.toJson(), id: id));
      _mineLoadedAt = null;
      _push(MyListingsState(listings: mine, completed: mineCompleted));


      _push(ListingsActionSuccessState(
        operation: 'publish',
        message: 'تم إرسال إعلانك للمراجعة، وسيظهر في السوق بعد اعتماده',
      ));
      return id;
    } catch (e, s) {
      _logError('publish', e, s);
      _push(ListingsActionFailureState(
        operation: 'publish',
        error: _describeError(e),
        field: _refusedField(e),
      ));
      return null;
    }
  }

  /// What the form says when an edit changed nothing, so the store kept the
  /// status it had — an approval or a refusal (R22-W13-1).
  static const String unchangedEditText = 'لم يتغيّر شيء في الإعلان، فبقي كما كان';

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
      _mineWrites++;

      if (sentBack) {
        final int index = mine.indexWhere((Listing l) => l.id == listing.id);
        if (index >= 0) mine[index] = listing;
        _stripLoadedAt = null;
        _boardLoadedAt = null;
        _mineLoadedAt = null;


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
        field: _refusedField(e),
      ));
      return false;
    }
  }

  /// Whether the server says this listing is the signed-in viewer's (PRE-2, the owner's answer of
  /// 2 Nov 2026), for the detail page's contact bar: the row names no seller, so the page's
  /// own test cannot tell. A guest asks nothing; any answer but a 200 — a 404, a refusal, no
  /// network — is "no", and the bar stays.
  /// Counts one opening of [listing]'s page (VIEW-COUNTS, the owner, 6 Nov 2026): H8, once per device,
  /// signed-in viewers only, the owner's own never (the server's answer) — see [countOpening].
  /// A [Listing] is immutable, so the page's copy keeps the number it was read with. Never throws.
  Future<void> registerListingView(Listing listing) => countOpening(
        counter: _views,
        target: ViewTarget.listing,
        id: listing.id,
        signedIn: phone.isNotEmpty,
        onError: (Object e, StackTrace s) => _logError('registerListingView', e, s),
      );

  Future<bool> ownsOnServer(String id) async {
    if (phone.isEmpty) return false;
    try {
      return await _ownAdvert.listing(id);
    } catch (e, s) {
      _logError('ownsOnServer', e, s);
      return false;
    }
  }

  /// One of mine, whole, for the edit form (H4d-2): every field and each photograph's upload,
  /// which the card in «عروضي» does not carry. Null when it could not be read — the caller
  /// opens what it has.
  Future<Listing?> mineDetail(String id) async {
    try {
      return await mineDetailOrThrow(id);
    } catch (e, s) {
      _logError('mineDetail', e, s);
      return null;
    }
  }

  /// [mineDetail] that says why it found nothing: null is the owner's door's 404 alone (not the reader's, or deleted), and a read
  /// that could not be made throws. [readWholeAgain] tells the two apart.
  Future<Listing?> mineDetailOrThrow(String id) => _owner.fetchMineDetail(id, phone: phone);

  /// The good whole, as its page reads it again (goods polish P1): the reader's own door first when [mineFirst], then the public
  /// one, and which of three things they answered. [loadById] and [mineDetail] answer null both for a 404 and for a read that could
  /// not be made, so a page that outlived a close (a wish met, a sale sold, a good paused) kept drawing it with a «مراسلة» whose door
  /// answers that good with a 404 too (`openThreadByAdvert` reads the live set).
  ///
  /// [ListingReread.gone] only when every door asked answered 404. The owner's door answers the reader's own good in every state, so
  /// it is never gone to its owner while it exists; a reader with no session has no door of their own, and its 401 says that, not a
  /// failure. Anything else that could not be read is [ListingReread.failed], which says nothing: an owner's door that failed may
  /// have been about to answer, whatever the public door says.
  Future<ListingReread> readWholeAgain(String id, {required bool mineFirst}) async {
    bool unsure = false;
    if (mineFirst) {
      try {
        final Listing? mine = await mineDetailOrThrow(id);
        if (mine != null) return ListingReread.found(mine);
      } on ApiException catch (e, s) {
        if (e.status != 401) {
          _logError('readWholeAgain', e, s);
          unsure = true;
        }
      } catch (e, s) {
        _logError('readWholeAgain', e, s);
        unsure = true;
      }
    }
    try {
      final Listing? public = await loadByIdOrThrow(id);
      if (public != null) return ListingReread.found(public);
    } catch (e, s) {
      _logError('readWholeAgain', e, s);
      return const ListingReread.failed();
    }
    return unsure ? const ListingReread.failed() : const ListingReread.gone();
  }

  /// The seller pausing, resuming, or marking sold.
  ///
  /// Deliberately does NOT re-enter review: marking a load of cement sold must
  /// not need an admin.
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
      _mineWrites++;
      _stripLoadedAt = null;
      _boardLoadedAt = null;
      await loadMine(reset: true);
      _push(ListingsActionSuccessState(
        operation: 'availability',
        message: _availabilityMessage(listing, isActive: isActive, dealStatus: dealStatus),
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

  /// What the seller is told after changing the state of an ad. A state they picked says which: «تم تحديث حالة الإعلان: محجوز» («… متاح», «… مفتوح» on a wish), in the
  /// words of what is offered; before goods B2 marking an ad «محجوز» said «تم تفعيل العرض», which is not what happened (F22). Only a pause or a
  /// resume says the older sentences. A SALE marked sold keeps «تم تعليم العرض كمُباع».
  static String _availabilityMessage(Listing listing, {bool? isActive, ListingDealStatus? dealStatus}) {
    if (dealStatus == ListingDealStatus.sold && listing.mode == ListingMode.sale) return 'تم تعليم العرض كمُباع';
    if (dealStatus != null) return listingStatusChangedToast(listing.mode, dealStatus);
    return isActive == false ? 'تم إيقاف العرض مؤقتًا' : 'تم تفعيل العرض';
  }

  /// The seller's own delete, H7 (H4h-1). A moderator's takedown is the
  /// queue's (H11).
  Future<bool> deleteListing(Listing listing) async {
    if (listing.id.isEmpty) return false;
    try {
      await _writes.remove(listing.id);
      _mineWrites++;
      mine.removeWhere((Listing l) => l.id == listing.id);
      board.removeWhere((Listing l) => l.id == listing.id);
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

  /// One document read, on tap of a card or a notification. `null` when the
  /// listing has since been deleted — a normal outcome for an old
  /// notification rather than an error.
  Future<Listing?> loadById(String id) async {
    try {
      return await loadByIdOrThrow(id);
    } catch (e, s) {
      _logError('loadById', e, s);
      return null;
    }
  }

  /// [loadById] that says why it found nothing: null is the public door's 404 alone (the good is on no board any more, or never was),
  /// and a read that could not be made (no network, a server error) throws. [readWholeAgain] tells the two apart.
  Future<Listing?> loadByIdOrThrow(String id) => _reads.fetchOne(id);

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

  /// The home strip as last emitted, whatever this cubit pushed since. The cubit's state is
  /// whichever of its lists it read last: after a block or an unblock reads the strip and the board
  /// again, it is the board's. The home feed is a plain ListView, so a strip scrolled away is
  /// disposed, and one built again drew from that state: the section stayed away until the next
  /// strip read (rev22's O-1 on REPORT-BY-CONTENT-app, «عقارات» gone after a lift). The strip
  /// widget draws this instead. Null until the first strip is emitted.
  ListingsStripState? get strip => _strip;
  ListingsStripState? _strip;

  /// `emit` that survives a screen closing mid-fetch. Every await above can
  /// outlive the widget that started it.
  void _push(ListingsStates state) {
    if (isClosed) return;
    if (state is MyListingsState) _mineFailed = state.error != null;
    if (state is ListingsStripState) _strip = state;
    emit(state);
  }

  /// The field of the body a refusal names, or null: the envelope's `field` (a string), as the API's write door sends it.
  static String? _refusedField(Object error) {
    if (error is! ApiException) return null;
    final Object? field = error.extra['field'];
    return field is String && field.isNotEmpty ? field : null;
  }

  static String _describeError(Object error) {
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

  @override
  Future<void> close() {
    // `BlockedUsers` is an app-lifetime singleton: a listener left attached here would keep this
    // cubit alive and fire into it after close.
    if (_watchingBlocks) {
      BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
      _watchingBlocks = false;
    }
    return super.close();
  }
}

/// What reading a good again answered ([ListingsCubit.readWholeAgain]): [listing] when a door answered it; else [gone] when every door
/// asked answered 404 (on no board any more, and not the reader's own), false when a read could not be made, which says nothing.
class ListingReread {
  const ListingReread.found(Listing this.listing) : gone = false;
  const ListingReread.gone()
      : listing = null,
        gone = true;
  const ListingReread.failed()
      : listing = null,
        gone = false;

  final Listing? listing;
  final bool gone;
}
