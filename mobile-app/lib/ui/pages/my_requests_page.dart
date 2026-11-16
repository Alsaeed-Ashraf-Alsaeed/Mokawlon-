// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:real_state/data/api/api_messages.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/main.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/taken_down.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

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
  });

  final bool onlyMine;
  final VoidCallback? onCreateRequest;

  @override
  State<MyRequestsPage> createState() => _MyRequestsPageState();
}

class _MyRequestsPageState extends State<MyRequestsPage> with ReadsAgainWhenShown<MyRequestsPage> {
  /// Shown again (a page above it popped, its tab chosen again, or a push heard while it is on screen): the list read
  /// again under the filter chosen; the board as far as it was walked, the reader's own requests from their first page.
  @override
  Future<void> readAgain() => _loadMore(reset: true, again: true);

  final ScrollController _scrollController = ScrollController();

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
  /// Defaults **on**, and is only safe to default on because an uncategorised
  /// request matches everyone: the back catalogue and anything posted without a
  /// category still arrive. A contractor whose profile lists no services at all
  /// gets the unfiltered feed, because filtering by an empty set would show
  /// them nothing.
  bool _matchMyTrades = true;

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
    _scrollController.dispose();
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

            return Column(
              children: [
                SectionHeader(
                  title: widget.onlyMine ? 'طلباتي' : 'المشاريع المعروضة',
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
                    child: ListView.separated(
                      controller: _scrollController,
                      padding: EdgeInsets.fromLTRB(
                        HomeStyle.pagePaddingH,
                        0,
                        HomeStyle.pagePaddingH,
                        24.h,
                      ),
                      // One extra row for the footer.
                      itemCount: requests.length + 1,
                      separatorBuilder: (ctx, idx) => SizedBox(height: 12.h),
                      itemBuilder: (ctx, idx) {
                        if (idx == requests.length) {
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
                        return EntranceAnimation(
                          index: idx,
                          horizontal: false,
                          child: _RequestCard(
                            askedService: requests[idx],
                            usersCubit: _usersCubit,
                            isMine: requests[idx].customerPhone == myPhone,
                          ),
                        );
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

    return SizedBox(
      height: 34.h,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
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
                ? 'لا توجد مشاريع تناسب تخصصاتك حالياً'
                : _filter == AskedServiceFilter.closed
                    ? 'لا توجد مشاريع مغلقة'
                    : 'لا توجد مشاريع معروضة حالياً';

    final String? message = widget.onlyMine
        ? 'انشر أول طلب لك وسيصلك إشعار فور تقديم المقاولين لعروضهم.'
        : _query.trim().isNotEmpty
            ? 'جرّب كلمة أخرى، أو حمّل المزيد من المشاريع.'
            : _matchMyTrades && _myTrades.isNotEmpty
                ? 'جرّب عرض كل المشاريع بدلاً من تخصصاتك فقط.'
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

class _RequestCard extends StatelessWidget {
  const _RequestCard({
    required this.askedService,
    required this.usersCubit,
    required this.isMine,
  });

  final AskedService askedService;
  final UsersCubit usersCubit;
  final bool isMine;

  @override
  Widget build(BuildContext context) {
    // TAKEDOWN READ-ONLY: the card as drawn, its pill saying why ([ProjectCard]); no review
    // notice, no switch, no edit or delete, and no tap.
    if (askedService.takenDown) {
      return ReadOnlyRow(child: ProjectCard(askedService: askedService, onTap: () {}));
    }
    final bool underReview = askedService.status.awaitingReview;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ProjectCard(
          askedService: askedService,
          onTap: () {
            Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (ctx) => BlocProvider.value(
                  value: usersCubit,
                  child: FullAskedServcePoge(askedService: askedService),
                ),
              ),
            );
          },
        ),
        // The review verdict, and only on the owner's own list — a project
        // waiting on an admin or turned down by one is on no board, so there is
        // nobody else to tell.
        if (isMine && underReview) _reviewNotice(context),
        // The owner can close the project straight from the list — closing it
        // is what stops the applications once they have chosen someone. Not
        // drawn once the lifecycle has taken over (hired / finished): those
        // states move from the project page, and the toggle renders nothing
        // for them anyway — this only spares the empty padding row.
        if (isMine && !askedService.isInProgress && !askedService.isCompleted)
          Padding(
            padding: EdgeInsets.only(top: 8.h),
            child: AskedServiceStatusToggle(
              askedService: askedService,
              compact: true,
            ),
          ),
        // Edit and delete, on the screen the owner actually manages their
        // projects from. The board's own cards have carried both since
        // `asked_services_page.dart` shipped them; «طلباتي» had neither, so the
        // one list built for managing projects was the one list that could not.
        if (isMine) _ownerActions(context),
      ],
    );
  }

  Widget _reviewNotice(BuildContext context) {
    final bool rejected = askedService.status == AskedServiceStatus.rejected;
    final String note = askedService.reviewNote.trim();
    return Container(
      margin: EdgeInsets.only(top: 8.h),
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(
        color: rejected ? const Color(0xFFFDEDED) : const Color(0xFFFFF4E5),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Text(
        rejected
            ? (note.isEmpty
                ? 'تم رفض المشروع. عدّله وأعد إرساله.'
                : 'سبب الرفض: $note — عدّل مشروعك وأعد إرساله.')
            : 'مشروعك قيد المراجعة — يظهر للمقاولين بعد اعتماده، خلال 24 ساعة.',
        textAlign: TextAlign.right,
        textDirection: TextDirection.rtl,
        style: TextStyle(
          fontSize: 12.r,
          height: 1.6,
          color: rejected ? const Color(0xFF7A1F1A) : const Color(0xFF7A4A00),
        ),
      ),
    );
  }

  Widget _ownerActions(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: Row(
        children: <Widget>[
          _action(
            context,
            label: askedService.status.awaitingReview
                ? 'تعديل وإعادة الإرسال'
                : 'تعديل',
            icon: Icons.edit_outlined,
            colour: AppTheme.accent,
            onTap: () => _edit(context),
          ),
          SizedBox(width: 8.w),
          _action(
            context,
            label: 'حذف',
            icon: Icons.delete_outline,
            colour: Colors.red.shade700,
            onTap: () => _delete(context),
          ),
          const Spacer(),
        ],
      ),
    );
  }

  Widget _action(
    BuildContext context, {
    required String label,
    required IconData icon,
    required Color colour,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(8.r),
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(icon, size: 15.r, color: colour),
            SizedBox(width: 5.w),
            Text(
              label,
              style: TextStyle(
                fontSize: 12.r,
                color: colour,
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// The whole composer, not a one-field dialog.
  ///
  /// The board's edit control opens a box that changes the description and
  /// nothing else, which is the wrong shape for a project whose budget, trades,
  /// photos and brief are all things somebody might have got wrong. Editing a
  /// project the queue has not passed also has to put it back in the queue, and
  /// only the composer's own write path does that.
  Future<void> _edit(BuildContext context) async {
    final UserModel? me = usersCubit.currentUserModel;
    if (me == null) {
      showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
      return;
    }
    // The WHOLE project, before the form opens (H4g-2): on the API the list
    // row carries the addresses of its photographs but not the uploads behind
    // them, nor the fields the form does not show — and D4 replaces the row
    // wholesale, so a form built from the row would save a wipe.
    final AskedService? whole = await usersCubit.mineDetail(askedService);
    if (!context.mounted) return;
    if (whole == null) {
      showAlertToast('تعذّر فتح المشروع، حاول مرة أخرى', context);
      return;
    }
    await Navigator.of(context).push(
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
  }

  Future<void> _delete(BuildContext context) async {
    final int offers = askedService.applicationsCount;
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف المشروع',
      // The offers are named, because deleting throws away work other people
      // did and they should be told before rather than after.
      message: offers > 0
          ? 'على هذا المشروع ${offersCountLabel(offers)}. سيتم حذفه نهائياً ولا يمكن التراجع.'
          : 'سيتم حذف المشروع نهائياً ولا يمكن التراجع.',
      confirmText: 'حذف نهائي',
      confirmColor: Colors.red.shade700,
    );
    if (!confirmed || !context.mounted) return;
    final bool ok = await usersCubit.deleteAskedService(askedService);
    if (!context.mounted) return;
    if (ok) {
      showDoneToast('تم حذف المشروع', context);
    } else {
      showAlertToast(writeFailureText(usersCubit.lastRequestFailure, otherwise: 'تعذر حذف المشروع، حاول مرة أخرى'), context);
    }
  }
}
