// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/notifications_page.dart';

/// Bell icon with an unread badge - the entry point to the inbox.
///
/// Reads its count from [NotificationsCubit], which keeps one capped listener
/// for the whole app; dropping several of these on different screens costs
/// nothing extra.
///
/// Requires a [NotificationsCubit] above it in the tree, and
/// `NotificationsCubit.start(phone)` to have been called for the signed-in
/// user (see the integration notes).
class NotificationsBell extends StatelessWidget {
  const NotificationsBell({
    super.key,
    this.color,
    this.iconSize,
    this.onTap,
  });

  /// Defaults to [MyStyles.c2]; pass white when sitting on the deep green bar.
  final Color? color;
  final double? iconSize;

  /// Overrides the default "open the inbox" behaviour.
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final Color tint = color ?? MyStyles.c2;

    return BlocBuilder<NotificationsCubit, NotificationsStates>(
      // Only the badge state moves this widget; list pagination must not
      // rebuild it.
      buildWhen: (NotificationsStates previous, NotificationsStates current) =>
          current is NotificationsUnreadState,
      builder: (BuildContext context, NotificationsStates state) {
        final NotificationsCubit cubit = context.read<NotificationsCubit>();
        final int count = cubit.unreadCount;
        final bool capped = cubit.unreadCapped;
        final bool hasUnread = count > 0;

        return Semantics(
          button: true,
          label: hasUnread ? 'الإشعارات، $count غير مقروء' : 'الإشعارات',
          // `InkWell` asserts without a `Material` ancestor; the bell may be
          // dropped anywhere (an app bar, a plain header row), so it carries
          // its own.
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: onTap ?? () => openNotificationsPage(context),
              borderRadius: BorderRadius.circular(24.r),
              child: Padding(
                padding: EdgeInsets.all(8.r),
                child: Stack(
                  clipBehavior: Clip.none,
                  children: [
                    Icon(
                      hasUnread
                          ? Icons.notifications_active
                          : Icons.notifications_none,
                      size: iconSize ?? 24.r,
                      color: tint,
                    ),
                    if (hasUnread)
                      PositionedDirectional(
                        top: -4.h,
                        end: -6.w,
                        child: Container(
                          constraints: BoxConstraints(minWidth: 16.r),
                          padding: EdgeInsets.symmetric(
                            horizontal: 4.w,
                            vertical: 1.h,
                          ),
                          decoration: BoxDecoration(
                            color: Colors.redAccent,
                            borderRadius: BorderRadius.circular(10.r),
                            border: Border.all(color: Colors.white, width: 1.2),
                          ),
                          child: Text(
                            capped
                                ? '${NotificationsInbox.unreadBadgeCap}+'
                                : '$count',
                            // The badge is a numeral: keep it LTR so bidi
                            // reordering cannot turn "20+" into "+20".
                            textDirection: TextDirection.ltr,
                            textAlign: TextAlign.center,
                            style: MyStyles.textsmall.copyWith(
                              fontSize: 9.r,
                              fontWeight: FontWeight.bold,
                              height: 1.2,
                            ),
                          ),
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

/// The «الإشعارات» tab's red count (owner, 10 Nov 2026): the bell's own number, from the same
/// [NotificationsCubit], so the tab and the bell never disagree and the badge reads nothing of its own.
/// None at zero; «20+» past the inbox's cap, as the bell says it.
class NotificationsUnreadBadge extends StatelessWidget {
  const NotificationsUnreadBadge({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<NotificationsCubit, NotificationsStates>(
      buildWhen: (NotificationsStates previous, NotificationsStates current) =>
          current is NotificationsUnreadState,
      builder: (BuildContext context, NotificationsStates state) {
        final NotificationsCubit cubit = context.read<NotificationsCubit>();
        if (cubit.unreadCount <= 0) return child;
        return Badge(
          key: const ValueKey<String>('notificationsUnreadBadge'),
          backgroundColor: Colors.red.shade600,
          textColor: Colors.white,
          textStyle: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, height: 1),
          label: Text(
            cubit.unreadCapped ? '${NotificationsInbox.unreadBadgeCap}+' : '${cubit.unreadCount}',
            textDirection: TextDirection.ltr,
          ),
          child: child,
        );
      },
    );
  }
}

/// The inbox route's name, used to recognise it in [openNotificationsPage].
const String notificationsRouteName = 'notifications';

/// Pushes the inbox, carrying the existing [NotificationsCubit] into the new
/// route so it works whether the cubit is provided at the app root or lower
/// down the tree.
///
/// A no-op when the inbox is already the top route. Every push that is not a
/// chat message opens this screen, so a user who taps three notifications from
/// the tray used to get three identical copies of the inbox stacked on top of
/// each other and three back presses to escape. Named rather than compared by
/// type because a route gives its settings, not the widget it built.
///
/// "Already the top route" is read from the NAVIGATOR, not from the caller's own
/// route (`ModalRoute.of(context)` was this check's first form). That held only
/// for a context that sits inside a route, like the bell's; a push tap hands
/// over `PushService.navigatorKey`'s context, which is above every route, so the
/// check never matched there and a push tapped while the list was open stacked
/// another copy of it (found 10 Nov by a test that taps a push over the open
/// list). `popUntil` with a predicate that answers true at once pops nothing and
/// shows the top route.
Future<void> openNotificationsPage(BuildContext context) {
  final NavigatorState navigator = Navigator.of(context);
  bool onTop = false;
  navigator.popUntil((Route<dynamic> route) {
    onTop = route.settings.name == notificationsRouteName;
    return true;
  });
  if (onTop) return Future<void>.value();

  final NotificationsCubit cubit = context.read<NotificationsCubit>();
  return navigator.push(
    MaterialPageRoute<void>(
      settings: const RouteSettings(name: notificationsRouteName),
      builder: (BuildContext ctx) => BlocProvider<NotificationsCubit>.value(
        value: cubit,
        child: const NotificationsPage(),
      ),
    ),
  );
}
