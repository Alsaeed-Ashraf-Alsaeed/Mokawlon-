// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/property_model.dart';
import '../../data/properties/board_filters.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../styles/app_theme.dart';
import '../widgets/properties/board_filters_sheet.dart';
import '../widgets/list_footer.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import '../widgets/reads_again_when_shown.dart';
import 'properties_map_page.dart';

/// The public board: every live listing, offer-first like every Saudi
/// property surface — للبيع / للإيجار / مطلوب / أخرى as the primary tabs, then one drawer behind
/// «الفلاتر» ([showBoardFiltersSheet]) for the offer, place, type, time, order and ranges, all
/// narrowing the server query, and a pill for each one applied; only the search box narrows the
/// pages in hand.
class PropertiesPage extends StatefulWidget {
  const PropertiesPage({super.key, this.pushed = false});

  /// Opened over home (its «الكل»), not as the «عقارات» tab: the tab bar is hidden there, so the
  /// page carries its own title row and back arrow (owner, 8 Nov: every page has a back button).
  final bool pushed;

  @override
  State<PropertiesPage> createState() => _PropertiesPageState();
}

class _PropertiesPageState extends State<PropertiesPage> with ReadsAgainWhenShown<PropertiesPage> {
  /// The tab chosen again, a page above it closed, or a push heard while it is on screen: the rows walked so far are
  /// read again, quietly, and swapped in ([PropertiesCubit.readBoardAgain]).
  @override
  Future<void> readAgain() => context.read<PropertiesCubit>().readBoardAgain();

  final ScrollController _scroll = ScrollController();
  final TextEditingController _search = TextEditingController();
  /// The search box's words. The one narrowing done on the phone, over the pages in hand: the
  /// site's board has no free-text box to match. The six ranges go to the server ([BoardRanges]).
  String _query = '';

  @override
  void initState() {
    super.initState();
    context.read<PropertiesCubit>().loadBoard();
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
    // No app bar as the tab; one only when [PropertiesPage.pushed] (no tab bar there to leave by).
    //
    // As the tab it said «العقارات» over a tab already labelled عقارات in the bottom
    // bar, and cost a title row plus its padding — most of a phone's first
    // screen went to chrome, the filters and a repeated word before a single
    // listing. The view switch sits at the very top instead, under the status
    // bar, which is the one control on this screen that is not a filter.
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: widget.pushed ? AppTheme.appBar(context, 'عقارات') : null,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'addProperty',
        backgroundColor: AppTheme.accent,
        onPressed: _openComposer,
        icon: Icon(Icons.add_home_work_outlined, size: 20.r, color: Colors.white),
        label: Text(
          'أضف عقارك',
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: SafeArea(
        bottom: false,
        child: Column(
          children: <Widget>[
            _viewSwitch(),
            Expanded(child: _mapView ? _mapBody() : _listBody()),
          ],
        ),
      ),
    );
  }

  /// The choice between the two views, stated rather than hidden.
  ///
  /// The map used to be an `Icons.map_outlined` in the app bar that pushed a
  /// page. Nobody found it, and a map of every listing in the Kingdom is not a
  /// detail view of the board — it is the other half of it. Two labelled
  /// segments, list first.
  Widget _viewSwitch() {
    // A device whose GPU cannot run the map renderer gets no switch at all,
    // rather than a switch with a dead half. The board is then simply the
    // board, which is what it was before the map existed.
    if (!MapsConfig.canRenderMaps) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.fromLTRB(12.w, 6.h, 12.w, 2.h),
      child: Row(
        children: <Widget>[
          Expanded(child: _switchPill()),
          if (_mapView)
            IconButton(
              tooltip: 'تحديث',
              visualDensity: VisualDensity.compact,
              icon: Icon(Icons.refresh_rounded, size: 20.r),
              color: AppTheme.accent,
              onPressed: () =>
                  context.read<PropertiesCubit>().loadPins(reset: true),
            ),
        ],
      ),
    );
  }

  Widget _switchPill() {
    return Container(
        padding: EdgeInsets.all(3.r),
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
                onTap: () => setState(() => _mapView = false),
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
          padding: EdgeInsets.symmetric(vertical: 9.h),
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
                size: 17.r,
                color: selected ? AppTheme.accent : AppTheme.textFaint,
              ),
              SizedBox(width: 6.w),
              Text(
                label,
                style: TextStyle(
                  fontSize: 13.r,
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

  /// The map, sharing this route's cubit and opening on the offer tab the
  /// reader is already on.
  Widget _mapBody() {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    return PropertiesMapPage(
      key: const ValueKey<String>('properties-map-view'),
      embedded: true,
      offerGroup: cubit.boardOfferGroup,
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
          final List<Property> rows = (board?.properties ?? const <Property>[])
              .where((Property p) => _query.isEmpty || p.matchesQuery(_query))
              .toList();
          // Slivers: the header widgets are a fixed handful, and the rows are
          // built lazily by `SliverList.builder` — `ListView(children:)`
          // constructed every loaded tile, each with a `RemoteImage`, on
          // every rebuild, which after four pages was sixty image
          // subscriptions alive at once on a mid-range phone.
          return RefreshIndicator(
            onRefresh: () => cubit.loadBoard(reset: true),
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
                  SliverList.builder(
                    itemCount: rows.length + 1,
                    itemBuilder: (BuildContext ctx, int index) {
                      if (index == rows.length) {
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
                      final Property property = rows[index];
                      return PropertyListTile(
                        property: property,
                        onTap: () => openPropertyPage(context, property),
                      );
                    },
                  ),
                SliverPadding(padding: EdgeInsets.only(bottom: 90.h)),
              ],
            ),
          );
        },
    );
  }

  // ------------------------------------------------------------------ filters

  /// The board's filters as they stand on the cubit, as one value.
  BoardFilters _filters(PropertiesCubit cubit) => BoardFilters(
        offerGroup: cubit.boardOfferGroup,
        city: cubit.boardCity,
        district: cubit.boardDistrict,
        typeFilter: cubit.boardTypeFilter,
        since: cubit.boardSince,
        sort: cubit.boardSort,
        ranges: cubit.boardRanges,
      );

  /// The whole set to the cubit in one call: one new walk of the board, not one per field.
  void _apply(PropertiesCubit cubit, BoardFilters next) {
    cubit.loadBoard(
      offerGroup: next.offerGroup,
      city: next.city,
      district: next.district,
      typeFilter: next.typeFilter,
      since: next.since,
      sort: next.sort,
      ranges: next.ranges,
    );
  }

  /// «الفلاتر»: the one drawer (owner, 17 Nov 2026). It edits a draft and pops it whole on
  /// «عرض النتائج»; dismissed, it pops nothing and nothing changes.
  Future<void> _openFilters(PropertiesCubit cubit) async {
    final BoardFilters? picked = await showBoardFiltersSheet(context, initial: _filters(cubit));
    if (picked != null && mounted) _apply(cubit, picked);
  }

  Widget _offerTabs(PropertiesCubit cubit) {
    return SizedBox(
      height: 36.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 16.w),
        children: <Widget>[
          for (final PropertyOfferGroup group in PropertyOfferGroup.values)
            Padding(
              padding: EdgeInsets.only(left: 8.w),
              child: ChoiceChip(
                label: Text(group.label, style: TextStyle(fontSize: 12.r)),
                selected: cubit.boardOfferGroup == group,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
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
    final int active = _filters(cubit).activeCount;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Expanded(child: _searchBox()),
          SizedBox(width: 8.w),
          Semantics(
            button: true,
            label: active > 0 ? 'الفلاتر، $active مفعّلة' : null,
            child: InkWell(
              key: const ValueKey<String>('boardFiltersButton'),
              onTap: () => _openFilters(cubit),
              borderRadius: BorderRadius.circular(14.r),
              child: Container(
                height: 42.h,
                padding: EdgeInsets.symmetric(horizontal: 12.w),
                decoration: BoxDecoration(
                  color: active > 0 ? AppTheme.tint : AppTheme.card,
                  borderRadius: BorderRadius.circular(14.r),
                  border: Border.all(color: active > 0 ? AppTheme.accent : AppTheme.border),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(Icons.tune_rounded, size: 18.r, color: AppTheme.accent),
                    SizedBox(width: 5.w),
                    Text(
                      'الفلاتر',
                      style: TextStyle(
                        fontSize: 12.5.r,
                        fontWeight: FontWeight.bold,
                        color: active > 0 ? AppTheme.accent : AppTheme.textSecondary,
                      ),
                    ),
                    if (active > 0) ...<Widget>[
                      SizedBox(width: 5.w),
                      Container(
                        padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
                        decoration: BoxDecoration(
                          color: AppTheme.accent,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '$active',
                          style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// What is applied, one pill each: a tap on the pill opens the drawer, its «×» lifts that one
  /// filter alone. «مسح الكل» ends the row once two or more are applied.
  Widget _appliedTags(PropertiesCubit cubit) {
    final BoardFilters filters = _filters(cubit);
    final List<BoardFilterTag> tags = filters.tags;
    if (tags.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: SizedBox(
        height: 32.h,
        // At most eight pills and a button: built whole, not lazily, so none is ever missing.
        child: SingleChildScrollView(
          key: const ValueKey<String>('boardAppliedTags'),
          scrollDirection: Axis.horizontal,
          padding: EdgeInsets.symmetric(horizontal: 16.w),
          child: Row(children: <Widget>[
            for (final BoardFilterTag tag in tags)
              Padding(
                padding: EdgeInsetsDirectional.only(end: 6.w),
                child: _appliedTag(cubit, tag),
              ),
            if (tags.length > 1)
              TextButton(
                onPressed: () => _apply(cubit, filters.cleared()),
                style: TextButton.styleFrom(
                  padding: EdgeInsets.symmetric(horizontal: 8.w),
                  minimumSize: Size(0, 32.h),
                ),
                child: Text(
                  'مسح الكل',
                  style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                ),
              ),
          ]),
        ),
      ),
    );
  }

  Widget _appliedTag(PropertiesCubit cubit, BoardFilterTag tag) {
    return Container(
      key: ValueKey<String>('applied-${tag.id}'),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: .55),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: AppTheme.accent.withValues(alpha: .5)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          InkWell(
            onTap: () => _openFilters(cubit),
            borderRadius: BorderRadius.circular(999),
            child: Padding(
              padding: EdgeInsetsDirectional.fromSTEB(12.w, 6.h, 4.w, 6.h),
              child: Text(
                tag.label,
                style: TextStyle(fontSize: 11.5.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
              ),
            ),
          ),
          InkWell(
            key: ValueKey<String>('remove-${tag.id}'),
            onTap: () => _apply(cubit, tag.without),
            borderRadius: BorderRadius.circular(999),
            child: Padding(
              padding: EdgeInsetsDirectional.fromSTEB(2.w, 4.h, 8.w, 4.h),
              child: Icon(Icons.close_rounded, size: 15.r, color: AppTheme.accent),
            ),
          ),
        ],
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
