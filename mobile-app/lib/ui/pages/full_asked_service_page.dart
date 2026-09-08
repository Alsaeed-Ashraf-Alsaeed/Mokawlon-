// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/moderation/content_filter.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart';
import 'package:real_state/ui/widgets/request/budget_chip.dart';
import 'package:real_state/ui/widgets/request/reputation_badge.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';

import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';
import '../widgets/applications_section.dart';
import '../widgets/asked_service_status.dart';
import '../../data/models/content_report_model.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/home/profile_section.dart';
import '../widgets/profile/profile_shell.dart';
import '../widgets/moderation/moderation_menu.dart';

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

  /// The customer who posted this project, once loaded.
  ///
  /// One document read, made only here. This is the screen where a contractor
  /// decides whether to spend an evening pricing a villa, so knowing who they
  /// would be working for is worth exactly one read — and it is not worth one
  /// per card on the feed, which is why the badge appears here and not there.
  UserModel? _poster;

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    super.initState();
    // Counted once per user per request, and never for the owner or a guest.
    usersCubit.registerAskedServiceView(widget.askedService).then((_) {
      if (mounted) setState(() {});
    });
    _loadPoster();
  }

  /// Never blocks the page: the project is readable without it, and a failure
  /// simply leaves the badge off rather than replacing the screen with an
  /// error.
  Future<void> _loadPoster() async {
    if (_isOwner) return;
    try {
      final UserModel poster = await usersCubit
          .getEachWorkerDataFromCubit(widget.askedService.customerPhone);
      if (!mounted) return;
      setState(() => _poster = poster);
    } catch (_) {
      // Left null.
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
          // Hides itself on your own request, so it never sits beside the
          // owner's edit/delete pair.
          ModerationMenu(
            authorPhone: widget.askedService.customerPhone,
            authorName: widget.askedService.customerName,
            kind: ReportedContentKind.askedService,
            contentId: widget.askedService.date,
            contentSummary: widget.askedService.serviceDetails,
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
              _scopeCard(),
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
                      widget.askedService.customerName,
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
              AskedServiceStatusBadge(status: widget.askedService.status),
            ],
          ),
          // The site itself, when the customer attached a maps link. Half of
          // pricing is distance, and until this button contractors asked for
          // the location in chat on every single job. The URL has already
          // passed the maps-host gate in `AskedService.fromJson`.
          if (widget.askedService.hasSiteLocation) ...<Widget>[
            SizedBox(height: 12.h),
            SizedBox(
              height: 40.h,
              child: OutlinedButton.icon(
                onPressed: () => openExternalUri(
                  context,
                  Uri.parse(AskedService.mapsUrlOrEmpty(
                      widget.askedService.locationUrl)),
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
          // The one document read this page makes on the poster pays for this
          // line, so it gets its own row rather than being squeezed in beside
          // the status pill where it had to be truncated.
          if (_poster != null) ...<Widget>[
            SizedBox(height: 12.h),
            Divider(height: 1.h, color: AppTheme.divider),
            SizedBox(height: 10.h),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: ReputationBadge(user: _poster!),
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
      child: Row(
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
        children: <Widget>[
          Icon(icon, size: 17.r, color: AppTheme.accent),
          SizedBox(height: 6.h),
          Text(
            value,
            maxLines: 1,
            textAlign: TextAlign.center,
            overflow: TextOverflow.ellipsis,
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

  // ------------------------------------------------------------------- owner

  /// Lets the owner change the two things about a published request that can
  /// legitimately change: what they wrote, and what the site looks like.
  ///
  /// This replaces a bare `showAlertDialog` holding an unlabelled text box and
  /// a button reading "نشر" on a request that was already published. It is now
  /// the same bottom sheet the rest of the app edits in, it says what it is,
  /// and it can reach the photos — without which "تعديل" could not undo a
  /// wrongly attached photo at all.
  Future<void> _openEditSheet() async {
    final bool saved = await openProfileSheet(
      context,
      (BuildContext _) => _EditRequestSheet(
        cubit: usersCubit,
        askedService: widget.askedService,
      ),
    );
    if (!saved || !mounted) return;
    // The sheet has already written and the cubit has already mutated the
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
      showAlertToast('تعذر حذف الطلب، حاول مرة أخرى', context);
    }
  }
}

/// The owner's edit form for a published request: the description, and the site
/// photos.
///
/// Follows the same contract as the sheets in `profile_sheets.dart` — the write
/// is awaited before anything is called a success, a failure keeps the sheet
/// open with a banner, and every `context` use after an `await` is guarded.
///
/// Deliberately does **not** edit the trades or the budget. Both were priced
/// against by everybody who has already applied, and changing them silently
/// under a stack of live offers is a different feature with a different
/// notification story; the description edit already tells applicants that
/// something moved.
class _EditRequestSheet extends StatefulWidget {
  const _EditRequestSheet({required this.cubit, required this.askedService});

  final UsersCubit cubit;
  final AskedService askedService;

  @override
  State<_EditRequestSheet> createState() => _EditRequestSheetState();
}

class _EditRequestSheetState extends State<_EditRequestSheet> {
  late final TextEditingController _details =
      TextEditingController(text: widget.askedService.serviceDetails);

  /// A working copy. The model is only updated once Firestore has accepted the
  /// write, so cancelling out of the sheet cannot leave a removed photo missing
  /// from the page behind it.
  late List<String> _images = <String>[...widget.askedService.images];

  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _details.dispose();
    super.dispose();
  }

  /// Whether anything actually changed. A save that writes the same bytes back
  /// still costs a write and still notifies every applicant that the request
  /// they quoted has been edited, which is a push notification about nothing.
  bool get _dirty {
    if (_details.text.trim() != widget.askedService.serviceDetails.trim()) {
      return true;
    }
    if (_images.length != widget.askedService.images.length) return true;
    for (int i = 0; i < _images.length; i++) {
      if (_images[i] != widget.askedService.images[i]) return true;
    }
    return false;
  }

  Future<void> _save() async {
    final String details = _details.text.trim();
    if (details.split(RegExp(r'\s+')).where((String w) => w.isNotEmpty).length <
        3) {
      setState(
          () => _error = 'لا يمكن أن تكون تفاصيل الخدمة أقل من ثلاث كلمات');
      return;
    }

    // Same gate the publish path applies. An edit is a second chance to post
    // something that would have been refused the first time.
    final String? blocked = ContentFilter.rejectionReason(details);
    if (blocked != null) {
      setState(() => _error = blocked);
      return;
    }

    if (!_dirty) {
      Navigator.of(context).pop(false);
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    final bool ok = await widget.cubit.editAskedSeriveDetails(
      widget.askedService.date,
      details,
      images: _images,
    );
    if (!mounted) return;
    if (!ok) {
      setState(() {
        _busy = false;
        _error = 'تعذر تعديل الطلب، حاول مرة أخرى';
      });
      return;
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return ProfileSheet(
      title: 'تعديل الطلب',
      subtitle: 'سيصل إشعار للمقاولين الذين قدموا عروضًا',
      icon: Icons.edit_note,
      children: <Widget>[
        if (_error != null) ProfileErrorBanner(message: _error!),
        CustomField(
          width: double.infinity,
          height: 150.h,
          minLines: 5,
          maxLines: 8,
          maxLength: 1000,
          controller: _details,
          hint: 'تفاصيل الخدمة ....',
          onTap: () => adjustCursor(_details, setState),
        ),
        SizedBox(height: 16.h),
        Align(
          alignment: Alignment.centerRight,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: <Widget>[
              Text(
                'صور الموقع',
                style: TextStyle(
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                  color: Colors.black87,
                ),
              ),
              SizedBox(height: 2.h),
              Text(
                'اختياري — تساعد المقاول على تسعير العمل بدقة',
                style: TextStyle(fontSize: 11.r, color: Colors.black54),
              ),
            ],
          ),
        ),
        SizedBox(height: 8.h),
        SitePhotoPicker(
          cubit: widget.cubit,
          urls: _images,
          enabled: !_busy,
          onChanged: (List<String> next) => setState(() => _images = next),
        ),
        SizedBox(height: 16.h),
        ProfileActionButton(
          text: 'حفظ التعديل',
          icon: Icons.check,
          busy: _busy,
          onTap: _save,
        ),
      ],
    );
  }
}
