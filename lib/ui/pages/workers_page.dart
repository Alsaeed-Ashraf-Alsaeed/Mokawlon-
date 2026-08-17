
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/city_picker.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';

class WorkersPage extends StatefulWidget {
  WorkersPage({
    Key? key,
    this.job,
    this.location,
  }) : super(key: key);
  String? job;
  String? location;

  @override
  State<WorkersPage> createState() => _WorkersPageState();
}

class _WorkersPageState extends State<WorkersPage> {
  TextEditingController serviceController = TextEditingController();
  var dropDownValue;

  TextEditingController locationController = TextEditingController();

  bool wasPaginating = false;
  bool wasPaginatingAccordingToLocation = false;
  List<UserModel> workers = [];
  ScrollController scrollController = ScrollController();
  late UsersCubit usersCubit;

  Future<void> paginateAccordingToServiceAndLocation() async {
    await usersCubit.paginateAllWorkersByServiceAndLocation(
        service: widget.job, location: dropDownValue, reset: true);
  }

  /// Mirrors the cubit's terminal flags so the listener stops re-requesting an
  /// exhausted or failed list. Without them every scroll tick past the end
  /// re-fetched the same finished page — a billed read per tick.
  bool _completed = false;
  bool _hasError = false;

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

  Future<void> _loadMore() async {
    if (wasPaginating) return;
    wasPaginating = true;
    if (mounted) setState(() {});
    try {
      await usersCubit.paginateAllWorkersByServiceAndLocation(
          service: widget.job, location: widget.location);
    } finally {
      wasPaginating = false;
      if (mounted) setState(() {});
    }
  }

  void scrollPagination() {
    scrollController.addListener(_onScroll);
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    usersCubit.paginateAllWorkersByServiceAndLocation(
      service: widget.job,
      location: widget.location,
      reset: true,
    );
    scrollPagination();
    super.initState();
  }

  @override
  void dispose() {
    usersCubit.resetWorkersWhenDisposeWorkersPage();
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    serviceController.dispose();
    locationController.dispose();
    super.dispose();
  }

  void setTheState() {
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, widget.job ?? 'المقاولون'),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _filterBar(),
          Expanded(
            child: BlocBuilder<UsersCubit, UserStates>(
              buildWhen: (previous, current) => current is WorkersStates,
              builder: (ctx, states) {
                if (states is! WorkersStates) {
                  return Center(
                      child: CircularProgressIndicator(color: AppTheme.accent));
                }
                workers = states.workers;
                _completed = states.completed;
                _hasError = states.error != null;

                // The empty-state art replaces the list only when the list is
                // genuinely finished. While more pages may exist the ListView
                // stays mounted so its footer — and the "عرض المزيد" fallback
                // inside it — remains reachable: an empty list has nothing to
                // scroll, so the scroll listener can never fire, and without a
                // visible control there is no way to reach the next page.
                if (workers.isEmpty &&
                    !wasPaginating &&
                    _completed &&
                    !_hasError) {
                  return Center(
                    child: Padding(
                      padding: EdgeInsets.all(24.r),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.engineering_outlined,
                              size: 46.r, color: AppTheme.accent),
                          SizedBox(height: 10.h),
                          Text(
                            'لا يوجد مقاولون لهذه الخدمة حالياً',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                                fontSize: 15.r, color: AppTheme.textSecondary),
                          ),
                        ],
                      ),
                    ),
                  );
                }

                return ListView.separated(
                  controller: scrollController,
                  padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 20.h),
                  itemCount: workers.length + 1,
                  separatorBuilder: (ctx, idx) => SizedBox(height: 10.h),
                  itemBuilder: (ctx, idx) {
                    if (idx == workers.length) {
                      return ListEndFooter(
                        loading: wasPaginating,
                        completed: _completed,
                        error: _hasError
                            ? 'تعذر تحميل المزيد من المقاولين'
                            : null,
                        onRetry: _loadMore,
                        onLoadMore: _loadMore,
                        endLabel: 'لا يوجد مقاولون آخرون',
                      );
                    }
                    return ContractorCard(
                      worker: workers[idx],
                      onTap: () {
                        if (isGuestUser) {
                          showToast(
                              'الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',
                              context: context);
                          return;
                        }
                        Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (ctx) =>
                                EachWorkerPage(worker: workers[idx]),
                          ),
                        );
                      },
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  /// City filter, on the page itself rather than inside a dark banner.
  Widget _filterBar() {
    final bool isAll = dropDownValue == null || dropDownValue == 'الكل';
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 8.h, 14.w, 4.h),
      child: Row(
        children: [
          if (wasPaginatingAccordingToLocation)
            SizedBox(
              height: 18.r,
              width: 18.r,
              child: CircularProgressIndicator(
                  strokeWidth: 2, color: AppTheme.accent),
            ),
          const Spacer(),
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
                  Icon(Icons.keyboard_arrow_down,
                      size: 18.r, color: AppTheme.accent),
                  SizedBox(width: 4.w),
                  Text(
                    isAll ? 'كل المناطق' : dropDownValue.toString(),
                    style: TextStyle(
                      fontSize: 13.r,
                      color: AppTheme.accent,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  SizedBox(width: 4.w),
                  Icon(Icons.place_outlined, size: 15.r, color: AppTheme.accent),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// The searchable sheet, instead of a bare DropdownButton listing every
  /// region with no way to search.
  Future<void> _pickCity() async {
    final String? picked = await showCityPicker(
      context,
      selected: dropDownValue?.toString(),
      // Without this the sheet has no 'الكل' row, so the `picked == 'الكل'`
      // branch below was unreachable and the city filter, once set, could
      // never be widened again.
      includeAll: true,
    );
    if (picked == null || !mounted) return;

    setState(() {
      dropDownValue = picked;
      widget.location = picked == 'الكل' ? null : picked;
      wasPaginatingAccordingToLocation = true;
      _completed = false;
      _hasError = false;
    });

    await usersCubit.paginateAllWorkersByServiceAndLocation(
      service: widget.job,
      location: widget.location,
      reset: true,
    );

    if (!mounted) return;
    setState(() => wasPaginatingAccordingToLocation = false);
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }
}
