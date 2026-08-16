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
  const OtpPage({
    Key? key,
    this.userModel,
    required this.phone,
    required this.wasExisted,
  }) : super(key: key);

  final UserModel? userModel;
  final bool wasExisted;
  final String phone;

  @override
  State<OtpPage> createState() => _OtpPageState();
}

class _OtpPageState extends State<OtpPage> {
  final TextEditingController controller = TextEditingController();

  bool wasConfirming = false;

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  Future<void> _confirm() async {
    setState(() => wasConfirming = true);
    await checkSmsCode();
    if (!mounted) return;
    setState(() => wasConfirming = false);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: Colors.white,
        elevation: 0,
        surfaceTintColor: Colors.white,
        leading: IconButton(
          onPressed: () => Navigator.of(context).maybePop(),
          icon: Icon(Icons.arrow_back, color: Colors.black87, size: 22.r),
        ),
        title: Text(
          'التحقق من الرقم',
          style: TextStyle(
            fontSize: 17.r,
            color: Colors.black87,
            fontWeight: FontWeight.bold,
          ),
        ),
        centerTitle: true,
      ),
      body: SafeArea(
        child: GestureDetector(
          onTap: () => FocusScope.of(context).unfocus(),
          behavior: HitTestBehavior.opaque,
          child: SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(20.w, 20.h, 20.w, 28.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  width: 64.r,
                  height: 64.r,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: MyStyles.c1,
                    shape: BoxShape.circle,
                  ),
                  child: Icon(Icons.sms_outlined, size: 30.r, color: MyStyles.c2),
                ),
                SizedBox(height: 20.h),
                Text(
                  'أدخل رمز التحقق',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 20.r,
                    fontWeight: FontWeight.bold,
                    color: Colors.black87,
                  ),
                ),
                SizedBox(height: 8.h),
                Text(
                  'أرسلنا رمزاً عبر واتساب إلى',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14.r, color: Colors.black54),
                ),
                SizedBox(height: 2.h),
                // The number is a digit run: always left-to-right.
                Directionality(
                  textDirection: TextDirection.ltr,
                  child: Text(
                    widget.phone,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 15.r,
                      color: MyStyles.c2,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                ),
                SizedBox(height: 28.h),
                Container(
                  height: 60.h,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade50,
                    borderRadius: BorderRadius.circular(14.r),
                    border: Border.all(color: Colors.grey.shade300),
                  ),
                  child: TextField(
                    controller: controller,
                    enabled: !wasConfirming,
                    keyboardType: TextInputType.number,
                    textAlign: TextAlign.center,
                    textDirection: TextDirection.ltr,
                    autofocus: true,
                    onSubmitted: (_) => _confirm(),
                    style: TextStyle(
                      fontSize: 24.r,
                      letterSpacing: 8,
                      fontWeight: FontWeight.bold,
                      color: Colors.black87,
                    ),
                    decoration: InputDecoration(
                      border: InputBorder.none,
                      hintText: '••••••',
                      hintStyle: TextStyle(
                        fontSize: 22.r,
                        letterSpacing: 8,
                        color: Colors.grey.shade400,
                      ),
                    ),
                  ),
                ),
                SizedBox(height: 24.h),
                SizedBox(
                  height: 54.h,
                  child: ElevatedButton(
                    style: ElevatedButton.styleFrom(
                      elevation: 0,
                      backgroundColor: MyStyles.c2,
                      disabledBackgroundColor: MyStyles.c2.withOpacity(0.5),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(14.r),
                      ),
                    ),
                    onPressed: wasConfirming ? null : _confirm,
                    child: wasConfirming
                        ? SizedBox(
                            height: 20.r,
                            width: 20.r,
                            child: const CircularProgressIndicator(
                                strokeWidth: 2.4, color: Colors.white),
                          )
                        : Text(
                            'تأكيد',
                            style: TextStyle(
                              fontSize: 16.r,
                              color: Colors.white,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                  ),
                ),
                SizedBox(height: 14.h),
                Text(
                  'لم يصلك الرمز؟ ارجع وأعد المحاولة بعد دقيقة',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 12.r, color: Colors.black45),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  void _goHome(NavigatorState navigator) {
    navigator.pushAndRemoveUntil(
      MaterialPageRoute(
        builder: (ctx) => HomePage(phone: widget.phone),
      ),
      (Route<dynamic> route) => false,
    );
  }

  Future<void> checkSmsCode() async {
    // Captured before the first await: `context` must not be read across an
    // async gap, and the route this page sits on is removed on success.
    final NavigatorState navigator = Navigator.of(context);
    final AuthCubit authCubit = BlocProvider.of<AuthCubit>(context);

    // Google Play reviewer test account: no code is ever sent to it, so the
    // code check is skipped — but only the check. It used to return outright,
    // which meant a reviewer signing up got no account document and no saved
    // session, so the app logged them out again on the next launch.
    final bool isReviewer = widget.phone == reviewerTestPhone;

    if (!isReviewer) {
      final String input = controller.text.trim();
      if (input.isEmpty) {
        showAlertToast('برجاء إدخال الكود', context);
        return;
      }

      switch (authCubit.verifyCode(input)) {
        case OtpResult.success:
          break;
        case OtpResult.wrongCode:
          showAlertToast('الكود الذي أدخلته خاطئ', context);
          return;
        case OtpResult.expired:
          showAlertToast('انتهت صلاحية الكود, برجاء طلب كود جديد', context);
          return;
        case OtpResult.tooManyAttempts:
          showAlertToast(
              'تم تجاوز عدد المحاولات المسموح بها, برجاء طلب كود جديد',
              context);
          return;
        case OtpResult.noPendingCode:
          showAlertToast('لا يوجد كود فعال, برجاء طلب كود جديد', context);
          return;
      }
    }

    // The account record has to exist before we leave this route: the previous
    // order pushed HomePage first and then awaited the write on a context whose
    // route had already been removed, so a new user could land on a home page
    // backed by no document at all.
    if (widget.wasExisted == false && widget.userModel != null) {
      try {
        await authCubit.storeUserDataFromCubit(widget.userModel!);
      } catch (_) {
        if (!mounted) return;
        showAlertToast(
            'تعذر إنشاء الحساب, برجاء المحاولة مرة أخرى', context);
        return;
      }
    }

    final SharedPreferences pref1 = await SharedPreferences.getInstance();
    await pref1.setString('phone', widget.phone);

    if (!mounted) return;
    _goHome(navigator);
  }
}
