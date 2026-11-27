// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:math' show Random;

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart' show apiMessage;
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/views_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';

/// Owns الإعلانات الممولة: the group of live adverts the boards take turns from (the "strip",
/// as the API and this cubit have always named it) and the author's own list. The moderators'
/// queue is its own page (I10, I11).
///
/// Two lists, two cursors. They are kept apart because the group and the
/// author's list are alive at the same time and walk at different speeds, and
/// a shared position has each of them skipping the other's pages.
///
/// Nothing here polls. The group is fetched once per [cacheTtl] and on an
/// explicit pull-to-refresh, which is the rule the home feed already follows
/// after a background timer there turned out to cost several hundred reads an
/// hour per install.
class SponsoredCubit extends Cubit<SponsoredStates> {
  SponsoredCubit({
    this.adsWrites,
    this.adsOwner,
  }) : super(SponsoredInitialState());

  /// A publisher's publish and edit (H4f-2), and «إعلاناتي» with one of mine whole —
  /// built once, on first use, because tests inject after construction. Null here means
  /// "not injected".
  SponsoredAdsWrites? adsWrites;
  SponsoredAdsOwnerReads? adsOwner;
  SponsoredAdsWrites? _writesChosen;
  SponsoredAdsOwnerReads? _ownerChosen;
  SponsoredAdsWrites get _writes =>
      _writesChosen ??= adsWrites ?? SponsoredAdsWritesApi.fromEnvironment();
  SponsoredAdsOwnerReads get _owner =>
      _ownerChosen ??= adsOwner ?? SponsoredAdsOwnerApi.fromEnvironment();

  /// The public strip and one advert (P-27): the API's I1 and I2, built as the two above are.
  SponsoredAdsReads? adsReads;
  SponsoredAdsReads? _readsChosen;
  SponsoredAdsReads get _reads =>
      _readsChosen ??= adsReads ?? SponsoredAdsApi.fromEnvironment();

  /// The source of the session's random start ([nextBoardAd]); a test hands one in seeded.
  /// Null here means "not injected".
  Random? random;
  Random get _rng => random ??= Random();

  /// The session's turn: the index in the group the next advert is taken from. Null until the first
  /// [nextBoardAd], then a RANDOM start in the group, so that over many app opens every advert gets
  /// the first slot (the most seen) equally often. Kept in memory only: a guest saves nothing on the
  /// phone (the owner, 24 Nov 2026), so every run starts again at random. One cursor for the whole
  /// session, shared by every board, so a second board carries on where the first one stopped.
  int? _turn;

  /// Whether an advert is the viewer's own ([ownsOnServer]), built as the three above are; null
  /// here means "not injected".
  OwnAdvertCheck? ownAdvert;
  OwnAdvertCheck get _ownAdvert => ownAdvert ?? (_ownAdvertBuilt ??= OwnAdvertCheck.fromEnvironment());
  OwnAdvertCheck? _ownAdvertBuilt;

  /// I7, an advert's page opened ([registerAdView]), built as the four above are; null here
  /// means "not injected".
  ViewCounter? views;
  ViewCounter get _views => views ?? (_viewsBuilt ??= ViewCounter.fromEnvironment());
  ViewCounter? _viewsBuilt;

  /// The stores above, chosen, by the field a test hands one in through — for the
  /// tests that pin each choice (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores =>
      <String, Object>{'adsWrites': _writes, 'adsOwner': _owner, 'adsReads': _reads, 'ownAdvert': _ownAdvert, 'views': _views};

  /// How long a loaded group is reused before a board that opens asks again.
  ///
  /// A board reads the group when it opens, and this TTL is the difference between one read of
  /// it per session and one per board opened. A return to a board, a push heard and a pull to
  /// refresh read it again whatever the TTL says ([loadStrip] with `reset`). Five minutes matches
  /// the window `UsersCubit` uses for the feeds beneath it.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// Phone of the signed-in user, or `''` for a guest.
  ///
  /// Deliberately not `late`: guests never sign in, and a `late` field would
  /// turn every guest-triggered call into a `LateInitializationError`.
  String phone = '';

  /// The group exactly as the server returned it, **unfiltered**.
  ///
  /// Blocking somebody has to clear their ad off the boards immediately,
  /// and that is a purely local change with no new snapshot to recompute from.
  /// Holding the raw page means the visible list can be re-derived against the
  /// new block list for free, which is why `NotificationsCubit` keeps its
  /// unread snapshot the same way.
  List<SponsoredAd> _stripRaw = <SponsoredAd>[];

  List<SponsoredAd> mine = <SponsoredAd>[];

  PageCursor? _mineCursor;

  bool mineCompleted = false;

  /// Whether «إعلاناتي» as drawn ends on a failed page: the last [SponsoredMineState] emitted
  /// carries an error. The page's scroll listener asks for nothing while it is true, so only
  /// «إعادة المحاولة» or a refresh asks again; the listener fired on every scroll frame near the
  /// end, a fetch a frame against a server already failing (rev22's F-1 on MINE-CURSOR-APP).
  /// Kept by [emit] from the state itself, never set beside it: the failed page's state said
  /// `completed: true` while [mineCompleted] stayed false, two copies of one fact that
  /// disagreed on this path alone.
  bool get mineFailed => _mineFailed;
  bool _mineFailed = false;

  @override
  void emit(SponsoredStates state) {
    if (state is SponsoredMineState) _mineFailed = state.error != null;
    super.emit(state);
  }

  /// Whether [mine] has ever been filled by an actual fetch.
  ///
  /// [publish] prepends the new ad locally, and `mine.isNotEmpty` cannot tell
  /// that apart from "page one was read". Serving the publish-seeded list as
  /// if it were loaded showed an advertiser ONLY their newest ad on إعلاناتي —
  /// the older ones seemed deleted — and the first load-more then fetched page
  /// one from a null cursor and appended the same new ad a second time.
  bool _mineFetched = false;

  DateTime? _stripLoadedAt;

  /// Guards against the same page being requested twice concurrently — scroll
  /// listeners fire repeatedly while a fetch is still in flight.
  bool _loadingStrip = false;

  /// The server's block list moved while a strip read was out, which may have been answered
  /// before it; read again when it lands ([_onServerListChanged]).
  bool _stripAgain = false;
  bool _loadingMine = false;
  Completer<void>? _mineLoad;

  /// Writes of the publisher's own that changed what «إعلاناتي» holds (a publish, an edit, a renewal, a pause, a delete), counted so that a read of the
  /// list ([readMineAgain], or a first page) can tell its answer was asked for BEFORE one: the server answered with the list as it stood, and swapping it
  /// in would undo the write (a deleted ad back, a renewed one «منتهي» again). Such an answer is dropped and [_mineAgain] asks for the read again. The
  /// goods list's rule ([ListingsCubit], review of goods batch GO, M2), here too.
  int _mineWrites = 0;

  /// «إعلاناتي» is to be read again once the read out lands: a write was made while it was out ([_mineWrites]), or a push or a return was heard while it was
  /// ([readMineAgain]).
  bool _mineAgain = false;

  bool _watchingBlocks = false;

  bool get _stripIsFresh {
    final DateTime? loadedAt = _stripLoadedAt;
    return loadedAt != null && DateTime.now().difference(loadedAt) < cacheTtl;
  }

  /// Binds the cubit to whoever is using the app. `''` for a guest, which is a
  /// supported state — guests see the strip and open ads, they just cannot
  /// publish one.
  void bind(String phone) {
    this.phone = phone;
    if (!_watchingBlocks) {
      BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
      _watchingBlocks = true;
    }
  }

  /// The strip read again when the server's block list moves (BlockedUsers.serverListChanged):
  /// I1 leaves out a blocked publisher's adverts for a caller who signs the
  /// request (W-8f), and the card carries no phone to match here. Held is any of: read, still
  /// showing cards though its last read failed, or being read — a read out is followed by another
  /// when it lands (the phone lane's reviewer, P22d-1 and P22d-6, as the users cubit's lists).
  void _onServerListChanged() {
    if (isClosed) return;
    if (_loadingStrip) {
      _stripAgain = true;
    } else if (_stripLoadedAt != null || _stripRaw.isNotEmpty) {
      unawaited(loadStrip(reset: true));
    }
  }

  /// The group of adverts the boards take turns from right now.
  ///
  /// The single definition of what may be shown between the listings: approved by an
  /// admin, running as far as its author is concerned, and inside its window.
  /// Derived rather than stored so an expiry takes effect without another
  /// read; a blocked publisher's adverts are I1's to leave out
  /// ([_onServerListChanged]).
  ///
  /// Capped at [SponsoredAdsReads.groupSize] *after* the liveness filter:
  /// the group the boards take turns from is never larger than the server's own cap.
  List<SponsoredAd> get visibleStrip {
    final List<SponsoredAd> live = _stripRaw
        .where((SponsoredAd ad) => ad.isLive)
        .toList();
    return live.length > SponsoredAdsReads.groupSize
        ? live.sublist(0, SponsoredAdsReads.groupSize)
        : live;
  }

  /// The advert the next ad slot of a board takes, from [group] (the boards' [visibleStrip]).
  ///
  /// Null for an empty group. Otherwise it walks from the session's turn, and returns the first
  /// advert whose id is not in [avoid] (the ads of the two slots beside it, so two neighbours do not
  /// show the same advert when the group allows it: with two adverts left and both held by the
  /// neighbours, nothing is left to choose and the advert at the turn repeats one), or, when every
  /// one is avoided, the one at the turn. The turn then moves to the index after the one returned.
  /// The first call picks the turn at random. One turn for the whole session, so board two carries on
  /// from where board one stopped.
  SponsoredAd? nextBoardAd(List<SponsoredAd> group,
      {Set<String> avoid = const <String>{}}) {
    if (group.isEmpty) return null;
    final int n = group.length;
    final int start = (_turn ??= _rng.nextInt(n)) % n;
    int pick = start;
    for (int i = 0; i < n; i++) {
      final int at = (start + i) % n;
      if (!avoid.contains(group[at].id)) {
        pick = at;
        break;
      }
    }
    _turn = pick + 1;
    return group[pick];
  }

  /// An advert that was opened and turned out to be gone (I2 answered nothing): out of the group at
  /// once, so no slot of any board draws it again until the group is read again.
  void dropFromGroup(String id) {
    final int before = _stripRaw.length;
    _stripRaw = _stripRaw.where((SponsoredAd ad) => ad.id != id).toList();
    if (_stripRaw.length == before || isClosed) return;
    emit(SponsoredStripState(ads: visibleStrip));
  }

  /// A board's card tapped: the whole advert read (I2), and what the answer says done to the group.
  ///
  /// The server's «gone» (a 404, the read answers null) takes the advert out of the group at once
  /// ([dropFromGroup]); a read that FAILED (no network, a timeout, a 5xx) leaves the group alone, since
  /// a live advert on a weak connection must not vanish from every board under the reader's finger
  /// (case 12: an advert never changes under the reader's eyes). Either way the caller gets null and
  /// says «تعذر فتح الإعلان الآن». Never throws.
  Future<SponsoredAd?> openFromBoard(String id) async {
    try {
      final SponsoredAd? whole = await _reads.fetchById(id);
      if (whole == null) dropFromGroup(id);
      return whole;
    } catch (e, s) {
      _logError('openFromBoard', e, s);
      return null;
    }
  }

  // ---------------------------------------------------------------- the strip

  /// Loads the group of adverts the boards take turns from.
  ///
  /// Cheap by construction: one read ([SponsoredAdsReads.fetchStrip], I1), at
  /// most once per [cacheTtl] unless [reset] forces
  /// it. There is no "load more": the server sends at most [SponsoredAdsReads.groupSize], a
  /// different group each hour when more are live.
  Future<void> loadStrip({bool reset = false}) async {
    if (_loadingStrip) {
      // A forced read that arrives while one is out (a push heard just after the return's own read) may
      // have been answered before what it is about: it runs when the one out lands.
      if (reset) _stripAgain = true;
      return;
    }
    if (!reset && _stripIsFresh) {
      if (!isClosed) emit(SponsoredStripState(ads: visibleStrip));
      return;
    }

    _loadingStrip = true;
    if (!isClosed && _stripLoadedAt == null) {
      emit(SponsoredStripState(ads: const <SponsoredAd>[], loading: true));
    }
    try {
      // I1 answers only what is live; `visibleStrip` still holds at most
      // [SponsoredAdsReads.groupSize].
      final SponsoredAdsPage page = await _reads.fetchStrip();
      _stripRaw = page.ads;
      _stripLoadedAt = DateTime.now();
      if (!isClosed) emit(SponsoredStripState(ads: visibleStrip));
    } catch (e, s) {
      _logError('loadStrip', e, s);
      // Do not cache a failure: the next attempt must reach the network.
      _stripLoadedAt = null;
      if (!isClosed) {
        emit(SponsoredStripState(
          ads: visibleStrip,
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

  // ------------------------------------------------------------- my own ads

  /// The signed-in user's announcements, newest first, in every status.
  ///
  /// Guests get an empty list rather than a query: they have no ads, and asking
  /// for `publisherPhone == ''` would be a billed read to learn that.
  ///
  /// [more] is what separates "show me this screen" from "I have scrolled to
  /// the bottom", and it is load-bearing. Without it, re-entering the screen
  /// with a full page already in memory advanced the cursor and fetched page
  /// *two* — so simply visiting the list repeatedly walked the collection and
  /// billed a page of reads each time, while the rows at the top never
  /// refreshed. Only an explicit [more] may advance; everything else serves
  /// what is already in hand or starts over with [reset].
  Future<void> loadMine({bool reset = false, bool more = false}) async {
    if (_loadingMine) {
      // Scroll spam may be dropped; an explicit refresh may not — returning
      // here made pull-to-refresh a silent no-op whenever a page fetch was in
      // flight. Same rule as ChatCubit.loadThreads and UsersCubit._inFlight.
      if (!reset) return;
      while (_mineLoad != null) {
        await _mineLoad!.future;
      }
    }
    if (phone.isEmpty) {
      if (!isClosed) {
        emit(SponsoredMineState(ads: const <SponsoredAd>[], completed: true));
      }
      return;
    }
    if (reset) {
      mine = <SponsoredAd>[];
      _mineCursor = null;
      mineCompleted = false;
      _mineFetched = false;
    }
    // Already have a fetched list, and this is not a request for the next
    // page: hand back what is in memory for free. `_mineFetched`, not
    // `mine.isNotEmpty` — see its note.
    if (!reset && (mineCompleted || !more) && _mineFetched) {
      if (!isClosed) {
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
      }
      return;
    }
    if (mineCompleted && _mineFetched) return;

    _loadingMine = true;
    final Completer<void> load = Completer<void>();
    _mineLoad = load;
    final int writes = _mineWrites;
    if (!isClosed && mine.isNotEmpty) {
      emit(SponsoredMineState(
        ads: mine,
        completed: mineCompleted,
        loadingMore: true,
      ));
    }
    try {
      final SponsoredAdsPage page = await _owner.fetchByPublisher(
        phone,
        startAfter: _mineCursor,
      );
      // A write of the publisher's own was made while this page was out: it answers with the list as it stood before it, so it is not applied; the list
      // is read again, after the write ([_mineAgain]).
      if (_mineWrites != writes) {
        _mineAgain = true;
        // The footer's spinner of a next page that did not land goes with it; the rows drawn are the ones held.
        if (!isClosed && mine.isNotEmpty) emit(SponsoredMineState(ads: mine, completed: mineCompleted));
        return;
      }
      // Deduplicated by id: an ad [publish] prepended locally comes back on
      // the first fetched page, and blind addAll listed it twice.
      final Set<String> known =
          mine.map((SponsoredAd ad) => ad.id).toSet();
      mine.addAll(
          page.ads.where((SponsoredAd ad) => known.add(ad.id)));
      // The page's own: an owner list's cursor is the next page's, and null at the end.
      _mineCursor = page.cursor;
      mineCompleted = page.exhausted;
      _mineFetched = true;
      if (!isClosed) {
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
      }
    } catch (e, s) {
      _logError('loadMine', e, s);
      if (!isClosed) {
        emit(SponsoredMineState(
          ads: mine,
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
  /// out, so the loop ends the moment the publisher stops writing.
  void _readMineAgainIfAsked() {
    if (_mineAgain && !isClosed) {
      _mineAgain = false;
      unawaited(readMineAgain());
    }
  }

  /// The most requests [readMineAgain] makes in one return: three pages of the publisher's list (150 rows).
  static const int mineAgainMaxPages = 3;

  /// «إعلاناتي» opened (pathwalk, 27 Nov 2026, the goods review's M4: after a moderator decided an ad, reopening the list showed the old state). ROOT CAUSE:
  /// the page read through [loadMine], which hands back what the cubit holds with NO time limit once it was read (`_mineFetched`), and the cubit lives for
  /// the whole app; the moderator's decision is taken elsewhere and reaches the page only by its push, heard by the page ON SCREEN, never by a list that was
  /// closed. Now what the cubit holds is drawn at once and the server is asked every time, quietly ([readMineAgain]); with nothing read yet, the first
  /// read, as ever.
  Future<void> openMine() async {
    if (!isClosed && phone.isNotEmpty && _mineFetched) {
      emit(SponsoredMineState(ads: mine, completed: mineCompleted));
    }
    await readMineAgain();
  }

  /// The publisher's own ads read again, quietly, when «إعلاناتي» is opened, shown again (a page above it popped) or a push is heard while it is on
  /// screen: the rows already walked are read again from the top, as many as the list holds up to [mineAgainMaxPages] requests, and swapped in when they
  /// land. The list stays drawn meanwhile (no skeleton), and the cursor goes on from the new last row. A failure keeps what was shown and says nothing.
  /// With nothing read yet it is the first read, [loadMine]'s. Never skipped for a read that is fresh: the point is that the server's state is not the
  /// cubit's.
  ///
  /// An answer is NOT swapped in when it was asked before something that changed what it says: a write of the publisher's own ([_mineWrites]), or another
  /// account. The write's is read again after it.
  Future<void> readMineAgain() async {
    // Nobody signed in has nothing to read, and the page is told so ([loadMine]).
    if (phone.isEmpty) return loadMine();
    if (_loadingMine) {
      // A push or a return heard while a read is out: that read may have been asked before what the signal is about (a moderator's decision), so it is read
      // once more when this one lands ([_mineAgain]; however many signals come, one read), never started on top of it.
      _mineAgain = true;
      return;
    }
    if (!_mineFetched) return loadMine();
    final String reader = phone;
    final int writes = _mineWrites;
    _loadingMine = true;
    // Held as any other read is, so a reset asked meanwhile (a pull, a stale switch) waits for it rather than starting on top of it.
    final Completer<void> load = Completer<void>();
    _mineLoad = load;
    try {
      final List<SponsoredAd> fresh = <SponsoredAd>[];
      final Set<String> known = <String>{};
      PageCursor? cursor;
      bool exhausted = false;
      int requests = 0;
      do {
        final SponsoredAdsPage page = await _owner.fetchByPublisher(reader, startAfter: cursor);
        requests++;
        fresh.addAll(page.ads.where((SponsoredAd ad) => known.add(ad.id)));
        cursor = page.cursor;
        exhausted = page.exhausted;
      } while (!exhausted && cursor != null && fresh.length < mine.length && requests < mineAgainMaxPages);
      if (isClosed) return;
      // Another account signed in while this was out: these rows are not its.
      if (phone != reader) return;
      // A write of the publisher's own was made while this was out: the answer is the list as it stood before it, so it is not swapped in; the read is
      // asked again, after the write ([_mineAgain]).
      if (_mineWrites != writes) {
        _mineAgain = true;
        return;
      }
      mine = fresh;
      _mineCursor = cursor;
      mineCompleted = exhausted;
      emit(SponsoredMineState(ads: mine, completed: mineCompleted));
    } catch (e, s) {
      _logError('readMineAgain', e, s);
    } finally {
      _loadingMine = false;
      _mineLoad = null;
      load.complete();
      _readMineAgainIfAsked();
    }
  }

  // -------------------------------------------------------------------- writes

  /// Publishes [ad]; the server tells the moderators it is waiting.
  ///
  /// Returns the new document id, or `null` when the write failed — the form
  /// needs to know, because closing the sheet on a failed publish is how a user
  /// ends up believing they have an ad they do not have.
  Future<String?> publish(SponsoredAd ad) async {
    try {
      final String id = await _writes.publish(ad);
      _mineWrites++;

      // Prepend locally rather than re-reading. The author's list has to show
      // the ad the moment the sheet closes, and paying for a page of reads to
      // learn what we just wrote is the kind of thing this codebase counts.
      // Unless a read asked after the server's commit has already brought it (the answer of this write can come after that read landed): the server's row
      // is the truer one, and the list holds each id once.
      if (!mine.any((SponsoredAd other) => other.id == id)) {
        mine.insert(
          0,
          SponsoredAd.fromJson(ad.toJson(), id: id)
            ..status = SponsoredAdStatus.pending,
        );
      }
      if (!isClosed) {
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
      }

      if (!isClosed) {
        emit(SponsoredActionSuccessState(
          operation: 'publish',
          message: 'تم إرسال إعلانك للمراجعة، وسيظهر بعد اعتماده',
        ));
      }
      return id;
    } catch (e, s) {
      _logError('publish', e, s);
      if (!isClosed) {
        emit(SponsoredActionFailureState(
          operation: 'publish',
          error: _describeError(e),
        ));
      }
      return null;
    }
  }

  /// Saves an edit to an existing ad and sends it back to review.
  ///
  /// Separate from [publish] because the document already exists, and separate
  /// from a plain field update because of what editing an *approved* ad would
  /// otherwise allow: publish something innocuous, wait for the badge, then
  /// rewrite the text in place and be unreviewed on the boards. Every edit
  /// that changed anything returns to [SponsoredAdStatus.pending], and the
  /// admins are told, exactly as they are for a first publish. One that
  /// changed nothing keeps its status on the API (0347), and the store says
  /// so: «إعلاناتي» keeps its row as it was, and the success's message is
  /// [unchangedEditText], which the form shows.
  Future<bool> resubmit(SponsoredAd ad) async {
    if (ad.id.isEmpty) return false;
    try {
      final bool sentBack = await _writes.updateContent(ad) == SponsoredAdStatus.pending;
      _mineWrites++;

      if (sentBack) {
        // Replace the copy in memory rather than mutating the caller's, so a
        // half-applied edit cannot leave the list showing new text under an old
        // status.
        final int index =
            mine.indexWhere((SponsoredAd other) => other.id == ad.id);
        if (index >= 0) mine[index] = ad;

        // It was approved a moment ago and is not any more, so whatever the strip
        // is holding is now wrong.
        _stripLoadedAt = null;
      }

      if (!isClosed) {
        if (sentBack) emit(SponsoredMineState(ads: mine, completed: mineCompleted));
        emit(SponsoredActionSuccessState(
          operation: 'resubmit',
          message: sentBack ? 'تم إرسال التعديل للمراجعة' : unchangedEditText,
        ));
      }
      return true;
    } catch (e, s) {
      _logError('resubmit', e, s);
      if (!isClosed) {
        emit(SponsoredActionFailureState(
          operation: 'resubmit',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  /// What the form says when an edit changed nothing, so the store kept the
  /// status it had — an approval or a refusal (R22-W13-1).
  static const String unchangedEditText = 'لم يتغيّر شيء في الإعلان، فبقي كما كان';

  /// The renewal's own lines, the site's word for word (webapp's myAdEngine.ts,
  /// agreed with the site lane 30 Oct 2026).
  static const String renewFailed = 'تعذر إعادة النشر، حاول مرة أخرى';
  static const String renewGone = 'لم يعد هذا الإعلان موجودًا';

  /// The renewal's refusals said in the API's words: the session's four and
  /// the 503. Any other — no connection, `internal`, a 400 — is [renewFailed].
  static const Set<String> _renewSaidAsTheApiSays = <String>{
    'unauthenticated', 'token_expired', 'token_invalid', 'session_revoked', 'unavailable',
  };

  /// Runs [ad] — approved, its run ended — again, for another review. `null`
  /// when it was sent, else the sentence that says why not.
  ///
  /// I12: the server sends it back to review switched on, with no run
  /// held — the new thirty days start at the approval (owner, 30 Oct 2026) —
  /// and the copy here is left as the server left the row. Nothing else is
  /// sent, so nothing else moves. Its refusals, by cause:
  /// - 409 `not_renewable`: renewed already, or its run not over — the ad
  ///   moved under the page, so the shared table's sentence, and the list is
  ///   read again (R22-W13-2a-1);
  /// - 404: withdrawn from another device — [renewGone], and the list is read
  ///   again;
  /// - the session's four and the 503 in the API's words; anything else,
  ///   [renewFailed].
  Future<String?> renew(SponsoredAd ad) async {
    if (ad.id.isEmpty) return renewFailed;
    try {
      await _writes.renew(ad.id);
    } on ApiException catch (e, s) {
      _logError('renew', e, s);
      if (e.code == 'not_found') {
        await loadMine(reset: true);
        return renewGone;
      }
      if (e.code == 'conflict' && e.reason == 'not_renewable') {
        await loadMine(reset: true);
        return apiMessage(e);
      }
      return _renewSaidAsTheApiSays.contains(e.code) ? apiMessage(e) : renewFailed;
    } catch (e, s) {
      _logError('renew', e, s);
      return renewFailed;
    }
    _mineWrites++;
    // As I12 left the row: in review, switched on, no run, no note — the page's copy and the list's.
    for (final SponsoredAd one in <SponsoredAd>[ad, ...mine.where((SponsoredAd m) => m.id == ad.id)]) {
      one
        ..status = SponsoredAdStatus.pending
        ..reviewNote = ''
        ..isActive = true
        ..expiresAt = '';
    }
    if (!isClosed) emit(SponsoredMineState(ads: mine, completed: mineCompleted));
    return null;
  }

  /// The author's pause switch. Does not touch [SponsoredAd.status]: pausing is
  /// not withdrawing from review, and resuming must not need a second approval.
  Future<bool> setActive({
    required SponsoredAd ad,
    required bool isActive,
  }) async {
    try {
      await _writes.setActive(id: ad.id, isActive: isActive);
      _mineWrites++;
      // Onto the row «إعلاناتي» holds under this id as well as onto the object the page passed, as the renewal below does: a read of the list may have replaced
      // every object of [mine] since the card was built from one, and this write's answer can come after that read landed.
      for (final SponsoredAd one in <SponsoredAd>[ad, ...mine.where((SponsoredAd m) => m.id == ad.id)]) {
        one.isActive = isActive;
      }
      _stripLoadedAt = null;
      if (!isClosed) {
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
        emit(SponsoredActionSuccessState(
          operation: 'setActive',
          message: isActive ? 'تم تشغيل الإعلان' : 'تم إيقاف الإعلان مؤقتًا',
        ));
      }
      return true;
    } catch (e, s) {
      _logError('setActive', e, s);
      // Its run ended while the page was open (I5's 422 `ad_run_ended`): «إعلاناتي» is read again,
      // so the card offers «إعادة النشر» in the switch's place, as the site's apiMyAdEngine does —
      // and only then the failure, which the page reads as the cubit's last state.
      if (e is ApiException && e.code == 'ad_run_ended') await loadMine(reset: true);
      if (!isClosed) {
        emit(SponsoredActionFailureState(
          operation: 'setActive',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  /// Removes an announcement: the publisher's own delete, I6. A moderator's
  /// takedown is the queue's (I11).
  Future<bool> deleteAd(SponsoredAd ad) async {
    try {
      await _writes.delete(ad.id);
      _mineWrites++;
      mine.removeWhere((SponsoredAd other) => other.id == ad.id);
      _stripRaw.removeWhere((SponsoredAd other) => other.id == ad.id);
      if (!isClosed) {
        emit(SponsoredStripState(ads: visibleStrip));
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
        emit(SponsoredActionSuccessState(
          operation: 'delete',
          message: 'تم حذف الإعلان',
        ));
      }
      return true;
    } catch (e, s) {
      _logError('deleteAd', e, s);
      if (!isClosed) {
        emit(SponsoredActionFailureState(
          operation: 'delete',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  /// One advert read whole — on tap of a strip card, which is not the whole
  /// advert (I1 carries no contact number and one photograph). `null` when the
  /// ad has gone since, or the read failed.
  Future<SponsoredAd?> loadById(String id) async {
    try {
      return await _reads.fetchById(id);
    } catch (e, s) {
      _logError('loadById', e, s);
      return null;
    }
  }

  /// The advert a notification names, in whatever state it is in — a pending one an
  /// admin was told of, a rejected or paused one its author was. I2 serves live adverts
  /// only, and would answer "gone" for each of those (the phone lane's reviewer, P27-1).
  /// So the author's own read first — every notice about an advert is to its author, or
  /// to an admin — then I2, for a live one (P-31). An admin's notice of one waiting opens
  /// nothing here; the queue is where it is decided. `null` when it has gone, is not
  /// readable by this account, or the read failed.
  Future<SponsoredAd?> loadNotified(String id) async => await mineDetail(id) ?? await loadById(id);

  static String _describeError(Object error) {
    if (error is ApiException) {
      // The server's refusal by its reason or its code (H4f-2), which `kApiMessages`
      // turns into the sentence the form shows.
      final Object? reason = error.extra['reason'];
      return reason is String ? reason : error.code;
    }
    return error.toString();
  }

  /// Whether the server says this advert is the signed-in viewer's (PRE-2, the owner's answer of
  /// 2 Nov 2026), for the page's contact bar: an API advert names no publisher, so the page's own
  /// test cannot tell. A guest asks nothing; any answer but a 200 — a 404, a refusal, no
  /// network — is "no", and the bar stays.
  /// Counts one opening of [ad]'s page (VIEW-COUNTS, the owner, 6 Nov 2026): I7, once per device,
  /// signed-in viewers only, the owner's own never (the server's answer) — see [countOpening].
  /// A counted view adds the one it made to the ad the page holds. Never throws.
  Future<void> registerAdView(SponsoredAd ad) => countOpening(
        counter: _views,
        target: ViewTarget.ad,
        id: ad.id,
        signedIn: phone.isNotEmpty,
        onCounted: () => ad.views++,
        onError: (Object e, StackTrace s) => _logError('registerAdView', e, s),
      );

  Future<bool> ownsOnServer(String id) async {
    if (phone.isEmpty) return false;
    try {
      return await _ownAdvert.ad(id);
    } catch (e, s) {
      _logError('ownsOnServer', e, s);
      return false;
    }
  }

  /// One of mine, whole, for the edit form (H4f-2): each photograph's upload, which the card
  /// in «إعلاناتي» does not carry. Null when it could not be read — the caller opens what it
  /// has.
  Future<SponsoredAd?> mineDetail(String id) async {
    try {
      return await _owner.fetchMineDetail(id, phone: phone);
    } catch (e, s) {
      _logError('mineDetail', e, s);
      return null;
    }
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('SponsoredCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  @override
  Future<void> close() {
    // `BlockedUsers` is an app-lifetime singleton: a listener left attached
    // here would keep this cubit alive and fire into it after close.
    if (_watchingBlocks) {
      BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
      _watchingBlocks = false;
    }
    return super.close();
  }
}
