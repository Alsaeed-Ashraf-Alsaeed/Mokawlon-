import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import '../../data/countries.dart';
import '../../logic/auth_cubit/auth_cubit.dart';
import '../../main.dart';
import '../../styles/my_style.dart';
import '../widgets/country_code_picker.dart';
import 'home_page.dart';

/// Sign-in screen.
///
/// Laid out the way a phone-login screen normally is: white ground, logo, a
/// single labelled field, one primary action, and the "create an account" line
/// last. The previous version put the form on a dark green textured panel with
/// the account-type tiles swapping in place of the login card, which is why it
/// did not read as a login screen at all.
class WelcomePage extends StatefulWidget {
  const WelcomePage({Key? key}) : super(key: key);

  @override
  State<WelcomePage> createState() => _WelcomePageState();
}

class _WelcomePageState extends State<WelcomePage>
    with SingleTickerProviderStateMixin {
  /// Drives the intro fade only. It never gates navigation, so tapping through
  /// early cannot crash anything.
  late final AnimationController _introController;
  late final Animation<double> _logoFade;
  late final Animation<double> _overlayFade;

  final TextEditingController phoneController = TextEditingController();
  final FocusNode _phoneFocus = FocusNode();

  /// Chosen dial code for the phone field. Defaults to Saudi Arabia.
  Country selectedCountry = Countries.saudiArabia;

  bool wasLoggingIn = false;
  bool _splashDone = false;
  String? _phoneError;

  @override
  void initState() {
    super.initState();
    _introController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 1200),
    );
    _logoFade = CurvedAnimation(
      parent: _introController,
      curve: const Interval(0, 0.4, curve: Curves.easeOut),
    );
    _overlayFade = Tween<double>(begin: 1, end: 0).animate(
      CurvedAnimation(
        parent: _introController,
        curve: const Interval(0.6, 1, curve: Curves.easeIn),
      ),
    );
    _introController.addStatusListener(_onIntroStatus);
    _introController.forward();
    _phoneFocus.addListener(_onFocusChanged);
  }

  void _onIntroStatus(AnimationStatus status) {
    if (status == AnimationStatus.completed) _finishSplash();
  }

  void _onFocusChanged() => setState(() {});

  /// Removes the overlay from the tree. Safe from the status listener or from a
  /// tap that skips the intro.
  void _finishSplash() {
    if (!mounted || _splashDone) return;
    _introController.value = 1;
    setState(() => _splashDone = true);
  }

  @override
  void dispose() {
    _introController
      ..removeStatusListener(_onIntroStatus)
      ..dispose();
    _phoneFocus
      ..removeListener(_onFocusChanged)
      ..dispose();
    phoneController.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- validation

  /// Digits only, and a length that is plausible for a subscriber number once
  /// the dial code is stripped off.
  String? _validatePhone(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) return 'برجاء إدخال رقم الجوال';
    if (!RegExp(r'^[0-9]+$').hasMatch(value)) return 'برجاء إدخال أرقام فقط';
    if (value.length < 6 || value.length > 15) return 'رقم الجوال غير صحيح';
    return null;
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          _buildForm(),
          if (!_splashDone) _buildIntroOverlay(),
        ],
      ),
    );
  }

  Widget _buildForm() {
    return SafeArea(
      child: GestureDetector(
        onTap: () => FocusScope.of(context).unfocus(),
        behavior: HitTestBehavior.opaque,
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: EdgeInsets.fromLTRB(24.w, 0, 24.w, 24.h),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: constraints.maxHeight),
              // The Expanded spacer below only has a bounded height to divide
              // because IntrinsicHeight measures the column first; without it
              // the whole page fails to lay out and renders blank.
              child: IntrinsicHeight(
                child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(height: 32.h),
                  Image.asset('assets/images/main_logo.png',
                      height: 76.h, fit: BoxFit.contain),
                  SizedBox(height: 28.h),
                  Text(
                    'أهلاً بك',
                    textAlign: TextAlign.right,
                    style: TextStyle(
                      fontSize: 26.r,
                      fontWeight: FontWeight.bold,
                      color: Colors.black87,
                    ),
                  ),
                  SizedBox(height: 6.h),
                  Text(
                    'سجّل دخولك بالجوال للمتابعة',
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 14.r, color: Colors.black54),
                  ),
                  SizedBox(height: 30.h),
                  Text(
                    'رقم الجوال',
                    textAlign: TextAlign.right,
                    style: TextStyle(
                      fontSize: 13.r,
                      color: Colors.black54,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  SizedBox(height: 8.h),
                  _phoneField(),
                  if (_phoneError != null) ...[
                    SizedBox(height: 6.h),
                    Text(
                      _phoneError!,
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 12.r, color: Colors.red[700]),
                    ),
                  ],
                  SizedBox(height: 24.h),
                  _primaryButton(),
                  SizedBox(height: 12.h),
                  SizedBox(
                    height: 52.h,
                    child: TextButton(
                      onPressed: wasLoggingIn ? null : _continueAsGuest,
                      child: Text(
                        'الدخول كزائر',
                        style: TextStyle(
                          fontSize: 15.r,
                          color: MyStyles.c2,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ),
                  SizedBox(height: 20.h),
                  const Expanded(child: SizedBox()),
                  _signUpLine(),
                ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _phoneField() {
    final bool focused = _phoneFocus.hasFocus;
    return Container(
      height: 56.h,
      decoration: BoxDecoration(
        color: Colors.grey.shade50,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(
          color: _phoneError != null
              ? Colors.red.shade300
              : focused
                  ? MyStyles.c2
                  : Colors.grey.shade300,
          width: focused ? 1.6 : 1,
        ),
      ),
      child: Row(
        children: [
          CountryCodePicker(
            selected: selectedCountry,
            enabled: !wasLoggingIn,
            onChanged: (country) => setState(() => selectedCountry = country),
          ),
          Container(
            width: 1,
            height: 24.h,
            color: Colors.grey.shade300,
          ),
          Expanded(
            child: TextField(
              controller: phoneController,
              focusNode: _phoneFocus,
              enabled: !wasLoggingIn,
              keyboardType: TextInputType.phone,
              // A phone number is a digit run: always left-to-right, even in an
              // otherwise right-to-left screen.
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.left,
              style: TextStyle(fontSize: 16.r, color: Colors.black87),
              onChanged: (value) =>
                  setState(() => _phoneError = _validatePhone(value)),
              onSubmitted: (_) => _login(),
              decoration: InputDecoration(
                border: InputBorder.none,
                contentPadding: EdgeInsets.symmetric(horizontal: 12.w),
                hintText: '5XXXXXXXX',
                hintStyle: TextStyle(
                    fontSize: 15.r, color: Colors.grey.shade400),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _primaryButton() {
    return SizedBox(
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
        onPressed: wasLoggingIn ? null : _login,
        child: wasLoggingIn
            ? SizedBox(
                height: 20.r,
                width: 20.r,
                child: const CircularProgressIndicator(
                    strokeWidth: 2.4, color: Colors.white),
              )
            : Text(
                'تسجيل الدخول',
                style: TextStyle(
                  fontSize: 16.r,
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
      ),
    );
  }

  Widget _signUpLine() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Text('ليس لديك حساب؟ ',
            style: TextStyle(fontSize: 14.r, color: Colors.black54)),
        GestureDetector(
          onTap: wasLoggingIn ? null : _openAccountTypeSheet,
          child: Text(
            'إنشاء حساب',
            style: TextStyle(
              fontSize: 14.r,
              color: MyStyles.c2,
              fontWeight: FontWeight.bold,
            ),
          ),
        ),
      ],
    );
  }

  /// One short fade, tap to skip.
  Widget _buildIntroOverlay() {
    return Positioned.fill(
      child: FadeTransition(
        opacity: _overlayFade,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _finishSplash,
          child: Container(
            color: MyStyles.c2,
            alignment: Alignment.center,
            child: FadeTransition(
              opacity: _logoFade,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Image.asset('assets/images/main_logo.png',
                      height: 120.h, width: 200.w, fit: BoxFit.fitHeight),
                  SizedBox(height: 12.h),
                  Text(
                    'مقاولون',
                    style: TextStyle(
                      fontSize: 34.r,
                      color: Colors.white,
                      fontFamily: 'font',
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------------- actions

  void _continueAsGuest() {
    isGuestUser = true;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (ctx) => const HomePage(phone: 'guest'),
      ),
    );
  }

  /// Account type is a choice made on the way to registration, so it belongs in
  /// a sheet on top of the login screen rather than replacing the login form.
  Future<void> _openAccountTypeSheet() async {
    FocusScope.of(context).unfocus();
    await showModalBottomSheet<void>(
      context: context,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22.r)),
      ),
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20.w, 18.h, 20.w, 20.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Center(
                child: Container(
                  width: 40.w,
                  height: 4.h,
                  decoration: BoxDecoration(
                    color: Colors.grey.shade300,
                    borderRadius: BorderRadius.circular(4.r),
                  ),
                ),
              ),
              SizedBox(height: 18.h),
              Text(
                'نوع الحساب',
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 18.r,
                  fontWeight: FontWeight.bold,
                  color: Colors.black87,
                ),
              ),
              SizedBox(height: 4.h),
              Text(
                'اختر كيف تريد استخدام التطبيق',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13.r, color: Colors.black54),
              ),
              SizedBox(height: 18.h),
              _AccountTypeTile(
                title: 'مقدم خدمة (مقاول)',
                subtitle: 'أعرض خدماتي وأتقدم على المشاريع',
                asset: 'assets/images/const.png',
                onTap: () {
                  Navigator.of(sheetContext).pop();
                  Navigator.of(context).pushNamed('constructor_login_page');
                },
              ),
              SizedBox(height: 12.h),
              _AccountTypeTile(
                title: 'طالب خدمة',
                subtitle: 'أنشر مشروعي وأختار المقاول المناسب',
                asset: 'assets/images/owner1.png',
                onTap: () {
                  Navigator.of(sheetContext).pop();
                  Navigator.of(context).pushNamed('customer_login_page');
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// The store-review account, recognised either as the full number or as the
  /// subscriber part typed on its own. Derived from [reviewerTestPhone] so the
  /// number lives in exactly one place.
  bool _isReviewerPhone(String raw) {
    const String plain = reviewerTestPhone; // '+2015...'
    return raw == plain ||
        raw == plain.replaceFirst('+', '') ||
        raw == plain.substring(3) ||
        '${selectedCountry.dialCode}$raw' == plain;
  }

  Future<void> _login() async {
    // Store-review shortcut. Deliberately bypasses validation and the existence
    // check, and submits the canonical constant so the cubit's reviewer branch
    // recognises it.
    if (_isReviewerPhone(phoneController.text.trim())) {
      await BlocProvider.of<AuthCubit>(context).verifyPhoneNumber2(
        wasExisted: true,
        phone: reviewerTestPhone,
        context: context,
        userModel: null,
      );
      return;
    }

    final String? error = _validatePhone(phoneController.text);
    if (error != null) {
      setState(() => _phoneError = error);
      return;
    }

    final String phone =
        '${selectedCountry.dialCode}${phoneController.text.trim()}';
    final AuthCubit cubit = BlocProvider.of<AuthCubit>(context);

    FocusScope.of(context).unfocus();
    setState(() => wasLoggingIn = true);
    try {
      final bool exists = await cubit.checkUserExistanceFromCubit(phone);
      if (!mounted) return;
      if (exists) {
        await cubit.verifyPhoneNumber2(
          wasExisted: true,
          phone: phone,
          context: context,
          userModel: null,
        );
        if (!mounted) return;
        await Future<void>.delayed(const Duration(seconds: 3));
      } else {
        showToast(
          'لا يوجد حساب على هذا الرقم، برجاء إنشاء حساب جديد',
          position: StyledToastPosition.top,
          backgroundColor: Colors.red,
          duration: const Duration(seconds: 5),
          toastHorizontalMargin: 20,
          context: context,
        );
      }
    } finally {
      if (mounted) setState(() => wasLoggingIn = false);
    }
  }
}

/// One row in the account-type sheet.
class _AccountTypeTile extends StatelessWidget {
  const _AccountTypeTile({
    required this.title,
    required this.subtitle,
    required this.asset,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final String asset;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14.r),
      child: Container(
        padding: EdgeInsets.all(14.r),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14.r),
          border: Border.all(color: Colors.grey.shade300),
        ),
        child: Row(
          children: [
            Container(
              width: 48.r,
              height: 48.r,
              padding: EdgeInsets.all(6.r),
              decoration: BoxDecoration(
                color: MyStyles.c1,
                borderRadius: BorderRadius.circular(12.r),
              ),
              child: Image.asset(asset, fit: BoxFit.contain),
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 15.r,
                      fontWeight: FontWeight.bold,
                      color: Colors.black87,
                    ),
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    subtitle,
                    style: TextStyle(fontSize: 12.r, color: Colors.black54),
                  ),
                ],
              ),
            ),
            Icon(Icons.chevron_left, size: 22.r, color: Colors.black38),
          ],
        ),
      ),
    );
  }
}
