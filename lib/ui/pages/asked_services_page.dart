
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/main.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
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
  bool wasPaginating = false;
  late UsersCubit usersCubit;

  void scrollPagination() {
    scrollController.addListener(() async {
      if (wasPaginating == false) {
        if (scrollController.position.pixels >
            scrollController.position.maxScrollExtent - 500) {
          ///////////////////////

          wasPaginating = true;

          await usersCubit.paginateAllAskedServices();
          wasPaginating = false;
        }
      } else {}
    });
  }

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    usersCubit.paginateAllAskedServices();
    scrollPagination();
    super.initState();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: BlocBuilder<UsersCubit, UserStates>(builder: (context, states) {
        if (states is CustomersAskedServices) {
          askedServies = states.askedServices;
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
                SizedBox(
                  height: 20.h,
                ),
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
                                        CircleAvatar(
                                          backgroundColor: Colors.black26,
                                          radius: 30.r,
                                          backgroundImage: askedServies[idx]
                                                  .customerImageUrl
                                                  .isEmpty
                                              ? const AssetImage(
                                                      'assets/images/owner1.png')
                                                  as ImageProvider
                                              : NetworkImage(askedServies[idx]
                                                  .customerImageUrl),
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
                                                      onPressed: () {
                                                        usersCubit
                                                            .editAskedSeriveDetails(
                                                                askedServies[
                                                                        idx]
                                                                    .date,
                                                                editServiveController
                                                                    .text);
                                                        Navigator.of(context)
                                                            .pop();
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
                                                        onPressed: () {
                                                          usersCubit
                                                              .deleteAskedService(
                                                                  askedServies[
                                                                      idx]);
                                                          Navigator.of(context)
                                                              .pop();
                                                          usersCubit
                                                              .paginateAllAskedServices();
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
