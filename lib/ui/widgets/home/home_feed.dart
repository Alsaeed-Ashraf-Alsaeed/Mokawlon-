import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/asked_services_page.dart';
import 'package:real_state/ui/pages/cost_estimator_page.dart';
import 'package:real_state/ui/pages/goodes_page.dart';
import 'package:real_state/ui/pages/workers_by_ratings_oage.dart';
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/home/feed_search.dart';
import 'package:real_state/ui/widgets/home/goods_carousel.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/home/recently_viewed.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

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
  final TextEditingController searchController = TextEditingController();
  String query = '';

  /// Background refresh of the feed.
  ///
  /// Three minutes, not seconds: each tick costs three Firestore queries, and
  /// reads are this project's main running cost. It also skips while the user
  /// is searching, so a refresh cannot yank the list out from under them.
  static const Duration _pollInterval = Duration(minutes: 3);
  Timer? _pollTimer;

  @override
  void initState() {
    super.initState();
    _pollTimer = Timer.periodic(_pollInterval, (_) => _poll());
  }

  Future<void> _poll() async {
    if (!mounted) return;
    if (query.trim().isNotEmpty) return;
    await _refresh();
  }

  @override
  void dispose() {
    // An uncancelled timer keeps firing queries after the screen is gone.
    _pollTimer?.cancel();
    searchController.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    await Future.wait(<Future<dynamic>>[
      usersCubit.paginateAllGoods(reset: true),
      usersCubit.paginateAllWorkersByRatings(true),
      // `reset: true` is load-bearing. Without it this paginates *forward*:
      // every poll tick and every pull-to-refresh appended the next 15 requests
      // instead of re-reading the first page, so the timer walked the entire
      // askedServices collection over a session and the refresh gesture never
      // actually refreshed. It also bypassed the 5-minute TTL cache entirely,
      // because that guard only runs on the first-page path.
      usersCubit.paginateAllAskedServices(reset: true),
    ]);
  }

  bool get _isContractor {
    final UserModel? user = context.read<UsersCubit>().currentUserModel;
    return !isGuestUser && user != null && !user.wasCustomer;
  }

  @override
  Widget build(BuildContext context) {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    final bool searching = query.trim().isNotEmpty;

    return RefreshIndicator(
      color: MyStyles.c2,
      backgroundColor: Colors.white,
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.only(top: 4.h, bottom: 28.h),
        children: [
          FeedSearchField(
            controller: searchController,
            onChanged: (value) => setState(() => query = value),
            onClear: () {
              searchController.clear();
              setState(() => query = '');
            },
          ),
          if (searching)
            FeedSearchResults(query: query)
          else ...[
            const CostEstimatorBanner(),
            const RecentlyViewedRow(),
            // Shown to everyone. Contractors were previously excluded, which
            // was backwards: they are the side that applies to projects.
            SectionHeader(
              title: 'المشاريع المعروضة',
              onSeeMore: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (ctx) => BlocProvider.value(
                      value: usersCubit,
                      child: const AskedServicesPage(),
                    ),
                  ),
                );
              },
            ),
            AskedServicesCarousel(
              onCreateRequest: _isContractor ? null : widget.onRequestService,
            ),
            const FeedSectionDivider(),
            SectionHeader(
              title: 'معرض المنتجات',
              onSeeMore: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (ctx) => BlocProvider.value(
                      value: usersCubit,
                      child: const GoodsPage(),
                    ),
                  ),
                );
              },
            ),
            GoodsCarousel(
              onAddGood: isGuestUser ? null : widget.onOpenProfile,
            ),
            const FeedSectionDivider(),
            SectionHeader(
              title: 'الأفضل تَقْيِيمَا',
              onSeeMore: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (ctx) => BlocProvider.value(
                      value: usersCubit,
                      child: const WorkersByRatingPage(),
                    ),
                  ),
                );
              },
            ),
            RatedWorkersCarousel(onBrowse: widget.onBrowseServices),
            SizedBox(height: 20.h),
          ],
        ],
      ),
    );
  }
}

/// Breathing room and a hairline between feed sections.
///
/// The carousels sat directly against the next section's heading, so the three
/// blocks read as one continuous list with no obvious boundary.
class FeedSectionDivider extends StatelessWidget {
  const FeedSectionDivider({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 20.h, 16.w, 4.h),
      child: Divider(height: 1.h, thickness: 1, color: Colors.black12),
    );
  }
}

/// Greeting + one obvious next step for the current role.
class HomeGreetingCard extends StatelessWidget {
  const HomeGreetingCard({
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
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      builder: (context, states) {
        final UserModel? user = context.read<UsersCubit>().currentUserModel;
        final bool guest = isGuestUser || user == null;
        final bool customer = !guest && user.wasCustomer;

        final String name = guest ? 'زائر' : user.name;
        final String actionText = guest
            ? 'تصفح الخدمات'
            : customer
                ? 'اطلب خدمة'
                : 'تصفح الطلبات';
        final IconData actionIcon = guest
            ? Icons.grid_view_rounded
            : customer
                ? Icons.add
                : Icons.assignment_outlined;
        final VoidCallback action = guest
            ? onBrowseServices
            : customer
                ? onRequestService
                : onBrowseRequests;

        return Padding(
          padding: EdgeInsets.fromLTRB(
            HomeStyle.pagePaddingH,
            10.h,
            HomeStyle.pagePaddingH,
            2.h,
          ),
          child: Container(
            padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 14.h),
            decoration: HomeStyle.card(image: HomeStyle.texture),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            'أهلا بك',
                            textAlign: TextAlign.end,
                            style: MyStyles.textsmall.copyWith(
                              color: Colors.white70,
                              fontSize: 12.r,
                            ),
                          ),
                          SizedBox(height: 2.h),
                          Text(
                            name,
                            textAlign: TextAlign.end,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: MyStyles.textMedium.copyWith(fontSize: 16.r),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(width: 12.w),
                    GestureDetector(
                      onTap: onOpenProfile,
                      child: guest
                          ? CircleAvatar(
                              radius: 26.r,
                              backgroundColor: Colors.black26,
                              child: Icon(
                                Icons.person,
                                size: 26.r,
                                color: Colors.orange,
                              ),
                            )
                          : RemoteAvatar(
                              url: user.imageUrl,
                              radius: 26.r,
                              backgroundColor: Colors.black54,
                              fallbackAsset: user.wasCustomer
                                  ? 'assets/images/owner1.png'
                                  : 'assets/images/default.png',
                            ),
                    ),
                  ],
                ),
                SizedBox(height: 12.h),
                SizedBox(
                  width: double.infinity,
                  height: 36.h,
                  child: ElevatedButton.icon(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: MyStyles.c1,
                      foregroundColor: MyStyles.c2,
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                    ),
                    onPressed: action,
                    icon: Icon(actionIcon, size: 16.r),
                    label: Text(
                      actionText,
                      style: MyStyles.textsmall.copyWith(
                        color: MyStyles.c2,
                        fontSize: 13.r,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}


/// Entry point for the build-cost calculator.
///
/// Sits high in the feed on purpose: "كم يكلف؟" is a construction client's
/// first question, and answering it costs nothing to serve — the calculation is
/// pure arithmetic on the device, with no Firestore or Storage involved.
class CostEstimatorBanner extends StatelessWidget {
  const CostEstimatorBanner({super.key});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        8.h,
        HomeStyle.pagePaddingH,
        4.h,
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(16.r),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => const CostEstimatorPage(),
          ),
        ),
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 14.h),
          decoration: BoxDecoration(
            color: MyStyles.c2,
            borderRadius: BorderRadius.circular(16.r),
            boxShadow: HomeStyle.cardShadow,
          ),
          child: Row(
            children: [
              Container(
                padding: EdgeInsets.all(9.r),
                decoration: BoxDecoration(
                  color: MyStyles.c1,
                  borderRadius: BorderRadius.circular(11.r),
                ),
                child: Icon(Icons.calculate_outlined,
                    size: 20.r, color: MyStyles.c2),
              ),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('حاسبة تكلفة البناء',
                        style: MyStyles.textsmall.copyWith(
                            color: Colors.white, fontWeight: FontWeight.bold)),
                    SizedBox(height: 2.h),
                    Text(
                      'احسب تكلفة مشروعك التقديرية خلال ثوانٍ',
                      style: TextStyle(fontSize: 10.r, color: Colors.white70),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_left, color: Colors.white70, size: 20.r),
            ],
          ),
        ),
      ),
    );
  }
}
