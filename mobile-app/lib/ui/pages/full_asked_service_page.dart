// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/api/api_messages.dart';
import 'package:flutter/material.dart';
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor;
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/taken_down.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/quotes/minute_clock.dart' show MinuteClock;
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';
import 'package:real_state/ui/widgets/request/project_site_map_card.dart';

import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/own_content_banner.dart';
import '../../styles/my_style.dart';
import '../widgets/applications_section.dart';
import '../../data/models/service_application_model.dart';
import '../widgets/quotes/price_talk_sheets.dart' show priceLabelOf;
import 'my_quote_page.dart';
import 'accepted_offer_page.dart';
import 'project_offers_page.dart';
import '../../data/models/request_completeness.dart';
import '../../data/projects/project_schema.dart';
import '../widgets/profile/profile_sheets.dart';
import '../widgets/asked_service_status.dart';
import '../../data/models/content_report_model.dart';
import '../../data/api/content_ref.dart';
import '../widgets/moderation/moderation_menu.dart';
import '../widgets/moderation/project_page_routes.dart';
import 'package:real_state/ui/widgets/moderator_takedown.dart';
import 'package:real_state/ui/widgets/project_cancelled_banner.dart';
import 'package:real_state/data/api/request_queue_api.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import '../widgets/own_hold.dart';
import 'package:real_state/ui/widgets/project_card.dart'
    show
        kFirstOfferInvite,
        offersCountLabel,
        projectCardPlace,
        projectCardTitle,
        projectPosterPicture,
        projectPriceSentence,
        projectStartWindow;

/// The project page's ground: the cards sit white on it (design F).
const Color kProjectPageGround = Color(0xFFF6F7F6);

/// What the page says once its owner's edit is saved: «أُعيد إرسال طلبك للمراجعة», always (0511: the only edit is a refused or
/// taken-down project's, which makes a NEW project and sends it to the moderators; the owner, 22 Nov 2026, item 7, whose form half
/// is a27b4b633). [before] is the project's state when the form opened, kept for the callers that name it.
String editSavedLine(AskedServiceStatus before) => kEditResubmittedLine;

/// What the page says when the save's answer never came and the page READ that the replacement had gone through (APP-FAIL-TIMEOUT,
/// 0511): it opens the new project and says only that it was sent.
const String kReplaceSentLine = 'تم الإرسال';

/// The toast after a refused or taken-down project's edit is saved: its replacement went to the moderators as new.
const String kEditResubmittedLine = 'أُعيد إرسال طلبك للمراجعة';

/// One published service request.
///
/// Rebuilt: the previous version was a single fixed `520.h` textured panel that
/// stayed the same height whether the description was two lines or twenty, so
/// almost every request rendered as a mostly empty green box. The page now
/// grows with its content and separates the poster, the description, and the
/// application flow into their own blocks.
///
/// Design F (the owner, 16 Nov 2026, first-hand: «F», of six rendered designs): the project's photos fill the top
/// under round buttons, with the title, the place and the price written on them; the publisher right under the photos
/// («put the publisher avatar to the top below the image», the same day); «مواصفات المشروع»; and the quote button in
/// a bar fixed at the screen's bottom. No new read: the page reads what it read before.
///
/// To the project's own customer the page draws no offers (the owner, 17 Nov 2026, first-hand: «make a new page for the
/// offers … instead of them being in the bottom of the project details page»): «عرض كل العروض على هذا المشروع», under
/// the publisher, opens them on [ProjectOffersPage]; the hire's card is right under the status (22 Nov 2026).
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

class _FullAskedServcePogeState extends State<FullAskedServcePoge> with ReadsAgainWhenShown<FullAskedServcePoge>, OwnHold<FullAskedServcePoge> {
  /// Shown again (a page above it popped), or a push heard while it is on screen: the opening read, again. A board's row
  /// is read whole again ([_loadWhole]), so a project closed or hired since shows its state. The owner's own row has no
  /// opening read, but its state is read again all the same ([UsersCubit.refreshProjectState]) — a close the contractor
  /// accepted in the chat, a hire, a cancel on another phone — BEFORE the section below reads again, so its buttons («تم
  /// إنجاز المشروع», «إلغاء المشروع», the rating) answer the state as it now stands (the owner, 12 Nov 2026: «every actions
  /// should push a notification and update the relevant page»).
  @override
  Future<void> readAgain() async {
    if (_isOwner && !_isPublicApiRow) {
      final bool moved = await usersCubit.refreshProjectState(widget.askedService);
      if (!mounted) return;
      if (moved) setState(() {});
    }
    // The section's quote too: an edit or a withdrawal on «عرضي على هذا المشروع» shows on this page's bar.
    _sectionReads.value++;
    if (_isPublicApiRow) await _loadWhole();
  }

  /// Bumped by [readAgain], so the [ApplicationsSection] below reads again with the page.
  final ValueNotifier<int> _sectionReads = ValueNotifier<int>(0);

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
    }
    // No «إبلاغ» or «حظر» on your own request (REPORT-BY-CONTENT). A board's row names no customer, so the
    // viewer's own door is asked once; only its 200 takes the menu away.
    if (_isPublicApiRow && !_isOwner) {
      // Nobody signed in has no project of his own to wait for.
      if (!isGuestUser) startOwnHold();
      usersCubit.ownsRequestOnServer(widget.askedService.apiId).then((bool mine) {
        if (!mounted) return;
        setState(() {
          releaseOwnHold();
          if (mine) _mineOnServer = true;
        });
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
          ..cancelledAt = whole.cancelledAt
          ..posterFirstName = whole.posterFirstName
          // The poster's picture (S-C3a's `posterImageUrl`, parsed by fetchOne): a board's card carries none, so before this the
          // page drew the stock picture for every project opened from the board or the home carousel (phone's look at 14b5e4a2).
          // The page's read is the newer word, so it is taken as it is: a picture removed since is gone here too.
          ..customerImageUrl = whole.customerImageUrl;
      });
    } catch (_) {
      // Left as the card had it.
    }
  }

  /// The project's age, read the way a person would say it.
  ///
  /// The raw `2026-08-20 10:00` this used to show made every project look
  /// equally current. "منذ 4 أشهر" is the single most useful thing a contractor
  /// can know before pricing one — a request that old is usually already built.
  String _postedAgo(DateTime now) {
    final DateTime? posted = DateTime.tryParse(widget.askedService.date);
    if (posted == null) {
      // Unparseable dates keep the old rendering rather than showing nothing.
      return widget.askedService.date.length >= 16
          ? widget.askedService.date.substring(0, 16)
          : widget.askedService.date;
    }
    return arabicRelativeTime(posted, now: now);
  }

  /// The contractor's quote button, lifted out of [ApplicationsSection] into the bar fixed at the screen's bottom
  /// (design F): set by the section exactly when it would have drawn the button itself.
  final ValueNotifier<QuoteBarDoor?> _quoteBar = ValueNotifier<QuoteBarDoor?>(null);

  /// The photo the top shows, as the reader swipes through them.
  int _photoIndex = 0;

  @override
  void dispose() {
    editServiveController.dispose();
    _quoteBar.dispose();
    _sectionReads.dispose();
    super.dispose();
  }

  /// `currentUserModel` is null for guests and while the user doc is still
  /// loading; the old force-unwrap crashed the page instead of just hiding the
  /// owner-only controls.
  bool get _isOwner =>
      !isGuestUser &&
      usersCubit.currentUserModel != null &&
      widget.askedService.customerPhone == usersCubit.currentUserModel!.phone;

  /// The photos the top of the page shows: the project's own, else the board card's cover until the whole read lands,
  /// else the customer's reference photos (the owner, 18 Nov 2026: «it should contain the images and if there are not
  /// images to be green»). Green only when the project carries no photo of either kind.
  List<String> get _heroPhotos {
    final AskedService s = widget.askedService;
    if (s.images.isNotEmpty) return s.images;
    if (s.coverPhoto.isNotEmpty) return <String>[s.coverPhoto];
    return s.inspirationImages;
  }

  /// The top is showing the reference photos, not the site's: it says so on them, as the strip below does.
  bool get _heroIsReference {
    final AskedService s = widget.askedService;
    return s.images.isEmpty && s.coverPhoto.isEmpty && s.inspirationImages.isNotEmpty;
  }

  /// «موعد البدء»: the board card's, else the project's own answer; none for «غير محدد», which says nothing.
  String? get _start => projectStartWindow(widget.askedService);

  @override
  Widget build(BuildContext context) {
    final AskedService s = widget.askedService;
    // On a public row the section is a contractor's own quote, through the seam (H5-1b-3: D12 read, D13 filed); its button is
    // drawn in the bottom bar ([_quoteBar]). The customer's side never draws on a public row, and a guest or a browsing customer
    // gets nothing from the section at all. To the customer it draws the hire alone: the offers are on «العروض على هذا المشروع»
    // (17 Nov 2026).
    final Widget section = ApplicationsSection(
      askedService: s,
      quoteBar: _quoteBar,
      drawsOffers: false,
      // The contractor's own quote is not drawn on the project (the owner, 16 Nov 2026): the bar says how it stands and opens
      // «عرضي على هذا المشروع».
      drawsMyQuote: false,
      readsAgain: _sectionReads,
      // An approval or a completion down in the section moves the status pill drawn on the photo.
      onLifecycleChanged: () {
        if (mounted) setState(() {});
      },
    );
    // The route this page sits on is recorded under the project's id so the block refusal's «فتح المشروع», pressed on an offer card of the
    // offers pages above it, goes back to it ([ProjectPageRoutes]). Not for a board-row copy: it draws no «إلغاء المشروع», the button
    // the dialog names. The holder is a widget around the Scaffold so that a page or a dialog over this one does not rebuild the page.
    return ProjectRouteHolder(
      projectId: _isPublicApiRow ? '' : s.apiId,
      child: Scaffold(
      backgroundColor: kProjectPageGround,
      // The quote button stays on the screen (design F): the budget and «تقديم عرض سعر», wherever the reader has
      // scrolled to. Drawn only when the section would have drawn the button.
      bottomNavigationBar: ValueListenableBuilder<QuoteBarDoor?>(
        valueListenable: _quoteBar,
        builder: (BuildContext context, QuoteBarDoor? door, Widget? _) =>
            door == null ? const SizedBox.shrink() : _quoteBarView(door),
      ),
      body: SafeArea(
        bottom: false,
        child: Stack(
          children: <Widget>[
            SingleChildScrollView(
              padding: EdgeInsets.only(bottom: 28.h),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  // Design F (the owner, 16 Nov 2026, first-hand: «F», of six rendered): the project's photos fill the
                  // top, its title and price written on them; the publisher right under them (the owner, the same day:
                  // «put the publisher avatar to the top below the image»); then what a contractor prices from.
                  _hero(),
                  // «تم إلغاء هذا المشروع», for the project's parties (owner, 10 Nov: a status on the top of the
                  // project, both sides). It draws for whatever this page holds that reads as cancelled: the customer's
                  // own row (D10 carries it) and a hired contractor's D2 read. A stranger's D2 carries no cancelledAt
                  // (0390: the public page says only «مغلق»), so a stranger is never shown this.
                  if (s.isCancelled) const ProjectCancelledBanner(),
                  // «مشروعك», to the publisher only: by the row or by the server's word, as the report menu is.
                  if (_isOwner || _mineOnServer) const OwnContentBanner.project(),
                  // The hire's card — «تم إنجاز المشروع» and «إلغاء المشروع» while the work is under way, the rating once it has
                  // ended — right under the project's status, to its customer (the owner, 22 Nov 2026, «4-fix it»: it was the
                  // last thing on the page, after every specification, six screens down). The section draws nothing else here.
                  // A project a report's takedown hid (D10 reads it to its owner, 0511) is READ-ONLY: its takedown line, no hire card,
                  // no offers; the one thing its owner can do is «عدّل وأعد الإرسال», in the top bar.
                  // MOD-CANCEL (MC-APP-PROJECT): a project a moderator CANCELLED says so already, in the band above and on the photo's
                  // status; its takedown line («أُخفي بعد مراجعة بلاغ») is a report's alone ([takenDownByReport]), which a review-door cancel never had.
                  if (_isOwner && takenDownByReport(s)) const Padding(padding: EdgeInsets.fromLTRB(16, 12, 16, 0), child: Align(alignment: AlignmentDirectional.centerStart, child: TakenDownPill())),
                  if (_isOwner && !s.takenDown) section,
                  FadeSlideIn(child: _posterBlock()),
                  // «عرض كل العروض على هذا المشروع», where «تم العثور على مقاول» was (the owner, 17 Nov 2026, first-hand:
                  // «remove done found a contractor , because if the user accepted an offer now they found a contractor
                  // and close the project», «make a button call it see all the offers to this project», then «make a new
                  // page for the offers»): the offers are on their own page. None while an admin still has the project,
                  // where nobody can offer yet.
                  if (_isOwner && !s.status.awaitingReview && !s.takenDown)
                    Padding(
                      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
                      child: _allOffersButton(),
                    ),
                  // «وصف المشروع», then «مواصفات المشروع» right under it: the owner, 16 Nov 2026, first-hand («in the
                  // project page you make the project details below the project description and that's it»), after
                  // «ما تحتاجه للتسعير» was removed («DO IT», the same day), which said again what this card says.
                  FadeSlideIn(delay: const Duration(milliseconds: 60), child: _descriptionCard()),
                  FadeSlideIn(delay: const Duration(milliseconds: 120), child: _briefCard()),
                  // What the customer wants it to look like, carried over from a دفتر أفكار — see
                  // [AskedService.inspirationImages]. The site's own photos are the top of the page now.
                  SitePhotoStrip(
                    urls: s.inspirationImages,
                    singleLabel: 'صورة مرجعية — الشكل المطلوب',
                    pluralLabel: 'صور مرجعية — الشكل المطلوب',
                    icon: Icons.lightbulb_outline,
                    hint: 'أعمال منفذة اختارها العميل كمرجع لما يريده',
                  ),
                  // Not to the publisher (the owner, 16 Nov 2026, first-hand: «remove the card with open in maps … and
                  // remove the ready for deciding»): their offers hang off the card above. A contractor keeps the
                  // readiness («2-yes»).
                  if (!(_isOwner || _mineOnServer)) ...<Widget>[
                    _readinessCard(),
                    // «موقع المشروع»: to the contractor whose offer was accepted alone (16 Nov 2026), as the server
                    // decides; nothing for anyone else.
                    ProjectSiteMapCard(askedService: s),
                  ],
                  // Everyone else's section where it always was: it draws nothing on the page, and sets the bottom bar.
                  if (!_isOwner) section,
                ],
              ),
            ),
            PositionedDirectional(top: 10.h, start: 12.w, end: 12.w, child: _topButtons()),
          ],
        ),
      ),
    ),
    );
  }

  /// Round white buttons over the photo: back at the start; the page's own actions in one pill at the end.
  Widget _topButtons() {
    Widget round(Widget child) => Container(
          decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24.r), boxShadow: AppTheme.shadow),
          child: child,
        );
    return Row(
      children: <Widget>[
        round(IconButton(
          key: const ValueKey<String>('projectPageBack'),
          tooltip: 'رجوع',
          onPressed: () => Navigator.of(context).maybePop(),
          icon: Icon(Icons.arrow_back, size: 20.r, color: AppTheme.textPrimary),
        )),
        const Spacer(),
        round(Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            // G3: a listed moderator takes an open request down from here (the review door's rejection); a hired one
            // is past it, and the door refuses it. Never on his OWN project, by the row or by the server's word: the red
            // «إخفاء المحتوى» would hide his own project from himself (the owner, 23 Nov 2026, pathwalk item 19). Someone
            // else's keeps it.
            if (!ownHeld && !(_isOwner || _mineOnServer))
              ModeratorTakedownButton(
                live: requestIsLive(widget.askedService),
                // W7: this takedown cancels the project, its offers and its booked visits, and the box says so before «إخفاء».
                warning: kProjectTakedownWarning,
                // N4: the reason reaches the project's owner, «صاحب المشروع».
                reasonLabel: kTakedownCopy['reasonProject'],
                hide: (String note) => RequestQueueApi.fromEnvironment().decide(widget.askedService.apiId, publish: false, seen: widget.askedService.status.name, note: note),
              ),
            // Bookmarking your own request is nonsense — you already have "طلباتي"; for everyone else this is how the
            // job gets kept for tomorrow's quoting session.
            if (!ownHeld && !(_isOwner || _mineOnServer)) SaveRequestButton(askedService: widget.askedService, size: 21.r),
            // 0511: «عدّل وأعد الإرسال» on a project a moderator refused or took down, and nowhere else; D4 refuses any other
            // `edit_locked`. Not once an offer is accepted either (E-a: `edit_hired`).
            if (_isOwner && ownerMayEdit(widget.askedService))
              IconButton(
                tooltip: 'عدّل وأعد الإرسال',
                onPressed: _openEditSheet,
                icon: Icon(Icons.edit, size: 20.r, color: AppTheme.textPrimary),
              ),
            // Not while the work is under way: the server refuses it (`request_hired`, «ألغِ المشروع أولًا»), and the hire's
            // card at the top offers «إلغاء المشروع» (the owner, 22 Nov 2026, «4-fix it»).
            if (_isOwner && !widget.askedService.isInProgress && !widget.askedService.takenDown)
              IconButton(
                tooltip: 'حذف',
                onPressed: _confirmDelete,
                icon: Icon(Icons.delete_outline, size: 22.r, color: AppTheme.textPrimary),
              ),
            // By the request's id (REPORT-BY-CONTENT): a board's row names no customer, and the server finds whom.
            // Never on your own, so it never sits beside the owner's edit/delete pair: by the row, or by the server's
            // word ([_mineOnServer]).
            if (!_isOwner && !_mineOnServer)
              ModerationMenu(
                authorPhone: widget.askedService.customerPhone,
                // The name the page heads itself with: the customer's where the row carries it, else the poster's first name (0318), never
                // the job [AskedService.heading] falls back to. A board's row carries no customer, so the box said «حظر هذا الحساب» where the
                // page said «عميل» (offrw walkfix N6, the walk of 7 Dec 2026).
                authorName: widget.askedService.customerName.isNotEmpty ? widget.askedService.customerName : widget.askedService.posterFirstName,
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
        )),
      ],
    );
  }

  /// The top of the page: the project's photos to swipe, darkened at the foot where its words are written — the
  /// urgency, the status, which photo of how many, the project type, the contract and the place, and the price. A
  /// project with no photo of either kind draws the same words on the app's green, so it never opens on an empty frame.
  Widget _hero() {
    final AskedService s = widget.askedService;
    final List<String> photos = _heroPhotos;
    final bool hasPhoto = photos.isNotEmpty;
    final int at = _photoIndex.clamp(0, photos.isEmpty ? 0 : photos.length - 1);
    final Widget words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Wrap(
          spacing: 6.w,
          runSpacing: 4.h,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: <Widget>[
            // Urgency while the request is open — a closed urgent job is finished business.
            if (s.isUrgent && s.isOpen)
              const AppChip(label: 'عاجل', icon: Icons.bolt, color: Colors.white, background: Color(0xFFC62828)),
            AskedServiceStatusBadge(status: s.status, label: s.statusLabel),
            if (_heroIsReference)
              const AppChip(
                key: ValueKey<String>('projectTopIsReference'),
                label: 'صور مرجعية',
                icon: Icons.lightbulb_outline,
                color: Colors.white,
                background: Colors.black45,
              ),
            if (photos.length > 1)
              Container(
                key: const ValueKey<String>('projectPhotoCount'),
                padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 3.h),
                decoration: BoxDecoration(color: Colors.black45, borderRadius: BorderRadius.circular(20.r)),
                child: Text('${at + 1} / ${photos.length}',
                    textDirection: TextDirection.ltr,
                    style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.w700, color: Colors.white)),
              ),
          ],
        ),
        SizedBox(height: 8.h),
        Text(
          projectCardTitle(s),
          key: const ValueKey<String>('projectPageTitle'),
          style: TextStyle(fontSize: 23.r, fontWeight: FontWeight.w800, color: Colors.white, height: 1.3),
        ),
        SizedBox(height: 2.h),
        Text(projectCardPlace(s), style: TextStyle(fontSize: 13.r, color: Colors.white70)),
        SizedBox(height: 10.h),
        _pricePill(onPhoto: hasPhoto),
      ],
    );
    // Room above the words for the round buttons, which float over the top of the page.
    final Widget foot = IgnorePointer(
      child: Container(
        constraints: BoxConstraints(minHeight: hasPhoto ? 300.h : 0),
        padding: EdgeInsets.fromLTRB(16.w, 70.h, 16.w, 16.h),
        alignment: AlignmentDirectional.bottomStart,
        child: words,
      ),
    );
    if (!hasPhoto) return ColoredBox(key: const ValueKey<String>('projectPageTop'), color: AppTheme.accent, child: foot);
    final double width = MediaQuery.sizeOf(context).width;
    return Stack(
      key: const ValueKey<String>('projectPageTop'),
      children: <Widget>[
        Positioned.fill(
          child: PageView.builder(
            key: const ValueKey<String>('projectPagePhotos'),
            itemCount: photos.length,
            onPageChanged: (int i) => setState(() => _photoIndex = i),
            // The small variant the width asks for (image_variants.dart); the viewer is what fetches the full size.
            itemBuilder: (BuildContext context, int i) => GestureDetector(
              onTap: () => SitePhotoViewer.open(context, urls: photos, initialIndex: i),
              child: RemoteImage(url: photos[i], width: width, height: 300.h, backgroundColor: AppTheme.tint),
            ),
          ),
        ),
        Positioned.fill(
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment.bottomCenter,
                  stops: const <double>[0.3, 1],
                  colors: <Color>[Colors.transparent, Colors.black.withValues(alpha: 0.78)],
                ),
              ),
            ),
          ),
        ),
        foot,
      ],
    );
  }

  /// The price as one line of words, on the green over a photo and in white over the green: «من 20,000 إلى 40,000
  /// ريال» (the card's «من / إلى», the owner, 15 Nov 2026). Grey where no budget was stated.
  Widget _pricePill({required bool onPhoto}) {
    final String? price = projectPriceSentence(widget.askedService);
    final Color ground = price == null ? Colors.black38 : (onPhoto ? AppTheme.accent : Colors.white);
    final Color ink = price == null || onPhoto ? Colors.white : AppTheme.accent;
    return Container(
      key: const ValueKey<String>('projectPagePrice'),
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
      decoration: BoxDecoration(color: ground, borderRadius: BorderRadius.circular(12.r)),
      child: Text(price ?? 'بدون ميزانية', style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.w800, color: ink)),
    );
  }

  /// Who posted it, right under the photo (the owner, 16 Nov 2026: «put the publisher avatar to the top below the
  /// image»), and the project's counts under them: offers, views, the start, and its age at the end. The whole row opens
  /// the customer's public profile, reached through this request (S-C1, `by-request`).
  Widget _posterBlock() {
    final AskedService s = widget.askedService;
    final bool opens = s.apiId.isNotEmpty;
    final String? start = _start;
    Widget meta(IconData icon, String label, {Color? colour}) => Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(icon, size: 14.r, color: colour ?? AppTheme.textFaint),
            SizedBox(width: 4.w),
            // Breaks under its icon rather than run past the line, at a large text size.
            Flexible(
              child: Text(label,
                  style: TextStyle(
                      fontSize: 12.r,
                      color: colour ?? AppTheme.textSecondary,
                      fontWeight: colour == null ? FontWeight.w400 : FontWeight.w700)),
            ),
          ],
        );
    return Material(
      color: Colors.white,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          InkWell(
            key: const ValueKey<String>('requestPublisherProfile'),
            onTap: opens
                ? () => Navigator.of(context).push(MaterialPageRoute<void>(
                    builder: (_) => PublicProfilePage(door: ProfileDoor.request, thing: widget.askedService.apiId)))
                : null,
            child: Padding(
              padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 12.h),
              child: Row(
                children: <Widget>[
                  Container(
                    padding: EdgeInsets.all(2.5.r),
                    decoration: BoxDecoration(shape: BoxShape.circle, color: AppTheme.tint.withValues(alpha: 0.6)),
                    child: RemoteAvatar(
                      key: const ValueKey<String>('requestPosterAvatar'),
                      url: projectPosterPicture(s, usersCubit.currentUserModel),
                      radius: 22.r,
                      backgroundColor: AppTheme.tint,
                      fallbackAsset: kCustomerPictureAsset,
                    ),
                  ),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        // The customer's name where the row has one, else the poster's first name (0318), else the job.
                        Text(s.heading,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
                        SizedBox(height: 2.h),
                        Text(opens ? 'صاحب المشروع · عرض الملف' : 'صاحب المشروع',
                            style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                      ],
                    ),
                  ),
                  // Mirrored in RTL: it points left, into the profile.
                  if (opens) Icon(Icons.chevron_right, size: 22.r, color: AppTheme.textFaint),
                ],
              ),
            ),
          ),
          Divider(height: 1, thickness: 1, indent: 16.w, endIndent: 16.w, color: Colors.black.withValues(alpha: 0.06)),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Wrap(
                    spacing: 14.w,
                    runSpacing: 4.h,
                    children: <Widget>[
                      meta(
                        Icons.groups_outlined,
                        s.applicationsCount == 0 && s.isOpen ? kFirstOfferInvite : offersCountLabel(s.applicationsCount),
                        colour: AppTheme.accent,
                      ),
                      // Older requests predate the counter and read 0: no count rather than a zero that says «ignored».
                      if (s.views > 0) meta(Icons.visibility_outlined, '${s.views}'),
                      if (start != null) meta(Icons.event_outlined, 'البدء: $start'),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                // Each minute while the page is shown (F-sweep F38).
                Flexible(child: MinuteClock(builder: (BuildContext _, DateTime now) => meta(Icons.schedule, _postedAgo(now)))),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// The bar at the screen's bottom: the budget, and the quote button the section handed up ([QuoteBarDoor]).
  Widget _quoteBarView(QuoteBarDoor door) {
    final ServiceApplication? mine = door.mine;
    final VoidCallback? apply = door.apply;
    final String? price = projectPriceSentence(widget.askedService);
    final Widget words;
    final Widget? button;
    if (mine != null) {
      // A quote filed: how it stands and what it asks, and the door to its page (16 Nov 2026).
      final ({IconData icon, String label, Color colour}) st = myQuoteStatus(mine);
      words = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(st.icon, size: 14.r, color: st.colour),
              SizedBox(width: 4.w),
              Flexible(
                child: Text(st.label,
                    key: const ValueKey<String>('projectQuoteStatus'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: st.colour)),
              ),
            ],
          ),
          if (mine.hasPrice)
            Text(priceLabelOf(mine.price),
                key: const ValueKey<String>('projectQuotePrice'),
                style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.w800, color: AppTheme.textPrimary)),
        ],
      );
      button = _barButton(Icons.visibility_outlined, 'تفاصيل عرضك', _openMyQuote);
    } else if (apply != null) {
      words = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text('الميزانية', style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint)),
          Text(price ?? 'بدون ميزانية',
              style: TextStyle(
                  fontSize: 14.r,
                  fontWeight: FontWeight.w800,
                  color: price == null ? AppTheme.textSecondary : AppTheme.accent)),
        ],
      );
      button = _barButton(Icons.send, 'تقديم عرض سعر', apply);
    } else {
      // No quote, and none may be filed: the project is off the market (the card at the page's end used to say this).
      words = Row(
        children: <Widget>[
          Icon(Icons.lock_outline, size: 16.r, color: Colors.grey.shade600),
          SizedBox(width: 8.w),
          Expanded(
            child: Text(
              widget.askedService.isCompleted ? 'اكتمل هذا المشروع ولم يعد يستقبل عروضًا' : 'لم يعد هذا الطلب يستقبل عروضًا',
              style: TextStyle(fontSize: 12.r, color: Colors.grey.shade700),
            ),
          ),
        ],
      );
      button = null;
    }
    return Container(
      key: const ValueKey<String>('projectQuoteBar'),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: <BoxShadow>[
          BoxShadow(color: Colors.black.withValues(alpha: 0.08), blurRadius: 12, offset: const Offset(0, -2)),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h),
          child: Row(
            children: <Widget>[
              Expanded(child: words),
              if (button != null) ...<Widget>[SizedBox(width: 12.w), button],
            ],
          ),
        ),
      ),
    );
  }

  Widget _barButton(IconData icon, String label, VoidCallback onPressed) => SizedBox(
        height: 48.h,
        child: ElevatedButton.icon(
          style: ElevatedButton.styleFrom(
            backgroundColor: AppTheme.accent,
            foregroundColor: Colors.white,
            elevation: 0,
            padding: EdgeInsets.symmetric(horizontal: 18.w),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
          ),
          onPressed: onPressed,
          icon: Icon(icon, size: 17.r),
          label: Text(label, style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white)),
        ),
      );

  /// [kAllOffersButton]: the project's offers on their own page ([ProjectOffersPage]). Back here, the page is drawn
  /// again (an offer accepted there moved the project on: its pill), and the hire below reads again with it
  /// ([readAgain]).
  ///
  /// Once somebody is hired ([projectHasHire]) it is [kAcceptedOfferButton] and opens the hired offer alone
  /// ([AcceptedOfferPage]; the owner, 17 Nov 2026, first-hand: «show all the offers buttons should move to show the accepted
  /// offer»), which links to every offer.
  Widget _allOffersButton() {
    final bool hired = projectHasHire(widget.askedService);
    return ElevatedButton.icon(
      key: ValueKey<String>(hired ? 'projectAcceptedOffer' : 'projectAllOffers'),
      style: ElevatedButton.styleFrom(
        backgroundColor: AppTheme.accent,
        foregroundColor: Colors.white,
        elevation: 0,
        minimumSize: Size.fromHeight(46.h),
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 10.h),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14.r)),
      ),
      onPressed: hired ? _openAcceptedOffer : _openAllOffers,
      icon: Icon(hired ? Icons.handshake_outlined : Icons.local_offer_outlined, size: 18.r),
      label: Text(
        hired ? kAcceptedOfferButton : kAllOffersButton,
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white),
      ),
    );
  }

  Future<void> _openAllOffers() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: OpenedFromProjectPage(projectId: widget.askedService.apiId, child: ProjectOffersPage(askedService: widget.askedService)),
        ),
      ),
    );
    if (mounted) setState(() {});
  }

  /// [kAcceptedOfferButton]: the hired offer on its own page. Back here, the page is drawn again, as from the offers.
  Future<void> _openAcceptedOffer() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: OpenedFromProjectPage(projectId: widget.askedService.apiId, child: AcceptedOfferPage(askedService: widget.askedService)),
        ),
      ),
    );
    if (mounted) setState(() {});
  }

  /// «تفاصيل عرضك»: the contractor's quote on its own page; back here, the bar reads the quote again.
  Future<void> _openMyQuote() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: MyQuotePage(askedService: widget.askedService, fromProject: true),
        ),
      ),
    );
  }

  /// The heading every card on this page carries: a tinted icon badge and a title, drawn once instead of hand-rolled
  /// per card.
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
            style: TextStyle(fontSize: 14.r, color: AppTheme.textPrimary, fontWeight: FontWeight.bold),
          ),
        ),
      ],
    );
  }

  /// The customer's words, and the trades it was filed under at their foot.
  Widget _descriptionCard() {
    final List<String> trades = widget.askedService.services;
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _cardHeading(Icons.description_outlined, 'وصف المشروع'),
          SizedBox(height: 12.h),
          Text(
            widget.askedService.serviceDetails,
            textDirection: TextDirection.rtl,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 14.r, color: Colors.black87, height: 1.6),
          ),
          if (trades.isNotEmpty) ...<Widget>[
            SizedBox(height: 12.h),
            Align(alignment: Alignment.centerRight, child: TradeChips(services: trades, max: 8)),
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
        final String text = projectAnswerText(r.specs[field.key], field.unit);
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
      key: const ValueKey<String>('projectSpecsCard'),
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
      key: const ValueKey<String>('projectReadinessCard'),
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

  // ------------------------------------------------------------------- owner

  /// Reopens a project a moderator refused or took down in the form that published it (0511): the save makes a NEW project and
  /// deletes this one, and the page opens the new project.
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
    // Asked before the form opens: the save is what sends a refused project back.
    final String said = editSavedLine(widget.askedService.status);
    final bool saved = await showAskServiceSheet(
      context,
      cubit: usersCubit,
      user: usersCubit.currentUserModel!,
      existing: widget.askedService,
    );
    if (!saved || !mounted) return;
    // The old project is deleted and its replacement is a new row with a new address (0511): the page opens THAT one, in this
    // page's place, so the back button leads to the list and not to a project that answers «not found».
    final AskedService? made = usersCubit.lastReplacement;
    showDoneToast(usersCubit.lastReplacementRecovered ? kReplaceSentLine : said, context);
    if (made == null) {
      Navigator.of(context).maybePop();
      return;
    }
    await Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: FullAskedServcePoge(askedService: made),
        ),
      ),
    );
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
