// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:real_state/data/api/lead_notices.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/logic/notifications_prefs/notification_prefs.dart';
import 'package:real_state/data/web_services/users_firestore/users_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';

/// Owns the in-app notification inbox: one paginated list, one capped unread
/// badge, and the writes that mutate them.
///
/// Nothing here polls, and the single stream subscription it opens is cancelled
/// in [close]. On an API build the badge is K2, asked when the inbox starts and
/// again after something here could have moved it ([NotificationsInbox.recount]).
class NotificationsCubit extends Cubit<NotificationsStates> {
  NotificationsCubit({
    NotificationsFirestore? notificationsFirestore,
    UsersFirestore? usersFirestore,
    this.inbox,
    this.leads,
  })  : notificationsFirestore =
            notificationsFirestore ?? NotificationsFirestore(),
        _usersFirestore = usersFirestore ?? UsersFirestore(),
        super(NotificationsInitialState());

  /// Writes into somebody's inbox, and the `good` and `request` deep links: Firestore
  /// on both builds. On an API build every door tells its people itself, and the pages
  /// send a notice here only where the store says it does not ([leads] for a contact).
  final NotificationsFirestore notificationsFirestore;

  /// The user's own inbox — its pages, its badge, its rows marked read and
  /// deleted (P-30): the API's K1, K2, K4, K5 and K6 when the build names one,
  /// else [notificationsFirestore] — chosen once, on first use, as the other
  /// cubits' stores are. Null here means "not injected".
  final NotificationsInbox? inbox;
  NotificationsInbox? _inboxChosen;
  NotificationsInbox get _inbox => _inboxChosen ??=
      inbox ?? (ApiConfig.enabled ? NotificationsApi.fromEnvironment() : notificationsFirestore);

  /// The store above, chosen — for the tests that pin each choice in each build
  /// (as `UsersCubit.chosenStores`).
  @visibleForTesting
  Map<String, Object> get chosenStores => <String, Object>{'inbox': _inbox, 'leads': _leads};

  /// Where a contact tells a contractor (P-34): the API's C9 when the build names one, else
  /// a notice written into the contractor's Firestore inbox — chosen once, as [inbox] is.
  /// Null here means "not injected".
  final LeadNotices? leads;
  LeadNotices? _leadsChosen;
  LeadNotices get _leads =>
      _leadsChosen ??= leads ?? (ApiConfig.enabled ? LeadNoticesApi.fromEnvironment() : LeadNoticesFirestore(notificationsFirestore));

  /// Used only to resolve `worker` deep links (a single document read), which
  /// [UsersFirestore.getEachWorkerData] already implements.
  final UsersFirestore _usersFirestore;

  /// How long a loaded first page is reused before it is re-read.
  ///
  /// Re-entering the inbox is a common gesture; without this, every entry cost
  /// another [NotificationsFirestore.pageSize] reads. New arrivals do not have
  /// to wait for the TTL: they come in through the unread listener, which has
  /// already paid for those documents. On an API build a K2 that counts more
  /// than the last drops the cache instead ([_onUnreadSnapshot]); the badge has
  /// no rows to fold in. A push that lands while the app is open, or is tapped,
  /// asks again ([heardOfArrival]); on a device that takes no pushes, arrivals
  /// wait for the next ask, until the stream (K3) is read.
  static const Duration cacheTtl = Duration(minutes: 5);

  /// Phone number of the signed-in user, or `''` for a guest.
  ///
  /// Deliberately not `late`: guests never sign in, so a `late` field would turn
  /// every guest-triggered call into a `LateInitializationError`.
  String phone = '';

  List<NotificationModel> notifications = <NotificationModel>[];

  /// Unread total, saturating at [NotificationsFirestore.unreadBadgeCap].
  int unreadCount = 0;

  /// `true` when the true total may exceed [unreadCount].
  bool unreadCapped = false;

  bool completed = false;

  StreamSubscription<UnreadSnapshot>? _unreadSubscription;
  PageCursor? _cursor;
  DateTime? _firstPageLoadedAt;

  /// The last badge snapshot, kept **unfiltered**.
  ///
  /// Blocking somebody has to update the badge straight away, and that is a
  /// purely local change — the server sends nothing, so there is no new
  /// snapshot to recompute from. Holding the raw one means the badge can be
  /// re-derived against the new block list without paying for another read.
  UnreadSnapshot _lastUnread = UnreadSnapshot.none;

  /// Whether [_onFilterChanged] is currently attached to [BlockedUsers] and
  /// [NotificationPrefs].
  ///
  /// Both feed the same filter ([_visible]) and both change locally, with no
  /// server snapshot to recompute from — so both have to be listened to, and
  /// muting a channel used to be the half that was not. A user could turn
  /// "مشاريع جديدة" off in settings, walk back to the inbox, and find the rows
  /// still there and the bell still counting them for the rest of the cache
  /// window.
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
  /// [NotificationsFirestore.unreadBadgeCap] unread entries.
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

    // Blocking and muting are both local-first, so the inbox has to react to
    // them directly rather than waiting for a server snapshot that will never
    // come.
    if (!_watchingFilters) {
      BlockedUsers.instance.addListener(_onFilterChanged);
      NotificationPrefs.instance.addListener(_onFilterChanged);
      BlockedUsers.instance.serverListChanged.addListener(_onServerListChanged);
      _watchingFilters = true;
    }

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
    phone = '';
    notifications = <NotificationModel>[];
    unreadCount = 0;
    unreadCapped = false;
    completed = false;
    _cursor = null;
    _firstPageLoadedAt = null;
    _lastUnread = UnreadSnapshot.none;
    _pendingDismissals.clear();
    _loadingFirstPage = false;
    _loadingMore = false;
    _readAgain = false;
    _generation++;
  }

  /// Drops entries whose actor the user has blocked.
  ///
  /// `BlockedUsers.contains` is synchronous and local-first, so this costs
  /// nothing and works offline and for guests. Filtering here rather than in
  /// [NotificationsFirestore] is deliberate: the query layer decides
  /// `completed` from how many documents came back, and hiding some of them
  /// underneath it would make a page of entirely-blocked notifications look
  /// like the end of the inbox.
  ///
  /// Entries with no `actorPhone` — the welcome notice, and anything written
  /// before the field existed — are always kept.
  ///
  /// Muted channels are filtered in the same pass, for the same reason: the
  /// query layer must keep deciding `completed` from what the server returned,
  /// or an inbox page that is entirely muted would read as the end of the list.
  /// See [NotificationPrefs] for the honest scope of what muting can promise —
  /// the row and the banner go, the delivery does not.
  static List<NotificationModel> _visible(List<NotificationModel> items) {
    return items
        .where((NotificationModel n) =>
            !BlockedUsers.instance.contains(n.actorPhone) &&
            NotificationPrefs.instance.allows(n.type))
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
      // user blocked (0337) — once the block reached it — and the types muted
      // here, which it is told ([_tellMuted]; W-8i1, P-33).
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
  /// channel — and when they undo either.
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

  /// The server's block list moved (BlockedUsers.serverListChanged — an API
  /// build only). K1 and K2 leave out the rows of a person the user blocked
  /// (0337), and an API row names no actor for [_visible] to match, so a list
  /// already read is read again — after the read out, when one is (as the
  /// boards are, P-22d) — and the badge asked again: with the read, which asks
  /// it, or alone when no list is held.
  void _onServerListChanged() => _askAgain();

  /// Tells the inbox which types are muted here (NotificationPrefs): a badge
  /// counted on the server leaves them out when told (K2's `muted=`, W-8i1).
  /// When the set moved, a badge that does not follow every change by itself
  /// is asked again (P-33); a block, which moves no switch, asks nothing here.
  void _tellMuted({required bool ask}) {
    final Set<NotificationType> muted = <NotificationType>{
      for (final NotificationType type in NotificationType.values)
        if (!NotificationPrefs.instance.allows(type)) type,
    };
    if (setEquals(muted, _inbox.muted)) return;
    _inbox.muted = muted;
    if (ask && phone.isNotEmpty && !_inbox.followsChanges) _inbox.recount();
  }

  /// A push came in while the app was open, or one was tapped (PushService):
  /// something landed in this inbox. Firestore's listener has already brought
  /// it; on an API build nothing would until the next ask, so the bell is asked
  /// again and a list held read again, as when the block list moves (P-32).
  void heardOfArrival() {
    if (_inbox.followsChanges) return;
    _askAgain();
  }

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

  /// Upserts [incoming] into [notifications] by id. Returns whether anything
  /// changed.
  bool _mergeAll(List<NotificationModel> incoming) {
    bool changed = false;
    for (final NotificationModel item in incoming) {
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
    // The list is read from the server, so the badge is asked again with it: on
    // an API build nothing else would (Firestore's listener already has).
    _inbox.recount();
    _firstReads++;
    final int generation = _generation;

    try {
      final NotificationsPageResult page =
          await _inbox.fetchPage(phone: phone);
      if (generation != _generation) return;

      notifications = _visible(page.notifications);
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

  /// Flips one notification to read, optimistically.
  ///
  /// Already-read entries return immediately: re-writing `read: true` is a
  /// billed write that changes nothing.
  Future<void> markAsRead(NotificationModel notification) async {
    if (notification.read || phone.isEmpty) return;

    final int index = notifications
        .indexWhere((NotificationModel n) => n.id == notification.id);
    if (index != -1) {
      notifications[index] = notifications[index].copyWith(read: true);
      _emitLoaded();
    }

    try {
      await _inbox.markAsRead(
        phone: phone,
        id: notification.id,
      );
      _inbox.recount();
    } catch (e, s) {
      _logError('markAsRead', e, s);
      if (index != -1 &&
          index < notifications.length &&
          notifications[index].id == notification.id) {
        notifications[index] = notifications[index].copyWith(read: false);
        _emitLoaded();
      }
      _safeEmit(NotificationsActionFailureState(
        operation: 'markAsRead',
        error: _describeError(e),
      ));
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

  /// Writes a notification into another user's inbox.
  ///
  /// Call this from the flows where one user acts on another - after a rating,
  /// a comment, a service request or interest in a good. Returns whether the
  /// write landed: the notification is a side effect, so a caller should not
  /// fail its primary action when this is `false`, but the failure is still
  /// emitted as [NotificationsActionFailureState] and logged rather than
  /// swallowed.
  ///
  /// Costs exactly one write. Do not call it for the acting user themselves -
  /// nobody needs to be told about their own action.
  Future<bool> sendNotification({
    required String recipientPhone,
    required NotificationType type,
    required String title,
    required String body,
    String? targetId,
    String? targetType,
    String? actorPhone,
  }) async {
    if (recipientPhone.isEmpty) return false;

    try {
      final NotificationModel created = await notificationsFirestore.create(
        recipientPhone: recipientPhone,
        type: type,
        title: title,
        body: body,
        targetId: targetId,
        targetType: targetType,
        actorPhone: actorPhone,
      );

      // Writing into one's own inbox is unusual but supported (system notices);
      // reflect it locally instead of waiting for the listener.
      if (recipientPhone == phone && hasLoadedOnce) {
        if (_mergeAll(<NotificationModel>[created])) _emitLoaded();
      }
      return true;
    } catch (e, s) {
      _logError('sendNotification', e, s);
      _safeEmit(NotificationsActionFailureState(
        operation: 'sendNotification',
        error: _describeError(e),
      ));
      return false;
    }
  }

  /// Whether [tellContacted] can address [contractor] (by the phone on Firestore, by the
  /// account on the API).
  bool canTellContacted(UserModel contractor) => _leads.canTell(contractor);

  /// Tells [contractor] that [caller] opened a call or a WhatsApp to them: the store's
  /// [LeadNotices.contacted]. Best effort, like [sendNotification]: the failure is logged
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

  /// [sendNotification], addressed by a [NotificationEvent] from the catalogue.
  ///
  /// This is the call every feature should use. Passing a catalogue entry keeps
  /// the copy for an event in one auditable file, and keeps a call site from
  /// having to know which [NotificationType] an event belongs to.
  Future<bool> sendEvent({
    required String recipientPhone,
    required NotificationEvent event,
  }) {
    return sendNotification(
      recipientPhone: recipientPhone,
      type: event.type,
      title: event.title,
      body: event.body,
      targetId: event.targetId,
      targetType: event.targetType,
      actorPhone: event.actorPhone,
    );
  }

  /// Fans one event out to a group, in batched commits.
  ///
  /// [excludePhone] drops the acting user, so a customer who edits their own
  /// request is not told about it. Returns how many inboxes were written to, or
  /// `0` when the fan-out failed — like [sendNotification], the failure is
  /// reported and logged but never thrown, because the action being announced
  /// has already committed.
  Future<int> sendEventToMany({
    required Iterable<String> recipients,
    required NotificationEvent event,
    String? excludePhone,
  }) async {
    try {
      return await notificationsFirestore.createEventForMany(
        recipients: recipients,
        event: event,
        excludePhone: excludePhone ?? phone,
      );
    } catch (e, s) {
      _logError('sendEventToMany', e, s);
      _safeEmit(NotificationsActionFailureState(
        operation: 'sendEventToMany',
        error: _describeError(e),
      ));
      return 0;
    }
  }

  /// Resolves a `worker` deep link. One document read; `null` when the account
  /// is gone.
  Future<UserModel?> loadTargetWorker(String workerPhone) async {
    if (workerPhone.isEmpty) return null;
    try {
      return await _usersFirestore.getEachWorkerData(workerPhone);
    } catch (e, s) {
      _logError('loadTargetWorker', e, s);
      return null;
    }
  }

  /// Resolves a `good` deep link. One document read; `null` when it was
  /// deleted.
  Future<GoodModel?> loadTargetGood(String? targetId) async {
    final NotificationTargetPath? path = NotificationTarget.split(targetId);
    if (path == null) return null;
    try {
      return await notificationsFirestore.fetchGood(
        ownerPhone: path.ownerPhone,
        date: path.date,
      );
    } catch (e, s) {
      _logError('loadTargetGood', e, s);
      return null;
    }
  }

  /// Resolves a `request` deep link. One document read; `null` when it was
  /// deleted.
  Future<AskedService?> loadTargetRequest(String? targetId) async {
    final NotificationTargetPath? path = NotificationTarget.split(targetId);
    if (path == null) return null;
    try {
      return await notificationsFirestore.fetchAskedService(
        customerPhone: path.ownerPhone,
        date: path.date,
      );
    } catch (e, s) {
      _logError('loadTargetRequest', e, s);
      return null;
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
    emit(state);
  }

  /// Turns an exception into a short, stable identifier for the UI.
  static String _describeError(Object error) {
    if (error is FirebaseException) {
      return error.code;
    }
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
    // Both are app-lifetime singletons: a listener left attached here would
    // keep this cubit alive and fire into it after close.
    if (_watchingFilters) {
      BlockedUsers.instance.removeListener(_onFilterChanged);
      NotificationPrefs.instance.removeListener(_onFilterChanged);
      BlockedUsers.instance.serverListChanged.removeListener(_onServerListChanged);
      _watchingFilters = false;
    }
    return super.close();
  }
}
