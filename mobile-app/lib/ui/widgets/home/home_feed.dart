// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/projects_board.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/workers_by_rating_page.dart';
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/marketplace/listings_carousel.dart';
import 'package:real_state/ui/widgets/home/ideas_carousel.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/ui/widgets/properties/property_strip.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_strip.dart';

/// The home tab: a summary and entry point, not a copy of every other tab.
///
/// The full service grid lives in the "الخدمات" tab now, and contractors get
/// the projects customers have posted from the "المشاريع" tab, so neither is duplicated here.
class HomeFeedView extends StatefulWidget {
  const HomeFeedView({
    super.key,
    required this.onOpenProfile,
    required this.onRequestService,
    required this.onBrowseServices,
    required this.onBrowseRequests,
    this.isShown,
    this.pollEvery = const Duration(minutes: 1),
  });

  /// Whether the feed is on screen now: its tab chosen and no page over it. Null, always.
  final bool Function()? isShown;

  /// How often the feed re-reads itself while it is on screen and the app is open.
  final Duration pollEvery;

  final VoidCallback onOpenProfile;
  final VoidCallback onRequestService;
  final VoidCallback onBrowseServices;
  final VoidCallback onBrowseRequests;

  @override
  State<HomeFeedView> createState() => _HomeFeedViewState();
}

/// Whether one tick of the home feed's one-minute re-read runs: only in the foreground (an unknown
/// state, before the first lifecycle event, counts as the foreground), only while the feed is the
/// screen drawn, and never while the last one is still out.
@visibleForTesting
bool homePollMayRun({required AppLifecycleState? life, required bool shown, required bool busy}) =>
    !busy && shown && (life == null || life == AppLifecycleState.resumed);

class _HomeFeedViewState extends State<HomeFeedView> with WidgetsBindingObserver, ReadsAgainWhenShown<HomeFeedView> {
  /// Shown again (a page above popped, the tab chosen again): one poll now, by the poll's own rules.
  @override
  Future<void> readAgain() => _tick();

  // THE OWNER, 6 Nov 2026: "add polling to the home page every 30 seconds to refresh the page"; and 12 Nov 2026,
  // first-hand: «no keep the polling but maje it 1 min» ([HomeFeedView.pollEvery]).
  // The poll below is that, bound by both causes the old one was removed for (kept next): it ticks
  // only while the app is in the foreground ([AppLifecycleState.resumed]) and the feed is the
  // screen drawn ([HomeFeedView.isShown]), never two at once, and its reads are the API's now,
  // not billed Firestore documents.
  //
  // Before: there was deliberately no background poll here.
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
  // a screen nobody was necessarily looking at. Firestore reads were then this
  // project's main running cost, so the refresh is now user-driven: the
  // `RefreshIndicator` below calls [_refresh] on a pull, and the cubit's
  // 5-minute TTL already re-reads the first page when the tab is re-entered
  // after going stale.

  Timer? _poll;
  bool _polling = false;
  AppLifecycleState? _life = WidgetsBinding.instance.lifecycleState;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _poll = Timer.periodic(widget.pollEvery, (_) => _tick());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) => _life = state;

  @override
  void dispose() {
    _poll?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// One poll: skipped in the background, off screen, or while the last one is still out.
  Future<void> _tick() async {
    if (!mounted || !homePollMayRun(life: _life, shown: widget.isShown?.call() ?? true, busy: _polling)) return;
    _polling = true;
    try {
      await _refresh();
    } catch (_) {
      // Quiet: each list keeps what it showed, and the next tick asks again.
    } finally {
      _polling = false;
    }
  }

  Future<void> _refresh() async {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    await Future.wait(<Future<dynamic>>[
      // One query for six documents, and the only one on this list whose
      // contents can change without any of these users doing anything — an
      // admin approving an ad elsewhere is what puts it here.
      context.read<SponsoredCubit>().loadStrip(reset: true),
      context.read<PropertiesCubit>().loadStrip(reset: true),
      // The goods row too (owner, 14 Nov 2026: «goods section in the home page does not show the items at all even
      // if there are a lot of goods»): read once at the launch and never again, a market empty then, or a first read
      // that failed, said «لا توجد عروض في السوق حالياً» until the app was killed.
      context.read<ListingsCubit>().loadStrip(reset: true),
      usersCubit.paginateAllWorkersByRatings(true),
      // `reset: true` is load-bearing. Without it this paginates *forward*:
      // every poll tick and every pull-to-refresh appended the next 15 requests
      // instead of re-reading the first page, so the timer walked the entire
      // askedServices collection over a session and the refresh gesture never
      // actually refreshed. It also bypassed the 5-minute TTL cache entirely,
      // because that guard only runs on the first-page path.
      if (_seesBoard) usersCubit.paginateAllAskedServices(reset: true),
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

  /// Whether the board's section is drawn and read: a guest's and a contractor's feed, never a customer's
  /// ([seesProjectsBoard]).
  bool get _seesBoard =>
      seesProjectsBoard(guest: isGuestUser, user: context.read<UsersCubit>().currentUserModel);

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
      // A pull reads the deal banner's list too, which shows the banner again if it was closed (the owner, 14 Nov 2026: «once
      // the page reload you have to show it again»). The pull only: the minute poll below would bring it back unasked.
      onRefresh: () {
        if (!isGuestUser) DealTasks.refreshShared();
        return _refresh();
      },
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
          // Above everything — that is what makes it a
          // sponsored placement rather than another feed section. It draws
          // nothing at all when there are no ads, so on an install that has
          // never seen one this line costs a zero-height box. See
          // [SponsoredStrip].
          const SponsoredStrip(),
          // No «أضف عقارك» panel here, by the maintainer's decision.
          //
          // It has been two things in two days — `PropertyFlyover`, a
          // twenty-second painted film, then `PropertyPanel`, a plain card —
          // and both sat in the same place: directly under the sponsored strip,
          // above the first real content section. The feed opens on somebody
          // else's advert and then, before a single listing, asks the reader to
          // post one of their own.
          //
          // Both routes it offered are already permanent: «أضف عقارك» is in the
          // composer entry the header carries, and the board is one tap from
          // the nav. Nothing was lost by removing the card except the ask.
          // قسم العقارات — directly below the sponsored ads, by design: the
          // ads are placements, the listings are the first content section.
          // Collapses with its header when there is nothing approved yet.
          const PropertiesHomeSection(),
          const SectionDivider(),
          // Not a customer's (the owner, 12 Nov 2026, first-hand: «projects listing should not appear to the
          // normal user»; «no keep it for the guest»): a guest and a contractor see the board here, a customer
          // never does, nor anybody signed in whose profile has not arrived yet ([seesProjectsBoard]).
          if (_seesBoard) ...<Widget>[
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
            const SectionDivider(),
          ],
          SectionHeader(
            // «معرض المنتجات» until the rebuild. It is the same name the site
            // and the bottom of the الخدمات tab now use, so the section, the
            // board and the link all say one thing.
            title: 'سوق المواد والمعدات',
            // Says what the board actually holds.
            //
            // It promised "مواد ومعدات معروضة للبيع" — materials and equipment
            // for sale — and most of what is on it was contractors and
            // suppliers offering work. A section whose contents contradict its
            // own subtitle reads as a broken feed rather than a category.
            // The subtitle can say what it always meant to now: the rebuilt
            // marketplace has a catalogue, so a listing IS materials or
            // equipment rather than whatever somebody typed.
            subtitle: 'مواد ومعدات البناء من الموردين والمقاولين',
            icon: Icons.storefront_outlined,
            onSeeMore: () => _push(const MarketplacePage()),
          ),
          ListingsCarousel(
            onAddListing: isGuestUser ? null : widget.onOpenProfile,
          ),
          // Divider and heading live inside the section: it hides itself
          // whole while no contractor has a rating, and a divider left out
          // here would draw a line under the goods carousel with nothing
          // beneath it.
          RatedWorkersSection(
            onSeeMore: () => _push(const WorkersByRatingPage()),
            onBrowse: widget.onBrowseServices,
          ),
          // LAST, by the owner's word (10 Nov 2026: "projects then the market place then best rates
          // then constructors ideas"). It was below the projects (6 Nov: "contractor ideas in the home
          // should be below the launched projects") and is now below everything. Its divider is its own
          // and always drawn: the rated contractors above carry theirs inside and vanish whole when
          // nobody has a rating, so the line under the market is this one.
          const SectionDivider(),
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
          SizedBox(height: 20.h),
        ],
      ),
    );
  }
}
