import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import 'package:real_state/data/models/company_model.dart';

import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';

import '../../main.dart';



class WorkersByRatingPage extends StatefulWidget {
  const WorkersByRatingPage({
    Key? key,
  }) : super(key: key);


  @override
  State<WorkersByRatingPage> createState() => WorkersByRatingPageState();
}

class WorkersByRatingPageState extends State<WorkersByRatingPage> {
  TextEditingController serviceController = TextEditingController();
  var dropDownValue;


  bool wasPaginating = false;
  bool wasPaginatingAccordingToLocation = false;
  List<UserModel> workersByRatiings = [];
  ScrollController scrollController = ScrollController();
  late UsersCubit usersCubit;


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
    // One viewport of lookahead, instead of a flat 500px that fired long
    // before the user was near the end.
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
      await usersCubit.paginateAllWorkersByRatings(null);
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
    scrollPagination();
    usersCubit.emitWorkersByRatingStates();
    super.initState();
  }

  @override
  void dispose() {
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    super.dispose();
  }



  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SizedBox(
        height: 800.h,
        width: 400.w,
        child: Stack(
          children: [
            Container(
              color: Colors.white,
              padding: const EdgeInsets.only(),
              child: Center(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    SizedBox(height: 10.h),
                    Padding(
                      padding: EdgeInsets.fromLTRB(16.w, 6.h, 16.w, 6.h),
                      child: Row(
                        children: [
                          const Spacer(),
                          Text('الأفضل تقييماً', style: AppTheme.sectionTitle),
                          SizedBox(width: 8.w),
                          Container(
                              width: 3.w, height: 18.h, color: AppTheme.accent),
                        ],
                      ),
                    ),
                    BlocBuilder<UsersCubit, UserStates>(
                      buildWhen: ((previous, current) {
                        if (current is WorkersByRatingStates) {
                          return true;
                        } else {
                          return false;
                        }
                      }),
                      builder: (ctx, states) {
                        if (states is WorkersByRatingStates) {
                          workersByRatiings = states.workersByRating;
                          _completed = states.completed;
                          _hasError = states.error != null;

                          return Expanded(
                            child: ListView.separated(
                              controller: scrollController,
                              padding: EdgeInsets.zero,
                              itemBuilder: (ctx, idx) {
                                // Last row is the footer: loading / retry /
                                // "nothing more".
                                if (workersByRatiings.isNotEmpty &&
                                    idx == workersByRatiings.length) {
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
                                if (workersByRatiings.isEmpty) {
                                  return Center(
                                    child: Padding(
                                      padding: EdgeInsets.all(24.r),
                                      child: Text(
                                        'لا يوجد مقاولون مقيّمون بعد',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                            fontSize: 15.r,
                                            color: AppTheme.textSecondary),
                                      ),
                                    ),
                                  );
                                }
                                return ContractorCard(
                                  worker: workersByRatiings[idx],
                                  onTap: () {
                                    if (isGuestUser) {
                                      showToast(
                                          'الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',
                                          context: context);
                                      return;
                                    }
                                    Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (ctx) => EachWorkerPage(
                                            worker: workersByRatiings[idx]),
                                      ),
                                    );
                                  },
                                );
                              },
                              separatorBuilder: (ctx, idx) => Column(
                                children: [
                                  SizedBox(
                                    height: 15.h,
                                  ),
                                ],
                              ),
                              itemCount: workersByRatiings.isEmpty ? 1 : workersByRatiings.length + 1,
                            ),
                          );
                        } else {
                          return const Center(
                              child: Text('......   جاري التحميل '));
                        }
                      },
                    )
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

}
