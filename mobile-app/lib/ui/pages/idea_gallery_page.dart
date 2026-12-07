// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/models/company_model.dart' show UserModel;
import '../../data/models/idea_model.dart';
import '../../logic/ideas/ideabooks_store.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../main.dart';
import '../../styles/app_theme.dart';
import '../widgets/place_picker.dart';
import '../widgets/empty_state.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/home_style.dart';
import '../widgets/ideas/idea_tile.dart';
import '../widgets/ideas/save_to_ideabook_sheet.dart';
import '../widgets/require_sign_in.dart' show ideabookOwner;
import '../widgets/list_footer.dart';
import '../widgets/reads_again_when_shown.dart';
import 'idea_photo_page.dart';
import 'profile_page.dart' show kMyWorkPath;
import 'ideabooks_page.dart';

/// معرض الأفكار — every photograph of finished work on the platform, in one
/// grid.
///
/// The gap this closes is the largest one the app had. Contractors have always
/// published their past projects, and those photos were reachable only by
/// opening that one contractor's profile — so a customer who does not yet know
/// which contractor they want, which is every customer at the start, never saw
/// any of them. The work was there. Nothing led to it.
///
/// It also runs the discovery loop the other way round from the rest of the
/// app. Everywhere else you pick a trade, then a contractor, then hope. Here
/// you pick a *picture* — the thing a customer can actually judge — and the
/// contractor comes attached to it.
///
/// Available to guests, deliberately. Browsing is the part of this app that
/// works without an account, and a gallery is the best argument it has for
/// making one.
class IdeaGalleryPage extends StatefulWidget {
  const IdeaGalleryPage({super.key, this.initialTrade});

  /// Opens pre-filtered. Set when the gallery is reached from a trade.
  final String? initialTrade;

  @override
  State<IdeaGalleryPage> createState() => _IdeaGalleryPageState();
}

class _IdeaGalleryPageState extends State<IdeaGalleryPage> with ReadsAgainWhenShown<IdeaGalleryPage> {
  final ScrollController _scroll = ScrollController();
  final TextEditingController _search = TextEditingController();

  late final UsersCubit _cubit;

  String _query = '';
  String? _trade;
  String _city = AllCities.cities.first;

  bool _loadingMore = false;

  /// Mirrors the cubit's terminal flags, so the scroll listener stops
  /// re-requesting an exhausted or failed list — a billed read per tick
  /// otherwise. Same guard every paginated screen here carries.
  bool _completed = false;
  bool _hasError = false;

  /// Fewest tiles the grid settles for while more pages exist. The search box
  /// filters *loaded* pages, so a fetch can shrink to one or two matches on
  /// screen; while the visible grid is shorter than this and the server has
  /// more, the page keeps fetching on its own.
  static const int _minVisibleRows = 7;

  /// Auto-fetches spent on the current shortfall, capped so a search with no
  /// match anywhere cannot walk the whole collection unattended. The footer's
  /// "عرض المزيد" re-arms it.
  int _autoFillRounds = 0;
  static const int _maxAutoFillRounds = 3;

  /// Fetches another page after this frame when the filtered grid is starving.
  /// Deferred to a post-frame callback because it is called from `build`.
  void _autoFillIfStarved(int visibleCount) {
    if (visibleCount >= _minVisibleRows) {
      _autoFillRounds = 0;
      return;
    }
    if (_loadingMore || _completed || _hasError) return;
    if (_autoFillRounds >= _maxAutoFillRounds) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _loadingMore || _completed || _hasError) return;
      if (_autoFillRounds >= _maxAutoFillRounds) return;
      _autoFillRounds++;
      _loadMore();
    });
  }

  @override
  void initState() {
    super.initState();
    _cubit = BlocProvider.of<UsersCubit>(context);
    // Seeded from the cubit, not from nothing.
    //
    // The list lives on the cubit and survives this page being popped, so a
    // fresh State starting at "الكل" would put chips reading *unfiltered* above
    // a grid that is still narrowed to whatever was picked last time. The
    // filters the data actually represents are the ones to draw.
    _trade = widget.initialTrade ?? _cubit.ideasTrade;
    _city = _cubit.ideasCity ?? AllCities.cities.first;
    _scroll.addListener(_onScroll);

    // Stated rather than inherited, so an `initialTrade` that differs from what
    // is loaded is recognised as a filter change and re-pages. When it matches,
    // the photographs held are drawn at once and read again behind them (the
    // owner, 12 Nov 2026: «update any page you navigate to it»).
    _cubit.openIdeas(trade: _trade, city: _city);
  }

  /// Shown again (a photo's page closed over it, or a push heard while it is
  /// shown): the gallery read again as far as it was walked, under its filters.
  @override
  Future<void> readAgain() => _cubit.readIdeasAgain();

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    _search.dispose();
    super.dispose();
  }

  /// Stays synchronous: an `async` body can resume after the controller is
  /// disposed and then touch `.position`, which throws.
  void _onScroll() {
    if (_loadingMore || _completed || _hasError) return;
    if (!_scroll.hasClients) return;
    final ScrollPosition position = _scroll.position;
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }
    _loadMore();
  }

  Future<void> _loadMore() async {
    if (_loadingMore) return;
    setState(() => _loadingMore = true);
    try {
      await _cubit.paginateIdeas();
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  Future<void> _refresh() => _cubit.paginateIdeas(reset: true);

  Future<void> _applyFilters({String? trade, String? city}) async {
    setState(() {
      if (trade != null) _trade = trade.isEmpty ? null : trade;
      if (city != null) _city = city;
      // The old list belongs to the old filter; leaving it up while the new one
      // loads shows results that contradict the chips above them.
      _completed = false;
      _hasError = false;
    });
    await _cubit.paginateIdeas(
      trade: _trade ?? '',
      city: _city,
      keepFilters: false,
    );
  }

  /// The search box narrows what has already been paged in, and says so.
  ///
  /// C7 takes no text query, as Firestore had no substring search. Same trade,
  /// and the same honesty about it, as
  /// [AskedService.matchesQuery].
  List<IdeaPhoto> _visible(List<IdeaPhoto> all) {
    if (_query.trim().isEmpty) return all;
    return all
        .where((IdeaPhoto photo) => photo.matchesQuery(_query))
        .toList();
  }

  void _openPhoto(IdeaPhoto photo) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: _cubit,
          child: IdeaPhotoPage(photo: photo),
        ),
      ),
    );
  }

  Future<void> _toggleSave(IdeaPhoto photo) async {
    // A second tap on a filled bookmark unsaves it everywhere, rather than
    // reopening a sheet to ask which book the user meant. The sheet is for
    // choosing; the tile is for the common case.
    if (Ideabooks.instance.isSaved(photo.id)) {
      await Ideabooks.instance
          .removeEverywhere(photo.id, ownerPhone: ideabookOwner(_cubit.phone));
      return;
    }
    if (!mounted) return;
    await showSaveToIdeabookSheet(
      context,
      photo: photo,
      ownerPhone: ideabookOwner(_cubit.phone),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        'معرض الأفكار',
        actions: <Widget>[_booksAction()],
      ),
      body: SafeArea(
        top: false,
        child: BlocBuilder<UsersCubit, UserStates>(
          buildWhen: (UserStates previous, UserStates current) =>
              current is IdeasStates,
          builder: (BuildContext context, UserStates state) {
            if (state is! IdeasStates) {
              return Column(
                children: <Widget>[
                  _filters(),
                  const Expanded(child: SkeletonList()),
                ],
              );
            }

            _completed = state.completed;
            _hasError = state.error != null;

            final List<IdeaPhoto> visible = _visible(state.ideas);
            _autoFillIfStarved(visible.length);

            return RefreshIndicator(
              color: AppTheme.accent,
              backgroundColor: Colors.white,
              onRefresh: _refresh,
              child: CustomScrollView(
                controller: _scroll,
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: <Widget>[
                  SliverToBoxAdapter(child: _filters()),
                  if (visible.isEmpty)
                    SliverFillRemaining(
                      hasScrollBody: false,
                      child: _empty(state),
                    )
                  else
                    _grid(visible),
                  SliverToBoxAdapter(
                    child: ListEndFooter(
                      loading: _loadingMore,
                      completed: _completed,
                      error: _hasError ? 'تعذر تحميل المزيد من الصور' : null,
                      onRetry: _loadMore,
                      onLoadMore: () {
                        _autoFillRounds = 0;
                        _loadMore();
                      },
                      endLabel: 'لا توجد صور أخرى',
                    ),
                  ),
                  SliverToBoxAdapter(child: SizedBox(height: 16.h)),
                ],
              ),
            );
          },
        ),
      ),
    );
  }

  /// The shelf, with the number of saved photos on it.
  ///
  /// A count rather than a plain icon: the whole value of a book is that it
  /// accumulates, and an app that never tells you how much you have collected
  /// gives you no reason to come back for the rest.
  Widget _booksAction() {
    return AnimatedBuilder(
      animation: Ideabooks.instance,
      builder: (BuildContext context, Widget? child) {
        final int count = Ideabooks.instance.photoCount;
        return IconButton(
          tooltip: 'دفاتر أفكاري',
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
                value: _cubit,
                child: const IdeabooksPage(),
              ),
            ),
          ),
          icon: Stack(
            clipBehavior: Clip.none,
            children: <Widget>[
              Icon(Icons.collections_bookmark_outlined,
                  size: 22.r, color: AppTheme.textPrimary),
              if (count > 0)
                PositionedDirectional(
                  top: -4,
                  end: -6,
                  child: Container(
                    padding:
                        EdgeInsets.symmetric(horizontal: 4.w, vertical: 1.h),
                    constraints: BoxConstraints(minWidth: 15.r),
                    decoration: BoxDecoration(
                      color: AppTheme.accent,
                      borderRadius: BorderRadius.circular(10.r),
                    ),
                    child: Text(
                      '$count',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 9.r,
                        color: Colors.white,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }

  Widget _filters() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: EdgeInsets.fromLTRB(
            HomeStyle.pagePaddingH,
            10.h,
            HomeStyle.pagePaddingH,
            8.h,
          ),
          child: Row(
            children: <Widget>[
              Expanded(child: _searchField()),
              SizedBox(width: 8.w),
              _cityButton(),
            ],
          ),
        ),
        _tradeChips(),
        SizedBox(height: 6.h),
      ],
    );
  }

  Widget _searchField() {
    return SizedBox(
      height: 42.h,
      child: TextField(
        controller: _search,
        textAlign: TextAlign.right,
        onChanged: (String value) => setState(() {
          _query = value;
          // A new needle is a new shortfall; give it its own fetch budget.
          _autoFillRounds = 0;
        }),
        style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
        decoration: InputDecoration(
          isDense: true,
          hintText: 'ابحث في الصور المعروضة',
          hintStyle: TextStyle(fontSize: 12.5.r, color: AppTheme.textFaint),
          prefixIcon: Icon(Icons.search, size: 18.r, color: AppTheme.accent),
          suffixIcon: _query.isEmpty
              ? null
              : IconButton(
                  icon: Icon(Icons.close, size: 16.r),
                  onPressed: () {
                    _search.clear();
                    setState(() => _query = '');
                  },
                ),
          filled: true,
          fillColor: AppTheme.tint.withValues(alpha: 0.35),
          contentPadding: EdgeInsets.symmetric(horizontal: 10.w),
          border: OutlineInputBorder(
            borderRadius: BorderRadius.circular(14.r),
            borderSide: BorderSide.none,
          ),
        ),
      ),
    );
  }

  Widget _cityButton() {
    final bool filtered = _city != AllCities.cities.first;
    return InkWell(
      borderRadius: BorderRadius.circular(14.r),
      onTap: () async {
        // المنطقة ← المدينة. An idea is filed under the contractor's own
        // city, which is a city and nothing finer.
        final PlaceSelection? picked = await showPlacePicker(
          context,
          selected: PlaceSelection(city: _city),
          // Without it the sheet has no entry that clears the filter.
          includeAll: true,
          districts: false,
        );
        if (picked == null) return;
        await _applyFilters(city: picked.city);
      },
      child: Container(
        height: 42.h,
        padding: EdgeInsets.symmetric(horizontal: 11.w),
        decoration: BoxDecoration(
          color: filtered ? AppTheme.accent : AppTheme.tint.withValues(alpha: 0.35),
          borderRadius: BorderRadius.circular(14.r),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(
              Icons.location_on_outlined,
              size: 16.r,
              color: filtered ? Colors.white : AppTheme.accent,
            ),
            SizedBox(width: 4.w),
            Text(
              filtered ? _city : 'المدينة',
              style: TextStyle(
                fontSize: 12.r,
                fontWeight: FontWeight.bold,
                color: filtered ? Colors.white : AppTheme.accent,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The trade rail.
  ///
  /// Ordered so the selected trade is first — over 44 categories, a chip the
  /// user has to scroll back to find in order to clear it is a filter they
  /// cannot turn off.
  Widget _tradeChips() {
    final List<String?> rail = <String?>[
      null,
      if (_trade != null) _trade,
      ...jobs.where((String job) => job.trim() != _trade?.trim()),
    ];

    return SizedBox(
      height: 34.h,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        // Not reversed: RTL already lays this out from the right. See `locale:`
        // in main.dart.
        padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
        itemCount: rail.length,
        separatorBuilder: (_, __) => SizedBox(width: 7.w),
        itemBuilder: (BuildContext ctx, int index) {
          final String? trade = rail[index];
          final bool selected = (trade?.trim()) == (_trade?.trim());
          return _chip(
            label: trade?.trim() ?? 'الكل',
            selected: selected,
            onTap: () => _applyFilters(trade: trade ?? ''),
          );
        },
      ),
    );
  }

  Widget _chip({
    required String label,
    required bool selected,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(18.r),
      onTap: onTap,
      child: Container(
        alignment: Alignment.center,
        padding: EdgeInsets.symmetric(horizontal: 13.w),
        decoration: BoxDecoration(
          color: selected ? AppTheme.accent : AppTheme.tint.withValues(alpha: 0.4),
          borderRadius: BorderRadius.circular(18.r),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.r,
            fontWeight: FontWeight.bold,
            color: selected ? Colors.white : AppTheme.accent,
          ),
        ),
      ),
    );
  }

  Widget _grid(List<IdeaPhoto> photos) {
    return SliverPadding(
      padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
      sliver: SliverGrid(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 2,
          mainAxisSpacing: 10.h,
          crossAxisSpacing: 10.w,
          // Portrait-ish. Uploads are cropped to fill by `RemoteImage`, and a
          // uniform tile is what keeps a two-column grid from ragging — the
          // photos have no stored dimensions, so a masonry layout would have to
          // decode every image before it could lay out the first row.
          childAspectRatio: 0.80,
        ),
        delegate: SliverChildBuilderDelegate(
          (BuildContext context, int index) {
            final IdeaPhoto photo = photos[index];
            return EntranceAnimation(
              index: index,
              horizontal: false,
              child: IdeaTile(
                photo: photo,
                onTap: () => _openPhoto(photo),
                onToggleSave: () => _toggleSave(photo),
              ),
            );
          },
          childCount: photos.length,
        ),
      ),
    );
  }

  Widget _empty(IdeasStates state) {
    if (state.error != null) {
      return AppEmptyState(
        icon: Icons.wifi_off_outlined,
        title: 'تعذر تحميل المعرض',
        message: 'تحقق من اتصالك ثم أعد المحاولة.',
        actionLabel: 'إعادة المحاولة',
        onAction: _refresh,
        tone: EmptyStateTone.error,
      );
    }

    if (_query.trim().isNotEmpty) {
      return AppEmptyState(
        icon: Icons.search_off,
        title: 'لا توجد نتائج لـ «${_query.trim()}»',
        message: 'البحث يعمل على الصور المحمّلة — مرّر لأسفل لتحميل المزيد.',
      );
    }

    if (_trade != null || _city != AllCities.cities.first) {
      return AppEmptyState(
        icon: Icons.filter_alt_off_outlined,
        title: 'لا توجد أعمال منشورة بهذه الفلاتر',
        message: 'جرّب تخصصًا آخر أو أزل فلتر المدينة.',
        actionLabel: 'عرض الكل',
        onAction: () => _applyFilters(trade: '', city: AllCities.cities.first),
      );
    }

    // Only a contractor can add work (the tile is `_isContractor`'s, profile_page.dart), so only a contractor is told where; a customer,
    // a guest and an account whose profile has not arrived get the line that says what will be here.
    final UserModel? me = _cubit.currentUserModel;
    final bool contractor = !isGuestUser && me != null && !me.wasCustomer;
    return AppEmptyState(
      icon: Icons.photo_library_outlined,
      title: 'لا توجد أعمال منشورة بعد',
      message: contractor
          ? 'أضف صور أعمالك السابقة من: $kMyWorkPath، لتظهر هنا لكل العملاء.'
          : 'سيظهر هنا معرض أعمال المقاولين فور نشرها.',
    );
  }
}
