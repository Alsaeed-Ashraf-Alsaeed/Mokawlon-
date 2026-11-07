// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../logic/moderation/moderator_elevator.dart';
import '../../styles/app_theme.dart';

/// The moderator step-up: six digits from an authenticator app.
///
/// ## Why الإدارة asks for a second thing
///
/// A moderator is an account on the database's own list, which B1 reports
/// ([ModeratorSession.isListed]; `Moderators.phones` only feeds the support
/// sheet's contacts) — and the only proof of that account's phone number is a
/// code sent to it. So a SIM swap, or a WhatsApp takeover, was the whole admin
/// surface: the complaints register with every complainant's name, phone and
/// national ID, the verification queue with contractors' commercial
/// registrations, and the takedown controls over everyone's content.
///
/// A7 checks the code and elevates the sign-in itself ([ApiElevator]); the
/// gate asks the one [buildsElevator] makes, or a test's own.
///
/// The gate follows [ModeratorSession.changes], so an elevation taken here, or
/// cleared by a queue the server refused as no longer stepped up, redraws it.
///
/// ## Drawn INSIDE the hub, not in front of the tab
///
/// The الإدارة tab is still drawn for anyone on the list, because a tab that
/// vanishes reads as access withdrawn and there would be nowhere left to step
/// up from. The gate is here instead, which is also what `/admin` does on the
/// site.
class ModeratorGate extends StatefulWidget {
  const ModeratorGate({super.key, required this.child, this.elevator, this.showBack = false});

  /// The hub, shown once the code is accepted.
  final Widget child;

  /// Where the code goes; the build's own when none is given.
  final ModeratorElevator? elevator;

  /// A back arrow on the code screen: the hub is a tab and has none, a queue opened from a
  /// notification is a pushed page and does.
  final bool showBack;

  @override
  State<ModeratorGate> createState() => _ModeratorGateState();
}

class _ModeratorGateState extends State<ModeratorGate> {
  final TextEditingController _code = TextEditingController();
  late final ModeratorElevator _elevator = widget.elevator ?? buildsElevator();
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

    final String? message = await _elevator.elevate(_code.text.trim());
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = message;
      // A code that was used is not offered again: the next gate, after a
      // lapse, starts from an empty field.
      if (message == null) _code.clear();
    });
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: ModeratorSession.instance.changes,
        builder: (BuildContext context, Widget? _) =>
            ModeratorSession.instance.isElevated ? widget.child : _gate(context),
      );

  Widget _gate(BuildContext context) {

    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'الإدارة', showBack: widget.showBack),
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
