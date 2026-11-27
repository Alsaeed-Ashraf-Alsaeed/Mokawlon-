// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/projects_board.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/pages/project_offers_page.dart';
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/data.dart' show Moderators;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/ad_queue_api_page.dart';
import 'package:real_state/ui/pages/complaint_queue_api_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/data/api/my_complaint_case_api.dart';
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor, PublicProfile, PublicProfileApi, PublicProfileStore;
import 'package:real_state/ui/pages/my_complaint_case_page.dart';
import 'package:real_state/ui/pages/public_profile_page.dart' show publicRatingsPage;
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart' show ProfileProjectsPage;
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/pages/my_projects_page.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart' show showAskServiceSheet;
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/pages/report_queue_api_page.dart';
import 'package:real_state/ui/pages/request_queue_api_page.dart';
import 'package:real_state/ui/pages/verification_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderator_elevation.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/notifications/notification_tile.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

/// The in-app notification inbox.
///
/// Notifications are read from the API (K1) when the user opens the app. Each
/// row is also a push: the API's worker turns every new notice into a push to
/// the recipient's devices (`push_job`), so the inbox and the lock screen are
/// two views of one notice.
/// See [NotificationModel].
///
/// Works in two shapes:
///
/// * pushed as its own route (the default), with an app bar; or
/// * embedded as a bottom-navigation tab, with [asTab] set - then it renders no
///   `Scaffold` of its own, exactly like `MyRequestsPage`.
///
/// Requires a [NotificationsCubit] above it in the tree.
class NotificationsPage extends StatefulWidget {
  const NotificationsPage({super.key, this.asTab = false});

  final bool asTab;

  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends State<NotificationsPage> with ReadsAgainWhenShown<NotificationsPage> {
  /// Shown again (a page above it popped, or its tab chosen again): the first page, as a pull does, read again.
  @override
  Future<void> readAgain() => onRefresh();

  late final NotificationsCubit notificationsCubit;
  final ScrollController scrollController = ScrollController();

  /// Id of the row whose deep link is currently being resolved, so its spinner
  /// replaces the unread dot and a second tap cannot start a second fetch.
  String? openingId;

  @override
  void initState() {
    super.initState();
    notificationsCubit = BlocProvider.of<NotificationsCubit>(context);
    scrollController.addListener(onScroll);
    // Serves the in-memory page when it is still fresh, so re-entering the
    // inbox usually costs zero reads.
    notificationsCubit.loadFirstPage();
  }

  @override
  void dispose() {
    scrollController.removeListener(onScroll);
    scrollController.dispose();
    super.dispose();
  }

  void onScroll() {
    if (!scrollController.hasClients) return;
    // A failed page waits for «إعادة المحاولة» or a refresh (NotificationsCubit.pageFailed).
    if (notificationsCubit.pageFailed) return;
    final ScrollPosition position = scrollController.position;
    if (position.pixels >= position.maxScrollExtent - 200) {
      // The cubit ignores this once the list is complete or a page is already
      // in flight, so repeated scroll events cost nothing.
      notificationsCubit.loadMore();
    }
  }

  Future<void> onRefresh() => notificationsCubit.refresh();

  Future<void> markAllAsRead() async {
    if (!notificationsCubit.hasUnread) return;
    await notificationsCubit.markAllAsRead();
    if (!mounted) return;
    showDoneToast('تم تحديد الكل كمقروء', context);
  }

  void onDismissed(NotificationModel notification) {
    // The row leaves the list this same frame — `Dismissible` requires it —
    // but the server is not told yet. The snackbar holds a 4-second undo
    // window: a swipe on a touch list is too easy to do by accident to make
    // instantly permanent, and a deleted notification takes its deep link
    // with it. Only when the snackbar closes un-actioned does the delete go
    // out; a failed delete puts the row back and surfaces, as before. It
    // closes by itself only when told not to persist: a SnackBar with an action
    // otherwise stays until it is dismissed by hand, so the delete never went
    // out on its own (P-36, on the device).
    final int index = notificationsCubit.removeLocally(notification);
    if (index == -1) return;

    final ScaffoldMessengerState messenger = ScaffoldMessenger.of(context);
    messenger.clearSnackBars();
    messenger
        .showSnackBar(
          SnackBar(
            content: const Text('تم حذف الإشعار', textAlign: TextAlign.right),
            duration: const Duration(seconds: 4),
            persist: false,
            behavior: SnackBarBehavior.floating,
            action: SnackBarAction(
              label: 'تراجع',
              onPressed: () =>
                  notificationsCubit.restoreLocally(index, notification),
            ),
          ),
        )
        .closed
        .then((SnackBarClosedReason reason) {
      if (reason != SnackBarClosedReason.action) {
        // The cubit outlives this page, so the delete lands even when the
        // user has already navigated away.
        notificationsCubit.deleteFromServer(notification, restoreIndex: index);
      }
    });
  }

  /// Marks the entry read, then follows its deep link when it has one.
  Future<void> openNotification(NotificationModel notification) async {
    if (openingId != null) return;

    // Claimed BEFORE the first await, or the guard above guards nothing: two
    // quick taps both passed it while the first `markAsRead` was on the wire,
    // and both pushed a route — the same target stacked twice.
    setState(() => openingId = notification.id);

    // Captured before the awaits: using `context` afterwards is only safe
    // behind a `mounted` check, and this widget may be gone by then.
    final NavigatorState navigator = Navigator.of(context);

    // The row is marked read while its place is read, side by side: the place used to wait for the mark's round trip
    // first, two round trips before anything opened (e2e D11, 16 Nov 2026). A mark that fails still stops the tap.
    final Future<void> marked = notificationsCubit.markAsRead(notification);
    // The place may read through the account's profile, which a quick tap after the launch can beat (e2e D1).
    final UsersCubit? users = _usersOf(context);
    try {
      // G9: an old notice whose item never reached the new backend is said, not silent.
      if (notification.isGone) {
        await marked;
        if (!mounted) return;
        showAlertToast(notificationGoneMessage, context);
        return;
      }
      if (!notification.hasTarget) {
        await marked;
        return;
      }
      if (users != null) await users.profileRead();
      if (!mounted) return;

      final Widget? destination = await resolveTarget(notification);
      await marked;
      if (!mounted) return;
      if (destination == null) {
        showAlertToast(notificationGoneMessage, context);
        return;
      }
      navigator.push(MaterialPageRoute<void>(builder: (ctx) => destination));
    } finally {
      if (mounted) setState(() => openingId = null);
    }
  }

  /// The account's cubit, when this tree holds one.
  static UsersCubit? _usersOf(BuildContext context) {
    try {
      return context.read<UsersCubit>();
    } catch (_) {
      return null;
    }
  }

  /// What a tapped row opens: [resolveNotificationTarget], which a push tap
  /// reaches too, so the inbox and the tray resolve a target one way.
  Future<Widget?> resolveTarget(NotificationModel notification) =>
      resolveNotificationTarget(context, notification.targetType, notification.targetId,
          type: notification.type, applicationId: notification.applicationId);

  @override
  Widget build(BuildContext context) {
    final Widget content =
        BlocConsumer<NotificationsCubit, NotificationsStates>(
      listenWhen: (NotificationsStates previous, NotificationsStates current) =>
          current is NotificationsActionFailureState,
      listener: (BuildContext context, NotificationsStates state) {
        if (state is NotificationsActionFailureState) {
          showAlertToast(arabicNotificationsError(state.error), context);
        }
      },
      buildWhen: (NotificationsStates previous, NotificationsStates current) =>
          current is NotificationsLoadedState ||
          current is NotificationsLoadingState ||
          current is NotificationsErrorState,
      builder: (BuildContext context, NotificationsStates state) {
        if (state is NotificationsLoadingState) {
          // Shaped like the rows that replace it. A spinner alone on a white
          // screen gives no sense of how much is coming.
          return SkeletonList(
            count: 7,
            itemHeight: 76.h,
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
          );
        }
        if (state is NotificationsErrorState) {
          return _NotificationsMessage(
            icon: Icons.wifi_off_rounded,
            message: arabicNotificationsError(state.error),
            onRetry: onRefresh,
          );
        }

        final List<NotificationModel> notifications =
            state is NotificationsLoadedState
                ? state.notifications
                : notificationsCubit.notifications;
        final bool loadingMore =
            state is NotificationsLoadedState && state.loadingMore;
        final String? pageError =
            state is NotificationsLoadedState ? state.error : null;

        if (notifications.isEmpty) {
          return RefreshIndicator(
            color: MyStyles.c2,
            onRefresh: onRefresh,
            child: _NotificationsMessage(
              icon: Icons.notifications_off_outlined,
              message: pageError == null
                  ? 'لا توجد إشعارات'
                  : arabicNotificationsError(pageError),
              onRetry: pageError == null ? null : onRefresh,
              scrollable: true,
            ),
          );
        }

        return RefreshIndicator(
          color: MyStyles.c2,
          onRefresh: onRefresh,
          child: _buildList(
            notifications: notifications,
            loadingMore: loadingMore,
            pageError: pageError,
          ),
        );
      },
    );

    final Widget body = Container(
      color: Colors.white,
      child: SafeArea(
        // Pushed, the app bar already handles the status bar; embedded as a
        // tab, nothing above it does.
        top: widget.asTab,
        bottom: false,
        child: widget.asTab
            ? Column(
                children: [
                  _InboxHeader(onMarkAll: markAllAsRead),
                  Expanded(child: content),
                ],
              )
            : content,
      ),
    );

    return Directionality(
      textDirection: TextDirection.rtl,
      child: widget.asTab
          ? body
          : Scaffold(
              backgroundColor: Colors.white,
              appBar: AppBar(
                backgroundColor: MyStyles.c2,
                elevation: 0,
                title: Text(
                  'الإشعارات',
                  style: MyStyles.textMedium.copyWith(fontSize: 17.r),
                ),
                actions: <Widget>[_MarkAllAction(onMarkAll: markAllAsRead)],
              ),
              body: body,
            ),
    );
  }

  Widget _buildList({
    required List<NotificationModel> notifications,
    required bool loadingMore,
    required String? pageError,
  }) {
    // Day grouping is derived once per build rather than per row: entries are
    // already newest-first, so a header is emitted whenever the calendar day
    // changes. `rows` holds a `String` for a header and a `NotificationModel`
    // for an item.
    final DateTime now = DateTime.now();
    final List<Object> rows = <Object>[];
    int? currentBucket;
    for (final NotificationModel notification in notifications) {
      final int bucket = dayBucket(notification.createdAt);
      if (bucket != currentBucket) {
        currentBucket = bucket;
        rows.add(arabicDayLabel(notification.createdAt, now: now));
      }
      rows.add(notification);
    }

    final bool hasFooter = loadingMore || pageError != null;

    return ListView.builder(
      controller: scrollController,
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        4.h,
        HomeStyle.pagePaddingH,
        24.h,
      ),
      itemCount: rows.length + (hasFooter ? 1 : 0),
      itemBuilder: (BuildContext ctx, int index) {
        if (index >= rows.length) {
          return _ListFooter(
            loading: loadingMore,
            error:
                pageError == null ? null : arabicNotificationsError(pageError),
            onRetry: () => notificationsCubit.loadMore(),
          );
        }

        final Object row = rows[index];
        if (row is String) return NotificationDayHeader(label: row);

        final NotificationModel notification = row as NotificationModel;
        return EntranceAnimation(
          index: index,
          horizontal: false,
          child: Padding(
            padding: EdgeInsets.only(bottom: 10.h),
            child: Dismissible(
              key: ValueKey<String>('notification-${notification.id}'),
              background: const NotificationDismissBackground(),
              secondaryBackground: const NotificationDismissBackground(),
              onDismissed: (DismissDirection direction) =>
                  onDismissed(notification),
              child: NotificationTile(
                notification: notification,
                busy: openingId == notification.id,
                onTap: () => openNotification(notification),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// What a tap says when its target is gone or opens nothing: a row's, and a push's over this page
/// (PushService, 14 Nov 2026).
const String notificationGoneMessage = 'لم يعد هذا العنصر متاحًا';

/// Maps an error code — the API's refusal as `NotificationsCubit._describeError`
/// words it — (or raw exception text) to Arabic copy.
String arabicNotificationsError(String code) {
  switch (code) {
    case 'unavailable':
    case 'deadline-exceeded':
    case 'network-request-failed':
      return 'تعذر الاتصال بالإنترنت، حاول مرة أخرى';
    case 'permission-denied':
    case 'unauthenticated':
      return 'لا تملك صلاحية عرض الإشعارات';
    case 'resource-exhausted':
      return 'الخدمة مشغولة حاليًا، حاول بعد قليل';
    default:
      return 'حدث خطأ، حاول مرة أخرى';
  }
}

/// Header used when the inbox is embedded as a tab instead of pushed.
class _InboxHeader extends StatelessWidget {
  const _InboxHeader({required this.onMarkAll});

  final Future<void> Function() onMarkAll;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        14.h,
        HomeStyle.pagePaddingH,
        4.h,
      ),
      child: Row(
        children: [
          Container(
            width: 4.w,
            height: 20.h,
            decoration: BoxDecoration(
              color: MyStyles.c2,
              borderRadius: BorderRadius.circular(4.r),
            ),
          ),
          SizedBox(width: 8.w),
          Text('الإشعارات', style: HomeStyle.sectionTitle),
          const Expanded(child: SizedBox()),
          _MarkAllAction(onMarkAll: onMarkAll, tint: MyStyles.c2),
        ],
      ),
    );
  }
}

/// "تحديد الكل كمقروء", disabled while there is nothing unread.
class _MarkAllAction extends StatelessWidget {
  const _MarkAllAction({required this.onMarkAll, this.tint});

  final Future<void> Function() onMarkAll;
  final Color? tint;

  @override
  Widget build(BuildContext context) {
    final Color color = tint ?? Colors.white;

    return BlocBuilder<NotificationsCubit, NotificationsStates>(
      buildWhen: (NotificationsStates previous, NotificationsStates current) =>
          current is NotificationsUnreadState ||
          current is NotificationsLoadedState,
      builder: (BuildContext context, NotificationsStates state) {
        final NotificationsCubit cubit = context.read<NotificationsCubit>();
        final bool enabled = cubit.hasUnread;

        return Opacity(
          opacity: enabled ? 1 : 0.45,
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: enabled ? onMarkAll : null,
              borderRadius: BorderRadius.circular(12.r),
              child: Padding(
                padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 6.h),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.done_all, size: 16.r, color: color),
                    SizedBox(width: 5.w),
                    Text(
                      'تحديد الكل كمقروء',
                      style: MyStyles.textsmall.copyWith(
                        fontSize: 12.r,
                        color: color,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Empty / error placeholder, optionally with a retry affordance.
class _NotificationsMessage extends StatelessWidget {
  const _NotificationsMessage({
    required this.icon,
    required this.message,
    this.onRetry,
    this.scrollable = false,
  });

  final IconData icon;
  final String message;
  final Future<void> Function()? onRetry;

  /// Wraps the message in a scroll view so a `RefreshIndicator` above it still
  /// responds to a pull on an otherwise empty screen.
  final bool scrollable;

  @override
  Widget build(BuildContext context) {
    // The shared empty state, kept inside this widget's scroll wrapper: the
    // wrapper is what lets a RefreshIndicator above still respond to a pull on
    // an otherwise empty screen, which AppEmptyState on its own would not.
    //
    // `onRetry` is only ever passed on a failure, so it doubles as the signal
    // for which tone to use.
    final Widget column = AppEmptyState(
      icon: icon,
      title: message,
      actionLabel: onRetry == null ? null : 'إعادة المحاولة',
      onAction: onRetry == null ? null : () => onRetry!(),
      tone: onRetry == null ? EmptyStateTone.neutral : EmptyStateTone.error,
    );

    if (!scrollable) return column;

    return LayoutBuilder(
      builder: (BuildContext ctx, BoxConstraints constraints) {
        return SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: column,
          ),
        );
      },
    );
  }
}

/// Spinner (or "load failed, retry") under the last loaded page.
class _ListFooter extends StatelessWidget {
  const _ListFooter({
    required this.loading,
    required this.error,
    required this.onRetry,
  });

  final bool loading;
  final String? error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    if (loading) {
      return Padding(
        padding: EdgeInsets.symmetric(vertical: 16.h),
        child: Center(
          child: SizedBox(
            width: 22.r,
            height: 22.r,
            child:
                CircularProgressIndicator(strokeWidth: 2, color: MyStyles.c2),
          ),
        ),
      );
    }

    final String? message = error;
    if (message == null) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsets.symmetric(vertical: 12.h),
      child: Column(
        children: [
          Text(message,
              textAlign: TextAlign.center, style: HomeStyle.emptyState),
          TextButton.icon(
            onPressed: onRetry,
            icon: Icon(Icons.refresh, size: 18.r, color: MyStyles.c2),
            label: Text('إعادة المحاولة', style: HomeStyle.seeMore),
          ),
        ],
      ),
    );
  }
}

/// One document read, then the marketplace detail page wrapped in the cubits
/// it needs.
///
/// Both cubits are read BEFORE the await, not after: this widget can be
/// disposed while the document is in flight, and reading an inherited widget
/// off a dead context is what `use_build_context_synchronously` points at.
/// Holding the instances is safe — they are app-wide and outlive this screen.
///
/// A listing named by the API's id is read as the reader's own first (every
/// notice about one is to its seller — a decision, a buyer's interest), then
/// as a public one (P-31).
Future<Widget?> _openListing(BuildContext context, {String? byId, String? byLegacySlug}) async {
  final ListingsCubit listingsCubit = context.read<ListingsCubit>();
  final String id = byId ?? '';
  final Listing? listing = byLegacySlug != null
      ? await listingsCubit.loadByLegacySlug(byLegacySlug)
      : isApiId(id)
          ? await listingsCubit.mineDetail(id) ?? await listingsCubit.loadById(id)
          : await listingsCubit.loadById(id);
  if (listing == null) return null;
  return BlocProvider<ListingsCubit>.value(
    value: listingsCubit,
    child: ListingPage(listing: listing),
  );
}

/// What a notification's target opens, from the inbox row or a push tap (the owner,
/// 6 Nov 2026: a tap opens the page it came from, with the app open or not; and
/// 14 Nov 2026: «every notifcation should redirect to the exact location», a push
/// opening it straight away over the notifications page — PushService).
/// One read, only on tap — two for an API id whose first read is not the one
/// that holds it. `null` when the target was deleted, cannot be read by this
/// account, or the stored `targetType` is not one this build understands.
///
/// A row (K1, P-30) names its target by the API's id; each branch reads it
/// from the new backend (P-31). Anything else names nothing this app can
/// read, and opens nothing.
///
/// [type], the notice's kind, picks between a project's two pages for a contractor (the owner, 16 Nov 2026: the quote
/// lives on «عرضي على هذا المشروع»): a notice about their quote ([opensMyQuote]) opens the quote's page, any other the
/// project's.
///
/// [applicationId], the offer a notice about an offer is about: the customer's tap opens the offers list scrolled to it and
/// marking it (offrw B2, case CU30). Null or an offer the list does not hold opens the list as it always did.
Future<Widget?> resolveNotificationTarget(BuildContext context, String? targetType, String? targetId,
    {NotificationType? type, String? applicationId}) async {
  final String id = targetId ?? '';
  switch (targetType) {
    case NotificationTarget.worker:
      // C2, by the account's id.
      final UsersCubit users = context.read<UsersCubit>();
      final UserModel? worker = isApiId(id) ? await _quietly(() => users.loadProfile(id)) : null;
      return worker == null ? null : EachWorkerPage(worker: worker);
    case NotificationTarget.good:
      // A good named by the API's id is the listing it became, by that id.
      if (isApiId(id)) return _openListing(context, byId: id);
      // Every notification written before the marketplace rebuild carries
      // the composed `{ownerPhone}/{date}` id of a document under the
      // seller's account. Those documents were copied into `listings`, which
      // kept the old identity as `legacySlug` — so an old tap resolves
      // through that rather than reading a collection that is being retired.
      // The inbox is not rewritten: a stale row that finds nothing says so,
      // which is the honest outcome for a listing since deleted.
      final NotificationTargetPath? path =
          NotificationTarget.split(targetId);
      if (path == null) return null;
      return _openListing(
        context,
        byLegacySlug: '${path.ownerPhone}__${path.date}',
      );
    case NotificationTarget.listing:
      // Top-level collection: the id alone is the whole path, exactly like
      // the sponsored and property branches below.
      return _openListing(context, byId: targetId ?? '');
    case NotificationTarget.request:
      // A project by the API's id: the reader's own first (D10), then the board (D2) — the
      // property branch's order. D2's row names no customer, so a customer's own project read from
      // it opened the stranger's view: no plan, no contractor, no offers, no buttons, from
      // «عرض جديد على طلبك», a stage awaiting approval or «اكتمل المشروع» alike (walk N1-N3, 8 Nov).
      // The site opens /me/requests/{id} for them. A contractor's tap pays one 404 first, on tap only.
      // The board only for whoever is shown it: a customer's tap opens their own project or nothing (the owner,
      // 12 Nov 2026: «projects listing should not appear to the normal user»; [seesProjectsBoard]).
      final UsersCubit users = context.read<UsersCubit>();
      final bool board = seesProjectsBoard(guest: isGuestUser, user: users.currentUserModel);
      final AskedService? mine = isApiId(id) ? await users.mineDetailById(id) : null;
      final AskedService? request =
          mine ?? (isApiId(id) && board ? await _quietly(() => users.loadBoardProject(id)) : null);
      if (request == null) return null;
      // Not the reader's own project, so read from the board: a notice about the contractor's quote opens the quote.
      if (mine == null && await opensMyQuote(users, type, request)) return MyQuotePage(askedService: request);
      // The reader's own: a notice about one of its offers opens the offers, on their own page since 17 Nov 2026.
      // A project a report's takedown hid is read to its owner (0511), read-only: its page, never its offers (it has none to act on).
      if (mine != null && !mine.takenDown && opensProjectOffers(type, mine)) {
        return ProjectOffersPage(askedService: mine, focusApplicationId: applicationId ?? '');
      }
      return FullAskedServcePoge(askedService: request);
    case NotificationTarget.sponsoredAd:
      // Both cubits are read *before* the await, not after: this widget can
      // be disposed while the document is in flight, and reading an
      // inherited widget off a dead context is what the
      // `use_build_context_synchronously` lint is pointing at. Holding the
      // instances is safe — they are app-wide and outlive this screen.
      final SponsoredCubit sponsored = context.read<SponsoredCubit>();
      final UsersCubit users = context.read<UsersCubit>();
      // The id alone is the whole path — `sponsoredAds` is top-level, so
      // there is no owner half to split off. See [NotificationTarget].
      final SponsoredAd? ad =
          await sponsored.loadNotified(targetId ?? '');
      if (ad == null) return null;
      // Both travel with it: the page counts a view through the sponsored
      // one and resolves the publisher's account through the other.
      return MultiBlocProvider(
        providers: [
          BlocProvider<SponsoredCubit>.value(value: sponsored),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: SponsoredAdPage(ad: ad),
      );
    case NotificationTarget.property:
      // Same shape as the sponsored branch: top-level collection, the id
      // is the whole path, and the cubits are read before the await.
      final PropertiesCubit propertiesCubit =
          context.read<PropertiesCubit>();
      final UsersCubit usersCubit = context.read<UsersCubit>();
      // A property by the API's id: the reader's own first — every notice about
      // one is to its owner — then the public read (P-31).
      final Property? property = isApiId(id)
          ? await propertiesCubit.mineDetail(id) ?? await propertiesCubit.loadById(id)
          : await propertiesCubit.loadById(id);
      if (property == null) return null;
      return MultiBlocProvider(
        providers: [
          BlocProvider<PropertiesCubit>.value(value: propertiesCubit),
          BlocProvider<UsersCubit>.value(value: usersCubit),
        ],
        child: PropertyPage(property: property),
      );
    case NotificationTarget.chat:
      // A notice about a conversation names it (the owner, 14 Nov 2026: «a user declined a confimation the user gets a
      // notifcation if they pressed it you should opne the chat»): its room, read first (J3) for the other party and their
      // name, as a chat push that names no sender opens it (PushService._routeToChat). A guest has none; an id that is not
      // the API's, a conversation the server will not open (closed by a block, not the reader's) and a read that fails open
      // nothing.
      final String phone = context.read<NotificationsCubit>().phone;
      if (phone.isEmpty || phone == 'guest' || !isApiId(id)) return null;
      final ChatCubit chat = context.read<ChatCubit>();
      final ChatThreadModel? thread = await _quietly(() => chat.thread(id, myPhone: phone));
      if (thread == null) return null;
      return BlocProvider<ChatCubit>.value(
        value: chat,
        child: ChatRoomPage(
          chatId: thread.id,
          myPhone: phone,
          otherPhone: thread.otherParticipant(phone),
          otherName: thread.otherName(phone),
        ),
      );
    case NotificationTarget.ratingGiven:
      // A reply to a rating the reader GAVE (0460; the owner, 15 Nov 2026: «… and when reply push a notifcation to the one who got
      // replied»): the rated person's ratings page, read only, on that rating, its reply drawn under it, as their profile opens it
      // ([publicRatingsPage]). Through the door `rated`, which answers the rating's own rater alone: a guest has none, and a rating
      // taken down, its person gone, an id that is not the API's or a read that fails open nothing.
      final String phone = context.read<NotificationsCubit>().phone;
      if (phone.isEmpty || phone == 'guest' || !isApiId(id)) return null;
      final PublicProfileStore profiles = PublicProfileApi.shared;
      final PublicProfile? rated = await _quietly(() => profiles.load(ProfileDoor.rated, id));
      if (rated == null) return null;
      return publicRatingsPage(profiles, ProfileDoor.rated, id,
          name: rated.name, seed: rated.ratings, imageUrl: rated.imageUrl ?? '', focusId: id);
    case NotificationTarget.complaint:
      // A party's own case, by its id (TAP GAP part 2): the door answers the complainant and the
      // account it is against, and 404s anyone else, so a stranger is told it is not available.
      final String phone = context.read<NotificationsCubit>().phone;
      final MyComplaintCase? found = isApiId(id) ? await _quietly(() => MyComplaintCaseApi.shared.read(id)) : null;
      return found == null
          ? null
          : MyComplaintCasePage(complaint: found, caseId: id, phone: phone == 'guest' ? '' : phone);
    case NotificationTarget.account:
      // The welcome: the reader's own account, «حسابي», as a page of its own.
      final String phone = context.read<NotificationsCubit>().phone;
      if (phone.isEmpty || phone == 'guest') return null;
      return Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, kProfileTabTitle),
        body: ProfilePage(phone: phone),
      );
    case NotificationTarget.myProperties:
    case NotificationTarget.myListings:
    case NotificationTarget.myAds:
    case NotificationTarget.myRequests:
    case NotificationTarget.myPortfolio:
    case NotificationTarget.myChats:
    case NotificationTarget.myClosedChats:
    case NotificationTarget.ratings:
    case NotificationTarget.myOffers:
      // The reader's own list (NOTIFY-ALL C): a guest has none, and an account not yet loaded is
      // told it is not available rather than shown someone's empty list.
      final String phone = context.read<NotificationsCubit>().phone;
      final UsersCubit users = context.read<UsersCubit>();
      final UserModel? me = users.currentUserModel;
      if (phone.isEmpty || phone == 'guest' || me == null) return null;
      return ownListFor(targetType, me, users, phone, targetId: targetId);
    default:
      final Widget? queue = moderatorQueueFor(targetType);
      if (queue == null) return null;
      // A queue opens only for a listed moderator, behind the same second factor as the الإدارة
      // tab; anyone else is told it is not available, as the site does.
      if (!Moderators.drawsTab()) return null;
      final SponsoredCubit sponsored = context.read<SponsoredCubit>();
      final PropertiesCubit properties = context.read<PropertiesCubit>();
      final UsersCubit users = context.read<UsersCubit>();
      return MultiBlocProvider(
        providers: [
          BlocProvider<SponsoredCubit>.value(value: sponsored),
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: ModeratorGate(showBack: true, child: queue),
      );
  }
}

/// The moderation queue a no-id target names — the الإدارة hub's own screens — or `null` for
/// anything that is not a queue.
Widget? moderatorQueueFor(String? targetType) {
  switch (targetType) {
    case NotificationTarget.propertyQueue:
      return const PropertyQueueApiPage();
    case NotificationTarget.listingQueue:
      return const ListingQueueApiPage();
    case NotificationTarget.adQueue:
      return const AdQueueApiPage();
    case NotificationTarget.reportQueue:
      return const ReportQueueApiPage();
    case NotificationTarget.projectQueue:
      return const RequestQueueApiPage();
    case NotificationTarget.verificationQueue:
      return const VerificationQueueApiPage();
    case NotificationTarget.complaintQueue:
      return const ComplaintQueueApiPage();
    default:
      return null;
  }
}

/// A read whose failure is "nothing to open", as the cubits' own loaders take it.
/// The reader's own list a NOTIFY-ALL C notice names, as «حسابي» opens it; null for anything else. [targetId] is read by the
/// ratings place alone: a notice of one rating (0458) opens the page on it, with the box to answer it.
Widget? ownListFor(String? targetType, UserModel me, UsersCubit users, String phone, {String? targetId}) {
  switch (targetType) {
    case NotificationTarget.myProperties:
      return MyPropertiesPage(user: me);
    case NotificationTarget.myListings:
      return MyListingsPage(user: me);
    case NotificationTarget.myAds:
      return MySponsoredAdsPage(user: me);
    case NotificationTarget.myRequests:
      // «مشاريعي», as «حسابي» opens it: the same screen, with its way back and its «أضف مشروع» (the review of C1b, L-1: this route used to
      // build its own Scaffold with no button, so a push and the profile's row landed on two different pages). The button is the customer's:
      // an account that cannot publish a project (a contractor's) gets the list alone. The form is the one «حسابي» opens.
      return Builder(
        builder: (BuildContext context) => MyProjectsPage(
          onAdd: me.wasCustomer ? () => showAskServiceSheet(context, cubit: users, user: me) : null,
        ),
      );
    case NotificationTarget.myPortfolio:
      return ProfileProjectsPage(cubit: users);
    case NotificationTarget.myChats:
      return ChatsPage(myPhone: phone);
    case NotificationTarget.myClosedChats:
      // A chat that closed with its listing (0447, «تم إغلاق الإعلان» / «تم إغلاق المشروع»): the chats page on «مغلقة».
      return ChatsPage(myPhone: phone, initialState: ChatTabState.closed);
    case NotificationTarget.ratings:
      // Every rating the reader was given, as the rating card on the profile opens it (S-R); on the one a notice names, with the
      // box to answer it (0458; the owner, 15 Nov 2026: «… a banner with reply to this notifcation»).
      return RatingsPage(seed: me.ratings, replierImageUrl: me.imageUrl, focusId: NotificationTarget.namesARating(targetType, targetId) ? targetId : null);
    case NotificationTarget.myOffers:
      // «عروضي», as «حسابي» opens it (ProfilePage._openMyOffers), with the account's own cubit: a project quoted on that was
      // hidden, closed or deleted, «عادت الطلبات», the other party away or back (0451). It reads its first page when shown, and
      // again when shown again or a push is heard (ReadsAgainWhenShown).
      return BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage());
  }
  return null;
}

/// Whether a notice of [type] on a board [project] is about the contractor's own quote, and so opens «عرضي على هذا
/// المشروع» rather than the project (the owner, 16 Nov 2026). `applicationUpdate` is the quote's own news: accepted, not
/// accepted, a counter-price, a site visit. `serviceRequested` is work under way (a plan, a stage) and also an
/// invitation to quote: the quote's page only when the contractor has a quote there, one read on tap. A FINISHED
/// project's news (`requestUpdate` or `system` on a project completed or closed: «تم إنجاز المشروع», «اكتمل المشروع … قيّم
/// تعاملك مع العميل», «تم إلغاء المشروع … ويمكنك الآن تقييمه», a rating reminder) opens the quote's page too when there is
/// a quote: the rating card lives there, and the project page draws no quote since 16 Nov (e2e D3). Every other kind (the
/// project edited or reopened; a new project) opens the project.
/// Whether a notice of [type] on the reader's own [project] is about its offers, and so opens «العروض على هذا المشروع»
/// rather than the project (the owner, 17 Nov 2026, first-hand: «make a new page for the offers … instead of them being
/// in the bottom of the project details page»; a tap opens the exact place, 14 Nov). `applicationUpdate` is an offer's
/// own news to its customer: one updated or withdrawn, a counter-price or its answer, a site visit asked or confirmed.
/// `serviceRequested` is «عرض جديد على طلبك» while the project is open; once somebody is hired it is the work (a plan, a
/// stage, its photos), which the project page holds. Every other kind (published, closed, completed, edited, a rating)
/// opens the project.
bool opensProjectOffers(NotificationType? type, AskedService project) =>
    type == NotificationType.applicationUpdate || (type == NotificationType.serviceRequested && project.isOpen);

Future<bool> opensMyQuote(UsersCubit users, NotificationType? type, AskedService project) async {
  if (type == NotificationType.applicationUpdate) return true;
  final bool finishedNews = (type == NotificationType.requestUpdate || type == NotificationType.system) &&
      (project.status == AskedServiceStatus.completed || project.status == AskedServiceStatus.closed);
  if (type != NotificationType.serviceRequested && !finishedNews) return false;
  return await _quietly(() => users.loadMyApplication(project)) != null;
}

Future<T?> _quietly<T>(Future<T?> Function() read) async {
  try {
    return await read();
  } catch (e) {
    debugPrint('NotificationsPage: a target read failed: $e');
    return null;
  }
}
