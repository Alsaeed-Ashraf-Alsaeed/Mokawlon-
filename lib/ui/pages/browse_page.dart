import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/goodes_page.dart';
import 'package:real_state/ui/pages/workers_by_ratings_oage.dart';
import 'package:real_state/ui/pages/workers_page.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';

/// "الخدمات" tab - the browse surface. Every service category is one tap away
/// instead of being hidden behind a "عرض المزيد" link on the feed.
class BrowsePage extends StatelessWidget {
  const BrowsePage({super.key});

  void _push(BuildContext context, Widget page) {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => BlocProvider.value(value: usersCubit, child: page),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: Colors.white,
      child: SafeArea(
        bottom: false,
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: EdgeInsets.fromLTRB(
                  HomeStyle.pagePaddingH,
                  14.h,
                  HomeStyle.pagePaddingH,
                  0,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: _ShortcutCard(
                        title: 'الأفضل تَقْيِيمَا',
                        icon: Icons.star_rate_rounded,
                        onTap: () => _push(
                          context,
                          const WorkersByRatingPage(),
                        ),
                      ),
                    ),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: _ShortcutCard(
                        title: 'معرض المنتجات',
                        icon: Icons.sell_outlined,
                        onTap: () => _push(context, const GoodsPage()),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SliverToBoxAdapter(
              child: SectionHeader(title: 'الخدمات'),
            ),
            SliverPadding(
              padding: EdgeInsets.fromLTRB(
                HomeStyle.pagePaddingH,
                0,
                HomeStyle.pagePaddingH,
                24.h,
              ),
              sliver: SliverGrid(
                gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                  crossAxisCount: 2,
                  mainAxisSpacing: 12.h,
                  crossAxisSpacing: 12.w,
                  childAspectRatio: 2.4,
                ),
                delegate: SliverChildBuilderDelegate(
                  (context, idx) => InkWell(
                    borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
                    onTap: () => _push(
                      context,
                      WorkersPage(job: jobs[idx]),
                    ),
                    child: Container(
                      clipBehavior: Clip.antiAlias,
                      alignment: Alignment.center,
                      padding: EdgeInsets.symmetric(horizontal: 8.w),
                      decoration: HomeStyle.card(
                        image: HomeStyle.texture,
                        radius: HomeStyle.chipRadius,
                      ),
                      child: Text(
                        jobs[idx],
                        textAlign: TextAlign.center,
                        style: MyStyles.textMedium.copyWith(fontSize: 13.r),
                      ),
                    ),
                  ),
                  childCount: jobs.length,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ShortcutCard extends StatelessWidget {
  const _ShortcutCard({
    required this.title,
    required this.icon,
    required this.onTap,
  });

  final String title;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 14.h),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
          boxShadow: HomeStyle.softShadow,
        ),
        child: Row(
          children: [
            Expanded(
              child: Text(
                title,
                textAlign: TextAlign.end,
                overflow: TextOverflow.ellipsis,
                style: MyStyles.textsmall.copyWith(
                  color: MyStyles.c2,
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            SizedBox(width: 8.w),
            Icon(icon, size: 22.r, color: MyStyles.c2),
          ],
        ),
      ),
    );
  }
}
