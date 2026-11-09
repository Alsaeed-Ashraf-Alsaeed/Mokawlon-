// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/property_model.dart';
import '../../data/properties/maps_config.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../styles/app_theme.dart';
import '../widgets/place_picker.dart';
import '../widgets/list_footer.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import 'properties_map_page.dart';
import '../../data/posted_since.dart';

/// Client-side narrowing over the fetched pages: price, area and rooms
/// ranges, plus free text. These are not sent with the board query, beyond the
/// price window under a price sort (`PropertiesApi`). On Firestore a range
/// filter per facet was what would have multiplied the composite indexes past
/// reason, and the plan kept them on the client deliberately; G1 takes
/// `areaMin`, `areaMax`, `rooms` and `baths` now.
class _LocalFilters {
  num? priceMin, priceMax, areaMin, areaMax;
  int? roomsMin, bathsMin;
  String query = '';

  bool get anyActive =>
      priceMin != null ||
      priceMax != null ||
      areaMin != null ||
      areaMax != null ||
      roomsMin != null ||
      bathsMin != null;

  bool matches(Property p) {
    if (priceMin != null && (p.priceOnRequest || p.price < priceMin!)) {
      return false;
    }
    if (priceMax != null && (p.priceOnRequest || p.price > priceMax!)) {
      return false;
    }
    if (areaMin != null && p.area < areaMin!) return false;
    if (areaMax != null && (p.area <= 0 || p.area > areaMax!)) return false;
    if (roomsMin != null) {
      final dynamic rooms = p.specs['rooms'] ?? p.specs['bedrooms'];
      final num count = rooms is num ? rooms : (num.tryParse('$rooms') ?? 0);
      if (count < roomsMin!) return false;
    }
    // `bathrooms` is a required spec on every residential type, and the site
    // has always filtered on it (`baths` in webapp/src/lib/data/properties.ts).
    // Same comparison as there: a minimum, and a listing that does not carry
    // the field counts as zero rather than passing by default.
    if (bathsMin != null) {
      final dynamic baths = p.specs['bathrooms'];
      final num count = baths is num ? baths : (num.tryParse('$baths') ?? 0);
      if (count < bathsMin!) return false;
    }
    if (query.isNotEmpty && !p.matchesQuery(query)) return false;
    return true;
  }
}

/// The public board: every live listing, offer-first like every Saudi
/// property surface — للبيع / للإيجار / مطلوب / أخرى as the primary tabs,
/// then city and type narrowing the server query, then the local filters.
class PropertiesPage extends StatefulWidget {
  const PropertiesPage({super.key, this.pushed = false});

  /// Opened over home (its «الكل»), not as the «عقارات» tab: the tab bar is hidden there, so the
  /// page carries its own title row and back arrow (owner, 8 Nov: every page has a back button).
  final bool pushed;

  @override
  State<PropertiesPage> createState() => _PropertiesPageState();
}

class _PropertiesPageState extends State<PropertiesPage> {
  final ScrollController _scroll = ScrollController();
  final TextEditingController _search = TextEditingController();
  final _LocalFilters _filters = _LocalFilters();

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

  /// Whether the filter panel is open. Closed by default: five stacked rows of
  /// chips — offer, city/type, since, sort, search — were most of a phone's
  /// first screen, so the board's own listings started below the fold. The
  /// offer tabs and the search box stay out; everything else lives behind one
  /// counted button, the same shape the website's board uses.
  bool _filtersOpen = false;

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
              .where(_filters.matches)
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
                        SizedBox(height: 8.h),
                        _filterBar(cubit),
                        if (_filtersOpen) ...<Widget>[
                          SizedBox(height: 8.h),
                          _filterRow(cubit),
                          SizedBox(height: 8.h),
                          _sinceChips(cubit),
                          SizedBox(height: 8.h),
                          _sortChips(cubit),
                        ],
                        SizedBox(height: 8.h),
                        _searchBox(),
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
                    child: PropertiesEmptyState(
                      message: board.hasError
                          ? 'تعذر تحميل العقارات، تحقق من الاتصال وحاول مرة أخرى'
                          : (_filters.anyActive || _filters.query.isNotEmpty
                              ? 'لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'
                              : 'لا توجد عقارات في هذا القسم بعد — كن أول من يضيف'),
                    ),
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

  /// The order. The two price orders are served by the `…+price` composites;
  /// under them the sheet's price window becomes a server range (see the
  /// apply block in `_openLocalFilters`) and the "posted since" chips stand
  /// down — the shape Firestore forced, with one range field that the order
  /// owned; G1 takes both together.
  Widget _sortChips(PropertiesCubit cubit) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Icon(Icons.swap_vert_rounded, size: 16.r, color: AppTheme.textFaint),
          SizedBox(width: 6.w),
          for (final PropertySort sort in PropertySort.values)
            Padding(
              padding: EdgeInsetsDirectional.only(end: 6.w),
              child: ChoiceChip(
                label: Text(kPropertySortLabel[sort]!,
                    style: TextStyle(fontSize: 12.r)),
                selected: cubit.boardSort == sort,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  fontWeight: cubit.boardSort == sort
                      ? FontWeight.bold
                      : FontWeight.normal,
                  color: cubit.boardSort == sort
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                ),
                onSelected: (_) => cubit.loadBoard(sort: sort),
              ),
            ),
        ],
      ),
    );
  }

  /// The one always-visible filter control: a toggle carrying the count of
  /// what is narrowing the board, so a closed panel can never hide a filter
  /// silently.
  Widget _filterBar(PropertiesCubit cubit) {
    int active = 0;
    if (cubit.boardCity.isNotEmpty) active++;
    if (cubit.boardTypeFilter.isNotEmpty) active++;
    if (cubit.boardSince != kAnyTime) active++;
    if (cubit.boardSort != PropertySort.newest) active++;
    if (_filters.anyActive) active++;

    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          InkWell(
            onTap: () => setState(() => _filtersOpen = !_filtersOpen),
            borderRadius: BorderRadius.circular(999),
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 7.h),
              decoration: BoxDecoration(
                color: active > 0 ? AppTheme.tint : Colors.white,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(
                  color: active > 0 ? AppTheme.accent : AppTheme.border,
                ),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Icon(Icons.tune, size: 15.r, color: AppTheme.accent),
                  SizedBox(width: 5.w),
                  Text(
                    'الفلاتر',
                    style: TextStyle(
                      fontSize: 12.5.r,
                      fontWeight: FontWeight.bold,
                      color: active > 0
                          ? AppTheme.accent
                          : AppTheme.textSecondary,
                    ),
                  ),
                  if (active > 0) ...<Widget>[
                    SizedBox(width: 5.w),
                    Container(
                      padding: EdgeInsets.symmetric(
                          horizontal: 5.w, vertical: 1.h),
                      decoration: BoxDecoration(
                        color: AppTheme.accent,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '$active',
                        style: TextStyle(
                          fontSize: 10.r,
                          fontWeight: FontWeight.bold,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                  SizedBox(width: 3.w),
                  AnimatedRotation(
                    turns: _filtersOpen ? 0.5 : 0,
                    duration: const Duration(milliseconds: 160),
                    child: Icon(Icons.keyboard_arrow_down_rounded,
                        size: 16.r, color: AppTheme.textFaint),
                  ),
                ],
              ),
            ),
          ),
          const Spacer(),
        ],
      ),
    );
  }

  Widget _filterRow(PropertiesCubit cubit) {
    // The حي wins the chip when there is one: it is the rung the reader is
    // checking, and «الرياض» on a board narrowed to النرجس is a chip that
    // understates the filter it represents.
    final String cityLabel = cubit.boardCity.isEmpty
        ? 'كل المناطق'
        : cubit.boardDistrict.isEmpty
            ? cubit.boardCity
            : '${cubit.boardDistrict} — ${cubit.boardCity}';
    final String typeLabel = _typeFilterLabel(cubit.boardTypeFilter);
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Expanded(child: _filterChip(Icons.place_outlined, cityLabel, () async {
            // المنطقة ← المدينة ← الحي, all picked. `includeAll` is what puts
            // the rows that widen back out into the sheet; without them
            // somebody who picked a city is stuck with one.
            final PlaceSelection? picked = await showPlacePicker(
              context,
              selected: PlaceSelection(
                city: cubit.boardCity,
                district: cubit.boardDistrict,
              ),
              includeAll: true,
            );
            if (picked != null) {
              cubit.loadBoard(city: picked.city, district: picked.district);
            }
          })),
          SizedBox(width: 8.w),
          Expanded(
              child: _filterChip(Icons.category_outlined, typeLabel,
                  () => _pickTypeFilter(cubit))),
          SizedBox(width: 8.w),
          _filterChip(
            Icons.tune,
            _filters.anyActive ? 'المزيد ✓' : 'المزيد',
            _openLocalFilters,
          ),
        ],
      ),
    );
  }

  /// The "posted within" window, as its own strip rather than a fourth chip in
  /// the row above — three chips already fill a 400px design, and this is the
  /// one filter whose options are short enough to read at a glance.
  ///
  /// Unlike the local filters below, this narrows the SERVER query: it is a
  /// range on `date`, the field the board already orders by, so it rides the
  /// existing composite indexes and costs no new one. See
  /// `data/posted_since.dart`, and `webapp/src/lib/since.ts` — the site's half
  /// of the same filter, whose windows and labels these are.
  Widget _sinceChips(PropertiesCubit cubit) {
    return SizedBox(
      height: 34.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 16.w),
        children: <Widget>[
          for (final PostedSince option in kPostedSinceOptions)
            Padding(
              padding: EdgeInsets.only(left: 8.w),
              child: ChoiceChip(
                label: Text(option.label, style: TextStyle(fontSize: 11.r)),
                selected: cubit.boardSince == option,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 11.r,
                  fontWeight: cubit.boardSince == option
                      ? FontWeight.bold
                      : FontWeight.normal,
                  color: cubit.boardSince == option
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                ),
                onSelected: (_) => cubit.loadBoard(since: option),
              ),
            ),
        ],
      ),
    );
  }

  static String _typeFilterLabel(String filter) {
    if (filter.isEmpty) return 'كل الأنواع';
    final PropertyTypeSpec? type = kPropertyTypes[filter];
    if (type != null) return type.label;
    for (final PropertyGroup group in PropertyGroup.values) {
      if (group.name == filter) return group.label;
    }
    return 'كل الأنواع';
  }

  Widget _filterChip(IconData icon, String label, VoidCallback onTap) {
    return InkWell(
      borderRadius: BorderRadius.circular(20.r),
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: BorderRadius.circular(20.r),
          border: Border.all(color: AppTheme.border),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(icon, size: 14.r, color: AppTheme.accent),
            SizedBox(width: 4.w),
            Flexible(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 11.5.r, color: AppTheme.textPrimary),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pickTypeFilter(PropertiesCubit cubit) async {
    final String? picked = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: AppTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) => SafeArea(
        child: ListView(
          padding: EdgeInsets.all(16.r),
          children: <Widget>[
            Text(
              'نوع العقار',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
            ),
            SizedBox(height: 12.h),
            Wrap(
              spacing: 8.w,
              runSpacing: 8.h,
              children: <Widget>[
                ChoiceChip(
                  label: Text('الكل', style: TextStyle(fontSize: 12.r)),
                  selected: cubit.boardTypeFilter.isEmpty,
                  onSelected: (_) => Navigator.of(ctx).pop(''),
                ),
                for (final PropertyGroup group in PropertyGroup.values)
                  ChoiceChip(
                    label: Text(group.label, style: TextStyle(fontSize: 12.r)),
                    selected: cubit.boardTypeFilter == group.name,
                    selectedColor: AppTheme.tint,
                    onSelected: (_) => Navigator.of(ctx).pop(group.name),
                  ),
              ],
            ),
            SizedBox(height: 14.h),
            for (final PropertyGroup group in PropertyGroup.values) ...<Widget>[
              Text(
                group.label,
                textAlign: TextAlign.start,
                style: TextStyle(
                  fontSize: 12.5.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.textSecondary,
                ),
              ),
              SizedBox(height: 8.h),
              Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: <Widget>[
                  for (final PropertyTypeSpec type in typesInGroup(group))
                    ChoiceChip(
                      label:
                          Text(type.label, style: TextStyle(fontSize: 11.5.r)),
                      selected: cubit.boardTypeFilter == type.key,
                      selectedColor: AppTheme.tint,
                      onSelected: (_) => Navigator.of(ctx).pop(type.key),
                    ),
                ],
              ),
              SizedBox(height: 12.h),
            ],
          ],
        ),
      ),
    );
    if (picked != null) cubit.loadBoard(typeFilter: picked);
  }

  Widget _searchBox() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: TextField(
        controller: _search,
        onChanged: (String text) =>
            setState(() => _filters.query = text.trim()),
        style: TextStyle(fontSize: 13.r),
        decoration: InputDecoration(
          isDense: true,
          filled: true,
          fillColor: AppTheme.card,
          hintText: 'ابحث بالعنوان أو الحي أو النوع…',
          prefixIcon: Icon(Icons.search, size: 20.r, color: AppTheme.textFaint),
          suffixIcon: _filters.query.isEmpty
              ? null
              : IconButton(
                  icon: Icon(Icons.close, size: 18.r),
                  onPressed: () {
                    _search.clear();
                    setState(() => _filters.query = '');
                  },
                ),
          contentPadding:
              EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14.r),
            borderSide: BorderSide(color: AppTheme.border),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14.r),
            borderSide: BorderSide(color: AppTheme.border),
          ),
        ),
      ),
    );
  }

  Future<void> _openLocalFilters() async {
    final TextEditingController priceMin = TextEditingController(
        text: _filters.priceMin?.toInt().toString() ?? '');
    final TextEditingController priceMax = TextEditingController(
        text: _filters.priceMax?.toInt().toString() ?? '');
    final TextEditingController areaMin = TextEditingController(
        text: _filters.areaMin?.toInt().toString() ?? '');
    final TextEditingController areaMax = TextEditingController(
        text: _filters.areaMax?.toInt().toString() ?? '');
    final TextEditingController rooms = TextEditingController(
        text: _filters.roomsMin?.toString() ?? '');
    final TextEditingController baths = TextEditingController(
        text: _filters.bathsMin?.toString() ?? '');

    Widget numberField(TextEditingController controller, String hint) {
      return TextField(
        controller: controller,
        keyboardType: TextInputType.number,
        textDirection: TextDirection.ltr,
        textAlign: TextAlign.left,
        style: TextStyle(fontSize: 13.r),
        decoration: InputDecoration(
          isDense: true,
          hintText: hint,
          contentPadding:
              EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
          border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
        ),
      );
    }

    final bool? applied = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) => Padding(
        padding: EdgeInsets.only(
          left: 16.w,
          right: 16.w,
          top: 16.h,
          bottom: MediaQuery.viewInsetsOf(ctx).bottom + 16.h,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(
              'الفلاتر',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
            ),
            SizedBox(height: 14.h),
            Text('السعر (ريال)',
                style:
                    TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 6.h),
            Row(children: <Widget>[
              Expanded(child: numberField(priceMin, 'من')),
              SizedBox(width: 8.w),
              Expanded(child: numberField(priceMax, 'إلى')),
            ]),
            SizedBox(height: 12.h),
            Text('المساحة (م²)',
                style:
                    TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 6.h),
            Row(children: <Widget>[
              Expanded(child: numberField(areaMin, 'من')),
              SizedBox(width: 8.w),
              Expanded(child: numberField(areaMax, 'إلى')),
            ]),
            SizedBox(height: 12.h),
            Text('عدد الغرف على الأقل',
                style:
                    TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 6.h),
            numberField(rooms, 'مثال: 3'),
            SizedBox(height: 12.h),
            Text('عدد دورات المياه على الأقل',
                style:
                    TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 6.h),
            numberField(baths, 'مثال: 2'),
            SizedBox(height: 16.h),
            Row(children: <Widget>[
              Expanded(
                child: OutlinedButton(
                  onPressed: () {
                    priceMin.clear();
                    priceMax.clear();
                    areaMin.clear();
                    areaMax.clear();
                    rooms.clear();
                    baths.clear();
                    Navigator.of(ctx).pop(true);
                  },
                  child: Text('مسح الكل', style: TextStyle(fontSize: 13.r)),
                ),
              ),
              SizedBox(width: 10.w),
              Expanded(
                flex: 2,
                child: ElevatedButton(
                  onPressed: () => Navigator.of(ctx).pop(true),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    foregroundColor: Colors.white,
                  ),
                  child: Text('تطبيق', style: TextStyle(fontSize: 13.r)),
                ),
              ),
            ]),
          ],
        ),
      ),
    );
    if (applied == true && mounted) {
      final num? pMin = num.tryParse(priceMin.text.trim());
      final num? pMax = num.tryParse(priceMax.text.trim());
      setState(() {
        _filters.priceMin = pMin;
        _filters.priceMax = pMax;
        _filters.areaMin = num.tryParse(areaMin.text.trim());
        _filters.areaMax = num.tryParse(areaMax.text.trim());
        _filters.roomsMin = int.tryParse(rooms.text.trim());
        _filters.bathsMin = int.tryParse(baths.text.trim());
      });
      // Server-side under a price order, ignored under the date order — the
      // cubit decides; this just hands over what was typed.
      context.read<PropertiesCubit>().loadBoard(
            priceMin: pMin,
            priceMax: pMax,
            clearPrice: pMin == null && pMax == null,
          );
    }
    priceMin.dispose();
    priceMax.dispose();
    areaMin.dispose();
    areaMax.dispose();
    rooms.dispose();
  }

  // ----------------------------------------------------------------- compose

  /// Shared with the home feed's opening panel — see [openPropertyComposer].
  /// One sign-in check, in one place, for every «أضف عقارك» in the app.
  void _openComposer() => openPropertyComposer(context);
}
