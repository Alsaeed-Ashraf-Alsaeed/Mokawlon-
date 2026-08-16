import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/asked_service_status.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/profile_section.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/list_footer.dart';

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

class _MyRequestsPageState extends State<MyRequestsPage> {
  final ScrollController _scrollController = ScrollController();

  late UsersCubit _usersCubit;

  /// True from the moment a page is requested until it resolves.
  bool _paginating = false;

  /// Mirrors the cubit's terminal flags so the scroll listener stops firing
  /// once the list is exhausted or has failed.
  bool _completed = false;
  String? _error;

  AskedServiceFilter _filter = AskedServiceFilter.open;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _filter = _usersCubit.askedServicesFilter;
    _scrollController.addListener(_onScroll);
    _loadMore(reset: true);
  }

  @override
  void dispose() {
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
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

  Future<void> _loadMore({bool reset = false}) async {
    if (_paginating) return;
    _paginating = true;
    if (mounted) setState(() {});
    try {
      await _usersCubit.paginateAllAskedServices(filter: _filter, reset: reset);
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
    // The cubit clears the loaded list and the Firestore cursor together for a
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
      color: MyStyles.c1,
      child: SafeArea(
        bottom: false,
        child: BlocBuilder<UsersCubit, UserStates>(
          buildWhen: (previous, current) => current is CustomersAskedServices,
          builder: (context, states) {
            List<AskedService> all = _usersCubit.askedServices;
            if (states is CustomersAskedServices) {
              all = states.askedServices;
              _completed = states.completed;
              _error = states.error;
              _filter = states.filter;
            }

            final String? myPhone = _usersCubit.currentUserModel?.phone;
            final List<AskedService> requests = widget.onlyMine
                ? all.where((s) => s.customerPhone == myPhone).toList()
                : all;

            return Column(
              children: [
                SectionHeader(
                  title: widget.onlyMine ? 'طلباتي' : 'المشاريع المعروضة',
                ),
                _filterChips(),
                SizedBox(height: 8.h),
                if (requests.isEmpty && !_paginating)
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
                            endLabel: 'لا توجد طلبات أخرى',
                          );
                        }
                        return _RequestCard(
                          askedService: requests[idx],
                          usersCubit: _usersCubit,
                          isMine: requests[idx].customerPhone == myPhone,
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
  Widget _filterChips() {
    const Map<AskedServiceFilter, String> labels = <AskedServiceFilter, String>{
      AskedServiceFilter.open: 'المفتوحة',
      AskedServiceFilter.closed: 'المغلقة',
      AskedServiceFilter.all: 'الكل',
    };

    return SizedBox(
      height: 34.h,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: labels.entries.map((entry) {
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

  Widget _emptyState() {
    return Center(
      child: Padding(
        padding: HomeStyle.pagePadding,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.assignment_outlined,
              size: 46.r,
              color: MyStyles.c2.withValues(alpha: 0.6),
            ),
            SizedBox(height: 10.h),
            Text(
              widget.onlyMine
                  ? 'لا توجد طلبات خاصة بك حتى الآن'
                  : _filter == AskedServiceFilter.closed
                      ? 'لا توجد مشاريع مغلقة'
                      : 'لا توجد مشاريع معروضة حاليا',
              textAlign: TextAlign.center,
              style: HomeStyle.emptyState,
            ),
            if (widget.onCreateRequest != null) ...[
              SizedBox(height: 16.h),
              SizedBox(
                width: 200.w,
                child: ProfileActionButton(
                  text: 'أنشر طلبك',
                  icon: Icons.share,
                  onTap: widget.onCreateRequest!,
                ),
              ),
            ],
          ],
        ),
      ),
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
    return InkWell(
      borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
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
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
        decoration: HomeStyle.card(image: HomeStyle.texture),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Row(
              children: [
                AskedServiceStatusBadge(isOpen: askedService.isOpen),
                const Spacer(),
                Expanded(
                  flex: 5,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        askedService.customerName,
                        textAlign: TextAlign.end,
                        overflow: TextOverflow.ellipsis,
                        style: MyStyles.textsmall.copyWith(fontSize: 13.r),
                      ),
                      if (askedService.location.isNotEmpty)
                        Text(
                          askedService.location,
                          textAlign: TextAlign.end,
                          overflow: TextOverflow.ellipsis,
                          style: MyStyles.textsmall.copyWith(
                            fontSize: 11.r,
                            color: Colors.white60,
                          ),
                        ),
                    ],
                  ),
                ),
                SizedBox(width: 10.w),
                RemoteAvatar(
                  url: askedService.customerImageUrl,
                  radius: 22.r,
                  backgroundColor: Colors.black26,
                  fallbackAsset: 'assets/images/owner1.png',
                ),
              ],
            ),
            SizedBox(height: 10.h),
            Container(
              width: double.infinity,
              padding: EdgeInsets.all(8.r),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.28),
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Text(
                askedService.serviceDetails,
                textAlign: TextAlign.end,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: MyStyles.textsmall.copyWith(fontSize: 12.r),
              ),
            ),
            SizedBox(height: 8.h),
            Row(
              children: [
                // The owner can close the request from the list, without
                // opening it first — closing it is what stops the calls.
                if (isMine)
                  AskedServiceStatusToggle(
                    askedService: askedService,
                    compact: true,
                  ),
                const Spacer(),
                if (askedService.views > 0) ...[
                  Text(
                    '${askedService.views}',
                    style: MyStyles.textsmall
                        .copyWith(fontSize: 11.r, color: Colors.white70),
                  ),
                  SizedBox(width: 4.w),
                  Icon(Icons.visibility_outlined,
                      size: 14.r, color: Colors.white70),
                  SizedBox(width: 12.w),
                ],
                if (askedService.applicationsCount > 0) ...[
                  Text(
                    '${askedService.applicationsCount} طلب تقديم',
                    style: MyStyles.textsmall.copyWith(
                      fontSize: 11.r,
                      color: Colors.white70,
                    ),
                  ),
                  SizedBox(width: 4.w),
                  Icon(Icons.how_to_reg,
                      size: 14.r, color: Colors.white70),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}
