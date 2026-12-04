// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../logic/moderation/moderator_elevator.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../styles/app_theme.dart';
import 'auth/auth_widgets.dart' show LatinDigitsFormatter;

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
/// ## A hold that lapsed asks the profile once, because the server may no longer ask for the code
///
/// The elevation is held for twelve hours from the LAST profile load ([ModeratorSession.standing]),
/// and nothing reads the profile again just because a moderator opened the panel. Where the server no
/// longer requires the code (`app_is_moderator()` is true at sign-in, 0403) a moderator who comes back
/// after the twelve hours would meet this form with nothing to type. So a LISTED account whose hold has
/// lapsed gets ONE profile read before the form is left standing, once per lapse, and where the code is
/// still required that read answers no again and the form stays, as before.
///
/// ## Drawn INSIDE the hub, not in front of the tab
///
/// The الإدارة tab is still drawn for anyone on the list, because a tab that
/// vanishes reads as access withdrawn and there would be nowhere left to step
/// up from. The gate is here instead, which is also what `/admin` does on the
/// site.
class ModeratorGate extends StatefulWidget {
  const ModeratorGate({super.key, required this.child, this.elevator, this.showBack = false, this.reread});

  /// The hub, shown once the code is accepted.
  final Widget child;

  /// Where the code goes; the build's own when none is given.
  final ModeratorElevator? elevator;

  /// A back arrow on the code screen: the hub is a tab and has none, a queue opened from a
  /// notification is a pushed page and does.
  final bool showBack;

  /// The profile read a lapsed hold asks for once; the app's own when none is given — the
  /// [UsersCubit] above the gate, whose load is where B1 says again whether this account is stepped up.
  final Future<void> Function()? reread;

  @override
  State<ModeratorGate> createState() => _ModeratorGateState();
}

class _ModeratorGateState extends State<ModeratorGate> {
  final TextEditingController _code = TextEditingController();
  late final ModeratorElevator _elevator = widget.elevator ?? buildsElevator();
  bool _busy = false;
  String? _error;

  /// Whether this gate has asked for the profile since the hold was last live: one ask per lapse. A
  /// read that moves the hold without making it live must not start the next one.
  bool _asked = false;

  @override
  void initState() {
    super.initState();
    ModeratorSession.instance.changes.addListener(_askAgain);
    // After the first frame, never from a build: the read is a request and its answer redraws this gate.
    WidgetsBinding.instance.addPostFrameCallback((_) => _askAgain());
  }

  @override
  void dispose() {
    ModeratorSession.instance.changes.removeListener(_askAgain);
    _code.dispose();
    super.dispose();
  }

  void _askAgain() {
    final ModeratorSession session = ModeratorSession.instance;
    if (session.isElevated) {
      _asked = false;
      return;
    }
    if (_asked || !session.isListed || !mounted) return;
    _asked = true;
    unawaited(_read());
  }

  Future<void> _read() async {
    try {
      final Future<void> Function()? own = widget.reread;
      if (own != null) {
        await own();
        return;
      }
      final UsersCubit users = context.read<UsersCubit>();
      await users.getCurrentUserData(users.phone);
    } catch (_) {
      // A read that fails leaves the form as it was: the code is still the way in.
    }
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
                    const LatinDigitsFormatter(),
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
