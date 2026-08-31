import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart' show isGuestUser, userPhone;
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/sponsored/sponsored_card.dart';
import 'each_worker_page.dart';

/// One sponsored announcement in full.
///
/// Everything the card had to leave out: the body, every photo, the trades, the
/// contact buttons, and the publisher — with a tap on their avatar opening
/// their real account rather than the snapshot copied onto the ad.
///
/// It is also where the Guideline 1.2 controls live for this surface. An ad is
/// user-written text shown above every feed, so it carries the same ⋮ report /
/// block menu that a listing, a request, a profile and a gallery photo do, with
/// its own [ReportedContentKind] so a moderator is looking at the placement
/// rather than at the account behind it.
class SponsoredAdPage extends StatefulWidget {
  const SponsoredAdPage({super.key, required this.ad});

  final SponsoredAd ad;

  @override
  State<SponsoredAdPage> createState() => _SponsoredAdPageState();
}

class _SponsoredAdPageState extends State<SponsoredAdPage> {
  SponsoredAd get ad => widget.ad;

  /// Set while the avatar tap is fetching the publisher's live account, so the
  /// row can show it is doing something and cannot be tapped twice.
  bool _openingProfile = false;

  bool get _isMine => ad.publisherPhone.isNotEmpty &&
      (ad.publisherPhone == userPhone);

  /// Whether this viewer may take the ad down.
  ///
  /// The author and the admins, which is the same pair every other deletable
  /// surface in the app allows — see `asked_services_page.dart` and
  /// `goodes_page.dart`, which both read `Moderators.contains` beside an
  /// ownership test.
  bool get _canDelete =>
      _isMine || (!isGuestUser && Moderators.contains(userPhone));

  @override
  void initState() {
    super.initState();
    // Deduplicated per device and never counts the author's own visit, so this
    // is at most one write per user per ad, ever. Unawaited: a view counter
    // must not hold up the page it is counting.
    context.read<SponsoredCubit>().registerAdView(ad);
  }

  // ------------------------------------------------------------------ actions

  /// Opens the publisher's real account.
  ///
  /// One document read, on tap, rather than trusting [SponsoredAd.publisherName]
  /// and [SponsoredAd.publisherImageUrl] — those are a snapshot taken when the
  /// ad was published and may be months stale. More importantly the profile
  /// screen needs the whole account (rating, verification, portfolio, services),
  /// none of which is on the ad.
  Future<void> _openPublisher() async {
    if (_openingProfile || ad.publisherPhone.isEmpty) return;
    setState(() => _openingProfile = true);

    final UsersCubit usersCubit = context.read<UsersCubit>();
    final NavigatorState navigator = Navigator.of(context);
    UserModel? publisher;
    try {
      publisher = await usersCubit.getEachWorkerDataFromCubit(ad.publisherPhone);
    } catch (_) {
      publisher = null;
    }

    if (!mounted) return;
    setState(() => _openingProfile = false);

    if (publisher == null || publisher.phone.isEmpty) {
      // A deleted account, or a customer — customers have no profile page, and
      // routing to one built from a phone number produced a contractor screen
      // for somebody who is not a contractor.
      showAlertToast('حساب المعلن غير متاح', context);
      return;
    }
    navigator.push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: EachWorkerPage(worker: publisher!),
        ),
      ),
    );
  }

  Future<void> _call() async {
    await openExternalUri(
      context,
      Uri.parse('tel:${ad.callablePhone}'),
      failureMessage: 'تعذر فتح تطبيق الاتصال',
    );
  }

  Future<void> _whatsApp() async {
    await openExternalUri(
      context,
      whatsAppUri(
        phone: ad.callablePhone,
        message: 'السلام عليكم، بخصوص إعلانكم في مقاولون: ${ad.title}',
      ),
      failureMessage: 'تعذر فتح واتساب، تأكد من تثبيته',
    );
  }

  Future<void> _delete() async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الإعلان',
      message: 'سيتم حذف هذا الإعلان نهائيًا. لا يمكن التراجع عن هذا الإجراء.',
      confirmText: 'حذف',
    );
    if (!confirmed || !mounted) return;

    final NavigatorState navigator = Navigator.of(context);
    final bool ok = await context.read<SponsoredCubit>().deleteAd(ad);
    if (!mounted) return;
    if (!ok) {
      showAlertToast('تعذر حذف الإعلان', context);
      return;
    }
    showDoneToast('تم حذف الإعلان', context);
    navigator.pop();
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        'إعلان ممول',
        actions: <Widget>[
          if (_canDelete)
            IconButton(
              tooltip: 'حذف',
              onPressed: _delete,
              icon: Icon(Icons.delete_outline,
                  size: 22.r, color: Colors.redAccent),
            ),
          ModerationMenu(
            authorPhone: ad.publisherPhone,
            authorName: ad.publisherName,
            kind: ReportedContentKind.sponsoredAd,
            contentId: ad.id,
            contentSummary: ad.title,
            iconColor: AppTheme.textPrimary,
            // Blocking the advertiser makes the ad they are looking at
            // disappear from every feed behind this screen, so staying here to
            // read it would be incoherent.
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: ListView(
        padding: EdgeInsets.only(bottom: 32.h),
        children: <Widget>[
          if (ad.hasImages) _gallery(),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                _publisherHeader(),
                SizedBox(height: 14.h),
                _disclosure(),
                SizedBox(height: 12.h),
                Text(
                  ad.title,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 19.r,
                    height: 1.4,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                SizedBox(height: 10.h),
                _facts(),
                SizedBox(height: 16.h),
                Text(
                  ad.details,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 14.r,
                    height: 1.8,
                    color: AppTheme.textPrimary,
                  ),
                ),
                if (ad.services.isNotEmpty) ...<Widget>[
                  SizedBox(height: 16.h),
                  _trades(),
                ],
                SizedBox(height: 22.h),
                if (!_isMine) _contactButtons(),
                if (_isMine) _ownerNote(),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Every photo, tappable into the full-screen viewer the requests already use.
  Widget _gallery() {
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: SitePhotoStrip(urls: ad.images),
    );
  }

  /// The disclosure, restated at the top of the page.
  ///
  /// The card carried a badge; somebody arriving here from a notification never
  /// saw that card. This is the one place the app explains in words what a
  /// sponsored announcement is and who wrote it — that it is placed by the
  /// advertiser, not recommended by مقاولون.
  Widget _disclosure() {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: SponsoredPalette.wash,
        borderRadius: BorderRadius.circular(12.r),
        border: Border.all(color: SponsoredPalette.edge),
      ),
      child: Row(
        children: <Widget>[
          Icon(Icons.campaign, size: 18.r, color: SponsoredPalette.ink),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              'إعلان ممول — المحتوى من نشر المعلن وليس توصية من مقاولون',
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 11.r,
                height: 1.5,
                color: SponsoredPalette.deepInk,
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// The chips under the title: direction, city, price, and the view count for
  /// the author.
  Widget _facts() {
    return Wrap(
      alignment: WrapAlignment.end,
      spacing: 6.w,
      runSpacing: 6.h,
      children: <Widget>[
        if (_isMine && ad.views > 0)
          AppChip(label: '${ad.views} مشاهدة', icon: Icons.visibility_outlined),
        if (ad.hasPrice)
          AppChip(label: ad.price, icon: Icons.sell_outlined),
        if (ad.location.trim().isNotEmpty)
          AppChip(label: ad.location, icon: Icons.location_on_outlined),
        SponsoredKindChip(kind: ad.kind),
      ],
    );
  }

  Widget _trades() {
    return Wrap(
      alignment: WrapAlignment.end,
      spacing: 6.w,
      runSpacing: 6.h,
      children: <Widget>[
        for (final String trade in ad.services)
          AppChip(label: trade, icon: Icons.handyman_outlined),
      ],
    );
  }

  /// The publisher, at the top, laid out the way a post names its author.
  ///
  /// Moved here from the bottom of the page. Underneath the body it was a
  /// footnote — the reader had already decided what they thought of the ad
  /// before finding out whose it was. Every feed a reader has ever used names
  /// the author first, and for an advertisement that ordering is not just
  /// convention: who is speaking is part of what is being claimed.
  ///
  /// The whole row is the tap target, not only the circle. A 46pt avatar is a
  /// small thing to hit for the one navigation this page offers, and somebody
  /// reaching for "who is this?" aims at the name as readily as at the picture.
  Widget _publisherHeader() {
    return InkWell(
      borderRadius: AppTheme.radius,
      onTap: _openingProfile ? null : _openPublisher,
      child: Row(
        children: <Widget>[
          if (_openingProfile)
            SizedBox(
              width: 18.r,
              height: 18.r,
              child: CircularProgressIndicator(
                strokeWidth: 2,
                color: AppTheme.accent,
              ),
            )
          else
            Icon(Icons.chevron_left, size: 22.r, color: AppTheme.accent),
          const Spacer(),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Text(
                ad.publisherName.trim().isEmpty
                    ? 'أحد المستخدمين'
                    : ad.publisherName,
                textAlign: TextAlign.right,
                style: TextStyle(
                  fontSize: 15.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
              SizedBox(height: 2.h),
              Text(
                'عرض حساب المعلن',
                style: TextStyle(fontSize: 12.r, color: AppTheme.accent),
              ),
            ],
          ),
          SizedBox(width: 12.w),
          Container(
            padding: EdgeInsets.all(2.r),
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              border: Border.all(color: AppTheme.tint, width: 2),
            ),
            child: ClipOval(
              child: RemoteImage(
                url: ad.publisherImageUrl,
                width: 46.r,
                height: 46.r,
                fallbackIcon: Icons.person,
                backgroundColor: AppTheme.tint,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _contactButtons() {
    return Row(
      children: <Widget>[
        Expanded(
          child: _action(
            label: 'واتساب',
            icon: Icons.chat,
            color: const Color(0xFF25D366),
            onTap: _whatsApp,
          ),
        ),
        SizedBox(width: 10.w),
        Expanded(
          child: _action(
            label: 'اتصال',
            icon: Icons.phone,
            color: AppTheme.accent,
            onTap: _call,
          ),
        ),
      ],
    );
  }

  Widget _action({
    required String label,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return SizedBox(
      height: 46.h,
      child: ElevatedButton.icon(
        onPressed: onTap,
        icon: Icon(icon, size: 18.r, color: Colors.white),
        label: Text(
          label,
          style: TextStyle(
            fontSize: 14.r,
            fontWeight: FontWeight.bold,
            color: Colors.white,
          ),
        ),
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12.r),
          ),
        ),
      ),
    );
  }

  /// What the author sees where the contact buttons would be.
  ///
  /// Calling yourself is not an action, and an empty space there reads as a
  /// screen that failed to finish loading. This says which state the ad is in
  /// instead, which is the thing its author actually came to check.
  Widget _ownerNote() {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: AppTheme.outlinedCard,
      child: Row(
        children: <Widget>[
          Expanded(
            child: Text(
              _ownerStatusLine(),
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 12.r,
                height: 1.6,
                color: AppTheme.textSecondary,
              ),
            ),
          ),
          SizedBox(width: 8.w),
          Icon(Icons.info_outline, size: 18.r, color: AppTheme.textFaint),
        ],
      ),
    );
  }

  String _ownerStatusLine() {
    switch (ad.status) {
      case SponsoredAdStatus.pending:
        return 'هذا إعلانك، وهو قيد المراجعة. سيظهر للمستخدمين بعد اعتماده.';
      case SponsoredAdStatus.rejected:
        return ad.reviewNote.trim().isEmpty
            ? 'لم يتم اعتماد هذا الإعلان. يمكنك تعديله وإعادة إرساله.'
            : 'لم يتم اعتماد هذا الإعلان: ${ad.reviewNote}';
      case SponsoredAdStatus.approved:
        if (!ad.isActive) {
          return 'هذا إعلانك، وهو متوقف مؤقتًا ولا يظهر للمستخدمين.';
        }
        if (ad.isExpired) {
          return 'انتهت مدة عرض هذا الإعلان.';
        }
        final int? days = ad.daysRemaining;
        return days == null
            ? 'هذا إعلانك، وهو معروض الآن في الصفحة الرئيسية.'
            : 'هذا إعلانك، وهو معروض الآن. متبقٍ $days يومًا.';
    }
  }
}
