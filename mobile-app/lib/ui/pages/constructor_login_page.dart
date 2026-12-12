// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import '../../data.dart';
import '../../data/account_name.dart';
import '../../data/countries.dart';
import '../../data/models/company_model.dart';
import '../../logic/auth_cubit/auth_cubit.dart';
import '../../shared.dart';
import '../../styles/my_style.dart';
import '../widgets/auth/auth_widgets.dart';
import 'privacy_policy_page.dart';
import '../widgets/place_picker.dart';
import '../widgets/request/trade_picker.dart';
import 'package:real_state/ui/widgets/otp_channel_picker.dart';

/// Contractor ("مقدم خدمة") registration — personal or company account.
///
/// Same standard sign-up chrome as the customer form; only the extra fields
/// differ. The account-type switch stays at the top because it changes which
/// fields below it apply.
class ConstructorLoginPage extends StatefulWidget {
  const ConstructorLoginPage({super.key});

  @override
  State<ConstructorLoginPage> createState() => ConstructorLoginPageState();
}

class ConstructorLoginPageState extends State<ConstructorLoginPage> {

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
  final TextEditingController seriallController = TextEditingController();

  /// Chosen dial code. Replaces the hardcoded `+966` prefix.
  Country selectedCountry = Countries.saudiArabia;

  List<String> userJobs = <String>[];

  /// 1 = حساب شخصي, 2 = حساب شركات.
  int personAccount = 1;

  bool wasSignig = false;
  bool acceptConditions = false;
  /// [kAdultStatement] (legal issue 29-a).
  bool adultDeclared = false;

  String? _nameError;
  String? _cityError;
  String? _phoneError;
  String? _serialError;
  String? _jobsError;

  bool get _isCompany => personAccount == 2;

  @override
  void dispose() {
    nameController.dispose();
    locationController.dispose();
    phoneController.dispose();
    seriallController.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- validation

  String? _validateName(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) {
      return _isCompany ? 'برجاء إدخال اسم المؤسسة' : 'برجاء إدخال الاسم';
    }
    if (value.length < 3) return 'الاسم قصير جدًا';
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

  /// The site's rule, with the country picked beside the field ([validatePhone]).
  String? _validatePhone(String raw) => validatePhone(raw, selectedCountry);

  String? _validateSerial(String raw) {
    if (!_isCompany) return null;
    if (raw.trim().isEmpty) return 'برجاء إدخال رقم السجل التجاري';
    return null;
  }

  /// The original rule: at least one of the chosen services must come from the
  /// core list. It used to be written as `jobs.isEmpty` — the global constant,
  /// which is never empty — so it never actually fired.
  String? _validateJobs() {
    if (userJobs.isEmpty || !userJobs.any((e) => jobs.contains(e))) {
      return _isCompany
          ? 'برجاء إضافة خدمة أو أكثر من الخدمات الأساسية'
          : 'برجاء اختيار خدمة أو أكثر من الخدمات الأساسية';
    }
    return null;
  }

  /// Fills every inline error at once, before any model is built.
  bool _validateAll() {
    setState(() {
      _nameError = _validateName(nameController.text);
      _cityError = _validateCity(locationController.text);
      _phoneError = _validatePhone(phoneController.text);
      _serialError = _validateSerial(seriallController.text);
      _jobsError = _validateJobs();
    });
    return _nameError == null &&
        _cityError == null &&
        _phoneError == null &&
        _serialError == null &&
        _jobsError == null;
  }

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return AuthScaffold(
      title: 'إنشاء حساب',
      subtitle: 'حساب مقاول — اعرض خدماتك وتقدّم على المشاريع',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _buildAccountTypeSwitch(),
          SizedBox(height: 20.h),
          AuthField(
            label: _isCompany ? 'اسم المؤسسة' : 'الاسم',
            hint: _isCompany ? 'الاسم التجاري' : 'الاسم بالكامل',
            icon: Icons.person_outline,
            controller: nameController,
            enabled: !wasSignig,
            maxLength: 60,
            error: _nameError,
            onChanged: (val) => setState(() => _nameError = _validateName(val)),
          ),
          SizedBox(height: 18.h),
          // المنطقة ← المدينة. No حي rung: an account stores a city and
          // nothing finer, and the directory's filter compares it by equality.
          PlaceField(
            label: 'المدينة',
            hint: 'اختر مكان العمل',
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
          if (_isCompany) ...[
            SizedBox(height: 18.h),
            AuthField(
              label: 'السجل التجاري',
              hint: 'رقم السجل التجاري',
              icon: Icons.numbers,
              controller: seriallController,
              enabled: !wasSignig,
              maxLength: 20,
              error: _serialError,
              keyboardType: TextInputType.number,
              // Arabic-Indic and Persian digits are folded to 0-9 as they are typed.
              inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter()],
              onChanged: (val) =>
                  setState(() => _serialError = _validateSerial(val)),
            ),
          ],
          SizedBox(height: 22.h),
          _buildServices(),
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
          AuthAdultRow(
            value: adultDeclared,
            onChanged: (val) => setState(() => adultDeclared = val),
          ),
          SizedBox(height: 22.h),
          AuthPrimaryButton(
            label: 'إنشاء حساب',
            busy: wasSignig,
            onPressed: _submit,
          ),
        ],
      ),
    );
  }

  Widget _buildAccountTypeSwitch() {
    return Container(
      padding: EdgeInsets.all(4.r),
      decoration: BoxDecoration(
        color: Colors.grey.shade100,
        borderRadius: BorderRadius.circular(14.r),
      ),
      // The default option reads first, which in Arabic means rightmost.
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Row(
          children: [
            Expanded(child: _typeTab('حساب شخصي', 1)),
            Expanded(child: _typeTab('حساب شركات', 2)),
          ],
        ),
      ),
    );
  }

  Widget _typeTab(String label, int value) {
    final bool selected = personAccount == value;
    return InkWell(
      borderRadius: BorderRadius.circular(11.r),
      onTap: () {
        if (personAccount == value) return;
        setState(() {
          personAccount = value;
          // Errors were computed for the other account shape.
          _nameError = null;
          _serialError = null;
          _jobsError = null;
        });
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        padding: EdgeInsets.symmetric(vertical: 11.h),
        decoration: BoxDecoration(
          color: selected ? MyStyles.c2 : Colors.transparent,
          borderRadius: BorderRadius.circular(11.r),
        ),
        child: Text(
          label,
          textAlign: TextAlign.center,
          textDirection: TextDirection.rtl,
          style: TextStyle(
            fontSize: 14.r,
            fontWeight: FontWeight.bold,
            color: selected ? Colors.white : Colors.black54,
          ),
        ),
      ),
    );
  }

  Widget _buildServices() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          'الخدمات التي تقدمها',
          textAlign: TextAlign.right,
          style: TextStyle(
            fontSize: 13.r,
            color: Colors.black54,
            fontWeight: FontWeight.w600,
          ),
        ),
        SizedBox(height: 8.h),
        // A searchable chip picker over the same `jobs` list every filter
        // compares against — in place of a bare dropdown plus a free-text
        // "خدمة أخرى" field. The typed field is gone on purpose: anything
        // typed by hand stored a string no trade filter ever matches, so the
        // contractor was invisible to exactly the customers looking for them.
        // Same reasoning as the city picker; see `city_picker.dart`.
        Container(
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: Colors.grey.shade50,
            borderRadius: BorderRadius.circular(14.r),
            border: Border.all(
              color: _jobsError != null
                  ? Colors.red.shade300
                  : Colors.grey.shade300,
            ),
          ),
          child: TradePicker(
            selected: userJobs,
            maxSelection: 10,
            onChanged: (List<String> next) => setState(() {
              userJobs = next;
              _jobsError = null;
            }),
          ),
        ),
        SizedBox(height: 10.h),
        if (userJobs.isNotEmpty)
          Wrap(
            spacing: 6.w,
            runSpacing: 6.h,
            alignment: WrapAlignment.end,
            children: userJobs
                .map(
                  (job) => Container(
                    padding:
                        EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
                    decoration: BoxDecoration(
                      color: MyStyles.c1,
                      borderRadius: BorderRadius.circular(20.r),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        InkWell(
                          onTap: () => setState(() {
                            userJobs.remove(job);
                            _jobsError = null;
                          }),
                          child: Icon(Icons.close,
                              size: 15.r, color: Colors.black45),
                        ),
                        SizedBox(width: 6.w),
                        Text(
                          job,
                          textDirection: TextDirection.rtl,
                          style: TextStyle(
                            fontSize: 13.r,
                            color: MyStyles.c2,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                )
                .toList(),
          ),
        if (_jobsError != null)
          Padding(
            padding: EdgeInsets.only(top: 8.h),
            child: Text(
              _jobsError!,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
            ),
          ),
      ],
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

    // Validation happens before a UserModel is ever constructed.
    final bool fieldsOk = _validateAll();
    if (_jobsError != null) {
      showAlertToast(_jobsError!, context);
      return;
    }
    if (!fieldsOk) {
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
    if (!adultDeclared) {
      showAlertToast(kAdultRequired, context);
      return;
    }

    final UserModel userModel = UserModel(
      date: DateTime.now().toUtc().toString(),
      comments: [],
      services: userJobs,
      location: locationController.text.trim(),
      name: nameController.text.trim(),
      phone: selectedCountry.composePhone(phoneController.text),
      serial: _isCompany ? seriallController.text.trim() : '',
      stars: '',
      wasCustomer: false,
      imageUrl: '',
      jobsDone: [],
      assessments: [],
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
      // "Already used" is learned only after the code (see AuthCubit).
      await cubit
          .verifyPhoneNumber2(
        wasExisted: false,
        phone: userModel.phone,
        context: context,
        userModel: userModel,
      )
          // A backstop, not a deadline.
          //
          // What this awaits has its own budget already: the API client's
          // timeout on the A1 post (`ApiClient.timeout`). On the Firebase
          // build the SMS route added up to 45s more for Firebase to call
          // back — about 75s in the worst legitimate case.
          //
          // This was 7s, which is shorter than the send it was guarding, so it
          // fired on perfectly healthy sign-ins. `Future.timeout` does not
          // cancel what it stops awaiting, so the code was still on its way
          // while the user was told their internet was weak, and the OTP screen
          // — pushed from inside `verifyPhoneNumber2` — appeared long after
          // they had given up, or never, if the page was gone by then.
          //
          // iOS never had a chance at 7s: with no silent push delivered, Phone
          // Auth falls back to reCAPTCHA, and that path alone outlasts it.
          .timeout(const Duration(seconds: 90), onTimeout: () {
        if (mounted) showAlertToast('تحقق من قوة شبكة الإنترنت', context);
      });
      if (!mounted) return;
      await Future<void>.delayed(const Duration(seconds: 3));
    } finally {
      if (mounted) setState(() => wasSignig = false);
    }
  }
}
