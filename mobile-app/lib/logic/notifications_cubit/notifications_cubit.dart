// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/lead_notices.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/notices_moved.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';

/// Owns the in-app notification inbox: one paginated list, one capped unread
/// badge, and the writes that mutate them.
///
/// Nothing here polls, and the single stream subscription it opens is cancelled
/// in [close]. The badge is K2, asked when the inbox starts and again after
/// something here could have moved it ([NotificationsInbox.recount]).
class NotificationsCubit extends Cubit<NotificationsStates> {
  NotificationsCubit({
    this.inbox,
    this.leads,
  }) : super(NotificationsInitialState());

  /// The user's own inbox — its pages, its badge, its rows marked read and
  /// deleted (P-30): the API's K1, K2, K4, K5 and K6, built once, on first use,
  /// as the other cubits' stores are. Null here means "not injected". Nothing
  /// here writes into anybody else's inbox: every door tells its people itself.
  final NotificationsInbox? inbox;
  NotificationsInbox? _inboxChosen;
  NotificationsInbox get _inbox => _inboxChosen ??= inbox ?? NotificationsApi.fromEnvironment();

  /// The stores, chosen — for the tests that pin each choice (as
  /// `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'inbox': _inbox, 'leads': _leads};

  /// Where a contact tells a contractor (P-34): the API's C9, built as [inbox]
  /// is. Null here means "not injected".
  final LeadNotices? leads;
  LeadNotices? _leadsChosen;
  LeadNotices get _leads => _leadsChosen ??= leads ?? LeadNoticesApi.fromEnvironment();

  /// How long a loaded first page is reused before it is re-read.
  ///
  /// Re-entering the inbox is a common gesture; without this, every entry cost
  /// another [NotificationsInbox.pageSize] reads. New arrivals do not have
  /// to wait for the TTL: a K2 that counts more than the last drops the cache
  /// ([_onUnreadSnapshot]); the badge has no rows to fold in. A push that
  /// lands while the app is open, or is tapped,
  /// asks again ([heardOfArrival]); on a device that takes no pushes, arrivals
  /// wait for the next ask, until the stream (K3) is read.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// Phone number of the signed-in user, or `''` for a guest.
  ///
  /// Deliberately not `late`: guests never sign in, so a `late` field would turn
  /// every guest-triggered call into a `LateInitializationError`.
  String phone = '';

  List<NotificationModel> notifications = <NotificationModel>[];

  /// Unread total, saturating at [NotificationsInbox.unreadBadgeCap].
  int unreadCount = 0;

  /// `true` when the true total may exceed [unreadCount].
  bool unreadCapped = false;

  bool completed = false;

  StreamSubscription<UnreadSnapshot>? _unreadSubscription;

  /// The server read a notice of this person's (a deal's question, answered or taken back): asked again as a push heard is.
  StreamSubscription<void>? _movedSubscription;
  PageCursor? _cursor;
  DateTime? _firstPageLoadedAt;

  /// The last badge snapshot, kept **unfiltered**.
  ///
  /// Blocking somebody has to update the badge straight away, and that is a
  /// purely local change — the server sends nothing, so there is no new
  /// snapshot to recompute from. Holding the raw one means the badge can be
  /// re-derived against the new block list without paying for another read.
  UnreadSnapshot _lastUnread = UnreadSnapshot.none;

  /// Whether [_onFilterChanged] is attached to [NotificationPrefs] and
  /// [_onServerListChanged] to the server's block list.
  ///
  /// Muting once fed the filter ([_visible]) and changed locally, with no server
  /// answer to recompute from, so it had to be listened to. Since 30 Nov 2026
  /// nothing is muted and [NotificationPrefs] never notifies, so that listener
  /// never fires; it stays so a rule put back later is heard.
  bool _watchingFilters = false;

  /// Guards against the same page being requested twice concurrently - scroll
  /// listeners fire repeatedly while a fetch is still in flight.
  bool _loadingFirstPage = false;
  bool _loadingMore = false;

  /// The first page read again when the one out lands: the server's block list
  /// moved while it was being read ([_onServerListChanged]).
  bool _readAgain = false;

  /// Bumped by [stop]: a page that answers after the account it was read for
  /// has gone is not put on the next one's list.
  int _generation = 0;

  /// Bumped each time the first page is read from the server: a next page out
  /// when it is, asked of the list that read replaces — and perhaps before the
  /// server took a block (the phone lane's reviewer, P30-1) — is dropped rather
  /// than added to the fresh list. The next scroll asks again, from its cursor.
  int _firstReads = 0;

  bool get hasLoadedOnce => _firstPageLoadedAt != null;

  /// Whether "تحديد الكل كمقروء" has anything to do.
  ///
  /// Two sources, and both are needed. [unreadCount] comes from the badge
  /// listener, which is authoritative but arrives asynchronously — it is still
  /// `0` in the window between [start] and the stream's first snapshot. The
  /// loaded list covers that window, and also covers an inbox with more than
  /// [NotificationsInbox.unreadBadgeCap] unread entries.
  ///
  /// Exposed rather than re-derived at each call site: the action's enabled
  /// state, the tap handler's guard and [markAllAsRead]'s own early return all
  /// have to agree, and they did not. The button enabled itself on both
  /// sources while the tap handler checked only [unreadCount], so during that
  /// window the control looked live, did nothing when pressed, and showed no
  /// toast to say why.
  bool get hasUnread =>
      unreadCount > 0 || notifications.any((NotificationModel n) => !n.read);

  bool get _isFresh {
    final DateTime? loadedAt = _firstPageLoadedAt;
    return loadedAt != null && DateTime.now().difference(loadedAt) < cacheTtl;
  }

  /// Binds the cubit to a signed-in user and starts the badge listener.
  ///
  /// Idempotent: calling it again with the same phone (every `initState` of the
  /// shell, for instance) does not open a second listener. Guests are ignored.
  void start(String phone) {
    if (phone.isEmpty) return;
    if (this.phone == phone && _unreadSubscription != null) return;

    stop();
    this.phone = phone;

    // A mute was local, so the inbox reacted to it directly (nothing is muted since 30 Nov 2026, so [NotificationPrefs] never notifies);
    // a block is the server's, and moves the list it answers ([_onServerListChanged]).
    if (!_watchingFilters) {
      NotificationPrefs.instance.addListener(_onFilterChanged);
      BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
      // The place on the moderators' list decided whether the bell was told `system` is muted ([_tellMuted]), and the profile that
      // says so can load after this started. Nothing is told as muted since 30 Nov 2026, so a change here asks nothing.
      ModeratorSession.instance.listedChanges.addListener(_onListedChanged);
      _watchingFilters = true;
    }

    // A deal that stopped being proposed read its question's notice on the server (0520); the answer given here and a deal heard to
    // move say so (NoticesMoved), and the list held and the bell are read again, as on a push (owner, 25 Nov 2026, F59).
    unawaited(_movedSubscription?.cancel());
    _movedSubscription = NoticesMoved.stream.listen((void _) => heardOfArrival());

    // Before the first ask, which the subscription makes.
    _tellMuted(ask: false);
    _unreadSubscription = _inbox
        .watchUnreadCount(phone)
        .listen(_onUnreadSnapshot, onError: (Object error, StackTrace stack) {
      _logError('watchUnreadCount', error, stack);
      // A badge that cannot be counted is reported, never silently zeroed.
      _safeEmit(NotificationsActionFailureState(
        operation: 'watchUnreadCount',
        error: _describeError(error),
      ));
    });
  }

  /// Cancels the listener and drops every cached document (sign-out, account
  /// switch). Safe to call when nothing is running.
  void stop() {
    _unreadSubscription?.cancel();
    _unreadSubscription = null;
    unawaited(_movedSubscription?.cancel());
    _movedSubscription = null;
    phone = '';
    notifications = <NotificationModel>[];
    unreadCount = 0;
    unreadCapped = false;
    completed = false;
    _cursor = null;
    _firstPageLoadedAt = null;
    _lastUnread = UnreadSnapshot.none;
    _pendingDismissals.clear();
    _markedRead.clear();
    _loadingFirstPage = false;
    _loadingMore = false;
    _readAgain = false;
    _generation++;
  }

  /// Drops nothing: NOTHING IS MUTED NOW (the owner, 30 Nov 2026), so [NotificationPrefs.allows] is true for every type and every
  /// place, whatever an older build stored. It stays as the one place a rule would be put back. (Before then it dropped the entries of
  /// a muted type, except a moderators' doorbell: the row went and the delivery did not.) A blocked actor's are the server's to
  /// leave out (K1, 0337).
  ///
  /// Filtered here rather than in the store: the query layer must keep
  /// deciding `completed` from what the server returned, or an inbox page that
  /// was entirely filtered out would read as the end of the list.
  static List<NotificationModel> _visible(List<NotificationModel> items) {
    return items
        .where((NotificationModel n) =>
            NotificationPrefs.instance.allows(n.type, opens: n.targetType))
        .toList();
  }

  void _onUnreadSnapshot(UnreadSnapshot snapshot) {
    // A count with no rows behind it (K2) that went up means rows came that the
    // loaded list does not hold: the next visit reads the first page again
    // rather than serving it from the cache.
    if (!snapshot.itemized && snapshot.count > _lastUnread.count) {
      _firstPageLoadedAt = null;
    }
    _lastUnread = snapshot;
    final List<NotificationModel> unread = _applyUnread();

    // The unread documents were already billed by the badge listener, so fold
    // them into the list rather than spending a page read to discover the same
    // arrivals. Only meaningful once the inbox itself has been opened; before
    // that there is no list to keep in sync.
    if (!hasLoadedOnce || unread.isEmpty) return;
    if (_mergeAll(unread)) _emitLoaded();
  }

  /// Recomputes the badge from [_lastUnread] against the current block list,
  /// emits it, and returns the visible unread entries.
  ///
  /// The badge is counted **after** filtering, or blocking somebody would leave
  /// a number on the bell that nothing in the list accounts for.
  List<NotificationModel> _applyUnread() {
    final List<NotificationModel> unread = _visible(_lastUnread.unread);
    if (_lastUnread.itemized) {
      unreadCount = unread.length;
      // "20+" is only still honest if nothing was filtered out of the capped
      // page; once something was, the count is exact.
      unreadCapped = _lastUnread.capped && unread.length == _lastUnread.count;
    } else {
      // Counted on the server (K2), which leaves out the rows of a person the
      // user blocked (0337) — once the block reached it — and, before 30 Nov 2026,
      // the types muted here, which it was told ([_tellMuted]; W-8i1, P-33): it is
      // told none now.
      unreadCount = _lastUnread.count;
      unreadCapped = _lastUnread.capped;
    }

    _safeEmit(NotificationsUnreadState(
      unreadCount: unreadCount,
      capped: unreadCapped,
    ));
    return unread;
  }

  /// Re-filters everything on screen when the user blocks somebody or mutes a
  /// channel — and when they undo either. Nothing is muted since 30 Nov 2026 and
  /// [NotificationPrefs] never notifies, so this never runs now; what follows is
  /// what it did.
  ///
  /// No read is issued here. The badge recomputes correctly in **both**
  /// directions because [_lastUnread] is kept unfiltered, so an unblock or an
  /// unmute restores the count immediately. The loaded list can only shrink,
  /// since entries filtered out earlier were never held — so the cache stamp is
  /// dropped instead, and the next visit to the inbox re-reads its first page
  /// rather than serving a list that is missing the rows just unhidden.
  ///
  /// That re-read is one page, only after a deliberate settings change, and
  /// only if the inbox is actually opened again.
  void _onFilterChanged() {
    if (isClosed) return;
    _tellMuted(ask: true);

    _applyUnread();

    final int before = notifications.length;
    notifications = _visible(notifications);
    _firstPageLoadedAt = null;
    if (notifications.length != before) _emitLoaded();
  }

  /// The server's block list moved (BlockedUsers.serverListChanged). K1 and K2
  /// leave out the rows of a person the user blocked (0337), and a row names
  /// no actor for [_visible] to match, so a list
  /// already read is read again — after the read out, when one is (as the
  /// boards are, P-22d) — and the badge asked again: with the read, which asks
  /// it, or alone when no list is held.
  void _onServerListChanged() => _askAgain();

  /// Tells the inbox which types are muted here (NotificationPrefs). NOTHING IS MUTED NOW (the owner, 30 Nov 2026): the set is always
  /// empty, so the badge request carries no `muted=` and the badge is never asked again from here. Before then a badge counted on the
  /// server left the muted types out when told (K2's `muted=`, W-8i1), and when the set moved the badge was asked again (P-33): it
  /// does not follow changes by itself. A block, which moves no switch, asks nothing here.
  ///
  /// The server counts by TYPE and could not keep a moderators' doorbell while it left a welcome note out, so for an account on the
  /// moderators' list `system` was not told ([NotificationPrefs.typesToLeaveOutOfTheBell]): the doorbell rule, on the bell.
  void _tellMuted({required bool ask}) {
    final Set<NotificationType> muted = NotificationPrefs.instance
        .typesToLeaveOutOfTheBell(listedModerator: ModeratorSession.instance.isListed);
    if (setEquals(muted, _inbox.muted)) return;
    _inbox.muted = muted;
    if (ask && phone.isNotEmpty) _inbox.recount();
  }

  /// The account took, or lost, its place on the moderators' list: what the bell was told is muted moved with it. Nothing is told as
  /// muted since 30 Nov 2026, so nothing moves and the bell is not asked.
  void _onListedChanged() {
    if (isClosed) return;
    _tellMuted(ask: true);
  }

  /// A push came in while the app was open, or one was tapped (PushService):
  /// something landed in this inbox. Nothing would bring it until the next ask,
  /// so the bell is asked again and a list held read again, as when the block
  /// list moves (P-32).
  void heardOfArrival() => _askAgain();

  /// A list held is read again — after the read out, when one is — and the
  /// badge asked with it; with no list held, the badge alone, and the cache
  /// stamp dropped so the next visit reads.
  void _askAgain() {
    if (isClosed || phone.isEmpty) return;
    if (_loadingFirstPage) {
      _readAgain = true;
    } else if (hasLoadedOnce || notifications.isNotEmpty) {
      unawaited(loadFirstPage(force: true));
    } else {
      _inbox.recount();
    }
  }

  /// Ids swiped away locally whose server delete has not been *undone*.
  ///
  /// The undo window is the race this exists for: the row leaves the list
  /// immediately but the document stays unread on the server for the four
  /// seconds the snackbar holds, so any unread snapshot arriving in that
  /// window found the id missing from [notifications] and [_mergeAll]
  /// re-added it — a ghost row that survived its own deletion (the wire
  /// delete removes the doc, but nothing removed the resurrected row), and
  /// tapping it then failed on a document that no longer existed. Ids stay in
  /// here after the delete lands too, so a pre-delete snapshot delivered late
  /// cannot resurrect the row either; only an undo takes an id back out.
  final Set<String> _pendingDismissals = <String>{};

  /// Ids marked read here whose mark has not failed: a row tapped
  /// ([markAsRead]) or a push tapped ([markReadById]).
  ///
  /// A page read while a mark is out can be served before the server takes the
  /// mark, and answer the row unread — a tapped push asks for one itself,
  /// through [heardOfArrival] — and nothing makes a notice unread again on the
  /// server (K4 and K5 read, K6 deletes). So a row named here is drawn read
  /// whatever such a page says ([_withMarks]). An id is let go only when its
  /// mark fails, and every one with the account ([stop]).
  final Set<String> _markedRead = <String>{};

  /// [items], each row marked read here ([_markedRead]) drawn read.
  List<NotificationModel> _withMarks(List<NotificationModel> items) {
    if (_markedRead.isEmpty) return items;
    return <NotificationModel>[
      for (final NotificationModel n in items) !n.read && _markedRead.contains(n.id) ? n.copyWith(read: true) : n,
    ];
  }

  /// Upserts [incoming] into [notifications] by id. Returns whether anything
  /// changed.
  bool _mergeAll(List<NotificationModel> incoming) {
    bool changed = false;
    for (final NotificationModel item in _withMarks(incoming)) {
      if (_pendingDismissals.contains(item.id)) continue;
      final int index =
          notifications.indexWhere((NotificationModel n) => n.id == item.id);
      if (index == -1) {
        notifications.add(item);
        changed = true;
      } else if (notifications[index].read != item.read) {
        notifications[index] = item;
        changed = true;
      }
    }
    if (changed) _sort();
    return changed;
  }

  void _sort() {
    notifications.sort((NotificationModel a, NotificationModel b) =>
        b.createdAt.compareTo(a.createdAt));
  }

  /// Loads (or re-serves) the newest page.
  ///
  /// Serves the in-memory list untouched while it is younger than [cacheTtl],
  /// unless [force] is set - which is what pull-to-refresh and the retry button
  /// pass.
  Future<void> loadFirstPage({bool force = false}) async {
    if (phone.isEmpty) {
      _safeEmit(NotificationsLoadedState(
        notifications: <NotificationModel>[],
        completed: true,
      ));
      return;
    }
    if (_loadingFirstPage) return;

    if (!force && _isFresh) {
      _emitLoaded();
      return;
    }

    _loadingFirstPage = true;
    if (notifications.isEmpty) {
      _safeEmit(NotificationsLoadingState());
    }
    // The list is read from the server, so the badge is asked again with it:
    // nothing else would.
    _inbox.recount();
    _firstReads++;
    final int generation = _generation;

    try {
      final NotificationsPageResult page =
          await _inbox.fetchPage(phone: phone);
      if (generation != _generation) return;

      notifications = _withMarks(_visible(page.notifications));
      _cursor = page.cursor;
      completed = page.completed;
      _firstPageLoadedAt = DateTime.now();
      _sort();
      _emitLoaded();
    } catch (e, s) {
      if (generation != _generation) return;
      _logError('loadFirstPage', e, s);
      // Do not cache a failure: the next attempt must hit the network again.
      _firstPageLoadedAt = null;
      if (notifications.isEmpty) {
        _safeEmit(NotificationsErrorState(_describeError(e)));
      } else {
        _safeEmit(NotificationsLoadedState(
          notifications: notifications,
          completed: completed,
          error: _describeError(e),
        ));
      }
    } finally {
      if (generation == _generation) {
        _loadingFirstPage = false;
        if (_readAgain) {
          _readAgain = false;
          unawaited(loadFirstPage(force: true));
        }
      }
    }
  }

  /// Loads the page after the current cursor. A no-op once [completed].
  Future<void> loadMore() async {
    if (phone.isEmpty || completed || _loadingMore || _loadingFirstPage) return;
    final PageCursor? cursor = _cursor;
    if (cursor == null) return;

    _loadingMore = true;
    _safeEmit(NotificationsLoadedState(
      notifications: notifications,
      completed: completed,
      loadingMore: true,
    ));
    final int generation = _generation;
    final int firstReads = _firstReads;

    try {
      final NotificationsPageResult page =
          await _inbox.fetchPage(phone: phone, startAfter: cursor);
      if (generation != _generation || firstReads != _firstReads) return;

      _mergeAll(_visible(page.notifications));
      // Keep the old cursor when the page came back empty, so a later retry
      // resumes from the same place instead of restarting the collection.
      _cursor = page.cursor ?? _cursor;
      completed = page.completed;
      _emitLoaded();
    } catch (e, s) {
      if (generation != _generation || firstReads != _firstReads) return;
      _logError('loadMore', e, s);
      _safeEmit(NotificationsLoadedState(
        notifications: notifications,
        completed: completed,
        error: _describeError(e),
      ));
    } finally {
      if (generation == _generation) _loadingMore = false;
    }
  }

  Future<void> refresh() => loadFirstPage(force: true);

  /// Flips one notification to read, optimistically: a tap on its row.
  ///
  /// Already-read entries return immediately: re-writing `read: true` is a
  /// billed write that changes nothing. A failure is said
  /// ([NotificationsActionFailureState]). The mark is [_markRead]'s, as a
  /// tapped push's is.
  Future<void> markAsRead(NotificationModel notification) async {
    if (notification.read || phone.isEmpty) return;
    await _markRead(notification.id, quiet: false);
  }

  /// Marks the notice [id] read by its id alone: the one a tapped push names
  /// (PushService, `notificationId`; the owner, 14 Nov 2026: a pressed
  /// notification opens its exact place, and is read as a row's tap reads it).
  ///
  /// The row may be held or not — a push can name a notice the list has not
  /// read yet, or one past its first page — so the server is told either way,
  /// once; not when the row held is read already, a write that would change
  /// nothing. Quiet: a failure is logged and the row held drawn unread again,
  /// and nothing is said or thrown, because what the person asked for is the
  /// place the push opens.
  Future<void> markReadById(String id) async {
    if (id.isEmpty || phone.isEmpty) return;
    final int index = notifications.indexWhere((NotificationModel n) => n.id == id);
    if (index != -1 && notifications[index].read) return;
    await _markRead(id, quiet: true);
  }

  /// One mark, whichever door asked: the row held drawn read at once, and kept
  /// read against a page read meanwhile ([_markedRead]); the server told (K4);
  /// the bell asked again once the server has taken it. A failure lets the id
  /// go and draws the row held unread again, as the server holds it; the row's
  /// door says so, a push's does not ([quiet]).
  Future<void> _markRead(String id, {required bool quiet}) async {
    final int index = notifications.indexWhere((NotificationModel n) => n.id == id);
    if (index != -1) {
      notifications[index] = notifications[index].copyWith(read: true);
      _emitLoaded();
    }
    _markedRead.add(id);

    try {
      await _inbox.markAsRead(phone: phone, id: id);
      _inbox.recount();
    } catch (e, s) {
      _logError(quiet ? 'markReadById' : 'markAsRead', e, s);
      _markedRead.remove(id);
      final int at = notifications.indexWhere((NotificationModel n) => n.id == id);
      if (at != -1 && notifications[at].read) {
        notifications[at] = notifications[at].copyWith(read: false);
        _emitLoaded();
      }
      if (!quiet) {
        _safeEmit(NotificationsActionFailureState(
          operation: 'markAsRead',
          error: _describeError(e),
        ));
      }
    }
  }

  /// Marks the whole inbox as read in batched commits.
  Future<void> markAllAsRead() async {
    if (phone.isEmpty) return;
    if (!hasUnread) return;

    final List<NotificationModel> previous =
        List<NotificationModel>.from(notifications);
    notifications = notifications
        .map((NotificationModel n) => n.read ? n : n.copyWith(read: true))
        .toList();
    _emitLoaded();

    try {
      await _inbox.markAllAsRead(phone);
      _inbox.recount();
    } catch (e, s) {
      _logError('markAllAsRead', e, s);
      // Put the list back exactly as it was; the badge listener is the source
      // of truth for the count and will correct itself.
      notifications = previous;
      _emitLoaded();
      _safeEmit(NotificationsActionFailureState(
        operation: 'markAllAsRead',
        error: _describeError(e),
      ));
    }
  }

  /// Deletes one notification (swipe-to-dismiss), optimistically.
  ///
  /// The local removal happens before the first `await` so the list rebuilt by
  /// `BlocBuilder` no longer contains the dismissed row - a `Dismissible` that
  /// is still in the tree on the next frame throws.
  Future<void> dismiss(NotificationModel notification) async {
    final int index = removeLocally(notification);
    if (index == -1) return;
    await deleteFromServer(notification, restoreIndex: index);
  }

  /// Takes one notification out of the in-memory list and re-emits.
  ///
  /// The server is not told. This is the first half of swipe-to-dismiss-with-
  /// undo: the row disappears immediately (a `Dismissible` still in the tree
  /// on the next frame throws), the page holds an undo window open, and only
  /// when that lapses does [deleteFromServer] make it permanent. Undo is then
  /// [restoreLocally] — pure list surgery, nothing to roll back on the wire.
  ///
  /// Returns the index the row held, or -1 when it was not in the list.
  int removeLocally(NotificationModel notification) {
    if (phone.isEmpty) return -1;
    final int index = notifications
        .indexWhere((NotificationModel n) => n.id == notification.id);
    if (index == -1) return -1;
    _pendingDismissals.add(notification.id);
    notifications.removeAt(index);
    _emitLoaded();
    return index;
  }

  /// Puts an un-dismissed notification back where it was.
  void restoreLocally(int index, NotificationModel notification) {
    _pendingDismissals.remove(notification.id);
    // Guarded against a double-restore (an undo racing the snackbar's own
    // timeout) putting the same row in the list twice.
    if (notifications.any((NotificationModel n) => n.id == notification.id)) {
      return;
    }
    notifications.insert(index.clamp(0, notifications.length), notification);
    _emitLoaded();
  }

  /// Makes a dismissal permanent. On failure the row comes back and the
  /// failure surfaces, exactly as the un-undoable dismiss always behaved.
  Future<void> deleteFromServer(
    NotificationModel notification, {
    required int restoreIndex,
  }) async {
    if (phone.isEmpty) return;
    try {
      await _inbox.delete(phone: phone, id: notification.id);
      _inbox.recount();
    } catch (e, s) {
      _logError('dismiss', e, s);
      restoreLocally(restoreIndex, notification);
      _safeEmit(NotificationsActionFailureState(
        operation: 'dismiss',
        error: _describeError(e),
      ));
    }
  }

  /// Whether [tellContacted] can address [contractor]: by the account.
  bool canTellContacted(UserModel contractor) => _leads.canTell(contractor);

  /// Tells [contractor] that [caller] opened a call or a WhatsApp to them: the store's
  /// [LeadNotices.contacted]. Best effort: the failure is logged
  /// and emitted, never thrown, and the answer is whether the store took it.
  Future<bool> tellContacted(UserModel contractor, UserModel caller) async {
    try {
      await _leads.contacted(contractor, caller);
      return true;
    } catch (e, s) {
      _logError('tellContacted', e, s);
      _safeEmit(NotificationsActionFailureState(
        operation: 'tellContacted',
        error: _describeError(e),
      ));
      return false;
    }
  }

  void _emitLoaded() {
    _safeEmit(NotificationsLoadedState(
      notifications: notifications,
      completed: completed,
    ));
  }

  /// `emit` after `close()` throws; every emit from an async continuation or a
  /// stream callback goes through here.
  void _safeEmit(NotificationsStates state) {
    if (isClosed) return;
    if (state is NotificationsLoadedState || state is NotificationsLoadingState || state is NotificationsErrorState) {
      _pageFailed = state is NotificationsLoadedState && state.error != null;
    }
    emit(state);
  }

  /// Whether the inbox as drawn (the last loaded, loading or error state: the page's `buildWhen`) ends
  /// on a failed page. Its scroll listener asks for nothing while it does, so only «إعادة المحاولة» or
  /// a refresh asks again (the sweep of rev22's F-1 on MINE-CURSOR-APP: a trigger that fires on each scroll frame near the end
  /// asked again on each frame after a failure, against a server already failing).
  bool get pageFailed => _pageFailed;
  bool _pageFailed = false;

  /// Turns an exception into a short, stable identifier for the UI.
  static String _describeError(Object error) {
    // The API's refusals, in the codes the page already words
    // (arabicNotificationsError): nothing answered, signed out, slowed down.
    if (error is ApiException) {
      if (error.isNetwork) return 'unavailable';
      if (error.status == 401) return 'unauthenticated';
      if (error.status == 429) return 'resource-exhausted';
      // An account the server will not serve — deleted, suspended.
      if (error.status == 403) return 'permission-denied';
      return error.code;
    }
    return error.toString();
  }

  static void _logError(String operation, Object error, StackTrace stackTrace) {
    debugPrint('NotificationsCubit.$operation failed: $error');
    debugPrintStack(stackTrace: stackTrace);
  }

  @override
  Future<void> close() {
    _unreadSubscription?.cancel();
    _unreadSubscription = null;
    unawaited(_movedSubscription?.cancel());
    _movedSubscription = null;
    // Both are app-lifetime singletons: a listener left attached here would
    // keep this cubit alive and fire into it after close.
    if (_watchingFilters) {
      NotificationPrefs.instance.removeListener(_onFilterChanged);
      BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
      ModeratorSession.instance.listedChanges.removeListener(_onListedChanged);
      _watchingFilters = false;
    }
    return super.close();
  }
}
