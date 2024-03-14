import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../shared.dart';
import '../../styles/my_style.dart';
import '../widgets/custom_textformfield.dart';

class FullAskedServcePoge extends StatefulWidget {
  FullAskedServcePoge({Key? key,required this.askedService}) : super(key: key);
 AskedService askedService ;

  @override
  State<FullAskedServcePoge> createState() => _FullAskedServcePogeState();
}

class _FullAskedServcePogeState extends State<FullAskedServcePoge> {
   late UsersCubit usersCubit;
   TextEditingController editServiveController = TextEditingController();
   @override
  void initState() {
    usersCubit=BlocProvider.of<UsersCubit>(context);
    super.initState();
  }
  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Stack(
        children: [
          Column(
            children: [
              SizedBox(height: 36.h,),
              Container(
                padding: EdgeInsets.symmetric(
                    horizontal: 10.w, vertical: 10.h),
                margin: EdgeInsets.symmetric(
                    horizontal: 10.w, vertical: 2.h),
                decoration: BoxDecoration(
                  image: const DecorationImage(
                      image: AssetImage('assets/images/back.jpg'),
                      fit: BoxFit.cover),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black,
                      offset: Offset(6, 9),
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
                height: 750.h,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            SizedBox(
                              width:200.w,
                              child: Text(

                                widget.askedService.customerName,
                                style: MyStyles.textsmall.copyWith(),
                                textAlign: TextAlign.end,
                              ),
                            ),
                            Text(
                              widget.askedService.location,
                              style: MyStyles.textsmall.copyWith(
                                  fontSize: 12.r,
                                  color: Colors.white60),
                            ),
                          ],
                        ),
                        SizedBox(
                          width: 10.w,
                        ),
                        CircleAvatar(
                          backgroundColor: Colors.black26,
                          radius: 30.r,
                          backgroundImage: widget.askedService
                              .customerImageUrl
                              .isEmpty
                              ? const AssetImage(
                              'assets/images/owner1.png')
                          as ImageProvider
                              : NetworkImage(
                              widget.askedService.customerImageUrl),
                        ),
                      ],
                    ),
                    SizedBox(
                      height: 10.h,
                    ),
                    if (widget.askedService.customerPhone ==
                        usersCubit.currentUserModel!.phone)
                      InkWell(
                        onTap: () {
                          editServiveController.text =
                              widget.askedService.serviceDetails;
                          showAlertDialog(
                            context: context,
                            content: Column(
                              children: [
                                CustomField(
                                  height: 200.h,
                                  minLines : 5,
                                  maxLines: 9,
                                  controller: editServiveController,
                                  hint: '',
                                  onTap: () {
                                    adjustCursor(
                                        editServiveController, setState);
                                  },
                                ),
                                SizedBox(
                                  height: 20.h,
                                ),
                                SizedBox(
                                  width: 170.w,
                                  height: 30.h,
                                  child: ElevatedButton(
                                      style: ElevatedButton.styleFrom(
                                          backgroundColor:
                                          Colors.white, disabledForegroundColor: Colors.black.withOpacity(0.38), disabledBackgroundColor: Colors.black.withOpacity(0.12)),
                                      onPressed: () {
                                        usersCubit
                                            .editAskedSeriveDetails(
                                            widget.askedService
                                                .date,
                                            editServiveController
                                                .text);
                                        Navigator.of(context).pop();
                                      },
                                      child: Text(
                                        'نشر',
                                        style: MyStyles.textsmall
                                            .copyWith(
                                            color: Colors.black),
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
                    Expanded(
                      child: Container(
                        padding: EdgeInsets.all(10.r),
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(5.r),
                          color: Colors.black26,
                        ),
                        width: 350.w,
                        child:SingleChildScrollView(
                          child: Text(
                            widget.askedService.serviceDetails,
                            style: MyStyles.textsmall,
                            textAlign: TextAlign.end,
                          ),
                        ),
                      ),
                    ),
                    SizedBox(
                      height: 10.h,
                    ),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        ElevatedButton(
                          onPressed: () {
                            launchUrl(Uri.parse(
                                'whatsapp://send?phone=${widget.askedService.customerPhone}&text=مرحبا أتواصل معك عبر منصة مقاولون '));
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
                                style: MyStyles.textsmall.copyWith(fontSize: 13.r),
                              ),
                              Icon(
                                Icons.chat,
                                size: 15.r,
                                color: Colors.white,
                              ),
                            ],
                          ),
                        ),
                        Expanded(
                          child: SizedBox(
                            width: 15.w,
                          ),
                        ),
                        ElevatedButton(
                          onPressed: () {
                            launchUrl(Uri.parse(
                                'tel://${widget.askedService.customerPhone}'));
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
                                style: MyStyles.textsmall.copyWith(fontSize: 13.r),
                              ),
                              Icon(
                                Icons.phone,
                                size: 15.r,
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
                        widget.askedService.date.substring(0, 16),
                        style: MyStyles.textsmall.copyWith(
                            fontSize: 12.r, color: Colors.white60),
                      ),
                    ),
                  ],
                ),
              ),

            ],
          ),
          if(widget.askedService.customerPhone==userPhone)
            Positioned(
              top: 5.h,
              left: 15.w,
              child: InkWell(
                onTap: (){
                  showModalBottomSheet(
                      backgroundColor: Colors.white54.withOpacity(0),
                      context: context,
                      builder: (ctx) => Container(
                        clipBehavior: Clip.antiAliasWithSaveLayer,
                        decoration: BoxDecoration(
                            color: Colors.black54,
                            borderRadius: BorderRadius.only(
                              topRight: Radius.circular(20.r),
                              topLeft: Radius.circular(20.r),
                            )),
                        height: 170.h,
                        child: Column(
                          children: [
                            SizedBox(
                              height: 40.h,
                            ),
                            Text(
                              'هل تريد مسح المشروع ؟',
                              style: MyStyles.textsmall.copyWith(
                                  fontFamily: '', color: Colors.white),
                            ),
                            SizedBox(
                              height: 20.h,
                            ),
                            Row(
                              mainAxisAlignment:
                              MainAxisAlignment.center,
                              children: [
                                ElevatedButton(

                                    onPressed: () {
                                      usersCubit.deleteAskedService(widget.askedService);
                                      Navigator.of(context).pop();
                                      usersCubit.paginateAllAskedServices();
                                    },
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: MyStyles.c2,
                                    ),
                                    child: Text(
                                      'نعم',
                                      style: MyStyles.textsmall
                                          .copyWith(
                                          color: Colors.white),
                                    )),
                                SizedBox(
                                  width: 50.w,
                                ),
                                ElevatedButton(
                                    style: ElevatedButton.styleFrom(
                                      backgroundColor: MyStyles.c2,
                                    ),
                                    onPressed: () {
                                      Navigator.of(context).pop();
                                    },
                                    child: Text(
                                      'لا',
                                      style: MyStyles.textsmall,
                                    )),
                              ],
                            ),
                          ],
                        ),
                      ));
                },


                child: Row(
                  children: [
                    Icon(Icons.close,size: 25.r,color: Colors.red,),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
