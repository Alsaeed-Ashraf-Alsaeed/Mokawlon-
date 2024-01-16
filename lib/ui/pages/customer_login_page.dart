import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/logic/auth_cubit/auth_states.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import '../../data.dart';
import '../../data/models/company_model.dart';
import '../../shared.dart';

class CustomerLoginPage extends StatefulWidget {
  const CustomerLoginPage({super.key});

  @override
  State<CustomerLoginPage> createState() => _CustomerLoginPageState();
}

class _CustomerLoginPageState extends State<CustomerLoginPage> {
  TextEditingController nameController = TextEditingController();

  TextEditingController locationController = TextEditingController();

  TextEditingController phoneController = TextEditingController();
  List<String> jobs = [];
  bool signUp = true;
  List searchedCites = [];

  bool acceptConditions = false;
  bool wasSignig = false;
  String date = '';

  @override
  void initState() {
    super.initState();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        height: 800.h,
        width: 400.w,
        color: MyStyles.c1,
        child: SingleChildScrollView(
          child: Column(
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 700),
                height: signUp ? 45.h : 100.h,
              ),
              Image.asset(
                'assets/images/main_logo.png',
                height: 170.h,
                width: 170.h,
                fit: BoxFit.cover,
              ),
              Text(
                'مقاولون',
                style: MyStyles.textLarge.copyWith(
                    color: Colors.white, height: 1, fontFamily: 'font'),
              ),
              SizedBox(
                height: 10.h,
              ),
              Container(
                margin: EdgeInsets.symmetric(vertical: 18.h, horizontal: 17.w),
                decoration: BoxDecoration(
                  image: const DecorationImage(
                      image: AssetImage(
                        'assets/images/back.jpg',
                      ),
                      fit: BoxFit.cover),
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
                height: 460.h,
                width: 400.w,
                child: buildSignUpForm(),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Row buildConditionsRow() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.end,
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
                      Text(conditions,style: MyStyles.textsmall,textAlign: TextAlign.center,),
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
              '   للإطلاع علي الشروط إضغط هنا.....  ',
              style: MyStyles.textsmall
                  .copyWith(fontSize: 11.r, color: Colors.orangeAccent),
            )),
        Text(
          'الموافقة على الشروط والأحكام ',
          style: MyStyles.textsmall.copyWith(fontSize: 11.r),
        ),
        Checkbox(
            side: const BorderSide(color: Colors.white),
            activeColor: Colors.orangeAccent,
            value: acceptConditions,
            onChanged: (val) {
              acceptConditions = val!;
              setState(() {});
            })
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

  void setTheState() {
    setState(() {});
  }

  Widget buildSignUpForm() {

    return SingleChildScrollView(
      child: BlocListener<AuthCubit, AuthStates>(
        listener: (ctx, state) {
          if (state is AuthValidationStates) {
            showSnackBar(state.validator, context);
          }
        },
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
                    height: 15.h,
                  ),
                  CustomField(
                      onTap: () {
                        adjustCursor(nameController, setTheState);
                      },
                      controller: nameController,
                      hint: 'الأسم',
                      icon: Icon(
                        Icons.person,
                        size: 30.r,
                        color: Colors.black54,
                      )),
                  SizedBox(
                    height: 15.h,
                  ),
                  CustomField(
                      onTap: () {
                        adjustCursor(locationController, setTheState);
                      },
                      controller: locationController,
                      hint: 'مكان الأقامه (المدينه)',
                      onChanged: (val) {

                        searchForCity(val);
                        setState(() {});
                      },
                      icon:
                          Icon(Icons.place, size: 30.r, color: Colors.black54)),
                  SizedBox(
                    height: 15.h,
                  ),
                  CustomField(
                    textAlign: TextAlign.start,
                    perText: '+966',
                    textDirection: TextDirection.ltr,
                    onTap: () {
                      adjustCursor(phoneController, setTheState);
                    },
                    controller: phoneController,
                    hint: 'رقم الجوال ',
                    keyType: TextInputType.phone,
                    icon: Icon(Icons.phone, size: 30.r, color: Colors.black54),
                  ),
                  buildConditionsRow(),
                  SizedBox(
                    height: 50.h,
                  ),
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
                                    'برجاء الوافقه علي الشروط والأحكام',
                                    context);
                              } else {
                                wasSignig = true;
                                setState(() {});
                                UserModel userModel = UserModel(
                                  date: date,
                                  comments: [],
                                  services: jobs,
                                  location: locationController.text.trim(),
                                  name: nameController.text.trim(),
                                  phone: '+966${phoneController.text.trim()}',
                                  serial: '',
                                  stars: '',
                                  imageUrl: '',
                                  jobsDone: [],
                                  assessments: [],
                                  wasCustomer: true,
                                  hourlyRate: '',
                                  goods: [],
                                  projects: [],
                                );
                                if (nameController.text.isEmpty ||
                                    locationController.text.isEmpty ||
                                    phoneController.text.isEmpty) {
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
                                    await Future.delayed(const Duration(seconds: 3));
                                  }
                                }

                                wasSignig = false;
                                setState(() {});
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
                left: 14.w,
                top: 200.h,
                child: CustonSearchDelegate(
                    controller: locationController, onTap: () {})),
          ],
        ),
      ),
    );
  }

  void searchForCity(text) {
    if (text.isEmpty) {
      searchedCites = [];
      setState(() {});
    } else {
      searchedCites = AllCities.cities
          .where((e) {
            return e.contains(text);
          })
          .toList()
          .map((e) => e)
          .toSet()
          .toList();
      setState(() {});
    }
  }

  Widget CustonSearchDelegate({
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
          itemBuilder: (ctx, idx) => InkWell(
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
}
