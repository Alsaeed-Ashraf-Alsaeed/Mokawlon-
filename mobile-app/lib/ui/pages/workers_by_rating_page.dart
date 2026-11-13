// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import 'package:real_state/data/models/company_model.dart';

import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';


class WorkersByRatingPage extends StatefulWidget {
  const WorkersByRatingPage({
    Key? key,
  }) : super(key: key);

  @override
  State<WorkersByRatingPage> createState() => WorkersByRatingPageState();
}

class WorkersByRatingPageState extends State<WorkersByRatingPage> with ReadsAgainWhenShown<WorkersByRatingPage> {
  /// Shown again, or a push heard while it is shown: the list read again as far as it was walked, quietly
  /// ([UsersCubit.readWorkersByRatingAgain]).
  @override
  Future<void> readAgain() => usersCubit.readWorkersByRatingAgain();

  TextEditingController serviceController = TextEditingController();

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
    // The page used to lean entirely on the home screen having fetched this
    // list at launch. When that launch fetch failed (offline blip) the page
    // opened onto "لا يوجد مقاولون مقيّمون بعد" — a false claim about the
    // marketplace — with no fetch of its own and no reachable retry. An
    // empty list here costs one page read to find out the truth.
    if (usersCubit.workersByRating.isEmpty) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _loadMore();
      });
    } else {
      // Opened over the rows the cubit holds — the home carousel's, as fresh as the home was last shown: drawn at once,
      // and read again behind them (the owner, 12 Nov 2026: «update any page you navigate to it»).
      usersCubit.readWorkersByRatingAgain();
    }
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
    // Was a `SizedBox(height: 800.h, width: 400.w)` wrapping a single-child
    // Stack: a hard-coded page size that ignores the real viewport, so on a
    // short screen the list ran off the bottom and on a tall one it stopped
    // early. The Stack held one child and the Center did nothing.
    //
    // It also had no app bar at all, while being pushed from the feed's
    // "عرض المزيد" — the same gap that was already fixed on the projects page.
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الأفضل تقييماً'),
      body: SafeArea(
        top: false,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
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
                          if (wasPaginating) {
                            return const Padding(
                              padding: EdgeInsets.only(top: 24),
                              child: SkeletonList(),
                            );
                          }
                          if (_hasError) {
                            // A failed fetch must not read as "the platform
                            // has no rated contractors".
                            return AppEmptyState(
                              icon: Icons.wifi_off,
                              title: 'تعذر تحميل المقاولين',
                              message:
                                  'تحقق من اتصالك بالإنترنت ثم أعد المحاولة.',
                              actionLabel: 'إعادة المحاولة',
                              onAction: _loadMore,
                              tone: EmptyStateTone.error,
                            );
                          }
                          return const AppEmptyState(
                            icon: Icons.star_outline,
                            title: 'لا يوجد مقاولون مقيّمون بعد',
                            message: 'بمجرد أن يقيّم العملاء المقاولين '
                                'سيظهر هنا أفضلهم تقييماً.',
                          );
                        }
                        return EntranceAnimation(
                          index: idx,
                          horizontal: false,
                          child: ContractorCard(
                            worker: workersByRatiings[idx],
                            // Open to guests, for the reasons set out on the
                            // same tap handler in `workers_page.dart`.
                            onTap: () {
                              Navigator.of(context).push(
                                MaterialPageRoute<void>(
                                  builder: (ctx) => EachWorkerPage(
                                      worker: workersByRatiings[idx]),
                                ),
                              );
                            },
                          ),
                        );
                      },
                      separatorBuilder: (ctx, idx) => Column(
                        children: [
                          SizedBox(
                            height: 15.h,
                          ),
                        ],
                      ),
                      itemCount: workersByRatiings.isEmpty
                          ? 1
                          : workersByRatiings.length + 1,
                    ),
                  );
                }
                // Was the literal text '......   جاري التحميل'.
                return const Expanded(child: SkeletonList());
              },
            )
          ],
        ),
      ),
    );
  }
}
