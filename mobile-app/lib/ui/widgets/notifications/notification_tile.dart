// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/quotes/minute_clock.dart' show MinuteClock;

/// Icon that stands for one notification type.
IconData notificationTypeIcon(NotificationType type) {
  switch (type) {
    case NotificationType.newRating:
      return Icons.star_rounded;
    case NotificationType.newComment:
      return Icons.mode_comment_outlined;
    case NotificationType.serviceRequested:
      return Icons.assignment_outlined;
    // A project on offer rather than one already under way: the same family as
    // the icon above, deliberately, because both are about a project.
    case NotificationType.matchingProject:
      return Icons.work_outline;
    case NotificationType.goodInterest:
      return Icons.shopping_bag_outlined;
    case NotificationType.applicationUpdate:
      return Icons.how_to_reg_outlined;
    case NotificationType.requestUpdate:
      return Icons.update_outlined;
    case NotificationType.contactRequest:
      return Icons.phone_in_talk_outlined;
    case NotificationType.newMessage:
      return Icons.forum_outlined;
    case NotificationType.sponsoredAdUpdate:
      return Icons.campaign_outlined;
    case NotificationType.propertyUpdate:
      return Icons.home_work_outlined;
    case NotificationType.listingUpdate:
      return Icons.inventory_2_outlined;
    case NotificationType.system:
      return Icons.info_outline;
    case NotificationType.dealProposed:
      return Icons.handshake_outlined;
    case NotificationType.dealConfirmed:
      return Icons.task_alt_outlined;
    case NotificationType.dealDeclined:
      return Icons.highlight_off_outlined;
    case NotificationType.propertyRated:
      return Icons.star_outline_rounded;
    // The administration: its own shield, not the generic notice's circle, so that a decision about your content is not
    // mistaken for a welcome message.
    case NotificationType.moderation:
      return Icons.admin_panel_settings_outlined;
    // A project's milestone: a flag on the way, as the milestones page draws them.
    case NotificationType.projectMilestone:
      return Icons.flag_outlined;
  }
}

/// Accent colour for one notification type. Kept close to the app palette so
/// the inbox still reads as the same product.
Color notificationTypeColor(NotificationType type) {
  switch (type) {
    case NotificationType.newRating:
      return const Color(0xFFE0A612);
    case NotificationType.newComment:
      return const Color(0xFF2E6FA8);
    case NotificationType.serviceRequested:
      return MyStyles.c2;
    case NotificationType.matchingProject:
      return MyStyles.c2;
    case NotificationType.goodInterest:
      return const Color(0xFFC1612B);
    case NotificationType.applicationUpdate:
      return const Color(0xFF2F8F5B);
    case NotificationType.requestUpdate:
      return const Color(0xFF7A5AA8);
    case NotificationType.contactRequest:
      return const Color(0xFF1F7A8C);
    case NotificationType.newMessage:
      return const Color(0xFF2E6FA8);
    // The amber the sponsored strip badges itself with, so a row about an
    // announcement is recognisably about the same thing as the card it opens.
    case NotificationType.sponsoredAdUpdate:
      return const Color(0xFFB8860B);
    // The brand green: a listing is content, not a placement, and its inbox
    // row should read like the section it opens.
    case NotificationType.propertyUpdate:
      return MyStyles.c2;
    // The same brand green as a property decision, and for the same reason:
    // both rows open a board of your own content, not a placement.
    case NotificationType.listingUpdate:
      return MyStyles.c2;
    case NotificationType.system:
      return const Color(0xFF5B6B60);
    // The property deal: a question (the brand green), the yes (the approval green), the no, and the star the rating row
    // already wears (newRating's amber).
    case NotificationType.dealProposed:
      return MyStyles.c2;
    case NotificationType.dealConfirmed:
      return const Color(0xFF2F8F5B);
    case NotificationType.dealDeclined:
      return const Color(0xFFB3402B);
    case NotificationType.propertyRated:
      return const Color(0xFFE0A612);
    // The administration's plum: no other row wears it, and it is neither the refusal's red nor the approval's green because the
    // type carries both kinds of decision.
    case NotificationType.moderation:
      return const Color(0xFF8E3B5A);
    case NotificationType.projectMilestone:
      return const Color(0xFF2E7D5B);
  }
}

/// What a notice of one rating offers, on its row and on its banner (0458; the owner, 15 Nov 2026: «when a user get a rating show
/// them a notifcation and a banner with reply to this notifcation»). It opens what a tap opens: the rating, with the box to answer it.
const String kNoticeReply = 'رد';

/// The «رد» a notice of one rating carries ([kNoticeReply]): a small button that does what the tap on the notice does.
class NoticeReplyButton extends StatelessWidget {
  const NoticeReplyButton({super.key, required this.onPressed, this.color});

  final VoidCallback? onPressed;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final Color tint = color ?? MyStyles.c2;
    return TextButton.icon(
      key: const ValueKey<String>('notice-reply'),
      onPressed: onPressed,
      style: TextButton.styleFrom(
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 2.h),
        minimumSize: Size.zero,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        backgroundColor: tint.withValues(alpha: 0.1),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
      ),
      icon: Icon(Icons.reply, size: 14.r, color: tint),
      label: Text(kNoticeReply, style: TextStyle(fontSize: 12.r, color: tint, fontWeight: FontWeight.bold)),
    );
  }
}

/// Sticky-looking header introducing one calendar day's notifications.
class NotificationDayHeader extends StatelessWidget {
  const NotificationDayHeader({super.key, required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(4.w, 14.h, 4.w, 8.h),
      child: Row(
        children: [
          Container(
            width: 4.w,
            height: 16.h,
            decoration: BoxDecoration(
              color: MyStyles.c2,
              borderRadius: BorderRadius.circular(4.r),
            ),
          ),
          SizedBox(width: 8.w),
          Text(
            label,
            style: MyStyles.textMedium.copyWith(
              color: MyStyles.c2,
              fontSize: 14.r,
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Container(
              height: 1,
              color: MyStyles.c2.withValues(alpha: 0.18),
            ),
          ),
        ],
      ),
    );
  }
}

/// One inbox row.
///
/// Unread entries are opaque white with a coloured leading rail and a dot;
/// read ones fade back into the page so the difference survives a glance
/// without relying on colour alone.
class NotificationTile extends StatelessWidget {
  const NotificationTile({
    super.key,
    required this.notification,
    required this.onTap,
    this.busy = false,
  });

  final NotificationModel notification;
  final VoidCallback onTap;

  /// A deep link for this row is being resolved.
  final bool busy;

  @override
  Widget build(BuildContext context) {
    final bool unread = !notification.read;
    final Color accent = notificationTypeColor(notification.type);

    return Semantics(
      // Screen readers otherwise announce nothing about the read state.
      label: unread ? 'إشعار غير مقروء' : 'إشعار مقروء',
      button: true,
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          onTap: busy ? null : onTap,
          borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
          child: Container(
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
            decoration: BoxDecoration(
              color: unread
                  ? Colors.white
                  : Colors.white.withValues(alpha: 0.55),
              borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
              border: Border.all(
                color: unread
                    ? accent.withValues(alpha: 0.55)
                    : Colors.transparent,
                width: unread ? 1.2 : 0,
              ),
              boxShadow: unread ? HomeStyle.softShadow : null,
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: EdgeInsets.all(8.r),
                  decoration: BoxDecoration(
                    color: accent.withValues(alpha: unread ? 0.16 : 0.08),
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Icon(
                    notificationTypeIcon(notification.type),
                    size: 18.r,
                    color: accent.withValues(alpha: unread ? 1 : 0.6),
                  ),
                ),
                SizedBox(width: 10.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        notification.title,
                        textAlign: TextAlign.start,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: MyStyles.textMedium.copyWith(
                          fontSize: 14.r,
                          color: unread ? Colors.black : Colors.black54,
                          fontWeight:
                              unread ? FontWeight.bold : FontWeight.w500,
                        ),
                      ),
                      if (notification.body.isNotEmpty) ...[
                        SizedBox(height: 4.h),
                        Text(
                          notification.body,
                          textAlign: TextAlign.start,
                          maxLines: 3,
                          overflow: TextOverflow.ellipsis,
                          style: MyStyles.textsmall.copyWith(
                            fontSize: 12.r,
                            color: unread ? Colors.black87 : Colors.black45,
                          ),
                        ),
                      ],
                      SizedBox(height: 6.h),
                      Row(
                        children: [
                          Icon(
                            Icons.schedule,
                            size: 12.r,
                            color: Colors.black38,
                          ),
                          SizedBox(width: 4.w),
                          // Each minute while the inbox is shown (F-sweep F38).
                          MinuteClock(
                            builder: (BuildContext _, DateTime now) => Text(
                              arabicRelativeTime(notification.createdAt, now: now),
                              style: MyStyles.textsmall.copyWith(
                                fontSize: 11.r,
                                color: Colors.black45,
                              ),
                            ),
                          ),
                          // A notice of one rating offers its answer (0458): the same place the tap opens, said as «رد».
                          if (NotificationTarget.namesARating(notification.targetType, notification.targetId)) ...[
                            SizedBox(width: 10.w),
                            NoticeReplyButton(onPressed: busy ? null : onTap),
                          ] else if (notification.hasTarget) ...[
                            SizedBox(width: 10.w),
                            Text(
                              'اضغط للعرض',
                              style: MyStyles.textsmall.copyWith(
                                fontSize: 11.r,
                                color: MyStyles.c2.withValues(alpha: 0.8),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                SizedBox(
                  width: 16.r,
                  height: 16.r,
                  child: busy
                      ? SizedBox(
                          width: 14.r,
                          height: 14.r,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: MyStyles.c2,
                          ),
                        )
                      : unread
                          ? Center(
                              child: Container(
                                width: 9.r,
                                height: 9.r,
                                decoration: BoxDecoration(
                                  color: accent,
                                  shape: BoxShape.circle,
                                ),
                              ),
                            )
                          : const SizedBox.shrink(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The red panel revealed behind a row while it is being swiped away.
class NotificationDismissBackground extends StatelessWidget {
  const NotificationDismissBackground({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 20.w),
      decoration: BoxDecoration(
        color: Colors.redAccent.withValues(alpha: 0.85),
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Icon(Icons.delete_outline, color: Colors.white, size: 20.r),
          Text(
            'حذف',
            style: MyStyles.textsmall.copyWith(fontSize: 13.r),
          ),
        ],
      ),
    );
  }
}
