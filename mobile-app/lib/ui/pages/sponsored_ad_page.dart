// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/api/api_messages.dart';
import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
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

  /// The server's word that this advert is the viewer's, where the advert cannot say ([_isMine]).
  bool _mineOnServer = false;

  bool get _isMine => ad.publisherPhone.isNotEmpty &&
      (ad.publisherPhone == userPhone);

  /// Whether this viewer may take the ad down.
  ///
  /// The author and the admins, which is the same pair every other deletable
  /// surface in the app allows — see `asked_services_page.dart` and
  /// `goodes_page.dart`, which both read `Moderators.contains` beside an
  /// ownership test.
  bool get _canDelete =>
      _isMine || (!isGuestUser && Moderators.canModerate(userPhone));

  /// Whether a delete here is a moderator's TAKEDOWN — a moderator, on an ad
  /// KNOWN to be somebody else's — rather than the publisher's own delete.
  ///
  /// Not `!_isMine`: on an API build the public reads withhold the publisher,
  /// so "not mine" there is "not known", and treating the unknown as a
  /// takedown sent a moderator's delete of their OWN announcement to Firestore
  /// with the API's id — nothing deleted, "done" on screen (rev, H4h-1 H1). An
  /// unknown owner takes the publisher's path, and the server refuses it if the
  /// announcement is not theirs.
  bool get _isTakedown =>
      !isGuestUser && Moderators.canModerate(userPhone) && ad.publisherPhone.isNotEmpty && !_isMine;

  @override
  void initState() {
    super.initState();
    // Deduplicated per device and never counts the author's own visit, so this
    // is at most one write per user per ad, ever. Unawaited: a view counter
    // must not hold up the page it is counting.
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    cubit.registerAdView(ad);
    // No call or WhatsApp on your own advert (the owner, 2 Nov 2026). An API advert names no
    // publisher, so the viewer's own door is asked once; only its 200 takes the bar away.
    if (!_isMine) {
      cubit.ownsOnServer(ad.id).then((bool mine) {
        if (mine && mounted) setState(() => _mineOnServer = true);
      });
    }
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

  /// Forwards the ad as a WhatsApp message — the advertiser's reach extended
  /// by the readers themselves, which is worth more to them than the placement.
  /// Composed from the ad document alone: no read, no write, and nothing in it
  /// the ad does not already show every user.
  Future<void> _share() async {
    final List<String> lines = <String>['إعلان من تطبيق مقاولون:', ''];
    lines.add(ad.title);
    if (ad.location.trim().isNotEmpty) {
      lines.add('المنطقة: ${ad.location.trim()}');
    }
    if (ad.hasPrice) {
      lines.add('السعر: ${ad.price}');
    }
    if (ad.callablePhone.trim().isNotEmpty) {
      lines.add('للتواصل: ${ad.callablePhone.trim()}');
    }

    await openExternalUri(
      context,
      whatsAppShareUri(message: lines.join('\n')),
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

    // The publisher's own delete goes to the API on an API build; a moderator's
    // takedown stays where the moderator's queue is (H4h-1, H4h-1b).
    final NavigatorState navigator = Navigator.of(context);
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    final bool ok = await cubit.deleteAd(ad, asModerator: _isTakedown);
    if (!mounted) return;
    if (!ok) {
      // Why, as «إعلاناتي»'s withdrawal says it through the same deleteAd: the cubit's failure,
      // its last emit before it answers false, in writeFailureText's words, where this page said
      // «تعذر حذف الإعلان» for every refusal (rev22, N-b on RUN-ENDED).
      final SponsoredStates state = cubit.state;
      showAlertToast(
          writeFailureText(state is SponsoredActionFailureState ? state.error : null, otherwise: 'تعذر حذف الإعلان'),
          context);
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
          IconButton(
            tooltip: 'مشاركة الإعلان',
            onPressed: _share,
            icon: Icon(Icons.share_outlined,
                size: 20.r, color: AppTheme.textPrimary),
          ),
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
      // Pinned under the scroll rather than buried at the end of it: calling
      // the advertiser is the entire point of the page, and the buttons stay
      // reachable however long the body or the gallery runs.
      // No number, no buttons: a new-backend advert published without one has
      // none to dial (the owner's answer BC), and its form says so (P-26).
      bottomNavigationBar: _isMine || _mineOnServer || ad.callablePhone.trim().isEmpty ? null : _contactBar(),
      // Reads top to bottom the way a reader actually takes an ad in: who is
      // speaking, the proof (photos), then the claim and its details. The
      // publisher used to sit *under* the gallery, so the first thing on
      // screen was an unattributed picture.
      body: ListView(
        padding: EdgeInsets.only(bottom: 24.h),
        children: <Widget>[
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                // Not where the publisher is withheld: the new backend names
                // nobody on a public advert (BC: no publisher card).
                if (ad.publisherPhone.isNotEmpty || ad.publisherName.trim().isNotEmpty) ...<Widget>[
                  _publisherCard(),
                  SizedBox(height: 10.h),
                ],
                _disclosure(),
              ],
            ),
          ),
          if (ad.hasImages) _gallery(),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(
                  ad.title,
                  textAlign: TextAlign.start,
                  style: TextStyle(
                    fontSize: 19.r,
                    height: 1.4,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                SizedBox(height: 10.h),
                _facts(),
                if (ad.details.trim().isNotEmpty) ...<Widget>[
                  SizedBox(height: 14.h),
                  _detailsCard(),
                ],
                if (ad.services.isNotEmpty) ...<Widget>[
                  SizedBox(height: 14.h),
                  _trades(),
                ],
                if (_isMine) ...<Widget>[
                  SizedBox(height: 18.h),
                  _ownerNote(),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Every photo, full-width and paged, tappable into the full-screen viewer.
  ///
  /// Replaces the request page's `SitePhotoStrip`, which this page used to
  /// borrow wholesale — its "صور الموقع" heading and thumbnail row made an
  /// advertisement's photography look like evidence attached to a work order.
  /// An ad's pictures are its shop window: one image at a time, as wide as the
  /// page allows.
  Widget _gallery() {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      child: _AdGallery(urls: ad.images),
    );
  }

  /// The body text, carded with a heading rather than floated loose on the
  /// page background where it read as a caption that had lost its image.
  Widget _detailsCard() {
    return Container(
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.notes_outlined, size: 16.r, color: AppTheme.accent),
              SizedBox(width: 6.w),
              Text(
                'تفاصيل الإعلان',
                style: TextStyle(
                  fontSize: 13.5.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent,
                ),
              ),
            ],
          ),
          SizedBox(height: 8.h),
          Text(
            ad.details,
            textAlign: TextAlign.start,
            style: TextStyle(
              fontSize: 14.r,
              height: 1.8,
              color: AppTheme.textPrimary,
            ),
          ),
        ],
      ),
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

  /// The publisher, first on the page, laid out the way a post names its
  /// author — avatar against the right edge (the RTL start), name beside it,
  /// the forward chevron at the far left.
  ///
  /// A card of its own rather than a loose row: it is the one navigation this
  /// page offers, and a bordered white tile above the amber disclosure is
  /// legible as "this is a button" in a way a floating name never was.
  ///
  /// The whole tile is the tap target, not only the circle. A 48pt avatar is a
  /// small thing to hit, and somebody reaching for "who is this?" aims at the
  /// name as readily as at the picture.
  Widget _publisherCard() {
    return Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(14.r),
      child: InkWell(
        borderRadius: BorderRadius.circular(14.r),
        onTap: _openingProfile ? null : _openPublisher,
        child: Container(
          padding: EdgeInsets.all(12.r),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(14.r),
            border: Border.all(color: AppTheme.border),
          ),
          child: Row(
            children: <Widget>[
              Container(
                padding: EdgeInsets.all(2.r),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: AppTheme.tint, width: 2),
                ),
                child: ClipOval(
                  child: RemoteImage(
                    url: ad.publisherImageUrl,
                    width: 48.r,
                    height: 48.r,
                    fallbackIcon: Icons.person,
                    backgroundColor: AppTheme.tint,
                  ),
                ),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      ad.publisherName.trim().isEmpty
                          ? 'أحد المستخدمين'
                          : ad.publisherName,
                      textAlign: TextAlign.start,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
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
              ),
              SizedBox(width: 8.w),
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
            ],
          ),
        ),
      ),
    );
  }

  /// The two contact actions, pinned to the bottom of the screen.
  ///
  /// WhatsApp first — in this market it is how the conversation actually
  /// starts, and under RTL "first" puts it against the right edge where the
  /// thumb rests. Both buttons carry the brand colour of the thing they open,
  /// so they are recognisable before they are read.
  Widget _contactBar() {
    return SafeArea(
      top: false,
      child: Container(
        padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
        decoration: BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: AppTheme.border)),
        ),
        child: Row(
          children: <Widget>[
            Expanded(
              child: _action(
                label: 'واتساب',
                icon: Icons.chat_outlined,
                color: const Color(0xFF25D366),
                onTap: _whatsApp,
              ),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: _action(
                label: 'اتصال',
                icon: Icons.phone_outlined,
                color: AppTheme.accent,
                onTap: _call,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _action({
    required String label,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return SizedBox(
      height: 50.h,
      child: ElevatedButton.icon(
        onPressed: onTap,
        icon: Icon(icon, size: 20.r, color: Colors.white),
        label: Text(
          label,
          style: TextStyle(
            fontSize: 15.r,
            fontWeight: FontWeight.bold,
            color: Colors.white,
          ),
        ),
        style: ElevatedButton.styleFrom(
          backgroundColor: color,
          elevation: 0,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14.r),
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
        // The run's end before the pause, as «إعلاناتي» reads it: the new
        // backend's sweep switches every ended run off.
        if (ad.isExpired) {
          return 'انتهت مدة عرض هذا الإعلان.';
        }
        if (!ad.isActive) {
          return 'هذا إعلانك، وهو متوقف مؤقتًا ولا يظهر للمستخدمين.';
        }
        final int? days = ad.daysRemaining;
        return days == null
            ? 'هذا إعلانك، وهو معروض الآن في الصفحة الرئيسية.'
            : 'هذا إعلانك، وهو معروض الآن. متبقٍ $days يومًا.';
    }
  }
}

/// The ad's photos, one at a time at full page width.
///
/// A pager rather than a thumbnail strip: an advertisement's photos are its
/// shop window, and a 190pt thumbnail asks the reader to squint at the thing
/// the advertiser paid to show them. Swiping pages through them; a tap opens
/// the same full-screen zoomable viewer the requests use.
class _AdGallery extends StatefulWidget {
  const _AdGallery({required this.urls});

  final List<String> urls;

  @override
  State<_AdGallery> createState() => _AdGalleryState();
}

class _AdGalleryState extends State<_AdGallery> {
  final PageController _controller = PageController();
  int _page = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        ClipRRect(
          borderRadius: BorderRadius.circular(16.r),
          child: SizedBox(
            height: 220.h,
            child: Stack(
              children: <Widget>[
                Positioned.fill(
                  child: PageView.builder(
                    controller: _controller,
                    itemCount: widget.urls.length,
                    onPageChanged: (int page) => setState(() => _page = page),
                    itemBuilder: (BuildContext context, int index) =>
                        GestureDetector(
                      onTap: () => SitePhotoViewer.open(
                        context,
                        urls: widget.urls,
                        initialIndex: index,
                      ),
                      child: RemoteImage(
                        url: widget.urls[index],
                        width: double.infinity,
                        height: 220.h,
                        backgroundColor: AppTheme.tint,
                        fallbackIcon: Icons.campaign_outlined,
                      ),
                    ),
                  ),
                ),
                if (widget.urls.length > 1)
                  PositionedDirectional(
                    bottom: 8,
                    start: 8,
                    child: Container(
                      padding: EdgeInsets.symmetric(
                          horizontal: 8.w, vertical: 3.h),
                      decoration: BoxDecoration(
                        color: Colors.black54,
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                      child: Text(
                        '${_page + 1} / ${widget.urls.length}',
                        style: TextStyle(fontSize: 11.r, color: Colors.white),
                      ),
                    ),
                  ),
                // A quiet hint that the photo opens; the viewer is where a
                // reader can actually inspect what is being sold.
                PositionedDirectional(
                  top: 8,
                  end: 8,
                  child: Container(
                    padding: EdgeInsets.all(5.r),
                    decoration: const BoxDecoration(
                      color: Colors.black38,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(Icons.fullscreen,
                        size: 15.r, color: Colors.white),
                  ),
                ),
              ],
            ),
          ),
        ),
        if (widget.urls.length > 1) ...<Widget>[
          SizedBox(height: 8.h),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              for (int i = 0; i < widget.urls.length; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  margin: EdgeInsets.symmetric(horizontal: 2.5.w),
                  width: i == _page ? 16.w : 6.w,
                  height: 6.h,
                  decoration: BoxDecoration(
                    color: i == _page
                        ? AppTheme.accent
                        : AppTheme.border,
                    borderRadius: BorderRadius.circular(4.r),
                  ),
                ),
            ],
          ),
        ],
      ],
    );
  }
}
