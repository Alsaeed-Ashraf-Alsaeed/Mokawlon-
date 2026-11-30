// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../logic/notifications_prefs/notification_prefs.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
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
/// Five rows (four for a customer), not one row per type. The wire enum has
/// many values and several are implementation detail; these are the questions
/// somebody actually has an opinion about, plus the two things nobody could switch
/// off (the messages, and the administration's decisions), each with its own
/// reason on the screen. Before 30 Nov 2026 three of the rows had a switch that
/// moved and two were fixed; now every switch is shown ON and disabled (below).
/// See [NotificationChannel].
///
/// EVERY SWITCH IS DISABLED (the owner, 30 Nov 2026: «disable the buttons from the flutter side only so all the notifications can work
/// without switched off»): each row shows its switch ON with `onChanged: null`, for a customer and for a contractor, and every
/// notification always arrives ([NotificationPrefs]). The rows, their words and the note at the foot are as they were; nothing was added
/// (the owner, 30 Nov 2026: «nothing just disable nothing to be added»).
///
/// BY ROLE (the owner, 27 Nov 2026): a customer is never told of a new project, so he sees four rows, without «مشاريع جديدة»; a
/// contractor or a company sees all five ([NotificationChannel.visibleFor]). The role is the account's, read from the user cubit, which
/// can answer after the page is open: until it does the page draws the customer's list (a guest's too), and it draws again when a
/// contractor loads.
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
          // Draws again when the account arrives or changes ([UsersCubit] emits when the profile is read), as the Nafath page does.
          child: BlocBuilder<UsersCubit, UserStates>(
            builder: (BuildContext context, UserStates _) {
              final UserModel? me = context.read<UsersCubit>().currentUserModel;
              final bool contractor = me != null && !me.wasCustomer;
              return AnimatedBuilder(
                animation: NotificationPrefs.instance,
                builder: (BuildContext context, Widget? _) => ListView(
                  padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
                  children: <Widget>[
                    for (final NotificationChannel channel
                        in NotificationChannel.visibleFor(contractor: contractor))
                      _row(channel, contractor: contractor),
                    SizedBox(height: 18.h),
                    _honestyNote(),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _row(NotificationChannel channel, {required bool contractor}) {
    final bool enabled = NotificationPrefs.instance.isEnabled(channel);
    // Why the switch will not move, said in the channel's own words: the messages' reason (a person waits for your answer) is
    // untrue of a moderator's decision, so there is one reason per channel and not one sentence for every fixed row.
    final String? whyFixed = channel.whyFixed;
    final String description = channel.descriptionFor(contractor: contractor);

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
                      ? description
                      // Says why the switch will not move, for the two rows that have
                      // a reason. Every switch is disabled since 30 Nov 2026, and the
                      // other three give no reason: nothing was added (the owner).
                      : '$description — $whyFixed',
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
            // Every switch is ON and cannot be moved, for every role and every row (the owner, 30 Nov 2026: «disable the buttons from the
            // flutter side only so all the notifications can work without switched off»). Nothing is muted, whatever an older build stored.
            onChanged: null,
          ),
        ],
      ),
    );
  }

  /// States the limit rather than hiding it.
  ///
  /// Its drawn words are the owner's and stay exactly as they are (30 Nov 2026: «nothing just disable nothing to be added»). They
  /// were written when muting filtered on arrival, the inbox row and the in-app banner going while the delivery did not; since 30 Nov
  /// 2026 nothing is muted and no switch moves, so the first sentence describes what the switches used to do. The note stays all the
  /// same; the second sentence, about the device's own settings, is still true.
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
