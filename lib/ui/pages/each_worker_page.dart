import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/json_parsing.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/notifications/notification_events.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/request/invite_to_bid_sheet.dart';
import 'package:real_state/ui/widgets/request/save_contractor_button.dart';
import 'package:real_state/ui/widgets/request/verified_badge.dart';
import 'package:real_state/ui/widgets/home/animations.dart';

import '../../data/models/idea_model.dart';
import '../../data/models/project.dart';
import '../../logic/ideas/ideabooks_store.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../data/models/content_report_model.dart';
import '../widgets/custom_textformfield.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/ideas/idea_tile.dart';
import '../widgets/ideas/save_to_ideabook_sheet.dart';
import '../widgets/moderation/moderation_menu.dart';
import 'idea_photo_page.dart';

class EachWorkerPage extends StatefulWidget {
  const EachWorkerPage({Key? key, required this.worker}) : super(key: key);

  // Final: nothing reassigns it. The model it points at is still mutated in
  // place (comments are appended after a write lands), which `final` allows.
  final UserModel worker;

  @override
  State<EachWorkerPage> createState() => _EachWorkerPageState();
}

class _EachWorkerPageState extends State<EachWorkerPage> {
  UserModel? eachWorker;

  late UsersCubit usersCubit;
  late NotificationsCubit notificationsCubit;
  ScrollController scrollController = ScrollController();
  List<ProjectModel> projects = [];

  /// The same portfolio, projected into the shape معرض الأفكار renders — so a
  /// photo found on a profile can be saved into a دفتر أفكار exactly as one
  /// found in the gallery can, and opens the same viewer with the same
  /// "اطلب عرض سعر لعمل مثل هذا" button on it.
  ///
  /// Rebuilt by [setProjects] whenever [eachWorker] changes, so the attribution
  /// follows an edit to the profile above it.
  List<IdeaPhoto> ideaPhotos = <IdeaPhoto>[];
  List<CommentModel> comments = [];
  bool wasAddingCommet = false;
  bool showRateBar = false;
  bool checkConfesssion = false;
  bool wasAddingRating = false;
  bool openCommissionBar = false;

  /// Nullable on purpose: a guest never has one, and the old `late` field threw
  /// a `LateInitializationError` the moment any build path read it. It is also
  /// populated asynchronously by `UsersCubit`, so it can still be null for a
  /// signed-in user who taps fast — every read goes through the helpers below.
  UserModel? currentUser;
  double rate = 3;
  double? workerRate;

  /// A user may never rate or comment on their own profile.
  bool get isViewingSelf {
    final UserModel? me = currentUser;
    return me != null && me.phone.isNotEmpty && me.phone == eachWorker!.phone;
  }

  /// The owner's rule: a customer can rate and comment on a contractor, a
  /// contractor cannot. Contractors and guests still see everything read-only.
  bool get canAssess {
    final UserModel? me = currentUser;
    return !isGuestUser && me != null && me.wasCustomer && !isViewingSelf;
  }

  void setProjects() {
    projects =
        eachWorker!.projects.map((e) => ProjectModel.fromJson(e)).toList();
    // Computed once here rather than per tile: the projection is cheap but the
    // lookup behind `_ideaFor` is linear, and doing both inside `itemBuilder`
    // makes drawing a portfolio quadratic in its own size.
    ideaPhotos = IdeaPhoto.fromContractor(eachWorker!);
    setTheState();
  }

  void setTheState() {
    setState(() {});
  }

  /// Opens an external app, reporting failure as an Arabic toast.
  ///
  /// The `canLaunchUrl` pre-check this used to make was the reason the WhatsApp
  /// and call buttons did nothing on modern Android: from API 30 that call
  /// answers out of the manifest's `<queries>` list, which this app did not
  /// have, so it returned false for WhatsApp on every phone that had WhatsApp
  /// installed and the launch was skipped without ever being attempted.
  Future<void> openExternal(Uri uri, String failureMessage) {
    // Both contact buttons on this page (call and WhatsApp) come through here,
    // so the contractor is told about a lead from one place rather than from
    // each button.
    notifyContacted();
    return openExternalUri(context, uri, failureMessage: failureMessage);
  }

  /// Whether this visit has already announced itself to the contractor.
  ///
  /// Tapping call and then WhatsApp in the same visit is one lead, not two, and
  /// a contractor who gets pinged twice for one customer stops reading the
  /// notification. Scoped to the page instance on purpose: coming back days
  /// later genuinely is a new approach, so it is not persisted the way
  /// `registerAskedServiceView` persists a view.
  bool _announcedContact = false;

  /// Tells the contractor somebody opened a contact channel to them.
  ///
  /// Fire-and-forget, like the rating and comment notices below: opening the
  /// dialler must not wait on a Firestore write, and must not fail if it fails.
  void notifyContacted() {
    if (_announcedContact || isGuestUser || isViewingSelf) return;

    final UserModel? me = currentUser;
    final String recipient = eachWorker?.phone ?? '';
    if (me == null || recipient.isEmpty || recipient == me.phone) return;

    _announcedContact = true;
    notificationsCubit.sendEvent(
      recipientPhone: recipient,
      event: NotificationEvents.contractorContacted(
        customerName: me.name,
        customerPhone: me.phone,
        workerPhone: recipient,
      ),
    );
  }

  String confession =
      'أقسم أن التقيم الذي الذي أقوم بإضافته هو تقييم حقيقي و قائم علي تجربه حقيقه بيني وبين المقاول وأنا مسؤول أمام الله عن هذا التقييم  ';

  TextEditingController commentController = TextEditingController();

  void setComments() {
    comments =
        eachWorker!.comments.map((e) => CommentModel.fromJson(e)).toList();
    comments.sort(
      (a, b) => b.date.compareTo(a.date),
    );
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    notificationsCubit = BlocProvider.of<NotificationsCubit>(context);
    eachWorker = widget.worker;
    setComments();
    setProjects();
    // No force-unwrap: `currentUserModel` is filled in asynchronously after
    // sign-in, so it can legitimately still be null here.
    currentUser = isGuestUser ? null : usersCubit.currentUserModel;

    super.initState();
  }

  @override
  void dispose() {
    scrollController.dispose();
    commentController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // The signed-in model arrives asynchronously; pick it up as soon as it is
    // there instead of staying null for the life of the page.
    currentUser ??= isGuestUser ? null : usersCubit.currentUserModel;

    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        'ملف المقاول',
        actions: <Widget>[
          // Customers only, and never on your own profile: this is the link
          // between finding somebody in the directory and getting them onto
          // one of your projects.
          if (canAssess)
            IconButton(
              tooltip: 'ادعُ للتقديم على مشروع',
              onPressed: _openInviteSheet,
              icon: Icon(Icons.person_add_alt_1_outlined,
                  size: 21.r, color: Colors.black87),
            ),
          // Sits before the moderation menu, and hides itself on your own
          // profile — saving yourself to your own shortlist is nonsense.
          if (!isViewingSelf)
            SaveContractorButton(contractorPhone: widget.worker.phone),
          ModerationMenu(
            authorPhone: widget.worker.phone,
            authorName: widget.worker.name,
            kind: ReportedContentKind.profile,
            contentId: widget.worker.phone,
            contentSummary: widget.worker.aboutMe,
            iconColor: Colors.black87,
            // The profile being blocked is the one on screen, so staying here
            // would leave the user looking at content they just hid.
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: ListView(
        controller: scrollController,
        padding: EdgeInsets.only(bottom: 24.h),
        // Sections arrive in sequence rather than the whole profile appearing
        // at once. Indexed by hand because the rating controls are conditional,
        // so a fixed index per call would leave gaps in the stagger.
        children: <Widget>[
          _profileHeader(),
          if (canAssess) _rateToggle(),
          if (canAssess) buildRatingBar(),
          _aboutCard(),
          _servicesCard(),
          _commentsCard(),
          _projectsSection(),
        ].asMap().entries.map((MapEntry<int, Widget> e) {
          // The header carries the avatar and the stat counters, which have
          // their own entrance; sliding it as well reads as a double take.
          if (e.key == 0) return e.value;
          return EntranceAnimation(
            index: e.key,
            horizontal: false,
            child: e.value,
          );
        }).toList(),
      ),
      bottomNavigationBar: _contactBar(),
    );
  }

  /// Identity and the numbers people judge on, on one white card.
  Widget _profileHeader() {
    final double? rating = workerRate ?? _parsedRating;
    return Container(
      margin: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 0),
      padding: EdgeInsets.all(16.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        children: [
          RemoteAvatar(
            url: eachWorker!.imageUrl,
            radius: 44.r,
            backgroundColor: AppTheme.tint,
            fallbackAsset: 'assets/images/const.png',
          ),
          SizedBox(height: 12.h),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Flexible(
                child: Text(
                  eachWorker!.name,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 19.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
              ),
              // Was drawn for any contractor whose commercial-registration
              // field was merely non-empty at signup — typing `1` earned a
              // checkmark, and customers were choosing on it. Now driven by
              // `verificationStatus`, which no client SDK can write.
              if (eachWorker!.isVerified) ...[
                SizedBox(width: 6.w),
                VerifiedBadge(user: eachWorker!, size: 19.r),
              ],
            ],
          ),
          SizedBox(height: 4.h),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                eachWorker!.location,
                style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
              ),
              SizedBox(width: 4.w),
              Icon(Icons.place_outlined,
                  size: 14.r, color: AppTheme.textFaint),
            ],
          ),
          SizedBox(height: 14.h),
          Container(
            padding: EdgeInsets.symmetric(vertical: 12.h),
            decoration: BoxDecoration(
              color: Colors.grey.shade50,
              borderRadius: BorderRadius.circular(12.r),
            ),
            child: Row(
              children: [
                _stat(
                  rating == null ? 'جديد' : rating.toStringAsFixed(1),
                  'التقييم',
                  Icons.star,
                  const Color(0xFFB26A00),
                  // 'جديد' is a word, not a number, so it stays static.
                  countTo: rating,
                  decimals: 1,
                ),
                _statDivider(),
                _stat('${eachWorker!.jobsDone.length}', 'أعمال منجزة',
                    Icons.done_all, AppTheme.accent,
                    countTo: eachWorker!.jobsDone.length.toDouble()),
                _statDivider(),
                _stat(
                  eachWorker!.hourlyRate.trim().isEmpty
                      ? '—'
                      : eachWorker!.hourlyRate,
                  'سعر الساعة',
                  Icons.payments_outlined,
                  AppTheme.accent,
                  // hourlyRate is free text: only animate it when it really is
                  // a number, otherwise print whatever the contractor typed.
                  countTo: double.tryParse(eachWorker!.hourlyRate.trim()),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// One figure in the profile's stats row.
  ///
  /// [countTo] makes the number roll up from zero the first time the profile
  /// is drawn. These three figures are what someone actually judges a
  /// contractor on, and a number that simply appears is easy to read straight
  /// past. Pass null for anything that is not numeric ('جديد', '—') — those
  /// print as given.
  Widget _stat(String value, String label, IconData icon, Color color,
      {double? countTo, int decimals = 0}) {
    final TextStyle numberStyle = TextStyle(
      fontSize: 15.r,
      fontWeight: FontWeight.bold,
      color: AppTheme.textPrimary,
    );

    return Expanded(
      child: Column(
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (countTo == null)
                Text(value, style: numberStyle)
              else
                AnimatedCount(
                  value: countTo,
                  builder: (BuildContext context, double v) => Text(
                    v.toStringAsFixed(decimals),
                    style: numberStyle,
                  ),
                ),
              SizedBox(width: 4.w),
              Icon(icon, size: 15.r, color: color),
            ],
          ),
          SizedBox(height: 2.h),
          Text(
            label,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
          ),
        ],
      ),
    );
  }

  Widget _statDivider() =>
      Container(width: 1, height: 26.h, color: AppTheme.divider);

  double? get _parsedRating {
    final num? cumulative = eachWorker!.commulativeRating;
    if (cumulative != null && cumulative > 0) {
      return cumulative.toDouble().clamp(0, 5).toDouble();
    }
    final double? parsed = double.tryParse(eachWorker!.stars.trim());
    if (parsed != null && parsed > 0) return parsed.clamp(0, 5).toDouble();
    return null;
  }

  Widget _sectionCard({
    required String title,
    required IconData icon,
    required Widget child,
    Widget? action,
  }) {
    return Container(
      margin: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 0),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Icon and title lead, the action trails — logical order, so RTL
          // puts the heading on the right. Written back to front while the
          // app resolved LTR; see the `locale:` note in `main.dart`.
          Row(
            children: [
              Icon(icon, size: 17.r, color: AppTheme.accent),
              SizedBox(width: 6.w),
              Text(title, style: AppTheme.sectionTitle.copyWith(fontSize: 15.r)),
              const Spacer(),
              if (action != null) action,
            ],
          ),
          SizedBox(height: 12.h),
          child,
        ],
      ),
    );
  }

  Widget _aboutCard() {
    final String about = eachWorker!.aboutMe.trim();
    return _sectionCard(
      title: 'نبذة',
      icon: Icons.info_outline,
      child: Text(
        about.isEmpty ? 'لم يضف المقاول نبذة عنه بعد' : about,
        textAlign: TextAlign.right,
        textDirection: TextDirection.rtl,
        style: TextStyle(
          fontSize: 14.r,
          height: 1.6,
          color: about.isEmpty ? AppTheme.textFaint : AppTheme.textPrimary,
        ),
      ),
    );
  }

  Widget _servicesCard() {
    final List<String> services =
        eachWorker!.services.map((e) => e.toString()).toList();
    return _sectionCard(
      title: 'الخدمات',
      icon: Icons.handyman_outlined,
      child: services.isEmpty
          ? Text(
              'لا توجد خدمات مضافة',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
            )
          : Wrap(
              alignment: WrapAlignment.end,
              spacing: 6.w,
              runSpacing: 6.h,
              children: services.reversed
                  .map((service) => AppChip(label: service))
                  .toList(),
            ),
    );
  }

  Widget _commentsCard() {
    return _sectionCard(
      title: 'التقييمات (${comments.length})',
      icon: Icons.reviews_outlined,
      action: canAssess
          ? TextButton.icon(
              onPressed: () => showCommentsDialog(context),
              icon: Icon(Icons.add_comment_outlined,
                  size: 16.r, color: AppTheme.accent),
              label: Text(
                'أضف تقييم',
                style: TextStyle(
                  fontSize: 13.r,
                  color: AppTheme.accent,
                  fontWeight: FontWeight.bold,
                ),
              ),
            )
          : null,
      child: comments.isEmpty
          ? Text(
              'لا توجد تقييمات بعد',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
            )
          : Column(
              children: comments
                  .take(6)
                  .map((comment) => _commentTile(comment))
                  .toList(),
            ),
    );
  }

  Widget _commentTile(CommentModel comment) {
    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(11.r),
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.person_outline, size: 14.r, color: AppTheme.textFaint),
              SizedBox(width: 5.w),
              Text(
                comment.commenterName,
                style: TextStyle(
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textPrimary,
                ),
              ),
              const Spacer(),
              Text(
                comment.date.length >= 10
                    ? comment.date.substring(0, 10)
                    : comment.date,
                style: TextStyle(fontSize: 10.r, color: AppTheme.textFaint),
              ),
            ],
          ),
          SizedBox(height: 5.h),
          Text(
            comment.body,
            textAlign: TextAlign.right,
            textDirection: TextDirection.rtl,
            style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
          ),
        ],
      ),
    );
  }

  Widget _projectsSection() {
    if (projects.isEmpty) {
      return _sectionCard(
        title: 'الأعمال السابقة',
        icon: Icons.photo_library_outlined,
        child: Text(
          'لم يضف المقاول أعمالاً بعد',
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
        ),
      );
    }

    return _sectionCard(
      title: 'الأعمال السابقة (${projects.length})',
      icon: Icons.photo_library_outlined,
      child: SizedBox(
        height: 168.h,
        child: ListView.separated(
          // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
          scrollDirection: Axis.horizontal,
          itemCount: projects.length,
          separatorBuilder: (ctx, idx) => SizedBox(width: 10.w),
          itemBuilder: (ctx, idx) => _projectTile(projects[idx]),
        ),
      ),
    );
  }

  /// The gallery entry for [project], or `null` for a portfolio row with no
  /// photo — which the tile still renders, minus the save affordance.
  IdeaPhoto? _ideaFor(ProjectModel project) {
    if (project.imageUrl.trim().isEmpty) return null;
    final String id = IdeaPhoto.idFor(project.imageUrl);
    for (final IdeaPhoto photo in ideaPhotos) {
      if (photo.id == id) return photo;
    }
    return null;
  }

  Future<void> _toggleSaveIdea(IdeaPhoto photo) async {
    if (Ideabooks.instance.isSaved(photo.id)) {
      await Ideabooks.instance
          .removeEverywhere(photo.id, ownerPhone: usersCubit.phone);
      return;
    }
    if (!mounted) return;
    await showSaveToIdeabookSheet(
      context,
      photo: photo,
      ownerPhone: usersCubit.phone,
    );
  }

  Widget _projectTile(ProjectModel project) {
    final IdeaPhoto? idea = _ideaFor(project);

    return Container(
      width: 150.w,
      clipBehavior: Clip.antiAlias,
      decoration: AppTheme.outlinedCard,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            height: 100.h,
            child: Stack(
              fit: StackFit.expand,
              children: [
                // Opens the same full-screen viewer the gallery uses, which is
                // also where the "اطلب عرض سعر لعمل مثل هذا" button lives — so
                // a customer who has just found the work they want on a
                // profile is one tap from a request that carries it.
                GestureDetector(
                  onTap: idea == null
                      ? null
                      : () => Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (ctx) => BlocProvider<UsersCubit>.value(
                                value: usersCubit,
                                child: IdeaPhotoPage(photo: idea),
                              ),
                            ),
                          ),
                  child: RemoteImage(
                    url: project.imageUrl,
                    width: 150.w,
                    height: 100.h,
                    fit: BoxFit.cover,
                    backgroundColor: Colors.grey.shade200,
                  ),
                ),
                if (idea != null)
                  PositionedDirectional(
                    top: 5.h,
                    end: 5.w,
                    child: IdeaSaveButton(
                      photoId: idea.id,
                      onTap: () => _toggleSaveIdea(idea),
                      size: 26.r,
                    ),
                  ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.all(8.r),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  project.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.textPrimary,
                  ),
                ),
                SizedBox(height: 2.h),
                Text(
                  project.comment,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Contact stays pinned so it is reachable from anywhere on a long profile.
  /// Guests are sent to sign in rather than shown a dead pair of buttons.
  Widget _contactBar() {
    return Container(
      padding: EdgeInsets.fromLTRB(
        14.w,
        10.h,
        14.w,
        10.h + MediaQuery.of(context).padding.bottom,
      ),
      decoration: BoxDecoration(
        color: AppTheme.surface,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.06),
            blurRadius: 8,
            offset: const Offset(0, -2),
          ),
        ],
      ),
      child: Row(
        children: [
          Expanded(
            child: SizedBox(
              height: 48.h,
              child: OutlinedButton.icon(
                onPressed: () {
                  if (isGuestUser) {
                    showAlertToast(
                        'الرجاء تسجيل الدخول للتواصل مع المقاول', context);
                    return;
                  }
                  openExternal(
                    Uri.parse('tel:${eachWorker!.phone}'),
                    'تعذر فتح تطبيق الهاتف',
                  );
                },
                icon: Icon(Icons.phone, size: 18.r, color: AppTheme.accent),
                label: Text(
                  'اتصال',
                  style: TextStyle(
                    fontSize: 14.r,
                    color: AppTheme.accent,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                style: OutlinedButton.styleFrom(
                  side: BorderSide(color: AppTheme.accent),
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ),
          ),
          SizedBox(width: 10.w),
          Expanded(
            child: SizedBox(
              height: 48.h,
              child: ElevatedButton.icon(
                onPressed: () {
                  if (isGuestUser) {
                    showAlertToast(
                        'الرجاء تسجيل الدخول للتواصل مع المقاول', context);
                    return;
                  }
                  openExternal(
                    whatsAppUri(
                      phone: eachWorker!.phone,
                      message: 'مرحبا، أتواصل معك عبر منصة مقاولون',
                    ),
                    'تعذر فتح واتساب',
                  );
                },
                icon: Icon(Icons.chat, size: 18.r, color: Colors.white),
                label: Text(
                  'واتساب',
                  style: TextStyle(
                    fontSize: 14.r,
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                style: ElevatedButton.styleFrom(
                  elevation: 0,
                  backgroundColor: AppTheme.accent,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }



  Row buildCommissionRow({
    required text,
    required onTap,
  }) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        InkWell(
          onTap: onTap,
          child: Text(
            'إضغط هنا',
            style: MyStyles.textsmall.copyWith(color: Colors.orangeAccent),
            textAlign: TextAlign.end,
          ),
        ),
        SizedBox(
          width: 20.w,
        ),
        Text(
          text,
          style: MyStyles.textsmall.copyWith(color: Colors.white),
          textAlign: TextAlign.end,
        ),
      ],
    );
  }

  /// Opens and closes [buildRatingBar].
  ///
  /// Without this the rating panel was unreachable: `showRateBar` was declared
  /// `false` and the only assignment to it anywhere was the `= false` that runs
  /// *after* a rating is submitted, so the panel was permanently collapsed to
  /// `0.h` and no customer could rate anybody.
  Widget _rateToggle() {
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 0),
      child: SizedBox(
        height: 44.h,
        child: OutlinedButton.icon(
          onPressed: () => setState(() => showRateBar = !showRateBar),
          icon: Icon(
            showRateBar ? Icons.expand_less : Icons.star_outline,
            size: 18.r,
            color: AppTheme.accent,
          ),
          label: Text(
            showRateBar ? 'إخفاء التقييم' : 'قيم هذا المقاول',
            style: TextStyle(
              fontSize: 14.r,
              color: AppTheme.accent,
              fontWeight: FontWeight.bold,
            ),
          ),
          style: OutlinedButton.styleFrom(
            side: BorderSide(color: AppTheme.accent),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12.r),
            ),
          ),
        ),
      ),
    );
  }

  AnimatedContainer buildRatingBar() {
    return AnimatedContainer(
      duration: const Duration(milliseconds: 900),
      width: 400.w,
      height: showRateBar == true ? 350.h : 0.h,
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10.r),
        color: Colors.black45,
      ),
      child: SingleChildScrollView(
        child: Column(
          children: [
            Text(
              'قيم الأن',
              style: MyStyles.textsmall,
            ),
            SizedBox(
              height: 10.h,
            ),
            RatingBar.builder(
              initialRating: 3,
              minRating: 0,
              direction: Axis.horizontal,
              allowHalfRating: true,
              itemCount: 5,
              itemPadding: const EdgeInsets.symmetric(horizontal: 4.0),
              itemBuilder: (context, _) => const Icon(
                Icons.star,
                color: Colors.amber,
              ),
              onRatingUpdate: (rating) {
                rate = rating;
              },
            ),
            SizedBox(
              height: 20.h,
            ),
            Container(
                padding: EdgeInsets.all(10.r),
                height: 100.h,
                child: Text(
                  confession,
                  style: MyStyles.textsmall,
                  textAlign: TextAlign.end,
                )),
            CheckboxListTile(
                side: const BorderSide(
                  color: Colors.white,
                ),
                activeColor: Colors.redAccent,
                contentPadding: EdgeInsetsDirectional.only(start: 17.w),
                title: Text(
                  "عند الموافق علي هذا الحقل فأنا أوافق علي هذا القسم وأصبح مسؤول بشكل كامل عن التقييم, وسوف يتم مراجعة التقييم إذا تم ثبوت أن التقييم غير صحيح سوف يتم حظر رقم الهاتف الخاص بك بشكل نهائي",
                  style: MyStyles.textsmall.copyWith(
                    color: const Color.fromRGBO(213, 194, 194, 1.0),
                    fontSize: 12.r,
                  ),
                  textAlign: TextAlign.end,
                ),
                value: checkConfesssion,
                onChanged: (val) {
                  checkConfesssion = val!;
                  setTheState();
                }),
            SizedBox(
              height: 17.h,
            ),
            if (wasAddingRating == false)
              SizedBox(
                height: 30.h,
                width: 200.w,
                child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.orange),
                    onPressed: () async {
                      final UserModel? me = currentUser;
                      // Belt and braces: the button is only built for a
                      // customer, but never let a contractor, a guest or a
                      // self-view slip a write through.
                      if (!canAssess || me == null) {
                        showAlertToast(
                            'التقييم متاح للعملاء فقط', context);
                        return;
                      }
                      if (!checkConfesssion) {
                        showAlertToast('برجاء الموافقه علي شرط القسم', context);
                        return;
                      }

                      RateModel rateModel = RateModel(
                        rateAdderPhone: me.phone,
                        date: DateTime.now().toString(),
                        rate: rate,
                      );
                      wasAddingRating = true;
                      setTheState();

                      try {
                        await usersCubit.addRatingsFromCubit(
                            workerToBeRated: eachWorker!,
                            rateModel: rateModel);
                      } catch (_) {
                        if (!mounted) return;
                        wasAddingRating = false;
                        setTheState();
                        showAlertToast('تعذر إضافة التقييم، حاول مرة أخرى',
                            context);
                        return;
                      }

                      // Only mirror the write locally once it landed, so a
                      // failed call cannot leave a phantom rating on screen.
                      eachWorker!.assessments.add(rateModel.toJson());
                      setWorkerRating();

                      if (!mounted) return;
                      wasAddingRating = false;
                      showRateBar = false;
                      setTheState();
                      showDoneToast('شكرا علي تقيمك', context);

                      // Side effect only: fired after the rating is stored and
                      // never awaited into the success path.
                      notifyRated(rater: me, rateModel: rateModel);
                    },
                    child: Text(
                      'أضف التقيم',
                      style: MyStyles.textsmall
                          .copyWith(color: Colors.black, fontSize: 20.r),
                    )),
              ),
            if (wasAddingRating) const LinearProgressIndicator(),
          ],
        ),
      ),
    );
  }

  /// Opens the project picker for inviting this contractor to bid.
  void _openInviteSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => InviteToBidSheet(
        cubit: usersCubit,
        contractorPhone: widget.worker.phone,
        contractorName: widget.worker.name,
      ),
    );
  }

  /// Tells the rated contractor about a new rating.
  ///
  /// Deliberately fire-and-forget: `sendNotification` already swallows and
  /// reports its own failures, and a failed inbox write must never turn a
  /// stored rating into an error on screen. Self-notification is impossible
  /// here ([canAssess] blocks a self-view), but the guard is kept explicit.
  void notifyRated({required UserModel rater, required RateModel rateModel}) {
    final String recipient = eachWorker!.phone;
    if (recipient.isEmpty || recipient == rater.phone) return;

    notificationsCubit.sendEvent(
      recipientPhone: recipient,
      event: NotificationEvents.newRating(
        raterName: rater.name,
        raterPhone: rater.phone,
        rate: rateModel.rate,
        workerPhone: recipient,
      ),
    );
  }

  /// Tells the commented-on contractor, with a short excerpt of the comment.
  void notifyCommented(
      {required UserModel commenter, required String commentBody}) {
    final String recipient = eachWorker!.phone;
    if (recipient.isEmpty || recipient == commenter.phone) return;

    notificationsCubit.sendEvent(
      recipientPhone: recipient,
      event: NotificationEvents.newComment(
        commenterName: commenter.name,
        commenterPhone: commenter.phone,
        comment: commentBody,
        workerPhone: recipient,
      ),
    );
  }

  /// Recomputes the local average after a rating is stored.
  ///
  /// Every value goes through [asDouble] and entries that are not rating maps
  /// are skipped. Reading `e['rate']` raw threw `NoSuchMethodError` on a
  /// non-map entry and `type 'String' is not a subtype of type 'num'` on the
  /// legacy documents that store `rate` as text — and because this runs
  /// *after* the write has landed but *before* `wasAddingRating` is cleared,
  /// that exception left the rating saved on the server while the page kept
  /// its progress bar up forever, with no toast and no way to retry.
  ///
  /// An empty list no longer divides by zero: `0/0` is `NaN`, which
  /// `_parsedRating` then rejects, silently reverting the display to `stars`.
  void setWorkerRating() {
    double sumOfAllRatings = 0;
    int ratingsCount = 0;

    for (final dynamic stored in eachWorker!.assessments) {
      if (stored is Map && stored['rate'] != null) {
        sumOfAllRatings += asDouble(stored['rate']);
        ratingsCount++;
      }
    }

    eachWorker!.commulativeRating =
        ratingsCount == 0 ? 0 : sumOfAllRatings / ratingsCount;
  }

  void showCommentsDialog(BuildContext context) {
    showAlertDialog(
      context: context,
      content: Column(
        children: [
          CustomField(
            onTap: () {
              adjustCursor(commentController, setTheState);
            },
            hint: 'أضف التعليق هنا ........',
            controller: commentController,
            maxLines: 8,
            height: 150.h,
          ),
          SizedBox(
            height: 20.h,
          ),
          SizedBox(
            height: 30.h,
            width: 140.w,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: MyStyles.c2,
              ),
              child: const Text('إضافة التعليق'),
              onPressed: () async {
                final UserModel? me = currentUser;
                if (!canAssess || me == null) {
                  showAlertToast('التعليق متاح للعملاء فقط', context);
                  return;
                }
                if (wasAddingCommet) return; // no double submit

                // `trim()` first: the old check used `isNotEmpty`, so a body of
                // spaces passed. Words are counted on a whitespace *run*, and a
                // character cap is enforced separately - counting tokens alone
                // let a single 50,000-character word straight through.
                final String body = commentController.text.trim();
                final int words = body.isEmpty
                    ? 0
                    : body.split(RegExp(r'\s+')).length;
                if (body.isEmpty || words > 40 || body.length > 400) {
                  showAlertToast(
                      'يجب أن لا يتعدى التعليق 40 كلمه أو 400 حرف وألا يكون فارغا',
                      context);
                  return;
                }

                final CommentModel commentModel = CommentModel(
                  body: body,
                  date: DateTime.now().toString(),
                  commenterName: me.name,
                  commenterImageUrl: me.imageUrl,
                );

                wasAddingCommet = true;
                try {
                  await usersCubit.addCommentToWorkerFromCubit(
                    commentModel: commentModel,
                    workerPhone: eachWorker!.phone,
                  );
                } catch (_) {
                  wasAddingCommet = false;
                  // `context.mounted` too: the sheet can be dismissed while the
                  // write is in flight, leaving the page mounted but this
                  // element defunct.
                  if (!mounted || !context.mounted) return;
                  showAlertToast('تعذر إضافة التعليق، حاول مرة أخرى', context);
                  return;
                }
                wasAddingCommet = false;

                // Mirrored locally only after the write landed.
                widget.worker.comments.add(commentModel.toJson());
                comments.add(commentModel);
                comments.sort(
                  (a, b) => b.date.compareTo(a.date),
                );

                if (!mounted) return;
                commentController.clear();
                setState(() {});
                if (comments.length > 2 && scrollController.hasClients) {
                  scrollController.animateTo(
                      scrollController.position.minScrollExtent,
                      duration: const Duration(milliseconds: 700),
                      curve: Curves.linear);
                }
                // Guarded separately from the `mounted` check above: the two
                // lifetimes are independent, and skipping the pop must not also
                // skip the notification below.
                if (context.mounted) {
                  Navigator.of(context).pop();
                  showDoneToast('تم إضافه التعليق بنجاح', context);
                }

                notifyCommented(commenter: me, commentBody: body);
              },
            ),
          ),
        ],
      ),
    );
  }

  SliverAppBar buildSliverAppBar(String title) {
    return SliverAppBar(
      backgroundColor: MyStyles.c2,
      pinned: true,
      toolbarHeight: 0,
      flexibleSpace: Container(
        color: Colors.black54,
        child: FlexibleSpaceBar(
          titlePadding: EdgeInsets.symmetric(vertical: 13.h),
          background: Padding(
            // `Platform` comes from dart:io and throws on web; this project has
          // a web target, so the check goes through `defaultTargetPlatform`.
          padding: EdgeInsets.all(
              !kIsWeb && defaultTargetPlatform == TargetPlatform.android
                  ? 10.r
                  : 14.r),
            child: FittedBox(
              child: Text(
                title,
                textAlign: TextAlign.center,
                overflow: TextOverflow.ellipsis,
                style: MyStyles.textMedium.copyWith(
                  fontSize: 5,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Column buildFirstSliverItems({required String text, required icon}) {
    return Column(
      children: [
        SizedBox(
          height: 10.h,
        ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.start,
          children: [
            Icon(
              icon,
              size: 20.r,
              color: Colors.white54,
            ),
            SizedBox(
              width: 14.w,
            ),
            Container(
              width: 340.w,
              height: 20.h,
              alignment: AlignmentDirectional.centerStart,
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Text(
                  text,
                  textDirection: TextDirection.rtl,
                  style: MyStyles.textMedium.copyWith(
                    fontSize: 11.r,
                  ),
                ),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
