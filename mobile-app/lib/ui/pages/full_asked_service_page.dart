// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/api/api_messages.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/ui/widgets/request/reputation_badge.dart';
import 'package:real_state/ui/widgets/request/poster_reviews.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/request/budget_chip.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';
import 'package:real_state/ui/widgets/properties/location_picker.dart' show propertyMapsUrl;

import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/own_content_banner.dart';
import '../../styles/my_style.dart';
import '../widgets/applications_section.dart';
import '../../data/models/request_completeness.dart';
import '../../data/projects/project_schema.dart';
import '../widgets/profile/profile_sheets.dart';
import '../widgets/asked_service_status.dart';
import '../../data/models/content_report_model.dart';
import '../../data/api/content_ref.dart';
import '../widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/moderator_takedown.dart';
import 'package:real_state/data/api/request_queue_api.dart';

/// One published service request.
///
/// Rebuilt: the previous version was a single fixed `520.h` textured panel that
/// stayed the same height whether the description was two lines or twenty, so
/// almost every request rendered as a mostly empty green box. The page now
/// grows with its content and separates the poster, the description, and the
/// application flow into their own blocks.
///
/// The customer's phone number is no longer surfaced here. Contact happens
/// through the chat that approval opens, so publishing a request no longer
/// means being called by everyone who scrolls past it.
class FullAskedServcePoge extends StatefulWidget {
  const FullAskedServcePoge({Key? key, required this.askedService})
      : super(key: key);

  final AskedService askedService;

  @override
  State<FullAskedServcePoge> createState() => _FullAskedServcePogeState();
}

class _FullAskedServcePogeState extends State<FullAskedServcePoge> {
  late UsersCubit usersCubit;
  TextEditingController editServiveController = TextEditingController();

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    super.initState();
    // Counted once per user per request, and never for the owner or a guest.
    usersCubit.registerAskedServiceView(widget.askedService).then((_) {
      if (mounted) setState(() {});
    });
    if (_isPublicApiRow) {
      _loadWhole();
    } else if (widget.askedService.apiId.isNotEmpty) {
      // G2: the poster's own row («طلباتي») is whole already, but its rating is D2's alone.
      _loadRating();
    }
    // No «إبلاغ» or «حظر» on your own request (REPORT-BY-CONTENT). A board's row names no customer, so the
    // viewer's own door is asked once; only its 200 takes the menu away.
    if (_isPublicApiRow && !_isOwner) {
      usersCubit.ownsRequestOnServer(widget.askedService.apiId).then((bool mine) {
        if (mine && mounted) setState(() => _mineOnServer = true);
      });
    }
  }

  /// The server's word that this request is the viewer's, where the row cannot say ([_isOwner]).
  bool _mineOnServer = false;

  /// A row the API's public board answered (H5-0b): an address and no customer. The owner's own
  /// rows from «طلباتي» carry the phone the API stamps on them (`requestJsonFromMine`), so they are
  /// not this. On such a row the page shows no person, and its report menu files by the request's
  /// id (REPORT-BY-CONTENT). The bookmark saves under the API's own id through L1–L3
  /// (`SavedRequests.idOf`). The quotes draw there through the seam (H5-1b-3), and the plan behind
  /// the row's shape (`ApplicationsSection`).
  bool get _isPublicApiRow =>
      widget.askedService.apiId.isNotEmpty && widget.askedService.customerPhone.isEmpty;

  /// The whole project (H5-0b): the board's card carries no galleries, answers or district, so the
  /// page reads D2 once on open and folds it into the row it was given — and its state, since the
  /// closed tab opens projects that have closed, been hired or finished (0317), whose free-text
  /// answers only their parties read (4 October 2026). If the read fails the card's own fields stay
  /// — a thinner page, never an error in place of one.
  Future<void> _loadWhole() async {
    try {
      final AskedService? whole = await usersCubit.loadBoardProject(widget.askedService.apiId);
      if (!mounted || whole == null) return;
      final AskedService r = widget.askedService;
      setState(() {
        r
          ..serviceDetails = whole.serviceDetails
          ..images = whole.images
          ..inspirationImages = whole.inspirationImages
          ..specs = whole.specs
          ..districtId = whole.districtId
          ..services = whole.services
          ..projectType = whole.projectType
          ..contractScope = whole.contractScope
          ..status = whole.status
          ..posterFirstName = whole.posterFirstName
          ..posterRating = whole.posterRating
          ..posterReviews = whole.posterReviews;
      });
    } catch (_) {
      // Left as the card had it.
    }
  }

  /// G2 (0382; the owner, 6 Nov: shown to everyone, the poster included): the customer's rating
  /// as a customer on their own project, and the ratings themselves (0391), from D2 — one read on
  /// open, and nothing else of D2 is taken over the row «طلباتي» gave. If it fails neither is drawn.
  Future<void> _loadRating() async {
    try {
      final AskedService? whole = await usersCubit.loadBoardProject(widget.askedService.apiId);
      if (!mounted || whole == null) return;
      final AskedService r = widget.askedService;
      setState(() => r
        ..posterRating = whole.posterRating ?? r.posterRating
        ..posterReviews = whole.posterReviews ?? r.posterReviews);
    } catch (_) {
      // No row.
    }
  }

  /// The project's age, read the way a person would say it.
  ///
  /// The raw `2026-08-20 10:00` this used to show made every project look
  /// equally current. "منذ 4 أشهر" is the single most useful thing a contractor
  /// can know before pricing one — a request that old is usually already built.
  String get _postedAgo {
    final DateTime? posted = DateTime.tryParse(widget.askedService.date);
    if (posted == null) {
      // Unparseable dates keep the old rendering rather than showing nothing.
      return widget.askedService.date.length >= 16
          ? widget.askedService.date.substring(0, 16)
          : widget.askedService.date;
    }
    return arabicRelativeTime(posted);
  }

  @override
  void dispose() {
    editServiveController.dispose();
    super.dispose();
  }

  /// `currentUserModel` is null for guests and while the user doc is still
  /// loading; the old force-unwrap crashed the page instead of just hiding the
  /// owner-only controls.
  bool get _isOwner =>
      !isGuestUser &&
      usersCubit.currentUserModel != null &&
      widget.askedService.customerPhone == usersCubit.currentUserModel!.phone;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      // The shared white chrome. This was the last dark-green bar in the app,
      // opened straight off a white projects list.
      appBar: AppTheme.appBar(
        context,
        'تفاصيل المشروع',
        actions: [
          // G3: a listed moderator takes an open request down from here (the review door's rejection);
          // a hired one is past it, and the door refuses it.
          ModeratorTakedownButton(
            live: requestIsLive(widget.askedService),
            hide: (String note) => RequestQueueApi.fromEnvironment().decide(widget.askedService.apiId, publish: false, note: note),
          ),
          // Bookmarking your own request is nonsense — you already have
          // "طلباتي"; for everyone else this is how the job gets kept for
          // tomorrow's quoting session.
          if (!_isOwner)
            SaveRequestButton(askedService: widget.askedService, size: 21.r),
          if (_isOwner)
            IconButton(
              tooltip: 'تعديل',
              onPressed: _openEditSheet,
              icon: Icon(Icons.edit, size: 20.r, color: AppTheme.textPrimary),
            ),
          if (_isOwner)
            IconButton(
              tooltip: 'حذف',
              onPressed: _confirmDelete,
              icon: Icon(Icons.delete_outline,
                  size: 22.r, color: AppTheme.textPrimary),
            ),
          // By the request's id (REPORT-BY-CONTENT): a board's row names no customer, and the server finds
          // whom. Never on your own, so it never sits beside the owner's edit/delete pair: by the row, or by
          // the server's word ([_mineOnServer]).
          if (!_isOwner && !_mineOnServer)
            ModerationMenu(
              authorPhone: widget.askedService.customerPhone,
              authorName: widget.askedService.customerName,
              kind: ReportedContentKind.askedService,
              contentId: widget.askedService.apiId,
              contentSummary: widget.askedService.serviceDetails,
              content: contentRefOf(ContentRefKind.request, widget.askedService.apiId),
              // The server's 409 `self` is its word that this is the viewer's own, where the own door failed (rev22's F-2).
              onOwnContent: () {
                if (mounted) setState(() => _mineOnServer = true);
              },
              onBlocked: () => Navigator.of(context).maybePop(),
            ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: SingleChildScrollView(
          padding: EdgeInsets.only(bottom: 28.h),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // The page arrives a block at a time rather than all at once,
              // in the order it is read: who posted it, the numbers that decide
              // whether to bid, then the detail behind them.
              // «مشروعك», to the publisher only: by the row or by the server's word, as the report menu is.
              if (_isOwner || _mineOnServer) const OwnContentBanner.project(),
              FadeSlideIn(child: _posterCard()),
              // Marking a request closed is how the customer stops new
              // applications once they have chosen someone.
              if (_isOwner)
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                  child: AskedServiceStatusToggle(
                      askedService: widget.askedService),
                ),
              FadeSlideIn(
                delay: const Duration(milliseconds: 60),
                child: _factsRow(),
              ),
              FadeSlideIn(
                delay: const Duration(milliseconds: 120),
                child: _descriptionCard(),
              ),
              // Above the scope card and below the description: a contractor
              // reads what is wanted, then looks at it, then checks the trade and
              // the budget. Renders nothing when the request has no photos.
              SitePhotoStrip(urls: widget.askedService.images),
              // The other half of the same question, and the more useful half
              // when it is there: not what the site looks like now, but what
              // the customer wants it to look like. Carried over from a
              // دفتر أفكار — see [AskedService.inspirationImages]. Renders
              // nothing when the request has none, which is every request
              // written before the gallery shipped.
              SitePhotoStrip(
                urls: widget.askedService.inspirationImages,
                singleLabel: 'صورة مرجعية — الشكل المطلوب',
                pluralLabel: 'صور مرجعية — الشكل المطلوب',
                icon: Icons.lightbulb_outline,
                hint: 'أعمال منفذة اختارها العميل كمرجع لما يريده',
              ),
              _addPhotosPrompt(),
              _posterReviewsCard(),
              _scopeCard(),
              _briefCard(),
              _readinessCard(),
              // On a public row the section is a contractor's own quote, through the seam
              // (H5-1b-3: D12 read, D13 filed). The customer's side never draws on a public
              // row: no row the board answered is the viewer's own project, and a guest or a
              // browsing customer gets nothing from the section at all.
              ApplicationsSection(
                  askedService: widget.askedService,
                  // An approval or a completion down in the section moves the
                  // status pill drawn up in `_posterCard`.
                  onLifecycleChanged: () {
                    if (mounted) setState(() {});
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }

  /// Who is asking, and how much they can be trusted.
  ///
  /// Was a solid [MyStyles.c2] slab carrying white text — the last dark panel
  /// left in the app, dropped onto a white page directly under a white app bar.
  /// It is now the same white card as everything below it, with the green kept
  /// for the avatar ring and the icons, so the page reads as one surface
  /// instead of a green box with a document stapled underneath.
  Widget _posterCard() {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Row(
            children: <Widget>[
              // A tinted ring rather than a bare circle: it separates the
              // avatar from the white card without needing a border colour the
              // palette does not have.
              Container(
                padding: EdgeInsets.all(2.5.r),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: AppTheme.tint.withValues(alpha: 0.6),
                ),
                child: RemoteAvatar(
                  url: widget.askedService.customerImageUrl,
                  radius: 25.r,
                  backgroundColor: AppTheme.tint,
                  fallbackAsset: 'assets/images/owner1.png',
                ),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Text(
                      // The customer's name where the row has one, else the poster's first name
                      // (0318), else the job.
                      widget.askedService.heading,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 16.r,
                        color: AppTheme.textPrimary,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                    SizedBox(height: 4.h),
                    Row(
                      children: <Widget>[
                        Icon(Icons.place_outlined,
                            size: 13.r, color: AppTheme.textFaint),
                        SizedBox(width: 3.w),
                        Flexible(
                          child: Text(
                            widget.askedService.locationLabel,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                                fontSize: 12.r,
                                color: AppTheme.textSecondary),
                          ),
                        ),
                        SizedBox(width: 10.w),
                        Icon(Icons.schedule,
                            size: 13.r, color: AppTheme.textFaint),
                        SizedBox(width: 3.w),
                        Text(
                          _postedAgo,
                          style: TextStyle(
                              fontSize: 12.r, color: AppTheme.textSecondary),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              // Urgency beside the status while the request is open — the two
              // answer the same "how soon?" question; a closed urgent job is
              // finished business.
              if (widget.askedService.isUrgent &&
                  widget.askedService.isOpen) ...<Widget>[
                const AppChip(
                  label: 'عاجل',
                  icon: Icons.bolt,
                  color: Color(0xFFC62828),
                  background: Color(0x14C62828),
                ),
                SizedBox(width: 5.w),
              ],
              AskedServiceStatusBadge(status: widget.askedService.status, label: widget.askedService.statusLabel),
            ],
          ),
          // G2 (0382; the owner, 6 Nov: shown to everyone, the poster included): the customer's
          // stars as a customer, from D2 — the site's «تقييم صاحب الطلب» row. Nothing until D2 answers.
          if (widget.askedService.posterRating != null) ...<Widget>[
            Divider(height: 22.h, color: AppTheme.divider),
            Row(
              children: <Widget>[
                Expanded(
                  child: Text('تقييم صاحب الطلب',
                      style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                ),
                PosterRatingPill(rating: widget.askedService.posterRating!),
              ],
            ),
          ],
          // The site itself, when the customer pinned it on the map (or an older request carries a maps link).
          // Half of pricing is distance, and until this button contractors asked for the location in chat on
          // every single job. A link has already passed the maps-host gate in `AskedService.fromJson`;
          // a pin is two numbers, built into the URL by [propertyMapsUrl].
          if (widget.askedService.hasSiteLocation) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 40.h,
              child: OutlinedButton.icon(
                onPressed: () => openExternalUri(
                  context,
                  Uri.parse(propertyMapsUrl(
                    locationUrl: widget.askedService.locationUrl,
                    lat: widget.askedService.lat,
                    lng: widget.askedService.lng,
                  )),
                  failureMessage: 'تعذر فتح الخرائط',
                ),
                icon: Icon(Icons.location_on_outlined,
                    size: 18.r, color: AppTheme.accent),
                label: Text(
                  'افتح موقع المشروع في الخرائط',
                  style: TextStyle(
                    fontSize: 13.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.accent,
                  ),
                ),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(
                      color: AppTheme.accent.withValues(alpha: 0.5)),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// The three numbers a contractor weighs before opening the description:
  /// what the job is worth, how much competition there already is, and how
  /// much attention the post has had.
  ///
  /// All three were already on the model — the budget was buried at the bottom
  /// of the scope card and the two counters were not on this page at all, even
  /// though the feed card that led here showed them.
  Widget _factsRow() {
    final bool hasBudget = widget.askedService.hasBudget;
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      // The three tiles one height: the budget's range breaks onto more lines than a count does.
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Expanded(
              child: _factTile(
                icon: Icons.payments_outlined,
                label: 'الميزانية',
                value: hasBudget
                    ? BudgetChip.describe(widget.askedService)
                    : 'غير محددة',
                muted: !hasBudget,
              ),
            ),
            SizedBox(width: 9.w),
            Expanded(
              child: _factTile(
                icon: Icons.groups_outlined,
                label: 'العروض',
                value: '${widget.askedService.applicationsCount}',
              ),
            ),
            SizedBox(width: 9.w),
            Expanded(
              child: _factTile(
                icon: Icons.visibility_outlined,
                label: 'المشاهدات',
                // Legacy requests predate the counter and read as 0; an em dash
                // says "not counted" where a zero would say "ignored".
                value: widget.askedService.views > 0
                    ? '${widget.askedService.views}'
                    : '—',
                muted: widget.askedService.views == 0,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _factTile({
    required IconData icon,
    required String label,
    required String value,
    bool muted = false,
  }) {
    return Container(
      padding: EdgeInsets.symmetric(vertical: 11.h, horizontal: 6.w),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.28),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.14)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        mainAxisAlignment: MainAxisAlignment.center,
        children: <Widget>[
          Icon(icon, size: 17.r, color: AppTheme.accent),
          SizedBox(height: 6.h),
          // Whole, breaking between its words: cut to one line, a range read «من 80,000 إلى 12…»
          // at the default text size (rev22's F-3 on HOME-LARGE-TEXT).
          Text(
            value,
            textAlign: TextAlign.center,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 12.5.r,
              fontWeight: FontWeight.bold,
              color: muted ? AppTheme.textFaint : AppTheme.textPrimary,
            ),
          ),
          SizedBox(height: 2.h),
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
          ),
        ],
      ),
    );
  }

  /// The heading every card on this page carries: a tinted icon badge and a
  /// title, drawn once instead of hand-rolled per card.
  ///
  /// The three cards previously each built their own right-aligned icon-and-
  /// text row at slightly different sizes, which is why they never quite lined
  /// up down the page.
  /// «تقييمات المقاولين لصاحب الطلب» (0391; the owner, 9 Nov, items 15 and 17), after the
  /// photographs, as the site places it: D2's newest three and «عرض المزيد». Nothing for a
  /// customer nobody has rated, or until D2 answers.
  Widget _posterReviewsCard() {
    final PosterReviewsPage? list = widget.askedService.posterReviews;
    if (list == null || list.items.isEmpty) return const SizedBox.shrink();
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _cardHeading(Icons.star_outline, kPosterReviewsTitle),
          SizedBox(height: 12.h),
          PosterReviewsList(
            // A new D2 answer is a new list, not more of the old one.
            key: ObjectKey(list),
            first: list,
            loadMore: (String cursor) => usersCubit.loadPosterReviews(widget.askedService, cursor),
          ),
        ],
      ),
    );
  }

  Widget _cardHeading(IconData icon, String title) {
    return Row(
      children: <Widget>[
        Container(
          padding: EdgeInsets.all(6.r),
          decoration: BoxDecoration(
            color: AppTheme.tint.withValues(alpha: 0.55),
            borderRadius: BorderRadius.circular(9.r),
          ),
          child: Icon(icon, size: 15.r, color: AppTheme.accent),
        ),
        SizedBox(width: 8.w),
        Expanded(
          child: Text(
            title,
            style: TextStyle(
              fontSize: 14.r,
              color: AppTheme.textPrimary,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      ],
    );
  }

  Widget _descriptionCard() {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _cardHeading(Icons.description_outlined, 'تفاصيل المشروع'),
          SizedBox(height: 12.h),
          Text(
              widget.askedService.serviceDetails,
              textDirection: TextDirection.rtl,
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 14.r,
                color: Colors.black87,
                height: 1.6,
              ),
            ),
        ],
      ),
    );
  }

  /// Shown to the owner of a request that carries no photos.
  ///
  /// This is where the feature closes its own loop. A customer has no way to
  /// know why their offers keep arriving as "السعر بعد المعاينة" — from their
  /// side the app simply produced offers with no prices on them — and the
  /// answer is on this screen, one tap away. It is a suggestion on a card, not
  /// a blocking requirement: a request without photos is still a valid request,
  /// and a customer who is not at the site cannot act on it right now.
  ///
  /// Never shown to a contractor, and never on a request that already has
  /// photos.
  Widget _addPhotosPrompt() {
    if (!_isOwner || widget.askedService.hasImages) {
      return const SizedBox.shrink();
    }

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.45),
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          TextButton(
            onPressed: _openEditSheet,
            style: TextButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppTheme.accent,
              padding: EdgeInsets.symmetric(horizontal: 14.w),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10.r),
              ),
            ),
            child: Text(
              'أضف صورًا',
              style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold),
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'أضف صور الموقع',
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(
                    fontSize: 13.r,
                    fontWeight: FontWeight.bold,
                    color: MyStyles.c2,
                  ),
                ),
                SizedBox(height: 3.h),
                Text(
                  'المقاول الذي يرى الموقع يعطيك سعرًا، والذي لا يراه يكتب '
                  '«السعر بعد المعاينة».',
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(
                    fontSize: 11.r,
                    color: Colors.black87,
                    height: 1.5,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// The trades wanted and the budget, when either was stated.
  ///
  /// Its own block rather than a row inside the description: these are the two
  /// facts a contractor checks before deciding whether to read the rest, and
  /// burying them under a paragraph defeats that.
  Widget _scopeCard() {
    final bool hasTrades = widget.askedService.services.isNotEmpty;
    // Trades are all this card holds now, so an uncategorised request renders
    // nothing rather than an empty titled box.
    if (!hasTrades) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _cardHeading(Icons.handyman_outlined, 'نطاق العمل'),
          // The budget used to be repeated here. It is the first tile in the
          // facts strip at the top of the page now, so saying it again three
          // cards later only made the reader check whether the two agreed.
          if (hasTrades) ...[
            SizedBox(height: 12.h),
            Align(
              alignment: Alignment.centerRight,
              child: TradeChips(
                services: widget.askedService.services,
                max: 8,
              ),
            ),
          ],
        ],
      ),
    );
  }

  /// The catalogue's answers, grouped exactly as the form asked them.
  ///
  /// Rendered from the schema, never by iterating the stored map: a key written
  /// by a newer build must show as nothing rather than as a latin identifier on
  /// somebody else's screen, and an answer to a question this build no longer
  /// asks is not a fact about this request any more.
  Widget _briefCard() {
    final AskedService r = widget.askedService;
    final ProjectTypeSpec? spec = r.spec;
    if (spec == null) return const SizedBox.shrink();

    final List<Widget> blocks = <Widget>[];
    for (final SpecSection section in sectionsFor(spec, r.scope)) {
      final List<Widget> rows = <Widget>[];
      for (final SpecField field in section.fields) {
        final String text = _answerText(r.specs[field.key], field.unit);
        if (text.isEmpty) continue;
        rows.add(Padding(
          padding: EdgeInsets.symmetric(vertical: 4.h),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(
                child: Text(field.label,
                    style: TextStyle(
                        fontSize: 12.r, color: AppTheme.textFaint)),
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(text,
                    textAlign: TextAlign.end,
                    style: TextStyle(
                        fontSize: 12.5.r,
                        fontWeight: FontWeight.w600,
                        color: Colors.black87)),
              ),
            ],
          ),
        ));
      }
      if (rows.isEmpty) continue;
      blocks.add(Padding(
        padding: EdgeInsets.only(top: 12.h),
        child: Text(section.title,
            style: TextStyle(
                fontSize: 12.r,
                fontWeight: FontWeight.bold,
                color: AppTheme.textSecondary)),
      ));
      blocks.addAll(rows);
    }
    if (blocks.isEmpty) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _cardHeading(Icons.fact_check_outlined, 'مواصفات المشروع'),
          SizedBox(height: 4.h),
          Text('${spec.label} · ${r.scope.label}',
              style: TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint)),
          ...blocks,
        ],
      ),
    );
  }

  /// How ready this request is to be priced.
  ///
  /// Derived, not stored — this page already holds the whole document, so it
  /// costs nothing. The owner additionally gets the single most valuable thing
  /// still missing, because "أكمل التفاصيل" with no subject is a nag and
  /// naming the gap is an instruction.
  Widget _readinessCard() {
    final RequestCompleteness c =
        RequestCompleteness.of(widget.askedService);
    final bool isOwner =
        usersCubit.currentUserModel?.phone == widget.askedService.customerPhone;
    final bool quotable = c.readiness == RequestReadiness.quotable;

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(
            quotable ? Icons.verified_outlined : Icons.info_outline,
            size: 18.r,
            color: quotable ? AppTheme.accent : AppTheme.textFaint,
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(c.readiness.label,
                    style: TextStyle(
                        fontSize: 13.r,
                        fontWeight: FontWeight.bold,
                        color: quotable ? AppTheme.accent : Colors.black87)),
                SizedBox(height: 2.h),
                Text(
                  isOwner && c.topGap != null
                      ? '${c.topGap!.label}: ${c.topGap!.why}'
                      : c.readiness.hint,
                  style: TextStyle(
                      fontSize: 11.5.r,
                      height: 1.5,
                      color: AppTheme.textFaint),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// One stored answer as a reader sees it, or `''` when it was never given.
  static String _answerText(Object? value, String? unit) {
    if (value == null) return '';
    if (value is bool) return value ? 'نعم' : 'لا';
    if (value is List) {
      final List<String> parts = value.whereType<String>().toList();
      return parts.isEmpty ? '' : parts.join('، ');
    }
    final String text = value.toString().trim();
    if (text.isEmpty) return '';
    return unit == null ? text : '$text $unit';
  }

  // ------------------------------------------------------------------- owner

  /// Reopens the request in the form that published it.
  ///
  /// This used to be a bottom sheet that could rewrite two fields — the
  /// description and the site photos — and its own doc comment explained why it
  /// refused the rest: the trades and the budget were priced against by
  /// everyone who had already applied. That reasoning was sound about the risk
  /// and wrong about the remedy, because the customer who picked the wrong city
  /// was left with one route out, which was to delete the request and lose
  /// every offer on it.
  ///
  /// So the whole form opens, and the risk is handled where it actually lives:
  /// `RequestFormPage._submit` asks before saving an edit to a request that
  /// already carries offers, and the applicants are told either way.
  Future<void> _openEditSheet() async {
    final bool saved = await showAskServiceSheet(
      context,
      cubit: usersCubit,
      user: usersCubit.currentUserModel!,
      existing: widget.askedService,
    );
    if (!saved || !mounted) return;
    // The form has already written and the cubit has already replaced the
    // shared model; this is only to repaint the page under it.
    setState(() {});
    showDoneToast('تم تعديل الطلب', context);
  }

  Future<void> _confirmDelete() async {
    // Wrapped, like every other dialog in the app: `MaterialApp` declares no
    // locale, so an unwrapped `AlertDialog` lays its title out from the left
    // and puts إلغاء/حذف on the wrong side of an Arabic screen.
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text(
            'حذف المشروع',
            style: TextStyle(
              fontSize: 16.r,
              color: MyStyles.c2,
              fontWeight: FontWeight.bold,
            ),
          ),
          content: Text(
            'هل تريد حذف هذا المشروع؟ لا يمكن التراجع عن ذلك.',
            style: TextStyle(fontSize: 14.r, color: Colors.black87),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء'),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text('حذف', style: TextStyle(color: Colors.red.shade700)),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;

    // The cubit removes the row locally, so the paginate call that used to
    // follow this was 15 wasted reads.
    final bool ok = await usersCubit.deleteAskedService(widget.askedService);
    if (!mounted) return;
    if (ok) {
      Navigator.of(context).pop();
    } else {
      showAlertToast(writeFailureText(usersCubit.lastRequestFailure, otherwise: 'تعذر حذف الطلب، حاول مرة أخرى'), context);
    }
  }
}
