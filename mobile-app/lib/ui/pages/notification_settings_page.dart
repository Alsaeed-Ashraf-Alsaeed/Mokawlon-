// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../logic/notifications_prefs/notification_prefs.dart';
import '../../styles/app_theme.dart';

/// "إعدادات الإشعارات".
///
/// This screen exists because the app started sending more. Publishing one
/// project now notifies every contractor (the best fits that it suits their trade), which is
/// the point — but a مقاول عام in Riyadh could reasonably see that several
/// times a day, and an app that cannot be turned down is an app that gets its
/// notifications disabled wholesale at the OS level, taking the ones that
/// matter with them.
///
/// Three switches and two fixed rows, not one switch per type. The wire enum has
/// many values and several are implementation detail; these are the questions
/// somebody actually has an opinion about, plus the two things nobody may switch
/// off (the messages, and the administration's decisions), each with its own
/// reason on the screen. See [NotificationChannel].
class NotificationSettingsPage extends StatefulWidget {
  const NotificationSettingsPage({Key? key}) : super(key: key);

  @override
  State<NotificationSettingsPage> createState() =>
      _NotificationSettingsPageState();
}

class _NotificationSettingsPageState extends State<NotificationSettingsPage> {
  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'إعدادات الإشعارات'),
        body: SafeArea(
          top: false,
          child: AnimatedBuilder(
            animation: NotificationPrefs.instance,
            builder: (BuildContext context, Widget? _) => ListView(
              padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
              children: <Widget>[
                for (final NotificationChannel channel
                    in NotificationChannel.values)
                  _row(channel),
                SizedBox(height: 18.h),
                _honestyNote(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _row(NotificationChannel channel) {
    final bool enabled = NotificationPrefs.instance.isEnabled(channel);
    // Why the switch will not move, said in the channel's own words: the messages' reason (a person waits for your answer) is
    // untrue of a moderator's decision, so there is one reason per channel and not one sentence for every fixed row.
    final String? whyFixed = channel.whyFixed;

    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.outlinedCard,
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(channel.label,
                    textAlign: TextAlign.right,
                    style: AppTheme.title.copyWith(fontSize: 14.r)),
                SizedBox(height: 3.h),
                Text(
                  whyFixed == null
                      ? channel.description
                      // Says why the switch will not move, instead of letting a
                      // dead control look like a bug.
                      : '${channel.description} — $whyFixed',
                  textAlign: TextAlign.right,
                  style: AppTheme.caption.copyWith(height: 1.5),
                ),
              ],
            ),
          ),
          SizedBox(width: 8.w),
          Switch(
            value: enabled,
            activeThumbColor: AppTheme.accent,
            onChanged: channel.canMute
                ? (bool next) =>
                    NotificationPrefs.instance.setMuted(channel, !next)
                : null,
          ),
        ],
      ),
    );
  }

  /// States the limit rather than hiding it.
  ///
  /// Push is sent by the API's worker, which is never told this preference,
  /// so muting filters on arrival: the
  /// inbox row and the in-app banner go, the delivery does not. A user who
  /// still sees a lock-screen banner after switching something off deserves to
  /// know why, or they will reasonably conclude the setting is broken.
  Widget _honestyNote() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.info_outline, size: 16.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'الإعدادات هنا تخص هذا الجهاز، وتخفي الإشعارات من داخل التطبيق. '
              'لإيقاف تنبيهات النظام نهائيًا استخدم إعدادات الإشعارات في جهازك.',
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.6),
            ),
          ),
        ],
      ),
    );
  }
}
