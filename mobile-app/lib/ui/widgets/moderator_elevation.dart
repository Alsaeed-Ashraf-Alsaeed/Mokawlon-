// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/web_services/functions_api.dart';
import '../../styles/app_theme.dart';

/// The moderator step-up: six digits from an authenticator app.
///
/// ## Why الإدارة asks for a second thing
///
/// A moderator is a phone number — `Moderators.phones`, the same list in five
/// places — and the only proof of a phone number in this product is a code sent
/// to it. So a SIM swap, or a WhatsApp takeover, was the whole admin surface:
/// the complaints register with every complainant's name, phone and national
/// ID, the verification queue with contractors' commercial registrations, and
/// the takedown controls over everyone's content.
///
/// `elevateModerator` checks the code against a secret in `serverConfig` —
/// which `firestore.rules` denies to every client in both directions — and
/// writes a `modUntil` claim good for twelve hours.
///
/// ## Drawn INSIDE the hub, not in front of the tab
///
/// The الإدارة tab is still drawn for anyone on the list, because a tab that
/// vanishes reads as access withdrawn and there would be nowhere left to step
/// up from. The gate is here instead, which is also what `/admin` does on the
/// site.
class ModeratorGate extends StatefulWidget {
  const ModeratorGate({super.key, required this.child});

  /// The hub, shown once the code is accepted.
  final Widget child;

  @override
  State<ModeratorGate> createState() => _ModeratorGateState();
}

class _ModeratorGateState extends State<ModeratorGate> {
  final TextEditingController _code = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || _code.text.trim().length != 6) return;
    setState(() {
      _busy = true;
      _error = null;
    });

    final ModeratorElevation result =
        await FunctionsApi().elevateModerator(_code.text.trim());
    if (!mounted) return;

    if (result == ModeratorElevation.ok) {
      // `elevateModerator` already forced the token refresh; this reads the
      // claim off it so `Moderators.canModerate` answers true on the rebuild.
      await ModeratorSession.instance.refresh();
      if (!mounted) return;
      setState(() => _busy = false);
      return;
    }

    // A plain conditional rather than a switch expression: this package still
    // declares `sdk: <3.0.0`, where that syntax does not exist.
    String message;
    if (result == ModeratorElevation.wrongCode) {
      message = 'الرمز غير صحيح، تأكد من التطبيق وحاول مرة أخرى';
    } else if (result == ModeratorElevation.notEnrolled) {
      message = 'لم يتم تفعيل التحقق بخطوتين لهذا الحساب بعد';
    } else if (result == ModeratorElevation.tooManyAttempts) {
      message = 'محاولات كثيرة. انتظر ربع ساعة ثم حاول مرة أخرى';
    } else {
      message = 'تعذر التحقق، حاول مرة أخرى';
    }
    setState(() {
      _busy = false;
      _error = message;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (ModeratorSession.instance.isElevated) return widget.child;

    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الإدارة', showBack: false),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: EdgeInsets.all(24.r),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Icon(Icons.lock_outline, size: 48.r, color: AppTheme.accent),
                SizedBox(height: 16.h),
                Text(
                  'التحقق بخطوتين',
                  style: TextStyle(
                    fontSize: 20.sp,
                    fontWeight: FontWeight.bold,
                  ),
                ),
                SizedBox(height: 8.h),
                Text(
                  'أدخل الرمز من تطبيق المصادقة للدخول إلى لوحة الإشراف. '
                  'تنتهي صلاحية الدخول بعد ١٢ ساعة.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 14.sp, color: AppTheme.textSecondary),
                ),
                SizedBox(height: 24.h),
                TextField(
                  controller: _code,
                  autofocus: true,
                  enabled: !_busy,
                  keyboardType: TextInputType.number,
                  textAlign: TextAlign.center,
                  maxLength: 6,
                  // The field holds a code, not Arabic text: forced LTR so the
                  // digits read in the order they are typed.
                  textDirection: TextDirection.ltr,
                  inputFormatters: <TextInputFormatter>[
                    FilteringTextInputFormatter.digitsOnly,
                  ],
                  style: TextStyle(fontSize: 24.sp, letterSpacing: 8.w),
                  decoration: const InputDecoration(
                    hintText: '000000',
                    counterText: '',
                    border: OutlineInputBorder(),
                  ),
                  onChanged: (_) => setState(() {}),
                  onSubmitted: (_) => _submit(),
                ),
                if (_error != null) ...<Widget>[
                  SizedBox(height: 12.h),
                  Text(
                    _error!,
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13.sp, color: Colors.red),
                  ),
                ],
                SizedBox(height: 20.h),
                SizedBox(
                  width: double.infinity,
                  child: ElevatedButton(
                    onPressed:
                        _busy || _code.text.trim().length != 6 ? null : _submit,
                    child: Text(_busy ? 'جارٍ التحقق…' : 'تأكيد'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
