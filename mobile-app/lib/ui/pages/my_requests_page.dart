// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:real_state/data/api/api_messages.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/hides_while_scrolling_down.dart' show floatingButtonRoom;
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/widgets/applications_section.dart' show cancelProjectFromCard, kCancelProjectButton;
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/my_project_card.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/taken_down.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/sponsored/board_ads.dart';

/// The requests tab.
///
/// * customers see their own published requests ("طلباتي"),
/// * contractors see every published request — that list is their work feed.
///
/// Previously a [StatelessWidget] that rendered whatever happened to be in
/// `usersCubit.askedServices`: no filter control, no scroll pagination, and no
/// way to tell the end of the list from a stalled one. The open/closed filter
/// existed end to end in the model, the Firestore query and the cubit — this
/// screen just never offered it.
class MyRequestsPage extends StatefulWidget {
  const MyRequestsPage({
    super.key,
    required this.onlyMine,
    this.onCreateRequest,
    this.scrollController,
    this.listStand,
  });

  final bool onlyMine;
  final VoidCallback? onCreateRequest;

  /// The list's own controller, when the route that holds this page has a floating button over it that must know where the list stands
  /// (pathwalk item 51: «مشاريعي»'s «أضف مشروع» hides while the list scrolls down, as «عقاراتي»'s does). Null: the page makes its own and
  /// keeps it. A given one is the caller's: this page never disposes it, and it is not swapped for another while the page lives.
  final ScrollController? scrollController;

  /// Told what the list is, after each frame in which it changed: how many rows it holds (none is the empty state, standing where the list
  /// was). A filter that swaps one list for another of as many rows scrolls the new one to its top itself ([_changeFilter]). The button of
  /// a route this page does not rebuild (a Scaffold's) cannot see a search box narrow the list or a filter swap it for an empty state, and a
  /// list that is gone cannot be scrolled to bring a hidden button back ([HidesWhileScrollingDown.listChanged]). Null: nobody is told.
  final ValueNotifier<Object?>? listStand;

  @override
  State<MyRequestsPage> createState() => _MyRequestsPageState();
}

class _MyRequestsPageState extends State<MyRequestsPage> with ReadsAgainWhenShown<MyRequestsPage> {
  /// Shown again (a page above it popped, its tab chosen again, or a push heard while it is on screen): the list read
  /// again under the filter chosen; the board as far as it was walked, the reader's own requests from their first page.
  @override
  Future<void> readAgain() {
    // The adverts between the projects are read again beside the rows, on the contractors' board only
    // ([SponsoredCubit.loadStrip]); «مشاريعي» holds the reader's own and has none.
    if (!widget.onlyMine) unawaited(context.read<SponsoredCubit>().loadStrip(reset: true));
    return _loadMore(reset: true, again: true);
  }

  /// Where the adverts stand among the projects of the board, and which one each slot was given.
  final BoardAdSlots _ads = BoardAdSlots();

  /// The caller's, or this page's own ([MyRequestsPage.scrollController]).
  late final ScrollController _scrollController = widget.scrollController ?? ScrollController();

  late UsersCubit _usersCubit;

  /// True from the moment a page is requested until it resolves.
  bool _paginating = false;

  /// Mirrors the cubit's terminal flags so the scroll listener stops firing
  /// once the list is exhausted or has failed.
  bool _completed = false;
  String? _error;

  /// Fewest rows the list settles for while more pages exist. The search box
  /// filters *loaded* pages, so a fetch can shrink to one or two matches on
  /// screen; while the visible list is shorter than this and the server has
  /// more, the page keeps fetching on its own.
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
    if (_paginating || _completed || _error != null) return;
    if (_autoFillRounds >= _maxAutoFillRounds) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _paginating || _completed || _error != null) return;
      if (_autoFillRounds >= _maxAutoFillRounds) return;
      _autoFillRounds++;
      _loadMore();
    });
  }

  AskedServiceFilter _filter = AskedServiceFilter.open;

  /// Narrows the feed to requests flagged عاجل. Client-side over the loaded
  /// pages, exactly like the search box and for the same read-budget reason —
  /// and the auto-fill below keeps pulling pages while it starves the list.
  bool _urgentOnly = false;

  /// Whether a contractor is looking at the requests matching their own trades
  /// rather than at everything posted in the Kingdom.
  ///
  /// Defaults **off**: every contractor sees every project (the owner,
  /// 20 November 2026: «any contractor should see any project»). It used to
  /// default on, which hid every project outside the services a contractor had
  /// listed, so a contractor with one service saw a fraction of the board. The
  /// switch stays as an opt-in for a contractor who wants the narrower feed;
  /// when on, an uncategorised request still matches everyone, and a contractor
  /// whose profile lists no services gets the unfiltered feed.
  bool _matchMyTrades = false;

  /// The signed-in contractor's own services, or empty for anyone else.
  List<String> get _myTrades {
    if (widget.onlyMine || isGuestUser) return const <String>[];
    final UserModel? me = _usersCubit.currentUserModel;
    if (me == null || me.wasCustomer) return const <String>[];
    return <String>[
      for (final dynamic service in me.services)
        if (service is String && service.trim().isNotEmpty) service.trim(),
    ];
  }

  /// What to actually narrow the feed to right now.
  List<String> get _activeTrades =>
      _matchMyTrades ? _myTrades : const <String>[];

  final TextEditingController _searchController = TextEditingController();

  /// The live search box's contents.
  ///
  /// Narrows what is already loaded rather than issuing a query — the API's
  /// board takes no text query. See [AskedService.matchesQuery].
  String _query = '';

  /// The trades the currently loaded page was fetched with.
  ///
  /// `currentUserModel` is loaded asynchronously by the shell, so this screen
  /// can mount, fetch, and settle before the contractor's own services are
  /// known — at which point [_activeTrades] silently becomes non-empty while
  /// the list on screen is still the unfiltered one. Remembering what was
  /// actually fetched is what lets [didUpdateWidget] notice and re-fetch,
  /// instead of leaving the toggle reading "تناسب تخصصاتك" over a feed that was
  /// never narrowed.
  List<String> _loadedTrades = const <String>[];

  static bool _sameTrades(List<String> a, List<String> b) {
    if (a.length != b.length) return false;
    for (int i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    // Two different lists behind one screen: a customer sees their own
    // requests, read straight from `users/{phone}/askedServices`; a contractor
    // sees the global feed. They keep separate filters because "الكل" is the
    // right default for your own posts and "المفتوحة" for the work feed.
    _filter = widget.onlyMine
        ? _usersCubit.myAskedServicesFilter
        : _usersCubit.askedServicesFilter;
    _scrollController.addListener(_onScroll);
    // The group of adverts the board takes turns from: one read, kept five minutes.
    if (!widget.onlyMine) unawaited(context.read<SponsoredCubit>().loadStrip());
    _loadMore(reset: true);
  }

  /// `onlyMine` is derived from `currentUserModel.wasCustomer`, which arrives
  /// asynchronously — so the shell can rebuild this page with the other value
  /// after the first load. The two modes read different lists, so the switch
  /// has to re-fetch or the screen sits on the wrong (usually empty) one.
  @override
  void didUpdateWidget(covariant MyRequestsPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.onlyMine != oldWidget.onlyMine) {
      _filter = widget.onlyMine
          ? _usersCubit.myAskedServicesFilter
          : _usersCubit.askedServicesFilter;
      _completed = false;
      _error = null;
      _loadedTrades = const <String>[];
      _ads.reset();
      // Became the board (the profile arrived): its adverts are read, as the first opening reads them.
      if (!widget.onlyMine) unawaited(context.read<SponsoredCubit>().loadStrip());
      _loadMore(reset: true);
      return;
    }

    // The shell rebuilds this page once the signed-in user's document lands.
    // If that is what finally revealed the contractor's trades, the feed on
    // screen was fetched without them and has to be fetched again.
    if (!widget.onlyMine &&
        !_paginating &&
        !_sameTrades(_activeTrades, _loadedTrades)) {
      _completed = false;
      _error = null;
      _loadMore(reset: true);
    }
  }

  @override
  void dispose() {
    _scrollController.removeListener(_onScroll);
    if (widget.scrollController == null) _scrollController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  /// Stays synchronous: an `async` body can resume after the controller is
  /// disposed and then touch `.position`, which throws.
  void _onScroll() {
    if (_paginating || _completed || _error != null) return;
    if (!_scrollController.hasClients) return;

    final ScrollPosition position = _scrollController.position;
    // Roughly one screen from the bottom, sized to the page size rather than a
    // flat pixel figure that pre-buys pages nobody scrolls to.
    final double threshold =
        position.maxScrollExtent - position.viewportDimension;
    if (position.pixels < threshold) return;

    _loadMore();
  }

  /// [again]: the board read again as far as it was walked ([UsersCubit.readAskedServicesAgain]), not from its first
  /// page only; the reader's own requests are read from the top, as before.
  Future<void> _loadMore({bool reset = false, bool again = false}) async {
    if (_paginating) return;
    _paginating = true;
    if (mounted) setState(() {});
    try {
      if (widget.onlyMine) {
        await _usersCubit.paginateMyAskedServices(
            filter: _filter, reset: reset);
      } else {
        final List<String> trades = _activeTrades;
        if (again) {
          await _usersCubit.readAskedServicesAgain(filter: _filter, trades: trades);
        } else {
          await _usersCubit.paginateAllAskedServices(
              filter: _filter, trades: trades, reset: reset);
        }
        _loadedTrades = trades;
      }
    } finally {
      _paginating = false;
      if (mounted) setState(() {});
    }
  }

  Future<void> _changeFilter(AskedServiceFilter filter) async {
    if (filter == _filter || _paginating) return;
    setState(() {
      _filter = filter;
      _completed = false;
      _error = null;
    });
    // The cubit clears the loaded list and the cursor together for a
    // new filter; keeping the old cursor would page straight past the newest
    // matching requests.
    _ads.reset();
    await _loadMore(reset: true);
    if (!mounted) return;
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(_scrollController.position.minScrollExtent);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: AppTheme.surface,
      child: SafeArea(
        bottom: false,
        child: BlocBuilder<UsersCubit, UserStates>(
          buildWhen: (previous, current) => widget.onlyMine
              ? current is MyAskedServices
              : current is CustomersAskedServices,
          builder: (context, states) {
            // No client-side `customerPhone` filter any more: when `onlyMine`
            // is set the query itself only ever returns this user's requests,
            // so nothing paged in is thrown away and nothing of theirs can be
            // pushed out of reach by other people's newer posts.
            List<AskedService> requests = widget.onlyMine
                ? _usersCubit.myAskedServices
                : _usersCubit.askedServices;
            if (widget.onlyMine && states is MyAskedServices) {
              requests = states.askedServices;
              _completed = states.completed;
              _error = states.error;
              _filter = states.filter;
            } else if (!widget.onlyMine && states is CustomersAskedServices) {
              requests = states.askedServices;
              _completed = states.completed;
              _error = states.error;
              _filter = states.filter;
            }

            if (_query.trim().isNotEmpty) {
              requests = requests
                  .where((AskedService r) => r.matchesQuery(_query))
                  .toList();
            }
            if (_urgentOnly && !widget.onlyMine) {
              requests = requests
                  .where((AskedService r) => r.isUrgent && r.isOpen)
                  .toList();
            }
            _autoFillIfStarved(requests.length);

            final String? myPhone = _usersCubit.currentUserModel?.phone;
            _tellWhereTheListStands(requests.length);

            return Column(
              children: [
                SectionHeader(
                  // «مشاريعي», as the «حسابي» row that opens it says (design D, 16 Nov 2026; the customer's «طلباتي» tab
                  // left the bottom bar the same day, «there is a listile in the profile page for the user projects»).
                  title: widget.onlyMine ? 'مشاريعي' : 'المشاريع المعروضة',
                ),
                _filterChips(),
                _searchField(),
                _tradeMatchToggle(),
                SizedBox(height: 8.h),
                // The empty-state art replaces the list only when the list is
                // genuinely finished. While more pages may exist the ListView
                // stays mounted so its footer — and the "عرض المزيد" fallback
                // inside it — remains reachable: an empty list has nothing to
                // scroll, so the scroll listener can never fire, and without a
                // visible control there is no way to reach the next page.
                if (requests.isEmpty &&
                    !_paginating &&
                    _completed &&
                    _error == null)
                  Expanded(child: _emptyState())
                else
                  Expanded(
                    // «مشاريعي» holds the reader's own: no adverts. The contractors' board has one after
                    // every fifth project, none when there are none to show.
                    child: widget.onlyMine
                        ? _list(requests, myPhone, const <SponsoredAd>[], null)
                        : BlocBuilder<SponsoredCubit, SponsoredStates>(
                            buildWhen: (SponsoredStates previous, SponsoredStates current) =>
                                current is SponsoredStripState,
                            builder: (BuildContext context, SponsoredStates _) {
                              final SponsoredCubit sponsored = context.read<SponsoredCubit>();
                              return _list(requests, myPhone, sponsored.visibleStrip, sponsored);
                            },
                          ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }

  /// Says [MyRequestsPage.listStand] what the list is now, after this frame: the notifier tells its listeners only when the value changed.
  void _tellWhereTheListStands(int rows) {
    final ValueNotifier<Object?>? to = widget.listStand;
    if (to == null) return;
    WidgetsBinding.instance.addPostFrameCallback((Duration _) {
      if (mounted) to.value = rows;
    });
  }

  /// The rows: [requests], and [group]'s adverts among them, one after every fifth ([BoardAdSlots]). Without a [sponsored] there are none.
  Widget _list(List<AskedService> requests, String? myPhone, List<SponsoredAd> group, SponsoredCubit? sponsored) {
    final bool ads = sponsored != null && group.isNotEmpty;
    _ads.follow(requests.isEmpty ? null : requests.first.apiId, requests.length);
    final int rowCount = BoardAdSlots.rows(requests.length, ads: ads);
    return ListView.separated(
      controller: _scrollController,
      // Room under the last card for a page's floating button («مشاريعي»'s «أضف مشروع»), as «عقاراتي»
      // leaves for its own: the card's actions are never under the button. The button's own height, margin and the gesture bar's
      // inset ([floatingButtonRoom]), not a flat 90.h (72 at a height of 640).
      padding: EdgeInsets.fromLTRB(
        HomeStyle.pagePaddingH,
        0,
        HomeStyle.pagePaddingH,
        (Scaffold.maybeOf(context)?.hasFloatingActionButton ?? false) ? floatingButtonRoom(context) : 24.h,
      ),
      // One extra row for the footer.
      itemCount: rowCount + 1,
      separatorBuilder: (ctx, idx) => SizedBox(height: 12.h),
      itemBuilder: (ctx, idx) {
        if (idx == rowCount) {
          return ListEndFooter(
            loading: _paginating,
            completed: _completed,
            error: _error == null
                ? null
                : 'تعذر تحميل المزيد من الطلبات',
            onRetry: () => _loadMore(),
            onLoadMore: () {
              _autoFillRounds = 0;
              _loadMore();
            },
            endLabel: 'لا توجد طلبات أخرى',
          );
        }
        final int? at = BoardAdSlots.listingAt(idx, ads: ads);
        if (at == null) {
          final int slot = BoardAdSlots.slotOf(idx);
          return EntranceAnimation(
            index: idx,
            horizontal: false,
            child: BoardAdTile(
              key: ValueKey<String>('board-ad-$slot'),
              ad: _ads.adFor(slot, group, sponsored!), // an advert row exists only with a cubit ([ads])
              // The list's own horizontal padding is the margin: the tile adds none.
              padding: EdgeInsets.zero,
            ),
          );
        }
        return EntranceAnimation(
          index: idx,
          horizontal: false,
          child: _RequestCard(
            askedService: requests[at],
            usersCubit: _usersCubit,
            isMine: requests[at].customerPhone == myPhone,
            onStale: readAgain,
            say: (String text) {
              if (mounted) showDoneToast(text, context);
            },
          ),
        );
      },
    );
  }

  /// الكل / المفتوحة / المغلقة.
  ///
  /// On the work feed, the board's two tabs (0317, `RequestsReads` 1): «المفتوحة» and «المغلقة»,
  /// and no «الكل», which would repeat «المفتوحة» (rev, H5-0b-2c). The customer's «طلباتي» keeps all
  /// three — its rows are their own, every state included. العاجلة stays either way: it narrows the
  /// open feed.
  Widget _filterChips() {
    final Map<AskedServiceFilter, String> labels = <AskedServiceFilter, String>{
      AskedServiceFilter.open: 'المفتوحة',
      AskedServiceFilter.closed: 'المغلقة',
      if (widget.onlyMine) AskedServiceFilter.all: 'الكل',
    };

    const Color urgentRed = Color(0xFFC62828);

    // Centred while they fit; past a narrow phone's width at a large text size they scroll sideways rather than run
    // past its edge (found by «مشاريعي»'s 320-wide check, 16 Nov 2026).
    return SizedBox(
      height: 34.h,
      child: Center(
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          ...labels.entries.map((entry) {
            final bool selected = entry.key == _filter;
            return Padding(
              padding: EdgeInsets.symmetric(horizontal: 5.w),
              child: InkWell(
                borderRadius: BorderRadius.circular(20.r),
                onTap: _paginating ? null : () => _changeFilter(entry.key),
                child: Container(
                  alignment: Alignment.center,
                  padding: EdgeInsets.symmetric(horizontal: 16.w),
                  decoration: BoxDecoration(
                    color: selected ? MyStyles.c2 : Colors.transparent,
                    borderRadius: BorderRadius.circular(20.r),
                    border: Border.all(color: MyStyles.c2),
                  ),
                  child: Text(
                    entry.value,
                    style: TextStyle(
                      fontSize: 13.r,
                      color: selected ? Colors.white : MyStyles.c2,
                      fontWeight:
                          selected ? FontWeight.bold : FontWeight.normal,
                    ),
                  ),
                ),
              ),
            );
          }),
          // العاجلة narrows *within* the status filter rather than replacing
          // it, so it is a toggle beside the chips, not a fourth status. Only
          // on the browse feed — your own posts need no urgency triage. Red,
          // matching the card's عاجل chip.
          if (!widget.onlyMine)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 5.w),
              child: InkWell(
                borderRadius: BorderRadius.circular(20.r),
                onTap: () => setState(() => _urgentOnly = !_urgentOnly),
                child: Container(
                  alignment: Alignment.center,
                  padding: EdgeInsets.symmetric(horizontal: 12.w),
                  decoration: BoxDecoration(
                    color: _urgentOnly ? urgentRed : Colors.transparent,
                    borderRadius: BorderRadius.circular(20.r),
                    border: Border.all(color: urgentRed),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Icon(
                        Icons.bolt,
                        size: 14.r,
                        color: _urgentOnly ? Colors.white : urgentRed,
                      ),
                      SizedBox(width: 3.w),
                      Text(
                        'العاجلة',
                        style: TextStyle(
                          fontSize: 13.r,
                          color: _urgentOnly ? Colors.white : urgentRed,
                          fontWeight: _urgentOnly
                              ? FontWeight.bold
                              : FontWeight.normal,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
        ),
      ),
    );
  }

  Widget _searchField() {
    return Padding(
      padding: EdgeInsets.fromLTRB(
          HomeStyle.pagePaddingH, 10.h, HomeStyle.pagePaddingH, 0),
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
          hintText: 'ابحث في المشاريع المحمّلة',
          hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
          prefixIcon: Icon(Icons.search, size: 18.r, color: AppTheme.accent),
          suffixIcon: _query.isEmpty
              ? null
              : IconButton(
                  tooltip: 'مسح البحث',
                  icon: Icon(Icons.close, size: 16.r,
                      color: AppTheme.textFaint),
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

  /// "تناسب خدماتي" — the contractor's work feed, narrowed to what they do.
  ///
  /// Shown only to a signed-in contractor who has listed at least one service.
  /// For anybody else there is nothing to match against, and a switch that
  /// cannot change the list is a control that does nothing.
  Widget _tradeMatchToggle() {
    final List<String> mine = _myTrades;
    if (mine.isEmpty) return const SizedBox.shrink();

    return Padding(
      padding: EdgeInsets.fromLTRB(HomeStyle.pagePaddingH, 8.h,
          HomeStyle.pagePaddingH, 0),
      child: InkWell(
        borderRadius: BorderRadius.circular(12.r),
        onTap: _paginating ? null : _toggleTradeMatch,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 9.h),
          decoration: BoxDecoration(
            color: _matchMyTrades ? AppTheme.tint : Colors.transparent,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(
              color: _matchMyTrades ? AppTheme.accent : AppTheme.border,
            ),
          ),
          child: Row(
            children: [
              Icon(
                _matchMyTrades
                    ? Icons.filter_alt
                    : Icons.filter_alt_off_outlined,
                size: 17.r,
                color: _matchMyTrades ? AppTheme.accent : AppTheme.textFaint,
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  _matchMyTrades
                      ? 'مشاريع تناسب تخصصاتك (${mine.length})'
                      : 'كل المشاريع المعروضة',
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: _matchMyTrades
                        ? AppTheme.accent
                        : AppTheme.textSecondary,
                  ),
                ),
              ),
              Switch(
                value: _matchMyTrades,
                activeThumbColor: AppTheme.accent,
                onChanged: _paginating ? null : (_) => _toggleTradeMatch(),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _toggleTradeMatch() async {
    if (_paginating) return;
    setState(() {
      _matchMyTrades = !_matchMyTrades;
      _completed = false;
      _error = null;
    });
    // Same contract as the open/closed filter: the cubit drops the list and the
    // cursor together, so the narrowed feed starts from the newest
    // matching request rather than from wherever the last page ended.
    await _loadMore(reset: true);
    if (!mounted) return;
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(_scrollController.position.minScrollExtent);
    }
  }

  Widget _emptyState() {
    // The copy stays filter-specific — "لا توجد مشاريع" under an active trade
    // filter reads as "there is no work", a different and much worse claim
    // than "none in your trades right now". Only the presentation is shared.
    final String title = widget.onlyMine
        ? 'لا توجد طلبات خاصة بك حتى الآن'
        : _query.trim().isNotEmpty
            ? 'لا توجد نتائج لبحثك'
            : _matchMyTrades && _myTrades.isNotEmpty
                ? 'لا توجد مشاريع تناسب تخصصاتك حاليًا'
                : _filter == AskedServiceFilter.closed
                    ? 'لا توجد مشاريع مغلقة'
                    : 'لا توجد مشاريع معروضة حاليًا';

    final String? message = widget.onlyMine
        ? 'انشر أول طلب لك وسيصلك إشعار فور تقديم المقاولين لعروضهم.'
        : _query.trim().isNotEmpty
            ? 'جرّب كلمة أخرى، أو حمّل المزيد من المشاريع.'
            : _matchMyTrades && _myTrades.isNotEmpty
                ? 'جرّب عرض كل المشاريع بدلًا من تخصصاتك فقط.'
                : null;

    return AppEmptyState(
      icon: Icons.assignment_outlined,
      title: title,
      message: message,
      actionLabel: widget.onCreateRequest == null ? null : 'أنشر طلبك',
      onAction: widget.onCreateRequest,
    );
  }
}

class _RequestCard extends StatefulWidget {
  const _RequestCard({
    required this.askedService,
    required this.usersCubit,
    required this.isMine,
    required this.onStale,
    required this.say,
  });

  final AskedService askedService;
  final UsersCubit usersCubit;
  final bool isMine;

  /// The list reads again: the project under this card is not what the card drew (0511: replaced, put back, hired).
  final Future<void> Function() onStale;

  /// A word said once the card is gone (a replaced project's card leaves the list): the PAGE's toast, which outlives it.
  final void Function(String text) say;

  @override
  State<_RequestCard> createState() => _RequestCardState();
}

class _RequestCardState extends State<_RequestCard> {
  /// An action is running (the whole project read before the form, or the open/close write): «تعديل» waits and the
  /// spinner stands where the menu was.
  bool _busy = false;

  AskedService get askedService => widget.askedService;
  UsersCubit get usersCubit => widget.usersCubit;

  void _open() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (ctx) => BlocProvider.value(
          value: usersCubit,
          child: FullAskedServcePoge(askedService: askedService),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    // TAKEDOWN READ-ONLY: the card as drawn, its pill saying why; no review notice, no menu, and no tap — and ONE action under
    // it (0511, M14): «عدّل وأعد الإرسال», which makes a new project from it, as for a refused one. A hired one has none.
    if (askedService.takenDown) {
      final Widget card = ReadOnlyRow(
        child: widget.isMine
            ? MyProjectCard(askedService: askedService, onTap: () {}, takenDown: true)
            : ProjectCard(askedService: askedService, onTap: () {}),
      );
      if (!widget.isMine || !ownerMayEdit(askedService)) return card;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          card,
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: _editButton(),
          ),
        ],
      );
    }
    if (!widget.isMine) return ProjectCard(askedService: askedService, onTap: _open);
    // The owner's own project: design D (the owner, 16 Nov 2026), «عقاراتي»'s card for projects. What the owner must
    // read and every action on the project are INSIDE its card; before, the switch, «تعديل» and «حذف» were drawn under
    // it, where they read as the next project's.
    return MyProjectCard(
      askedService: askedService,
      onTap: _open,
      notices: _notices(),
      actions: _actions(),
    );
  }

  /// The offers waiting on the owner, and the review's verdict. The verdict only here, on the owner's own list: a
  /// project waiting on an admin or turned down by one is on no board, so there is nobody else to tell.
  List<Widget> _notices() {
    final AskedService s = askedService;
    if (s.status.awaitingReview) {
      final bool rejected = s.status == AskedServiceStatus.rejected;
      final String note = s.reviewNote.trim();
      return <Widget>[
        MyProjectNotice(
          key: const ValueKey<String>('myProjectReview'),
          icon: rejected ? Icons.error_outline : Icons.hourglass_top_outlined,
          text: rejected
              ? (note.isEmpty ? 'تم رفض المشروع. عدّله وأعد إرساله.' : 'سبب الرفض: $note — عدّل مشروعك وأعد إرساله.')
              : 'مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة.',
          colour: rejected ? const Color(0xFF7A1F1A) : const Color(0xFF7A4A00),
          background: rejected ? const Color(0xFFFDEDED) : const Color(0xFFFFF4E5),
        ),
      ];
    }
    if (s.isOpen && s.offersWaiting > 0) {
      return <Widget>[
        MyProjectNotice(
          key: const ValueKey<String>('myProjectOffersWaiting'),
          icon: Icons.mark_email_unread_outlined,
          text: '${offersCountLabel(s.offersWaiting)} بانتظار قرارك',
          colour: AppTheme.accent,
        ),
      ];
    }
    return const <Widget>[];
  }

  /// «عدّل وأعد الإرسال» (0511): the one edit, drawn only where [ownerMayEdit] says a moderator refused or took the project down
  /// and it is not hired. The save makes a NEW pending project and deletes this one.
  Widget _editButton() => TextButton.icon(
        key: const ValueKey<String>('myProjectEdit'),
        onPressed: _busy ? null : _edit,
        style: TextButton.styleFrom(
          foregroundColor: AppTheme.accent,
          padding: EdgeInsets.symmetric(horizontal: 10.w),
        ),
        icon: Icon(Icons.edit_outlined, size: 15.r),
        label: Text(
          kEditAndResendLabel,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold),
        ),
      );

  /// The end of the card's bottom row, as «عقاراتي»'s: «تعديل» in sight, the rest under «إجراءات» — closing or
  /// reopening ([ownerMayToggleOpen] says when) and «حذف»; while the work is under way, «إلغاء المشروع» in its place (the
  /// owner, 22 Nov 2026, «3-fix it»: the menu offered only «حذف», which the server refuses for a hired project, `request_hired`,
  /// «ألغِ المشروع أولًا»). «عدّل وأعد الإرسال» only while [ownerMayEdit]: a project a moderator refused or took down, not
  /// hired (0511; the owner, 23 Nov 2026). Nobody edits a project waiting for its first review, or one on a board.
  Widget _actions() {
    final bool toggles = ownerMayToggleOpen(askedService);
    final bool underWay = askedService.isInProgress;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        if (ownerMayEdit(askedService)) Flexible(child: _editButton()),
        if (_busy)
          Padding(
            key: const ValueKey<String>('myProjectBusy'),
            padding: EdgeInsets.symmetric(horizontal: 14.w),
            child: SizedBox(width: 16.r, height: 16.r, child: const CircularProgressIndicator(strokeWidth: 2)),
          )
        else
          PopupMenuButton<String>(
            key: const ValueKey<String>('myProjectMenu'),
            tooltip: 'إجراءات',
            icon: Icon(Icons.more_horiz, size: 20.r, color: AppTheme.textSecondary),
            onSelected: _handle,
            itemBuilder: (BuildContext ctx) => <PopupMenuEntry<String>>[
              if (toggles)
                PopupMenuItem<String>(
                  value: 'toggle',
                  child: Text(askedService.isOpen ? 'إغلاق المشروع' : 'إعادة فتح المشروع',
                      style: TextStyle(fontSize: 12.5.r)),
                ),
              if (underWay)
                PopupMenuItem<String>(
                  value: 'cancel',
                  child: Text(kCancelProjectButton, style: TextStyle(fontSize: 12.5.r, color: const Color(0xFFB3261E))),
                )
              else
                PopupMenuItem<String>(
                  value: 'delete',
                  child: Text('حذف', style: TextStyle(fontSize: 12.5.r, color: const Color(0xFFB3261E))),
                ),
            ],
          ),
      ],
    );
  }

  Future<void> _handle(String action) async {
    switch (action) {
      case 'toggle':
        await toggleProjectOpen(context, askedService, onWriting: () => setState(() => _busy = true));
        if (mounted) setState(() => _busy = false);
        return;
      case 'delete':
        await _delete();
        return;
      case 'cancel':
        await _cancel();
        return;
    }
  }

  /// «إلغاء المشروع» from the card ([cancelProjectFromCard]): the project page's two steps and door; the spinner stands where the
  /// menu was while the offers are read and while the cancel is sent.
  Future<void> _cancel() => cancelProjectFromCard(context, askedService, busy: (bool on) {
        if (mounted) setState(() => _busy = on);
      });

  /// The whole composer, not a one-field dialog.
  ///
  /// The board's edit control opens a box that changes the description and
  /// nothing else, which is the wrong shape for a project whose budget, trades,
  /// photos and brief are all things somebody might have got wrong. Editing a
  /// project the queue has not passed also has to put it back in the queue, and
  /// only the composer's own write path does that.
  Future<void> _edit() async {
    final UserModel? me = usersCubit.currentUserModel;
    if (me == null) {
      showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
      return;
    }
    // The WHOLE project, before the form opens (H4g-2): on the API the list
    // row carries the addresses of its photographs but not the uploads behind
    // them, nor the fields the form does not show — and D4 replaces the row
    // wholesale, so a form built from the row would save a wipe.
    setState(() => _busy = true);
    final AskedService? whole = await usersCubit.mineDetail(askedService);
    if (!mounted) return;
    setState(() => _busy = false);
    if (whole == null) {
      showAlertToast('تعذّر فتح المشروع، حاول مرة أخرى', context);
      return;
    }
    // THE CARD IS STALE, not the owner wrong (0511): the project was put back on the board by a moderator, or replaced already
    // (its read then answers its replacement), or hired since the card was drawn. Nobody edits it: say why, and read the list again.
    if (whole.apiId != askedService.apiId || !ownerMayEdit(whole)) {
      final bool hired = whole.isInProgress || whole.isCompleted || whole.isCancelled;
      showAlertToast(writeFailureText(hired ? 'edit_hired' : 'edit_locked', otherwise: 'تعذر تعديل الطلب، حاول مرة أخرى'), context);
      await widget.onStale();
      return;
    }
    // Said once the form has saved, as the project page says it ([editSavedLine]): «أُعيد إرسال طلبك للمراجعة» (0511: the save
    // made a NEW project and sent it to the moderators). The old card leaves the list when the cubit swaps in the new one, so
    // this card's own context is gone by then: the toast is the page's ([_RequestCard.say]), which outlives it.
    final String said = editSavedLine(whole.status);
    final bool? saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: RequestFormPage(
            cubit: usersCubit,
            user: me,
            existing: whole,
          ),
        ),
      ),
    );
    if (saved == true) widget.say(usersCubit.lastReplacementRecovered ? kReplaceSentLine : said);
  }

  Future<void> _delete() async {
    final int offers = askedService.applicationsCount;
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف المشروع',
      // The offers are named, because deleting throws away work other people
      // did and they should be told before rather than after.
      message: offers > 0
          ? 'على هذا المشروع ${offersCountLabel(offers)}. سيتم حذفه نهائيًا ولا يمكن التراجع.'
          : 'سيتم حذف المشروع نهائيًا ولا يمكن التراجع.',
      confirmText: 'حذف نهائي',
      confirmColor: Colors.red.shade700,
    );
    if (!confirmed || !mounted) return;
    final bool ok = await usersCubit.deleteAskedService(askedService);
    if (!mounted) return;
    if (ok) {
      showDoneToast('تم حذف المشروع', context);
    } else {
      showAlertToast(writeFailureText(usersCubit.lastRequestFailure, otherwise: 'تعذر حذف المشروع، حاول مرة أخرى'), context);
    }
  }
}
