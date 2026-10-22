// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../logic/auth_cubit/auth_cubit.dart';
import '../../styles/app_theme.dart';
import '../widgets/auth/auth_widgets.dart';
import 'privacy_policy_page.dart';
import 'terms_page.dart';
import 'package:real_state/shared.dart';

/// The signup wall (API build only): reached from the sign-in page when the
/// code was right and the number has NO account — which is the first moment
/// the app may know that; asking earlier would be the enumeration oracle the
/// API refuses to be. Name, role and «الموافقة على الشروط» are all A3 takes —
/// the terms and the privacy policy, accepted here as on the signup pages and
/// recorded with the account (owner, 22 October 2026); the rest of a profile is
/// the profile page's. Pops with `true` once registered.
class SignupWallPage extends StatefulWidget {
  const SignupWallPage({Key? key, required this.phone}) : super(key: key);

  final String phone;

  @override
  State<SignupWallPage> createState() => _SignupWallPageState();
}

class _SignupWallPageState extends State<SignupWallPage> {
  final TextEditingController _name = TextEditingController();
  String _role = 'customer';
  bool _accepted = false;
  bool _busy = false;
  String? _nameError;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _register() async {
    final String name = _name.text.trim();
    if (name.isEmpty) {
      setState(() => _nameError = 'برجاء إدخال الاسم');
      return;
    }
    setState(() => _nameError = null);
    if (!_accepted) {
      showAlertToast('برجاء الموافقة على الشروط والأحكام', context);
      return;
    }
    setState(() {
      _nameError = null;
      _busy = true;
    });
    final AuthCubit cubit = BlocProvider.of<AuthCubit>(context);
    try {
      await cubit.completeApiSignUp(name: name, role: _role);
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      showAlertToast(cubit.describeApiError(e), context);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('حساب جديد')),
      body: Padding(
        padding: EdgeInsets.all(20.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text('لا يوجد حساب على ${widget.phone}، أنشئ حسابك الآن', style: TextStyle(fontSize: 15.sp, color: AppTheme.textFaint)),
            SizedBox(height: 16.r),
            TextField(
              controller: _name,
              textInputAction: TextInputAction.done,
              decoration: InputDecoration(labelText: 'الاسم', errorText: _nameError),
              onSubmitted: (_) => _register(),
            ),
            SizedBox(height: 16.r),
            SegmentedButton<String>(
              segments: const <ButtonSegment<String>>[
                ButtonSegment<String>(value: 'customer', label: Text('عميل')),
                ButtonSegment<String>(value: 'contractor', label: Text('مقاول')),
              ],
              selected: <String>{_role},
              onSelectionChanged: (Set<String> s) => setState(() => _role = s.first),
            ),
            SizedBox(height: 16.r),
            AuthTermsRow(
              value: _accepted,
              onChanged: (bool v) => setState(() => _accepted = v),
              onShowTerms: () => _open(const TermsPage()),
              onShowPrivacy: () => _open(const PrivacyPolicyPage()),
            ),
            const Spacer(),
            ElevatedButton(
              onPressed: _busy ? null : _register,
              child: _busy ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2)) : const Text('إنشاء الحساب'),
            ),
          ],
        ),
      ),
    );
  }
}
