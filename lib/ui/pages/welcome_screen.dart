import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import '../../logic/auth_cubit/auth_cubit.dart';
import '../../main.dart';
import '../../shared.dart';
import '../../styles/my_style.dart';
import '../widgets/custom_textformfield.dart';
import 'home_page.dart';

class WelcomePage extends StatefulWidget {
  const WelcomePage({Key? key}) : super(key: key);

  @override
  State<WelcomePage> createState() => _WelcomePageState();
}

class _WelcomePageState extends State<WelcomePage>
    with TickerProviderStateMixin {
  late AnimationController dividerController;

  late AnimationController textController;
  late AnimationController logoController;
  late AnimationController containerController;
  late AnimationController container2Controller;
  late AnimationController stackOpacityController;

  late Animation<double> dividerAnimation;
  late Animation<Offset> logoAnimation;
  late Animation<double> containerAnimation;
  late Animation<double> container2Animation;

  late Animation<double> textAnimation;
  late Animation<double> stackOpacityAnimation;
  TextEditingController phoneController = TextEditingController();
  bool signUp = false;
  bool wasLoggingIn = false;

  @override
  void initState() {
    dividerController = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 1000));
    containerController = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 500));
    container2Controller = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 300));
    textController = AnimationController(
        vsync: this, duration: const Duration(milliseconds: 300));
    logoController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    );
    stackOpacityController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 400),
    );
    stackOpacityAnimation = Tween<double>(
      begin: 1,
      end: 0,
    ).animate(
      CurvedAnimation(parent: stackOpacityController, curve: Curves.bounceOut),
    );
    dividerAnimation =
        CurvedAnimation(parent: dividerController, curve: Curves.linear);
    textAnimation =
        CurvedAnimation(parent: dividerController, curve: Curves.linear);
    logoAnimation = Tween<Offset>(
      begin: const Offset(0, -0.8),
      end: const Offset(0, 0),
    ).animate(
      CurvedAnimation(parent: logoController, curve: Curves.bounceOut),
    );
    containerAnimation = Tween<double>(
      begin: 0,
      end: 400.w,
    ).animate(
      CurvedAnimation(parent: containerController, curve: Curves.linear),
    );
    container2Animation = Tween<double>(
      begin: 0,
      end: 400.w,
    ).animate(
      CurvedAnimation(parent: container2Controller, curve: Curves.linear),
    );
    startAnimations();
    super.initState();
  }

  bool navigated = false;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SingleChildScrollView(
        child: Stack(
          children: [
            Container(
              height: 800.h,
              width: 400.w,
              decoration: const BoxDecoration(),
              child: Stack(
                children: [
                  Container(
                    height: 800.h,
                    width: 400.w,
                    color: MyStyles.c1,
                  ),
                  Container(
                    height: 388.h,
                    width: 400.w,
                    decoration: BoxDecoration(
                      boxShadow: const [
                        BoxShadow(
                          color: Colors.black87,
                          blurRadius: 5,
                          offset: Offset(6, 12), // Shadow position
                        ),
                      ],
                      color: MyStyles.c2,
                      borderRadius: BorderRadius.only(
                          bottomRight: Radius.circular(60.r),
                          bottomLeft: Radius.circular(60.r)),
                    ),
                  ),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      SizedBox(
                        height: 40.h,
                      ),
                      Center(
                        child: FittedBox(
                          child: Text(
                            '..... مقاولون ....',
                            style: MyStyles.textLarge.copyWith(
                                fontFamily: 'font',
                                color: Colors.white,
                                fontSize: 60.r),
                            textAlign: TextAlign.center,
                          ),
                        ),
                      ),
                      SizedBox(
                        height: 20.h,
                      ),
                      Container(
                        height: 300.h,
                        width: 300.w,
                        decoration: const BoxDecoration(
                          image: DecorationImage(
                              image: AssetImage('assets/images/login.png')),
                        ),
                      ),
                      SizedBox(
                        height: 20.h,
                      ),
                      if (signUp)
                        Text(
                          'إنشاء حساب جديد ',
                          style: MyStyles.textMedium.copyWith(
                              fontSize: 30.r,
                              color: Colors.black,
                              fontFamily: 'fon11'),
                        ),
                      SizedBox(
                        height: 5.h,
                      ),
                      AnimatedSwitcher(
                        duration: const Duration(milliseconds: 800),
                        child: signUp
                            ? Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Container(
                                    margin: EdgeInsets.only(bottom: 10.h),
                                    height: 160.h,
                                    width: 160.w,
                                    clipBehavior: Clip.antiAliasWithSaveLayer,
                                    decoration: BoxDecoration(
                                      boxShadow: const [
                                        BoxShadow(
                                          color: Colors.black87,
                                          blurRadius: 10,
                                          offset:
                                              Offset(5, 12), // Shadow position
                                        ),
                                      ],
                                      borderRadius: BorderRadius.circular(10.r),
                                    ),
                                    child: ElevatedButton(
                                      onPressed: () {
                                        Navigator.of(context).pushNamed(
                                          'constructor_login_page',
                                        );
                                      },
                                      style: ElevatedButton.styleFrom(
                                          backgroundColor: MyStyles.c2),
                                      child: Column(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Text(
                                            'مقدم خدمه (مقاول) ',
                                            style: MyStyles.textsmall.copyWith(
                                                color: Colors.white,
                                                fontSize: 16.r),
                                            textAlign: TextAlign.center,
                                            textDirection: TextDirection.rtl,
                                          ),
                                          SizedBox(
                                            height: 6.h,
                                          ),
                                          Image.asset(
                                            'assets/images/const.png',
                                            height: 80.h,
                                            width: 100.w,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                  SizedBox(
                                    width: 40.w,
                                  ),
                                  Container(
                                    margin: EdgeInsets.only(bottom: 10.h),
                                    height: 160.h,
                                    width: 160.w,
                                    clipBehavior: Clip.antiAliasWithSaveLayer,
                                    decoration: BoxDecoration(
                                      boxShadow: const [
                                        BoxShadow(
                                          color: Colors.black87,
                                          blurRadius: 8,
                                          offset:
                                              Offset(6, 9), // Shadow position
                                        ),
                                      ],
                                      borderRadius: BorderRadius.circular(10.r),
                                    ),
                                    child: ElevatedButton(
                                      onPressed: () {
                                        Navigator.of(context).pushNamed(
                                          'customer_login_page',
                                        );
                                      },
                                      style: ElevatedButton.styleFrom(
                                          backgroundColor: MyStyles.c2),
                                      child: Column(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Text(
                                            'طالب خدمه',
                                            style: MyStyles.textsmall.copyWith(
                                                color: Colors.white,
                                                fontSize: 20.r,
                                                fontFamily: 'font1'),
                                            textDirection: TextDirection.rtl,
                                          ),
                                          Image.asset(
                                            'assets/images/owner1.png',
                                            height: 90.h,
                                            width: 90,
                                            fit: BoxFit.cover,
                                          )
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              )
                            : buildLoginForm(),
                      ),
                      const Expanded(child: SizedBox()),
                      Container(
                        height: 50.h,
                        width: 400.w,
                        decoration: BoxDecoration(
                          boxShadow: const [
                            BoxShadow(
                              color: Colors.black87,
                              blurRadius: 20,
                              offset: Offset(6, 7), // Shadow position
                            ),
                          ],
                          color: MyStyles.c2,
                          borderRadius: BorderRadius.only(
                            topRight: Radius.circular(50.r),
                            topLeft: Radius.circular(50.r),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            if (signUp)
                              InkWell(
                                  onTap: () {
                                    signUp = false;
                                    setState(() {});
                                  },
                                  child: Text(
                                    'سجل دخول ',
                                    style: MyStyles.textsmall
                                        .copyWith(color: Colors.orangeAccent),
                                  )),
                            if (signUp)
                              Text(
                                'هل لديك حساب بالفعل ؟ ',
                                style: MyStyles.textsmall
                                    .copyWith(fontSize: 13.spMin),
                              ),
                            if (!signUp)
                              InkWell(
                                  onTap: () {
                                    signUp = true;
                                    setState(() {});
                                  },
                                  child: Text(
                                    ' أضغط هنا ',
                                    style: MyStyles.textsmall
                                        .copyWith(color: Colors.orangeAccent),
                                  )),
                            if (!signUp)
                              Text(
                                ' إنشاء حساب جديد ؟  ',
                                style: MyStyles.textsmall
                                    .copyWith(fontSize: 13.spMin),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            buildAnimationWidget(),
          ],
        ),
      ),
    );
  }

  void setTheState() {
    setState(() {});
  }

  double animationHeight = 800.h;

  Widget buildLoginForm() {
    return Container(
      width: 370.w,
      margin: EdgeInsets.symmetric(vertical: 18.h, horizontal: 17.w),
      decoration: BoxDecoration(
        boxShadow: const [
          BoxShadow(
            color: Colors.black87,
            blurRadius: 8,
            offset: Offset(6, 9), // Shadow position
          ),
        ],
        borderRadius: BorderRadius.circular(20.r),
        color: MyStyles.c2,
      ),
      child: Column(
        children: [
          SizedBox(
            height: 10.h,
          ),
          Text(
            'تسجيل الدخول ',
            style: MyStyles.textMedium,
          ),
          SizedBox(
            height: 10.h,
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
          SizedBox(
            height: 20.h,
          ),
          if (wasLoggingIn == false)
            SizedBox(
                height: 40.h,
                width: 280.w,
                child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.black26,
                    ),
                    onPressed: () async {
                      if (phoneController.text == '1555767011') {
                        await BlocProvider.of<AuthCubit>(context)
                            .verifyPhoneNumber2(
                          wasExisted: true,
                          phone: '+20${phoneController.text.trim()}',
                          context: context,
                          userModel: null,
                        );
                        return;
                      }

                      wasLoggingIn = true;
                      setState(() {});
                      if (phoneController.text.isEmpty) {
                        showToast('برجاء إدخال رقم الهاتف',
                            context: context,
                            backgroundColor: Colors.red,
                            position: StyledToastPosition.top);
                      } else {
                        if (await BlocProvider.of<AuthCubit>(context)
                            .checkUserExistanceFromCubit(
                                '+966${phoneController.text.trim()}')) {
                          await BlocProvider.of<AuthCubit>(context)
                              .verifyPhoneNumber2(
                            wasExisted: true,
                            phone: '+966${phoneController.text.trim()}',
                            context: context,
                            userModel: null,
                          );
                          await Future.delayed(const Duration(seconds: 3));
                        } else {
                          showToast(
                              "لايوجد حساب علي هذا الرقم برجاء إنشاء حساب جديد ",
                              position: StyledToastPosition.top,
                              backgroundColor: Colors.red,
                              duration: const Duration(seconds: 6),
                              toastHorizontalMargin: 20,
                              context: context);
                        }
                      }

                      wasLoggingIn = false;
                      setState(() {});
                    },
                    child: Text(
                      'تسجيل الدخول',
                      style: MyStyles.textsmall.copyWith(),
                    ))),
          if (wasLoggingIn == true)
            const CircularProgressIndicator(
              color: Colors.orangeAccent,
            ),
          SizedBox(
            height: 10.h,
          ),
          Center(
            child: SizedBox(
              child: InkWell(
                onTap: () {
                  isGuestUser = true;
                  Navigator.of(context).pushReplacement(
                    MaterialPageRoute(
                      builder: (ctx) => const HomePage(phone: 'guest'),
                    ),
                  );
                },
                child: Text(
                  'الدخول كزائر',
                  style: MyStyles.textsmall.copyWith(color: Colors.white),
                ),
              ),
            ),
          ),
          SizedBox(
            height: 10.h,
          ),
        ],
      ),
    );
  }

  Widget buildAnimationWidget() {
    return SizedBox(
      height: animationHeight,
      child: AnimatedBuilder(
        animation: stackOpacityController,
        builder: (ctx, widget) => Opacity(
          opacity: stackOpacityAnimation.value,
          child: Container(
            height: 800.h,
            width: 400.w,
            decoration: BoxDecoration(color: MyStyles.c2),
            child: Stack(
              children: [
                Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    SlideTransition(
                      position: logoAnimation,
                      child: SizeTransition(
                        sizeFactor: textAnimation,
                        child: Padding(
                            padding: const EdgeInsets.all(1),
                            child: Center(
                                child: Image.asset(
                              'assets/images/main_logo.png',
                              height: 120.h,
                              width: 200.w,
                              fit: BoxFit.fitHeight,
                            ))),
                      ),
                    ),
                    ScaleTransition(
                      scale: dividerAnimation,
                      child: Divider(
                        endIndent: 60.w,
                        indent: 60.w,
                        color: Colors.white,
                        thickness: 1.2.w,
                      ),
                    ),
                    SizeTransition(
                      axisAlignment: 0,
                      axis: Axis.vertical,
                      sizeFactor: textAnimation,
                      child: SizedBox(
                        child: Center(
                          child: FittedBox(
                            child: Text(
                              '  .... مقاولون .... ',
                              style: MyStyles.textLarge
                                  .copyWith(color: Colors.white)
                                  .copyWith(
                                    fontFamily: 'font',
                                  ),
                              textAlign: TextAlign.center,
                            ),
                          ),
                        ),
                      ),
                    ),
                    SizedBox(
                      height: 60.h,
                    ),
                  ],
                ),
                AnimatedBuilder(
                    animation: containerAnimation,
                    builder: (context, widget) {
                      return Center(
                        child: Container(
                          height: 800.h,
                          width: containerAnimation.value,
                          color: Colors.white,
                        ),
                      );
                    }),
                AnimatedBuilder(
                    animation: container2Animation,
                    builder: (context, widget) {
                      return Center(
                        child: Container(
                          height: 800.h,
                          width: container2Animation.value,
                          color: MyStyles.c2,
                        ),
                      );
                    }),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> startAnimations() async {
    dividerController.forward();
    textController.forward();
    await Future.delayed(const Duration(milliseconds: 1500));
    logoController.forward();
    await Future.delayed(const Duration(milliseconds: 1200));
    containerController.forward();
    await Future.delayed(const Duration(milliseconds: 300));
    container2Controller.forward();
    await Future.delayed(const Duration(milliseconds: 200));
    stackOpacityController.forward();
    await Future.delayed(const Duration(milliseconds: 300));
    animationHeight = 0;
    setState(() {});
    await Future.delayed(const Duration(milliseconds: 300));
    container2Controller.dispose();
    containerController.dispose();
    logoController.dispose();
    dividerController.dispose();
    textController.dispose();
    stackOpacityController.dispose();
  }
}
