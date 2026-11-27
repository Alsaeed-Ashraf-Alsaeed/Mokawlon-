// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/arabic_count.dart';
import '../../data/listings/market_filters.dart';
import '../../data/marketplace/listing_schema.dart';
import '../../data/models/listing_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/listings_cubit/listings_states.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/hides_while_scrolling_down.dart';
import '../widgets/list_footer.dart';
import '../widgets/marketplace/listing_card.dart';
import '../widgets/marketplace/market_filters_sheet.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/sponsored/board_ads.dart';
import 'listing_form_page.dart';
import 'listing_page.dart';


/// Free text over the fields a person would actually type from: what it is,
/// what it is called, who made it, and where.
///
/// Client-side because H1 takes no text query, and over the fetched page
/// only — the same honest limit the property board carries. It is not a
/// substitute for the category filter and is not presented as one. Everything
/// else, the brand included since 17 Nov 2026, is the server's to narrow
/// ([MarketFilters]).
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
/// as the primary tabs; then one drawer behind «الفلاتر» (owner, 17 Nov 2026:
/// «do the same for the goods», as the property board's) holding every filter
/// and order the server answers, with a pill on the board for each one applied.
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
  Future<void> readAgain() {
    // The adverts between the listings are read again beside the rows ([SponsoredCubit.loadStrip]).
    unawaited(context.read<SponsoredCubit>().loadStrip(reset: true));
    return context.read<ListingsCubit>().readBoardAgain();
  }

  /// Where the adverts stand among the listings, and which one each slot was given.
  final BoardAdSlots _ads = BoardAdSlots();

  final ScrollController _scroll = ScrollController();
  final TextEditingController _search = TextEditingController();

  /// The free text, trimmed: the one narrowing done on the page in hand.
  String _query = '';

  @override
  void initState() {
    super.initState();
    final ListingsCubit cubit = context.read<ListingsCubit>();
    cubit.loadBoard();
    // Opened again while the cubit still holds the board (its five minutes): the rows held are drawn at once and read
    // again behind them, as a return reads them (the owner: «update any page you navigate to it»). A first opening,
    // or one past the five minutes, is reading already, and this reads nothing.
    cubit.readBoardAgain();
    // The group of adverts the board takes turns from: one read, kept five minutes.
    unawaited(context.read<SponsoredCubit>().loadStrip());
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
      floatingActionButton: _addButton(),
      body: SafeArea(bottom: false, child: _listBody()),
    );
  }

  /// The rows the list draws: the board's, narrowed by the search box.
  List<Listing> _rowsOf(ListingsBoardState? board) =>
      (board?.listings ?? const <Listing>[]).where((Listing l) => _matchesQuery(l, _query)).toList();

  /// «أضف عرضك» out of the way while the list scrolls DOWN, back when it scrolls up or ends (pathwalk item 51, the owner on 27 Nov 2026:
  /// «51-fix it»: it sat over a card's bottom row mid-scroll, as «عقاراتي»'s did before 25 Nov). The room under the last row is its own
  /// ([floatingButtonRoom]). With no list under it (the spinner, an empty board) it shows; a filter or a search shows it again.
  Widget _addButton() {
    return BlocBuilder<ListingsCubit, ListingsStates>(
      buildWhen: (ListingsStates previous, ListingsStates current) => current is ListingsBoardState,
      builder: (BuildContext context, ListingsStates state) {
        final ListingsCubit cubit = context.read<ListingsCubit>();
        final ListingsBoardState? board = state is ListingsBoardState ? state : null;
        final bool noList = board == null || board.loading || _rowsOf(board).isEmpty;
        return HidesWhileScrollingDown(
          key: const ValueKey<String>('marketAddButton'),
          controller: _scroll,
          // [forceShown] is the F39 parity of «عقاراتي» and not what shows the button here today: this board's spinner and empty state are
          // slivers inside the SAME scroll view, so every emission of the board rebuilds this wrapper and its look at where the list stands
          // finds the short page at an edge and shows the button, one frame later. It is the guard for an empty or loading state that is ever
          // drawn OUTSIDE the scroll view, as «عروضي في السوق»'s and «عقاراتي»'s are (there it is what shows the button).
          forceShown: noList,
          resetToken: (_filters(cubit), _query),
          child: FloatingActionButton.extended(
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
        );
      },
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
        final List<Listing> rows = _rowsOf(board);
        // Slivers, so the rows are built lazily. `ListView(children:)`
        // constructs every loaded tile — each with a `RemoteImage` — on every
        // rebuild, which after four pages is sixty image subscriptions alive
        // at once on a mid-range phone.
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
                      SizedBox(height: 8.h),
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
                SliverToBoxAdapter(child: _emptyState(cubit, board))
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
                                : 'تعذر تحميل المزيد من العروض',
                            endLabel: 'لا توجد عروض أخرى',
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
                        final Listing listing = rows[at];
                        return ListingListTile(
                          listing: listing,
                          onTap: () => openListingPage(context, listing),
                        );
                      },
                    );
                  },
                ),
              // The last row can be scrolled clear of «أضف عرضك»: its own height, its margin and the gesture bar's inset, not a share of
              // the screen's height ([floatingButtonRoom]).
              SliverPadding(padding: EdgeInsets.only(bottom: floatingButtonRoom(context))),
            ],
          ),
        );
      },
    );
  }

  // ----------------------------------------------------------------- filters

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

  /// The board's filters as they stand on the cubit, as one value.
  MarketFilters _filters(ListingsCubit cubit) => MarketFilters(
        offerGroup: cubit.boardOfferGroup,
        city: cubit.boardCity,
        district: cubit.boardDistrict,
        category: cubit.boardCategory,
        condition: cubit.boardCondition,
        since: cubit.boardSince,
        sort: cubit.boardSort,
        ranges: cubit.boardRanges,
      );

  /// The whole set to the cubit in one call: one new walk of the board, not one per field.
  void _apply(ListingsCubit cubit, MarketFilters next) {
    cubit.loadBoard(
      offerGroup: next.offerGroup,
      city: next.city,
      district: next.district,
      category: next.category,
      condition: next.condition,
      clearCondition: next.condition == null,
      since: next.since,
      sort: next.sort,
      ranges: next.ranges,
    );
  }

  /// «الفلاتر»: the one drawer (owner, 17 Nov 2026). It edits a draft and pops it whole on
  /// «عرض النتائج»; dismissed, it pops nothing and nothing changes.
  Future<void> _openFilters(ListingsCubit cubit) async {
    final MarketFilters? picked = await showMarketFiltersSheet(context, initial: _filters(cubit));
    if (picked != null && mounted) _apply(cubit, picked);
  }

  /// The search box and, beside it, «الفلاتر» with the count of what narrows or orders the
  /// board, so nothing applied is ever out of sight.
  Widget _searchAndFilters(ListingsCubit cubit) {
    final int active = _filters(cubit).activeCount;
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          Expanded(child: _searchBox()),
          SizedBox(width: 8.w),
          // Said once, as the property board's button (board_filter_bar.dart): the node's own label, its children excluded,
          // and the tap kept on the node.
          Semantics(
            button: true,
            excludeSemantics: true,
            label: active > 0 ? 'الفلاتر، ${activeFiltersCount(active)}' : 'الفلاتر',
            onTap: () => _openFilters(cubit),
            child: InkWell(
              key: const ValueKey<String>('marketFiltersButton'),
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
                        key: const ValueKey<String>('marketFiltersCount'),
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
  Widget _appliedTags(ListingsCubit cubit) {
    final MarketFilters filters = _filters(cubit);
    final List<MarketFilterTag> tags = filters.tags;
    if (tags.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: SizedBox(
        height: 32.h,
        // At most nine pills and a button: built whole, not lazily, so none is ever missing.
        child: SingleChildScrollView(
          key: const ValueKey<String>('marketAppliedTags'),
          scrollDirection: Axis.horizontal,
          padding: EdgeInsets.symmetric(horizontal: 16.w),
          child: Row(children: <Widget>[
            for (final MarketFilterTag tag in tags)
              Padding(
                padding: EdgeInsetsDirectional.only(end: 6.w),
                child: _appliedTag(cubit, tag),
              ),
            if (tags.length > 1)
              TextButton(
                key: const ValueKey<String>('marketTagsClear'),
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

  Widget _appliedTag(ListingsCubit cubit, MarketFilterTag tag) {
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
        hintText: 'ابحث بالاسم أو الماركة أو الصنف…',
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
  Widget _emptyState(ListingsCubit cubit, ListingsBoardState board) {
    if (board.error != null) {
      return const ListingsEmptyState(message: 'تعذر تحميل العروض، تحقق من الاتصال وحاول مرة أخرى');
    }
    final MarketFilters filters = _filters(cubit);
    if (!filters.narrows && _query.isEmpty) {
      return const ListingsEmptyState(message: 'لا توجد عروض في هذا القسم بعد — كن أول من يضيف');
    }
    return Column(
      children: <Widget>[
        const ListingsEmptyState(message: 'لا توجد نتائج مطابقة — جرّب تعديل الفلاتر'),
        Transform.translate(
          offset: Offset(0, -40.h),
          child: OutlinedButton.icon(
            key: const ValueKey<String>('marketEmptyClear'),
            onPressed: () {
              _search.clear();
              setState(() => _query = '');
              // The order is kept: it narrows nothing, and the reader chose it.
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
