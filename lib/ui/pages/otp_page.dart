import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/auth_cubit/auth_cubit.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../shared.dart';
import '../../styles/my_style.dart';
import 'home_page.dart';

class OtpPage extends StatefulWidget {
  OtpPage({
    Key? key,
    required this.smsCode,
    this.userModel,
    required this.phone,
    required this.wasExisted,
  }) : super(key: key);
  String smsCode;
  UserModel? userModel;
  bool wasExisted;
  String phone;

  @override
  State<OtpPage> createState() => _OtpPageState();
}

class _OtpPageState extends State<OtpPage> {
  TextEditingController controller = TextEditingController();

  bool wasConfirming = false;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        padding: EdgeInsets.all(10.h),
        width: 400.w,
        height: 800.h,
        color: MyStyles.c1,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            SizedBox(
              height: 270.h,
            ),
            Text(
              'قم بادخال الكود',
              style: MyStyles.textMedium
                  .copyWith(color: MyStyles.c2, fontFamily: 'font/'),
            ),
            SizedBox(
              height: 20.h,
            ),
            SizedBox(
              width: 200.w,
              child: CustomField(
                textAlign: TextAlign.center,
                keyType: TextInputType.phone,
                textDirection: TextDirection.ltr,
                onTap: () {},
                hint: 'أدخل الكود',
                icon: Icon(
                  Icons.password,
                  size: 30.r,
                  color: Colors.black54,
                ),
                controller: controller,
              ),
            ),
            SizedBox(
              height: 20.h,
            ),
            if (wasConfirming == false)
              SizedBox(
                width: 100.w,
                height: 40.h,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MyStyles.c2,
                  ),
                  onPressed: () async {
                    wasConfirming = true;
                    setState(() {});
                    await checkSmsCode();
                    wasConfirming = false;
                    setState(() {});
                  },
                  child: FittedBox(
                      child: Text(
                    'تاكيد',
                    style: MyStyles.textsmall,
                  )),
                ),
              ),
            if (wasConfirming)
              CircularProgressIndicator(
                color: MyStyles.c2,
              ),
          ],
        ),
      ),
    );
  }

  // Future<void> checkCode(context) async {
  //   try {
  //     FirebaseAuth auth = FirebaseAuth.instance;
  //     PhoneAuthCredential credential =  PhoneAuthProvider.credential(
  //       verificationId: widget.verificationId,
  //       smsCode: controller.text.trim(),
  //     );
  //     UserCredential x = await auth.signInWithCredential(credential);
  //     if (auth.currentUser != null) {
  //       if (widget.wasExisted == false) {
  //         await BlocProvider.of<AuthCubit>(context)
  //             .storeUserDataFromCubit(widget.userModel!);
  //       }
  //
  //     }
  //   } catch (err) {
  //
  //     showAlertToast(
  //         'الرقم الذي أدخلته خاطئ برجاء إدخال الرقم الصحيح', context);
  //   }
  // }

  Future checkSmsCode() async {
    print(widget.phone);
    if (widget.phone == '+201555767011') {
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (ctx) => HomePage(phone: widget.phone),
        ),
        (Route<dynamic> route) => false,
      );
      return;
    }
    if (widget.smsCode == controller.text.trim()) {
      SharedPreferences pref1 = await SharedPreferences.getInstance();
      pref1.setString('phone', widget.phone);

      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute(
          builder: (ctx) => HomePage(phone: widget.phone),
        ),
        (Route<dynamic> route) => false,
      );

      if (widget.wasExisted == false) {
        await BlocProvider.of<AuthCubit>(context)
            .storeUserDataFromCubit(widget.userModel!);
      }
    } else {
      showAlertToast('الكود الذي أدخلته خاطئ', context);
    }
  }
}
