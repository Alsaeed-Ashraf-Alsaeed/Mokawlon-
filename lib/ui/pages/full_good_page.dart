import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/good_model.dart';
import 'package:real_state/ui/widgets/custom_button.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../styles/my_style.dart';

class FullGoodPage extends StatelessWidget {
  FullGoodPage({Key? key, required this.good}) : super(key: key);
  GoodModel good;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        height: 800.h,
        width: 400.w,
        padding: EdgeInsets.symmetric(horizontal: 0.w, vertical: 10.h),
        decoration: BoxDecoration(
          image: const DecorationImage(
            filterQuality: FilterQuality.low,
            fit: BoxFit.cover,
            image: AssetImage('assets/images/back.jpg')
          ),
          color: MyStyles.c1,
        ),
        child: SingleChildScrollView(
          child: Center(
            child: Column(
              children: [
                SizedBox(
                  height: 30.h,
                ),
                // Container(
                //   padding: EdgeInsets.symmetric(horizontal: 0.w),
                //   alignment: AlignmentDirectional.center,
                //
                //     width: 380.w,
                //
                //     child: SingleChildScrollView(
                //         scrollDirection: Axis.horizontal,
                //         reverse: true,
                //         child: Text(good.name,style: MyStyles.textMedium.copyWith(fontSize: 17.r),))),

                Column(
                  children: [
                    Stack(
                      children: [
                        Container(
                          clipBehavior: Clip.antiAliasWithSaveLayer,
                          decoration: const BoxDecoration(
                            color: Colors.black45,
                          ),
                          constraints: BoxConstraints(
                            minWidth: 400.w,
                            maxHeight: 450.h,
                          ),
                          child: Image.network(
                            good.imagesUrl,
                            fit: BoxFit.cover,
                          ),
                        ),
                        Positioned(
                          top: 5.h,
                          right: 10.w,
                          child: InkWell(
                            onTap: (){
                              Navigator.pop(context);
                            },
                            child: CircleAvatar(
                              radius: 20.r,
                              backgroundColor: MyStyles.c2.withOpacity(0.8),
                              child: Icon(Icons.arrow_forward_ios,size: 25.r,color: Colors.white,),
                            ),
                          ),
                        ),
                      ],
                    ),
                    SizedBox(
                      height: 15.w,
                    ),
                    SizedBox(
                      width: 400.w.w,
                      height: 400.h,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          SizedBox(
                            width: 380.w,
                            child: SingleChildScrollView(
                              scrollDirection: Axis.horizontal,
                              reverse: true,
                              child: Row(
                                mainAxisAlignment: MainAxisAlignment.end,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(
                                    ' ريال سعودي ',
                                    textAlign: TextAlign.end,
                                    textWidthBasis: TextWidthBasis.parent,
                                    style: TextStyle(
                                      fontSize: 13.r,
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,

                                    ),
                                  ),
                                  SizedBox(
                                    width: 5.w,
                                  ),
                                  Text(
                                    good.price,
                                    textAlign: TextAlign.end,
                                    style: TextStyle(
                                      fontSize: 20.r,
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          SizedBox(
                            width: 380.w,
                            child: SingleChildScrollView(
                              padding: EdgeInsets.zero,
                              reverse: true,
                              scrollDirection: Axis.horizontal,
                              child: Text(
                                good.name,

                                textAlign: TextAlign.end,
                                style: MyStyles.textsmall.copyWith(
                                  color: MyStyles.c1,
                                ),
                              ),
                            ),
                          ),
                          Divider(
                            height: 25.h,
                            thickness: 0.w,
                            color: MyStyles.c1,
                          ),
                          Text(
                            'تفاصيل',
                            style: MyStyles.textsmall.copyWith(
                                color: Colors.white,
                                fontSize: 16.r,
                                fontWeight: FontWeight.bold),
                          ),
                          SizedBox(
                            height: 10.h,
                          ),
                          buildDetailsItems(
                              good.user, ': البائع ', Icons.person),
                          buildDetailsItems(good.date.substring(0, 16),
                              ': التاريخ ', Icons.date_range),
                          buildDetailsItems(good.location! ?? '', ': المكان ',
                              Icons.location_on),
                          buildDetailsItems(
                              good.phone ?? '', ': الهاتف ', Icons.phone),
                          buildDetailsItems(
                              good.wasLargeEquipment
                                  ? 'يوجد تأجير'
                                  : 'لايوجد تأجير',
                              ': قابلية التأجير',
                              Icons.dangerous_rounded),

                          // Row(
                          //   mainAxisAlignment: MainAxisAlignment.end,
                          //   children: [
                          //     Container(
                          //       height: 20.h,
                          //       alignment: AlignmentDirectional.centerEnd,
                          //       width: 300.w,
                          //       child: Text(
                          //         good.phone,
                          //         style: MyStyles.textsmall.copyWith(
                          //             fontSize: 20.r, color: Colors.black,),
                          //         textAlign: TextAlign.end,
                          //         overflow: TextOverflow.ellipsis,
                          //       ),
                          //     ),
                          //     SizedBox(
                          //       width: 10.w,
                          //     ),
                          //     Icon(
                          //       Icons.phone,
                          //       size: 17.r,
                          //       color: Colors.black,
                          //     ),
                          //   ],
                          // ),
                          // SizedBox(
                          //   height: 10.h,
                          // ),
                          // Row(
                          //   mainAxisAlignment: MainAxisAlignment.end,
                          //   children: [
                          //     InkWell(
                          //         onTap: () {
                          //           launchUrl(Uri.parse('tel:${good.phone}'));
                          //         },
                          //         child: Text(
                          //           ' إضغط هنا',
                          //           style: MyStyles.textsmall.copyWith(
                          //               color: Colors.orange, fontSize: 17.r),
                          //         )),
                          //     Text(
                          //       ' هاتف',
                          //       style: MyStyles.textsmall
                          //           .copyWith(fontSize: 17.r),
                          //     ),
                          //     SizedBox(
                          //       width: 10.w,
                          //     ),
                          //     Icon(
                          //       Icons.phone,
                          //       size: 17.r,
                          //       color: Colors.black,
                          //     )
                          //   ],
                          // ),
                          // SizedBox(
                          //   height: 10.h,
                          // ),
                          // Row(
                          //   mainAxisAlignment: MainAxisAlignment.end,
                          //   children: [
                          //     InkWell(
                          //         onTap: () {
                          //           launchUrl(Uri.parse(
                          //               'whatsapp://send?phone=${good.phone}&text=مرحبا أتواصل معك بخصوص أعلان مقاولون '));
                          //         },
                          //         child: Text(
                          //           ' إضغط هنا',
                          //           style: MyStyles.textsmall.copyWith(
                          //               color: Colors.orange, fontSize: 17.r),
                          //         )),
                          //     Text(
                          //       ' وتس أب',
                          //       style: MyStyles.textsmall
                          //           .copyWith(fontSize: 17.r),
                          //     ),
                          //     SizedBox(
                          //       width: 10.w,
                          //     ),
                          //     Icon(
                          //       Icons.chat,
                          //       size: 17.r,
                          //       color: Colors.black,
                          //     )
                          //   ],
                          // ),
                          const Expanded(child: SizedBox()),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
      bottomNavigationBar: Container(
        height: 60.h,
        decoration: BoxDecoration(
          image: const DecorationImage(

              image: AssetImage('assets/images/back.jpg',),
            fit: BoxFit.cover,
          ),
          color: MyStyles.c1,
        ),

        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            CustomButton(
                backColor: Colors.black26,
                textColor: Colors.white,
                txt: 'واتساب',
                onPressed: () {
                  launchUrl(Uri.parse(
                      'whatsapp://send?phone=${good.phone}&text=مرحبا أتواصل معك بخصوص أعلان مقاولون '));
                }),
            SizedBox(
              width: 30.w,
            ),
            CustomButton(
              backColor: Colors.black26,
              textColor: Colors.white,
              txt: 'هاتف',
              onPressed: () {
                launchUrl(Uri.parse('tel:${good.phone}'));
              },
            ),
          ],
        ),
      ),
    );
  }

  Container buildDetailsItems(String txt1, String txt2, IconData icon) {
    return Container(

      width: 380.w,
      margin: EdgeInsets.only(bottom: 6.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.end,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              reverse: true,
              child: Text(
                txt1,
                style: MyStyles.textsmall.copyWith(color: Colors.white70,fontSize: 17.r),
              ),
            ),
          ),
          SizedBox(
            width: 10.w,
          ),
          Text(txt2,
              style: MyStyles.textsmall.copyWith(
                color: Colors.white,
                  fontSize: 17.r
              )),
          SizedBox(width: 5.w,),
          Icon(
            icon,
            size: 20.r,
            color: Colors.white,
          )
        ],
      ),
    );
  }

  Row bulidItemColumn(
      {required String text,
      required double? size,
      required IconData? icon,
      Color? color}) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        SizedBox(
          width: 300.w.w,
          child: FittedBox(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Text(
                text,
                style: MyStyles.textsmall.copyWith(
                  fontSize: size ?? 20.r,
                  color: color ?? Colors.black,
                ),
                textAlign: TextAlign.end,
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ),
        ),
        SizedBox(
          width: 8.w,
        ),
        Icon(
          icon,
          size: 20.r,
          color: Colors.grey,
        ),
      ],
    );
  }
}
