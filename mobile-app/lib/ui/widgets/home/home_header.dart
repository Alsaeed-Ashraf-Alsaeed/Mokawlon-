// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart';
import 'package:real_state/ui/widgets/require_sign_in.dart' show kSignInLabel, signInFromGuest;

/// The feed's hero: who you are and what is waiting for you.
///
/// The home tab previously began at the status bar with a section title — no
/// greeting, and no way to reach the inbox at all. Everything here is content
/// the user already has (their name, their avatar, their unread count), so it
/// costs no extra request.
class HomeHeader extends StatelessWidget {
  const HomeHeader({super.key, required this.onOpenProfile});

  final VoidCallback onOpenProfile;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      // The greeting only moves when the profile itself does. Feed pagination
      // pushes a state on every page of every carousel, and rebuilding the
      // header for those would restart its entrance animation mid-scroll.
      buildWhen: (UserStates previous, UserStates current) =>
          current is UserDataStates || current is UserUpdated,
      builder: (BuildContext context, UserStates state) {
        final UserModel? user = context.read<UsersCubit>().currentUserModel;

        return Container(
          // The shell no longer insets its body, so the tint runs all the way
          // under the status bar and the greeting is padded clear of it here.
          // A header that stopped at the safe area left a white band above it
          // that read as a rendering fault.
          padding: EdgeInsets.fromLTRB(
            16.w,
            MediaQuery.paddingOf(context).top + 8.h,
            16.w,
            8.h,
          ),
          decoration: BoxDecoration(
            // A wash rather than a slab: the brand tint at the top fading into
            // the white page, so the feed below reads as a continuation of the
            // header instead of a panel stuck above it.
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: <Color>[
                AppTheme.tint.withValues(alpha: 0.55),
                AppTheme.tint.withValues(alpha: 0.14),
                Colors.white,
              ],
              // Weighted late: with only the greeting left in the header, an
              // evenly spread fade left a pale band of nothing under the name.
              stops: const <double>[0, 0.78, 1],
            ),
          ),
          child: _Greeting(user: user, onOpenProfile: onOpenProfile),
        );
      },
    );
  }
}

/// Avatar, time-of-day greeting and the inbox — or, for a guest, the reason to
/// create an account.
class _Greeting extends StatelessWidget {
  const _Greeting({required this.user, required this.onOpenProfile});

  final UserModel? user;
  final VoidCallback onOpenProfile;

  /// Arabic splits the day at noon, so there are two greetings rather than the
  /// three an English morning/afternoon/evening would give.
  static String get _timeOfDay =>
      DateTime.now().hour < 12 ? 'صباح الخير' : 'مساء الخير';

  /// The first word of the name. A full "شركة اعمار الصدارة للمقاولات العامة"
  /// wraps to three lines and buries the greeting under it.
  String get _shortName {
    final String full = (user?.name ?? '').trim();
    if (full.isEmpty) return '';
    final List<String> parts = full.split(RegExp(r'\s+'));
    return parts.length <= 2 ? full : '${parts[0]} ${parts[1]}';
  }

  @override
  Widget build(BuildContext context) {
    final bool guest = isGuestUser || user == null;

    return Row(
      children: <Widget>[
        PressableCard(
          onTap: onOpenProfile,
          scale: 0.93,
          child: Container(
            padding: EdgeInsets.all(2.r),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: Colors.white,
              boxShadow: HomeStyle.softShadow,
            ),
            child: RemoteAvatar(
              url: user?.imageUrl ?? '',
              radius: 23.r,
              backgroundColor: AppTheme.tint,
              // The account's own picture by its role, as «حسابي» draws it (item 13, 22 Nov); a guest has no role yet.
              fallbackAsset: switch (user?.wasCustomer) {
                null => 'assets/images/default.png',
                final bool customer => personPictureAsset(contractor: !customer),
              },
            ),
          ),
        ),
        SizedBox(width: 11.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                guest ? 'أهلًا بك في مقاولون' : _timeOfDay,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.r,
                  color: AppTheme.textSecondary,
                ),
              ),
              SizedBox(height: 2.h),
              Text(
                guest
                    ? 'سجّل دخولك للاستفادة من كل المزايا'
                    : (_shortName.isEmpty ? 'أهلًا بك' : _shortName),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: guest ? 12.5.r : 17.r,
                  fontWeight: guest ? FontWeight.w600 : FontWeight.bold,
                  color: guest ? AppTheme.accent : AppTheme.textPrimary,
                ),
              ),
            ],
          ),
        ),
        SizedBox(width: 8.w),
        if (guest) const _SignInChip() else const _InboxButton(),
      ],
    );
  }
}

/// The inbox, on a white disc so the bell reads as a control rather than as
/// decoration floating on the tint.
class _InboxButton extends StatelessWidget {
  const _InboxButton();

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: Colors.white,
        boxShadow: HomeStyle.softShadow,
      ),
      child: NotificationsBell(iconSize: 21.r),
    );
  }
}

/// Turns a guest into an account holder.
///
/// Takes the same route as signing out: the in-memory globals outlive a
/// `Phoenix.rebirth`, so clearing them is what makes the rebirth land on the
/// welcome screen rather than straight back on this feed.
class _SignInChip extends StatelessWidget {
  const _SignInChip();

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: () => signInFromGuest(context),
      scale: 0.94,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: AppTheme.accent,
          borderRadius: BorderRadius.circular(20.r),
          boxShadow: HomeStyle.softShadow,
        ),
        child: Text(
          kSignInLabel,
          style: TextStyle(
            fontSize: 12.r,
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
    );
  }
}
