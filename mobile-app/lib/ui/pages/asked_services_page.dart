// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:real_state/data/api/api_messages.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/project_card.dart';

import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/my_style.dart';
import 'full_asked_service_page.dart';
import '../widgets/applications_section.dart' show cancelProjectFromCard, kCancelProjectButton;
import '../widgets/reads_again_when_shown.dart';
import '../widgets/sponsored/board_ads.dart';
import '../../data/posted_since.dart';

/// The full list of published projects.
///
/// Rewritten onto [ProjectCard] and the white/green language the rest of the
/// app now uses. What it replaced was the last screen still drawing the old
/// look — a `back.jpg` banner with a heavy drop shadow over hand-rolled dark
/// slabs — and the divergence was not only visual:
///
///  * every card published the customer's phone number, with call and WhatsApp
///    buttons, to anyone signed in. The detail page stopped doing that when
///    apply→approve→chat shipped ("contact happens through the chat that
///    approval opens"); the list was simply never brought along, so the number
///    a customer gave us to receive an OTP was readable by every contractor on
///    the platform straight from the listing;
///  * `currentUserModel!.phone` ran for every row, and `currentUserModel` is
///    null for a signed-in user whose profile has not loaded yet — a null-check
///    crash on the whole list, not just the row;
///  * `date.substring(0, 16)` threw on any request whose stored date was
///    shorter than 16 characters;
///  * the end of the list was a bare spinner, so "loading", "that's all" and
///    "the fetch failed" were indistinguishable, and a failure had no retry;
///  * an empty result — which the المغلقة filter produces on a young account —
///    rendered as a blank screen.
class AskedServicesPage extends StatefulWidget {
  const AskedServicesPage({Key? key}) : super(key: key);

  @override
  State<AskedServicesPage> createState() => _AskedServicesPageState();
}

class _AskedServicesPageState extends State<AskedServicesPage> with ReadsAgainWhenShown<AskedServicesPage> {
  /// Shown again (a project above it closed) or a push heard while it is on screen: the board read again as far as it
  /// was walked, quietly ([UsersCubit.readAskedServicesAgain]).
  @override
  Future<void> readAgain() async {
    // The adverts between the projects are read again beside the rows ([SponsoredCubit.loadStrip]).
    unawaited(context.read<SponsoredCubit>().loadStrip(reset: true));
    if (wasPaginating) return;
    wasPaginating = true;
    if (mounted) setState(() {});
    try {
      await usersCubit.readAskedServicesAgain(filter: _filter, since: _since);
    } finally {
      wasPaginating = false;
      if (mounted) setState(() {});
    }
  }

  List<AskedService> askedServies = [];

  /// Where the adverts stand among the projects, and which one each slot was given.
  final BoardAdSlots _ads = BoardAdSlots();
  ScrollController scrollController = ScrollController();

  /// True from the moment a page is requested until it resolves.
  ///
  /// It used to be set and cleared around a call that was never awaited, so it
  /// was `false` again before the fetch had even started and guarded nothing.
  bool wasPaginating = false;

  /// Mirrors the last state so the scroll listener can stop firing once the
  /// list is exhausted or has failed, instead of re-requesting on every tick.
  bool _completed = false;
  bool _hasError = false;

  AskedServiceFilter _filter = AskedServiceFilter.open;

  /// The "posted within" window. Narrows the server query, unlike the
  /// open/closed chips above it, which are still a post-filter until the
  /// `isOpen` backfill lands — see `paginateAskedServices`.
  PostedSince _since = kAnyTime;

  late UsersCubit usersCubit;

  void _onScroll() {
    // The listener must stay synchronous: an `async` body can resume after the
    // controller is disposed and then touch `.position`, which throws.
    if (wasPaginating || _completed || _hasError) return;
    if (!scrollController.hasClients) return;

    final ScrollPosition position = scrollController.position;
    // Roughly one screen from the bottom. The old trigger was a flat 500px,
    // tuned back when a page held 3 items; with 15 per page it fired long
    // before the user was anywhere near the end and pre-bought pages nobody
    // ever scrolled to.
    final double threshold =
        position.maxScrollExtent - position.viewportDimension;
    if (position.pixels < threshold) return;

    _loadMore();
  }

  Future<void> _loadMore({bool reset = false}) async {
    if (wasPaginating) return;
    wasPaginating = true;
    if (mounted) setState(() {});
    try {
      await usersCubit.paginateAllAskedServices(
          filter: _filter, since: _since, reset: reset);
    } finally {
      wasPaginating = false;
      if (mounted) setState(() {});
    }
  }

  Future<void> _changeSince(PostedSince since) async {
    if (since == _since) return;
    setState(() {
      _since = since;
      _completed = false;
      _hasError = false;
    });
    // Same reasoning as `_changeFilter`: a new window is a new query, so the
    // list and the cursor are dropped together.
    _ads.reset();
    await _loadMore(reset: true);
    if (!mounted) return;
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }

  /// The windows, as a scrolling strip under the open/closed chips. Mirrors
  /// `SinceSelect` on the site; the labels are shared through
  /// `data/posted_since.dart`.
  Widget _buildSinceSelector() {
    return SizedBox(
      height: 32.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsetsDirectional.symmetric(horizontal: 12.w),
        children: kPostedSinceOptions.map((PostedSince option) {
          final bool selected = option == _since;
          return Padding(
            padding: EdgeInsetsDirectional.only(end: 6.w),
            child: InkWell(
              borderRadius: BorderRadius.circular(20.r),
              onTap: wasPaginating ? null : () => _changeSince(option),
              child: Container(
                alignment: Alignment.center,
                padding: EdgeInsetsDirectional.symmetric(horizontal: 12.w),
                decoration: BoxDecoration(
                  color: selected ? MyStyles.c2.withValues(alpha: 0.12)
                                  : Colors.transparent,
                  borderRadius: BorderRadius.circular(20.r),
                  border: Border.all(
                    color: selected ? MyStyles.c2 : MyStyles.c2.withValues(alpha: 0.3),
                  ),
                ),
                child: Text(
                  option.label,
                  style: MyStyles.textsmall.copyWith(
                    fontSize: 11.r,
                    color: MyStyles.c2,
                    fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Future<void> _changeFilter(AskedServiceFilter filter) async {
    if (filter == _filter) return;
    setState(() {
      _filter = filter;
      _completed = false;
      _hasError = false;
    });
    // The cubit clears the loaded list and the cursor together for a
    // new filter; keeping the old cursor would page straight past the newest
    // matching requests.
    _ads.reset();
    await _loadMore(reset: true);
    if (!mounted) return;
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    scrollController.addListener(_onScroll);
    // The group of adverts the board takes turns from: one read, kept five minutes.
    unawaited(context.read<SponsoredCubit>().loadStrip());
    // The page renders off a `CustomersAskedServices` state, and whatever the
    // cubit emitted last is usually some other screen's. Nothing here asked for
    // one, so arriving from anywhere but the feed left the page on its spinner
    // forever. Re-emit what is already loaded — free — and only ask the server
    // when there is genuinely nothing to show.
    if (usersCubit.askedServices.isEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _loadMore(reset: true);
      });
    } else {
      usersCubit.emitAskedServicesStates();
    }
    super.initState();
  }

  @override
  void dispose() {
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    super.dispose();
  }

  /// The phone the app believes it is signed in as.
  ///
  /// Read from the cubit when the profile has loaded and from the cached
  /// `userPhone` otherwise, so ownership still resolves during the window in
  /// which `currentUserModel` is still null.
  String? get _myPhone =>
      isGuestUser ? null : (usersCubit.currentUserModel?.phone ?? userPhone);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      // The page is pushed from the feed's "عرض المزيد" and had no app bar at
      // all, so there was no visible way back out of it.
      appBar: AppTheme.appBar(context, 'المشاريع المعروضة'),
      body: SafeArea(
        top: false,
        child: BlocBuilder<UsersCubit, UserStates>(
          buildWhen: (previous, current) => current is CustomersAskedServices,
          builder: (context, states) {
            if (states is! CustomersAskedServices) {
              return const SkeletonList();
            }

            askedServies = states.askedServices;
            // Mirror the cubit's terminal flags onto the scroll listener.
            // They were declared and read but never assigned, so once the list
            // was exhausted every scroll tick re-requested the same
            // already-finished page from Firestore.
            _completed = states.completed;
            _hasError = states.error != null;
            _filter = states.filter;

            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SizedBox(height: 10.h),
                // The board's two tabs, open and closed (0317, `RequestsReads` 1).
                _buildFilterSelector(),
                SizedBox(height: 8.h),
                _buildSinceSelector(),
                SizedBox(height: 8.h),
                Expanded(
                  // The empty-state art replaces the list only when the list is
                  // genuinely finished. While more pages may exist the ListView
                  // stays mounted so its footer — and the "عرض المزيد" fallback
                  // inside it — remains reachable: an empty list has nothing to
                  // scroll, so the scroll listener can never fire, and without a
                  // visible control there is no way to reach the next page.
                  child: askedServies.isEmpty &&
                          !wasPaginating &&
                          _completed &&
                          !_hasError
                      ? _emptyState()
                      // The adverts: one after every fifth project, none when there are none to show.
                      : BlocBuilder<SponsoredCubit, SponsoredStates>(
                          buildWhen: (SponsoredStates previous, SponsoredStates current) =>
                              current is SponsoredStripState,
                          builder: (BuildContext context, SponsoredStates _) {
                            final SponsoredCubit sponsored = context.read<SponsoredCubit>();
                            final List<SponsoredAd> group = sponsored.visibleStrip;
                            final bool ads = group.isNotEmpty;
                            _ads.follow(askedServies.isEmpty ? null : askedServies.first.apiId, askedServies.length);
                            final int rowCount = BoardAdSlots.rows(askedServies.length, ads: ads);
                            return ListView.separated(
                              physics: const AlwaysScrollableScrollPhysics(),
                              controller: scrollController,
                              padding: EdgeInsets.fromLTRB(14.w, 8.h, 14.w, 20.h),
                              // One extra row for the end-of-list footer.
                              itemCount: rowCount + 1,
                              // Wider than the padding inside a card, so the space
                              // between two projects reads as a gap between cards
                              // and not as more of the same card.
                              separatorBuilder: (ctx, idx) =>
                                  SizedBox(height: 16.h),
                              itemBuilder: (ctx, idx) {
                                if (idx == rowCount) {
                                  return ListEndFooter(
                                    loading: wasPaginating,
                                    completed: _completed,
                                    error: _hasError
                                        ? 'تعذر تحميل المزيد من المشاريع'
                                        : null,
                                    onRetry: () => _loadMore(),
                                    onLoadMore: () => _loadMore(),
                                    endLabel: 'لا توجد مشاريع أخرى',
                                  );
                                }
                                final int? at = BoardAdSlots.listingAt(idx, ads: ads);
                                final int slot = BoardAdSlots.slotOf(idx);
                                return EntranceAnimation(
                                  index: idx,
                                  horizontal: false,
                                  child: at == null
                                      ? BoardAdTile(
                                          key: ValueKey<String>('board-ad-$slot'),
                                          ad: _ads.adFor(slot, group, sponsored),
                                          padding: EdgeInsets.zero,
                                        )
                                      : _row(askedServies[at]),
                                );
                              },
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

  Widget _row(AskedService askedService) {
    final String? me = _myPhone;
    final bool isMine = me != null && askedService.customerPhone == me;
    // Its customer's alone: a moderator's takedown is the queue's (D21). While the work is under way the server refuses a
    // delete (`request_hired`, «ألغِ المشروع أولًا»), so the card offers «إلغاء المشروع» in its place, as «مشاريعي»'s menu
    // does (the owner, 22 Nov 2026, «3-fix it»); once cancelled, «حذف» is back.
    final bool underWay = isMine && askedService.isInProgress;
    final bool canDelete = isMine && !underWay;
    // NO «تعديل» HERE (0511; the owner, 23 Nov 2026: «a user can't edit a project unless a moderator took it down»): the board
    // shows open and closed projects, which nobody edits. A project a moderator refused or took down is on no board; its
    // «عدّل وأعد الإرسال» is on «مشاريعي»'s card and the project's own page. The one-field dialog that used to sit here is gone.

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ProjectCard(
          askedService: askedService,
          // Open to guests, for the reasons set out on the same tap handler in
          // `workers_page.dart`.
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
        if (canDelete || underWay)
          Padding(
            padding: EdgeInsets.only(top: 6.h),
            child: Row(
              children: [
                if (canDelete)
                  _cardAction(
                    label: 'حذف',
                    icon: Icons.delete_outline,
                    color: Colors.red.shade700,
                    onTap: () => _confirmDelete(askedService),
                  ),
                if (underWay)
                  _cardAction(
                    label: kCancelProjectButton,
                    icon: Icons.cancel_outlined,
                    color: Colors.red.shade700,
                    onTap: () => _cancel(askedService),
                  ),
                const Spacer(),
              ],
            ),
          ),
      ],
    );
  }

  /// Owner controls as labelled buttons under the card.
  ///
  /// They used to be a bare red ✕ floating over the card's top-left corner,
  /// with no label and no counterpart for editing.
  Widget _cardAction({
    required String label,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
  }) {
    return InkWell(
      borderRadius: BorderRadius.circular(10.r),
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: color.withValues(alpha: 0.4)),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 15.r, color: color),
            SizedBox(width: 5.w),
            Text(
              label,
              style: TextStyle(
                fontSize: 12.r,
                color: color,
                fontWeight: FontWeight.bold,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _emptyState() {
    final String message = _filter == AskedServiceFilter.closed
        ? 'لا توجد مشاريع مغلقة'
        : _filter == AskedServiceFilter.open
            ? 'لا توجد مشاريع مفتوحة حالياً'
            : 'لا توجد مشاريع معروضة بعد';
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.assignment_outlined, size: 46.r, color: AppTheme.accent),
            SizedBox(height: 10.h),
            Text(
              message,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 15.r, color: AppTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _confirmDelete(AskedService askedService) async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppTheme.card,
        shape: RoundedRectangleBorder(borderRadius: AppTheme.radius),
        content: Text(
          'هل تريد حذف المشروع ؟',
          textAlign: TextAlign.center,
          textDirection: TextDirection.rtl,
          style: TextStyle(fontSize: 15.r, color: AppTheme.textPrimary),
        ),
        actionsAlignment: MainAxisAlignment.center,
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: Text('لا',
                style:
                    TextStyle(fontSize: 14.r, color: AppTheme.textSecondary)),
          ),
          ElevatedButton(
            style:
                ElevatedButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: Text('نعم',
                style: TextStyle(fontSize: 14.r, color: Colors.white)),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;

    final bool ok = await usersCubit.deleteAskedService(askedService);
    if (!mounted) return;
    if (!ok) showAlertToast(writeFailureText(usersCubit.lastRequestFailure, otherwise: 'تعذر حذف المشروع، حاول مرة أخرى'), context);
  }

  /// «إلغاء المشروع» under my own card while the work is under way ([cancelProjectFromCard]): the project page's two steps and
  /// door. Once it lands the card shows the project «ملغي», with «حذف» under it again.
  Future<void> _cancel(AskedService askedService) async {
    final bool ok = await cancelProjectFromCard(context, askedService);
    if (ok && mounted) setState(() {});
  }

  /// الكل / المفتوحة / المغلقة selector.
  ///
  /// The filter pipeline (enum, Firestore query, cubit cursor reset) already
  /// existed end to end; only this control was missing, so the page was pinned
  /// to المفتوحة with no way for the user to see anything else.
  ///
  /// No «الكل»: the board's two tabs, open and closed (0317), are two questions.
  Widget _buildFilterSelector() {
    final Map<AskedServiceFilter, String> labels = <AskedServiceFilter, String>{
      AskedServiceFilter.open: 'المفتوحة',
      AskedServiceFilter.closed: 'المغلقة',
    };

    return SizedBox(
      height: 34.h,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: labels.entries.map((entry) {
          final bool selected = entry.key == _filter;
          return Padding(
            padding: EdgeInsetsDirectional.symmetric(horizontal: 5.w),
            child: InkWell(
              borderRadius: BorderRadius.circular(20.r),
              onTap: wasPaginating ? null : () => _changeFilter(entry.key),
              child: Container(
                alignment: Alignment.center,
                padding: EdgeInsetsDirectional.symmetric(horizontal: 16.w),
                decoration: BoxDecoration(
                  color: selected ? MyStyles.c2 : Colors.transparent,
                  borderRadius: BorderRadius.circular(20.r),
                  border: Border.all(color: MyStyles.c2, width: 1),
                ),
                child: Text(
                  entry.value,
                  style: MyStyles.textsmall.copyWith(
                    fontSize: 13.r,
                    color: selected ? Colors.white : MyStyles.c2,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}
