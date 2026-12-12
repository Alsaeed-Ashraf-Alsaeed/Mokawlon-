// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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

/// The signup wall: reached from the sign-in page when the
/// code was right and the number has NO account — which is the first moment
/// the app may know that; asking earlier would be the enumeration oracle the
/// API refuses to be. Name, role, «الموافقة على الشروط» and «أقر بأن عمري 18
/// سنة أو أكثر» (legal issue 29-a) are all A3 takes —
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
  bool _adult = false; // [kAdultStatement] (legal issue 29-a)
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
    if (!_adult) {
      showAlertToast(kAdultRequired, context);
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
            Expanded(
              child: ListView(
                children: <Widget>[
                  Text('لا يوجد حساب على ${widget.phone}، أنشئ حسابك الآن', style: TextStyle(fontSize: 15.sp, color: AppTheme.textFaint)),
                  SizedBox(height: 16.r),
                  TextField(
                    controller: _name,
                    textInputAction: TextInputAction.done,
                    decoration: InputDecoration(labelText: 'الاسم', errorText: _nameError),
                    onSubmitted: (_) => _register(),
                  ),
                  SizedBox(height: 20.r),
                  Text('اختر نوع حسابك', style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w700)),
                  SizedBox(height: 10.r),
                  const _WhichAccount(),
                  SizedBox(height: 12.r),
                  for (final SignupRole role in signupRoles) ...<Widget>[
                    _RoleCard(
                      role: role,
                      selected: _role == role.value,
                      onTap: () => setState(() => _role = role.value),
                    ),
                    SizedBox(height: 12.r),
                  ],
                  const _Comparison(),
                  SizedBox(height: 12.r),
                ],
              ),
            ),
            SizedBox(height: 8.r),
            AuthTermsRow(
              value: _accepted,
              onChanged: (bool v) => setState(() => _accepted = v),
              onShowTerms: () => _open(const TermsPage()),
              onShowPrivacy: () => _open(const PrivacyPolicyPage()),
            ),
            AuthAdultRow(value: _adult, onChanged: (bool v) => setState(() => _adult = v)),
            SizedBox(height: 8.r),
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

/// One account type offered at sign-up, with what it can do (the owner, 6 Nov 2026: "as now the
/// normal user can publish advertiese and properties, we have to update the sign up so we tell them
/// everything … change the name to normal user and below it you can ask for a project you can
/// publish a property you can publish an advertiese and so on"; then: "not normal user pick a more
/// better name descriptive of their role" — «صاحب مشروع أو عقار», what that account comes for). Each line names a door the app
/// really opens to that account: a property, a market listing and a sponsored advert are open to
/// every signed-in account; a request is a customer's, a quote a contractor's.
///
/// Then (6 Nov): "register as contractor if you want to apply for jobs … register as normal user if
/// you want to ask for a help and also publish properties, add a lot of instructions to show the
/// user the diff between them". So each card also says who it is for and what it does NOT do, and
/// [signupComparison] sets the two side by side. Each "not" is a door the server or the app shuts:
/// a quote, a portfolio and verification answer `not_a_contractor` to any other account, and the
/// app offers «اطلب خدمة» only to an account that is not a contractor.
class SignupRole {
  const SignupRole({
    required this.value,
    required this.title,
    required this.icon,
    required this.forWhom,
    required this.short,
    required this.abilities,
    required this.notFor,
  });

  /// What A3 takes as `role`.
  final String value;
  final String title;
  final IconData icon;

  /// «سجّل بهذا الحساب إذا…»: who should choose it.
  final String forWhom;

  /// The account in one line, for the sign-in screen's «إنشاء حساب» sheet. The owner, 6 Nov 2026:
  /// "make it simple the bottom sheet that tells the user what account to pick"; the full cards
  /// stay on this page.
  final String short;
  final List<String> abilities;

  /// What this account cannot do, and which account can.
  final List<String> notFor;
}

/// One row of «الفرق بين الحسابين»: what, and whether each account can.
class SignupDifference {
  const SignupDifference(this.label, {required this.customer, required this.contractor});
  final String label;
  final bool customer;
  final bool contractor;
}

const List<String> signupGuide = <String>[
  'تبحث عن مقاول ينفّذ لك عملًا؟ اختر «صاحب مشروع أو عقار»',
  'تنفّذ أعمال المقاولات وتريد مشاريع جديدة؟ اختر «مقاول»',
  'تريد عرض عقار أو نشر إعلان أو بيع منتج فقط؟ الحسابان يستطيعان ذلك',
];

const List<SignupDifference> signupComparison = <SignupDifference>[
  SignupDifference('نشر طلب مشروع واستقبال عروض الأسعار', customer: true, contractor: false),
  SignupDifference('تقديم عروض أسعار على المشاريع', customer: false, contractor: true),
  SignupDifference('ملف تجاري بالأعمال السابقة والتقييمات', customer: false, contractor: true),
  SignupDifference('توثيق الحساب كمقاول', customer: false, contractor: true),
  SignupDifference('عرض عقار للبيع أو الإيجار', customer: true, contractor: true),
  SignupDifference('نشر إعلان', customer: true, contractor: true),
  SignupDifference('عرض منتجات ومعدات في السوق', customer: true, contractor: true),
  SignupDifference('المحادثة', customer: true, contractor: true),
];

const List<SignupRole> signupRoles = <SignupRole>[
  SignupRole(
    value: 'customer',
    title: 'صاحب مشروع أو عقار',
    icon: Icons.person_outline,
    forWhom: 'سجّل بهذا الحساب إذا كنت تريد تنفيذ مشروع (بناء، ترميم، تشطيب…) وتبحث عن مقاول، أو تريد عرض عقارك أو الإعلان عن نشاطك.',
    short: 'تطلب مشروعك وتستقبل عروض أسعار المقاولين',
    abilities: <String>[
      'اطلب مشروعك واستقبل عروض أسعار من المقاولين',
      'تواصل مع المقاولين بالمحادثة واطلب مساعدتهم',
      'اعرض عقارك للبيع أو الإيجار',
      'انشر إعلانًا عن نشاطك أو خدماتك',
      'اعرض منتجاتك ومعداتك في السوق',
      'احفظ أفكار التصميم من أعمال المقاولين',
      'قيّم المقاول بعد انتهاء العمل',
    ],
    notFor: <String>[
      'لا يقدّم عروض أسعار على المشاريع، فهذا لحساب المقاول',
      'لا يملك ملفًا تجاريًا بالأعمال السابقة ولا توثيق المقاول',
    ],
  ),
  SignupRole(
    value: 'contractor',
    title: 'مقاول',
    icon: Icons.engineering_outlined,
    forWhom: 'سجّل بهذا الحساب إذا كنت مقاولًا أو مؤسسة مقاولات أو حرفيًا، وتريد الحصول على مشاريع وتقديم عروض أسعارك عليها.',
    short: 'تتقدّم على المشاريع بعروض أسعارك وتعرض أعمالك',
    abilities: <String>[
      'ملف تجاري يعرض أعمالك السابقة وتقييمات عملائك',
      'تصفّح المشاريع المطلوبة وقدّم عروض أسعارك',
      'تواصل مع العملاء بالمحادثة',
      'اعرض عقاراتك للبيع أو الإيجار',
      'انشر إعلانًا عن شركتك أو خدماتك',
      'اعرض منتجاتك ومعداتك في السوق',
      'تظهر صور أعمالك في «أفكار من أعمال المقاولين»',
      'وثّق حسابك ليثق بك العملاء أكثر',
    ],
    notFor: <String>[
      'لا ينشر طلب مشروع لاستقبال العروض، فهذا لحساب صاحب المشروع',
    ],
  ),
];

class _RoleCard extends StatelessWidget {
  const _RoleCard({required this.role, required this.selected, required this.onTap});

  final SignupRole role;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final Color accent = AppTheme.accent;
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        key: ValueKey<String>('signup-role-${role.value}'),
        onTap: onTap,
        borderRadius: BorderRadius.circular(12.r),
        child: Container(
          padding: EdgeInsets.all(14.r),
          decoration: BoxDecoration(
            color: selected ? accent.withValues(alpha: 0.06) : Colors.white,
            borderRadius: BorderRadius.circular(12.r),
            border: Border.all(color: selected ? accent : const Color(0xFFDDDDDD), width: selected ? 2 : 1),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Icon(role.icon, color: accent, size: 24.r),
                  SizedBox(width: 8.r),
                  Expanded(child: Text(role.title, style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w700))),
                  Icon(selected ? Icons.radio_button_checked : Icons.radio_button_unchecked,
                      color: selected ? accent : AppTheme.textFaint, size: 22.r),
                ],
              ),
              SizedBox(height: 6.r),
              Text(role.forWhom, style: TextStyle(fontSize: 13.sp, height: 1.5, color: AppTheme.textFaint)),
              SizedBox(height: 6.r),
              Text('يستطيع:', style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700)),
              for (final String line in role.abilities)
                Padding(
                  padding: EdgeInsets.only(top: 4.r),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Padding(
                        padding: EdgeInsets.only(top: 2.r),
                        child: Icon(Icons.check_circle_outline, size: 16.r, color: accent),
                      ),
                      SizedBox(width: 6.r),
                      Expanded(child: Text(line, style: TextStyle(fontSize: 13.sp, height: 1.4))),
                    ],
                  ),
                ),
              SizedBox(height: 8.r),
              Text('لا يستطيع:', style: TextStyle(fontSize: 13.sp, fontWeight: FontWeight.w700)),
              for (final String line in role.notFor)
                Padding(
                  padding: EdgeInsets.only(top: 4.r),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Padding(
                        padding: EdgeInsets.only(top: 2.r),
                        child: Icon(Icons.remove_circle_outline, size: 16.r, color: AppTheme.textFaint),
                      ),
                      SizedBox(width: 6.r),
                      Expanded(child: Text(line, style: TextStyle(fontSize: 13.sp, height: 1.4, color: AppTheme.textFaint))),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// «أيّ حساب يناسبك؟»: the choice in three sentences, before the cards.
class _WhichAccount extends StatelessWidget {
  const _WhichAccount();

  @override
  Widget build(BuildContext context) {
    final Color accent = AppTheme.accent;
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: accent.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.lightbulb_outline, color: accent, size: 20.r),
              SizedBox(width: 6.r),
              Text('أيّ حساب يناسبك؟', style: TextStyle(fontSize: 14.sp, fontWeight: FontWeight.w700)),
            ],
          ),
          for (final String line in signupGuide)
            Padding(
              padding: EdgeInsets.only(top: 6.r),
              child: Text('• $line', style: TextStyle(fontSize: 13.sp, height: 1.5)),
            ),
        ],
      ),
    );
  }
}

/// «الفرق بين الحسابين»: what each account can do, side by side.
class _Comparison extends StatelessWidget {
  const _Comparison();

  @override
  Widget build(BuildContext context) {
    final Color accent = AppTheme.accent;
    Widget mark(bool yes) => Icon(yes ? Icons.check_circle : Icons.cancel_outlined,
        size: 18.r, color: yes ? accent : AppTheme.textFaint, semanticLabel: yes ? 'نعم' : 'لا');
    Widget head(String text) => Padding(
          padding: EdgeInsets.symmetric(vertical: 8.r, horizontal: 4.r),
          child: Text(text, textAlign: TextAlign.center, style: TextStyle(fontSize: 12.sp, fontWeight: FontWeight.w700)),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text('الفرق بين الحسابين', style: TextStyle(fontSize: 16.sp, fontWeight: FontWeight.w700)),
        SizedBox(height: 8.r),
        Table(
          key: const ValueKey<String>('signup-comparison'),
          columnWidths: const <int, TableColumnWidth>{0: FlexColumnWidth(3), 1: FlexColumnWidth(1.4), 2: FlexColumnWidth(1.2)},
          defaultVerticalAlignment: TableCellVerticalAlignment.middle,
          border: TableBorder.all(color: const Color(0xFFDDDDDD), borderRadius: BorderRadius.circular(8.r)),
          children: <TableRow>[
            TableRow(
              decoration: BoxDecoration(color: accent.withValues(alpha: 0.06)),
              children: <Widget>[head('الميزة'), head('صاحب مشروع أو عقار'), head('مقاول')],
            ),
            for (final SignupDifference row in signupComparison)
              TableRow(children: <Widget>[
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 8.r, horizontal: 8.r),
                  child: Text(row.label, style: TextStyle(fontSize: 12.sp, height: 1.4)),
                ),
                mark(row.customer),
                mark(row.contractor),
              ]),
          ],
        ),
      ],
    );
  }
}
