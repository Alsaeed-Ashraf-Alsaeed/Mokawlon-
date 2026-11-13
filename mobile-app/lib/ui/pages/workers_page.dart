// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/arabic_text.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/place_picker.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';

class WorkersPage extends StatefulWidget {
  const WorkersPage({
    Key? key,
    this.job,
    this.location,
  }) : super(key: key);

  final String? job;
  final String? location;

  @override
  State<WorkersPage> createState() => _WorkersPageState();
}

class _WorkersPageState extends State<WorkersPage> with ReadsAgainWhenShown<WorkersPage> {
  /// Shown again, or a push heard while it is shown: the contractors read again as far as the list was walked,
  /// quietly, with the filters it shows ([UsersCubit.readWorkersAgain]).
  @override
  Future<void> readAgain() => usersCubit.readWorkersAgain(service: widget.job, location: _location);

  /// The active city filter; `null` means كل المناطق.
  ///
  /// Was two shadowing pieces of state — an untyped `dropDownValue` holding the
  /// picked label and a *reassigned* `widget.location` holding the query value.
  /// Writing to a widget field is discarded the moment the parent rebuilds, and
  /// the two disagreed about 'الكل' (the label kept it, the query nulled it),
  /// so different call sites read different filters.
  String? _location;

  final TextEditingController _nameController = TextEditingController();

  /// A free-text filter over the contractors already loaded.
  ///
  /// The directory could only be narrowed by trade and city, so somebody who
  /// had been given a name — the way most contractors are actually found in
  /// this market — had no way to look it up. Folded through `normalizeArabic`,
  /// so "عبدالله" is found by "عبد الله" spelled either way.
  ///
  /// Client-side over the loaded pages, for the same reason the request feed's
  /// search is: C1 takes no text query, as Firestore had no substring search.
  String _nameQuery = '';

  bool wasPaginating = false;
  bool wasPaginatingAccordingToLocation = false;
  List<UserModel> workers = [];
  ScrollController scrollController = ScrollController();
  late UsersCubit usersCubit;

  List<UserModel> _applyNameQuery(List<UserModel> source) {
    final String needle = normalizeArabic(_nameQuery.trim());
    if (needle.isEmpty) return source;
    return source
        .where((UserModel w) => normalizeArabic(w.name).contains(needle))
        .toList();
  }

  void _clearNameQuery() {
    _nameController.clear();
    setState(() => _nameQuery = '');
  }

  Future<void> paginateAccordingToServiceAndLocation() async {
    _arriving = <String>{};
    await usersCubit.paginateAllWorkersByServiceAndLocation(
        service: widget.job, location: _location, reset: true);
  }

  /// Mirrors the cubit's terminal flags so the listener stops re-requesting an
  /// exhausted or failed list. Without them every scroll tick past the end
  /// re-fetched the same finished page — a billed read per tick.
  bool _completed = false;
  bool _hasError = false;

  /// Fewest rows the list settles for while more pages exist.
  ///
  /// The name search filters *loaded* pages, so a fetch of
  /// [ContractorsReads.pageSize] contractors can leave one or two matches on
  /// screen — which reads as "that's everyone" when the match the user wants is
  /// sitting unfetched on the next page. While the visible list is shorter
  /// than this and the server has more, the page keeps fetching on its own.
  static const int _minVisibleRows = 7;

  /// Auto-fetches spent on the current shortfall, capped by
  /// [_maxAutoFillRounds] so a search with no match anywhere cannot walk the
  /// whole collection unattended. The footer's "عرض المزيد" re-arms it.
  int _autoFillRounds = 0;
  static const int _maxAutoFillRounds = 3;

  /// Fetches another page after this frame when the filtered list is starving.
  ///
  /// Called from `build`, so the actual load is deferred to a post-frame
  /// callback — calling the cubit mid-build would emit a state into the tree
  /// being built.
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

  /// Stays synchronous. The old body was `async`, so it could resume after the
  /// controller was disposed and then touch `.position`, which throws.
  void _onScroll() {
    if (wasPaginating || _completed || _hasError) return;
    if (!scrollController.hasClients) return;

    final ScrollPosition position = scrollController.position;
    // One viewport of lookahead. The old flat 500px was tuned when a page held
    // a handful of rows; at the current page size it fired long before the user
    // was near the end and pre-bought pages nobody scrolled to.
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }

    _loadMore();
  }

  /// The contractors that arrived in the last page, so only they animate in.
  ///
  /// «عرض المزيد» adds to the list; it does not replace it. So the rows already
  /// on screen must stay exactly where they are and exactly as they look —
  /// re-running the entrance over the whole list would make an append read as a
  /// reload, which is the behaviour this replaced. Keyed by phone rather than
  /// by index because the name search filters the loaded pages, and an index
  /// watermark shifts under it.
  Set<String> _arriving = <String>{};

  Future<void> _loadMore() async {
    if (wasPaginating) return;
    wasPaginating = true;
    if (mounted) setState(() {});
    final Set<String> before =
        workers.map((UserModel w) => w.phone).toSet();
    try {
      await usersCubit.paginateAllWorkersByServiceAndLocation(
          service: widget.job, location: _location);
    } finally {
      wasPaginating = false;
      if (mounted) {
        setState(() {
          _arriving = usersCubit.workers
              .map((UserModel w) => w.phone)
              .where((String phone) => !before.contains(phone))
              .toSet();
        });
      }
    }
  }

  void scrollPagination() {
    scrollController.addListener(_onScroll);
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    // Normalised, not taken raw: `location` is a public constructor
    // parameter and 'الكل' is the obvious value to hand it, which as a
    // literal filter matches nothing.
    _location = AllCities.placeOrNull(widget.location);
    usersCubit.paginateAllWorkersByServiceAndLocation(
      service: widget.job,
      location: _location,
      reset: true,
    );
    scrollPagination();
    super.initState();
  }

  @override
  void dispose() {
    _nameController.dispose();
    usersCubit.resetWorkersWhenDisposeWorkersPage();
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    super.dispose();
  }

  void setTheState() {
    setState(() {});
  }

  /// Widens the filter back to every region, from the empty state's action.
  Future<void> _clearCityFilter() async {
    setState(() {
      _location = null;
      wasPaginatingAccordingToLocation = true;
      _completed = false;
      _hasError = false;
      // A new filter replaces the list; nothing in it is "arriving".
      _arriving = <String>{};
    });

    await usersCubit.paginateAllWorkersByServiceAndLocation(
      service: widget.job,
      location: null,
      reset: true,
    );

    if (!mounted) return;
    setState(() => wasPaginatingAccordingToLocation = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, widget.job ?? 'المقاولون'),
      body: SafeArea(
        top: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _filterBar(),
            _nameSearchField(),
            Expanded(
              child: BlocBuilder<UsersCubit, UserStates>(
                buildWhen: (previous, current) => current is WorkersStates,
                builder: (ctx, states) {
                  if (states is! WorkersStates) {
                    // A skeleton in the shape of the contractor cards that are
                    // about to land, rather than a spinner in the middle of an
                    // empty page: the layout does not jump when the data
                    // arrives, and the wait reads as this list loading rather
                    // than as the app hanging.
                    return const SkeletonList();
                  }
                  workers = states.workers;
                  _completed = states.completed;
                  _hasError = states.error != null;

                  final List<UserModel> visible = _applyNameQuery(workers);
                  _autoFillIfStarved(visible.length);

                  // The empty-state art replaces the list only when the list is
                  // genuinely finished. While more pages may exist the ListView
                  // stays mounted so its footer — and the "عرض المزيد" fallback
                  // inside it — remains reachable: an empty list has nothing to
                  // scroll, so the scroll listener can never fire, and without a
                  // visible control there is no way to reach the next page.
                  if (visible.isEmpty &&
                      !wasPaginating &&
                      _completed &&
                      !_hasError) {
                    // Names which filter emptied the list. "لا يوجد مقاولون
                    // لهذه الخدمة" under an active name search would be a false
                    // statement about the trade.
                    if (_nameQuery.trim().isNotEmpty) {
                      return AppEmptyState(
                        icon: Icons.person_search_outlined,
                        title: 'لا يوجد مقاول بهذا الاسم في القائمة المحمّلة',
                        message: 'جرّب اسمًا آخر، أو حمّل المزيد من المقاولين.',
                        actionLabel: 'مسح البحث',
                        onAction: _clearNameQuery,
                      );
                    }
                    return AppEmptyState(
                      icon: Icons.engineering_outlined,
                      title: 'لا يوجد مقاولون لهذه الخدمة حالياً',
                      message: _location == null
                          ? 'جرب خدمة أخرى، أو عد لاحقاً — يسجل مقاولون جدد باستمرار.'
                          : 'لا يوجد مقاولون لهذه الخدمة في ${_location!}. جرب اختيار كل المناطق.',
                      actionLabel: _location == null ? null : 'كل المناطق',
                      onAction:
                          _location == null ? null : () => _clearCityFilter(),
                    );
                  }

                  return ListView.separated(
                    controller: scrollController,
                    padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 20.h),
                    itemCount: visible.length + 1,
                    separatorBuilder: (ctx, idx) => SizedBox(height: 10.h),
                    itemBuilder: (ctx, idx) {
                      if (idx == visible.length) {
                        return ListEndFooter(
                          loading: wasPaginating,
                          completed: _completed,
                          error: _hasError
                              ? 'تعذر تحميل المزيد من المقاولين'
                              : null,
                          onRetry: _loadMore,
                          onLoadMore: () {
                            _autoFillRounds = 0;
                            _loadMore();
                          },
                          endLabel: 'لا يوجد مقاولون آخرون',
                        );
                      }
                      final UserModel worker = visible[idx];
                      // Only the rows that just arrived animate. Their stagger
                      // counts from the first of them, not from the top of the
                      // list — otherwise page four would open with a two-second
                      // delay before its first row appeared.
                      final bool arriving = _arriving.contains(worker.phone);
                      final int arrivalIndex = arriving
                          ? visible
                              .take(idx)
                              .where((UserModel w) => _arriving.contains(w.phone))
                              .length
                          : 0;
                      final Widget card = ContractorCard(
                        worker: worker,
                        // Opens for a guest too.
                        //
                        // It used to answer every guest with "الرجاء تسجيل
                        // الدخول للوصول إلى هذه الصفحة" and go nowhere, and
                        // the same wall stood on the rated-contractors
                        // carousel, the requests carousel, the requests board
                        // and the contractor behind a gallery photo. Four of
                        // the five things on the home screen were a toast.
                        //
                        // That is what App Review met, and Guideline 4.2.2 is
                        // what came back: "limited or no user-facing
                        // interactive features". It was not a fair reading of
                        // the app, but it was a fair reading of what the app
                        // let them do — a visitor could open a goods listing
                        // and nothing else.
                        //
                        // Nothing was being protected. `firestore.rules` had
                        // `match /users/{phone} { allow read: if true }`, so
                        // the document was public either way, and
                        // [EachWorkerPage] has always been written for a
                        // guest: `loadHire` returns early for one, the review
                        // composer is hidden, and «مراسلة» asks for
                        // sign-in at the point of contact. Sign-in is gated
                        // where it earns something — reaching a phone number,
                        // posting, quoting, messaging — not at the door.
                        onTap: () {
                          Navigator.of(context).push(
                            MaterialPageRoute<void>(
                              builder: (ctx) => EachWorkerPage(worker: worker),
                            ),
                          );
                        },
                      );
                      if (!arriving) return card;
                      // Keyed by phone so the entrance belongs to this
                      // contractor rather than to this row position: without
                      // the key the ListView would hand the animation state of
                      // row 24 to whoever lands at row 24 next, and a row that
                      // has already settled would replay it on scroll-back.
                      return EntranceAnimation(
                        key: ValueKey<String>('arrive-${worker.phone}'),
                        index: arrivalIndex,
                        horizontal: false,
                        child: card,
                      );
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// City filter, on the page itself rather than inside a dark banner.
  Widget _nameSearchField() {
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 4.h, 14.w, 6.h),
      child: TextField(
        controller: _nameController,
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 13.r, color: AppTheme.textPrimary),
        onChanged: (String value) => setState(() {
          _nameQuery = value;
          // A new needle is a new shortfall; give it its own fetch budget.
          _autoFillRounds = 0;
        }),
        decoration: InputDecoration(
          isDense: true,
          hintText: 'ابحث باسم المقاول',
          hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
          prefixIcon: Icon(Icons.person_search_outlined,
              size: 18.r, color: AppTheme.accent),
          suffixIcon: _nameQuery.isEmpty
              ? null
              : IconButton(
                  tooltip: 'مسح البحث',
                  icon:
                      Icon(Icons.close, size: 16.r, color: AppTheme.textFaint),
                  onPressed: _clearNameQuery,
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

  Widget _filterBar() {
    final bool isAll = _location == null;
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 8.h, 14.w, 4.h),
      child: Row(
        // The city chip leads and the spinner trails, so RTL puts the chip
        // against the right edge. See the `locale:` note in `main.dart`.
        children: [
          InkWell(
            borderRadius: BorderRadius.circular(12.r),
            onTap: _pickCity,
            child: Container(
              padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
              decoration: BoxDecoration(
                color: isAll ? Colors.grey.shade100 : AppTheme.tint,
                borderRadius: BorderRadius.circular(12.r),
                border: Border.all(
                    color: isAll ? AppTheme.border : AppTheme.accent),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.place_outlined,
                      size: 15.r, color: AppTheme.accent),
                  SizedBox(width: 4.w),
                  Text(
                    isAll ? 'كل المناطق' : _location!,
                    style: TextStyle(
                      fontSize: 13.r,
                      color: AppTheme.accent,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  SizedBox(width: 4.w),
                  Icon(Icons.keyboard_arrow_down,
                      size: 18.r, color: AppTheme.accent),
                ],
              ),
            ),
          ),
          const Spacer(),
          if (wasPaginatingAccordingToLocation)
            SizedBox(
              height: 18.r,
              width: 18.r,
              child: CircularProgressIndicator(
                  strokeWidth: 2, color: AppTheme.accent),
            ),
        ],
      ),
    );
  }

  /// المنطقة ← المدينة, drilled down rather than searched flat.
  ///
  /// The sheet this replaces offered all 139 places as one list, in which
  /// الدرعية and الرياض sat as peers a hundred rows apart — you could only find
  /// your own city if you already knew where the list had put it. No third
  /// rung: an account stores a city and no حي, so offering one would narrow to
  /// a field the documents do not carry.
  Future<void> _pickCity() async {
    final PlaceSelection? picked = await showPlacePicker(
      context,
      selected: PlaceSelection(city: _location ?? ''),
      // Without this the sheet has no widening rows, so a city filter once set
      // could never be cleared again.
      includeAll: true,
      districts: false,
    );
    if (picked == null || !mounted) return;

    setState(() {
      _location = AllCities.placeOrNull(picked.city);
      wasPaginatingAccordingToLocation = true;
      _completed = false;
      _hasError = false;
    });

    await usersCubit.paginateAllWorkersByServiceAndLocation(
      service: widget.job,
      location: _location,
      reset: true,
    );

    if (!mounted) return;
    setState(() => wasPaginatingAccordingToLocation = false);
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }
}
