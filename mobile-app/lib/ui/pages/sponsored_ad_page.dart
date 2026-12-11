// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/api_messages.dart';
import '../../data/api/chat_store.dart' show ChatOpened, ChatParty;
import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
import '../../main.dart' show isGuestUser, userPhone;
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/own_content_banner.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/own_hold.dart';
import 'chat_room_page.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/home/remote_image.dart';
import '../../data/api/content_ref.dart';
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/request/site_photos.dart';
import '../widgets/quotes/quote_terms.dart' show quoteDaysLabel;
import '../widgets/sponsored/ad_price.dart';
import '../widgets/sponsored/sponsored_card.dart';
import 'package:real_state/ui/widgets/moderator_takedown.dart';
import 'package:real_state/data/api/ad_queue_api.dart';
import '../widgets/nafath/nafath_guard.dart';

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
  const SponsoredAdPage({super.key, required this.ad, this.reviewBar});

  final SponsoredAd ad;

  /// A moderator's approve and reject, when the page is opened from a review queue
  /// ([ReviewDecisionBar]); it stands where the contact bar would.
  final Widget? reviewBar;

  @override
  State<SponsoredAdPage> createState() => _SponsoredAdPageState();
}

class _SponsoredAdPageState extends State<SponsoredAdPage> with ReadsAgainWhenShown<SponsoredAdPage>, OwnHold<SponsoredAdPage> {
  /// The advert as last read: the one handed in, then each read again ([readAgain]).
  late SponsoredAd _ad = widget.ad;

  SponsoredAd get ad => _ad;

  /// Shown again, or a push heard while it is on screen (a moderator's decision on it, a renewal, its
  /// publisher's edit): the advert read again, quietly. One's own through the owner's read, which serves it
  /// in every state; anyone else's through the public read, which serves a live one. No answer (gone since,
  /// no longer live, a failed read) keeps what is drawn. Opened from a review queue it reads nothing: the
  /// queue reads its adverts again itself.
  @override
  Future<void> readAgain() async {
    if (widget.reviewBar != null) return;
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    final SponsoredAd? fresh = _isMine || _mineOnServer ? await cubit.mineDetail(ad.id) : await cubit.loadById(ad.id);
    if (fresh != null && mounted) setState(() => _ad = fresh);
  }

  /// The server's word that this advert is the viewer's, where the advert cannot say ([_isMine]).
  bool _mineOnServer = false;

  bool get _isMine => ad.publisherPhone.isNotEmpty &&
      (ad.publisherPhone == userPhone);

  /// The viewer's own advert, by the advert or by the server's word ([_mineOnServer]): offered what a viewer is offered, less
  /// what makes no sense on one's own item — «إخفاء المحتوى», «مراسلة», the report menu (the owner, 23 Nov 2026, pathwalk item 19).
  bool get _own => _isMine || _mineOnServer;

  /// Whether this viewer may take the ad down: its publisher. A moderator's
  /// takedown is the queue's (I11), not this page's.
  bool get _canDelete => _isMine;

  @override
  void initState() {
    super.initState();
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    // One opening, counted by I7 (VIEW-COUNTS, the owner, 6 Nov 2026) — see the cubit.
    cubit.registerAdView(ad);
    // No call or WhatsApp on your own advert (the owner, 2 Nov 2026). An API advert names no
    // publisher, so the viewer's own door is asked once; only its 200 takes the bar away.
    if (!_isMine) {
      // Nobody signed in has no advert of his own to wait for.
      if (cubit.phone.isNotEmpty) startOwnHold();
      cubit.ownsOnServer(ad.id).then((bool mine) {
        if (!mounted) return;
        setState(() {
          releaseOwnHold();
          if (mine) _mineOnServer = true;
        });
      });
    }
  }

  // ------------------------------------------------------------------ actions

  /// True while [_message] is opening the thread.
  bool _openingChat = false;

  /// Opens the in-app conversation with whoever published this ad (owner, 10 Nov 2026: contact is through
  /// the app only — no call and no WhatsApp between users). By the advert: the server finds its publisher
  /// (J2, `sponsoredAdId`), and refuses one's own ad (409 self, said as «own_advert»), a blocked pair
  /// (403) and a miss (404).
  Future<void> _message() async {
    if (isGuestUser) {
      showAlertToast('الرجاء تسجيل الدخول لمراسلة المعلن', context);
      return;
    }
    final NavigatorState navigator = Navigator.of(context);
    final ChatCubit chatCubit = BlocProvider.of<ChatCubit>(context);
    final UserModel? me = context.read<UsersCubit>().currentUserModel;
    final String myPhone = me?.phone ?? userPhone ?? '';
    if (myPhone.isEmpty) return;
    // Contact: Nafath first (0498; the owner, 20 Nov 2026: «to message anyone you have to verify through nafath first»).
    if (!await requireNafath(context) || !mounted) return;

    setState(() => _openingChat = true);
    try {
      final ChatOpened chat = await chatCubit.open(
        myPhone: myPhone,
        myName: me?.name ?? 'مهتم',
        other: _publisher(),
        projectSummary: ad.title,
      );
      if (!mounted) return;
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chat.chatId,
              myPhone: myPhone,
              otherPhone: chat.otherKey,
              // The advertiser's name, never blank: the room's header and its avatar are drawn from it until the thread is read
              // (pathwalk item 37: the header showed the avatar's initial and no name).
              otherName: ad.publisherLabel,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      showAlertToast(ChatCubit.openFailure(error), context);
    } finally {
      if (mounted) setState(() => _openingChat = false);
    }
  }

  /// Who «مراسلة» opens a conversation with: the publisher, by this advert, only while it is live — the
  /// server answers an advert nobody else can see with 404, so one awaiting review, opened from the
  /// moderators' queue, names none and draws no «مراسلة» there.
  ChatParty _publisher() => ChatParty(
        name: ad.publisherName,
        sponsoredAdId: ad.isLive ? ad.id : '',
      );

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
      lines.add('السعر: ${adPriceLabel(ad.price)}');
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

    // The publisher's own delete (H4h-1); a moderator's takedown is the queue's (I11).
    final NavigatorState navigator = Navigator.of(context);
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    final bool ok = await cubit.deleteAd(ad);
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
          // G3: a listed moderator takes a live ad down from here (the review door's rejection). Never on his OWN advert: the
          // red «إخفاء المحتوى» would hide his own item from himself, and its publisher has «حذف» beside it. Someone else's
          // keeps it.
          if (!ownHeld && !_own)
            ModeratorTakedownButton(
              live: adIsLive(ad),
              hide: (String note) => AdQueueApi.fromEnvironment().decide(ad.id, approve: false, seen: ad.status.name, note: note),
            ),
          if (_canDelete)
            IconButton(
              tooltip: 'حذف',
              onPressed: _delete,
              icon: Icon(Icons.delete_outline,
                  size: 22.r, color: Colors.redAccent),
            ),
          // By the advert's id (REPORT-BY-CONTENT): the row names no author, and the server finds whom. None on
          // your own, by the row or by the server's word ([_mineOnServer]).
          if (!ownHeld && !_own)
            ModerationMenu(
              authorPhone: ad.publisherPhone,
              // The name as the account has it, not [SponsoredAd.publisherLabel]: the menu says «حظر هذا الحساب» for no name, and «حظر أحد المستخدمين» is not a title.
              authorName: ad.publisherName.trim(),
              kind: ReportedContentKind.sponsoredAd,
              contentId: ad.id,
              contentSummary: ad.title,
              content: contentRefOf(ContentRefKind.sponsoredAd, ad.id),
              // The server's 409 `self` is its word that this is the viewer's own, where the own door failed (rev22's F-2).
              onOwnContent: () {
                if (mounted) setState(() => _mineOnServer = true);
              },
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
      bottomNavigationBar: widget.reviewBar ?? (_own ? null : _contactBar()),
      // Reads top to bottom the way a reader actually takes an ad in: who is
      // speaking, the proof (photos), then the claim and its details. The
      // publisher used to sit *under* the gallery, so the first thing on
      // screen was an unattributed picture.
      body: ListView(
        padding: EdgeInsets.only(bottom: 24.h),
        children: <Widget>[
          // «إعلانك», to the publisher only: by the row or by the server's word, as the contact bar and the report menu are.
          if (_isMine || _mineOnServer) const OwnContentBanner.advert(),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                // No publisher CARD (no picture to open a profile by, no number: BC, 10 Nov), but the advertiser's NAME, which the API gives
                // on a public advert since 0518 (the owner, 25 Nov 2026, item 37).
                _disclosure(),
                SizedBox(height: 10.h),
                _publisherLine(),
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
                // Goods E2b: the district and the maps link the page publishes once approved, for the moderator deciding it: with the
                // decision bar only. Only the queue fills them (SponsoredAd.districtName), and a page opened without the bar reads the
                // advert again through a door that carries neither ([readAgain]), so they would be drawn and then lost there. The
                // public page and «إعلاناتي» are unchanged.
                if (widget.reviewBar != null && (ad.districtName.isNotEmpty || ad.locationUrl.isNotEmpty)) ...<Widget>[
                  SizedBox(height: 12.h),
                  _placeForReview(),
                ],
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
      // Keyed by its pictures: an advert read again with other ones starts its gallery afresh, at the
      // first, rather than standing on a page the new list may not have.
      child: _AdGallery(key: ValueKey<String>(ad.images.join('\n')), urls: ad.images),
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

  /// Who is advertising: the advertiser's display name, under the disclosure (the owner, 25 Nov 2026, pathwalk item 37: «the advertiser's
  /// real display name everywhere»). The name and nothing else of them: no picture to open a profile by and no number, since contact is
  /// through the app («مراسلة»); the same name the strip's card draws, the one [SponsoredAd.publisherLabel] says.
  Widget _publisherLine() {
    return Row(
      children: <Widget>[
        Icon(Icons.person_outline, size: 18.r, color: AppTheme.textSecondary),
        SizedBox(width: 6.w),
        Text('المعلن:', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
        SizedBox(width: 4.w),
        Expanded(
          child: Text(
            ad.publisherLabel,
            key: const ValueKey<String>('adPublisherName'),
            textAlign: TextAlign.start,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
          ),
        ),
      ],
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
          AppChip(label: adPriceLabel(ad.price), icon: Icons.sell_outlined),
        if (ad.location.trim().isNotEmpty)
          AppChip(label: ad.location, icon: Icons.location_on_outlined),
        SponsoredKindChip(kind: ad.kind),
      ],
    );
  }

  /// The district and the maps link as the advertiser gave them, for the moderator who opened the advert from the queue to read
  /// before approving (goods E2b). Each line only when it holds something; the link as typed, not opened.
  Widget _placeForReview() {
    Widget line(IconData icon, String text) => Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(icon, size: 15.r, color: AppTheme.accent),
            SizedBox(width: 6.w),
            Expanded(
              child: Text(
                text,
                textAlign: TextAlign.start,
                style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textPrimary),
              ),
            ),
          ],
        );
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: AppTheme.outlinedCard,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (ad.districtName.isNotEmpty) line(Icons.place_outlined, 'الحي: ${ad.districtName}'),
          if (ad.districtName.isNotEmpty && ad.locationUrl.isNotEmpty) SizedBox(height: 6.h),
          if (ad.locationUrl.isNotEmpty) line(Icons.link, 'رابط الموقع: ${ad.locationUrl}'),
        ],
      ),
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

  /// «مراسلة», the one door to the publisher, pinned to the bottom of the screen where the chat can open
  /// a conversation with them ([_publisher]). No call and no WhatsApp (owner, 10 Nov 2026).
  Widget _contactBar() {
    if (!BlocProvider.of<ChatCubit>(context).canOpen(_publisher())) return const SizedBox.shrink();
    return SafeArea(
      top: false,
      child: Container(
        padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
        decoration: BoxDecoration(
          color: Colors.white,
          border: Border(top: BorderSide(color: AppTheme.border)),
        ),
        child: SizedBox(
          width: double.infinity,
          height: 50.h,
          child: ElevatedButton.icon(
            onPressed: _openingChat ? null : _message,
            icon: _openingChat
                ? SizedBox(
                    width: 18.r,
                    height: 18.r,
                    child: const CircularProgressIndicator(
                      strokeWidth: 2,
                      valueColor: AlwaysStoppedAnimation<Color>(Colors.white),
                    ),
                  )
                : Icon(Icons.forum_outlined, size: 20.r, color: Colors.white),
            label: Text(
              'مراسلة',
              style: TextStyle(
                fontSize: 15.r,
                fontWeight: FontWeight.bold,
                color: Colors.white,
              ),
            ),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.accent,
              disabledBackgroundColor: AppTheme.accent.withValues(alpha: 0.6),
              elevation: 0,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14.r),
              ),
            ),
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
            ? 'هذا إعلانك، وهو معروض الآن بين العقارات والمشاريع والمنتجات.'
            : 'هذا إعلانك، وهو معروض الآن. متبقٍ ${quoteDaysLabel(days)}.';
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
  const _AdGallery({super.key, required this.urls});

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
