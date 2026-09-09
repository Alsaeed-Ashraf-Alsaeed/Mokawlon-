// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/place_picker.dart';
import 'package:real_state/ui/widgets/good_card.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/widgets/home/animations.dart';

import '../../data.dart';
import '../../shared.dart';
import 'full_good_page.dart';
import '../../data/posted_since.dart';

class GoodsPage extends StatefulWidget {
  const GoodsPage({
    Key? key,
  }) : super(key: key);

  @override
  State<GoodsPage> createState() => _GoodsPageState();
}

class _GoodsPageState extends State<GoodsPage> {
  List<GoodModel> goods2 = [];

  /// How the loaded listings are ordered.
  ///
  /// Client-side over the pages already fetched, for the same reason every
  /// other sort in this app is: `price` is stored as free text (production
  /// documents hold "قابل للتفاوض" as well as numbers), so Firestore cannot
  /// order on it at all — and re-storing it numerically would reject listings
  /// whose sellers wrote words.
  GoodSort _sort = GoodSort.newest;

  final TextEditingController _searchController = TextEditingController();
  String _query = '';

  List<GoodModel> allLargeEquipment = [];

  /// The active city filter; `null` means كل المناطق.
  String? dropDownValue;
  ScrollController scrollController = ScrollController();
  bool? wasLargeEquipments;

  late UsersCubit usersCubit;
  bool wasPaginating = false;
  bool wasLocationFiltering = false;
  bool wasLargeEquipmentFiltering = false;

  /// Mirrors the last state so the listener stops re-requesting once the list
  /// is exhausted or has failed.
  bool _completed = false;
  bool _hasError = false;

  /// Fewest rows the list settles for while more pages exist. The search box
  /// filters *loaded* pages, so a fetched page can shrink to one or two
  /// matches on screen; while the visible list is shorter than this and the
  /// server has more, the page keeps fetching on its own.
  static const int _minVisibleRows = 7;

  /// Auto-fetches spent on the current shortfall, capped so a search with no
  /// match anywhere cannot walk the whole collection unattended. The footer's
  /// "عرض المزيد" re-arms it.
  int _autoFillRounds = 0;
  static const int _maxAutoFillRounds = 3;

  /// Fetches another page after this frame when the filtered list is starving.
  /// Deferred to a post-frame callback because it is called from `build`.
  void _autoFillIfStarved(int visibleCount) {
    if (visibleCount >= _minVisibleRows) {
      _autoFillRounds = 0;
      return;
    }
    if (wasPaginating || _completed || _hasError) return;
    if (_autoFillRounds >= _maxAutoFillRounds) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || wasPaginating || _completed || _hasError) return;
      if (_autoFillRounds >= _maxAutoFillRounds) return;
      _autoFillRounds++;
      _loadMore();
    });
  }

  /// The listener must stay synchronous and must be a named method.
  ///
  /// It used to be an anonymous `async` closure, which meant (a) it could never
  /// be removed, and (b) it resumed after the controller was disposed and then
  /// touched `.position`, which throws.
  void _onScroll() {
    if (wasPaginating || _completed || _hasError) return;
    if (!scrollController.hasClients) return;

    final ScrollPosition position = scrollController.position;
    // One viewport of lookahead. The old flat `maxScrollExtent - 700.h` on an
    // eagerly-built SingleChildScrollView pre-bought pages the user never
    // scrolled to — 15 billed reads each.
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }

    _loadMore();
  }

  /// The "posted within" window this board is narrowed to.
  PostedSince _since = kAnyTime;

  Future<void> _loadMore({bool reset = false}) async {
    if (wasPaginating) return;
    wasPaginating = true;
    try {
      await usersCubit.paginateAllGoods(
        wasLargeEquipment: wasLargeEquipments,
        location: dropDownValue,
        since: _since,
        reset: reset,
      );
    } finally {
      wasPaginating = false;
    }
  }

  @override
  void initState() {
    scrollController.addListener(_onScroll);
    usersCubit = BlocProvider.of<UsersCubit>(context);
    usersCubit.emitWorkerGoodsStates();
    super.initState();
  }

  @override
  void dispose() {
    // This State had no `dispose()` at all: the controller and its listener
    // leaked the whole State (and its UsersCubit reference) on every push/pop.
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        // Pushed as a route with no app bar of its own, so nothing above
        // this was keeping the title out from under the status bar.
        child: BlocBuilder<UsersCubit, UserStates>(builder: (context, states) {
          if (states is UserGoodsStates) {
            goods2 = (states).goods;
            _completed = states.completed;
            _hasError = states.error != null;
            _autoFillIfStarved(_sorted.length);
            return Container(
              height: 800.h,
              width: 400.w,
              color: Colors.white,
              child: Column(
                children: [
                  // A plain title on white, in place of the dark textured
                  // banner with a heavy drop shadow.
                  Padding(
                    padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 6.h),
                    // Accent bar and title lead, slack last — logical order,
                    // so RTL puts the heading on the right. See the `locale:`
                    // note in `main.dart`.
                    child: Row(
                      children: [
                        Container(
                            width: 3.w, height: 18.h, color: AppTheme.accent),
                        SizedBox(width: 8.w),
                        Text('جميع المعروضات', style: AppTheme.sectionTitle),
                        const Spacer(),
                      ],
                    ),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.start,
                    children: [
                      SizedBox(
                        width: 10.w,
                      ),
                      Text(
                        'هل تبحث عن معدات ثقيلة للتأجير ؟',
                        style: MyStyles.textsmall.copyWith(
                            color: Colors.black,
                            fontWeight: FontWeight.bold,
                            fontFamily: '',
                            fontSize: 13.r),
                      ),
                      // The `pi` rotation was how the switch was made to run
                      // the other way under LTR; RTL turns the widget itself
                      // around, so the hand-flip is no longer wanted.
                      SizedBox(
                          height: 30.h,
                          child: Switch(
                              materialTapTargetSize:
                                  MaterialTapTargetSize.shrinkWrap,
                              activeThumbColor: MyStyles.c2,
                              value: wasLargeEquipments ?? false,
                              onChanged: (val) async {
                                wasLargeEquipmentFiltering = true;
                                wasLargeEquipments = val;
                                setState(() {});
                                await usersCubit.paginateAllGoods(
                                  wasLargeEquipment: wasLargeEquipments,
                                  location: dropDownValue,
                                  reset: true,
                                );
                                // The page can be popped during the Firestore
                                // round-trip; setState and .position both throw
                                // on a dead State.
                                if (!mounted) return;
                                wasLargeEquipmentFiltering = false;
                                setState(() {});
                                if (scrollController.hasClients) {
                                  scrollController.animateTo(
                                      scrollController.position.minScrollExtent,
                                      duration:
                                          const Duration(milliseconds: 300),
                                      curve: Curves.easeOut);
                                }
                              }),
                      ),
                      if (wasLargeEquipmentFiltering)
                        SizedBox(
                            height: 20.h,
                            width: 20.w,
                            child: CircularProgressIndicator(
                              color: MyStyles.c2,
                            )),
                    ],
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.start,
                    children: [
                      SizedBox(
                        width: 10.w,
                      ),
                      buildDropdownButtonCities(),
                      SizedBox(
                        width: 10.w,
                      ),
                      if (wasLocationFiltering)
                        SizedBox(
                            height: 20.h,
                            width: 20.w,
                            child: CircularProgressIndicator(
                              color: MyStyles.c2,
                            )),
                    ],
                  ),
                  _searchField(),
                  _sinceBar(),
                  _sortBar(),
                  if (_sorted.isEmpty)
                    AppEmptyState(
                      icon: _query.trim().isEmpty
                          ? Icons.inventory_2_outlined
                          : Icons.search_off,
                      // Names the filter that emptied the list. "لا توجد منتجات"
                      // under an active search is a false statement about the
                      // marketplace.
                      title: _query.trim().isEmpty
                          ? 'لا توجد منتجات'
                          : 'لا توجد نتائج لبحثك',
                      message: _query.trim().isNotEmpty
                          ? 'جرّب كلمة أخرى، أو حمّل المزيد من المنتجات.'
                          : dropDownValue == null
                              ? 'لم يتم العثور على أي منتج معروض حالياً.'
                              : 'لا توجد منتجات في ${dropDownValue!}. جرب كل المناطق.',
                    ),
                  Expanded(
                    // `ListView.builder`, not a Column inside a
                    // SingleChildScrollView: the old form built every loaded
                    // product — and every product image — eagerly, so memory and
                    // layout cost grew with each page fetched and nothing was
                    // ever recycled off-screen.
                    child: ListView.builder(
                      physics: const AlwaysScrollableScrollPhysics(),
                      primary: false,
                      controller: scrollController,
                      padding: EdgeInsets.symmetric(horizontal: 14.w),
                      // One extra row for the end-of-list footer.
                      itemCount: _sorted.length + 1,
                      itemBuilder: (ctx, idx) {
                        if (idx == _sorted.length) {
                          return ListEndFooter(
                            loading: wasPaginating,
                            completed: _completed,
                            error: _hasError
                                ? 'تعذر تحميل المزيد من المنتجات'
                                : null,
                            onRetry: () => _loadMore(),
                            onLoadMore: () {
                              _autoFillRounds = 0;
                              _loadMore();
                            },
                            endLabel: 'لا توجد منتجات أخرى',
                          );
                        }
                        // The outer InkWell is gone: it wrapped a GoodCard that
                        // already opens the same page on tap, so every row had
                        // two competing tap handlers pushing the same route.
                        return EntranceAnimation(
                          index: idx,
                          horizontal: false,
                          child: Stack(
                            children: [
                              Padding(
                                padding: EdgeInsets.only(bottom: 12.h),
                                child: GoodCard(
                                  good: _sorted[idx],
                                  onTap: () => Navigator.of(context).push(
                                    MaterialPageRoute<void>(
                                      builder: (ctx) =>
                                          FullGoodPage(good: _sorted[idx]),
                                    ),
                                  ),
                                ),
                              ),
                              if (!isGuestUser)
                                if (_sorted[idx].phone == usersCubit.phone ||
                                    Moderators.canModerate(userPhone))
                                  Positioned(
                                    top: 5.h,
                                    left: 15.w,
                                    child: InkWell(
                                      onTap: () {
                                        // Pinned NOW, not at the confirm tap:
                                        // while the sheet is open, auto-fill
                                        // pagination can append and the price
                                        // sort can reorder `_sorted`, so
                                        // `_sorted[idx]` at press time can
                                        // resolve to a DIFFERENT listing than
                                        // the one whose ✕ was tapped.
                                        final GoodModel target = _sorted[idx];
                                        showModalBottomSheet(
                                            backgroundColor: Colors.white54
                                                .withValues(alpha: 0),
                                            context: context,
                                            builder: (ctx) => Container(
                                                  clipBehavior: Clip
                                                      .antiAliasWithSaveLayer,
                                                  decoration: BoxDecoration(
                                                      color: Colors.black54,
                                                      borderRadius:
                                                          BorderRadius.only(
                                                        topRight:
                                                            Radius.circular(
                                                                20.r),
                                                        topLeft:
                                                            Radius.circular(
                                                                20.r),
                                                      )),
                                                  height: 170.h +
                                                      MediaQuery.paddingOf(ctx)
                                                          .bottom,
                                                  padding: EdgeInsets.only(
                                                      bottom:
                                                          MediaQuery.paddingOf(
                                                                  ctx)
                                                              .bottom),
                                                  child: Column(
                                                    children: [
                                                      SizedBox(
                                                        height: 40.h,
                                                      ),
                                                      Text(
                                                        'هل تريد مسح السلعة ؟',
                                                        style: MyStyles
                                                            .textsmall
                                                            .copyWith(
                                                                fontFamily: '',
                                                                color: Colors
                                                                    .white),
                                                      ),
                                                      SizedBox(
                                                        height: 20.h,
                                                      ),
                                                      Row(
                                                        mainAxisAlignment:
                                                            MainAxisAlignment
                                                                .center,
                                                        children: [
                                                          ElevatedButton(
                                                              onPressed:
                                                                  () async {
                                                                // The cubit drops
                                                                // the row locally;
                                                                // the paginate
                                                                // that used to
                                                                // follow this was
                                                                // 15 wasted reads.
                                                                final bool ok =
                                                                    await usersCubit
                                                                        .deleteGood(
                                                                  target,
                                                                );
                                                                // Both lifetimes:
                                                                // `mounted` is
                                                                // this State's,
                                                                // which says
                                                                // nothing about
                                                                // whether the
                                                                // element behind
                                                                // `context` is
                                                                // still in the
                                                                // tree after the
                                                                // delete. Popping
                                                                // through a
                                                                // defunct one
                                                                // throws.
                                                                if (!mounted ||
                                                                    !context
                                                                        .mounted) {
                                                                  return;
                                                                }
                                                                Navigator.of(
                                                                        context)
                                                                    .pop();
                                                                if (!ok) {
                                                                  showAlertToast(
                                                                      'تعذر حذف المنتج، حاول مرة أخرى',
                                                                      context);
                                                                }
                                                              },
                                                              style:
                                                                  ElevatedButton
                                                                      .styleFrom(
                                                                backgroundColor:
                                                                    MyStyles.c2,
                                                              ),
                                                              child: Text(
                                                                'نعم',
                                                                style: MyStyles
                                                                    .textsmall
                                                                    .copyWith(
                                                                        color: Colors
                                                                            .white),
                                                              )),
                                                          SizedBox(
                                                            width: 50.w,
                                                          ),
                                                          ElevatedButton(
                                                              style:
                                                                  ElevatedButton
                                                                      .styleFrom(
                                                                backgroundColor:
                                                                    MyStyles.c2,
                                                              ),
                                                              onPressed: () {
                                                                Navigator.of(
                                                                        context)
                                                                    .pop();
                                                              },
                                                              child: Text(
                                                                'لا',
                                                                style: MyStyles
                                                                    .textsmall,
                                                              )),
                                                        ],
                                                      ),
                                                    ],
                                                  ),
                                                ));
                                      },
                                      child: Row(
                                        children: [
                                          Icon(
                                            Icons.close,
                                            size: 25.r,
                                            color: Colors.red,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                            ],
                          ),
                        );
                      },
                    ),
                  ),
                ],
              ),
            );
          } else {
            return Center(
                child: Container(
                    height: 800.h,
                    width: 400.w,
                    color: MyStyles.c1,
                    child: Container(
                        height: 40.h,
                        width: 40.w,
                        constraints: BoxConstraints(
                          maxWidth: 40.w,
                          maxHeight: 40.h,
                        ),
                        child: CircularProgressIndicator(
                          color: MyStyles.c2,
                        ))));
          }
        }),
      ),
    );
  }

  /// The same searchable sheet the workers page uses, in place of a
  /// `DropdownButton` that listed all ~90 regions in one unsearchable menu.
  ///
  /// It also fixes a mismatch: the dropdown's `value` was the raw list entry
  /// including 'الكل', which it then passed to the query as a location, so
  /// selecting it searched for products whose city is literally "الكل" and
  /// returned nothing. Here it clears the filter instead.
  /// The loaded listings, searched and then ordered, sold ones last.
  List<GoodModel> get _sorted => sortGoods(
        _query.trim().isEmpty
            ? goods2
            : goods2.where((GoodModel g) => g.matchesQuery(_query)).toList(),
        _sort,
      );

  /// الأحدث / الأقل سعرًا / الأعلى سعرًا.
  ///
  /// Hidden below two listings: re-ordering a list that cannot change order is
  /// a control the user has to tap to discover does nothing.
  Widget _searchField() {
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 2.h),
      child: TextField(
        controller: _searchController,
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
        onChanged: (String value) => setState(() {
          _query = value;
          // A new needle is a new shortfall; give it its own fetch budget.
          _autoFillRounds = 0;
        }),
        decoration: InputDecoration(
          isDense: true,
          hintText: 'ابحث في المنتجات المحمّلة',
          hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
          prefixIcon: Icon(Icons.search, size: 18.r, color: AppTheme.accent),
          suffixIcon: _query.isEmpty
              ? null
              : IconButton(
                  tooltip: 'مسح البحث',
                  icon:
                      Icon(Icons.close, size: 16.r, color: AppTheme.textFaint),
                  onPressed: () {
                    _searchController.clear();
                    setState(() => _query = '');
                  },
                ),
          filled: true,
          fillColor: Colors.white,
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10.r),
            borderSide: BorderSide(color: AppTheme.border),
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(10.r),
            borderSide: BorderSide(color: AppTheme.border),
          ),
        ),
      ),
    );
  }

  /// The "posted within" windows. Unlike [_sortBar], which reorders what is
  /// already in hand, this narrows the SERVER query — a range on `date`, the
  /// field the board already orders by, so it needs no new index. Mirrors
  /// `SinceSelect` on the site; see `data/posted_since.dart`.
  Widget _sinceBar() {
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 2.h, 14.w, 2.h),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            for (final PostedSince option in kPostedSinceOptions)
              Padding(
                padding: EdgeInsets.only(left: 8.w),
                child: ChoiceChip(
                  label: Text(
                    option.label,
                    style: TextStyle(
                      fontSize: 11.r,
                      color: option == _since ? Colors.white : AppTheme.accent,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  selected: option == _since,
                  showCheckmark: false,
                  backgroundColor: AppTheme.tint,
                  selectedColor: AppTheme.accent,
                  side: BorderSide.none,
                  onSelected: wasPaginating
                      ? null
                      : (_) {
                          if (option == _since) return;
                          setState(() => _since = option);
                          // A new window is a new query: the cubit drops the
                          // list and the cursor together, so this must reset.
                          _loadMore(reset: true);
                        },
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _sortBar() {
    if (goods2.length < 2) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 2.h),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
        child: Row(
          children: [
            for (final GoodSort option in GoodSort.values)
              Padding(
                padding: EdgeInsets.only(left: 8.w),
                child: ChoiceChip(
                  label: Text(
                    option.label,
                    style: TextStyle(
                      fontSize: 11.r,
                      color: option == _sort ? Colors.white : AppTheme.accent,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  selected: option == _sort,
                  showCheckmark: false,
                  backgroundColor: AppTheme.tint,
                  selectedColor: AppTheme.accent,
                  side: BorderSide.none,
                  onSelected: (_) => setState(() => _sort = option),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget buildDropdownButtonCities() {
    final bool isAll = dropDownValue == null;
    return InkWell(
      borderRadius: BorderRadius.circular(12.r),
      onTap: wasLocationFiltering ? null : _pickCity,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
        decoration: BoxDecoration(
          color: isAll ? Colors.grey.shade100 : AppTheme.tint,
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(color: isAll ? AppTheme.border : AppTheme.accent),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          // Pin leads, caret trails — so RTL reads pin, city, caret from the
          // right. Written the other way round back when the app resolved as
          // LTR; see the `locale:` note in `main.dart`.
          children: [
            Icon(Icons.place_outlined, size: 15.r, color: AppTheme.accent),
            SizedBox(width: 4.w),
            Text(
              isAll ? 'كل المناطق' : dropDownValue!,
              style: TextStyle(
                fontSize: 13.r,
                color: AppTheme.accent,
                fontWeight: FontWeight.bold,
              ),
            ),
            SizedBox(width: 4.w),
            Icon(Icons.keyboard_arrow_down, size: 18.r, color: AppTheme.accent),
          ],
        ),
      ),
    );
  }

  /// المنطقة ← المدينة. No third rung: a goods listing under
  /// `users/{phone}/goods` stores a city and no حي.
  Future<void> _pickCity() async {
    final PlaceSelection? picked = await showPlacePicker(
      context,
      selected: PlaceSelection(city: dropDownValue ?? ''),
      includeAll: true,
      districts: false,
    );
    if (picked == null || !mounted) return;

    setState(() {
      dropDownValue = AllCities.placeOrNull(picked.city);
      wasLocationFiltering = true;
      _completed = false;
      _hasError = false;
    });

    await usersCubit.paginateAllGoods(
      reset: true,
      location: dropDownValue,
      wasLargeEquipment: wasLargeEquipments,
    );

    if (!mounted) return;
    setState(() => wasLocationFiltering = false);
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }

  Row bulidItemColumn(
      {required int idx,
      required String text,
      required double? size,
      required IconData icon,
      Color? color}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.start,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: EdgeInsets.zero,
          child: Icon(
            icon,
            size: 17.r,
            color: Colors.grey,
          ),
        ),
        SizedBox(
          width: 5.w,
        ),
        Column(
          children: [
            SizedBox(
              height: 20.h,
              width: 130.w,
              child: Text(
                text,
                style: MyStyles.textsmall.copyWith(
                    fontSize: size ?? 20, color: color ?? Colors.white),
                overflow: TextOverflow.ellipsis,
                textDirection: TextDirection.rtl,
              ),
            ),
            SizedBox(
              height: 3.h,
            ),
          ],
        ),
      ],
    );
  }
}
