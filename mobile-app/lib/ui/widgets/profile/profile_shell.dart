// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';

// Presentation primitives for "حسابي".
//
// The profile screen is a *profile*, not a settings form: this file holds the
// header, the grouped cards and the bottom-sheet frame that every editing
// flow is pushed into, so the main scroll stays scannable.
//
// The app runs with the default (LTR) directionality and simulates RTL by
// hand, so rows put the icon on the trailing (right) edge and text is
// end-aligned; paddings are always `EdgeInsetsDirectional`.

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
              textAlign: TextAlign.right,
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
      // `chevron_right`, not `chevron_left`. Material's directional icons
      // carry `matchTextDirection: true`, so this one is *drawn* pointing left
      // under RTL — which is the direction "open this" travels here. Naming
      // the left one instead used to give the same picture only because the
      // app resolved as LTR; see the `locale:` note in `main.dart`.
      lead = Icon(
        Icons.chevron_right,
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
        // Icon box, then the labels, then the chevron — logical order, so RTL
        // puts the icon on the right and the chevron out on the left.
        child: Row(
          children: [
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
            Expanded(
              child: Padding(
                padding: EdgeInsetsDirectional.only(start: 10.w, end: 10.w),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      textAlign: TextAlign.start,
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
                        textAlign: TextAlign.start,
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
            lead,
          ],
        ),
      ),
    );
  }
}

/// The profile header: avatar, name, role, city and — for contractors — rating /
/// completed jobs / hourly rate. It shows and edits nothing: the photo and the
/// name are changed on «ملفي الشخصي» (owner, 10 Nov 2026: "this has to be in a
/// profile edit page under a button called my profile"). The avatar still shows
/// the upload's spinner, which may outlast that page.
///
/// Rewritten as an ordinary profile header. It used to be the dark textured
/// `back.jpg` slab with white text, sitting on a light-green page — the last
/// screen in the app still drawing the old look, and the reason "حسابي" felt
/// like a different app from every other tab. The avatar was also a 92pt box
/// holding a 44r `CircleAvatar`, so the image sat off-centre inside its own
/// frame and the camera badge floated away from the edge it was meant to hug.
///
/// Now: white ground, one centred circular avatar with the camera badge on its
/// rim, the name under it, and the numbers in a quiet tinted strip.
/// «أعمال منجزة» on the account's own card: the server's count when it served one, else the
/// document's list when it holds any, else «—» — `/me` carried no count, and a 0 there read as
/// «you have done nothing» to a contractor with jobs on his public page (the full walk, 9 Nov).
String jobsDoneLabel(UserModel? u) {
  if (u == null) return '—';
  if (u.jobsDoneCount == null && u.jobsDone.isEmpty) return '—';
  return '${u.jobsDoneTotal}';
}

class ProfileHeaderCard extends StatelessWidget {
  const ProfileHeaderCard({
    super.key,
    required this.user,
    required this.isGuest,
    required this.uploadingAvatar,
    this.onChangePhoto,
  });

  final UserModel? user;
  final bool isGuest;
  final bool uploadingAvatar;

  /// The shortcut on the avatar (owner, 12 Nov 2026: "user can change their image in the app by the settings and add a icon on the
  /// avatar as a short cut"): a camera on the avatar that opens the same photo change as the «الصورة الشخصية» row of «ملفي الشخصي».
  /// Null draws no camera, and a guest has none either: there is nothing of theirs to change. It is the card's ONE door (the name
  /// is still changed on «ملفي الشخصي»), and it is off while a photo is uploading.
  final VoidCallback? onChangePhoto;

  bool get _isContractor => !isGuest && user != null && !user!.wasCustomer;

  String get _roleLabel {
    if (isGuest || user == null) return 'زائر';
    return user!.wasCustomer ? 'صاحب مشروع أو عقار' : 'مقاول';
  }

  String get _ratingLabel {
    final UserModel? u = user;
    if (u == null) return '—';
    final num? rating = u.commulativeRating;
    // The aggregate decides, not the legacy `assessments` array: post-
    // migration reviews live in the subcollection and the array stays empty,
    // so gating on it showed a contractor with a 4.8 across seven lifecycle
    // reviews as "جديد" on their own حسابي while every other surface
    // (ContractorCard, EachWorkerPage) showed the 4.8.
    if (rating == null || !rating.isFinite || rating <= 0) {
      return 'جديد';
    }
    return rating.toStringAsFixed(1);
  }

  @override
  Widget build(BuildContext context) {
    final UserModel? u = user;
    final String name = isGuest
        ? 'زائر'
        : ((u?.name ?? '').trim().isEmpty ? 'بدون اسم' : u!.name);

    return Container(
      margin: EdgeInsetsDirectional.symmetric(
        horizontal: HomeStyle.pagePaddingH,
      ),
      padding: EdgeInsetsDirectional.symmetric(horizontal: 16.w, vertical: 22.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        children: [
          _buildAvatar(u),
          SizedBox(height: 14.h),
          Padding(
            padding: EdgeInsetsDirectional.symmetric(
              horizontal: 8.w,
              vertical: 4.h,
            ),
            child: Text(
              name,
              textAlign: TextAlign.center,
              textDirection: TextDirection.rtl,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 19.r,
                fontWeight: FontWeight.bold,
                color: AppTheme.textPrimary,
              ),
            ),
          ),
          SizedBox(height: 8.h),
          _rolePill(),
          SizedBox(height: 8.h),
          _cityRow(u),
          if (_isContractor) ...[
            SizedBox(height: 18.h),
            Container(
              padding: EdgeInsetsDirectional.symmetric(vertical: 12.h),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(12.r),
                border: Border.all(color: AppTheme.border),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: _stat(
                      'سعر الساعة',
                      (u?.hourlyRate ?? '').trim().isEmpty
                          ? '—'
                          : '${u!.hourlyRate.trim()} ريال',
                      Icons.payments_outlined,
                    ),
                  ),
                  _statDivider(),
                  Expanded(
                    child: _stat(
                      'أعمال منجزة',
                      jobsDoneLabel(u),
                      Icons.done_all,
                    ),
                  ),
                  _statDivider(),
                  Expanded(
                    child: _stat(RatingKind.project.ratingOf, _ratingLabel, Icons.star_rounded),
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
        height: 28.h,
        color: AppTheme.border,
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
                style: TextStyle(
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
            ),
            SizedBox(width: 4.w),
            Icon(icon, size: 14.r, color: AppTheme.accent),
          ],
        ),
        SizedBox(height: 3.h),
        Text(
          label,
          textAlign: TextAlign.center,
          textDirection: TextDirection.rtl,
          style: TextStyle(fontSize: 10.5.r, color: AppTheme.textSecondary),
        ),
      ],
    );
  }

  Widget _rolePill() {
    return Container(
      padding: EdgeInsetsDirectional.symmetric(horizontal: 12.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        _roleLabel,
        textDirection: TextDirection.rtl,
        style: TextStyle(
          fontSize: 11.5.r,
          fontWeight: FontWeight.bold,
          color: AppTheme.accent,
        ),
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
            style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary),
          ),
        ),
        SizedBox(width: 5.w),
        Icon(Icons.location_on_outlined,
            size: 15.r, color: AppTheme.textFaint),
      ],
    );
  }

  /// One circle, sized by the avatar itself, with the upload's spinner over it
  /// while a new photo is on its way. No camera badge: the photo is changed on
  /// «ملفي الشخصي».
  Widget _buildAvatar(UserModel? u) {
    final double diameter = 96.r;

    Widget circle;
    if (isGuest || u == null) {
      circle = CircleAvatar(
        radius: diameter / 2,
        backgroundColor: AppTheme.tint,
        child: Icon(Icons.person, size: diameter * 0.5, color: AppTheme.accent),
      );
    } else {
      // RemoteAvatar already degrades to an asset / icon when the network
      // image fails — Storage is currently answering 402 for every file.
      circle = RemoteAvatar(
        url: u.imageUrl,
        radius: diameter / 2,
        backgroundColor: AppTheme.tint,
        fallbackAsset: u.wasCustomer
            ? 'assets/images/owner1.png'
            : 'assets/images/const.png',
      );
    }

    final bool offered = onChangePhoto != null && !isGuest && u != null;
    final Widget avatar = SizedBox(
      width: diameter,
      height: diameter,
      child: Stack(
        clipBehavior: Clip.none,
        children: [
          // A ring in the page's own green, so the avatar reads as a portrait
          // rather than a floating cut-out.
          Container(
            width: diameter,
            height: diameter,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: AppTheme.tint, width: 3),
            ),
            child: ClipOval(child: circle),
          ),
          if (uploadingAvatar)
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: Colors.black.withValues(alpha: 0.45),
                ),
                child: Center(
                  child: SizedBox(
                    width: 26.r,
                    height: 26.r,
                    child: const CircularProgressIndicator(
                      color: Colors.white,
                      strokeWidth: 2.5,
                    ),
                  ),
                ),
              ),
            ),
          if (offered)
            PositionedDirectional(
              bottom: 0,
              end: 0,
              child: Container(
                key: const ValueKey<String>('profileAvatarCamera'),
                width: 32.r,
                height: 32.r,
                decoration: BoxDecoration(
                  color: AppTheme.accent,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 2.5),
                ),
                child: Icon(Icons.photo_camera_outlined, size: 16.r, color: Colors.white),
              ),
            ),
        ],
      ),
    );
    if (!offered) return avatar;
    return Semantics(
      button: true,
      label: 'تغيير الصورة الشخصية',
      child: GestureDetector(
        key: const ValueKey<String>('profileAvatarChange'),
        behavior: HitTestBehavior.opaque,
        onTap: uploadingAvatar ? null : onChangePhoto,
        child: avatar,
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
              textAlign: TextAlign.right,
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
                // Icon leads the sheet's heading, then the title block, then
                // the slack — logical order, so RTL puts both against the
                // right edge. See the `locale:` note in `main.dart`.
                Row(
                  children: [
                    Container(
                      padding: EdgeInsetsDirectional.all(7.r),
                      decoration: BoxDecoration(
                        color: MyStyles.c1,
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                      child: Icon(icon, size: 18.r, color: MyStyles.c2),
                    ),
                    SizedBox(width: 8.w),
                    Flexible(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            title,
                            textAlign: TextAlign.right,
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
                              textAlign: TextAlign.right,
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
                    const Expanded(child: SizedBox()),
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
