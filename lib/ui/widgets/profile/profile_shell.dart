import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

/// Presentation primitives for "حسابي".
///
/// The profile screen is a *profile*, not a settings form: this file holds the
/// header, the grouped cards and the bottom-sheet frame that every editing
/// flow is pushed into, so the main scroll stays scannable.
///
/// The app runs with the default (LTR) directionality and simulates RTL by
/// hand, so rows put the icon on the trailing (right) edge and text is
/// end-aligned; paddings are always `EdgeInsetsDirectional`.

/// A titled group of [ProfileTile]s - "الملف الشخصي", "خدماتي", ...
class ProfileGroup extends StatelessWidget {
  const ProfileGroup({
    super.key,
    required this.title,
    required this.children,
  });

  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final List<Widget> rows = <Widget>[];
    for (int i = 0; i < children.length; i++) {
      if (i > 0) {
        rows.add(Divider(
          height: 1.h,
          thickness: 1,
          color: Colors.black.withValues(alpha: 0.06),
          indent: 14.w,
          endIndent: 14.w,
        ));
      }
      rows.add(children[i]);
    }

    return Padding(
      padding: EdgeInsetsDirectional.fromSTEB(
        HomeStyle.pagePaddingH,
        0,
        HomeStyle.pagePaddingH,
        16.h,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: EdgeInsetsDirectional.only(bottom: 8.h, end: 4.w),
            child: Text(
              title,
              textAlign: TextAlign.end,
              textDirection: TextDirection.rtl,
              style: MyStyles.textMedium.copyWith(
                color: MyStyles.c2,
                fontSize: 15.r,
              ),
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
              boxShadow: HomeStyle.softShadow,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: rows,
            ),
          ),
        ],
      ),
    );
  }
}

/// One row inside a [ProfileGroup]: trailing chevron, text block, leading icon
/// chip on the right (the visual "start" of an Arabic row).
class ProfileTile extends StatelessWidget {
  const ProfileTile({
    super.key,
    required this.title,
    required this.icon,
    this.value,
    this.onTap,
    this.busy = false,
    this.destructive = false,
    this.showChevron = true,
    this.trailing,
  });

  final String title;
  final IconData icon;

  /// Current value shown under the title (e.g. the saved hourly rate).
  final String? value;
  final VoidCallback? onTap;
  final bool busy;
  final bool destructive;
  final bool showChevron;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final Color accent = destructive ? Colors.red.shade700 : MyStyles.c2;

    Widget lead;
    if (busy) {
      lead = SizedBox(
        width: 18.r,
        height: 18.r,
        child: CircularProgressIndicator(strokeWidth: 2, color: accent),
      );
    } else if (trailing != null) {
      lead = trailing!;
    } else if (showChevron && onTap != null) {
      lead = Icon(
        Icons.chevron_left,
        size: 22.r,
        color: Colors.black.withValues(alpha: 0.35),
      );
    } else {
      lead = SizedBox(width: 4.w);
    }

    return InkWell(
      borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
      onTap: busy ? null : onTap,
      child: Padding(
        padding: EdgeInsetsDirectional.symmetric(
          horizontal: 14.w,
          vertical: 13.h,
        ),
        child: Row(
          children: [
            lead,
            Expanded(
              child: Padding(
                padding: EdgeInsetsDirectional.only(start: 10.w, end: 10.w),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      title,
                      textAlign: TextAlign.end,
                      textDirection: TextDirection.rtl,
                      style: MyStyles.textsmall.copyWith(
                        color: destructive ? accent : Colors.black87,
                        fontSize: 13.r,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (value != null && value!.trim().isNotEmpty) ...[
                      SizedBox(height: 3.h),
                      Text(
                        value!,
                        textAlign: TextAlign.end,
                        textDirection: TextDirection.rtl,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: MyStyles.textsmall.copyWith(
                          color: Colors.black54,
                          fontSize: 11.r,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            Container(
              padding: EdgeInsetsDirectional.all(7.r),
              decoration: BoxDecoration(
                color: destructive
                    ? Colors.red.withValues(alpha: 0.10)
                    : MyStyles.c1,
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Icon(icon, size: 18.r, color: accent),
            ),
          ],
        ),
      ),
    );
  }
}

/// The profile header: avatar (tap to change), name (tap to edit), role, city
/// and - for contractors - rating / completed jobs / hourly rate.
class ProfileHeaderCard extends StatelessWidget {
  const ProfileHeaderCard({
    super.key,
    required this.user,
    required this.isGuest,
    required this.uploadingAvatar,
    required this.onChangeAvatar,
    required this.onEditName,
  });

  final UserModel? user;
  final bool isGuest;
  final bool uploadingAvatar;
  final VoidCallback onChangeAvatar;
  final VoidCallback onEditName;

  bool get _isContractor => !isGuest && user != null && !user!.wasCustomer;

  String get _roleLabel {
    if (isGuest || user == null) return 'زائر';
    return user!.wasCustomer ? 'عميل' : 'مقاول';
  }

  String get _ratingLabel {
    final UserModel? u = user;
    if (u == null) return '—';
    final num? rating = u.commulativeRating;
    if (u.assessments.isEmpty || rating == null || !rating.isFinite) {
      return 'جديد';
    }
    return rating.toStringAsFixed(1);
  }

  @override
  Widget build(BuildContext context) {
    final UserModel? u = user;

    return Container(
      margin: EdgeInsetsDirectional.symmetric(
        horizontal: HomeStyle.pagePaddingH,
      ),
      padding: EdgeInsetsDirectional.symmetric(horizontal: 14.w, vertical: 18.h),
      decoration: HomeStyle.card(image: HomeStyle.texture),
      child: Column(
        children: [
          _buildAvatar(u),
          SizedBox(height: 12.h),
          InkWell(
            borderRadius: BorderRadius.circular(10.r),
            onTap: (isGuest || u == null) ? null : onEditName,
            child: Padding(
              padding: EdgeInsetsDirectional.symmetric(
                horizontal: 8.w,
                vertical: 4.h,
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (!isGuest && u != null) ...[
                    Icon(
                      Icons.edit,
                      size: 15.r,
                      color: Colors.white.withValues(alpha: 0.75),
                    ),
                    SizedBox(width: 6.w),
                  ],
                  Flexible(
                    child: Text(
                      isGuest ? 'زائر' : ((u?.name ?? '').trim().isEmpty
                          ? 'بدون اسم'
                          : u!.name),
                      textAlign: TextAlign.center,
                      textDirection: TextDirection.rtl,
                      overflow: TextOverflow.ellipsis,
                      style: MyStyles.textMedium.copyWith(fontSize: 17.r),
                    ),
                  ),
                ],
              ),
            ),
          ),
          SizedBox(height: 6.h),
          _rolePill(),
          SizedBox(height: 8.h),
          _cityRow(u),
          if (_isContractor) ...[
            SizedBox(height: 14.h),
            Container(
              padding: EdgeInsetsDirectional.symmetric(vertical: 10.h),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.28),
                borderRadius: BorderRadius.circular(12.r),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: _stat(
                      'سعر الساعة',
                      (u?.hourlyRate ?? '').trim().isEmpty
                          ? '—'
                          : '${u!.hourlyRate.trim()} ريال',
                      Icons.attach_money,
                    ),
                  ),
                  _statDivider(),
                  Expanded(
                    child: _stat(
                      'أعمال منجزة',
                      '${u?.jobsDone.length ?? 0}',
                      Icons.done_all,
                    ),
                  ),
                  _statDivider(),
                  Expanded(
                    child: _stat('التقييم', _ratingLabel, Icons.star),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _statDivider() => Container(
        width: 1,
        height: 26.h,
        color: Colors.white.withValues(alpha: 0.2),
      );

  Widget _stat(String label, String value, IconData icon) {
    return Column(
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Flexible(
              child: Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                textAlign: TextAlign.center,
                style: MyStyles.textsmall.copyWith(
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            SizedBox(width: 4.w),
            Icon(icon, size: 14.r, color: Colors.orange),
          ],
        ),
        SizedBox(height: 2.h),
        Text(
          label,
          textAlign: TextAlign.center,
          textDirection: TextDirection.rtl,
          style: MyStyles.textsmall.copyWith(
            fontSize: 10.r,
            color: Colors.white70,
          ),
        ),
      ],
    );
  }

  Widget _rolePill() {
    return Container(
      padding: EdgeInsetsDirectional.symmetric(horizontal: 12.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        _roleLabel,
        textDirection: TextDirection.rtl,
        style: MyStyles.textsmall.copyWith(fontSize: 11.r),
      ),
    );
  }

  Widget _cityRow(UserModel? u) {
    final String city = isGuest
        ? 'لم تسجل الدخول'
        : ((u?.location ?? '').trim().isEmpty ? 'لم تحدد المدينة' : u!.location);

    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Flexible(
          child: Text(
            city,
            textAlign: TextAlign.center,
            textDirection: TextDirection.rtl,
            overflow: TextOverflow.ellipsis,
            style: MyStyles.textsmall.copyWith(
              fontSize: 12.r,
              color: Colors.white70,
            ),
          ),
        ),
        SizedBox(width: 5.w),
        Icon(Icons.location_on_outlined, size: 15.r, color: Colors.white70),
      ],
    );
  }

  Widget _buildAvatar(UserModel? u) {
    if (isGuest || u == null) {
      return CircleAvatar(
        backgroundColor: Colors.black26,
        radius: 42.r,
        child: Icon(Icons.person, size: 42.r, color: Colors.orange),
      );
    }

    return SizedBox(
      width: 92.r,
      height: 92.r,
      child: Stack(
        children: [
          // RemoteAvatar already degrades to an asset / icon when the network
          // image fails - Storage is currently answering 402 for every file.
          RemoteAvatar(
            url: u.imageUrl,
            radius: 44.r,
            backgroundColor: Colors.black54,
            fallbackAsset: u.wasCustomer
                ? 'assets/images/owner1.png'
                : 'assets/images/const.png',
          ),
          if (uploadingAvatar)
            Positioned.fill(
              child: Center(
                child: SizedBox(
                  width: 28.r,
                  height: 28.r,
                  child: const CircularProgressIndicator(
                    color: Colors.deepOrangeAccent,
                    strokeWidth: 2.5,
                  ),
                ),
              ),
            )
          else
            PositionedDirectional(
              bottom: 0,
              start: 0,
              child: InkWell(
                onTap: onChangeAvatar,
                child: CircleAvatar(
                  backgroundColor: Colors.black87,
                  radius: 16.r,
                  child: Icon(
                    Icons.add_a_photo,
                    size: 17.r,
                    color: Colors.orange,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Shown to guests instead of controls that would only fail on them.
class ProfileGuestCard extends StatelessWidget {
  const ProfileGuestCard({super.key, required this.onSignIn});

  final VoidCallback onSignIn;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsetsDirectional.fromSTEB(
        HomeStyle.pagePaddingH,
        0,
        HomeStyle.pagePaddingH,
        16.h,
      ),
      padding: EdgeInsetsDirectional.symmetric(horizontal: 16.w, vertical: 18.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
        boxShadow: HomeStyle.softShadow,
      ),
      child: Column(
        children: [
          Icon(Icons.lock_outline, size: 34.r, color: MyStyles.c2),
          SizedBox(height: 10.h),
          Text(
            'سجل الدخول لاستخدام حسابك',
            textAlign: TextAlign.center,
            textDirection: TextDirection.rtl,
            style: MyStyles.textMedium.copyWith(
              color: MyStyles.c2,
              fontSize: 15.r,
            ),
          ),
          SizedBox(height: 6.h),
          Text(
            'أنت تتصفح كزائر. سجل الدخول لتتمكن من نشر طلباتك و سلعك و تعديل بيانات حسابك.',
            textAlign: TextAlign.center,
            textDirection: TextDirection.rtl,
            style: MyStyles.textsmall.copyWith(
              color: Colors.black54,
              fontSize: 12.r,
            ),
          ),
          SizedBox(height: 14.h),
          SizedBox(
            width: double.infinity,
            height: 40.h,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: MyStyles.c2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
              onPressed: onSignIn,
              child: Text(
                'تسجيل الدخول',
                textDirection: TextDirection.rtl,
                style: MyStyles.textsmall.copyWith(fontSize: 13.r),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Inline, non-blocking failure message used inside sheets and sub-pages.
///
/// A write that failed must never look like it succeeded, so every flow shows
/// this instead of popping with a success toast.
class ProfileErrorBanner extends StatelessWidget {
  const ProfileErrorBanner({super.key, required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      margin: EdgeInsetsDirectional.only(bottom: 10.h),
      padding: EdgeInsetsDirectional.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: Colors.red.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(10.r),
        border: Border.all(color: Colors.red.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Text(
              message,
              textAlign: TextAlign.end,
              textDirection: TextDirection.rtl,
              style: MyStyles.textsmall.copyWith(
                color: Colors.red.shade700,
                fontSize: 12.r,
              ),
            ),
          ),
          SizedBox(width: 8.w),
          Icon(Icons.error_outline, size: 18.r, color: Colors.red.shade700),
        ],
      ),
    );
  }
}

/// Frame every editing flow is shown in: a rounded, keyboard-aware bottom
/// sheet with a title, a scrollable body and a pinned primary action.
class ProfileSheet extends StatelessWidget {
  const ProfileSheet({
    super.key,
    required this.title,
    required this.icon,
    required this.children,
    this.subtitle,
  });

  final String title;
  final String? subtitle;
  final IconData icon;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsetsDirectional.only(
        bottom: MediaQuery.viewInsetsOf(context).bottom,
      ),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadiusDirectional.vertical(
            top: Radius.circular(22.r),
          ),
        ),
        padding: EdgeInsetsDirectional.fromSTEB(16.w, 10.h, 16.w, 18.h),
        child: SafeArea(
          top: false,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: Container(
                    width: 42.w,
                    height: 4.h,
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(4.r),
                    ),
                  ),
                ),
                SizedBox(height: 14.h),
                Row(
                  children: [
                    const Expanded(child: SizedBox()),
                    Flexible(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            title,
                            textAlign: TextAlign.end,
                            textDirection: TextDirection.rtl,
                            style: MyStyles.textMedium.copyWith(
                              color: MyStyles.c2,
                              fontSize: 15.r,
                            ),
                          ),
                          if (subtitle != null) ...[
                            SizedBox(height: 2.h),
                            Text(
                              subtitle!,
                              textAlign: TextAlign.end,
                              textDirection: TextDirection.rtl,
                              style: MyStyles.textsmall.copyWith(
                                color: Colors.black54,
                                fontSize: 11.r,
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Container(
                      padding: EdgeInsetsDirectional.all(7.r),
                      decoration: BoxDecoration(
                        color: MyStyles.c1,
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                      child: Icon(icon, size: 18.r, color: MyStyles.c2),
                    ),
                  ],
                ),
                SizedBox(height: 16.h),
                ...children,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Opens [builder] in the standard profile bottom sheet.
///
/// Returns `true` only when the flow completed a successful write.
Future<bool> openProfileSheet(
  BuildContext context,
  WidgetBuilder builder,
) async {
  final bool? done = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    backgroundColor: Colors.transparent,
    builder: builder,
  );
  return done ?? false;
}

/// Image attachment control used by the "add a good" / "add a project" flows.
class ProfileImagePicker extends StatelessWidget {
  const ProfileImagePicker({
    super.key,
    required this.imageUrl,
    required this.busy,
    required this.onPick,
    required this.label,
    this.fallbackIcon,
  });

  final String imageUrl;
  final bool busy;
  final VoidCallback onPick;
  final String label;
  final IconData? fallbackIcon;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: SizedBox(
            height: 40.h,
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: MyStyles.c2),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
              onPressed: busy ? null : onPick,
              child: busy
                  ? SizedBox(
                      width: 18.r,
                      height: 18.r,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: MyStyles.c2,
                      ),
                    )
                  : Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Text(
                          imageUrl.isEmpty ? label : 'تغيير الصورة',
                          textDirection: TextDirection.rtl,
                          style: MyStyles.textsmall.copyWith(
                            color: MyStyles.c2,
                            fontSize: 12.r,
                          ),
                        ),
                        SizedBox(width: 6.w),
                        Icon(Icons.add_a_photo, size: 16.r, color: MyStyles.c2),
                      ],
                    ),
            ),
          ),
        ),
        SizedBox(width: 10.w),
        ClipRRect(
          borderRadius: BorderRadius.circular(10.r),
          child: RemoteImage(
            url: imageUrl,
            width: 46.r,
            height: 46.r,
            fallbackIcon: fallbackIcon ?? Icons.image_outlined,
          ),
        ),
      ],
    );
  }
}
