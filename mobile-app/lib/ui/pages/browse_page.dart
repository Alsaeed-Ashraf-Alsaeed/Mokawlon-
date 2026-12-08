// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/arabic_count.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/marketplace_page.dart';
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/workers_by_rating_page.dart';
import 'package:real_state/ui/pages/workers_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/service_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// "الخدمات" tab — the browse surface. Every service category is one tap away
/// instead of being hidden behind a "عرض المزيد" link on the feed.
///
/// There are 44 categories, which is more than fits on a screen in any layout,
/// so this page carries the two controls that make a list that long usable: a
/// search box, and a grid/list switch. The choice is remembered, because a user
/// who prefers one shape prefers it every time they open the tab.
class BrowsePage extends StatefulWidget {
  const BrowsePage({super.key});

  @override
  State<BrowsePage> createState() => _BrowsePageState();
}

class _BrowsePageState extends State<BrowsePage> {
  static const String _viewPrefKey = 'services_view_is_grid';

  final TextEditingController _search = TextEditingController();
  String _query = '';
  bool _isGrid = true;

  @override
  void initState() {
    super.initState();
    _restoreView();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _restoreView() async {
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    final bool? saved = prefs.getBool(_viewPrefKey);
    // The page is built before this resolves, and it can be popped during the
    // await; setState on a dead State throws.
    if (saved == null || !mounted) return;
    setState(() => _isGrid = saved);
  }

  Future<void> _setView(bool grid) async {
    if (grid == _isGrid) return;
    setState(() => _isGrid = grid);
    final SharedPreferences prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_viewPrefKey, grid);
  }

  void _push(Widget page) {
    final UsersCubit usersCubit = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => BlocProvider.value(value: usersCubit, child: page),
      ),
    );
  }

  List<String> get _results {
    // Both sides are folded so that typing 'اشراف' still finds 'إشراف هندسي'
    // and 'معدات' still finds 'معدّات'.
    final String q = normalizeArabic(_query);
    if (q.isEmpty) return jobs;
    return jobs
        .where((String job) => normalizeArabic(job).contains(q))
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final List<String> results = _results;

    return Container(
      color: AppTheme.surface,
      child: SafeArea(
        bottom: false,
        child: CustomScrollView(
          // Otherwise the page cannot be scrolled at all while the keyboard is
          // up and the filtered grid is shorter than the viewport.
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(child: _shortcuts()),
            SliverToBoxAdapter(child: _searchField()),
            SliverToBoxAdapter(child: _header(results.length)),
            if (results.isEmpty)
              SliverToBoxAdapter(child: _empty())
            else if (_isGrid)
              _grid(results)
            else
              _list(results),
            SliverToBoxAdapter(child: SizedBox(height: 24.h)),
          ],
        ),
      ),
    );
  }

  Widget _shortcuts() {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        14.h,
        HomeStyle.pagePaddingH,
        0,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          // Full width, above the pair, and the only card on this tab with the
          // brand green behind it. A third card in the row would have squeezed
          // all three below a readable label at this design width, and the
          // gallery is not a peer of the other two: it is the way into the
          // marketplace for somebody who cannot yet name the trade they need,
          // which is exactly the person staring at a grid of 44 of them.
          _GalleryBanner(onTap: () => _push(const IdeaGalleryPage())),
          SizedBox(height: 12.h),
          Row(
        children: [
          Expanded(
            child: _ShortcutCard(
              title: 'الأفضل تقييمًا',
              icon: Icons.star_rate_rounded,
              onTap: () => _push(const WorkersByRatingPage()),
            ),
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: _ShortcutCard(
              title: 'سوق المواد',
              icon: Icons.storefront_outlined,
              onTap: () => _push(const MarketplacePage()),
            ),
          ),
        ],
          ),
        ],
      ),
    );
  }

  Widget _searchField() {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        14.h,
        HomeStyle.pagePaddingH,
        0,
      ),
      child: Container(
        decoration: BoxDecoration(
          color: Colors.grey.shade100,
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: AppTheme.border),
        ),
        child: TextField(
          controller: _search,
          onChanged: (String value) => setState(() => _query = value),
          textDirection: TextDirection.rtl,
          textAlign: TextAlign.right,
          textInputAction: TextInputAction.search,
          style: TextStyle(fontSize: 14.r, color: AppTheme.textPrimary),
          decoration: InputDecoration(
            border: InputBorder.none,
            contentPadding:
                EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
            hintText: 'ابحث عن خدمة',
            hintTextDirection: TextDirection.rtl,
            hintStyle: TextStyle(fontSize: 13.r, color: AppTheme.textFaint),
            // Prefix/suffix are direction-aware — prefix sits at the start
            // edge, which is the right one here — so the magnifier leads the
            // field and the clear button trails it.
            prefixIcon: Icon(Icons.search, color: AppTheme.accent, size: 21.r),
            suffixIcon: _query.isEmpty
                ? null
                : IconButton(
                    tooltip: 'مسح البحث',
                    onPressed: () {
                      _search.clear();
                      setState(() => _query = '');
                      FocusScope.of(context).unfocus();
                    },
                    icon: Icon(Icons.close,
                        size: 18.r, color: AppTheme.textSecondary),
                  ),
          ),
        ),
      ),
    );
  }

  /// Title, result count, and the grid/list switch on one line.
  Widget _header(int count) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        16.h,
        HomeStyle.pagePaddingH,
        10.h,
      ),
      // Accent bar and title lead, the view toggle trails — logical order, so
      // RTL puts the heading on the right. It was written back to front while
      // the app resolved as LTR; see the `locale:` note in `main.dart`.
      child: Row(
        children: [
          Container(
            width: 4.w,
            height: 20.h,
            decoration: BoxDecoration(
              color: AppTheme.accent,
              borderRadius: BorderRadius.circular(4.r),
            ),
          ),
          SizedBox(width: 8.w),
          Text('الخدمات', style: HomeStyle.sectionTitle),
          if (_query.trim().isNotEmpty) ...[
            SizedBox(width: 8.w),
            Text(
              resultsCount(count),
              style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
            ),
          ],
          const Spacer(),
          _viewToggle(),
        ],
      ),
    );
  }

  /// Two segments rather than one icon that swaps: a single toggling icon has
  /// to mean "current view" or "view you'd get" and reads as both.
  Widget _viewToggle() {
    return Container(
      padding: EdgeInsets.all(3.r),
      decoration: BoxDecoration(
        color: Colors.grey.shade100,
        borderRadius: BorderRadius.circular(11.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _viewSegment(
            icon: Icons.grid_view_rounded,
            selected: _isGrid,
            tooltip: 'عرض شبكي',
            onTap: () => _setView(true),
          ),
          SizedBox(width: 3.w),
          _viewSegment(
            icon: Icons.view_list_rounded,
            selected: !_isGrid,
            tooltip: 'عرض قائمة',
            onTap: () => _setView(false),
          ),
        ],
      ),
    );
  }

  Widget _viewSegment({
    required IconData icon,
    required bool selected,
    required String tooltip,
    required VoidCallback onTap,
  }) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        borderRadius: BorderRadius.circular(9.r),
        onTap: onTap,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
          decoration: BoxDecoration(
            color: selected ? AppTheme.accent : Colors.transparent,
            borderRadius: BorderRadius.circular(9.r),
          ),
          child: Icon(
            icon,
            size: 18.r,
            color: selected ? Colors.white : AppTheme.textSecondary,
          ),
        ),
      ),
    );
  }

  Widget _empty() {
    return FadeSlideIn(
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 24.w, vertical: 40.h),
        child: Column(
          children: [
            Icon(Icons.search_off, size: 44.r, color: AppTheme.accent),
            SizedBox(height: 10.h),
            Text(
              'لا توجد خدمة بهذا الاسم',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 15.r, color: AppTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }

  Widget _grid(List<String> results) {
    return SliverPadding(
      padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
      sliver: SliverGrid(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 2,
          mainAxisSpacing: 12.h,
          crossAxisSpacing: 12.w,
          // Tall enough for the icon plus a two-line label: several categories
          // ('معلم حجر و رخام', 'مقاول بنية تحتية') wrap at this width.
          childAspectRatio: 1.45,
        ),
        delegate: SliverChildBuilderDelegate(
          (context, idx) => EntranceAnimation(
            index: idx,
            horizontal: false,
            child: _GridTile(
              job: results[idx],
              onTap: () => _push(WorkersPage(job: results[idx])),
            ),
          ),
          childCount: results.length,
        ),
      ),
    );
  }

  Widget _list(List<String> results) {
    return SliverPadding(
      padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
      sliver: SliverList(
        delegate: SliverChildBuilderDelegate(
          (context, idx) => EntranceAnimation(
            index: idx,
            horizontal: false,
            child: Padding(
              padding: EdgeInsets.only(bottom: 8.h),
              child: _ListRow(
                job: results[idx],
                onTap: () => _push(WorkersPage(job: results[idx])),
              ),
            ),
          ),
          childCount: results.length,
        ),
      ),
    );
  }
}

/// Square-ish tile: icon above the label.
///
/// White with a hairline, not the dark `back.jpg` slab the grid used to draw —
/// 44 textured tiles made the tab the darkest screen in an otherwise white app.
class _GridTile extends StatelessWidget {
  const _GridTile({required this.job, required this.onTap});

  final String job;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: onTap,
      // A little more dip than a full-width card: on a small tile a 3% scale
      // is hard to see.
      scale: 0.95,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
          border: Border.all(color: AppTheme.border),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: EdgeInsets.all(9.r),
              decoration: BoxDecoration(
                color: AppTheme.tint,
                shape: BoxShape.circle,
              ),
              child: Icon(serviceIcon(job), size: 20.r, color: AppTheme.accent),
            ),
            SizedBox(height: 8.h),
            Flexible(
              child: Text(
                job.trim(),
                textAlign: TextAlign.center,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12.5.r,
                  height: 1.3,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// One row per service — denser than the grid, and the full label always fits
/// on one line, which the grid cannot promise for the longest categories.
class _ListRow extends StatelessWidget {
  const _ListRow({required this.job, required this.onTap});

  final String job;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: BorderRadius.circular(HomeStyle.chipRadius),
          border: Border.all(color: AppTheme.border),
        ),
        // Trade icon leads, chevron trails. `chevron_right` rather than
        // `chevron_left`: Material mirrors it under RTL, so it is drawn
        // pointing left — the direction "open this" travels here.
        child: Row(
          children: [
            Container(
              padding: EdgeInsets.all(8.r),
              decoration: BoxDecoration(
                color: AppTheme.tint,
                shape: BoxShape.circle,
              ),
              child: Icon(serviceIcon(job), size: 19.r, color: AppTheme.accent),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: Text(
                job.trim(),
                textAlign: TextAlign.start,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 14.r,
                  fontWeight: FontWeight.w600,
                  color: AppTheme.textPrimary,
                ),
              ),
            ),
            Icon(Icons.chevron_right, size: 20.r, color: AppTheme.textFaint),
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
            Icon(icon, size: 22.r, color: MyStyles.c2),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(
                title,
                textAlign: TextAlign.start,
                overflow: TextOverflow.ellipsis,
                style: MyStyles.textsmall.copyWith(
                  color: MyStyles.c2,
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The way into معرض الأفكار from the services tab.
///
/// Deliberately loud. Every other route into this app asks the user to name a
/// trade first, and a customer who knows they want "a nicer bathroom" and not
/// "مبلط" has nowhere to start — this is the entry that does not ask.
class _GalleryBanner extends StatelessWidget {
  const _GalleryBanner({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return PressableCard(
      onTap: onTap,
      scale: 0.98,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 13.h),
        decoration: BoxDecoration(
          color: AppTheme.accent,
          borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
          boxShadow: HomeStyle.softShadow,
        ),
        child: Row(
          children: [
            Container(
              padding: EdgeInsets.all(9.r),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.18),
                borderRadius: BorderRadius.circular(12.r),
              ),
              child: Icon(Icons.photo_library_outlined,
                  size: 21.r, color: Colors.white),
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'معرض الأفكار',
                    style: TextStyle(
                      fontSize: 15.r,
                      fontWeight: FontWeight.bold,
                      color: Colors.white,
                    ),
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    'تصفح أعمالا منفذة، احفظ ما يعجبك، واطلب مثله',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.r,
                      color: Colors.white.withValues(alpha: 0.9),
                    ),
                  ),
                ],
              ),
            ),
            Icon(Icons.arrow_forward_ios, size: 13.r, color: Colors.white),
          ],
        ),
      ),
    );
  }
}
