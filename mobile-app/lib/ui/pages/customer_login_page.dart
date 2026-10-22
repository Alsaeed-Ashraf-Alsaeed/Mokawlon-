// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import '../../data.dart';
import '../../data/account_name.dart';
import '../../data/countries.dart';
import '../../data/models/company_model.dart';
import '../../logic/auth_cubit/auth_cubit.dart';
import '../../logic/auth_cubit/auth_states.dart';
import '../../shared.dart';
import '../../styles/my_style.dart';
import '../widgets/auth/auth_widgets.dart';
import 'privacy_policy_page.dart';
import '../widgets/place_picker.dart';
import 'package:real_state/ui/widgets/otp_channel_picker.dart';

/// Customer ("طالب خدمة") registration.
///
/// Presented like a standard sign-up form — white page, a title bar, labelled
/// fields, one primary action — rather than the green hero panel and progress
/// bar it carried before, which made it read as a different app to the login
/// screen it is reached from.
class CustomerLoginPage extends StatefulWidget {
  const CustomerLoginPage({super.key});

  @override
  State<CustomerLoginPage> createState() => _CustomerLoginPageState();
}

class _CustomerLoginPageState extends State<CustomerLoginPage> {

  /// How the code should arrive: `whatsapp` (the default) or `sms`.
  ///
  /// WhatsApp is preselected because it is what this market uses and what the
  /// cheaper gateway sends. What matters for Apple's Guideline 4.2.3(i) is not
  /// which option starts selected but that a working one needs nothing
  /// installed: رسالة نصية sits beside it, one tap away, on every screen that
  /// asks for a number. See [OtpChannelPicker].
  String _channel = 'whatsapp';
  final TextEditingController nameController = TextEditingController();
  final TextEditingController locationController = TextEditingController();
  final TextEditingController phoneController = TextEditingController();

  /// Chosen dial code. Replaces the hardcoded `+966` prefix.
  Country selectedCountry = Countries.saudiArabia;

  bool acceptConditions = false;
  bool wasSignig = false;

  String? _nameError;
  String? _cityError;
  String? _phoneError;

  @override
  void dispose() {
    nameController.dispose();
    locationController.dispose();
    phoneController.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- validation

  String? _validateName(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) return 'برجاء إدخال الاسم';
    if (value.length < 3) return 'الاسم قصير جداً';
    return accountNameRefusal(value);
  }

  String? _validateCity(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) return 'برجاء اختيار المدينة';
    // [AllCities.isPlace], not `cities.contains`: the sentinel 'الكل' is a
    // member of `cities`, so the old check accepted "all cities" as a place of
    // residence and stored an account no city filter can ever return.
    if (!AllCities.isPlace(value)) {
      return 'برجاء اختيار المدينة من القائمة';
    }
    return null;
  }

  String? _validatePhone(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) return 'برجاء إدخال رقم الجوال';
    if (!RegExp(r'^[0-9]+$').hasMatch(value)) return 'برجاء إدخال أرقام فقط';
    if (value.length < 6 || value.length > 15) return 'رقم الجوال غير صحيح';
    return null;
  }

  /// Fills in every inline error at once. Returns true when the form is valid.
  bool _validateAll() {
    setState(() {
      _nameError = _validateName(nameController.text);
      _cityError = _validateCity(locationController.text);
      _phoneError = _validatePhone(phoneController.text);
    });
    return _nameError == null && _cityError == null && _phoneError == null;
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return BlocListener<AuthCubit, AuthStates>(
      listener: (ctx, state) {
        if (state is AuthValidationStates) {
          showSnackBar(state.validator, context);
        }
      },
      child: AuthScaffold(
        title: 'إنشاء حساب',
        subtitle: 'حساب طالب خدمة — انشر مشروعك واختر المقاول المناسب',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AuthField(
              label: 'الاسم',
              hint: 'الاسم بالكامل',
              icon: Icons.person_outline,
              controller: nameController,
              enabled: !wasSignig,
              maxLength: 60,
              error: _nameError,
              onChanged: (val) =>
                  setState(() => _nameError = _validateName(val)),
            ),
            SizedBox(height: 18.h),
            // المنطقة ← المدينة. No حي rung: an account stores a city and
            // nothing finer, and every city filter in the product compares
            // this value by equality.
            PlaceField(
              label: 'المدينة',
              hint: 'اختر مكان الإقامة',
              value: PlaceSelection(city: locationController.text),
              enabled: !wasSignig,
              error: _cityError,
              districts: false,
              onChanged: (PlaceSelection picked) => setState(() {
                locationController.text = picked.city;
                _cityError = _validateCity(picked.city);
              }),
            ),
            SizedBox(height: 18.h),
            AuthPhoneField(
              controller: phoneController,
              selected: selectedCountry,
              enabled: !wasSignig,
              error: _phoneError,
              onCountryChanged: (country) =>
                  setState(() => selectedCountry = country),
              onChanged: (val) =>
                  setState(() => _phoneError = _validatePhone(val)),
            ),
            SizedBox(height: 18.h),
            OtpChannelPicker(
              channel: _channel,
              enabled: !wasSignig,
              onChanged: (String value) => setState(() => _channel = value),
            ),
            SizedBox(height: 20.h),
            AuthTermsRow(
              value: acceptConditions,
              onChanged: (val) => setState(() => acceptConditions = val),
              onShowTerms: _showConditions,
              onShowPrivacy: _showPrivacy,
            ),
            SizedBox(height: 22.h),
            AuthPrimaryButton(
              label: 'إنشاء حساب',
              busy: wasSignig,
              onPressed: _submit,
            ),
          ],
        ),
      ),
    );
  }

  void _showPrivacy() => Navigator.of(context)
      .push(MaterialPageRoute<void>(builder: (_) => const PrivacyPolicyPage()));

  Future<void> _showConditions() async {
    await showAlertDialog(
      context: context,
      content: Column(
        children: [
          Text(
            'اتفاقية الاستخدام',
            style: MyStyles.textsmall
                .copyWith(color: Colors.orangeAccent, fontSize: 24.r),
            textAlign: TextAlign.center,
          ),
          Text('مقدمة',
              style: MyStyles.textsmall, textAlign: TextAlign.center),
          Text(conditions,
              style: MyStyles.textsmall, textAlign: TextAlign.center),
          SizedBox(height: 10.h),
          SizedBox(
            height: 34.h,
            width: 240.w,
            child: ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.orangeAccent,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
              onPressed: () {
                setState(() => acceptConditions = true);
                Navigator.of(context).pop();
              },
              child: Text(
                'الموافقة على الشروط',
                style: MyStyles.textsmall.copyWith(color: Colors.black),
              ),
            ),
          ),
        ],
      ),
    );
    if (mounted) setState(() {});
  }

  // ------------------------------------------------------------------- submit

  Future<void> _submit() async {
    FocusScope.of(context).unfocus();

    // Everything is checked *before* a UserModel exists.
    if (!_validateAll()) {
      showToast('برجاء ملء جميع الحقول',
          context: context,
          backgroundColor: Colors.red,
          position: StyledToastPosition.top);
      return;
    }
    if (!acceptConditions) {
      showAlertToast('برجاء الموافقة على الشروط والأحكام', context);
      return;
    }

    final UserModel userModel = UserModel(
      // A real timestamp: the old empty string made `date.substring(0, 16)`
      // throw a RangeError everywhere the profile was rendered.
      date: DateTime.now().toUtc().toString(),
      comments: [],
      services: <String>[],
      location: locationController.text.trim(),
      name: nameController.text.trim(),
      phone: selectedCountry.composePhone(phoneController.text),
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

    final AuthCubit cubit = BlocProvider.of<AuthCubit>(context);
    // Sign-up sends the code the same two ways sign-in does; see
    // [OtpChannelPicker] for why SMS is the default.
    cubit.channel = _channel;
    setState(() => wasSignig = true);
    try {
      // The API build learns "already used" only after the code (see AuthCubit).
      final bool exists = !cubit.apiSignIn &&
          await cubit.checkUserExistanceFromCubit(userModel.phone);
      if (!mounted) return;
      if (exists) {
        showToast('هذا الرقم مستخدم مسبقاً',
            position: StyledToastPosition.top,
            backgroundColor: Colors.red,
            context: context);
        return;
      }
      await cubit.verifyPhoneNumber2(
        wasExisted: false,
        phone: userModel.phone,
        context: context,
        userModel: userModel,
      );
      if (!mounted) return;
      await Future<void>.delayed(const Duration(seconds: 3));
    } finally {
      if (mounted) setState(() => wasSignig = false);
    }
  }
}
