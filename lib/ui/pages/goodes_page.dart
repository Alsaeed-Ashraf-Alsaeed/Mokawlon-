import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data.dart';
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

  void scrollPagination() {
    scrollController.addListener(() async {
      if (wasPaginating == false) {
        if (scrollController.position.pixels >
            scrollController.position.maxScrollExtent-700.h) {
          ///////////////////////
print('called;;;;;;;;;;;;;;;');
          wasPaginating = true;

          await usersCubit.paginateAllGoods(
              wasLargeEquipment: wasLargeEquipments, location: dropDownValue);
          wasPaginating = false;
        }
      } else {
      }
    });
  }

  @override
  void initState() {
    scrollPagination();
    usersCubit = BlocProvider.of<UsersCubit>(context);
    usersCubit.emitWorkerGoodsStates();
    super.initState();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocBuilder<UsersCubit, UserStates>(builder: (context, states) {
        if (states is UserGoodsStates) {
          goods2 = (states).goods;
          return Container(
            height: 800.h,
            width: 400.w,
            color: MyStyles.c1,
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
                              wasLargeEquipmentFiltering = false;
                              setState(() {});
                              scrollController.animateTo(
                                  scrollController.position.minScrollExtent -
                                      100,
                                  duration: const Duration(milliseconds: 300),
                                  curve: Curves.bounceOut);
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
                  child: SingleChildScrollView(
                    physics: const AlwaysScrollableScrollPhysics(
                    ),
                    primary:false ,
                    controller: scrollController,
                    padding: EdgeInsets.zero,
                   child: Column(
                     children: List.generate(goods2.length, (idx) =>
                         InkWell(
                           onTap: () {
                             Navigator.of(context).push(
                                 MaterialPageRoute(builder: (ctx) =>FullGoodPage(good: goods2[idx],)));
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

                                           filterQuality: FilterQuality.none,
                                           image: AssetImage(

                                             'assets/images/back.jpg',

                                           ),
                                           fit: BoxFit.cover),
                                       boxShadow:  [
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
                                     height: 240.h,
                                     width: 380.w,
                                     child: Row(
                                       children: [
                                         SizedBox(

                                           width: 180.w,
                                           child: Column(
                                             children: [
                                               bulidItemColumn(
                                                   idx: idx,
                                                   text: goods2[idx].name,
                                                   size: 12.r,
                                                   color: Colors.white,
                                                   icon: Icons
                                                       .home_repair_service),
                                               bulidItemColumn(
                                                 idx: idx,
                                                 text: goods2[idx].price,
                                                 size: 12.r,
                                                 icon: Icons
                                                     .attach_money_rounded,
                                               ),
                                               bulidItemColumn(
                                                   idx: idx,
                                                   text: goods2[idx].user,
                                                   size: 12.r,
                                                   icon: Icons.person),
                                               bulidItemColumn(
                                                   idx: idx,
                                                   text: goods2[idx]
                                                       .location ?? '',
                                                   size: 12.r,
                                                   icon: Icons.location_on),
                                               Row(
                                                 mainAxisAlignment: MainAxisAlignment
                                                     .end,
                                                 children: [
                                                   Container(
                                                     height: 20.h,
                                                     alignment:
                                                     AlignmentDirectional
                                                         .centerEnd,
                                                     width: 140.w,
                                                     child: Text(
                                                       goods2[idx].phone,
                                                       style: MyStyles
                                                           .textsmall.copyWith(

                                                           fontSize: 12.r,
                                                           color: Colors
                                                               .white),
                                                       textAlign: TextAlign
                                                           .end,
                                                       overflow: TextOverflow
                                                           .ellipsis,
                                                     ),
                                                   ),
                                                   SizedBox(
                                                     width: 5.w,
                                                   ),
                                                   Icon(
                                                     Icons.phone,
                                                     size: 15.r,
                                                     color: Colors.white60,
                                                   ),
                                                 ],
                                               ),
                                               Row(
                                                 mainAxisAlignment: MainAxisAlignment
                                                     .end,
                                                 children: [
                                                   InkWell(
                                                       onTap: () {
                                                         launchUrl(Uri.parse(
                                                             'tel:${goods2[idx]
                                                                 .phone}'));
                                                       },
                                                       child: Text(
                                                         ' إضغط هنا',
                                                         style: MyStyles
                                                             .textsmall
                                                             .copyWith(
                                                             color: Colors
                                                                 .orange,fontSize:
                                                         12.r),
                                                       )),
                                                   Text(
                                                     ' هاتف',
                                                     style: MyStyles.textsmall.copyWith(fontSize:
                                                     12.r),
                                                   ),
                                                   SizedBox(
                                                     width: 10.w,
                                                   ),
                                                   Icon(
                                                     Icons.phone,
                                                     size: 15.r,
                                                     color: Colors.white60,
                                                   )
                                                 ],
                                               ),
                                               Row(
                                                 mainAxisAlignment: MainAxisAlignment
                                                     .end,
                                                 children: [
                                                   InkWell(
                                                       onTap: () {
                                                         launchUrl(Uri.parse(
                                                             'whatsapp://send?phone=${goods2[idx]
                                                                 .phone}&text=مرحبا أتواصل معك بخصوص أعلان مقاولون '));
                                                       },
                                                       child: Text(
                                                         ' إضغط هنا',
                                                         style: MyStyles
                                                             .textsmall
                                                             .copyWith(
                                                             color: Colors
                                                                 .orange),
                                                       )),
                                                   Text(
                                                     ' وتس أب',
                                                     style: MyStyles.textsmall,
                                                   ),
                                                   SizedBox(
                                                     width: 10.w,
                                                   ),
                                                   Icon(
                                                     Icons.chat,
                                                     size: 17.r,
                                                     color: Colors.white60,
                                                   )
                                                 ],
                                               ),
                                               const Expanded(
                                                   child: SizedBox()),
                                               bulidItemColumn(
                                                   idx: idx,
                                                   text: goods2[idx].date
                                                       .substring(0, 16),
                                                   size: 13.r,
                                                   icon: Icons
                                                       .access_time_outlined),

                                             ],
                                           ),
                                         ),
                                         SizedBox(
                                           width: 15.w,
                                         ),
                                         Container(
                                           height: 220.h,
                                           width: 165.w,
                                           decoration: BoxDecoration(
                                               borderRadius: BorderRadius
                                                   .circular(10.r),
                                               color: Colors.black26,
                                               image: DecorationImage(
                                                 filterQuality: FilterQuality.none,
                                                 fit: BoxFit.cover,
                                                 image: NetworkImage(
                                                   goods2[idx].imagesUrl,
                                                 ),
                                               )),


                                         ),
                                       ],
                                     ),
                                   ),
                                   SizedBox(height: 15.h,),
                                   if (idx == goods2.length - 1)
                                     if (states.completed == false)
                                       if (goods2.length > 3)
                                         Column(
                                           children: [
                                             SizedBox(
                                               height: 10.h,
                                             ),
                                             Center(
                                                 child: CircularProgressIndicator(
                                                   color: MyStyles.c2,
                                                 )),
                                             SizedBox(
                                               height: 10.h,
                                             ),
                                           ],
                                         ),
                                 ],
                               ),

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

                                                             onPressed: () {
                                                               usersCubit
                                                                   .deleteGood(
                                                                 goods2[idx],
                                                               );
                                                               Navigator.of(
                                                                   context)
                                                                   .pop();
                                                               usersCubit
                                                                   .paginateAllGoods(
                                                                   wasLargeEquipment: wasLargeEquipments,
                                                                   location: dropDownValue);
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
                         )),
                   ),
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

            wasLocationFiltering = false;
            setState(() {});
            scrollController.animateTo(
                scrollController.position.minScrollExtent - 100,
                duration: const Duration(milliseconds: 3000),
                curve: Curves.bounceOut);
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
