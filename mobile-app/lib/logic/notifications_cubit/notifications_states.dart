// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/models/notification_model.dart';

/// States emitted by `NotificationsCubit`.
///
/// Two independent surfaces listen to this cubit - the bell badge and the inbox
/// page - so each one narrows with `buildWhen` to the state class it cares
/// about, exactly like the existing `UsersCubit` consumers do:
///
/// ```dart
/// BlocBuilder<NotificationsCubit, NotificationsStates>(
///   buildWhen: (previous, current) => current is NotificationsUnreadState,
///   ...
/// )
/// ```
abstract class NotificationsStates {}

class NotificationsInitialState extends NotificationsStates {}

/// First page in flight and nothing to show yet.
class NotificationsLoadingState extends NotificationsStates {}

/// The inbox list, in every non-empty situation.
///
/// [error] is what separates "there is genuinely nothing more to load" from
/// "the fetch blew up": [completed] alone conflated the two in the older
/// pagination states, so an offline page looked identical to the end of a list.
/// It carries a code (`unavailable`, `permission-denied`, ...) when set — the
/// API's refusal as `NotificationsCubit._describeError` words it.
class NotificationsLoadedState extends NotificationsStates {
  final List<NotificationModel> notifications;

  /// No further pages on the server.
  final bool completed;

  /// A page request is in flight below the already-rendered items.
  final bool loadingMore;

  final String? error;

  NotificationsLoadedState({
    required this.notifications,
    required this.completed,
    this.loadingMore = false,
    this.error,
  });

  bool get hasError => error != null;

  bool get isEmpty => notifications.isEmpty;
}

/// The first page failed and there is nothing cached to fall back on.
class NotificationsErrorState extends NotificationsStates {
  /// The API's refusal as a code (`NotificationsCubit._describeError`) where
  /// there is one, otherwise the exception text.
  final String error;

  NotificationsErrorState(this.error);
}

/// Badge-only update: the unread count changed.
class NotificationsUnreadState extends NotificationsStates {
  final int unreadCount;

  /// `true` when the real total may exceed [unreadCount] (the capped badge
  /// query hit its limit), so the UI renders `20+`.
  final bool capped;

  NotificationsUnreadState({required this.unreadCount, required this.capped});
}

/// A write failed.
///
/// Surfaced as its own state rather than swallowed in a bare `catch (e) {}`, so
/// the UI can tell the user that "mark all as read" or a delete did not stick
/// instead of silently showing a stale list.
class NotificationsActionFailureState extends NotificationsStates {
  /// Which cubit method failed, for logging and for choosing the message.
  final String operation;

  /// The API's refusal as a code (`NotificationsCubit._describeError`) where
  /// there is one, otherwise the exception text.
  final String error;

  NotificationsActionFailureState({
    required this.operation,
    required this.error,
  });
}
