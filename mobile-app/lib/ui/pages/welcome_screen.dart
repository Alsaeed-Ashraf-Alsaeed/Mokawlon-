// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:real_state/ui/pages/signup_wall_page.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/countries.dart';
import '../../logic/auth_cubit/auth_cubit.dart';
import '../../main.dart';
import '../../styles/motion.dart';
import '../../styles/my_style.dart';
import '../widgets/home/animations.dart';
import '../widgets/home/remote_image.dart' show personPictureAsset;
import '../widgets/country_code_picker.dart';
import '../widgets/auth/auth_widgets.dart' show LatinDigitsFormatter;
import '../widgets/otp_channel_picker.dart';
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

class _WelcomePageState extends State<WelcomePage> {
  final TextEditingController phoneController = TextEditingController();
  final FocusNode _phoneFocus = FocusNode();

  /// Chosen dial code for the phone field. Defaults to Saudi Arabia.
  Country selectedCountry = Countries.saudiArabia;

  bool wasLoggingIn = false;

  /// How the code should arrive: `whatsapp` (the default) or `sms`.
  ///
  /// WhatsApp is preselected because it is what this market uses and what the
  /// cheaper gateway sends. What matters for Apple's Guideline 4.2.3(i) is not
  /// which option starts selected but that a working one needs nothing
  /// installed: رسالة نصية sits beside it, one tap away, on every screen that
  /// asks for a number. See [OtpChannelPicker].
  String _channel = 'whatsapp';
  String? _phoneError;

  @override
  void initState() {
    super.initState();
    _phoneFocus.addListener(_onFocusChanged);
  }

  void _onFocusChanged() => setState(() {});

  @override
  void dispose() {
    _phoneFocus
      ..removeListener(_onFocusChanged)
      ..dispose();
    phoneController.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- validation

  /// The site's rule, with the country picked beside the field ([validatePhone]).
  String? _validatePhone(String raw) => validatePhone(raw, selectedCountry);

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: _buildForm(),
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
                  FadeSlideIn(
                    // Tinted, not drawn as-is: the artwork is the mark in
                    // *white* on transparency, made for the green panel this
                    // screen used to sit on, so against the white ground it
                    // was rebuilt onto it rendered as a barely visible ghost.
                    // `color` fills its alpha with the brand green (`Image`
                    // blends with `BlendMode.srcIn` by default), which beats
                    // shipping a second, green copy of the same file.
                    //
                    // `splash_mark.png` rather than `main_logo.png`: the
                    // latter carries a rectangle of very-low-alpha pixels
                    // around the mark, invisible while it was drawn white but
                    // a faint green box once tinted. The splash asset is a
                    // clean alpha extraction of the same mark.
                    child: Image.asset(
                      'assets/images/splash_mark.png',
                      height: 76.h,
                      fit: BoxFit.contain,
                      color: MyStyles.c2,
                    ),
                  ),
                  SizedBox(height: 28.h),
                  FadeSlideIn(
                    delay: const Duration(milliseconds: 60),
                    child: Text(
                      'أهلاً بك',
                      textAlign: TextAlign.right,
                      style: TextStyle(
                        fontSize: 26.r,
                        fontWeight: FontWeight.bold,
                        color: Colors.black87,
                      ),
                    ),
                  ),
                  SizedBox(height: 6.h),
                  FadeSlideIn(
                    delay: const Duration(milliseconds: 110),
                    child: Text(
                      'سجّل دخولك بالجوال للمتابعة',
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 14.r, color: Colors.black54),
                    ),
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
                  AnimatedSize(
                    duration: AppMotion.fast,
                    curve: AppMotion.emphasized,
                    alignment: Alignment.topCenter,
                    child: _phoneError == null
                        ? const SizedBox(width: double.infinity)
                        : Padding(
                            padding: EdgeInsets.only(top: 6.h),
                            child: Text(
                              _phoneError!,
                              textAlign: TextAlign.right,
                              style: TextStyle(
                                  fontSize: 12.r, color: Colors.red[700]),
                            ),
                          ),
                  ),
                  SizedBox(height: 18.h),
                  OtpChannelPicker(
                    channel: _channel,
                    enabled: !wasLoggingIn,
                    onChanged: (String value) =>
                        setState(() => _channel = value),
                  ),
                  SizedBox(height: 22.h),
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
      // Left-to-right for the same reason as `AuthPhoneField`: under
      // `Locale('ar')` this Row otherwise renders the dial code to the *right*
      // of the digits, so the number reads back-to-front. The country code is
      // the first component of a phone number, so it belongs on the left.
      child: Directionality(
        textDirection: TextDirection.ltr,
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
                // Matches `AuthPhoneField`. This screen validated on submit but
                // accepted any keystroke, so a number typed with spaces, a
                // second '+' or Arabic-Indic digits looked fine until it was
                // rejected. The other entry point to the same flow refused
                // those as they were typed; the two now agree. Arabic-Indic
                // and Persian digits are folded to 0-9 FIRST (`digitsOnly`
                // matches ASCII only and would delete them).
                inputFormatters: <TextInputFormatter>[
                  const LatinDigitsFormatter(),
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(15),
                ],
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
          disabledBackgroundColor: MyStyles.c2.withValues(alpha: 0.5),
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
  /// The owner, 6 Nov 2026: "when creating a new account … a card opens a bottom sheet with old
  /// details there, you have to tell the user the roles of each account before creating", then
  /// "make it simple the bottom sheet that tells the user what account to pick". So the sheet
  /// names the two accounts as the sign-up page does ([signupRoles]), one line each, and says
  /// what both can do; the full cards and the comparison stay on the sign-up page.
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
                'اختر الحساب المناسب لك',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13.r, color: Colors.black54),
              ),
              SizedBox(height: 18.h),
              for (final SignupRole r in signupRoles) ...[
                _AccountTypeTile(
                  key: ValueKey<String>('account-type-${r.value}'),
                  title: r.title,
                  subtitle: r.short,
                  asset: personPictureAsset(contractor: r.value == 'contractor'),
                  onTap: () {
                    Navigator.of(sheetContext).pop();
                    Navigator.of(context).pushNamed(
                        r.value == 'contractor' ? 'constructor_login_page' : 'customer_login_page');
                  },
                ),
                SizedBox(height: 12.h),
              ],
              Text(
                signupGuide.last,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12.r, color: Colors.black54),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // A store-review shortcut used to sit here, matching one hard-coded number in
  // four shapes and skipping both validation and the existence check. It is
  // gone: the demo accounts are ordinary accounts now, and signing into one is
  // the same three taps as signing into any other. What makes them demo
  // accounts lives in `backend/functions/index.js`, which answers their fixed code
  // without sending a WhatsApp message — and, crucially, still mints the
  // session the old shortcut skipped.

  Future<void> _login() async {
    final String? error = _validatePhone(phoneController.text);
    if (error != null) {
      setState(() => _phoneError = error);
      return;
    }

    final String phone = selectedCountry.composePhone(phoneController.text);
    final AuthCubit cubit = BlocProvider.of<AuthCubit>(context);
    // Set before the request, since `verifyPhoneNumber2` reads it to decide
    // which route the server is asked for.
    cubit.channel = _channel;

    FocusScope.of(context).unfocus();
    setState(() => wasLoggingIn = true);
    try {
      // An account is assumed: A1 answers the same for every number, so a new
      // one is learned only after the code (see AuthCubit).
      await cubit.verifyPhoneNumber2(
        wasExisted: true,
        phone: phone,
        context: context,
        userModel: null,
      );
      if (!mounted) return;
      await Future<void>.delayed(const Duration(seconds: 3));
    } finally {
      if (mounted) setState(() => wasLoggingIn = false);
    }
  }
}

/// One row in the account-type sheet.
class _AccountTypeTile extends StatelessWidget {
  const _AccountTypeTile({
    super.key,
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
            // `chevron_right` is the one Material mirrors into a left-facing
            // arrow under RTL — the direction this tile opens in.
            Icon(Icons.chevron_right, size: 22.r, color: Colors.black38),
          ],
        ),
      ),
    );
  }
}
