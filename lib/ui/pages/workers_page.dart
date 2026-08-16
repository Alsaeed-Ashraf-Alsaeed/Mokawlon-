
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_rating_bar/flutter_rating_bar.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/styles/my_style.dart';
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
      body: SizedBox(
        height: 800.h,
        width: 400.w,
        child: Stack(
          children: [
            Container(
              color: MyStyles.c1,
              padding: const EdgeInsets.only(),
              child: Center(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.only(
                          bottomRight: Radius.circular(20.r),
                          bottomLeft: Radius.circular(20.r),
                        ),
                        boxShadow: [
                          BoxShadow(
                              color: Colors.black.withOpacity(0.70),
                              blurRadius: 4,
                              offset: const Offset(6, 7)),
                        ],
                        image: const DecorationImage(
                          filterQuality: FilterQuality.low,
                          image: AssetImage(
                            'assets/images/back.jpg',
                          ),
                          fit: BoxFit.cover,
                        ),
                      ),
                      child: Column(
                        children: [
                          SizedBox(
                            height: 40.h,
                          ),
                          SizedBox(
                            height: 10.h,
                          ),
                          Row(
                            mainAxisAlignment: MainAxisAlignment.end,
                            children: [
                              SizedBox(width: 10.w),
                              if (wasPaginatingAccordingToLocation)
                                const CircularProgressIndicator(
                                  color: Colors.white,
                                ),
                              SizedBox(
                                width: 10.w,
                              ),
                              buildDropdownButtonCities(),
                              SizedBox(width: 10.w),
                            ],
                          ),
                          SizedBox(
                            height: 20.h,
                          ),
                        ],
                      ),
                    ),
                    SizedBox(
                      height: 10.h,
                    ),
                    FittedBox(
                      child: Text(
                        'المقاولون  ',
                        style: MyStyles.textMedium.copyWith(
                          color: MyStyles.c2,
                          fontSize: 25,
                        ),
                      ),
                    ),
                    BlocBuilder<UsersCubit, UserStates>(
                      buildWhen: ((previous, current) {
                        if (current is WorkersStates) {
                          return true;
                        } else {
                          return false;
                        }
                      }),
                      builder: (ctx, states) {
                        if (states is WorkersStates) {
                          workers = states.workers;
                          _completed = states.completed;
                          _hasError = states.error != null;
                          return Expanded(
                            child: ListView.separated(
                              physics: const AlwaysScrollableScrollPhysics(),
                              shrinkWrap: true,
                              primary: false,
                              addAutomaticKeepAlives: true,
                              controller: scrollController,
                              padding: EdgeInsets.zero,
                              itemBuilder: (ctx, idx) {
                                // Last row is the footer: loading / retry /
                                // "nothing more", so the end of the list is
                                // never mistaken for a stalled one.
                                if (workers.isNotEmpty &&
                                    idx == workers.length) {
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
                                if (workers.isEmpty) {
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
                                                    worker: workers[idx])));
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
                                              horizontal: 5.r, vertical: 7.h),
                                          decoration: BoxDecoration(
                                            boxShadow: [
                                              BoxShadow(
                                                  color: Colors.black
                                                      .withOpacity(0.70),
                                                  blurRadius: 4,
                                                  offset: const Offset(6, 7))
                                            ],
                                            image: const DecorationImage(
                                              filterQuality: FilterQuality.low,
                                              image: AssetImage(
                                                  'assets/images/back.jpg'),
                                              fit: BoxFit.cover,
                                            ),
                                            borderRadius:
                                                BorderRadius.circular(8.r),
                                            color: Colors.green,
                                          ),
                                          height: 220.h,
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
                                                    width: 190.w,
                                                    height: 30.h,
                                                    child: Text(
                                                      workers[idx].name,
                                                      style: MyStyles.textsmall,
                                                      overflow:
                                                          TextOverflow.ellipsis,
                                                      textDirection: TextDirection.rtl,
                                                    ),
                                                  ),
                                                  SizedBox(
                                                    width: 185.w,
                                                    height: 25.h,
                                                    child: Text(
                                                      workers[idx]
                                                              .services
                                                              .isEmpty
                                                          ? 'لم يقدم أي خدمات حتي الان'
                                                          : workers[idx]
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
                                                  FittedBox(
                                                    fit: BoxFit.contain,
                                                    child: Text(
                                                      workers[idx].location,
                                                      style: MyStyles.textsmall
                                                          .copyWith(
                                                              color:
                                                                  Colors.white54),
                                                    ),
                                                  ),
                                                  Row(
                                                    children: [
                                                      Text(
                                                        workers[idx]
                                                                .assessments
                                                                .isEmpty
                                                            ? ''
                                                            : ' نجمه ',
                                                        style: MyStyles
                                                            .textsmall
                                                            .copyWith(
                                                                color: Colors
                                                                    .orangeAccent,
                                                                fontSize: 20.r),
                                                      ),
                                                      Text(
                                                        workers[idx]
                                                                .assessments
                                                                .isEmpty
                                                            ? ''
                                                            : double.parse(workers[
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
                                                                fontSize: 18.r),
                                                      ),
                                                      SizedBox(
                                                        width: 5.w,
                                                      ),
                                                      workers[idx]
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
                                                                          15.r))
                                                          : RatingBar.builder(
                                                              textDirection:
                                                                  TextDirection
                                                                      .rtl,
                                                              ignoreGestures:
                                                                  true,
                                                              initialRating: double
                                                                  .parse(workers[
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
                                                      workers[idx].phone,
                                                      style: MyStyles.textsmall.copyWith(fontSize: 14.r),
                                                    ),
                                                  ),
                                                  const Expanded(child: SizedBox()),
                                                  Container(
                                                    alignment:
                                                        AlignmentDirectional
                                                            .centerStart,
                                                    width: 220.w,
                                                    height: 30.h,
                                                    child: Text(
                                                      workers[idx]
                                                          .date
                                                          .substring(0, 16),
                                                      style: MyStyles.textsmall
                                                          .copyWith(
                                                              fontSize: 9.r),
                                                    ),
                                                  ),
                                                ],
                                              ),
                                              SizedBox(
                                                width: 10.w,
                                              ),
                                              Container(
                                                height: 180.h,
                                                width: 130.w,
                                                clipBehavior:
                                                    Clip.antiAliasWithSaveLayer,
                                                decoration: BoxDecoration(
                                                  color: Colors.black26,
                                                  borderRadius:
                                                      BorderRadius.circular(
                                                          10.r),
                                                ),
                                                child: workers[idx]
                                                        .imageUrl
                                                        .isEmpty
                                                    ? Image.asset(
                                                        filterQuality:
                                                            FilterQuality.low,
                                                        'assets/images/default.png')
                                                    : Image.network(
                                                        workers[idx].imageUrl,
                                                        fit: BoxFit.cover,
                                                        filterQuality:
                                                            FilterQuality.low,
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
                              itemCount: workers.isEmpty ? 1 : workers.length + 1,
                            ),
                          );
                        } else {
                          return Center(
                              child: CircularProgressIndicator(
                            color: MyStyles.c2,
                          ));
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

  Widget buildDropdownButtonCities() {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 20.r),
      alignment: AlignmentDirectional.centerEnd,
      width: 250.w,
      height: 40.h,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10.r),
        color: Colors.black54,
      ),
      child: DropdownButton(
          dropdownColor: MyStyles.c2,
          icon: Icon(
            Icons.arrow_drop_down_sharp,
            size: 30.r,
          ),
          alignment: AlignmentDirectional.centerEnd,
          value: dropDownValue,
          style: MyStyles.textsmall,
          hint: Text(
            '    أختر المنطقة',
            style: MyStyles.textsmall,
            textAlign: TextAlign.end,
          ),
          iconSize: 30.r,
          iconEnabledColor: Colors.white,
          items: AllCities.cities
              .map((e) => DropdownMenuItem(
                    value: e,
                    alignment: AlignmentDirectional.bottomEnd,
                    child: Text(e),
                  ))
              .toList(),
          onChanged: (val) {
            dropDownValue = val;

            setState(() {});
            widget.location = val.toString();
            if (val == 'الكل') {
              widget.location = null;
            }
            wasPaginatingAccordingToLocation = true;
            usersCubit.paginateAllWorkersByServiceAndLocation(
              service: widget.job,
              location: widget.location,
              reset: true,
            );
            wasPaginatingAccordingToLocation = false;
            setState(() {});
          }),
    );
  }
}
