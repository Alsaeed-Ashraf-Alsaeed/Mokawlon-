// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/api_messages.dart' show apiMessage;
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Owns الإعلانات الممولة: the home strip, the author's own list, and the
/// admin review queue.
///
/// Three lists, three cursors, one collection. They are kept apart for the
/// reason `UsersFirestore` grew per-query-shape cursors in the first place: the
/// strip and the panel are alive at the same time and walk the same documents
/// at different speeds, and a shared position has each of them skipping the
/// other's pages — every skip a billed read, every duplicate a row rendered
/// twice.
///
/// Nothing here polls. The strip is fetched once per [cacheTtl] and on an
/// explicit pull-to-refresh, which is the rule the home feed already follows
/// after a background timer there turned out to cost several hundred reads an
/// hour per install.
class SponsoredCubit extends Cubit<SponsoredStates> {
  SponsoredCubit({
    SponsoredAdsFirestore? adsFirestore,
    NotificationsFirestore? notificationsFirestore,
    this.adsWrites,
    this.adsOwner,
  })  : _ads = adsFirestore ?? SponsoredAdsFirestore(),
        _notifications = notificationsFirestore ?? NotificationsFirestore(),
        super(SponsoredInitialState());

  final SponsoredAdsFirestore _ads;

  /// Used for the two fan-outs this feature owns: telling the admins an ad is
  /// waiting, and telling an author what was decided. Held directly rather than
  /// reached through `NotificationsCubit`, which is how `UsersCubit`,
  /// `ProjectPlanCubit` and `AuthCubit` all send their events.
  final NotificationsFirestore _notifications;

  /// A publisher's publish and edit (H4f-2), and «إعلاناتي» with one of mine whole: the
  /// API when the build names one, else the same Firestore — chosen once, on first use,
  /// because tests inject after construction. Null here means "not injected".
  SponsoredAdsWrites? adsWrites;
  SponsoredAdsOwnerReads? adsOwner;
  SponsoredAdsWrites? _writesChosen;
  SponsoredAdsOwnerReads? _ownerChosen;
  SponsoredAdsWrites get _writes =>
      _writesChosen ??= adsWrites ?? (ApiConfig.enabled ? SponsoredAdsWritesApi.fromEnvironment() : _ads);
  SponsoredAdsOwnerReads get _owner =>
      _ownerChosen ??= adsOwner ?? (ApiConfig.enabled ? SponsoredAdsOwnerApi.fromEnvironment() : _ads);

  /// The public strip and one advert (P-27): the API's I1 and I2 when the build names one, else
  /// the same Firestore — chosen as the two above are. The admin queue still reads [_ads].
  SponsoredAdsReads? adsReads;
  SponsoredAdsReads? _readsChosen;
  SponsoredAdsReads get _reads =>
      _readsChosen ??= adsReads ?? (ApiConfig.enabled ? SponsoredAdsApi.fromEnvironment() : _ads);

  /// Whether an advert is the viewer's own ([ownsOnServer]): the API when the build names one, else
  /// none — a Firestore advert names its publisher, and the page reads that. Chosen as the three
  /// above are; null here means "not injected".
  OwnAdvertCheck? ownAdvert;
  OwnAdvertCheck? get _ownAdvert => ownAdvert ?? (ApiConfig.enabled ? (_ownAdvertBuilt ??= OwnAdvertCheck.fromEnvironment()) : null);
  OwnAdvertCheck? _ownAdvertBuilt;

  /// Whether a strip card is the whole advert, or the page must be read first ([SponsoredAdsReads]).
  bool get cardsAreWhole => _reads.cardsAreWhole;

  /// The stores above, chosen, by the field a test hands one in through — for the
  /// tests that pin each choice in each build (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores =>
      <String, Object>{
        'adsWrites': _writes, 'adsOwner': _owner, 'adsReads': _reads,
        // None on a Firestore build, whose advert names its publisher.
        if (_ownAdvert case final OwnAdvertCheck check) 'ownAdvert': check,
      };

  /// How long a loaded strip is reused before it is re-read.
  ///
  /// The strip is fetched on every cold start of the home screen and is paid
  /// for by every user on every launch, so this TTL is the difference between
  /// one page of reads per session and one per tab switch. Five minutes matches
  /// the window `UsersCubit` uses for the feeds beneath it.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// Phone of the signed-in user, or `''` for a guest.
  ///
  /// Deliberately not `late`: guests never sign in, and a `late` field would
  /// turn every guest-triggered call into a `LateInitializationError` — the
  /// same trap `UsersFirestore.phone` documents.
  String phone = '';

  /// The strip exactly as the server returned it, **unfiltered**.
  ///
  /// Blocking somebody has to clear their ad off the home screen immediately,
  /// and that is a purely local change with no new snapshot to recompute from.
  /// Holding the raw page means the visible list can be re-derived against the
  /// new block list for free, which is why `NotificationsCubit` keeps its
  /// unread snapshot the same way.
  List<SponsoredAd> _stripRaw = <SponsoredAd>[];

  List<SponsoredAd> mine = <SponsoredAd>[];
  List<SponsoredAd> adminAds = <SponsoredAd>[];

  /// Whether the admin queue has been fetched for the current filter. See
  /// `PropertiesCubit._adminFetched`: keyed on `adminAds.isNotEmpty`, an
  /// empty queue re-queried on every open of the panel.
  bool _adminFetched = false;

  SponsoredAdFilter adminFilter = SponsoredAdFilter.pending;

  PageCursor? _mineCursor;
  PageCursor? _adminCursor;

  bool mineCompleted = false;
  bool adminCompleted = false;

  /// The owner's list came back full from a read that takes a limit and no cursor (the page's
  /// `truncated`): its footer draws no «لا توجد … أخرى», since rows may exist past it.
  bool mineTruncated = false;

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
  bool _loadingAdmin = false;
  Completer<void>? _mineLoad;

  bool _watchingBlocks = false;

  /// Whether the signed-in user administers announcements.
  ///
  /// Reads `Moderators` rather than a list of its own, so revoking an admin is
  /// one edit. See that class for how much this is worth under each ruleset —
  /// under the deployed `firestore.rules` it only decides whether the app draws
  /// the panel; under `firestore.rules.next` the write itself is refused.
  bool get isAdmin => Moderators.canModerate(phone.isEmpty ? null : phone);

  /// Whether an advert left without a contact number is called at the
  /// publisher's own: the store's to say ([SponsoredAdsWrites]), for the form.
  bool get showsAccountPhoneWithoutContact => _writes.showsAccountPhoneWithoutContact;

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
      BlockedUsers.instance.addListener(_onBlocksChanged);
      BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
      _watchingBlocks = true;
    }
  }

  /// Re-derives the strip from the page already in hand. Costs nothing. On an API build the cards
  /// carry no publisher's phone, so this hides nothing there ([_onServerListChanged] does instead).
  void _onBlocksChanged() {
    if (isClosed) return;
    if (_stripLoadedAt == null) return;
    emit(SponsoredStripState(ads: visibleStrip));
  }

  /// The strip read again when the server's block list moves (BlockedUsers.serverListChanged, on
  /// an API build only): I1 leaves out a blocked publisher's adverts for a caller who signs the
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

  /// What the home strip should draw right now.
  ///
  /// The single definition of what belongs on the home screen: approved by an
  /// admin, running as far as its author is concerned, inside its window, and
  /// not published by somebody this user has blocked. Derived rather than
  /// stored so a block or an expiry takes effect without another read.
  ///
  /// Capped at [SponsoredAdsFirestore.stripSize] *after* the liveness filter:
  /// the fetch reads a few extra rows precisely so that expired or paused ads
  /// among the newest do not shrink what the carousel shows.
  List<SponsoredAd> get visibleStrip {
    final List<SponsoredAd> live = _stripRaw
        .where((SponsoredAd ad) =>
            ad.isLive && !BlockedUsers.instance.contains(ad.publisherPhone))
        .toList();
    return live.length > SponsoredAdsFirestore.stripSize
        ? live.sublist(0, SponsoredAdsFirestore.stripSize)
        : live;
  }

  // ---------------------------------------------------------------- the strip

  /// Loads the ads that sit above the home feed.
  ///
  /// Cheap by construction: one read ([SponsoredAdsReads.fetchStrip] — a
  /// Firestore page, or I1), at most once per [cacheTtl] unless [reset] forces
  /// it. There is no "load more" — the strip is a carousel of the newest
  /// handful, and somebody who wants the rest opens the full list.
  Future<void> loadStrip({bool reset = false}) async {
    if (_loadingStrip) return;
    if (!reset && _stripIsFresh) {
      if (!isClosed) emit(SponsoredStripState(ads: visibleStrip));
      return;
    }

    _loadingStrip = true;
    if (!isClosed && _stripLoadedAt == null) {
      emit(SponsoredStripState(ads: const <SponsoredAd>[], loading: true));
    }
    try {
      // On Firestore, expiry and the pause switch cannot be part of the query
      // (the range slot is taken by the `date` ordering — see
      // [SponsoredAdsFirestore.fetchPage]), so they are filtered client-side
      // in [visibleStrip]. Reading exactly [stripSize] documents therefore
      // starved the strip: the six NEWEST approved ads can all be expired or
      // paused while older, live ones — a renewed ad keeps its original
      // `date` by design — sit just past the limit, and the strip rendered
      // nothing. Its fetchStrip reads a page for the headroom; `visibleStrip`
      // still shows at most [stripSize]. I1 answers only what is live.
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
      // Deduplicated by id: an ad [publish] prepended locally comes back on
      // the first fetched page, and blind addAll listed it twice.
      final Set<String> known =
          mine.map((SponsoredAd ad) => ad.id).toSet();
      mine.addAll(
          page.ads.where((SponsoredAd ad) => known.add(ad.id)));
      _mineCursor = page.cursor ?? _mineCursor;
      mineCompleted = page.exhausted;
      mineTruncated = page.truncated;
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
    }
  }

  // ----------------------------------------------------------- the admin queue

  /// One page of the admin panel, for [filter].
  ///
  /// Changing the filter restarts the walk, because the two queries return
  /// different documents and carrying a cursor between them would start the new
  /// list partway down a collection it has never read.
  /// [more] advances the cursor; without it this serves the page already in
  /// hand. Same reasoning as [loadMine] — re-opening the panel must not walk
  /// the collection.
  Future<void> loadAdmin({
    SponsoredAdFilter? filter,
    bool reset = false,
    bool more = false,
  }) async {
    if (_loadingAdmin) return;
    if (!isAdmin) {
      if (!isClosed) {
        emit(SponsoredAdminState(
          ads: const <SponsoredAd>[],
          filter: adminFilter,
          completed: true,
        ));
      }
      return;
    }

    final bool filterChanged = filter != null && filter != adminFilter;
    if (filter != null) adminFilter = filter;
    if (reset || filterChanged) {
      adminAds = <SponsoredAd>[];
      _adminCursor = null;
      adminCompleted = false;
      _adminFetched = false;
    }
    if (!reset && !filterChanged && (adminCompleted || !more) && _adminFetched) {
      if (!isClosed) {
        emit(SponsoredAdminState(
          ads: adminAds,
          filter: adminFilter,
          completed: adminCompleted,
        ));
      }
      return;
    }
    if (adminCompleted && _adminFetched) return;

    _loadingAdmin = true;
    if (!isClosed && adminAds.isNotEmpty) {
      emit(SponsoredAdminState(
        ads: adminAds,
        filter: adminFilter,
        completed: adminCompleted,
        loadingMore: true,
      ));
    }
    try {
      final SponsoredAdsPage page = await _ads.fetchPage(
        status: _statusForFilter(adminFilter),
        startAfter: _adminCursor,
      );
      adminAds.addAll(page.ads);
      _adminCursor = page.cursor ?? _adminCursor;
      adminCompleted = page.exhausted;
      if (!isClosed) {
        emit(SponsoredAdminState(
          ads: adminAds,
          filter: adminFilter,
          completed: adminCompleted,
        ));
      }
    } catch (e, s) {
      _logError('loadAdmin', e, s);
      if (!isClosed) {
        emit(SponsoredAdminState(
          ads: adminAds,
          filter: adminFilter,
          completed: true,
          error: _describeError(e),
        ));
      }
    } finally {
      _loadingAdmin = false;
    }
  }

  /// The status a filter is asking the query for, or `null` for "every status"
  /// — which is what [SponsoredAdFilter.all] means and what
  /// [SponsoredAdsFirestore.fetchPage] takes as "do not narrow".
  ///
  /// Nullable rather than defaulting, deliberately. Folding `all` in beside
  /// `pending` on one `case` compiles and reads fine, and silently narrows the
  /// admin's audit view to exactly the queue they opened `all` to look past —
  /// a wrong answer with no error behind it. A total function over the enum
  /// keeps a filter added later from picking one up by accident: the switch
  /// fails to compile until it is placed.
  static SponsoredAdStatus? _statusForFilter(SponsoredAdFilter filter) {
    switch (filter) {
      case SponsoredAdFilter.all:
        return null;
      case SponsoredAdFilter.pending:
        return SponsoredAdStatus.pending;
      case SponsoredAdFilter.approved:
        return SponsoredAdStatus.approved;
      case SponsoredAdFilter.rejected:
        return SponsoredAdStatus.rejected;
    }
  }

  // -------------------------------------------------------------------- writes

  /// Publishes [ad] and tells the admins it is waiting.
  ///
  /// Returns the new document id, or `null` when the write failed — the form
  /// needs to know, because closing the sheet on a failed publish is how a user
  /// ends up believing they have an ad they do not have.
  ///
  /// The admin fan-out is deliberately **not** awaited into the result: an ad
  /// that saved but failed to notify anybody is still an ad, and it will be
  /// found in the queue the next time an admin opens the panel. Failing the
  /// publish over it would be worse in every case.
  Future<String?> publish(SponsoredAd ad) async {
    try {
      final String id = await _writes.publish(ad);

      // Prepend locally rather than re-reading. The author's list has to show
      // the ad the moment the sheet closes, and paying for a page of reads to
      // learn what we just wrote is the kind of thing this codebase counts.
      mine.insert(
        0,
        SponsoredAd.fromJson(ad.toJson(), id: id)
          ..status = SponsoredAdStatus.pending,
      );
      if (!isClosed) {
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
      }

      if (!_writes.moderatorsAreTold) unawaited(_notifyAdmins(id, ad));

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
  /// rewrite the text in place and be unreviewed on the home screen. Every edit
  /// that changed anything returns to [SponsoredAdStatus.pending], and the
  /// admins are told, exactly as they are for a first publish. One that
  /// changed nothing keeps its status on the API (0347), and the store says
  /// so: «إعلاناتي» keeps its row as it was, and the success's message is
  /// [unchangedEditText], which the form shows.
  Future<bool> resubmit(SponsoredAd ad) async {
    if (ad.id.isEmpty) return false;
    try {
      final bool sentBack = await _writes.updateContent(ad) == SponsoredAdStatus.pending;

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

        if (!_writes.moderatorsAreTold) unawaited(_notifyAdmins(ad.id, ad));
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
  /// Where the store has the door ([SponsoredAdsWrites.renewsByDoor], the
  /// API's I12): the server sends it back to review switched on, with no run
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
  ///
  /// On Firestore, which has no door, the edit the page always sent: the ad
  /// unchanged but switched on, with a fresh expiry, through [resubmit] — the
  /// same return to pending and the same note to the admins.
  Future<String?> renew(SponsoredAd ad) async {
    if (ad.id.isEmpty) return renewFailed;
    if (!_writes.renewsByDoor) return await resubmit(_renewedByEdit(ad)) ? null : renewFailed;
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

  /// Firestore's renewal: [ad] as it is, for the edit [resubmit] sends.
  static SponsoredAd _renewedByEdit(SponsoredAd ad) => SponsoredAd(
        id: ad.id,
        title: ad.title,
        details: ad.details,
        publisherPhone: ad.publisherPhone,
        publisherName: ad.publisherName,
        // The original publication date is kept, exactly as an edit keeps it:
        // renewing must not jump the queue the strip orders by.
        date: ad.date,
        kind: ad.kind,
        publisherImageUrl: ad.publisherImageUrl,
        contactPhone: ad.contactPhone,
        location: ad.location,
        price: ad.price,
        services: ad.services,
        images: ad.images,
        // A renewal is a request to run again, so a pause left over from the
        // previous run must not carry into the new one.
        isActive: true,
        views: ad.views,
        expiresAt: DateTime.now()
            .add(const Duration(days: kSponsoredAdDurationDays))
            .toString(),
      );

  /// Never throws, and never fails a publish. See [publish].
  Future<void> _notifyAdmins(String id, SponsoredAd ad) async {
    try {
      await _notifications.createEventForMany(
        recipients: Moderators.phones,
        event: NotificationEvents.sponsoredAdSubmitted(
          adId: id,
          title: ad.title,
          publisherName: ad.publisherName,
          publisherPhone: ad.publisherPhone,
        ),
        // An admin publishing their own ad does not need telling about it.
        excludePhone: ad.publisherPhone,
      );
    } catch (e, s) {
      _logError('_notifyAdmins', e, s);
    }
  }

  /// Records an admin's decision on [ad] and tells its author.
  ///
  /// Refuses outright when the caller is not an admin. That check is a
  /// convenience, not the boundary — `firestore.rules.next` is what actually
  /// refuses the write — but it keeps a mis-wired screen from firing a request
  /// that will be denied, and from writing a notification about a decision that
  /// never landed.
  Future<bool> decide({
    required SponsoredAd ad,
    required SponsoredAdStatus status,
    String note = '',
  }) async {
    if (!isAdmin) {
      if (!isClosed) {
        emit(SponsoredActionFailureState(
          operation: 'decide',
          error: 'not-admin',
        ));
      }
      return false;
    }
    try {
      await _ads.decide(
        id: ad.id,
        status: status,
        adminPhone: phone,
        note: note,
      );

      // Mirror the decision onto every copy in memory, so the panel, the strip
      // and the author's list agree without another read.
      ad.status = status;
      ad.reviewNote = status == SponsoredAdStatus.rejected ? note.trim() : '';
      ad.reviewedAt = DateTime.now().toString();
      ad.reviewedBy = phone;
      _applyFilterToAdminList();

      // An approval puts a new ad on the home screen; a rejection takes one
      // off. Either way the cached strip is now wrong, and the cheapest honest
      // answer is to let the next visit re-read it.
      _stripLoadedAt = null;

      unawaited(_notifyAuthor(ad, status, note));

      if (!isClosed) {
        emit(SponsoredAdminState(
          ads: adminAds,
          filter: adminFilter,
          completed: adminCompleted,
        ));
        emit(SponsoredActionSuccessState(
          operation: 'decide',
          message: status == SponsoredAdStatus.approved
              ? 'تم اعتماد الإعلان ونشره'
              : 'تم رفض الإعلان',
        ));
      }
      return true;
    } catch (e, s) {
      _logError('decide', e, s);
      if (!isClosed) {
        emit(SponsoredActionFailureState(
          operation: 'decide',
          error: _describeError(e),
        ));
      }
      return false;
    }
  }

  Future<void> _notifyAuthor(
    SponsoredAd ad,
    SponsoredAdStatus status,
    String note,
  ) async {
    // An admin deciding on their own ad already knows.
    if (ad.publisherPhone.isEmpty || ad.publisherPhone == phone) return;
    try {
      await _notifications.createEvent(
        recipientPhone: ad.publisherPhone,
        event: status == SponsoredAdStatus.approved
            ? NotificationEvents.sponsoredAdApproved(
                adId: ad.id,
                title: ad.title,
              )
            : NotificationEvents.sponsoredAdRejected(
                adId: ad.id,
                title: ad.title,
                reason: note,
              ),
      );
    } catch (e, s) {
      _logError('_notifyAuthor', e, s);
    }
  }

  /// Drops rows that no longer match the admin's current filter.
  ///
  /// Approving from the "قيد المراجعة" tab has to make the row leave, or the
  /// admin cannot tell what they have already dealt with — which is the only
  /// thing a review queue is for.
  void _applyFilterToAdminList() {
    adminAds = adminAds
        .where((SponsoredAd ad) => adminFilter.matches(ad.status))
        .toList();
  }

  /// The author's pause switch. Does not touch [SponsoredAd.status]: pausing is
  /// not withdrawing from review, and resuming must not need a second approval.
  Future<bool> setActive({
    required SponsoredAd ad,
    required bool isActive,
  }) async {
    try {
      await _writes.setActive(id: ad.id, isActive: isActive);
      ad.isActive = isActive;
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

  /// Removes an announcement. The author's own delete and an admin's takedown
  /// both land here, and since H4h-1 they part: the publisher's goes through
  /// the writes — I6 on the API — and [asModerator] stays on Firestore, where
  /// the moderator's queue is read and decided on every build. I6 is the
  /// publisher's alone, and it takes the API's ids, which the queue's rows are not.
  Future<bool> deleteAd(SponsoredAd ad, {bool asModerator = false}) async {
    try {
      if (asModerator) {
        await _ads.delete(ad.id);
      } else {
        await _writes.delete(ad.id);
      }
      mine.removeWhere((SponsoredAd other) => other.id == ad.id);
      adminAds.removeWhere((SponsoredAd other) => other.id == ad.id);
      _stripRaw.removeWhere((SponsoredAd other) => other.id == ad.id);
      if (!isClosed) {
        emit(SponsoredStripState(ads: visibleStrip));
        emit(SponsoredMineState(ads: mine, completed: mineCompleted));
        emit(SponsoredAdminState(
          ads: adminAds,
          filter: adminFilter,
          completed: adminCompleted,
        ));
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

  /// Counts one opening of [ad]'s detail page, once per device, ever.
  ///
  /// Byte for byte the shape of `UsersCubit.registerAskedServiceView`: the
  /// preferences flag is set only *after* the write lands, so a failure is
  /// retried on the next visit rather than silently swallowing the view; the
  /// author's own opening does not count; and guests do not count, because
  /// there is no per-account key to deduplicate them by and one guest refreshing
  /// would otherwise be able to inflate the number without limit.
  Future<void> registerAdView(SponsoredAd ad) async {
    if (phone.isEmpty || ad.id.isEmpty) return;
    if (ad.publisherPhone == phone) return;

    final String key = 'adViewed|${ad.id}';
    try {
      // The new backend has no view counter for an advert yet: nothing is sent, and the device
      // marks nothing counted, so a later build that counts starts clean. Inside the try: this
      // runs unawaited from the page's first frame and must never throw.
      if (!_reads.countsViews) return;
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(key) == true) return;

      await _ads.incrementViews(ad.id);

      await prefs.setBool(key, true);
      ad.views++;
    } catch (e, s) {
      _logError('registerAdView', e, s);
    }
  }

  /// One advert read whole — on tap of a strip card that is not the whole advert
  /// ([cardsAreWhole]). `null` when the ad has gone since, or the read failed.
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
  /// A Firestore row's id is a Firestore document's, read as it is. An API row's (K1,
  /// P-30) is the API's: the author's own read first — every notice about an advert is
  /// to its author, or to an admin — then I2, for a live one (P-31). An admin's notice of
  /// one waiting still opens nothing on an API build, until the admin port. `null` when
  /// it has gone, is not readable by this account, or the read failed.
  Future<SponsoredAd?> loadNotified(String id) async {
    if (isApiId(id)) return await mineDetail(id) ?? await loadById(id);
    try {
      return await _ads.fetchById(id);
    } catch (e, s) {
      _logError('loadNotified', e, s);
      return null;
    }
  }

  static String _describeError(Object error) {
    // Firestore's code in a namespace of its own: the API answers some of the same words
    // (`unavailable`), and a page that words a failure has to know whose it is (R22-P45-3).
    if (error is FirebaseException) return 'firestore-${error.code}';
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
  /// test cannot tell. A guest, or a build with no check, asks nothing; any answer but a 200 — a
  /// 404, a refusal, no network — is "no", and the bar stays.
  Future<bool> ownsOnServer(String id) async {
    final OwnAdvertCheck? check = _ownAdvert;
    if (check == null || phone.isEmpty) return false;
    try {
      return await check.ad(id);
    } catch (e, s) {
      _logError('ownsOnServer', e, s);
      return false;
    }
  }

  /// One of mine, whole, for the edit form (H4f-2): on the API each photograph's upload,
  /// which the card in «إعلاناتي» does not carry; on Firestore the document. Null when it
  /// could not be read — the caller opens what it has.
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
      BlockedUsers.instance.removeListener(_onBlocksChanged);
      BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
      _watchingBlocks = false;
    }
    return super.close();
  }
}
