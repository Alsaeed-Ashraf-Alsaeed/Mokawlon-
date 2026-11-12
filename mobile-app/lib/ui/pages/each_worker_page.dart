// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A CONTRACTOR'S PAGE, SHOWN AGAIN (owner, 12 Nov 2026: «update any page you navigate to it», and every push refreshes the
// page it is heard on). A page above it closing, or a push heard while it is on screen, reads its three things again,
// quietly: the profile (C2), the first page of project reviews (C3) and where this customer stands with the contractor (B7).
// What is drawn stays while they run, a failure keeps it and says nothing, and an answer is drawn only while it is the
// latest of its kind: a later read of the same thing, or a write of this page's own (a review, a reply), makes it stale.
// The rating card and the contractor's lists below read themselves again (public_profile_page.dart).
import 'dart:async';

import 'package:flutter/foundation.dart' show defaultTargetPlatform, kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/chat_store.dart' show ChatOpened, ChatParty;
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/models/comment_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/api/project_reviews.dart' show AlreadyReviewedException;
import 'package:real_state/data/models/json_parsing.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor, PublicProfileApi, PublicProfileStore;
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/contractor_reviews_page.dart';
import 'package:real_state/ui/pages/contractor_works_page.dart';
import 'package:real_state/ui/widgets/profile/portfolio_tile.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/ui/widgets/request/invite_to_bid_sheet.dart';
import 'package:real_state/ui/widgets/request/response_badge.dart';
import 'package:real_state/ui/widgets/request/save_contractor_button.dart';
import 'package:real_state/ui/widgets/request/verified_badge.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

import '../../data/models/idea_model.dart';
import '../../data/models/project.dart';
import '../../logic/ideas/ideabooks_store.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../data/models/content_report_model.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/ideas/save_to_ideabook_sheet.dart';
import '../widgets/moderation/moderation_menu.dart';
import 'idea_photo_page.dart';
import 'package:real_state/data/riyadh_time.dart';

/// Whether a handed-in model must be fetched before it is the profile: false
/// only for a model read whole from C2's detail ([UserModel.isPublicProfile]),
/// true for anything else. A phone is not the test: the account's own model
/// from `/me` carries one and is not the profile — its `projects` are always []
/// — so «صفحتي كما تظهر لطالب الخدمه» drew «لم يضف المقاول أعمالاً بعد» while
/// customers saw the projects (rev22, API-ONLY W-1). Pure, so the read count is
/// held by a test and not by a reading.
bool profileNeedsFetch(UserModel worker) => !worker.isPublicProfile;

/// The heading over what a contractor publishes, on their page.
const String kContractorListsTitle = 'إعلانات المقاول';

class EachWorkerPage extends StatefulWidget {
  const EachWorkerPage({Key? key, required this.worker, this.profiles}) : super(key: key);

  // Final: nothing reassigns it. The model it points at is still mutated in
  // place (comments are appended after a write lands), which `final` allows.
  final UserModel worker;

  /// What the contractor publishes is read through this (a test hands its own); the API otherwise.
  final PublicProfileStore? profiles;

  @override
  State<EachWorkerPage> createState() => _EachWorkerPageState();
}

class _EachWorkerPageState extends State<EachWorkerPage> with ReadsAgainWhenShown<EachWorkerPage> {
  UserModel? eachWorker;

  // The page's three reads, each numbered: an answer is drawn only while its number is still the latest of its kind
  // (see [_overtakeReads]), and a read that is out is not asked a second time.
  int _profileReads = 0;
  int _reviewReads = 0;
  int _hireReads = 0;
  bool _profileOut = false;
  bool _reviewsOut = false;
  bool _hireOut = false;

  late UsersCubit usersCubit;
  late NotificationsCubit notificationsCubit;
  ScrollController scrollController = ScrollController();
  late final PublicProfileStore _profiles = widget.profiles ?? PublicProfileApi.fromEnvironment();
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

  /// True while [_message] is opening the thread, so the button shows the
  /// round-trip instead of looking ignored on a slow connection.
  bool _openingChat = false;

  /// Every review on this profile, newest first.
  ///
  /// Parsed from the raw `assessments` array once per change rather than in
  /// `build`: the profile rebuilds on every keystroke of a reply and on every
  /// entrance animation frame, and re-parsing a list of maps each time is work
  /// spent for nothing.
  List<RateModel> reviews = <RateModel>[];

  /// Where this customer stands with this contractor, or `null` if they never
  /// hired them. The whole right to review turns on it — see [canReview].
  ///
  /// Asked of the review store (H6-2): B7, once, by the contractor's account.
  HireStanding? standing;

  /// Whether the hire lookup has come back. The review action stays hidden
  /// until it has, so it cannot flash into view and then vanish.
  bool hireChecked = false;

  bool openCommissionBar = false;

  /// Nullable on purpose: a guest never has one, and the old `late` field threw
  /// a `LateInitializationError` the moment any build path read it. It is also
  /// populated asynchronously by `UsersCubit`, so it can still be null for a
  /// signed-in user who taps fast — every read goes through the helpers below.
  UserModel? currentUser;
  /// Set once a review is stored, so the header's average updates without a
  /// re-read of the profile.
  double? workerRate;

  /// A user may never rate or comment on their own profile, and is offered no way to message,
  /// call or WhatsApp themselves (the owner, 2 Nov 2026).
  ///
  /// By account as well as by phone: the API's profile answers the proved contact as its phone
  /// where there is one (C2), which need not be the number its owner signs in with, while its id
  /// is the account's own (0338) — so a phone match alone missed such a contractor's own profile.
  bool get isViewingSelf {
    final UserModel? me = currentUser;
    if (me == null) return false;
    if (me.apiId.isNotEmpty && me.apiId == eachWorker!.apiId) return true;
    return me.phone.isNotEmpty && me.phone == eachWorker!.phone;
  }

  /// The owner's rule: a customer can rate and comment on a contractor, a
  /// contractor cannot. Contractors and guests still see everything read-only.
  bool get canAssess {
    final UserModel? me = currentUser;
    return !isGuestUser && me != null && me.wasCustomer && !isViewingSelf;
  }

  /// Whether this viewer may write a review of this contractor.
  ///
  /// Being a customer is no longer enough. Until now any customer account could
  /// rate anybody in the directory, having never hired them, which is the one
  /// thing that makes a five-star average worth nothing. A review now requires
  /// that this customer **accepted this contractor's offer on one of their own
  /// projects** and has not already reviewed that project — the store's answer,
  /// [HireStanding.reviewDue]. Once the hire has ended, done or cancelled (the
  /// owner, 9 November 2026, item 13; 0389, which replaced decision AI's "from
  /// the hire"): the server's answer, so the page adds no completion check of
  /// its own.
  ///
  /// The database holds the entitlement — 0070's foreign key and the review
  /// door — so what the button does is avoid offering an action the database
  /// will refuse.
  bool get canReview => canAssess && (standing?.reviewDue ?? false);

  /// Whether this customer has already had their say on the project they hired
  /// this contractor for — the difference between showing them nothing and
  /// showing them "قيّمت هذا المقاول".
  ///
  /// Answered by the store's own question, NOT by scanning [reviews]. That
  /// list paginates: a customer's own earlier review can be off-page, and
  /// scanning it would offer a review the database then refuses.
  bool get hasReviewedThisProject => standing?.reviewed ?? false;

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

  /// The address the store answers to: the API's uuid when the model has one
  /// — C2 and C3 resolve an id or a slug, never a phone, and a profile the API
  /// served carries a phone beside its id — else the phone (a model with no
  /// uuid, as Firestore's were), else the slug.
  String get _address {
    final UserModel w = eachWorker ?? widget.worker;
    if (w.apiId.isNotEmpty) return w.apiId;
    if (w.phone.trim().isNotEmpty) return w.phone.trim();
    return w.slug;
  }

  /// Fetches the profile behind the card and swaps it in. A card that no
  /// longer resolves keeps drawing the card: the page never goes blank.
  Future<void> _fetchProfile() async {
    final int read = ++_profileReads;
    _profileOut = true;
    final String asked = _address;
    final bool couldAskHire = usersCubit.canAskHire(eachWorker!);
    UserModel? fetched;
    try {
      fetched = await usersCubit.loadProfile(asked);
    } catch (e) {
      debugPrint('each_worker_page: profile unreadable, keeping the card: $e');
    } finally {
      if (read == _profileReads) _profileOut = false;
    }
    if (!mounted || fetched == null || read != _profileReads) return;
    setState(() {
      eachWorker = fetched;
      setReviews();
      setComments();
      setProjects();
    });
    // Asked again only by a new address: a card that had none the store answers
    // to. The API's card already carried its id, and the reviews were asked by it.
    if (_address != asked) loadReviews();
    // Asked once: here only when the card could not be asked about (a slug alone, say).
    if (!couldAskHire && usersCubit.canAskHire(fetched)) loadHire();
  }

  /// Where this customer stands with this contractor, from the review store
  /// (H6-2), which answers all of it in one B7.
  ///
  /// Runs for any signed-in viewer rather than only for customers: whether this
  /// account is a customer is decided by `currentUserModel`, which arrives
  /// asynchronously and is routinely still null here. Asking it for a
  /// contractor costs one miss and keeps the gate from depending on a race.
  ///
  /// [quiet] when the page asks again: a failure then keeps the standing drawn (the first ask reads one as «never hired»).
  Future<void> loadHire({bool quiet = false}) async {
    if (isGuestUser) {
      if (mounted) setState(() => hireChecked = true);
      return;
    }
    final int read = ++_hireReads;
    _hireOut = true;
    final HireStanding? found;
    try {
      found = quiet ? await usersCubit.readHireStanding(eachWorker!) : await usersCubit.loadHireStanding(eachWorker!);
    } catch (e) {
      debugPrint('each_worker_page: standing unreadable, keeping what is drawn: $e');
      return;
    } finally {
      if (read == _hireReads) _hireOut = false;
    }
    if (!mounted || read != _hireReads) return;
    setState(() {
      standing = found;
      hireChecked = true;
    });
  }

  /// The legacy `assessments` array, parsed.
  ///
  /// What every build before the migration read, and what this one still falls
  /// back to. Reviews written by an old build land here until the backfill
  /// sweeps them, so dropping it during the compatibility window would make
  /// them invisible.
  List<RateModel> get _legacyReviews {
    final List<RateModel> parsed = eachWorker!.assessments
        .whereType<Map>()
        .map((Map e) => RateModel.fromJson(e))
        .toList();
    parsed.sort((RateModel a, RateModel b) => b.date.compareTo(a.date));
    return parsed;
  }

  /// The page the review store served, once it has answered; null before.
  /// Kept, so a profile swapped in afterwards does not put the array back over
  /// it: C3 often answers before C2, and the fetched model's
  /// array is empty there, so the reviews drew for a moment and vanished
  /// (rev22, O-1).
  List<RateModel>? _served;

  /// Where C3 continues after [_served]; null when that page was all of them, or none came.
  /// «عرض كل تقييمات المشاريع» carries on from it, so opening the list reads nothing.
  PageCursor? _reviewsCursor;

  /// Whether [reviews] is the served page (and [_reviewsCursor] continues it), not the array.
  bool _drawingServed = false;

  /// The reviews to draw: the array until the store has answered, then
  /// whichever of the two [loadReviews] explains.
  void setReviews() {
    final List<RateModel> legacy = _legacyReviews;
    final List<RateModel>? served = _served;
    if (served == null) {
      reviews = legacy;
      _drawingServed = false;
      return;
    }
    // Whichever source has more is the one that has been migrated. During
    // the window an old build's review is in the array and not yet in the
    // subcollection, so taking the longer list is what keeps both visible.
    //
    // A FULL served page also wins, whatever the raw lengths say: the fetch
    // is capped at [ContractorReviews.pageSize], so on a profile with more
    // legacy rows than one page the length comparison alone picked the
    // frozen array forever — every review filed through the completion
    // prompt, and every reply the contractor wrote (both live only in the
    // subcollection), stayed invisible.
    final bool servedIsMigrated = served.length >= legacy.length || served.length >= ContractorReviews.pageSize;
    reviews = servedIsMigrated ? served : legacy;
    _drawingServed = servedIsMigrated;
  }

  /// Loads the first page of reviews from the subcollection.
  ///
  /// Falls back to the legacy array rather than to an empty list: before the
  /// migration's backfill has run, the subcollection is empty for everyone, and
  /// a profile that showed no reviews because of a data move nobody told the
  /// user about would read as reviews having been deleted.
  ///
  /// [quiet] when the page asks again: a failure then keeps the reviews drawn.
  Future<void> loadReviews({bool quiet = false}) async {
    final int read = ++_reviewReads;
    _reviewsOut = true;
    List<RateModel> served = <RateModel>[];
    PageCursor? cursor;
    bool failed = false;
    try {
      final ReviewsPage page = await usersCubit.loadReviewsPage(_address);
      served = page.reviews;
      cursor = page.exhausted ? null : page.cursor;
    } catch (e) {
      failed = true;
      debugPrint('each_worker_page: reviews unreadable, using the array: $e');
    } finally {
      if (read == _reviewReads) _reviewsOut = false;
    }
    if (!mounted || read != _reviewReads || (quiet && failed)) return;
    setState(() {
      _served = served;
      _reviewsCursor = cursor;
      setReviews();
    });
  }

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
    setReviews();
    setComments();
    setProjects();
    // The handed-in model draws the whole page on frame one, as before; the
    // page then fetches its own (54c) — a directory card from the API carries
    // a popup's worth and no phone. The reviews are asked by [_address] as
    // soon as the model has one the store answers to — the account, which a
    // card already carries, or the phone — else after the fetch. The hire is
    // asked by whatever the review store keys on (H6-2).
    if (eachWorker!.apiId.isNotEmpty || eachWorker!.phone.trim().isNotEmpty) loadReviews();
    if (usersCubit.canAskHire(eachWorker!)) loadHire();
    // Only a model that is NOT the whole profile fetches (54c fix, c8): C2's
    // detail is, and a second read would buy nothing. A card (a popup's worth)
    // and the account's own /me model (no portfolio) fetch (W-1).
    if (profileNeedsFetch(eachWorker!)) _fetchProfile();
    // No force-unwrap: `currentUserModel` is filled in asynchronously after
    // sign-in, so it can legitimately still be null here.
    currentUser = isGuestUser ? null : usersCubit.currentUserModel;

    super.initState();
  }

  /// Shown again (a page above closed, or a push was heard while it is on screen): the three reads again, each only if it
  /// was asked before and is not out now — so nothing is read twice at once, and nothing before the first answer.
  @override
  Future<void> readAgain() async {
    final UserModel worker = eachWorker!;
    await Future.wait(<Future<void>>[
      if (!_profileOut) _fetchProfile(),
      if (!_reviewsOut && (worker.apiId.isNotEmpty || worker.phone.trim().isNotEmpty)) loadReviews(quiet: true),
      if (!_hireOut && hireChecked && !isGuestUser && usersCubit.canAskHire(worker)) loadHire(quiet: true),
    ]);
  }

  /// A write of this page's own has landed (a review, a reply, or the store saying the review is written already). A read
  /// asked before it would draw the page as it was before it — the review gone again, «اكتب تقييمًا» offered again, the
  /// reply gone — so every read out now is made stale and asked again, after the write.
  void _overtakeReads() {
    final bool profile = _profileOut;
    final bool reviews = _reviewsOut;
    final bool hire = _hireOut;
    _profileReads++;
    _reviewReads++;
    _hireReads++;
    _profileOut = _reviewsOut = _hireOut = false;
    if (profile) unawaited(_fetchProfile());
    if (reviews) unawaited(loadReviews(quiet: true));
    if (hire) unawaited(loadHire(quiet: true));
  }

  @override
  void dispose() {
    scrollController.dispose();
    super.dispose();
  }

  /// Forwards this profile as a WhatsApp message.
  ///
  /// Composed from what is already on screen — no read, no write, and nothing
  /// in it the profile does not show publicly. No phone number goes in (owner,
  /// 10 Nov 2026: contact is through the app only): the person it is forwarded
  /// to finds the contractor in the app and writes to them there.
  Future<void> _shareProfile() async {
    final UserModel worker = eachWorker ?? widget.worker;

    final List<String> lines = <String>['مقاول ننصح به من تطبيق مقاولون:', ''];
    lines.add('الاسم: ${worker.name}');

    final List<String> trades =
        worker.services.map((dynamic s) => s.toString().trim()).where(
              (String s) => s.isNotEmpty,
            ).toList();
    if (trades.isNotEmpty) {
      lines.add('التخصص: ${trades.take(3).join('، ')}');
    }
    if (worker.location.trim().isNotEmpty) {
      lines.add('المنطقة: ${worker.location.trim()}');
    }
    final num? rating = worker.commulativeRating;
    if (rating != null && rating > 0) {
      lines.add('التقييم: ${rating.toDouble().clamp(0, 5).toStringAsFixed(1)} من 5');
    }

    await openExternalUri(
      context,
      whatsAppShareUri(message: lines.join('\n')),
      failureMessage: 'تعذر فتح واتساب، تأكد من تثبيته',
    );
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
          // Everyone, guests included: forwarding a contractor to the family
          // WhatsApp group is how hiring decisions are actually made in this
          // market, and it costs the platform nothing while advertising it.
          IconButton(
            tooltip: 'مشاركة الملف',
            onPressed: _shareProfile,
            icon: Icon(Icons.share_outlined, size: 20.r, color: Colors.black87),
          ),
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
            SaveContractorButton(contractor: eachWorker!),
          ModerationMenu(
            authorPhone: eachWorker!.phone,
            authorId: eachWorker!.apiId,
            authorName: eachWorker!.name,
            kind: ReportedContentKind.profile,
            // The profile's own key: its account where the API names one, the
            // phone otherwise, as a Firestore profile was filed.
            contentId: eachWorker!.apiId.isNotEmpty ? eachWorker!.apiId : eachWorker!.phone,
            contentSummary: eachWorker!.aboutMe,
            iconColor: Colors.black87,
            // The profile being blocked is the one on screen, so staying here
            // would leave the user looking at content they just hid.
            onBlocked: () => Navigator.of(context).maybePop(),
          ),
        ],
      ),
      body: CustomScrollView(
        controller: scrollController,
        slivers: <Widget>[
          // Sections arrive in sequence rather than the whole profile appearing
          // at once. Indexed by hand because the rating controls are conditional,
          // so a fixed index per call would leave gaps in the stagger.
          SliverList.list(
            children: <Widget>[
              _profileHeader(),
              _aboutCard(),
              _servicesCard(),
              _reviewsCard(),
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
          // What the contractor publishes, each with its status (owner, 12 Nov 2026: «for contractor the current profile
          // page is good but also add their listings with the status of all the listings»). The same three tabs as any
          // person's public profile, read through the contractor's own door; live ads only, as he chose.
          if (eachWorker != null && eachWorker!.slug.isNotEmpty) ...<Widget>[
            SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 10.h),
                child: Text(
                  kContractorListsTitle,
                  key: const ValueKey<String>('contractorListsTitle'),
                  style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
              ),
            ),
            PublicListsSection(door: ProfileDoor.contractor, thing: eachWorker!.slug, store: _profiles),
          ],
          SliverToBoxAdapter(child: SizedBox(height: 24.h)),
        ],
      ),
      bottomNavigationBar: isViewingSelf ? null : _contactBar(),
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
          // Draws itself only once this contractor has answered enough
          // projects for the average to mean anything.
          if (eachWorker!.responseLabel != null) ...<Widget>[
            SizedBox(height: 9.h),
            ResponseBadge(user: eachWorker!),
          ],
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
                  RatingKind.project.ratingOf,
                  Icons.star,
                  const Color(0xFFB26A00),
                  // 'جديد' is a word, not a number, so it stays static.
                  countTo: rating,
                  decimals: 1,
                ),
                _statDivider(),
                _stat('${eachWorker!.jobsDoneTotal}', 'أعمال منجزة',
                    Icons.done_all, AppTheme.accent,
                    countTo: eachWorker!.jobsDoneTotal.toDouble()),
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
          // The same combined rating card as the account's own (S-C1; owner, 12 Nov 2026: «I want that the same rating to appear
          // to the users main profile so other users can see it»): projects, properties and goods together; a tap opens them all.
          if (eachWorker!.slug.isNotEmpty) ...<Widget>[
            SizedBox(height: 12.h),
            PublicRatingsCard(door: ProfileDoor.contractor, thing: eachWorker!.slug, name: eachWorker!.name),
          ],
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
              // Held to its third of the row, and shrunk to fit it rather than cut: the hourly rate is free text and ran
              // past the third (the owner, 12 Nov 2026: «the hourly rate is overflowed»). A figure that fits is drawn as before.
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: countTo == null
                      ? Text(value, maxLines: 1, style: numberStyle)
                      : AnimatedCount(
                          value: countTo,
                          builder: (BuildContext context, double v) => Text(
                            v.toStringAsFixed(decimals),
                            maxLines: 1,
                            style: numberStyle,
                          ),
                        ),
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
    Widget? footer,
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
          // The title takes what the action leaves and wraps there: «تقييمات المشاريع (N)» beside «اكتب تقييمًا» is wider
          // than a 360-wide phone's card at a large text size (contractor_page_stats_fit_test, ×1.3).
          Row(
            children: [
              Icon(icon, size: 17.r, color: AppTheme.accent),
              SizedBox(width: 6.w),
              Expanded(child: Text(title, style: AppTheme.sectionTitle.copyWith(fontSize: 15.r))),
              if (action != null) action,
            ],
          ),
          SizedBox(height: 12.h),
          child,
          if (footer != null) footer,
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

  /// Reviews: the stars, the words, the per-criterion scores and the
  /// contractor's answers, in one place.
  ///
  /// This card used to show `comments` — text with no score on it — under the
  /// heading "التقييمات", while the *scores* lived behind a separate collapsible
  /// slider further up the page and were never displayed at all beyond feeding
  /// the average. Two half-features reading as one broken one. See [RateModel].
  Widget _reviewsCard() {
    // The served count, not the page in hand — `reviews` is one page once the
    // subcollection is live, and a heading that counted it would say "15" to a
    // contractor with forty.
    final int total = eachWorker!.reviewCount + comments.length;

    return _sectionCard(
      title: '$kProjectReviewsTitle ($total)',
      icon: Icons.reviews_outlined,
      action: _reviewAction(),
      child: total == 0
          ? Text(
              kProjectReviewsNone,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                ReviewCriteriaSummary(
                  reviews: reviews,
                  served: eachWorker!.criteriaAvg,
                ),
                for (final RateModel review in reviews.take(kReviewsOnProfile))
                  ReviewTile(
                    review: review,
                    // Only the contractor being reviewed, and only once.
                    onReply: isViewingSelf && !review.hasReply
                        ? () => _replyToReview(review)
                        : null,
                  ),
                if (_hasMoreReviews)
                  _seeAll('$kAllReviewsLink (${eachWorker!.reviewCount > reviews.length ? eachWorker!.reviewCount : reviews.length})', _openAllReviews),
                // Comments left before a review carried a score. Kept and shown
                // — deleting somebody's account of a job because the schema
                // changed under them is not a migration, it is data loss.
                for (final CommentModel comment in comments.take(6))
                  _commentTile(comment),
              ],
            ),
      footer: _reviewRule(),
    );
  }

  /// Whether there are reviews past the six drawn here: more in hand, or another page behind them.
  bool get _hasMoreReviews => reviews.length > kReviewsOnProfile || (_drawingServed && _reviewsCursor != null);

  /// Every review, from the page in hand on (C3).
  Future<void> _openAllReviews() async {
    final String address = _address;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ContractorReviewsPage(
          total: eachWorker!.reviewCount,
          first: reviews,
          // The cursor continues the served page only: the array, when it is what is drawn, is whole.
          cursor: _drawingServed ? _reviewsCursor : null,
          loadMore: (PageCursor at) => usersCubit.loadReviewsPage(address, startAfter: at),
          readFirst: () => usersCubit.loadReviewsPage(address),
          onReply: isViewingSelf ? _replyToReview : null,
        ),
      ),
    );
    // A reply written there is on these same tiles.
    if (mounted) setState(() {});
  }

  /// «عرض كل …»: the link under a section to the page that holds all of it.
  Widget _seeAll(String label, VoidCallback onTap) {
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        onPressed: onTap,
        icon: Icon(Icons.chevron_left, size: 18.r, color: AppTheme.accent),
        label: Text(
          label,
          style: TextStyle(fontSize: 13.r, color: AppTheme.accent, fontWeight: FontWeight.bold),
        ),
      ),
    );
  }

  /// The review affordance, in whichever of its four states applies.
  ///
  /// Nothing at all until the hire lookup has answered: a button that appears
  /// and then disappears half a second later reads as a bug, and one that
  /// appears and then refuses the write reads as a worse one.
  Widget? _reviewAction() {
    if (!canAssess || !hireChecked) return null;

    if (canReview) {
      return TextButton.icon(
        onPressed: _openReviewComposer,
        icon: Icon(Icons.rate_review_outlined,
            size: 16.r, color: AppTheme.accent),
        label: Text(
          'اكتب تقييمًا',
          style: TextStyle(
            fontSize: 13.r,
            color: AppTheme.accent,
            fontWeight: FontWeight.bold,
          ),
        ),
      );
    }

    // Hired, and already had their say. Said out loud rather than by showing
    // nothing, so the customer knows their review landed.
    if (hasReviewedThisProject) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.check_circle_outline, size: 14.r, color: AppTheme.accent),
          SizedBox(width: 4.w),
          Text(
            'قيّمت هذا المقاول',
            style: TextStyle(fontSize: 12.r, color: AppTheme.accent),
          ),
        ],
      );
    }

    // A customer who has not hired them gets no button, and the rule below
    // says why.
    return null;
  }

  /// The standing note under the review list.
  ///
  /// Shown to everybody, not only to the customer who cannot write one. It is
  /// the reason the scores above it are worth reading, and a claim a directory
  /// only gets credit for if it makes it where the scores are.
  Widget _reviewRule() {
    return Padding(
      padding: EdgeInsets.only(top: 10.h),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.verified_user_outlined,
              size: 13.r, color: AppTheme.textFaint),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(
              'لا يمكن التقييم إلا لعميل قَبِل عرض هذا المقاول على مشروعه، '
              'ومرة واحدة لكل مشروع.',
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 10.5.r,
                height: 1.6,
                color: AppTheme.textFaint,
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Opens the composer and stores what comes back.
  Future<void> _openReviewComposer() async {
    final UserModel? me = currentUser;
    // Belt and braces: the button is only built for a customer who hired this
    // contractor, but never let a contractor, a guest, a self-view or a second
    // review of the same project slip a write through.
    if (!canAssess || me == null) {
      showAlertToast('التقييم متاح للعملاء فقط', context);
      return;
    }
    final HireStanding? hired = standing;
    if (hired == null || hired.project.isEmpty) {
      showAlertToast(
          'التقييم متاح بعد قبولك عرض هذا المقاول على أحد مشاريعك', context);
      return;
    }
    if (hired.reviewed) {
      showAlertToast('سبق أن قيّمت هذا المقاول على هذا المشروع', context);
      return;
    }
    // Neither due nor written — a cancelled hire, or a review taken down — entitles nothing.
    if (!hired.reviewDue) {
      showAlertToast(
          'التقييم متاح بعد قبولك عرض هذا المقاول على أحد مشاريعك', context);
      return;
    }

    final RateModel? review = await showModalBottomSheet<RateModel>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => ReviewComposerSheet(
        contractorName: eachWorker!.name,
        raterPhone: me.phone,
        raterName: me.name,
        raterImageUrl: me.imageUrl,
        // The project as the store addresses it: the API files by the project.
        projectDate: hired.project,
        projectSummary: hired.projectSummary,
      ),
    );
    if (review == null || !mounted) return;

    RateModel stored;
    try {
      // Through the review store (H6-2): by the contractor's account and the
      // project.
      stored = await usersCubit.reviewContractor(eachWorker!, hired, review);
    } on AlreadyReviewedException {
      if (!mounted) return;
      // The database refused because a review for this project already exists —
      // which is a different sentence from "you may not review this person",
      // and the only one of the two that is the customer's to fix.
      setState(() => standing = hired.reviewedNow);
      _overtakeReads();
      showAlertToast('سبق أن قيّمت هذا المقاول على هذا المشروع', context);
      return;
    } on ApiException catch (e) {
      // The API's refusal by name (H6-2): no hire with this contractor there.
      if (!mounted) return;
      showAlertToast(apiMessage(e), context);
      return;
    } catch (_) {
      if (!mounted) return;
      showAlertToast('تعذر إضافة التقييم، حاول مرة أخرى', context);
      return;
    }

    if (!mounted) return;
    // Mirrored locally only once the write landed. The *average* is not touched
    // here: the server recomputes it — the review trigger on Postgres — and a
    // client that computed its own would be
    // guessing at a number it is no longer allowed to write.
    setState(() {
      reviews = <RateModel>[stored, ...reviews];
      // Into the served page too, so a profile read landing after it keeps it.
      if (_served != null) _served = <RateModel>[stored, ..._served!];
      standing = hired.reviewedNow;
      eachWorker!.ratingCount = (eachWorker!.ratingCount ?? 0) + 1;
    });
    _overtakeReads();
    showDoneToast('شكرًا على تقييمك', context);

    // No notification from here. The contractor is told by the server: the
    // review door tells them (0271). A client that also wrote one would defeat that — two
    // rows, two pushes, one review.
  }

  /// The contractor's one public answer to a review of them.
  Future<void> _replyToReview(RateModel review) async {
    if (!isViewingSelf) return;

    final String? reply = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => ReviewReplySheet(review: review),
    );
    if (reply == null || reply.trim().isEmpty || !mounted) return;

    try {
      // The id the review was READ under, never a derived one: migrated rows do
      // not follow the "{rater}|{projectDate}" shape.
      await usersCubit.replyToRatingFromCubit(
        reviewId: review.id,
        reply: reply,
      );
    } catch (_) {
      if (!mounted) return;
      showAlertToast('تعذر نشر الرد، حاول مرة أخرى', context);
      return;
    }

    // Mutated in place on the object the list is already holding; the reply
    // lives on its own document now, so there is no array to write back to.
    review.reply = reply.trim();
    review.replyDate = DateTime.now().toString();

    // The reviewer is told by F3 itself, inside the reply.

    if (!mounted) return;
    _overtakeReads();
    setState(() {});
    showDoneToast('تم نشر ردك', context);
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
                riyadhDay(comment.date),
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

    // The served total, not the shelf: C2 sends the first twelve (the full walk's bulk pass, 9 Nov:
    // a contractor with 23 works read «(12)»).
    final int total = eachWorker!.portfolioCount > projects.length ? eachWorker!.portfolioCount : projects.length;
    return _sectionCard(
      title: 'الأعمال السابقة ($total)',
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
      footer: total > projects.length ? _seeAll('$kAllWorksLink ($total)', () => _openAllWorks(total)) : null,
    );
  }

  /// Every past work, newest first (C4).
  Future<void> _openAllWorks(int total) async {
    final String address = _address;
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ContractorWorksPage(
          contractor: eachWorker!,
          total: total,
          load: (PageCursor? at) => usersCubit.loadPortfolioPage(address, startAfter: at),
          onOpen: _openIdea,
          onToggleSave: _toggleSaveIdea,
        ),
      ),
    );
    // A photo saved or unsaved there is the shelf's heart too.
    if (mounted) setState(() {});
  }

  void _openIdea(IdeaPhoto idea) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (ctx) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: IdeaPhotoPage(photo: idea),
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
    // Opens the same full-screen viewer the gallery uses, which is also where the "اطلب عرض سعر
    // لعمل مثل هذا" button lives — so a customer who has just found the work they want on a
    // profile is one tap from a request that carries it.
    return PortfolioTile(
      project: project,
      idea: _ideaFor(project),
      width: 150.w,
      onOpen: _openIdea,
      onToggleSave: _toggleSaveIdea,
    );
  }

  /// Opens the in-app conversation with this contractor: the pair's GENERAL
  /// one, about no advert and no project (J2 by account; 0436). A project's
  /// own conversation is the one its page opens (`applications_section.dart`)
  /// and approving a quote opens, so a question about a project and the hire
  /// that follows land together, and a word sent from here lands apart.
  Future<void> _message() async {
    if (isGuestUser) {
      showAlertToast('الرجاء تسجيل الدخول لمراسلة المقاول', context);
      return;
    }
    final NavigatorState navigator = Navigator.of(context);
    final ChatCubit chatCubit = BlocProvider.of<ChatCubit>(context);
    final String me = userPhone ?? '';
    final ChatParty other = ChatParty(
      name: eachWorker!.name,
      phone: eachWorker!.phone,
      accountId: eachWorker!.apiId,
    );
    if (me.isEmpty || me == other.phone) return;
    if (!chatCubit.canOpen(other)) {
      showAlertToast('تعذر فتح المحادثة، حاول مرة أخرى', context);
      return;
    }

    setState(() => _openingChat = true);
    try {
      final ChatOpened chat = await chatCubit.open(
        myPhone: me,
        myName: currentUser?.name ?? 'عميل',
        other: other,
      );
      if (!mounted) return;
      await navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<ChatCubit>.value(
            value: chatCubit,
            child: ChatRoomPage(
              chatId: chat.chatId,
              myPhone: me,
              otherPhone: chat.otherKey,
              otherName: eachWorker!.name,
            ),
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      // A blocked pair, the user's own account, an account gone: the API's
      // sentence (ChatCubit.openFailure).
      showAlertToast(ChatCubit.openFailure(error), context);
    } finally {
      if (mounted) setState(() => _openingChat = false);
    }
  }

  /// Contact stays pinned so it is reachable from anywhere on a long profile.
  ///
  /// «مراسلة» is the one door (owner, 10 Nov 2026: contact is through the app only — no call and
  /// no WhatsApp between users). It used to lead two smaller buttons, `tel:` and `whatsapp://`, which
  /// App Review had called "only offer services via phone and WhatsApp" (Guideline 4.2.2, 4
  /// September 2026) and which did nothing on an iPad; the in-app conversation, [ChatRoomPage], works
  /// on every device and is where a quote, a rating and «تمّ؟» all happen.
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
              child: ElevatedButton.icon(
                onPressed: _openingChat ? null : _message,
                icon: _openingChat
                    ? SizedBox(
                        width: 18.r,
                        height: 18.r,
                        child: const CircularProgressIndicator(
                          strokeWidth: 2,
                          valueColor:
                              AlwaysStoppedAnimation<Color>(Colors.white),
                        ),
                      )
                    : Icon(Icons.forum_outlined,
                        size: 18.r, color: Colors.white),
                label: Text(
                  'مراسلة',
                  style: TextStyle(
                    fontSize: 14.r,
                    color: Colors.white,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                style: ElevatedButton.styleFrom(
                  elevation: 0,
                  backgroundColor: AppTheme.accent,
                  disabledBackgroundColor: AppTheme.accent.withValues(alpha: 0.6),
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

  /// Opens the project picker for inviting this contractor to bid.
  void _openInviteSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => InviteToBidSheet(cubit: usersCubit, contractor: eachWorker!),
    );
  }

  // `notifyRated` used to sit here. The inbox row it wrote is now written by
  // `onReviewWritten` from the Admin SDK, at `notifications/review|{reviewId}`
  // — a deterministic id, so the same event replayed cannot notify twice. A
  // client writing its own auto-id row alongside it would put that guarantee
  // straight back where it was.

  /// Recomputes the local average after a rating is stored.
  ///
  /// Every value goes through [asDouble] and entries that are not rating maps
  /// are skipped. Reading `e['rate']` raw threw `NoSuchMethodError` on a
  /// non-map entry and `type 'String' is not a subtype of type 'num'` on the
  /// legacy documents that store `rate` as text — and because this runs after
  /// the write has landed, that exception left the review saved on the server
  /// with the page reporting a failure.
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
