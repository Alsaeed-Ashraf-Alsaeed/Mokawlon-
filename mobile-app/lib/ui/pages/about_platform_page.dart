// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/operator.dart';
import '../../shared.dart' show openExternalUri, showDoneToast, whatsAppUri;
import '../../styles/app_theme.dart';

/// «عن المنصة»: who runs the platform and how to reach them (legal audit issue 14).
///
/// The name, the unified number, the city and one number to call or message, from `data/operator.dart`; no street
/// and no email (the owner, 9 December 2026). A fixed page: it reads nothing from the server, so it has nothing to read
/// again. Reachable from the legal rows of «حسابي», guests included: anyone dealing with the platform may ask who it is.
class AboutPlatformPage extends StatelessWidget {
  const AboutPlatformPage({super.key});

  /// What the page title and the profile row call it.
  static const String title = 'عن المنصة';

  /// The text a WhatsApp message opens with, as the support sheet's does.
  static const String whatsAppMessage = 'مرحبا، أتواصل معكم بخصوص منصة مقاولون';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, title),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 32.h),
          children: <Widget>[
            Text(
              'منصة مقاولون تملكها وتديرها $operatorName، منشأة سعودية مسجلة لدى وزارة التجارة. '
              'هذه بياناتها وطريقة التواصل معها.',
              key: const ValueKey<String>('aboutIntro'),
              style: TextStyle(fontSize: 14.r, height: 1.7, color: AppTheme.textPrimary),
            ),
            SizedBox(height: 14.h),
            Container(
              padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 4.h),
              decoration: BoxDecoration(
                color: AppTheme.card,
                borderRadius: BorderRadius.circular(12.r),
                border: Border.all(color: AppTheme.border),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  const _Field(label: 'اسم المنشأة', value: operatorName, valueKey: 'aboutOperatorName'),
                  const Divider(height: 1),
                  const _Field(
                    label: 'الرقم الوطني الموحد',
                    value: operatorUnifiedNumber,
                    valueKey: 'aboutUnifiedNumber',
                    latin: true,
                  ),
                  const Divider(height: 1),
                  const _Field(label: 'المقر', value: '$operatorCity، المملكة العربية السعودية', valueKey: 'aboutCity'),
                  const Divider(height: 1),
                  _Field(
                    label: 'الهاتف وواتساب',
                    value: operatorPhone,
                    valueKey: 'aboutPhone',
                    latin: true,
                    actions: <Widget>[
                      _Action(
                        key: const ValueKey<String>('aboutPhoneWhatsApp'),
                        icon: Icons.chat,
                        tooltip: 'واتساب',
                        onTap: () => openExternalUri(
                          context,
                          whatsAppUri(phone: operatorPhone, message: whatsAppMessage),
                          failureMessage: 'الواتساب غير مثبت على هذا الجهاز',
                        ),
                      ),
                      _Action(
                        key: const ValueKey<String>('aboutPhoneCall'),
                        icon: Icons.call,
                        tooltip: 'اتصال',
                        onTap: () => openExternalUri(
                          context,
                          Uri(scheme: 'tel', path: operatorPhone),
                          failureMessage: 'تعذر بدء الاتصال من هذا الجهاز',
                        ),
                      ),
                      _Action(
                        key: const ValueKey<String>('aboutPhoneCopy'),
                        icon: Icons.copy,
                        tooltip: 'نسخ الرقم',
                        onTap: () async {
                          await Clipboard.setData(const ClipboardData(text: operatorPhone));
                          if (context.mounted) showDoneToast('تم نسخ الرقم', context);
                        },
                      ),
                    ],
                  ),
                ],
              ),
            ),
            SizedBox(height: 14.h),
            Text(
              'لتقديم شكوى رسمية ومتابعتها برقم القيد، استخدم «الشكاوى» في صفحة حسابي.',
              key: const ValueKey<String>('aboutComplaintsHint'),
              style: TextStyle(fontSize: 13.r, height: 1.7, color: AppTheme.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}

/// One line of the card: the label at the start edge, the value under it, and any actions at the end edge. A Latin
/// value (a number, a phone) is laid out left-to-right in its own box, which stays at the page's start.
class _Field extends StatelessWidget {
  const _Field({
    required this.label,
    required this.value,
    required this.valueKey,
    this.latin = false,
    this.actions = const <Widget>[],
  });

  final String label;
  final String value;
  final String valueKey;
  final bool latin;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final Text text = Text(
      value,
      key: ValueKey<String>(valueKey),
      style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
    );
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 10.h),
      child: Row(
        children: <Widget>[
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(label, style: TextStyle(fontSize: 12.5.r, color: AppTheme.textSecondary)),
                SizedBox(height: 4.h),
                if (latin)
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Directionality(textDirection: TextDirection.ltr, child: text),
                  )
                else
                  text,
              ],
            ),
          ),
          ...actions,
        ],
      ),
    );
  }
}

class _Action extends StatelessWidget {
  const _Action({super.key, required this.icon, required this.tooltip, required this.onTap});

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      icon: Icon(icon, size: 20.r, color: AppTheme.accent),
      tooltip: tooltip,
      onPressed: onTap,
      constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
    );
  }
}
