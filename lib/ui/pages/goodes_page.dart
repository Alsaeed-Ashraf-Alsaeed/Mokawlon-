import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/city_picker.dart';
import 'package:real_state/ui/widgets/good_card.dart';

import '../../data.dart';
import '../../shared.dart';
import 'full_good_page.dart';

class GoodsPage extends StatefulWidget {
  const GoodsPage({
    Key? key,
  }) : super(key: key);

  @override
  State<GoodsPage> createState() => _GoodsPageState();
}

class _GoodsPageState extends State<GoodsPage> {
  List<GoodModel> goods2 = [];

  List<GoodModel> allLargeEquipment = [];
  var dropDownValue;
  ScrollController scrollController = ScrollController();
  bool? wasLargeEquipments;

  late UsersCubit usersCubit;
  bool wasPaginating = false;
  bool wasLocationFiltering = false;
  bool wasLargeEquipmentFiltering = false;

  /// Mirrors the last state so the listener stops re-requesting once the list
  /// is exhausted or has failed.
  bool _completed = false;
  bool _hasError = false;

  /// The listener must stay synchronous and must be a named method.
  ///
  /// It used to be an anonymous `async` closure, which meant (a) it could never
  /// be removed, and (b) it resumed after the controller was disposed and then
  /// touched `.position`, which throws.
  void _onScroll() {
    if (wasPaginating || _completed || _hasError) return;
    if (!scrollController.hasClients) return;

    final ScrollPosition position = scrollController.position;
    // One viewport of lookahead. The old flat `maxScrollExtent - 700.h` on an
    // eagerly-built SingleChildScrollView pre-bought pages the user never
    // scrolled to — 15 billed reads each.
    if (position.pixels <
        position.maxScrollExtent - position.viewportDimension) {
      return;
    }

    _loadMore();
  }

  Future<void> _loadMore({bool reset = false}) async {
    if (wasPaginating) return;
    wasPaginating = true;
    try {
      await usersCubit.paginateAllGoods(
        wasLargeEquipment: wasLargeEquipments,
        location: dropDownValue,
        reset: reset,
      );
    } finally {
      wasPaginating = false;
    }
  }

  @override
  void initState() {
    scrollController.addListener(_onScroll);
    usersCubit = BlocProvider.of<UsersCubit>(context);
    usersCubit.emitWorkerGoodsStates();
    super.initState();
  }

  @override
  void dispose() {
    // This State had no `dispose()` at all: the controller and its listener
    // leaked the whole State (and its UsersCubit reference) on every push/pop.
    scrollController.removeListener(_onScroll);
    scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocBuilder<UsersCubit, UserStates>(builder: (context, states) {
        if (states is UserGoodsStates) {
          goods2 = (states).goods;
          _completed = states.completed;
          _hasError = states.error != null;
          return Container(
            height: 800.h,
            width: 400.w,
            color: Colors.white,
            child: Column(
              children: [
                // A plain title on white, in place of the dark textured
                // banner with a heavy drop shadow.
                Padding(
                  padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 6.h),
                  child: Row(
                    children: [
                      const Spacer(),
                      Text('جميع المعروضات', style: AppTheme.sectionTitle),
                      SizedBox(width: 8.w),
                      Container(width: 3.w, height: 18.h, color: AppTheme.accent),
                    ],
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    if (wasLargeEquipmentFiltering)
                      SizedBox(
                          height: 20.h,
                          width: 20.w,
                          child: CircularProgressIndicator(
                            color: MyStyles.c2,
                          )),
                    Transform.rotate(
                      angle: pi,
                      child: SizedBox(
                        height: 30.h,
                        child: Switch(
                            materialTapTargetSize:
                            MaterialTapTargetSize.shrinkWrap,
                            activeColor: MyStyles.c2,
                            value: wasLargeEquipments ?? false,
                            onChanged: (val) async {
                              wasLargeEquipmentFiltering = true;
                              wasLargeEquipments = val;
                              setState(() {});
                              await usersCubit.paginateAllGoods(
                                wasLargeEquipment: wasLargeEquipments,
                                location: dropDownValue,
                                reset: true,
                              );
                              // The page can be popped during the Firestore
                              // round-trip; setState and .position both throw
                              // on a dead State.
                              if (!mounted) return;
                              wasLargeEquipmentFiltering = false;
                              setState(() {});
                              if (scrollController.hasClients) {
                                scrollController.animateTo(
                                    scrollController.position.minScrollExtent,
                                    duration:
                                        const Duration(milliseconds: 300),
                                    curve: Curves.easeOut);
                              }
                            }),
                      ),
                    ),
                    Text(
                      'هل تبحث عن معدات ثقيلة للتأجير ؟',
                      style: MyStyles.textsmall.copyWith(
                          color: Colors.black,
                          fontWeight: FontWeight.bold,
                          fontFamily: '',
                          fontSize: 13.r),
                    ),
                    SizedBox(
                      width: 10.w,
                    ),
                  ],
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.end,
                  children: [
                    if (wasLocationFiltering)
                      SizedBox(
                          height: 20.h,
                          width: 20.w,
                          child: CircularProgressIndicator(
                            color: MyStyles.c2,
                          )),
                    SizedBox(
                      width: 10.w,
                    ),
                    buildDropdownButtonCities(),
                  ],
                ),
                if (goods2.isEmpty)
                  Column(
                    children: [
                      SizedBox(
                        height: 50.h,
                      ),
                      Text(
                        '  .... لم يتم العثور علي أي منتج  ',
                        style: MyStyles.textsmall
                            .copyWith(color: Colors.black87, fontSize: 19.r),
                      ),
                    ],
                  ),
                Expanded(
                  // `ListView.builder`, not a Column inside a
                  // SingleChildScrollView: the old form built every loaded
                  // product — and every product image — eagerly, so memory and
                  // layout cost grew with each page fetched and nothing was
                  // ever recycled off-screen.
                  child: ListView.builder(
                    physics: const AlwaysScrollableScrollPhysics(),
                    primary: false,
                    controller: scrollController,
                    padding: EdgeInsets.symmetric(horizontal: 14.w),
                    // One extra row for the end-of-list footer.
                    itemCount: goods2.length + 1,
                    itemBuilder: (ctx, idx) {
                      if (idx == goods2.length) {
                        return ListEndFooter(
                          loading: wasPaginating,
                          completed: _completed,
                          error: _hasError
                              ? 'تعذر تحميل المزيد من المنتجات'
                              : null,
                          onRetry: () => _loadMore(),
                          onLoadMore: () => _loadMore(),
                          endLabel: 'لا توجد منتجات أخرى',
                        );
                      }
                      return InkWell(
                           onTap: () {
                             Navigator.of(context).push(
                                 MaterialPageRoute(builder: (ctx) =>FullGoodPage(good: goods2[idx],)));
                           },

                           child: Stack(
                             children: [
                               Padding(
                                 padding: EdgeInsets.only(bottom: 12.h),
                                 child: GoodCard(
                                   good: goods2[idx],
                                   onTap: () => Navigator.of(context).push(
                                     MaterialPageRoute<void>(
                                       builder: (ctx) =>
                                           FullGoodPage(good: goods2[idx]),
                                     ),
                                   ),
                                 ),
                               ),
if(!isGuestUser)
                               if(goods2[idx].phone ==
                                   usersCubit.phone ||
                                   Moderators.contains(userPhone))
                                 Positioned(
                                   top: 5.h,
                                   left: 15.w,
                                   child: InkWell(
                                     onTap: () {
                                       showModalBottomSheet(
                                           backgroundColor: Colors.white54
                                               .withOpacity(0),
                                           context: context,
                                           builder: (ctx) =>
                                               Container(
                                                 clipBehavior: Clip
                                                     .antiAliasWithSaveLayer,
                                                 decoration: BoxDecoration(
                                                     color: Colors.black54,
                                                     borderRadius: BorderRadius
                                                         .only(
                                                       topRight: Radius
                                                           .circular(20.r),
                                                       topLeft: Radius
                                                           .circular(20.r),
                                                     )),
                                                 height: 170.h,
                                                 child: Column(
                                                   children: [
                                                     SizedBox(
                                                       height: 40.h,
                                                     ),
                                                     Text(
                                                       'هل تريد مسح السلعة ؟',
                                                       style: MyStyles
                                                           .textsmall.copyWith(
                                                           fontFamily: '',
                                                           color: Colors
                                                               .white),
                                                     ),
                                                     SizedBox(
                                                       height: 20.h,
                                                     ),
                                                     Row(
                                                       mainAxisAlignment:
                                                       MainAxisAlignment
                                                           .center,
                                                       children: [
                                                         ElevatedButton(

                                                             onPressed: () async {
                                                               // The cubit drops
                                                               // the row locally;
                                                               // the paginate
                                                               // that used to
                                                               // follow this was
                                                               // 15 wasted reads.
                                                               final bool ok =
                                                                   await usersCubit
                                                                       .deleteGood(
                                                                 goods2[idx],
                                                               );
                                                               if (!mounted) {
                                                                 return;
                                                               }
                                                               Navigator.of(
                                                                       context)
                                                                   .pop();
                                                               if (!ok) {
                                                                 showAlertToast(
                                                                     'تعذر حذف المنتج، حاول مرة أخرى',
                                                                     context);
                                                               }
                                                             },
                                                             style: ElevatedButton
                                                                 .styleFrom(
                                                               backgroundColor: MyStyles
                                                                   .c2,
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
                                                               backgroundColor: MyStyles
                                                                   .c2,
                                                             ),
                                                             onPressed: () {
                                                               Navigator.of(
                                                                   context)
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
                                         Icon(Icons.close, size: 25.r,
                                           color: Colors.red,),
                                       ],
                                     ),
                                   ),
                                 ),
                             ],
                           ),
                         );
                    },
                  ),
                ),
              ],
            ),
          );
        } else {
          return Center(
              child: Container(
                  height: 800.h,
                  width: 400.w,
                  color: MyStyles.c1,
                  child: Container(
                      height: 40.h,
                      width: 40.w,
                      constraints: BoxConstraints(
                        maxWidth: 40.w,
                        maxHeight: 40.h,
                      ),
                      child: CircularProgressIndicator(
                        color: MyStyles.c2,
                      ))));
        }
      }),
    );
  }

  /// The same searchable sheet the workers page uses, in place of a
  /// `DropdownButton` that listed all ~90 regions in one unsearchable menu.
  ///
  /// It also fixes a mismatch: the dropdown's `value` was the raw list entry
  /// including 'الكل', which it then passed to the query as a location, so
  /// selecting it searched for products whose city is literally "الكل" and
  /// returned nothing. Here it clears the filter instead.
  Widget buildDropdownButtonCities() {
    final bool isAll = dropDownValue == null || dropDownValue == 'الكل';
    return InkWell(
      borderRadius: BorderRadius.circular(12.r),
      onTap: wasLocationFiltering ? null : _pickCity,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 9.h),
        decoration: BoxDecoration(
          color: isAll ? Colors.grey.shade100 : AppTheme.tint,
          borderRadius: BorderRadius.circular(12.r),
          border:
              Border.all(color: isAll ? AppTheme.border : AppTheme.accent),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.keyboard_arrow_down, size: 18.r, color: AppTheme.accent),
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
    );
  }

  Future<void> _pickCity() async {
    final String? picked = await showCityPicker(
      context,
      selected: dropDownValue?.toString(),
      includeAll: true,
    );
    if (picked == null || !mounted) return;

    setState(() {
      dropDownValue = picked == 'الكل' ? null : picked;
      wasLocationFiltering = true;
      _completed = false;
      _hasError = false;
    });

    await usersCubit.paginateAllGoods(
      reset: true,
      location: dropDownValue,
      wasLargeEquipment: wasLargeEquipments,
    );

    if (!mounted) return;
    setState(() => wasLocationFiltering = false);
    if (scrollController.hasClients) {
      scrollController.jumpTo(scrollController.position.minScrollExtent);
    }
  }

  Row bulidItemColumn({required int idx,
    required String text,
    required double? size,
    required IconData icon,
    Color? color}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Column(
          children: [
            SizedBox(
              height: 20.h,
              width: 130.w,
              child: Text(
                text,
                style: MyStyles.textsmall.copyWith(
                    fontSize: size ?? 20, color: color ?? Colors.white),

                overflow: TextOverflow.ellipsis,
                  textDirection :TextDirection.rtl,

              ),
            ),
            SizedBox(
              height: 3.h,
            ),
          ],
        ),
        SizedBox(
          width: 5.w,
        ),
        Padding(
          padding: EdgeInsets.zero,
          child: Icon(
            icon,
            size: 17.r,
            color: Colors.grey,
          ),
        ),
      ],
    );
  }
}
