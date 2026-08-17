import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_styled_toast/flutter_styled_toast.dart';

import '../../data.dart';
import '../../data/countries.dart';
import '../../data/models/company_model.dart';
import '../../logic/auth_cubit/auth_cubit.dart';
import '../../shared.dart';
import '../../styles/my_style.dart';
import '../widgets/auth/auth_widgets.dart';
import '../widgets/city_picker.dart';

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
  final TextEditingController nameController = TextEditingController();
  final TextEditingController locationController = TextEditingController();
  final TextEditingController phoneController = TextEditingController();
  final TextEditingController jobController = TextEditingController();
  final TextEditingController seriallController = TextEditingController();

  /// Chosen dial code. Replaces the hardcoded `+966` prefix.
  Country selectedCountry = Countries.saudiArabia;

  List<String> userJobs = <String>[];

  /// 1 = حساب شخصي, 2 = حساب شركات.
  int personAccount = 1;

  bool wasSignig = false;
  bool acceptConditions = false;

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
    jobController.dispose();
    seriallController.dispose();
    super.dispose();
  }

  // ---------------------------------------------------------------- validation

  String? _validateName(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) {
      return _isCompany ? 'برجاء إدخال اسم المؤسسة' : 'برجاء إدخال الاسم';
    }
    if (value.length < 3) return 'الاسم قصير جداً';
    return null;
  }

  String? _validateCity(String raw) {
    final String value = raw.trim();
    if (value.isEmpty) return 'برجاء اختيار المدينة';
    if (!AllCities.cities.contains(value)) {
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
      subtitle: 'حساب مقدم خدمة — اعرض خدماتك وتقدّم على المشاريع',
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
          CityField(
            hint: 'اختر مكان العمل',
            value: locationController.text,
            enabled: !wasSignig,
            error: _cityError,
            onChanged: (city) => setState(() {
              locationController.text = city;
              _cityError = _validateCity(city);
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
              onChanged: (val) =>
                  setState(() => _serialError = _validateSerial(val)),
            ),
          ],
          SizedBox(height: 22.h),
          _buildServices(),
          SizedBox(height: 20.h),
          AuthTermsRow(
            value: acceptConditions,
            onChanged: (val) => setState(() => acceptConditions = val),
            onShowTerms: _showConditions,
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
        Container(
          height: 54.h,
          padding: EdgeInsets.symmetric(horizontal: 12.w),
          decoration: BoxDecoration(
            color: Colors.grey.shade50,
            borderRadius: BorderRadius.circular(14.r),
            border: Border.all(
              color: _jobsError != null
                  ? Colors.red.shade300
                  : Colors.grey.shade300,
            ),
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<String>(
              isExpanded: true,
              iconSize: 20.r,
              alignment: AlignmentDirectional.centerEnd,
              borderRadius: BorderRadius.circular(12.r),
              dropdownColor: Colors.white,
              hint: Text(
                'اختر من الخدمات الأساسية',
                textDirection: TextDirection.rtl,
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 14.r, color: Colors.grey.shade400),
              ),
              value: null,
              items: jobs
                  .map(
                    (e) => DropdownMenuItem<String>(
                      alignment: AlignmentDirectional.centerEnd,
                      value: e,
                      child: Text(
                        e,
                        textDirection: TextDirection.rtl,
                        textAlign: TextAlign.right,
                        style:
                            TextStyle(color: Colors.black87, fontSize: 14.r),
                      ),
                    ),
                  )
                  .toList(),
              onChanged: (val) {
                if (val == null) return;
                setState(() {
                  userJobs = <String>{...userJobs, val}.toList();
                  _jobsError = null;
                });
              },
            ),
          ),
        ),
        SizedBox(height: 10.h),
        AuthField(
          label: 'خدمة أخرى',
          hint: 'أضف خدمة غير موجودة بالقائمة',
          controller: jobController,
          enabled: !wasSignig,
          maxLength: 40,
          onSubmitted: (_) => _addTypedJob(),
        ),
        SizedBox(height: 8.h),
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: TextButton.icon(
            onPressed: _addTypedJob,
            icon: Icon(Icons.add_circle_outline, size: 18.r, color: MyStyles.c2),
            label: Text(
              'إضافة',
              style: TextStyle(
                fontSize: 14.r,
                color: MyStyles.c2,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ),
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

  void _addTypedJob() {
    final String value = jobController.text.trim();
    if (value.isEmpty) return;
    setState(() {
      userJobs = <String>{...userJobs, value}.toList();
      jobController.clear();
      _jobsError = null;
    });
  }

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

    final UserModel userModel = UserModel(
      date: DateTime.now().toUtc().toString(),
      comments: [],
      services: userJobs,
      location: locationController.text.trim(),
      name: nameController.text.trim(),
      phone: '${selectedCountry.dialCode}${phoneController.text.trim()}',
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
    setState(() => wasSignig = true);
    try {
      final bool exists =
          await cubit.checkUserExistanceFromCubit(userModel.phone);
      if (!mounted) return;
      if (exists) {
        showToast('هذا الرقم مستخدم مسبقاً',
            position: StyledToastPosition.top,
            backgroundColor: Colors.red,
            context: context);
        return;
      }
      await cubit
          .verifyPhoneNumber2(
        wasExisted: false,
        phone: userModel.phone,
        context: context,
        userModel: userModel,
      )
          .timeout(const Duration(seconds: 7), onTimeout: () {
        if (mounted) showAlertToast('تحقق من قوة شبكة الإنترنت', context);
      });
      if (!mounted) return;
      await Future<void>.delayed(const Duration(seconds: 3));
    } finally {
      if (mounted) setState(() => wasSignig = false);
    }
  }
}
