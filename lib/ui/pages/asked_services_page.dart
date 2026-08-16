
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/my_style.dart';
import 'full_asked_service_page.dart';

class AskedServicesPage extends StatefulWidget {
  const AskedServicesPage({Key? key}) : super(key: key);

  @override
  State<AskedServicesPage> createState() => _AskedServicesPageState();
}

class _AskedServicesPageState extends State<AskedServicesPage> {
  List<AskedService> askedServies = [];
  ScrollController scrollController = ScrollController();
  TextEditingController editServiveController = TextEditingController();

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
    try {
      await usersCubit.paginateAllAskedServices(filter: _filter, reset: reset);
    } finally {
      wasPaginating = false;
    }
  }

  Future<void> _changeFilter(AskedServiceFilter filter) async {
    if (filter == _filter) return;
    setState(() {
      _filter = filter;
      _completed = false;
      _hasError = false;
    });
    // The cubit clears the loaded list and the Firestore cursor together for a
    // new filter; keeping the old cursor would page straight past the newest
    // matching requests.
    await _loadMore(reset: true);
    if (!mounted) return;
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }

  /// الكل / المفتوحة / المغلقة selector.
  ///
  /// The filter pipeline (enum, Firestore query, cubit cursor reset) already
  /// existed end to end; only this control was missing, so the page was pinned
  /// to المفتوحة with no way for the user to see anything else.
  Widget _buildFilterSelector() {
    const Map<AskedServiceFilter, String> labels = {
      AskedServiceFilter.all: 'الكل',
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
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    _filter = usersCubit.askedServicesFilter;
    scrollController.addListener(_onScroll);
    super.initState();
    // Contractors browse المفتوحة by default; anything else and they keep
    // calling customers who already hired someone.
    //
    // `reset: true`, not `usersCubit.askedServicesFilter != _filter`: `_filter`
    // is assigned from that exact field two lines up, so the comparison was
    // always false and every open of this screen paged *forward* — 15 fresh
    // reads each time, skipping the TTL cache the home feed had just filled.
    _loadMore(reset: true);
  }

  @override
  void dispose() {
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    editServiveController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocBuilder<UsersCubit, UserStates>(builder: (context, states) {
        if (states is CustomersAskedServices) {
          askedServies = states.askedServices;
          // Mirror the cubit's terminal flags onto the scroll listener.
          // They were declared and read but never assigned `true`, so once the
          // list was exhausted every scroll tick re-requested the same
          // already-finished page from Firestore.
          _completed = states.completed;
          _hasError = states.error != null;
          _filter = states.filter;
          return Container(
            height: 800.h,
            width: 400.w,
            color: MyStyles.c1,
            child: Column(
              children: [
                Container(
                  width: 400.w,
                  height: 110.h,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.only(
                      bottomRight: Radius.circular(40.r),
                      bottomLeft: Radius.circular(40.r),
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: Colors.black.withOpacity(0.77),
                        blurRadius: 8,
                        offset: const Offset(6, 9),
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
                      SizedBox(
                        height: 55.h,
                      ),
                      FittedBox(
                        child: Text(
                          ' ..... المشاريع المعروضة .... ',
                          style:
                              MyStyles.textMedium.copyWith(color: Colors.white),
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(height: 12.h),
                _buildFilterSelector(),
                SizedBox(height: 8.h),
                Expanded(
                  child: ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    controller: scrollController,
                    padding: EdgeInsets.zero,
                    itemBuilder: (ctx, idx) => InkWell(
                      onTap: () {
                        if(!isGuestUser){
                          Navigator.of(context).push(MaterialPageRoute(
                              builder: (ctx) => BlocProvider.value(
                                  value: usersCubit,
                                  child: FullAskedServcePoge(
                                      askedService: askedServies[idx]))));
                        }


                      },
                      child: Stack(
                        children: [
                          Column(
                            children: [
                              Container(
                                padding: EdgeInsets.symmetric(
                                    horizontal: 10.w, vertical: 10.h),
                                margin: EdgeInsets.symmetric(
                                    horizontal: 10.w, vertical: 2.h),
                                decoration: BoxDecoration(
                                  image: const DecorationImage(
                                      image:
                                          AssetImage('assets/images/back.jpg'),
                                      fit: BoxFit.cover),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withOpacity(0.77),
                                      offset: const Offset(6, 9),
                                      blurRadius: 6,
                                    ),
                                  ],
                                  borderRadius: BorderRadius.circular(
                                    10.r,
                                  ),
                                  color: MyStyles.c2,
                                ),
                                constraints: BoxConstraints(
                                  minHeight: 100.h,
                                ),
                                width: 370.w,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.end,
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.end,
                                          children: [
                                            SizedBox(
                                              width: 100.w,
                                              child: Text(
                                                askedServies[idx].customerName,
                                                textAlign: TextAlign.end,
                                                style:
                                                    MyStyles.textsmall.copyWith(
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                ),
                                              ),
                                            ),
                                            Text(
                                              askedServies[idx].location,
                                              style: MyStyles.textsmall
                                                  .copyWith(
                                                      fontSize: 12.r,
                                                      color: Colors.white60),
                                            ),
                                          ],
                                        ),
                                        SizedBox(
                                          width: 10.w,
                                        ),
                                        RemoteAvatar(
                                          url: askedServies[idx]
                                              .customerImageUrl,
                                          radius: 30.r,
                                          backgroundColor: Colors.black26,
                                          fallbackAsset:
                                              'assets/images/owner1.png',
                                        ),
                                      ],
                                    ),
                                    SizedBox(
                                      height: 10.h,
                                    ),
                                    if(!isGuestUser)
                                    if (askedServies[idx].customerPhone ==
                                        usersCubit.currentUserModel!.phone)
                                      InkWell(
                                        onTap: () {
                                          editServiveController.text =
                                              askedServies[idx].serviceDetails;
                                          showAlertDialog(
                                            context: context,
                                            content: Column(
                                              children: [
                                                CustomField(
                                                  height: 200.h,
                                                  minLines: 5,
                                                  maxLines: 9,
                                                  controller:
                                                      editServiveController,
                                                  hint: '',
                                                  onTap: () {
                                                    adjustCursor(
                                                        editServiveController,
                                                        setState);
                                                  },
                                                ),
                                                SizedBox(
                                                  height: 20.h,
                                                ),
                                                SizedBox(
                                                  width: 170.w,
                                                  height: 30.h,
                                                  child: ElevatedButton(
                                                      style: ElevatedButton
                                                          .styleFrom(
                                                              backgroundColor:
                                                                  Colors.white, disabledForegroundColor: Colors.black.withOpacity(0.38), disabledBackgroundColor: Colors.black.withOpacity(0.12)),
                                                      onPressed: () async {
                                                        final bool ok =
                                                            await usersCubit
                                                                .editAskedSeriveDetails(
                                                                    askedServies[
                                                                            idx]
                                                                        .date,
                                                                    editServiveController
                                                                        .text);
                                                        if (!mounted) return;
                                                        Navigator.of(context)
                                                            .pop();
                                                        if (ok) {
                                                          showDoneToast(
                                                              'تم تعديل الطلب',
                                                              context);
                                                        } else {
                                                          showAlertToast(
                                                              'تعذر تعديل الطلب، حاول مرة أخرى',
                                                              context);
                                                        }
                                                      },
                                                      child: Text(
                                                        'نشر',
                                                        style: MyStyles
                                                            .textsmall
                                                            .copyWith(
                                                                color: Colors
                                                                    .black),
                                                      )),
                                                )
                                              ],
                                            ),
                                          );
                                        },
                                        child: Row(
                                          children: [
                                            Text(
                                              'تعديل المشروع',
                                              style: MyStyles.textsmall,
                                            ),
                                            SizedBox(
                                              width: 10.w,
                                            ),
                                            Icon(
                                              Icons.edit,
                                              size: 20.r,
                                              color: Colors.white,
                                            ),
                                          ],
                                        ),
                                      ),
                                    Container(
                                      constraints: BoxConstraints(
                                        maxHeight: 500.h,
                                      ),
                                      padding: EdgeInsets.all(10.r),
                                      decoration: BoxDecoration(
                                        borderRadius:
                                            BorderRadius.circular(5.r),
                                        color: Colors.black26,
                                      ),
                                      width: 350.w,
                                      child: SingleChildScrollView(
                                        child: Text(
                                          askedServies[idx].serviceDetails,
                                          style: MyStyles.textsmall.copyWith(fontSize: 14.r),
                                          textAlign: TextAlign.end,
                                        ),
                                      ),
                                    ),
                                    SizedBox(
                                      height: 10.h,
                                    ),
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.center,
                                      children: [
                                        ElevatedButton(
                                          onPressed: () {
                                            launchUrl(Uri.parse(
                                                'whatsapp://send?phone=${askedServies[idx].customerPhone}&text=مرحبا أتواصل معك  عبر منصة مقاولون '));
                                          },
                                          style: ElevatedButton.styleFrom(
                                              padding: EdgeInsets.zero,
                                              backgroundColor:
                                                  Colors.red.withOpacity(0),
                                              elevation: 0),
                                          child: Row(
                                            children: [
                                              Text(
                                                '  تواصل عبر الوتساب ',
                                                style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                                              ),
                                              Icon(
                                                Icons.chat,
                                                size: 20.r,
                                                color: Colors.white,
                                              ),
                                            ],
                                          ),
                                        ),
                                        SizedBox(
                                          width: 30.w,
                                        ),
                                        ElevatedButton(
                                          onPressed: () {
                                            launchUrl(Uri.parse(
                                                'tel://${askedServies[idx].customerPhone}'));
                                          },
                                          style: ElevatedButton.styleFrom(
                                              padding: EdgeInsets.zero,
                                              backgroundColor:
                                                  Colors.red.withOpacity(0),
                                              elevation: 0),
                                          child: Row(
                                            children: [
                                              Text(
                                                '  تواصل عبر الهاتف ',
                                                style: MyStyles.textsmall.copyWith(fontSize: 12.r),
                                              ),
                                              Icon(
                                                Icons.phone,
                                                size: 20.r,
                                                color: Colors.white,
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                    SizedBox(
                                      height: 10.h,
                                    ),
                                    SizedBox(
                                      width: 360.w,
                                      child: Text(
                                        askedServies[idx].date.substring(0, 16),
                                        style: MyStyles.textsmall.copyWith(
                                            fontSize: 12.r,
                                            color: Colors.white60),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (idx == askedServies.length - 1 &&
                                  !states.completed)
                                Column(
                                  children: [
                                    SizedBox(
                                      height: 20.h,
                                    ),
                                    SizedBox(
                                        width: 30.w,
                                        height: 10.h,
                                        child: CircularProgressIndicator(
                                          color: MyStyles.c2,
                                        )),
                                  ],
                                ),
                            ],
                          ),
                          if (askedServies[idx].customerPhone ==
                                  userPhone ||
                              userPhone ==
                                  '+966559020008' ||
                              userPhone ==
                                  '+966539783865')
                            Positioned(
                              top: 5.h,
                              left: 15.w,
                              child: InkWell(
                                onTap: () {
                                  showModalBottomSheet(
                                      backgroundColor:
                                          Colors.white54.withOpacity(0),
                                      context: context,
                                      builder: (ctx) => Container(
                                            clipBehavior:
                                                Clip.antiAliasWithSaveLayer,
                                            decoration: BoxDecoration(
                                                color: Colors.black54,
                                                borderRadius: BorderRadius.only(
                                                  topRight:
                                                      Radius.circular(20.r),
                                                  topLeft:
                                                      Radius.circular(20.r),
                                                )),
                                            height: 170.h,
                                            child: Column(
                                              children: [
                                                SizedBox(
                                                  height: 40.h,
                                                ),
                                                Text(
                                                  'هل تريد مسح المشروع ؟',
                                                  style: MyStyles.textsmall
                                                      .copyWith(
                                                          fontFamily: '',
                                                          color: Colors.white),
                                                ),
                                                SizedBox(
                                                  height: 20.h,
                                                ),
                                                Row(
                                                  mainAxisAlignment:
                                                      MainAxisAlignment.center,
                                                  children: [
                                                    ElevatedButton(
                                                        onPressed: () async {
                                                          // Await the delete,
                                                          // then close. The
                                                          // cubit already drops
                                                          // the row locally, so
                                                          // the paginate call
                                                          // that used to follow
                                                          // this only bought 15
                                                          // extra reads.
                                                          final bool ok =
                                                              await usersCubit
                                                                  .deleteAskedService(
                                                                      askedServies[
                                                                          idx]);
                                                          if (!mounted) return;
                                                          Navigator.of(context)
                                                              .pop();
                                                          if (!ok) {
                                                            showAlertToast(
                                                                'تعذر حذف الطلب، حاول مرة أخرى',
                                                                context);
                                                          }
                                                        },
                                                        style: ElevatedButton
                                                            .styleFrom(
                                                          backgroundColor:
                                                              MyStyles.c2,
                                                        ),
                                                        child: Text(
                                                          'نعم',
                                                          style: MyStyles
                                                              .textsmall
                                                              .copyWith(
                                                                  color: Colors
                                                                      .white),
                                                        )),
                                                    SizedBox(
                                                      width: 50.w,
                                                    ),
                                                    ElevatedButton(
                                                        style: ElevatedButton
                                                            .styleFrom(
                                                          backgroundColor:
                                                              MyStyles.c2,
                                                        ),
                                                        onPressed: () {
                                                          Navigator.of(context)
                                                              .pop();
                                                        },
                                                        child: Text(
                                                          'لا',
                                                          style: MyStyles
                                                              .textsmall,
                                                        )),
                                                  ],
                                                ),
                                              ],
                                            ),
                                          ));
                                },
                                child: Row(
                                  children: [
                                    Icon(
                                      Icons.close,
                                      size: 25.r,
                                      color: Colors.red,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    separatorBuilder: (ctx, idx) => SizedBox(
                      height: 15.h,
                    ),
                    itemCount: askedServies.length,
                  ),
                ),
              ],
            ),
          );
        } else {
          return Container(
            height: 800.h,
            width: 400.w,
            color: MyStyles.c1,
            child: Center(
                child: SizedBox(
              height: 40.h,
              width: 40.w,
              child: CircularProgressIndicator(
                color: MyStyles.c2,
              ),
            )),
          );
        }
      }),
    );
  }
}
