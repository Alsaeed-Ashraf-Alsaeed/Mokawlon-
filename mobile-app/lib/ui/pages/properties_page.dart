// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/property_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../data/properties/board_filters.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
import '../../styles/app_theme.dart';
import '../widgets/hides_while_scrolling_down.dart';
import '../widgets/properties/add_property_button.dart';
import '../widgets/properties/board_filter_bar.dart';
import '../widgets/properties/board_filters_sheet.dart';
import '../widgets/list_footer.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/sponsored/board_ads.dart';
import 'properties_map_page.dart';

/// The public board: every live listing, offer-first like every Saudi
/// property surface — للبيع / للإيجار / مطلوب / أخرى as the primary tabs, then one drawer behind
/// «الفلاتر» ([showBoardFiltersSheet]) for the offer, place, type, time, order and ranges, all
/// narrowing the server query, and a pill for each one applied; only the search box narrows the
/// pages in hand.
class PropertiesPage extends StatefulWidget {
  const PropertiesPage({super.key, this.pushed = false});

  /// Opened over home (its «الكل»), not as the «عقارات» tab: the tab bar is hidden there, so the
  /// page carries its own back arrow (owner, 8 Nov: every page has a back button), at the start of the
  /// switch's row: no title row since 20 Nov.
  final bool pushed;

  @override
  State<PropertiesPage> createState() => _PropertiesPageState();
}

class _PropertiesPageState extends State<PropertiesPage> with ReadsAgainWhenShown<PropertiesPage> {
  /// The tab chosen again, a page above it closed, or a push heard while it is on screen: the rows walked so far are
  /// read again, quietly, and swapped in ([PropertiesCubit.readBoardAgain]).
  @override
  Future<void> readAgain() {
    // The adverts between the listings are read again beside the rows ([SponsoredCubit.loadStrip]).
    unawaited(context.read<SponsoredCubit>().loadStrip(reset: true));
    return context.read<PropertiesCubit>().readBoardAgain();
  }

  /// Where the adverts stand among the listings, and which one each slot was given.
  final BoardAdSlots _ads = BoardAdSlots();

  final ScrollController _scroll = ScrollController();
  final TextEditingController _search = TextEditingController();
  /// The search box's words. The one narrowing done on the phone, over the pages in hand: the
  /// site's board has no free-text box to match. The six ranges go to the server ([BoardRanges]).
  String _query = '';

  @override
  void initState() {
    super.initState();
    context.read<PropertiesCubit>().loadBoard();
    // The group of adverts the board takes turns from: one read, kept five minutes.
    unawaited(context.read<SponsoredCubit>().loadStrip());
    _scroll.addListener(_onScroll);
  }

  /// Named and synchronous, like `goodes_page.dart`'s: an anonymous listener
  /// can never be removed, and this one fired `loadBoard(more: true)` on every
  /// scroll event past the threshold with nothing but the in-flight flag to
  /// stop it — with a local filter narrowing the page, the user sat at the
  /// bottom of a short list and bought page after page.
  void _onScroll() {
    if (!_scroll.hasClients) return;
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    final PropertiesStates state = cubit.state;
    if (state is PropertiesBoardState &&
        (state.loadingMore || state.completed || state.error != null)) {
      return;
    }
    final ScrollPosition position = _scroll.position;
    // One viewport of lookahead, not a fixed 400.h.
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }
    cubit.loadBoard(more: true);
  }

  /// Which of the board's two views is showing. The list opens by default:
  /// it is the one that works with no pin, no token and no GPU, and the map is
  /// one tap away for the reader who wants to browse by place instead.
  bool _mapView = false;

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // No app bar, as the tab or pushed (owner, 20 Nov 2026: «in the properties page remove the title properites and
    // make the toggle bewlo it has a lower hight and the selections for sale for rent required smaller too»). Pushed
    // over home there is no tab bar to leave by, so the way back is an arrow at the start of the switch's row
    // ([_topRow]): every page has a back button (owner, 8 Nov), and it costs no row of its own.
    //
    // As the tab it said «العقارات» over a tab already labelled عقارات in the bottom
    // bar, and cost a title row plus its padding — most of a phone's first
    // screen went to chrome, the filters and a repeated word before a single
    // listing. The view switch sits at the very top instead, under the status
    // bar, which is the one control on this screen that is not a filter.
    //
    // THE MAP IS THE WHOLE SCREEN (owner, 17 Nov 2026: «remove the properties title on top, the map should cover
    // the whole page»): no title row even when pushed, no switch, no safe area — the map runs under the status bar
    // and its own controls sit inside it. Its «القائمة» is the way back to the list, and so is the phone's back
    // ([PopScope]): the map is a view of this page, not a page of its own, so back leaves the map, never the
    // board. Its old «الفلاتر والقائمة» popped this whole route and landed on home.
    return PopScope(
      canPop: !_mapView,
      onPopInvokedWithResult: (bool didPop, Object? _) {
        if (!didPop && _mapView) _showList();
      },
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        // Over the LIST only. The map draws its own, lifted above its sheet ([PropertiesMapPage.onAdd]): this one floats at the screen's
        // foot, which is where the sheet's first card stands at rest (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»).
        floatingActionButton: _mapView ? null : _listAddButton(),
        body: _mapView
            ? _mapBody()
            : SafeArea(
                bottom: false,
                child: Column(
                  children: <Widget>[
                    _topRow(),
                    Expanded(child: _listBody()),
                  ],
                ),
              ),
      ),
    );
  }

  void _showList() => setState(() => _mapView = false);

  /// The list's top row: the way back when the board was opened over home, and the choice between the two views.
  ///
  /// The map used to be an `Icons.map_outlined` in the app bar that pushed a
  /// page. Nobody found it, and a map of every listing in the Kingdom is not a
  /// detail view of the board — it is the other half of it. Two labelled
  /// segments, list first.
  Widget _topRow() {
    // A device whose GPU cannot run the map renderer gets no switch at all,
    // rather than a switch with a dead half. The board is then simply the
    // board, which is what it was before the map existed.
    final bool canSwitch = MapsConfig.canRenderMaps;
    if (!canSwitch && !widget.pushed) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 4.h, 12.w, 0),
      child: Row(
        children: <Widget>[
          if (widget.pushed) _backArrow(),
          if (canSwitch) Expanded(child: _switchPill()),
        ],
      ),
    );
  }

  /// [AppTheme.appBar]'s arrow, no taller than the switch beside it.
  Widget _backArrow() {
    return IconButton(
      key: const ValueKey<String>('boardBack'),
      onPressed: () => Navigator.of(context).maybePop(),
      padding: EdgeInsets.zero,
      constraints: BoxConstraints.tightFor(width: 36.r, height: 26.r),
      style: const ButtonStyle(tapTargetSize: MaterialTapTargetSize.shrinkWrap),
      icon: Icon(Icons.arrow_back, size: 22.r, color: AppTheme.textPrimary),
    );
  }

  Widget _switchPill() {
    return Container(
        key: const ValueKey<String>('boardViewSwitch'),
        padding: EdgeInsets.all(2.r),
        decoration: BoxDecoration(
          color: AppTheme.tint.withValues(alpha: .45),
          borderRadius: BorderRadius.circular(999),
        ),
        child: Row(
          children: <Widget>[
            Expanded(
              child: _viewSegment(
                icon: Icons.view_list_rounded,
                label: 'قائمة',
                selected: !_mapView,
                onTap: _showList,
              ),
            ),
            Expanded(
              child: _viewSegment(
                icon: Icons.map_rounded,
                label: 'خريطة',
                selected: _mapView,
                onTap: () => setState(() => _mapView = true),
              ),
            ),
          ],
        ),
    );
  }

  Widget _viewSegment({
    required IconData icon,
    required String label,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(999),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: EdgeInsets.symmetric(vertical: 4.h),
          decoration: BoxDecoration(
            color: selected ? Colors.white : Colors.transparent,
            borderRadius: BorderRadius.circular(999),
            boxShadow: selected
                ? const <BoxShadow>[
                    BoxShadow(
                        color: Colors.black12,
                        blurRadius: 6,
                        offset: Offset(0, 2)),
                  ]
                : const <BoxShadow>[],
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(
                icon,
                size: 15.r,
                color: selected ? AppTheme.accent : AppTheme.textFaint,
              ),
              SizedBox(width: 5.w),
              Text(
                label,
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: selected ? AppTheme.accent : AppTheme.textFaint,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// The map, sharing this route's cubit — and so the board's filters, the offer among them: the same drawer, the
  /// same pills, the same question asked of the server.
  Widget _mapBody() {
    return PropertiesMapPage(
      key: const ValueKey<String>('properties-map-view'),
      onShowList: _showList,
      onAdd: _openComposer,
    );
  }

  /// The rows the list draws: the board's, narrowed by the search box (the one narrowing done on the phone).
  List<Property> _rowsOf(PropertiesBoardState? board) =>
      (board?.properties ?? const <Property>[]).where((Property p) => _query.isEmpty || p.matchesQuery(_query)).toList();

  /// «أضف عقارك» over the board's list: out of the way while the list scrolls DOWN, back when it scrolls up or ends (pathwalk item 51:
  /// it sat over a card's bottom row mid-scroll, as «عقاراتي»'s did before 25 Nov). The room under the last row is its own
  /// ([floatingButtonRoom]). With no list under it (the spinner, an empty board) it shows; a filter, the offer tab or a search shows it
  /// again, through [HidesWhileScrollingDown.resetToken].
  Widget _listAddButton() {
    return BlocBuilder<PropertiesCubit, PropertiesStates>(
      buildWhen: (PropertiesStates previous, PropertiesStates current) => current is PropertiesBoardState,
      builder: (BuildContext context, PropertiesStates state) {
        final PropertiesBoardState? board = state is PropertiesBoardState ? state : null;
        final bool noList = board == null || board.loading || _rowsOf(board).isEmpty;
        return HidesWhileScrollingDown(
          key: const ValueKey<String>('boardAddButton'),
          controller: _scroll,
          // [forceShown] is the F39 parity of «عقاراتي» and not what shows the button here today: this board's spinner and empty state are
          // slivers inside the SAME scroll view, so every emission of the board rebuilds this wrapper and its look at where the list stands
          // finds the short page at an edge and shows the button, one frame later. It is the guard for an empty or loading state that is ever
          // drawn OUTSIDE the scroll view, as «عروضي في السوق»'s and «عقاراتي»'s are (there it is what shows the button).
          forceShown: noList,
          resetToken: (context.read<PropertiesCubit>().boardFilters, _query),
          child: AddPropertyButton(onPressed: _openComposer),
        );
      },
    );
  }

  Widget _listBody() {
    return BlocBuilder<PropertiesCubit, PropertiesStates>(
        buildWhen: (PropertiesStates previous, PropertiesStates current) =>
            current is PropertiesBoardState,
        builder: (BuildContext context, PropertiesStates state) {
          final PropertiesCubit cubit = context.read<PropertiesCubit>();
          final PropertiesBoardState? board =
              state is PropertiesBoardState ? state : null;
          final List<Property> rows = _rowsOf(board);
          // Slivers: the header widgets are a fixed handful, and the rows are
          // built lazily by `SliverList.builder` — `ListView(children:)`
          // constructed every loaded tile, each with a `RemoteImage`, on
          // every rebuild, which after four pages was sixty image
          // subscriptions alive at once on a mid-range phone.
          return RefreshIndicator(
            onRefresh: () {
              // A new walk of the board takes a new group of adverts and places them again.
              _ads.reset();
              unawaited(context.read<SponsoredCubit>().loadStrip(reset: true));
              return cubit.loadBoard(reset: true);
            },
            child: CustomScrollView(
              controller: _scroll,
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: <Widget>[
                SliverPadding(
                  padding: EdgeInsets.only(top: 8.h),
                  sliver: SliverToBoxAdapter(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: <Widget>[
                        _offerTabs(cubit),
                        SizedBox(height: 10.h),
                        _searchAndFilters(cubit),
                        _appliedTags(cubit),
                        SizedBox(height: 10.h),
                      ],
                    ),
                  ),
                ),
                if (board == null || board.loading)
                  SliverToBoxAdapter(
                    child: Padding(
                      padding: EdgeInsets.symmetric(vertical: 60.h),
                      child: const Center(child: CircularProgressIndicator()),
                    ),
                  )
                else if (rows.isEmpty)
                  SliverToBoxAdapter(
                    child: _emptyState(cubit, board),
                  )
                else
                  // The adverts: one after every fifth listing, none when there are none to show.
                  BlocBuilder<SponsoredCubit, SponsoredStates>(
                    buildWhen: (SponsoredStates previous, SponsoredStates current) =>
                        current is SponsoredStripState,
                    builder: (BuildContext context, SponsoredStates _) {
                      final SponsoredCubit sponsored = context.read<SponsoredCubit>();
                      final List<SponsoredAd> group = sponsored.visibleStrip;
                      final bool ads = group.isNotEmpty;
                      _ads.follow(rows.first.id, rows.length);
                      return SliverList.builder(
                        itemCount: BoardAdSlots.rows(rows.length, ads: ads) + 1,
                        itemBuilder: (BuildContext ctx, int index) {
                          if (index == BoardAdSlots.rows(rows.length, ads: ads)) {
                            return ListEndFooter(
                              loading: board.loadingMore,
                              completed: board.completed,
                              error: board.error == null
                                  ? null
                                  : 'تعذر تحميل المزيد من العقارات',
                              endLabel: 'لا توجد عقارات أخرى',
                              onLoadMore: () => cubit.loadBoard(more: true),
                              onRetry: () => cubit.loadBoard(more: true),
                            );
                          }
                          final int? at = BoardAdSlots.listingAt(index, ads: ads);
                          if (at == null) {
                            final int slot = BoardAdSlots.slotOf(index);
                            return BoardAdTile(
                              key: ValueKey<String>('board-ad-$slot'),
                              ad: _ads.adFor(slot, group, sponsored),
                              padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 12.h),
                            );
                          }
                          final Property property = rows[at];
                          return PropertyListTile(
                            property: property,
                            onTap: () => openPropertyPage(context, property),
                          );
                        },
                      );
                    },
                  ),
                // The last row can be scrolled clear of «أضف عقارك»: its own height, its margin and the gesture bar's inset, not a share
                // of the screen's height ([floatingButtonRoom]).
                SliverPadding(padding: EdgeInsets.only(bottom: floatingButtonRoom(context))),
              ],
            ),
          );
        },
    );
  }

  // ------------------------------------------------------------------ filters

  /// The board's filters as they stand on the cubit, as one value.
  BoardFilters _filters(PropertiesCubit cubit) => cubit.boardFilters;

  /// The whole set to the cubit in one call: one new walk of the board, not one per field.
  void _apply(PropertiesCubit cubit, BoardFilters next) => cubit.applyBoardFilters(next);

  /// «الفلاتر»: the one drawer (owner, 17 Nov 2026). It edits a draft and pops it whole on
  /// «عرض النتائج»; dismissed, it pops nothing and nothing changes.
  Future<void> _openFilters(PropertiesCubit cubit) async {
    final BoardFilters? picked = await showBoardFiltersSheet(context, initial: _filters(cubit));
    if (picked != null && mounted) _apply(cubit, picked);
  }

  /// للبيع / للإيجار / مطلوب / أخرى. Smaller since 20 Nov (the owner's words on [build]): the row is 28 high, where it
  /// was 36, and each chip holds its label more tightly. A horizontal list gives each chip the row's height.
  Widget _offerTabs(PropertiesCubit cubit) {
    return SizedBox(
      height: 28.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 16.w),
        children: <Widget>[
          for (final PropertyOfferGroup group in PropertyOfferGroup.values)
            Padding(
              padding: EdgeInsets.only(left: 6.w),
              child: ChoiceChip(
                label: Text(group.label, style: TextStyle(fontSize: 11.r)),
                selected: cubit.boardOfferGroup == group,
                selectedColor: AppTheme.tint,
                visualDensity: VisualDensity.compact,
                materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                padding: EdgeInsets.symmetric(horizontal: 6.w),
                labelPadding: EdgeInsets.symmetric(horizontal: 4.w),
                // No ✓: a chip with no avatar keeps a square as wide as its content box for it whatever the ✓'s
                // own size, which made the chosen chip half as wide again. The chosen one is its colour and its
                // bold label, as a tab is.
                showCheckmark: false,
                labelStyle: TextStyle(
                  fontSize: 11.r,
                  fontWeight: cubit.boardOfferGroup == group
                      ? FontWeight.bold
                      : FontWeight.normal,
                  color: cubit.boardOfferGroup == group
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                ),
                onSelected: (_) => cubit.loadBoard(offerGroup: group),
              ),
            ),
        ],
      ),
    );
  }

  /// The search box and, beside it, «الفلاتر» with the count of what narrows or orders the
  /// board, so nothing applied is ever out of sight.
  Widget _searchAndFilters(PropertiesCubit cubit) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Expanded(child: _searchBox()),
          SizedBox(width: 8.w),
          BoardFiltersButton(
            key: const ValueKey<String>('boardFiltersButton'),
            active: _filters(cubit).activeCount,
            onTap: () => _openFilters(cubit),
          ),
        ],
      ),
    );
  }

  /// What is applied, one pill each ([BoardAppliedTags]: the map draws the same row).
  Widget _appliedTags(PropertiesCubit cubit) {
    final BoardFilters filters = _filters(cubit);
    if (filters.tags.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: BoardAppliedTags(
        key: const ValueKey<String>('boardAppliedTags'),
        filters: filters,
        onOpen: () => _openFilters(cubit),
        onApply: (BoardFilters next) => _apply(cubit, next),
        padding: EdgeInsets.symmetric(horizontal: 16.w),
      ),
    );
  }

  Widget _searchBox() {
    return TextField(
      controller: _search,
      onChanged: (String text) => setState(() => _query = text.trim()),
      style: TextStyle(fontSize: 13.r),
      decoration: InputDecoration(
        isDense: true,
        filled: true,
        fillColor: AppTheme.card,
        hintText: 'ابحث بالعنوان أو الحي أو النوع…',
        hintMaxLines: 1,
        hintStyle: TextStyle(fontSize: 12.5.r, color: AppTheme.textFaint, overflow: TextOverflow.ellipsis),
        prefixIcon: Icon(Icons.search, size: 20.r, color: AppTheme.textFaint),
        suffixIcon: _query.isEmpty
            ? null
            : IconButton(
                icon: Icon(Icons.close, size: 18.r),
                onPressed: () {
                  _search.clear();
                  setState(() => _query = '');
                },
              ),
        contentPadding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 11.h),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(14.r),
          borderSide: BorderSide(color: AppTheme.border),
        ),
      ),
    );
  }

  /// An empty board says why: no network, nothing matching what is applied (with the way out),
  /// or nothing in this tab yet.
  Widget _emptyState(PropertiesCubit cubit, PropertiesBoardState board) {
    if (board.hasError) {
      return const PropertiesEmptyState(message: 'تعذر تحميل العقارات، تحقق من الاتصال وحاول مرة أخرى');
    }
    final BoardFilters filters = _filters(cubit);
    if (!filters.narrows && _query.isEmpty) {
      return const PropertiesEmptyState(message: 'لا توجد عقارات في هذا القسم بعد — كن أول من يضيف');
    }
    return Column(
      children: <Widget>[
        const PropertiesEmptyState(message: 'لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'),
        Transform.translate(
          offset: Offset(0, -40.h),
          child: OutlinedButton.icon(
            key: const ValueKey<String>('boardEmptyClear'),
            onPressed: () {
              _search.clear();
              setState(() => _query = '');
              if (filters.narrows) _apply(cubit, filters.cleared().copyWith(sort: filters.sort));
            },
            icon: Icon(Icons.filter_alt_off_outlined, size: 18.r),
            label: Text('مسح الفلاتر والبحث', style: TextStyle(fontSize: 13.r)),
            style: OutlinedButton.styleFrom(
              foregroundColor: AppTheme.accent,
              side: BorderSide(color: AppTheme.accent),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
            ),
          ),
        ),
      ],
    );
  }

  // ----------------------------------------------------------------- compose

  /// Shared with the home feed's opening panel — see [openPropertyComposer].
  /// One sign-in check, in one place, for every «أضف عقارك» in the app.
  void _openComposer() => openPropertyComposer(context);
}
