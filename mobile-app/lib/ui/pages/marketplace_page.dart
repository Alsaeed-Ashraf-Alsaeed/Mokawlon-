// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/listings/market_ranges.dart';
import '../../data/marketplace/listing_schema.dart';
import '../../data/models/listing_model.dart';
import '../../data/posted_since.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/listings_cubit/listings_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/place_picker.dart';
import '../widgets/list_footer.dart';
import '../widgets/marketplace/listing_card.dart';
import '../widgets/reads_again_when_shown.dart';
import 'listing_form_page.dart';
import 'listing_page.dart';

/// Narrowing applied to the fetched pages rather than the query: the brand and free text.
///
/// The price window, the quantity floor and delivery went to the server under every order
/// ([MarketRanges]), as the site's board sends them. The brand stays here: the site's board has
/// no brand control, and H1 matches a brand exactly where this box has always matched a part of
/// one — which of the two the board keeps is the owner's to say.
class _LocalFilters {
  String brand = '';
  String query = '';

  bool get anyActive => brand.isNotEmpty;

  bool matches(Listing l) {
    if (brand.isNotEmpty && !l.brand.contains(brand)) return false;
    if (query.isNotEmpty && !_matchesQuery(l, query)) return false;
    return true;
  }
}

/// Free text over the fields a person would actually type from: what it is,
/// what it is called, who made it, and where.
///
/// Client-side because H1 takes no text query, and over the fetched page
/// only — the same honest limit the property board carries. It is not a
/// substitute for the category filter and is not presented as one.
bool _matchesQuery(Listing l, String query) {
  final String needle = query.trim();
  if (needle.isEmpty) return true;
  final String hay = <String>[
    l.title,
    l.typeLabel,
    l.brand,
    l.model,
    l.city,
    l.district,
    l.unit,
  ].join(' ');
  return hay.contains(needle);
}

/// سوق المواد والمعدات — the public board.
///
/// Offer-first, like every other board on this platform: بيع / إيجار / مطلوب
/// as the primary tabs, then the category and city narrowing the server query,
/// then everything else applied to the page in hand.
///
/// ## What it replaces
///
/// `goodes_page.dart`, which listed ten-field documents from a collection
/// group under every seller's account, with one image, no category, no
/// condition, no quantity and no review at all. Nothing on this screen is a
/// port of that one.
class MarketplacePage extends StatefulWidget {
  const MarketplacePage({super.key});

  @override
  State<MarketplacePage> createState() => _MarketplacePageState();
}

class _MarketplacePageState extends State<MarketplacePage> with ReadsAgainWhenShown<MarketplacePage> {
  /// Shown again (a page above it closed: a listing, the form) or a push heard while it is on screen: the rows walked
  /// so far, read again quietly and swapped in ([ListingsCubit.readBoardAgain]).
  @override
  Future<void> readAgain() => context.read<ListingsCubit>().readBoardAgain();

  final ScrollController _scroll = ScrollController();
  final TextEditingController _search = TextEditingController();
  final _LocalFilters _filters = _LocalFilters();

  /// Closed by default. Five stacked rows of chips were most of a phone's
  /// first screen, so the board's own listings started below the fold — the
  /// property board learned that and this follows it. The offer tabs and the
  /// search box stay out; everything else lives behind one counted button.
  bool _filtersOpen = false;

  @override
  void initState() {
    super.initState();
    final ListingsCubit cubit = context.read<ListingsCubit>();
    cubit.loadBoard();
    // Opened again while the cubit still holds the board (its five minutes): the rows held are drawn at once and read
    // again behind them, as a return reads them (the owner: «update any page you navigate to it»). A first opening,
    // or one past the five minutes, is reading already, and this reads nothing.
    cubit.readBoardAgain();
    _scroll.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  /// Named and synchronous, never an anonymous closure: an anonymous listener
  /// cannot be removed in `dispose`, and this one fires a billed page fetch.
  void _onScroll() {
    if (!_scroll.hasClients) return;
    final ListingsCubit cubit = context.read<ListingsCubit>();
    final ListingsStates state = cubit.state;
    if (state is ListingsBoardState &&
        (state.loadingMore || state.completed || state.error != null)) {
      return;
    }
    final ScrollPosition position = _scroll.position;
    // One viewport of lookahead, not a fixed pixel count.
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }
    cubit.loadBoard(more: true);
  }

  @override
  Widget build(BuildContext context) {
    // The market is no longer a tab: it is always pushed (home's «الكل», the services page's link) and
    // hides the tab bar, so without a title row only the phone's own back key left it (owner, 8 Nov:
    // every page has a back button).
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'سوق المواد والمعدات'),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'addListing',
        backgroundColor: AppTheme.accent,
        onPressed: _openComposer,
        icon: Icon(Icons.add_box_outlined, size: 20.r, color: Colors.white),
        label: Text(
          'أضف عرضك',
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.white,
            fontWeight: FontWeight.bold,
          ),
        ),
      ),
      body: SafeArea(bottom: false, child: _listBody()),
    );
  }

  Widget _listBody() {
    return BlocBuilder<ListingsCubit, ListingsStates>(
      buildWhen: (ListingsStates previous, ListingsStates current) =>
          current is ListingsBoardState,
      builder: (BuildContext context, ListingsStates state) {
        final ListingsCubit cubit = context.read<ListingsCubit>();
        final ListingsBoardState? board =
            state is ListingsBoardState ? state : null;
        final List<Listing> rows = (board?.listings ?? const <Listing>[])
            .where(_filters.matches)
            .toList();
        // Slivers, so the rows are built lazily. `ListView(children:)`
        // constructs every loaded tile — each with a `RemoteImage` — on every
        // rebuild, which after four pages is sixty image subscriptions alive
        // at once on a mid-range phone.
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
                        _conditionChips(cubit),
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
                  child: ListingsEmptyState(
                    message: board.error != null
                        ? 'تعذر تحميل العروض، تحقق من الاتصال وحاول مرة أخرى'
                        : (_filters.anyActive ||
                                cubit.boardRanges.any ||
                                _filters.query.isNotEmpty ||
                                cubit.boardCategory.isNotEmpty ||
                                cubit.boardCity.isNotEmpty
                            ? 'لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'
                            : 'لا توجد عروض في هذا القسم بعد — كن أول من يضيف'),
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
                            : 'تعذر تحميل المزيد من العروض',
                        endLabel: 'لا توجد عروض أخرى',
                        onLoadMore: () => cubit.loadBoard(more: true),
                        onRetry: () => cubit.loadBoard(more: true),
                      );
                    }
                    final Listing listing = rows[index];
                    return ListingListTile(
                      listing: listing,
                      onTap: () => openListingPage(context, listing),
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

  // ----------------------------------------------------------------- filters

  /// The offer group is a TAB, not a filter — it is always in the query, and
  /// that is what holds this collection at fifteen composite indexes rather
  /// than forty-five.
  Widget _offerTabs(ListingsCubit cubit) {
    return SizedBox(
      height: 36.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 16.w),
        children: <Widget>[
          for (final ListingOfferGroup group in ListingOfferGroup.values)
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

  /// The one always-visible filter control: a toggle carrying the count of
  /// what is narrowing the board, so a closed panel can never hide a filter
  /// silently.
  Widget _filterBar(ListingsCubit cubit) {
    int active = 0;
    if (cubit.boardCity.isNotEmpty) active++;
    if (cubit.boardCategory.isNotEmpty) active++;
    if (cubit.boardCondition != null) active++;
    if (cubit.boardSince != kAnyTime) active++;
    if (cubit.boardSort != ListingSort.newest) active++;
    if (cubit.boardRanges.any || _filters.anyActive) active++;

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
                      color:
                          active > 0 ? AppTheme.accent : AppTheme.textSecondary,
                    ),
                  ),
                  if (active > 0) ...<Widget>[
                    SizedBox(width: 5.w),
                    Container(
                      padding:
                          EdgeInsets.symmetric(horizontal: 5.w, vertical: 1.h),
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

  Widget _filterRow(ListingsCubit cubit) {
    // The حي wins the chip when there is one: it is the rung the reader is
    // checking, and «الرياض» on a board narrowed to النرجس understates the
    // filter it represents.
    final String cityLabel = cubit.boardCity.isEmpty
        ? 'كل المناطق'
        : cubit.boardDistrict.isEmpty
            ? cubit.boardCity
            : '${cubit.boardDistrict} — ${cubit.boardCity}';
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Expanded(
            child: _filterChip(Icons.place_outlined, cityLabel, () async {
              // المنطقة ← المدينة ← الحي. A listing DOES carry a حي and writes
              // it into `placeTags`, so the third rung is real here — unlike
              // the contractor directory or the projects board, whose
              // documents store a city and nothing finer.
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
            }),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: _filterChip(
              Icons.category_outlined,
              _categoryLabel(cubit.boardCategory),
              () => _pickCategory(cubit),
            ),
          ),
          SizedBox(width: 8.w),
          _filterChip(
            Icons.tune,
            _filters.anyActive || cubit.boardRanges.any ? 'المزيد ✓' : 'المزيد',
            () => _openMore(cubit),
          ),
        ],
      ),
    );
  }

  /// The condition, as its own strip. The first question any buyer asks, and
  /// the one the old marketplace had no answer for at all.
  Widget _conditionChips(ListingsCubit cubit) {
    return SizedBox(
      height: 34.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: 16.w),
        children: <Widget>[
          Padding(
            padding: EdgeInsets.only(left: 8.w),
            child: ChoiceChip(
              label: Text('كل الحالات', style: TextStyle(fontSize: 11.r)),
              selected: cubit.boardCondition == null,
              selectedColor: AppTheme.tint,
              onSelected: (_) => cubit.loadBoard(clearCondition: true),
            ),
          ),
          for (final ListingCondition c in ListingCondition.values)
            if (c != ListingCondition.unstated)
              Padding(
                padding: EdgeInsets.only(left: 8.w),
                child: ChoiceChip(
                  label: Text(c.label, style: TextStyle(fontSize: 11.r)),
                  selected: cubit.boardCondition == c,
                  selectedColor: AppTheme.tint,
                  labelStyle: TextStyle(
                    fontSize: 11.r,
                    fontWeight: cubit.boardCondition == c
                        ? FontWeight.bold
                        : FontWeight.normal,
                    color: cubit.boardCondition == c
                        ? AppTheme.accent
                        : AppTheme.textSecondary,
                  ),
                  onSelected: (_) => cubit.loadBoard(condition: c),
                ),
              ),
        ],
      ),
    );
  }

  /// The "posted within" window. This one narrows the SERVER query (H1's
  /// `postedAfter`) under every order, as the site's `SinceSelect` and the
  /// property board's chips do. It used to stand down under a price sort — the
  /// shape Firestore forced, with one range field the order owned.
  Widget _sinceChips(ListingsCubit cubit) {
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

  Widget _sortChips(ListingsCubit cubit) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Icon(Icons.swap_vert_rounded, size: 16.r, color: AppTheme.textFaint),
          SizedBox(width: 6.w),
          for (final ListingSort sort in ListingSort.values)
            Padding(
              padding: EdgeInsetsDirectional.only(end: 6.w),
              child: ChoiceChip(
                label: Text(kListingSortLabel[sort]!,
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

  static String _categoryLabel(String filter) {
    if (filter.isEmpty) return 'كل الأصناف';
    final ListingTypeSpec? type = kListingTypes[filter];
    if (type != null) return type.label;
    for (final ListingGroup group in ListingGroup.values) {
      if (group.name == filter) return group.label;
    }
    return 'كل الأصناف';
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

  /// Family → group → type, three levels, because a hundred-odd types in one
  /// flat wrap is not a picker anybody reads.
  Future<void> _pickCategory(ListingsCubit cubit) async {
    final String? picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) => DraggableScrollableSheet(
        initialChildSize: .8,
        maxChildSize: .95,
        minChildSize: .5,
        expand: false,
        builder: (BuildContext ctx2, ScrollController controller) => ListView(
          controller: controller,
          padding: EdgeInsets.all(16.r),
          children: <Widget>[
            Text(
              'الصنف',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold),
            ),
            SizedBox(height: 12.h),
            ChoiceChip(
              label: Text('كل الأصناف', style: TextStyle(fontSize: 12.r)),
              selected: cubit.boardCategory.isEmpty,
              selectedColor: AppTheme.tint,
              onSelected: (_) => Navigator.of(ctx2).pop(''),
            ),
            SizedBox(height: 14.h),
            for (final ListingFamily family in ListingFamily.values) ...<Widget>[
              Text(
                family.label,
                textAlign: TextAlign.start,
                style: TextStyle(
                  fontSize: 13.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent,
                ),
              ),
              SizedBox(height: 8.h),
              for (final ListingGroup group
                  in groupsInFamily(family)) ...<Widget>[
                // The group itself is selectable: it expands to its leaf keys
                // in the query, so «الأسمنت والروابط» is one tap rather than
                // six.
                Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: <Widget>[
                    ChoiceChip(
                      label: Text(group.label,
                          style: TextStyle(
                              fontSize: 12.r, fontWeight: FontWeight.bold)),
                      selected: cubit.boardCategory == group.name,
                      selectedColor: AppTheme.tint,
                      onSelected: (_) => Navigator.of(ctx2).pop(group.name),
                    ),
                    for (final ListingTypeSpec type in typesInGroup(group))
                      ChoiceChip(
                        label: Text(type.label,
                            style: TextStyle(fontSize: 11.5.r)),
                        selected: cubit.boardCategory == type.key,
                        selectedColor: AppTheme.tint,
                        onSelected: (_) => Navigator.of(ctx2).pop(type.key),
                      ),
                  ],
                ),
                SizedBox(height: 12.h),
              ],
            ],
          ],
        ),
      ),
    );
    if (picked != null) cubit.loadBoard(category: picked);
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
          hintText: 'ابحث بالاسم أو الماركة أو الصنف…',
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

  Future<void> _openMore(ListingsCubit cubit) async {
    final _MorePick? picked = await showModalBottomSheet<_MorePick>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) => _MoreSheet(initial: cubit.boardRanges, brand: _filters.brand),
    );
    if (picked == null || !mounted) return;
    setState(() => _filters.brand = picked.brand);
    cubit.loadBoard(ranges: picked.ranges);
  }

  // ----------------------------------------------------------------- compose

  void _openComposer() {
    final ListingsCubit listings = context.read<ListingsCubit>();
    if (listings.phone.isEmpty) {
      showAlertToast('سجّل الدخول لنشر عرض في السوق', context);
      return;
    }
    final UsersCubit users = context.read<UsersCubit>();
    final user = users.currentUserModel;
    if (user == null) {
      showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: ListingFormPage(user: user),
        ),
      ),
    );
  }
}

/// What «تطبيق» or «مسح الكل» handed back: the set the server answers, and the brand this page
/// narrows by.
class _MorePick {
  const _MorePick(this.ranges, this.brand);

  final MarketRanges ranges;
  final String brand;
}

/// The «المزيد» sheet. Its fields live in its own state, so they are disposed when the sheet is,
/// after its closing animation has drawn them for the last time — never by the page the moment
/// the sheet's future completes, while they are still on screen.
class _MoreSheet extends StatefulWidget {
  const _MoreSheet({required this.initial, required this.brand});

  final MarketRanges initial;
  final String brand;

  @override
  State<_MoreSheet> createState() => _MoreSheetState();
}

class _MoreSheetState extends State<_MoreSheet> {
  late final TextEditingController _priceMin = TextEditingController(text: widget.initial.priceMin?.toString() ?? '');
  late final TextEditingController _priceMax = TextEditingController(text: widget.initial.priceMax?.toString() ?? '');
  late final TextEditingController _qty = TextEditingController(text: widget.initial.qtyMin?.toString() ?? '');
  late final TextEditingController _brand = TextEditingController(text: widget.brand);
  late bool _deliveryOnly = widget.initial.deliveryOnly;

  @override
  void dispose() {
    for (final TextEditingController c in <TextEditingController>[_priceMin, _priceMax, _qty, _brand]) {
      c.dispose();
    }
    super.dispose();
  }

  Widget _numberField(TextEditingController controller, String hint) {
    return TextField(
      controller: controller,
      keyboardType: TextInputType.number,
      textDirection: TextDirection.ltr,
      textAlign: TextAlign.left,
      style: TextStyle(fontSize: 13.r),
      decoration: InputDecoration(
        isDense: true,
        hintText: hint,
        contentPadding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16.w,
        right: 16.w,
        top: 16.h,
        bottom: MediaQuery.viewInsetsOf(context).bottom + 16.h,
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
          Text('السعر (ريال)', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          SizedBox(height: 6.h),
          Row(children: <Widget>[
            Expanded(child: _numberField(_priceMin, 'من')),
            SizedBox(width: 8.w),
            Expanded(child: _numberField(_priceMax, 'إلى')),
          ]),
          SizedBox(height: 12.h),
          Text('الكمية المتوفرة على الأقل', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          SizedBox(height: 6.h),
          _numberField(_qty, 'مثال: 50'),
          SizedBox(height: 12.h),
          Text('الماركة', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          SizedBox(height: 6.h),
          TextField(
            controller: _brand,
            style: TextStyle(fontSize: 13.r),
            decoration: InputDecoration(
              isDense: true,
              hintText: 'مثال: كاتربيلر',
              contentPadding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
              border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
            ),
          ),
          SizedBox(height: 4.h),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            value: _deliveryOnly,
            activeThumbColor: AppTheme.accent,
            title: Text('التوصيل متوفر فقط', style: TextStyle(fontSize: 12.5.r)),
            onChanged: (bool v) => setState(() => _deliveryOnly = v),
          ),
          SizedBox(height: 8.h),
          Row(children: <Widget>[
            Expanded(
              child: OutlinedButton(
                onPressed: () => Navigator.of(context).pop(const _MorePick(MarketRanges.none, '')),
                child: Text('مسح الكل', style: TextStyle(fontSize: 13.r)),
              ),
            ),
            SizedBox(width: 10.w),
            Expanded(
              flex: 2,
              child: ElevatedButton(
                onPressed: () => Navigator.of(context).pop(_MorePick(
                  MarketRanges.typed(
                    priceMin: _priceMin.text,
                    priceMax: _priceMax.text,
                    qtyMin: _qty.text,
                    deliveryOnly: _deliveryOnly,
                  ),
                  _brand.text.trim(),
                )),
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
    );
  }
}
