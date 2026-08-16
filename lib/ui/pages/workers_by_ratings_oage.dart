import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import 'package:real_state/data/models/company_model.dart';

import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/my_style.dart';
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
                    Container(
                      alignment: AlignmentDirectional.center,
                      width: 400.w,
                      height: 100.h,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.only(
                          bottomRight: Radius.circular(20.r),
                          bottomLeft: Radius.circular(20.r),
                        ),
                        boxShadow: const [
                          BoxShadow(
                            color: Colors.black,
                            blurRadius: 8,
                            offset: Offset(6, 9),
                          ),
                        ],
                        image: const DecorationImage(
                          image: AssetImage(
                            'assets/images/back.jpg',
                          ),
                          fit: BoxFit.cover,
                        ),
                      ),
                      child: Column(
                        children: [
                          SizedBox(height: 50.h,),
                        ],
                      ),
                    ),
                    SizedBox(
                      height: 10.h,
                    ),
                    Text(
                      'المقاولون  ',
                      style: MyStyles.textMedium.copyWith(
                        color: MyStyles.c2,
                        fontSize: 25,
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
                                    endLabel: 'لا يوجد مقاولون آخرون',
                                  );
                                }
                                if (workersByRatiings.isEmpty) {
                                  return Center(
                                    child: Text(
                                      '\n\n\n .... لا يوجد أي مقاول لتنفيذ الخدمه حتي لأن...  \n',
                                      style: MyStyles.textMedium.copyWith(
                                          color: Colors.black54,
                                          fontSize: 20.r),
                                    ),
                                  );
                                } else {
                                  return InkWell(
                                    onTap: () {
                                      if(!isGuestUser){
                                        Navigator.of(context).push(
                                            MaterialPageRoute(
                                                builder: (ctx) => EachWorkerPage(
                                                    worker: workersByRatiings[idx])));
                                      }else{
                                        showToast('الرجاء تسجيل الدخول للوصول إلى هذه الصفحة',context: context);
                                      }


                                    },
                                    child: Column(
                                      mainAxisAlignment:
                                      MainAxisAlignment.start,
                                      children: [
                                        Container(
                                          margin: EdgeInsets.symmetric(
                                              horizontal: 10.r),
                                          padding: EdgeInsets.symmetric(
                                              horizontal: 10.r, vertical: 10.h),
                                          decoration: BoxDecoration(
                                            boxShadow: const [
                                              BoxShadow(
                                                  color: Colors.black,
                                                  blurRadius: 8,
                                                  offset: Offset(6, 9)),
                                            ],
                                            image: const DecorationImage(
                                              image: AssetImage(
                                                  'assets/images/back.jpg'),
                                              fit: BoxFit.cover,
                                            ),
                                            borderRadius:
                                            BorderRadius.circular(8.r),
                                            color: Colors.green,
                                          ),
                                          height: 195.h,
                                          width: 380.w,
                                          child: Row(
                                            mainAxisAlignment:
                                            MainAxisAlignment.end,
                                            children: [
                                              Column(
                                                mainAxisAlignment:
                                                MainAxisAlignment.start,
                                                crossAxisAlignment:
                                                CrossAxisAlignment.end,
                                                children: [
                                                  Container(
                                                    alignment:
                                                    AlignmentDirectional
                                                        .centerEnd,
                                                    width: 185.w,
                                                    height: 30.h,
                                                    child: Text(
                                                      workersByRatiings[idx].name,
                                                      style: MyStyles.textsmall.copyWith(fontSize: 13.r),
                                                      overflow:
                                                      TextOverflow.ellipsis,

                                                    ),
                                                  ),
                                                  SizedBox(
                                                    width: 185.w,
                                                    height: 25.h,
                                                    child: Text(
                                                      workersByRatiings[idx]
                                                          .services
                                                          .isEmpty
                                                          ? 'لم يقدم أي خدمات حتي الان'
                                                          : workersByRatiings[idx]
                                                          .services
                                                          .join(' * '),
                                                      style: MyStyles.textsmall
                                                          .copyWith(
                                                          color: Colors
                                                              .white54),
                                                      textAlign: TextAlign.end,
                                                      overflow:
                                                      TextOverflow.ellipsis,
                                                    ),
                                                  ),
                                                  Text(
                                                    workersByRatiings[idx].location,
                                                    style: MyStyles.textsmall
                                                        .copyWith(
                                                        color:
                                                        Colors.white54,fontSize: 13.r),
                                                  ),
                                                  Row(
                                                    children: [
                                                      Text(
                                                        workersByRatiings[idx]
                                                            .assessments
                                                            .isEmpty
                                                            ? ''
                                                            : ' نجمه ',
                                                        style: MyStyles
                                                            .textsmall
                                                            .copyWith(
                                                            color: Colors
                                                                .orangeAccent,
                                                            fontSize: 13.r),
                                                      ),
                                                      Text(
                                                        workersByRatiings[idx]
                                                            .assessments
                                                            .isEmpty
                                                            ? ''
                                                            : double.parse(workersByRatiings[
                                                        idx]
                                                            .commulativeRating!
                                                            .toStringAsPrecision(
                                                            2)
                                                            .toString())
                                                            .toString(),
                                                        style: MyStyles
                                                            .textsmall
                                                            .copyWith(
                                                            color: Colors
                                                                .orangeAccent,
                                                            fontSize: 13.r),
                                                      ),
                                                      SizedBox(
                                                        width: 5.w,
                                                      ),
                                                      workersByRatiings[idx]
                                                          .assessments
                                                          .isEmpty
                                                          ? Text(
                                                          'لا يوجد تقيمات حتي الأن',
                                                          style: MyStyles
                                                              .textsmall
                                                              .copyWith(
                                                              color: Colors
                                                                  .orangeAccent,
                                                              fontSize:
                                                              13.r))
                                                          : RatingBar.builder(
                                                        textDirection:
                                                        TextDirection
                                                            .rtl,
                                                        ignoreGestures:
                                                        true,
                                                        initialRating: double
                                                            .parse(workersByRatiings[
                                                        idx]
                                                            .commulativeRating!
                                                            .toStringAsPrecision(
                                                            1)),
                                                        itemSize: 20.r,
                                                        minRating: 0,
                                                        direction: Axis
                                                            .horizontal,
                                                        allowHalfRating:
                                                        true,
                                                        itemCount: 5,
                                                        itemPadding:
                                                        const EdgeInsets
                                                            .symmetric(
                                                            horizontal:
                                                            2.0),
                                                        itemBuilder:
                                                            (context,
                                                            _) =>
                                                            Icon(
                                                              Icons.star,
                                                              color: Colors
                                                                  .amber,
                                                              size: 10.r,
                                                            ),
                                                        onRatingUpdate:
                                                            (rating) {},
                                                      ),
                                                    ],
                                                  ),
                                                  Container(
                                                    alignment:
                                                    AlignmentDirectional
                                                        .centerEnd,
                                                    width: 185.w,
                                                    height: 30.h,
                                                    child: SelectableText(
                                                      workersByRatiings[idx].phone,
                                                      style: MyStyles.textsmall,
                                                    ),
                                                  ),
                                                  Container(
                                                    alignment:
                                                    AlignmentDirectional
                                                        .centerEnd,
                                                    width: 185.w,
                                                    height: 30.h,
                                                    child: SelectableText(
                                                      workersByRatiings[idx]
                                                          .date
                                                          .substring(0, 16),
                                                      style: MyStyles.textsmall
                                                          .copyWith(
                                                          fontSize: 12.r),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              SizedBox(
                                                width: 20.w,
                                              ),
                                              Container(
                                                height: 155.h,
                                                width: 140.w,
                                                clipBehavior:
                                                Clip.antiAliasWithSaveLayer,
                                                decoration: BoxDecoration(
                                                  borderRadius:
                                                  BorderRadius.circular(
                                                      10.r),
                                                ),
                                                child: workersByRatiings[idx]
                                                    .imageUrl
                                                    .isEmpty
                                                    ? Image.asset(
                                                    'assets/images/default.png')
                                                    : FadeInImage(
                                                  placeholder: const AssetImage(
                                                      'assets/images/loading2.gif'),
                                                  image: NetworkImage(
                                                    workersByRatiings[idx]
                                                        .imageUrl,
                                                  ),
                                                  fit: BoxFit.cover,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  );
                                }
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
