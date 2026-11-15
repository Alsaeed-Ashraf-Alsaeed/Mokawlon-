// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/notification_model.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/motion.dart';
import 'notification_tile.dart';

/// The heads-up banner for a push that arrives while the app is open.
///
/// ## Why this exists at all
///
/// It is the one place the two platforms genuinely disagree. On iOS,
/// `setForegroundNotificationPresentationOptions(alert: true, ...)` makes the
/// system draw its own banner over the running app, so nothing here is needed.
/// On Android the FCM SDK deliberately does **not** post a tray notification
/// while the app is in the foreground — the message is handed to
/// `FirebaseMessaging.onMessage` and that is the end of it.
///
/// `PushService.onForegroundMessage` was the hook meant to catch that, and it
/// was declared and never assigned. So an Android user with the app open got
/// nothing at all: no banner, no sound, no tray entry. A chat message arriving
/// while they were two screens away was invisible until they went looking for
/// it, which is indistinguishable from the message never being sent.
///
/// This draws the missing banner in-app, in the app's own language and
/// direction, and routes a tap through exactly the same handler a real
/// notification tap uses.
///
/// ## One at a time
///
/// A burst of pushes must not stack banners down the screen. The entry is held
/// statically and replaced, so the newest message wins and the timer restarts.
class PushBanner {
  const PushBanner._();

  /// How long a banner stays before it retracts on its own.
  ///
  /// Matched to the Android heads-up dwell time so an in-app banner does not
  /// feel like a different species of notification from a real one.
  static const Duration dwell = Duration(seconds: 5);

  static OverlayEntry? _entry;
  static Timer? _timer;

  /// Shows [title]/[body] over whatever is on screen.
  ///
  /// A no-op when there is no [Overlay] to draw into — during a route
  /// transition, for instance. A dropped banner is not worth an exception: the
  /// inbox row and the unread badge are the durable record, and this is only
  /// the moment's notice.
  ///
  /// [overlay] is the overlay to draw into when the caller holds it. A push arrives with nothing but the NAVIGATOR's own context
  /// (`PushService.navigatorKey`), and the navigator's overlay lies BELOW that context, never above it, so a lookup from it finds
  /// nothing and the banner was silently dropped every time (12 Nov 2026: the first real push reached the owner's Pixel and
  /// drew nothing; test/push_banner_foreground_test.dart builds that wiring).
  ///
  /// [reply]: the banner of a notice of one rating carries «رد» (0458; the owner, 15 Nov 2026: «a banner with reply to this
  /// notifcation»), which does what the tap does — the rating, with the box to answer it.
  static void show(
    BuildContext context, {
    required String title,
    required String body,
    required NotificationType type,
    VoidCallback? onTap,
    OverlayState? overlay,
    bool reply = false,
  }) {
    final OverlayState? target = overlay ?? Overlay.maybeOf(context, rootOverlay: true);
    if (target == null) return;
    if (title.trim().isEmpty && body.trim().isEmpty) return;

    dismiss();

    final OverlayEntry entry = OverlayEntry(
      builder: (BuildContext ctx) => _PushBannerView(
        title: title,
        body: body,
        type: type,
        reply: reply,
        onTap: () {
          dismiss();
          onTap?.call();
        },
        onDismiss: dismiss,
      ),
    );

    _entry = entry;
    target.insert(entry);
    _timer = Timer(dwell, dismiss);
  }

  /// Retracts the current banner, if any. Safe to call repeatedly.
  static void dismiss() {
    _timer?.cancel();
    _timer = null;
    _entry?.remove();
    _entry = null;
  }
}

class _PushBannerView extends StatefulWidget {
  const _PushBannerView({
    required this.title,
    required this.body,
    required this.type,
    required this.onTap,
    required this.onDismiss,
    this.reply = false,
  });

  final String title;
  final String body;
  final NotificationType type;
  final VoidCallback onTap;
  final VoidCallback onDismiss;
  final bool reply;

  @override
  State<_PushBannerView> createState() => _PushBannerViewState();
}

class _PushBannerViewState extends State<_PushBannerView>
    with SingleTickerProviderStateMixin {
  late final AnimationController controller = AnimationController(
    vsync: this,
    duration: AppMotion.medium,
  )..forward();

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Color accent = notificationTypeColor(widget.type);

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Align(
        alignment: Alignment.topCenter,
        child: SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, -1),
            end: Offset.zero,
          ).animate(
            CurvedAnimation(parent: controller, curve: Curves.easeOutCubic),
          ),
          child: SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(10.w, 8.h, 10.w, 0),
              // Swipe up to get rid of it, the way a real heads-up behaves.
              child: Dismissible(
                key: const ValueKey<String>('push-banner'),
                direction: DismissDirection.up,
                onDismissed: (_) => widget.onDismiss(),
                child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    onTap: widget.onTap,
                    borderRadius: BorderRadius.circular(14.r),
                    child: Container(
                      padding: EdgeInsets.all(12.r),
                      decoration: BoxDecoration(
                        color: AppTheme.card,
                        borderRadius: BorderRadius.circular(14.r),
                        border: Border.all(color: accent.withValues(alpha: 0.3)),
                        boxShadow: <BoxShadow>[
                          BoxShadow(
                            color: Colors.black.withValues(alpha: 0.16),
                            blurRadius: 16,
                            offset: const Offset(0, 4),
                          ),
                        ],
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Container(
                            width: 34.r,
                            height: 34.r,
                            decoration: BoxDecoration(
                              color: accent.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(10.r),
                            ),
                            child: Icon(
                              notificationTypeIcon(widget.type),
                              size: 18.r,
                              color: accent,
                            ),
                          ),
                          SizedBox(width: 10.w),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisSize: MainAxisSize.min,
                              children: <Widget>[
                                Text(
                                  widget.title,
                                  textAlign: TextAlign.right,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTheme.title.copyWith(fontSize: 13.r),
                                ),
                                if (widget.body.trim().isNotEmpty) ...<Widget>[
                                  SizedBox(height: 2.h),
                                  Text(
                                    widget.body,
                                    textAlign: TextAlign.right,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTheme.caption
                                        .copyWith(height: 1.45),
                                  ),
                                ],
                              ],
                            ),
                          ),
                          if (widget.reply) ...<Widget>[
                            SizedBox(width: 8.w),
                            Padding(
                              padding: EdgeInsets.only(top: 4.h),
                              child: NoticeReplyButton(onPressed: widget.onTap, color: accent),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
