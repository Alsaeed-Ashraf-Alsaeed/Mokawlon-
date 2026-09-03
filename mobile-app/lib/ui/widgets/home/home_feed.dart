import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/pages/cost_estimator_page.dart';
import 'package:real_state/ui/pages/goodes_page.dart';
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/workers_by_ratings_oage.dart';
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/home/cost_estimator_card.dart';
import 'package:real_state/ui/widgets/home/goods_carousel.dart';
import 'package:real_state/ui/widgets/home/ideas_carousel.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/home/recently_viewed.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_strip.dart';

/// The home tab: a summary and entry point, not a copy of every other tab.
///
/// The full service grid lives in the "الخدمات" tab now, and contractors get
/// the requests list from the "الطلبات" tab, so neither is duplicated here.
class HomeFeedView extends StatefulWidget {
  const HomeFeedView({
    super.key,
    required this.onOpenProfile,
    required this.onRequestService,
    required this.onBrowseServices,
    required this.onBrowseRequests,
  });

  final VoidCallback onOpenProfile;
  final VoidCallback onRequestService;
  final VoidCallback onBrowseServices;
  final VoidCallback onBrowseRequests;

  @override
  State<HomeFeedView> createState() => _HomeFeedViewState();
}

class _HomeFeedViewState extends State<HomeFeedView> {
  // There is deliberately no background poll here.
  //
  // This used to be a `Timer.periodic` on a three-minute interval firing
  // [_refresh], which is three `reset: true` paginations. Two things made that
  // far more expensive than the interval suggests:
  //
  //  * `paginateAllAskedServices` skips the 5-minute TTL cache whenever
  //    `reset` is set, so that query really did cost a full page of reads on
  //    every single tick;
  //  * the home tab lives in the shell's `IndexedStack` and is never disposed,
  //    so the timer kept firing while the user was in chats, in their profile,
  //    or had the app in the background — a Dart timer is not suspended when
  //    an Android app is backgrounded, and nothing here watched
  //    `AppLifecycleState`.
  //
  // That came to several hundred billed reads per hour per installed app, for
  // a screen nobody was necessarily looking at. Firestore reads are this
  // project's main running cost, so the refresh is now user-driven: the
  // `RefreshIndicator` below calls [_refresh] on a pull, and the cubit's
  // 5-minute TTL already re-reads the first page when the tab is re-entered
  // after going stale.

  Future<void> _refresh() async {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    await Future.wait(<Future<dynamic>>[
      // One query for six documents, and the only one on this list whose
      // contents can change without any of these users doing anything — an
      // admin approving an ad elsewhere is what puts it here.
      context.read<SponsoredCubit>().loadStrip(reset: true),
      usersCubit.paginateAllGoods(reset: true),
      usersCubit.paginateAllWorkersByRatings(true),
      // `reset: true` is load-bearing. Without it this paginates *forward*:
      // every poll tick and every pull-to-refresh appended the next 15 requests
      // instead of re-reading the first page, so the timer walked the entire
      // askedServices collection over a session and the refresh gesture never
      // actually refreshed. It also bypassed the 5-minute TTL cache entirely,
      // because that guard only runs on the first-page path.
      usersCubit.paginateAllAskedServices(reset: true),
      // Same floor the cold start asks for, so a pull-to-refresh cannot leave
      // the row shorter than the launch that filled it.
      usersCubit.paginateIdeas(
        reset: true,
        minPhotos: UsersCubit.homeIdeasMinPhotos,
      ),
    ]);
  }

  bool get _isContractor {
    final UserModel? user = context.read<UsersCubit>().currentUserModel;
    return !isGuestUser && user != null && !user.wasCustomer;
  }

  /// Opens the full estimator from the card at the top of the feed.
  ///
  /// Deliberately plain: no cubit is provided, because the estimator reads
  /// nothing from Firestore, and no request hand-off is wired up here. The
  /// profile tab's copy does offer "اطلب عرض سعر" — it can, because it already
  /// holds the sheet that publishes a request. Duplicating that plumbing onto
  /// the home feed would mean two paths into the same sheet with two sets of
  /// guest checks; the card's job is to be answerable in the fold, and the
  /// estimator's own screen is one tap away for the rest.
  void _openCostEstimator() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => const CostEstimatorPage(),
      ),
    );
  }

  /// Carries the existing cubit into a pushed route, which every "see more"
  /// destination on this feed needs.
  void _push(Widget page) {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) =>
            BlocProvider<UsersCubit>.value(value: usersCubit, child: page),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final UsersCubit usersCubit = context.read<UsersCubit>();

    return RefreshIndicator(
      color: AppTheme.accent,
      backgroundColor: Colors.white,
      // Clears the header's tint band, so the spinner does not land on top of
      // the greeting.
      edgeOffset: 8.h,
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.only(bottom: 28.h),
        children: <Widget>[
          // The greeting, the avatar, the sign-in chip and the inbox bell used
          // to sit here as `HomeHeader`. They live on the profile tab now — the
          // guest prompt was already duplicated there as `ProfileGuestCard`,
          // and the bell moved with the rest.
          //
          // That header was also what held the feed clear of the status bar:
          // the shell's `Scaffold` deliberately carries no `SafeArea` (each tab
          // provides its own), so without this inset the first card would run
          // under the clock.
          SizedBox(height: MediaQuery.paddingOf(context).top + 8.h),
          // First, and it is the only thing on this feed the user *does*
          // rather than reads.
          //
          // The sponsored strip used to be here, which meant the first screen
          // of the app was a paid advertisement followed by three carousels of
          // other people's listings. Apple read that as a classifieds site and
          // rejected it under Guideline 4.2.2 — "apps shouldn't primarily be
          // marketing materials, advertisements ... content aggregators".
          // Putting an interactive tool in the fold is the substantive answer
          // to that, and the estimator was already written; it was just buried
          // in the profile tab where nobody found it. See [CostEstimatorCard].
          CostEstimatorCard(onOpenFull: _openCostEstimator),
          const RecentlyViewedRow(),
          const SectionDivider(),
          // First of the three, and deliberately above the requests carousel.
          // This is the top of the funnel: a customer who does not yet know
          // what they want browses pictures, saves a few, and publishes a
          // request out of them — which is what fills the section below.
          SectionHeader(
            // The gallery's trade filter lives on the cubit and outlives the
            // gallery page, so this carousel can be showing a narrowed slice.
            // Naming it is the difference between a user thinking the platform
            // is quiet and knowing it is filtered — the same reason the
            // requests header below says so.
            title: usersCubit.ideasTrade == null
                ? 'أفكار من أعمال المقاولين'
                : 'أفكار في ${usersCubit.ideasTrade}',
            subtitle: 'تصفح الأعمال المنفذة واحفظ ما يعجبك',
            icon: Icons.photo_library_outlined,
            onSeeMore: () => _push(const IdeaGalleryPage()),
          ),
          IdeasCarousel(
            onAddProject: _isContractor ? widget.onOpenProfile : null,
          ),
          const SectionDivider(),
          // Shown to everyone. Contractors were previously excluded, which
          // was backwards: they are the side that applies to projects.
          SectionHeader(
            // The carousel renders `usersCubit.askedServices`, which is the
            // one shared feed list — and it stays narrowed to the contractor's
            // trades once they have used "تناسب خدماتي" on the requests tab.
            // Naming that here is the difference between a contractor thinking
            // the platform is quiet and knowing it is filtered.
            title: _isContractor && usersCubit.askedServicesTrades.isNotEmpty
                ? 'مشاريع تناسب تخصصاتك'
                : 'المشاريع المعروضة',
            subtitle: 'طلبات منشورة في انتظار عروض الأسعار',
            icon: Icons.work_outline,
            onSeeMore: () => _push(const AskedServicesPage()),
          ),
          AskedServicesCarousel(
            onCreateRequest: _isContractor ? null : widget.onRequestService,
          ),
          // Below the fold, and below two sections of real content, rather than
          // above everything.
          //
          // It is still a sponsored placement — it is the only strip on the
          // feed that is paid for, it keeps its own labelling, and it sits
          // ahead of the goods carousel that the ads compete with. What it no
          // longer is, is the first impression of the app. That ordering is
          // what a store reviewer opening the app for the first time sees, and
          // an advert in that slot is the whole of Guideline 4.2.2's first
          // clause. It still draws nothing when there are no ads, so on an
          // install that has never seen one this costs a zero-height box.
          const SponsoredStrip(),
          const SectionDivider(),
          SectionHeader(
            title: 'معرض المنتجات',
            // Says what the board actually holds.
            //
            // It promised "مواد ومعدات معروضة للبيع" — materials and equipment
            // for sale — and most of what is on it is contractors and
            // suppliers offering work. A section whose contents contradict its
            // own subtitle reads as a broken feed rather than a category, and
            // the honest wording costs nothing.
            subtitle: 'مواد ومعدات وخدمات من المقاولين والموردين',
            icon: Icons.storefront_outlined,
            onSeeMore: () => _push(const GoodsPage()),
          ),
          GoodsCarousel(
            onAddGood: isGuestUser ? null : widget.onOpenProfile,
          ),
          // Divider and heading live inside the section: it hides itself
          // whole while no contractor has a rating, and a divider left out
          // here would draw a line under the goods carousel with nothing
          // beneath it.
          RatedWorkersSection(
            onSeeMore: () => _push(const WorkersByRatingPage()),
            onBrowse: widget.onBrowseServices,
          ),
          SizedBox(height: 20.h),
        ],
      ),
    );
  }
}
