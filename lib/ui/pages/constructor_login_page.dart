import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';

import '../../data.dart';
import '../../data/models/company_model.dart';
import '../../logic/auth_cubit/auth_cubit.dart';

class ConstructorLoginPage extends StatefulWidget {
  const ConstructorLoginPage({super.key});

  @override
  State<ConstructorLoginPage> createState() => ConstructorLoginPageState();
}

class ConstructorLoginPageState extends State<ConstructorLoginPage> {
  TextEditingController nameController = TextEditingController();

  TextEditingController locationController = TextEditingController();

  TextEditingController phoneController = TextEditingController();
  TextEditingController jobController = TextEditingController();
  TextEditingController seriallController = TextEditingController();
  List searchedCites = [];
  List<String> userJobs = [];

  bool wasPerson = true;
  int personAccount = 1;
  bool wasSignig = false;
  bool acceptConditions = false;
  String value = '';
  String date = '';

  @override
  void initState() {
    super.initState();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: BoxDecoration(
          color: MyStyles.c1,
        ),
        height: 800.h,
        width: 400.w,
        child: SingleChildScrollView(
          child: Column(
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 700),
                height: personAccount == 1 ? 40 : 35.h,
              ),
              Image.asset(
                'assets/images/main_logo.png',
                height: personAccount == 1 ? 110.h : 100.h,
                width: 300.h,
                fit: BoxFit.contain,
              ),
              Text(
                'مقاولون',
                style: MyStyles.textLarge.copyWith(
                    color: Colors.white, height: 1, fontFamily: 'font'),
              ),
              AnimatedContainer(
                duration: const Duration(milliseconds: 600),
                margin: EdgeInsets.symmetric(vertical: 18.h, horizontal: 17.w),
                decoration: BoxDecoration(
                  image: const DecorationImage(
                      fit: BoxFit.cover,
                      image: AssetImage('assets/images/back.jpg')),
                  boxShadow: const [
                    BoxShadow(
                      color: Colors.black87,
                      blurRadius: 8,
                      offset: Offset(6, 9), // Shadow position
                    ),
                  ],
                  borderRadius: BorderRadius.circular(40.r),
                  color: MyStyles.c2,
                ),
                height: personAccount == 1 ? 540.h : 575,
                width: 400.w,
                child: personAccount == 1
                    ? buildPersonAccountForm()
                    : buildCompanyAccountForm(),
              ),
            ],
          ),
        ),
      ),
    );
  }

  ScrollController scrollController = ScrollController();

  void setTheState() {}

  Widget buildPersonAccountForm() {
    return SingleChildScrollView(
      child: Stack(
        children: [
          Center(
            child: Column(
              children: [
                SizedBox(
                  height: 10.h,
                ),
                Text(
                  'إنشاء حساب',
                  style: MyStyles.textMedium,
                ),
                SizedBox(
                  height: 10.h,
                ),
                buildDropdownButton(),
                SizedBox(
                  height: 15.h,
                ),
                CustomField(
                    onTap: () {
                      adjustCursor(nameController, setState);
                    },
                    controller: nameController,
                    hint: 'الأسم',
                    icon: Icon(
                      Icons.person,
                      size: 30.r,
                      color: Colors.black54,
                    )),
                SizedBox(
                  height: 10.h,
                ),
                InkWell(
                  onTap: () {
                    searchedCites = AllCities.cities;
                    setState(() {});
                  },
                  child: CustomField(

                      enabled: false,
                      onTap: () {
                        adjustCursor(locationController, setState);
                        searchedCites = AllCities.cities;
                        setState(() {

                        });
                      },
                      onChanged: (val) {
                        searchForCity(val);
                      },
                      controller: locationController,
                      hint: 'مكان الأقامه(المدينه)',
                      icon: Icon(
                          Icons.place, size: 30.r, color: Colors.black54)),
                ),
                SizedBox(
                  height: 10.h,
                ),
                CustomField(
                  onTap: () {
                    adjustCursor(phoneController, setState);
                  },
                  perText: '+966',
                  textAlign: TextAlign.start,
                  textDirection: TextDirection.ltr,
                  controller: phoneController,
                  hint: 'رقم الجوال ',
                  keyType: TextInputType.phone,
                  icon: Icon(
                    Icons.phone,
                    size: 25.r,
                    color: Colors.black54,
                  ),
                ),
                SizedBox(
                  height: 10.h,
                ),
                buildJobsRow(),
                SizedBox(
                  height: 5.h,
                ),
                SizedBox(
                  height: 30.h,
                  width: 340.w,
                  child: ListView.separated(
                    controller: scrollController,
                    reverse: true,
                    scrollDirection: Axis.horizontal,
                    itemCount: userJobs.length,
                    itemBuilder: (ctx, idx) =>
                        Container(
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(5.r),
                            color: Colors.black54,
                          ),
                          padding: EdgeInsets.all(5.r),
                          height: 20.h,
                          child: Row(
                            children: [
                              InkWell(
                                onTap: () {
                                  userJobs.removeWhere((e) =>
                                  e == userJobs[idx]);

                                  setState(() {});
                                },
                                child: Icon(
                                  Icons.delete,
                                  size: 20.r,
                                  color: Colors.redAccent,
                                ),
                              ),
                              SizedBox(
                                width: 5.w,
                              ),
                              Text(
                                userJobs[idx],
                                style: MyStyles.textsmall.copyWith(
                                    fontSize: 13.r),
                              ),
                            ],
                          ),
                        ),
                    separatorBuilder: (ctx, idx) =>
                        SizedBox(
                          width: 5.w,
                        ),
                  ),
                ),
                buildConditionsRow(),
                if (wasSignig == false)
                  SizedBox(
                      height: 40.h,
                      width: 280.w,
                      child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.orangeAccent,
                          ),
                          onPressed: () async {
                            if (acceptConditions == false) {
                              showAlertToast(
                                  'الرجاء الموافقه علي الشروط والأحكام',
                                  context);
                            } else {
                              if (userJobs.any((e) =>
                                  jobs.any((element) => element == e))) {
                                wasSignig = true;
                                setState(() {});
                                UserModel userModel = UserModel(
                                  date: DateTime.now().toUtc().toString(),
                                  comments: [],
                                  services: userJobs,
                                  location: locationController.text.trim(),
                                  name: nameController.text.trim(),
                                  phone: '+966${phoneController.text.trim()}',
                                  serial: '',
                                  stars: '',
                                  wasCustomer: false,
                                  imageUrl: '',
                                  jobsDone: [],
                                  assessments: [],
                                  hourlyRate: '',
                                  goods: [],
                                  projects: [],
                                );

                                if (nameController.text.isEmpty ||
                                    locationController.text.isEmpty ||
                                    phoneController.text.isEmpty ||
                                    jobs.isEmpty) {
                                  showToast('برجاء ملئ جميع الحقول',
                                      context: context,
                                      backgroundColor: Colors.red,
                                      position: StyledToastPosition.top);
                                } else {
                                  if (await BlocProvider.of<AuthCubit>(context)
                                      .checkUserExistanceFromCubit(
                                      userModel.phone)) {
                                    showToast("هذا الرقم مستخدم مسبقا",
                                        position: StyledToastPosition.top,
                                        backgroundColor: Colors.red,
                                        context: context);
                                  } else {
                                    await BlocProvider.of<AuthCubit>(context)
                                        .verifyPhoneNumber2(
                                        wasExisted: false,
                                        phone: userModel.phone,
                                        context: context,
                                        userModel: userModel);
                                    await Future.delayed(
                                        const Duration(seconds: 3));
                                  }
                                }
                                wasSignig = false;
                                setState(() {});
                              } else {
                                showAlertToast(
                                    'برجاء أختيار خدمة أو أكثر من الخدمات الأساسية',
                                    context);
                              }
                            }
                          },
                          child: Text(
                            'إنشاء حساب',
                            style: MyStyles.textsmall
                                .copyWith(color: Colors.black),
                          ))),
                if (wasSignig == true)
                  const CircularProgressIndicator(
                    color: Colors.yellowAccent,
                  ),
              ],
            ),
          ),
          Positioned(
              left: 13,
              top: 220,
              child: customSearchDelegate(
                  controller: locationController, onTap: () {})),
        ],
      ),
    );
  }

  Row buildConditionsRow() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.center,
      children: [
        InkWell(
            onTap: () {
              showAlertDialog(
                  context: context,
                  content: Column(
                    children: [
                      Text(
                        'اتفاقية الإستخدام',
                        style: MyStyles.textsmall.copyWith(
                            color: Colors.orangeAccent, fontSize: 24.r),
                        textAlign: TextAlign.center,
                      ),
                      Text(
                        'مقدمه',
                        style: MyStyles.textsmall,
                        textAlign: TextAlign.center,
                      ),
                      Text(conditions, style: MyStyles.textsmall,
                        textAlign: TextAlign.center,),
                      SizedBox(
                        height: 5.h,
                      ),
                      SizedBox(
                          height: 30.h,
                          width: 240.w,
                          child: ElevatedButton(
                              style: ElevatedButton.styleFrom(
                                  backgroundColor: Colors.orangeAccent),
                              onPressed: () {
                                acceptConditions = true;
                                setState(() {});
                                Navigator.of(context).pop();
                              },
                              child: Text(
                                'الموافقه علي الشروط',
                                style: MyStyles.textsmall
                                    .copyWith(color: Colors.black),
                              ))),
                    ],
                  ));
            },
            child: Text(
              ' للإطلاع علي الشروط  .....  ',
              style: MyStyles.textsmall
                  .copyWith(fontSize: 10.r, color: Colors.orangeAccent),
            )),
        Text(
          'الموافقة على الشروط والأحكام ',
          style: MyStyles.textsmall.copyWith(fontSize: 10.r),
        ),
        SizedBox(width: 5.w,),
        SizedBox(
          height: 20.h,
          width: 10.w,
          child: Checkbox(
              side: const BorderSide(color: Colors.white),
              activeColor: Colors.orangeAccent,
              value: acceptConditions,
              onChanged: (val) {
                acceptConditions = val!;
                setState(() {});
              }),
        )
      ],
    );
  }

  Widget buildConditonsText(String txt) {
    return Column(
      children: [
        Text(
          txt,
          textAlign: TextAlign.end,
          style: MyStyles.textsmall.copyWith(
            fontSize: 16.r,
            color: Colors.white,
          ),
        ),
        SizedBox(
          height: 20.h,
        ),
      ],
    );
  }

  Widget buildCompanyAccountForm() {
    return SingleChildScrollView(
      child: Stack(
        children: [
          Center(
            child: Column(
              children: [
                SizedBox(
                  height: 20.h,
                ),
                Text(
                  'إنشاء حساب',
                  style: MyStyles.textMedium,
                ),
                SizedBox(
                  height: 10.h,
                ),
                buildDropdownButton(),
                SizedBox(
                  height: 10.h,
                ),
                CustomField(
                    onTap: () {
                      adjustCursor(nameController, setState);
                    },
                    controller: nameController,
                    hint: 'أسم المؤسسة',
                    icon: Icon(
                      Icons.person,
                      size: 30.r,
                      color: Colors.black54,
                    )),
                SizedBox(
                  height: 10.h,
                ),
                InkWell(
                  onTap: () {
                    searchedCites = AllCities.cities;
                    setState(() {

                    });
                  },
                  child: CustomField(
                      enabled: false,
                      onTap: () {
                        adjustCursor(locationController, setState);
                      },
                      onChanged: (val) {
                        searchForCity(val);
                      },
                      controller: locationController,
                      hint: 'مكان الأقامه (المدينه)',
                      icon: Icon(
                          Icons.place, size: 30.r, color: Colors.black54)),
                ),
                SizedBox(
                  height: 10.h,
                ),
                CustomField(
                  onTap: () {
                    adjustCursor(phoneController, setState);
                  },
                  textAlign: TextAlign.start,
                  perText: '+966',
                  textDirection: TextDirection.ltr,
                  controller: phoneController,
                  hint: 'رقم الجوال ',
                  keyType: TextInputType.phone,
                  icon: Icon(
                    Icons.phone,
                    size: 25.r,
                    color: Colors.black54,
                  ),
                ),
                SizedBox(
                  height: 10.h,
                ),
                CustomField(
                  onTap: () {
                    adjustCursor(seriallController, setState);
                  },
                  controller: seriallController,
                  hint: 'رقم السجل التجاري',
                  icon: Icon(Icons.security, size: 30.r, color: Colors.black54),
                ),
                SizedBox(
                  height: 10.h,
                ),
                buildJobsRow(),
                SizedBox(
                  height: 30.h,
                  width: 340.w,
                  child: ListView.separated(
                    controller: scrollController,
                    reverse: true,
                    scrollDirection: Axis.horizontal,
                    itemCount: userJobs.length,
                    itemBuilder: (ctx, idx) =>
                        Container(
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(5.r),
                            color: Colors.black54,
                          ),
                          padding: EdgeInsets.all(5.r),
                          height: 20.h,
                          child: Row(
                            children: [
                              InkWell(
                                onTap: () {
                                  userJobs.removeWhere((e) =>
                                  e == userJobs[idx]);

                                  setState(() {});
                                },
                                child: Icon(
                                  Icons.delete,
                                  size: 20.r,
                                  color: Colors.redAccent,
                                ),
                              ),
                              SizedBox(
                                width: 5.w,
                              ),
                              Text(
                                userJobs[idx],
                                style: MyStyles.textsmall.copyWith(
                                    fontSize: 13.r),
                              ),
                            ],
                          ),
                        ),
                    separatorBuilder: (ctx, idx) =>
                        SizedBox(
                          width: 5.w,
                        ),
                  ),
                ),
                buildConditionsRow(),
                if (wasSignig == false)
                  SizedBox(
                      height: 40.h,
                      width: 280.w,
                      child: ElevatedButton(
                          style: ElevatedButton.styleFrom(
                            backgroundColor: Colors.orangeAccent,
                          ),
                          onPressed: () async {
                            if (!acceptConditions) {
                              showAlertToast(
                                  'برجاء الموافقه علي الشروط والأحكام',
                                  context);
                            } else {
                              if (userJobs.any((e) =>
                                  jobs.any((element) => element == e))) {
                                wasSignig = true;
                                setState(() {});
                                UserModel userModel = UserModel(
                                  date: DateTime.now().toString(),
                                  comments: [],
                                  services: userJobs,
                                  location: locationController.text.trim(),
                                  name: nameController.text.trim(),
                                  phone: '+966${phoneController.text.trim()}',
                                  serial: seriallController.text.trim(),
                                  stars: '',
                                  wasCustomer: false,
                                  assessments: [],
                                  jobsDone: [],
                                  imageUrl: '',
                                  hourlyRate: '',
                                  goods: [],
                                  projects: [],
                                );
                                if (nameController.text.isEmpty ||
                                    locationController.text.isEmpty ||
                                    phoneController.text.isEmpty ||
                                    seriallController.text.isEmpty ||
                                    jobs.isEmpty) {
                                  showToast('برجاء ملئ جميع الحقول',
                                      context: context,
                                      backgroundColor: Colors.red,
                                      position: StyledToastPosition.top);
                                } else {
                                  if (await BlocProvider.of<AuthCubit>(context)
                                      .checkUserExistanceFromCubit(
                                      userModel.phone)) {
                                    showToast("هذا الرقم مستخدم مسبقا",
                                        position: StyledToastPosition.top,
                                        backgroundColor: Colors.red,
                                        context: context);
                                  } else {
                                    await BlocProvider.of<AuthCubit>(context)
                                        .verifyPhoneNumber2(
                                        wasExisted: false,
                                        phone: userModel.phone,
                                        context: context,
                                        userModel: userModel)
                                        .timeout(const Duration(seconds: 7),
                                        onTimeout: () {
                                          showAlertToast(
                                              'تحقق من قوه شبكه الأنترنت',
                                              context);
                                        });
                                    await Future.delayed(
                                        const Duration(seconds: 9));
                                  }
                                }
                                wasSignig = false;
                                setState(() {});
                              } else {
                                showAlertToast(
                                    'برجاء أضافة خدمة أو أكثر من الخدمات الأساسية',
                                    context);
                              }
                            }
                          },
                          child: Text(
                            'إنشاء حساب',
                            style: MyStyles.textsmall
                                .copyWith(color: Colors.black),
                          ))),
                if (wasSignig == true)
                  const CircularProgressIndicator(
                    color: Colors.yellowAccent,
                  ),
              ],
            ),
          ),
          Positioned(
            top: 239.h,
            left: 13.w,
            child: customSearchDelegate(
                controller: locationController, onTap: () {}),
          ),
        ],
      ),
    );
  }

  void searchForCity(String text) {
    if (text.isEmpty) {
      searchedCites = [];
      setState(() {});
    } else {
      searchedCites = AllCities.cities
          .where((e) {
        return e.toString().contains(text);
      })
          .toList()
          .map((e) => e)
          .toSet()
          .toList();
      setState(() {});
    }
  }

  Widget customSearchDelegate({
    required TextEditingController controller,
    required Function onTap,
  }) {
    return SizedBox(
      height: searchedCites.isEmpty ? 0 : 200.h,
      width: searchedCites.isEmpty ? 0 : 339.w,
      child: ListView.separated(
          separatorBuilder: (ctx, idx) {
            if (idx == searchedCites.length) {
              return const SizedBox();
            } else {
              return Divider(
                height: 1.h,
                thickness: 2.w,
                color: Colors.black54,
              );
            }
          },
          itemCount: searchedCites.length,
          padding: EdgeInsets.zero,
          itemBuilder: (ctx, idx) =>
              InkWell(
                onTap: () {
                  controller.text = searchedCites[idx];
                  searchedCites = [];
                  setState(() {});

                  onTap();
                },
                child: Container(
                  color: MyStyles.c1,
                  padding:
                  EdgeInsets.symmetric(vertical: 10.h, horizontal: 5.w),
                  width: 335.w,
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.end,
                    children: [
                      Text(
                        searchedCites[idx],
                        textDirection: TextDirection.rtl,
                        style: MyStyles.textsmall
                            .copyWith(color: Colors.black, fontSize: 15.r),
                      ),
                      SizedBox(
                        width: 5.w,
                      ),
                      Icon(
                        Icons.map,
                        size: 25.r,
                        color: MyStyles.c2,
                      ),
                    ],
                  ),
                ),
              )),
    );
  }

  Row buildJobsRow() {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        CustomField(
          onTap: () {
            adjustCursor(jobController, setState);
          },
          controller: jobController,
          width: 150.w,
          hint: 'إضافه خدمات أخري',
          icon: InkWell(
            child: Icon(
              Icons.add,
              size: 20.r,
              color: Colors.black54,
            ),
            onTap: () {
              if (jobController.text.isNotEmpty) {
                userJobs.add(jobController.text);
                userJobs = userJobs.toSet().toList();
                jobController.clear();

                setState(() {});
              }
            },
          ),
        ),
        SizedBox(
          width: 7.w,
        ),
        Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10.r),
            color: Colors.black54,
          ),
          width: 150.w,
          height: 50.h,
          child: DropdownButtonHideUnderline(
            child: DropdownButton(
                iconSize: 10.r,
                alignment: AlignmentDirectional.centerEnd,
                hint: Text(
                  '  إضافه الخدمات ',
                  style: MyStyles.textsmall.copyWith(fontSize: 15.r),
                  textAlign: TextAlign.center,
                ),
                borderRadius: BorderRadius.circular(10.r),
                dropdownColor: Colors.black87,
                items: [
                  ...jobs
                      .map(
                        (e) =>
                        DropdownMenuItem(
                          onTap: () {
                            userJobs.add(e);
                            userJobs = userJobs.toSet().toList();

                            setState(() {});
                          },
                          alignment: AlignmentDirectional.centerEnd,
                          value: e,
                          child: Text(
                            e,
                            style: MyStyles.textsmall.copyWith(),
                            textAlign: TextAlign.end,
                          ),
                        ),
                  )
                      .toList(),
                ],
                onChanged: (val) {}),
          ),
        ),
      ],
    );
  }

  Widget buildDropdownButton() {
    return DropdownButtonHideUnderline(
      child: Container(
        height: 40.h,
        decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10.r), color: Colors.black45),
        child: DropdownButton(
          borderRadius: BorderRadius.circular(15.r),
          dropdownColor: MyStyles.c2,
          alignment: AlignmentDirectional.centerEnd,
          hint: const Text(''),
          style: MyStyles.textsmall.copyWith(fontSize: 17.r),
          value: personAccount,
          items: const [
            DropdownMenuItem(
                value: 1,
                child: Text(
                  '  حساب شخصي   ',
                  textDirection: TextDirection.rtl,
                )),
            DropdownMenuItem(
              value: 2,
              child: Text(
                '  حساب شركات    ',
                textDirection: TextDirection.rtl,
              ),
            ),
          ],
          onChanged: (val) {
            personAccount = val! ?? 1;
            setState(() {});
          },
        ),
      ),
    );
  }
}
