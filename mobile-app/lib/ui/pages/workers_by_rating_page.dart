// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import 'package:real_state/data.dart' show jobs;
import 'package:real_state/data/models/company_model.dart';

import 'package:real_state/logic/users_cubit/rated_filter.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/place_picker.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';

/// «الأفضل تقييماً»: every rated contractor, best first, and since 14 Nov 2026 the directory's filters that go with that
/// order (the owner, first-hand: «in the all contractors best rated ones the page does not have any filtering add all the
/// filters available»): the place, a rating floor, the verified accounts only and the trade, in the site's own words
/// ([RatedFilter]). With no filter the page draws the list the home carousel shares ([UsersCubit.workersByRating]); with
/// one, a list of its own ([UsersCubit.ratedFiltered]), so the carousel is never narrowed by what this page chose.
class WorkersByRatingPage extends StatefulWidget {
  const WorkersByRatingPage({
    Key? key,
  }) : super(key: key);

  @override
  State<WorkersByRatingPage> createState() => WorkersByRatingPageState();
}

class WorkersByRatingPageState extends State<WorkersByRatingPage> with ReadsAgainWhenShown<WorkersByRatingPage> {
  /// Shown again, or a push heard while it is shown: the list it shows read again as far as it was walked, quietly
  /// ([UsersCubit.readWorkersByRatingAgain], or [UsersCubit.readRatedFilteredAgain] under a filter).
  @override
  Future<void> readAgain() =>
      _filter.isNone ? usersCubit.readWorkersByRatingAgain() : usersCubit.readRatedFilteredAgain();

  bool wasPaginating = false;
  List<UserModel> workersByRatiings = [];
  ScrollController scrollController = ScrollController();
  late UsersCubit usersCubit;

  /// What the page is narrowed by; none on every opening.
  RatedFilter _filter = RatedFilter.none;

  /// Mirrors the cubit's terminal flags so the listener stops re-requesting an
  /// exhausted or failed list. Without them every scroll tick past the end
  /// re-fetched the same finished page — a billed read per tick.
  bool _completed = false;
  bool _hasError = false;

  /// Stays synchronous. The old body was `async`, so it could resume after the
  /// controller was disposed and then touch `.position`, which throws.
  void _onScroll() {
    if (wasPaginating || _completed || _hasError) return;
    if (!scrollController.hasClients) return;

    final ScrollPosition position = scrollController.position;
    // One viewport of lookahead, instead of a flat 500px that fired long
    // before the user was near the end.
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }

    _loadMore();
  }

  Future<void> _loadMore() async {
    if (wasPaginating) return;
    wasPaginating = true;
    if (mounted) setState(() {});
    try {
      if (_filter.isNone) {
        await usersCubit.paginateAllWorkersByRatings(null);
      } else {
        await usersCubit.paginateRatedFiltered(filter: _filter);
      }
    } finally {
      wasPaginating = false;
      if (mounted) setState(() {});
    }
  }

  /// The page narrowed to [next]: its first page read, from the top of the list. None draws the shared list again.
  Future<void> _applyFilter(RatedFilter next) async {
    if (next == _filter) return;
    setState(() {
      _filter = next;
      _completed = false;
      _hasError = false;
    });
    if (scrollController.hasClients) scrollController.jumpTo(0);
    if (next.isNone) {
      usersCubit.resetRatedFiltered();
      usersCubit.emitWorkersByRatingStates();
      if (usersCubit.workersByRating.isEmpty) await _loadMore();
      return;
    }
    wasPaginating = true;
    if (mounted) setState(() {});
    try {
      await usersCubit.paginateRatedFiltered(filter: next, reset: true);
    } finally {
      wasPaginating = false;
      if (mounted) setState(() {});
    }
  }

  void scrollPagination() {
    scrollController.addListener(_onScroll);
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    // Every opening starts on the whole directory's best: a filter of an earlier visit is not held.
    usersCubit.resetRatedFiltered();
    scrollPagination();
    usersCubit.emitWorkersByRatingStates();
    // The page used to lean entirely on the home screen having fetched this
    // list at launch. When that launch fetch failed (offline blip) the page
    // opened onto "لا يوجد مقاولون مقيّمون بعد" — a false claim about the
    // marketplace — with no fetch of its own and no reachable retry. An
    // empty list here costs one page read to find out the truth.
    if (usersCubit.workersByRating.isEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _loadMore();
      });
    } else {
      // Opened over the rows the cubit holds — the home carousel's, as fresh as the home was last shown: drawn at once,
      // and read again behind them (the owner, 12 Nov 2026: «update any page you navigate to it»).
      usersCubit.readWorkersByRatingAgain();
    }
    super.initState();
  }

  @override
  void dispose() {
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    // Nothing filtered is held once the page is gone.
    usersCubit.resetRatedFiltered();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Was a `SizedBox(height: 800.h, width: 400.w)` wrapping a single-child
    // Stack: a hard-coded page size that ignores the real viewport, so on a
    // short screen the list ran off the bottom and on a tall one it stopped
    // early. The Stack held one child and the Center did nothing.
    //
    // It also had no app bar at all, while being pushed from the feed's
    // "عرض المزيد" — the same gap that was already fixed on the projects page.
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الأفضل تقييماً'),
      body: SafeArea(
        top: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _filters(),
            // Each list draws what the cubit HOLDS for it ([UsersCubit.heldRated], [UsersCubit.heldRatedFiltered]), not the
            // cubit's state: that is whichever read answered last, and a filter's first page answers before the frame
            // that builds its list's builder. Keyed apart, so neither builder inherits the other's last state.
            if (_filter.isNone)
              BlocBuilder<UsersCubit, UserStates>(
                key: const ValueKey<String>('ratedWholeList'),
                buildWhen: (previous, current) => current is WorkersByRatingStates,
                builder: (ctx, _) {
                  final WorkersByRatingStates? states = usersCubit.heldRated;
                  if (states != null) {
                    return _list(states.workersByRating, completed: states.completed, error: states.error);
                  }
                  // Was the literal text '......   جاري التحميل'.
                  return const Expanded(child: SkeletonList());
                },
              )
            else
              BlocBuilder<UsersCubit, UserStates>(
                key: const ValueKey<String>('ratedFilteredList'),
                buildWhen: (previous, current) => current is RatedFilteredStates,
                builder: (ctx, _) {
                  final RatedFilteredStates? states = usersCubit.heldRatedFiltered;
                  if (states != null && states.filter == _filter) {
                    return _list(states.workers, completed: states.completed, error: states.error);
                  }
                  return const Expanded(child: SkeletonList());
                },
              ),
          ],
        ),
      ),
    );
  }

  /// The rows, their footer, and what an empty list says: the platform's own words with no filter, the site's with one.
  Widget _list(List<UserModel> rows, {required bool completed, String? error}) {
    workersByRatiings = rows;
    _completed = completed;
    _hasError = error != null;
    final bool filtered = !_filter.isNone;
    // A first page still out (a new filter, or «إعادة المحاولة» after a failed first read): the skeleton fills the page. It
    // was a row of the list below, and a list in a list's row has no height to fill («Vertical viewport was given unbounded
    // height»: an error box where the skeleton should be, until the page landed).
    if (rows.isEmpty && wasPaginating) return const Expanded(child: SkeletonList());
    return Expanded(
      child: ListView.separated(
        key: ValueKey<String>('ratedList-${_filter.key}'),
        controller: scrollController,
        padding: EdgeInsets.zero,
        itemBuilder: (ctx, idx) {
          // Last row is the footer: loading / retry / "nothing more".
          if (workersByRatiings.isNotEmpty && idx == workersByRatiings.length) {
            return ListEndFooter(
              loading: wasPaginating,
              completed: _completed,
              error: _hasError ? 'تعذر تحميل المزيد من المقاولين' : null,
              onRetry: _loadMore,
              onLoadMore: _loadMore,
              endLabel: filtered ? 'وصلت إلى آخر المقاولين المطابقين' : 'لا يوجد مقاولون آخرون',
            );
          }
          if (workersByRatiings.isEmpty) {
            if (_hasError) {
              // A failed fetch must not read as "the platform has no rated
              // contractors".
              return AppEmptyState(
                icon: Icons.wifi_off,
                title: 'تعذر تحميل المقاولين',
                message: 'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.',
                actionLabel: 'إعادة المحاولة',
                onAction: _loadMore,
                tone: EmptyStateTone.error,
              );
            }
            if (filtered) {
              // The site's words for a filtered directory with nobody in it (contractors/(board)/page.tsx).
              return AppEmptyState(
                icon: Icons.filter_alt_off_outlined,
                title: 'لا يوجد مقاولون مطابقون',
                message: 'جرّب مدينة أو تخصصاً آخر، أو انشر طلبك ويصلك من يناسبه.',
                actionLabel: RatedFilter.clearLabel,
                onAction: () => _applyFilter(RatedFilter.none),
              );
            }
            return const AppEmptyState(
              icon: Icons.star_outline,
              title: 'لا يوجد مقاولون مقيّمون بعد',
              message: 'بمجرد أن يقيّم العملاء المقاولين '
                  'سيظهر هنا أفضلهم تقييماً.',
            );
          }
          return EntranceAnimation(
            index: idx,
            horizontal: false,
            child: ContractorCard(
              worker: workersByRatiings[idx],
              // Open to guests, for the reasons set out on the
              // same tap handler in `workers_page.dart`.
              onTap: () {
                Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (ctx) => EachWorkerPage(worker: workersByRatiings[idx]),
                  ),
                );
              },
            ),
          );
        },
        separatorBuilder: (ctx, idx) => SizedBox(height: 15.h),
        itemCount: workersByRatiings.isEmpty ? 1 : workersByRatiings.length + 1,
      ),
    );
  }

  /// The filters, above the list: the place, the rating floor and the verified accounts in one row (with «مسح الفلاتر»
  /// once any is set), then the trades.
  Widget _filters() {
    return Padding(
      padding: EdgeInsets.only(top: 10.h, bottom: 8.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          SizedBox(
            height: 36.h,
            child: Row(
              children: <Widget>[
                Expanded(
                  child: ListView(
                    key: const ValueKey<String>('ratedFilterRow'),
                    scrollDirection: Axis.horizontal,
                    padding: EdgeInsetsDirectional.only(start: 16.w, end: _filter.isNone ? 16.w : 6.w),
                    children: <Widget>[
                      _filterButton(
                        key: 'ratedFilterPlace',
                        icon: Icons.location_on_outlined,
                        label: _filter.place ?? RatedFilter.anyPlace,
                        active: _filter.place != null,
                        onTap: _pickPlace,
                      ),
                      SizedBox(width: 7.w),
                      _filterButton(
                        key: 'ratedFilterRating',
                        icon: Icons.star_rounded,
                        label: _filter.ratingLabel,
                        active: _filter.minRating != null,
                        onTap: _pickRating,
                      ),
                      SizedBox(width: 7.w),
                      _filterButton(
                        key: 'ratedFilterVerified',
                        icon: Icons.verified_rounded,
                        label: RatedFilter.verifiedLabel,
                        active: _filter.verifiedOnly,
                        onTap: () => _applyFilter(_filter.copyWith(verifiedOnly: !_filter.verifiedOnly)),
                      ),
                    ],
                  ),
                ),
                // Outside the row that scrolls, so the way back to the whole list is never scrolled out of sight: the
                // three filters run wider than a phone in the app's own font.
                if (!_filter.isNone)
                  Padding(
                    padding: EdgeInsetsDirectional.only(end: 8.w),
                    child: TextButton(
                      key: const ValueKey<String>('ratedFilterClear'),
                      onPressed: () => _applyFilter(RatedFilter.none),
                      child: Text(RatedFilter.clearLabel,
                          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
                    ),
                  ),
              ],
            ),
          ),
          SizedBox(height: 8.h),
          _tradeRail(),
        ],
      ),
    );
  }

  /// A filter's button: its value in the site's words, filled green while it narrows the list.
  Widget _filterButton({
    required String key,
    required IconData icon,
    required String label,
    required bool active,
    required VoidCallback onTap,
  }) {
    final Color ink = active ? Colors.white : AppTheme.accent;
    return Semantics(
      button: true,
      selected: active,
      child: InkWell(
        key: ValueKey<String>(key),
        borderRadius: BorderRadius.circular(18.r),
        onTap: onTap,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w),
          decoration: BoxDecoration(
            color: active ? AppTheme.accent : AppTheme.tint.withValues(alpha: 0.4),
            borderRadius: BorderRadius.circular(18.r),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Icon(icon, size: 15.r, color: ink),
              SizedBox(width: 4.w),
              Text(label, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: ink)),
            ],
          ),
        ),
      ),
    );
  }

  /// المنطقة ← المدينة, with «كل المناطق» to widen back out: an account stores a city and no حي, so no third rung.
  Future<void> _pickPlace() async {
    final PlaceSelection? picked = await showPlacePicker(
      context,
      selected: PlaceSelection(city: _filter.place ?? ''),
      includeAll: true,
      districts: false,
    );
    if (picked == null || !mounted) return;
    final String place = picked.city.trim();
    await _applyFilter(_filter.copyWith(place: () => place.isEmpty ? null : place));
  }

  /// «أي تقييم» or a floor, the site's four choices.
  Future<void> _pickRating() async {
    final double? current = _filter.minRating;
    final (double?,)? picked = await showModalBottomSheet<(double?,)>(
      context: context,
      showDragHandle: true,
      builder: (BuildContext sheet) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            for (final (double?, String) option in <(double?, String)>[
              (null, RatedFilter.anyRating),
              for (final (double floor, String label) in RatedFilter.ratingSteps) (floor, label),
            ])
              ListTile(
                key: ValueKey<String>('ratedRating-${option.$1}'),
                title: Text(option.$2, style: TextStyle(fontSize: 14.r)),
                trailing: option.$1 == current ? Icon(Icons.check, color: AppTheme.accent) : null,
                onTap: () => Navigator.of(sheet).pop((option.$1,)),
              ),
          ],
        ),
      ),
    );
    if (picked == null || !mounted) return;
    await _applyFilter(_filter.copyWith(minRating: () => picked.$1));
  }

  /// The trades: «كل التخصصات», then the chosen trade, then the rest, so the one set is never scrolled away from.
  Widget _tradeRail() {
    final String? chosen = _filter.trade;
    final List<String?> rail = <String?>[
      null,
      if (chosen != null) chosen,
      ...jobs.map((String job) => job.trim()).where((String job) => job.isNotEmpty && job != chosen),
    ];
    return SizedBox(
      height: 34.h,
      child: ListView.separated(
        key: const ValueKey<String>('ratedTradeRail'),
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 16.w),
        itemCount: rail.length,
        separatorBuilder: (_, __) => SizedBox(width: 7.w),
        itemBuilder: (BuildContext ctx, int index) {
          final String? trade = rail[index];
          final bool selected = trade == chosen;
          return InkWell(
            key: ValueKey<String>('ratedTrade-${trade ?? ''}'),
            borderRadius: BorderRadius.circular(18.r),
            onTap: () => _applyFilter(_filter.copyWith(trade: () => trade)),
            child: Container(
              alignment: Alignment.center,
              padding: EdgeInsets.symmetric(horizontal: 13.w),
              decoration: BoxDecoration(
                color: selected ? AppTheme.accent : Colors.black.withValues(alpha: 0.04),
                borderRadius: BorderRadius.circular(18.r),
              ),
              child: Text(
                trade ?? RatedFilter.anyTrade,
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.w600,
                  color: selected ? Colors.white : AppTheme.textPrimary,
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
