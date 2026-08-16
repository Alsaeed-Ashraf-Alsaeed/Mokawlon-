import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/list_footer.dart';
import 'package:real_state/ui/widgets/good_card.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:url_launcher/url_launcher.dart';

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
                Container(
                  width: 400.w,
                  height: 100.h,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.only(
                      bottomRight: Radius.circular(40.r),
                      bottomLeft: Radius.circular(40.r),
                    ),
                    boxShadow:  [
                      BoxShadow(
                        color: Colors.black.withOpacity(0.77),
                        blurRadius: 10,
                        offset: const Offset(6, 9),
                      ),
                    ],
                    image: const DecorationImage(
                      filterQuality: FilterQuality.none,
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
                      FittedBox(
                        child: Text(
                          ' ...... جميع المعروضات .... ',
                          style:
                          MyStyles.textMedium.copyWith(color: Colors.white,fontSize: 22.r),
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(
                  height: 20.h,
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
                                   usersCubit.phone||userPhone=='+966559020008'||userPhone=='+966539783865')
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

  Widget buildDropdownButtonCities() {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 5.r),
      alignment: AlignmentDirectional.centerEnd,
      height: 40.h,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: DropdownButton(
          underline: Divider(
            thickness: 0.w,
            color: MyStyles.c1,
            height: 5.h,
            indent: 5.w,
            endIndent: 15.w,
          ),
          dropdownColor: MyStyles.c1,
          icon: Icon(
            Icons.arrow_drop_down,
            size: 30.r,
            color: MyStyles.c2,
          ),
          alignment: AlignmentDirectional.centerEnd,
          value: dropDownValue,
          style: MyStyles.textsmall.copyWith(fontSize: 20.r),
          hint: Text(
            '    أختر المنطقة',
            textAlign: TextAlign.end,
            style: MyStyles.textsmall.copyWith(color: Colors.black),
          ),
          iconEnabledColor: Colors.white,
          items: AllCities.cities
              .map((e) =>
              DropdownMenuItem(
                alignment: AlignmentDirectional.centerEnd,
                value: e,
                child: Text(
                  e,
                  textAlign: TextAlign.end,
                  style: MyStyles.textsmall.copyWith(color: Colors.black87),
                ),
              ))
              .toList(),
          onChanged: (val) async {
            wasLocationFiltering = true;
            dropDownValue = val;
            setState(() {});
            await usersCubit.paginateAllGoods(
              reset: true,
              location: dropDownValue,
              wasLargeEquipment: wasLargeEquipments,
            );

            if (!mounted) return;
            wasLocationFiltering = false;
            setState(() {});
            if (scrollController.hasClients) {
              scrollController.animateTo(
                  scrollController.position.minScrollExtent,
                  duration: const Duration(milliseconds: 300),
                  curve: Curves.easeOut);
            }
          }),
    );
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
