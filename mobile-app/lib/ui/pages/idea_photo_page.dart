// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../data/api/ideas_api.dart' show readIdeaAlbum;
import '../../data/api/saved_remote.dart' show isApiId;
import '../../data/models/idea_model.dart';
import '../../logic/ideas/ideabooks_store.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/badges/official_badge.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/ideas/idea_tile.dart';
import '../widgets/ideas/save_to_ideabook_sheet.dart';
import '../widgets/require_sign_in.dart' show ideabookOwner;
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/profile/profile_sheets.dart';
import '../widgets/quotes/step_comment.dart' show isolatedPersonName;
import 'each_worker_page.dart';

/// Where the request form says its reference photo came from (drawn there as «من …»): «أعمال …» with the contractor's name as
/// ONE isolate (pathwalk NAME-ISO), so a Latin name keeps its full stop at its own end; null for a photo that names nobody.
String? ideaInspirationSource(IdeaPhoto photo) =>
    photo.contractorName.trim().isEmpty ? null : 'أعمال ${isolatedPersonName(photo.contractorName)}';

/// One idea photo, full screen, with the two things a person looking at it
/// wants next: who built it, and how to get one.
///
/// The second is the point of the whole gallery. Every other route into this
/// app starts by asking a customer to describe work they have not seen; this
/// one starts from a picture they have already chosen, and carries it into the
/// request as a reference photo. A contractor reading that request can see the
/// target instead of guessing at it — which is the difference between an offer
/// with a price on it and "السعر بعد المعاينة".
class IdeaPhotoPage extends StatefulWidget {
  const IdeaPhotoPage({super.key, required this.photo, this.loadAlbum});

  final IdeaPhoto photo;

  /// C8's album read, the app's own when none is handed in (`readIdeaAlbum`). Asked only when
  /// the photograph came without its album and names its row on the API.
  final Future<List<String>> Function(String id)? loadAlbum;

  @override
  State<IdeaPhotoPage> createState() => _IdeaPhotoPageState();
}

class _IdeaPhotoPageState extends State<IdeaPhotoPage> {
  late final UsersCubit _cubit;

  bool _openingProfile = false;
  bool _requesting = false;

  /// The project's pictures, the cover first (PORTFOLIO-GALLERY): what the photograph carried,
  /// else what C8 answers. Fewer than two is the one picture, drawn as before.
  List<String> _album = const <String>[];
  int _page = 0;

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<UsersCubit>(context);
    _album = _photo.album;
    if (_album.isEmpty && isApiId(_photo.portfolioId)) _readAlbum();
  }

  /// One read, on open. A failure keeps the cover alone: the album is more of the same work,
  /// and the page is whole without it.
  Future<void> _readAlbum() async {
    try {
      final List<String> album = await (widget.loadAlbum ?? readIdeaAlbum)(_photo.portfolioId);
      if (mounted) setState(() => _album = album);
    } catch (_) {}
  }

  IdeaPhoto get _photo => widget.photo;

  Future<void> _save() async {
    if (Ideabooks.instance.isSaved(_photo.id)) {
      await Ideabooks.instance
          .removeEverywhere(_photo.id, ownerPhone: ideabookOwner(_cubit.phone));
      // Said only when it is so: a shelf that refused the owner removed nothing (the review of fixI, 24 Nov 2026: the toast
      // said «أُزيلت من دفاترك» over a photo that was still in its book).
      if (mounted && !Ideabooks.instance.isSaved(_photo.id)) showDoneToast('أُزيلت من دفاترك', context);
      return;
    }
    if (!mounted) return;
    await showSaveToIdeabookSheet(
      context,
      photo: _photo,
      ownerPhone: ideabookOwner(_cubit.phone),
    );
  }

  /// One document read, only on tap.
  ///
  /// The gallery carries the contractor's name, photo and badge on every tile
  /// so the grid costs nothing extra to render, but a profile needs the whole
  /// document — the services, the ratings, the rest of the portfolio — and
  /// prefetching that per tile would bill a read for every picture scrolled
  /// past.
  Future<void> _openProfile() async {
    if (_openingProfile) return;
    // Open to guests, for the reasons set out on the same tap handler in
    // `workers_page.dart`. This is the tap the idea gallery exists to invite —
    // a visitor sees work they like and wants to know who built it — and
    // answering it with "sign in first" made the gallery a dead end.
    final NavigatorState navigator = Navigator.of(context);
    setState(() => _openingProfile = true);
    try {
      // By the address the store answers to — the slug the API
      // served the photograph with, else the phone (`IdeaPhoto.contractorAddress`).
      // Asked by phone, the API answers 404 to every photograph it serves.
      final UserModel? worker = await _cubit.loadProfile(_photo.contractorAddress);
      if (!mounted) return;
      if (worker == null || (worker.phone.trim().isEmpty && worker.apiId.trim().isEmpty)) {
        showAlertToast('لم يعد هذا الحساب متاحا', context);
        return;
      }
      navigator.push(
        MaterialPageRoute<void>(
          builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
            value: _cubit,
            child: EachWorkerPage(worker: worker),
          ),
        ),
      );
    } catch (_) {
      if (mounted) showAlertToast('تعذر فتح ملف المقاول', context);
    } finally {
      if (mounted) setState(() => _openingProfile = false);
    }
  }

  /// Publishes a request carrying this photo as its reference.
  ///
  /// Deliberately *not* addressed to this one contractor. A quote is worth what
  /// it can be compared against, and the app already has the machinery for that
  /// — see `QuoteSummary`. Sending the request to everyone in the trade and
  /// letting this contractor answer it alongside the others is strictly better
  /// for the customer than a private enquiry, and no worse for the contractor,
  /// whose work is the reason the request exists at all.
  Future<void> _requestLikeThis() async {
    if (_requesting) return;

    if (isGuestUser) {
      showAlertToast('الرجاء تسجيل الدخول لنشر طلب', context);
      return;
    }

    setState(() => _requesting = true);
    try {
      UserModel? me = _cubit.currentUserModel;
      me ??= await _cubit.getCurrentUserData(_cubit.phone);
      if (!mounted) return;

      if (me == null) {
        showAlertToast('تعذر تحميل حسابك، حاول مرة أخرى', context);
        return;
      }
      if (!me.wasCustomer) {
        // Only customers publish requests in this app. Said plainly rather than
        // hidden, because a contractor tapping this has a reasonable question
        // and deserves an answer to it.
        showAlertToast('نشر الطلبات متاح لحسابات العملاء فقط', context);
        return;
      }

      await showAskServiceSheet(
        context,
        cubit: _cubit,
        user: me,
        initialServices: _photo.trades.take(3).toList(),
        initialInspiration: <String>[_photo.imageUrl],
        inspirationSource: ideaInspirationSource(_photo),
      );
    } finally {
      if (mounted) setState(() => _requesting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        // Black, unlike every other page in this app. A photo viewer is the one
        // place where the surrounding colour is part of the picture, and a
        // white ground washes out exactly the mid-tones a construction photo
        // lives in.
        backgroundColor: Colors.black,
        body: SafeArea(
          child: Column(
            children: <Widget>[
              _topBar(),
              Expanded(child: _viewer()),
              _details(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _topBar() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
      child: Row(
        children: <Widget>[
          IconButton(
            onPressed: () => Navigator.of(context).maybePop(),
            icon: Icon(Icons.arrow_back, size: 22.r, color: Colors.white),
          ),
          const Spacer(),
          IdeaSaveButton(photoId: _photo.id, onTap: _save, size: 38.r),
          SizedBox(width: 2.w),
          // Guideline 1.2, on the surface it applies to.
          //
          // The gallery is the app's most-browsed view of other people's
          // images, and until this was here the only way to report one of them
          // was to open the contractor's profile and report the *account* —
          // which is a different report, and one a person looking at a single
          // objectionable photo would not think to file. Blocking from here
          // also drops the photo out of the feed behind this page: the
          // gallery is read again once the server has taken the block
          // (`BlockedUsers.serverListChanged`).
          ModerationMenu(
            authorPhone: _photo.contractorPhone,
            // A copy kept in a دفتر أفكار names the account; a gallery
            // photograph names only the profile's address, so the account is
            // asked for (C2) when a report or a block needs it — not on every
            // photograph opened.
            authorId: _photo.contractorId,
            lookUpAuthorId: _photo.contractorAddress.isEmpty
                ? null
                : () async => (await _cubit.loadProfile(_photo.contractorAddress))?.apiId ?? '',
            authorName: _photo.contractorName,
            kind: ReportedContentKind.ideaPhoto,
            // The portfolio row where the API served one (O1 files it as the
            // content), else the photograph's own key.
            contentId: _photo.portfolioId.isNotEmpty ? _photo.portfolioId : _photo.id,
            contentSummary: _photo.title,
            // The photo the user just blocked cannot stay on screen.
            onBlocked: () => Navigator.of(context).maybePop(),
            // Over the photograph, as the back arrow is.
            iconColor: Colors.white,
          ),
          SizedBox(width: 6.w),
        ],
      ),
    );
  }

  /// Pinch to zoom, because the detail somebody is trying to see in a
  /// construction photo — a joint, a grout line, a finish — is exactly the
  /// thing a phone-sized render throws away.
  Widget _viewer() {
    if (_album.length < 2) return _picture(_photo.imageUrl);
    return Stack(
      children: <Widget>[
        PageView.builder(
          key: const ValueKey<String>('idea-album'),
          itemCount: _album.length,
          onPageChanged: (int i) => setState(() => _page = i),
          itemBuilder: (BuildContext _, int i) => _picture(_album[i]),
        ),
        PositionedDirectional(
          bottom: 10.h,
          start: 0,
          end: 0,
          child: Center(
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 3.h),
              decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(12.r)),
              child: Text(
                // Left to right, so «2 / 5» reads as a count in a right-to-left page.
                '\u2066${_page + 1} / ${_album.length}\u2069',
                key: const ValueKey<String>('idea-album-count'),
                style: TextStyle(fontSize: 12.r, color: Colors.white),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _picture(String url) {
    return InteractiveViewer(
      minScale: 1,
      maxScale: 4,
      child: Center(
        child: LayoutBuilder(
          builder: (BuildContext context, BoxConstraints constraints) =>
              RemoteImage(
            url: url,
            width: constraints.maxWidth,
            height: constraints.maxHeight,
            fit: BoxFit.contain,
            backgroundColor: Colors.black,
            fallbackIcon: Icons.image_not_supported_outlined,
          ),
        ),
      ),
    );
  }

  Widget _details() {
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: AppTheme.surface,
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 14.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (_photo.title.trim().isNotEmpty) ...<Widget>[
            Text(
              _photo.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: AppTheme.title,
            ),
            SizedBox(height: 4.h),
          ],
          if (_photo.note.trim().isNotEmpty) ...<Widget>[
            Text(
              _photo.note,
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
              style: AppTheme.caption,
            ),
            SizedBox(height: 10.h),
          ],
          _contractorRow(),
          if (_photo.trades.isNotEmpty) ...<Widget>[
            SizedBox(height: 10.h),
            _trades(),
          ],
          SizedBox(height: 12.h),
          _requestButton(),
        ],
      ),
    );
  }

  Widget _contractorRow() {
    return InkWell(
      onTap: _openProfile,
      borderRadius: BorderRadius.circular(14.r),
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 4.h),
        child: Row(
          children: <Widget>[
            RemoteAvatar(url: _photo.contractorImageUrl, radius: 20.r, fallbackAsset: kContractorPictureAsset),
            SizedBox(width: 10.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Row(
                    children: <Widget>[
                      Flexible(
                        child: Text(
                          _photo.contractorName.trim().isEmpty
                              ? 'مقاول'
                              : _photo.contractorName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 14.r,
                            fontWeight: FontWeight.bold,
                            color: AppTheme.textPrimary,
                          ),
                        ),
                      ),
                      if (_photo.contractorVerified) ...<Widget>[
                        SizedBox(width: 4.w),
                        OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('ideaPhotoMokawlon'), size: 15.r, labelled: false),
                      ],
                    ],
                  ),
                  if (_photo.contractorLocation.trim().isNotEmpty)
                    Text(_photo.contractorLocation, style: AppTheme.caption),
                ],
              ),
            ),
            if (_openingProfile)
              SizedBox(
                width: 16.r,
                height: 16.r,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: AppTheme.accent),
              )
            else
              Icon(Icons.arrow_forward_ios,
                  size: 13.r, color: AppTheme.textFaint),
          ],
        ),
      ),
    );
  }

  Widget _trades() {
    return SizedBox(
      height: 26.h,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.zero,
        itemCount: _photo.trades.length,
        separatorBuilder: (_, __) => SizedBox(width: 6.w),
        itemBuilder: (BuildContext ctx, int index) => Container(
          alignment: Alignment.center,
          padding: EdgeInsets.symmetric(horizontal: 10.w),
          decoration: BoxDecoration(
            color: AppTheme.tint.withValues(alpha: 0.5),
            borderRadius: BorderRadius.circular(14.r),
          ),
          child: Text(
            _photo.trades[index].trim(),
            style: TextStyle(
              fontSize: 11.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.accent,
            ),
          ),
        ),
      ),
    );
  }

  Widget _requestButton() {
    return SizedBox(
      height: 46.h,
      child: ElevatedButton.icon(
        onPressed: _requesting ? null : _requestLikeThis,
        style: ElevatedButton.styleFrom(
          backgroundColor: AppTheme.accent,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(14.r),
          ),
        ),
        icon: _requesting
            ? SizedBox(
                width: 16.r,
                height: 16.r,
                child: const CircularProgressIndicator(
                    strokeWidth: 2, color: Colors.white),
              )
            : Icon(Icons.request_quote_outlined, size: 18.r),
        label: Text(
          'اطلب عرض سعر لعمل مثل هذا',
          style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
        ),
      ),
    );
  }
}
