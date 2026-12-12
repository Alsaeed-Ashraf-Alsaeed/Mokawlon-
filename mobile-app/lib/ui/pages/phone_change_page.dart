// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/models/company_model.dart';
import '../../logic/session/phone_change.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/auth/auth_widgets.dart';

/// The page's title, and the row on «الإعدادات» that opens it.
const String kPhoneChangeTitle = 'تغيير رقم الجوال';

/// What the change does, said before anything is sent.
const String kPhoneChangeWhat = 'بعد التغيير تدخل إلى حسابك بالرقم الجديد فقط، ولا يمكن الدخول بالرقم الحالي بعدها. '
    'وستُسجَّل خارج حسابك على أجهزتك الأخرى، ويبقى هذا الجهاز مسجّلًا.';

/// «تغيير رقم الجوال» (legal issue 28-a, batch B): the new number, then the two
/// codes. Pops the account as it now is once the number has changed, null when
/// the person leaves; a refusal stays on the page, in the API's own sentence.
class PhoneChangePage extends StatefulWidget {
  const PhoneChangePage({Key? key, required this.change, required this.currentPhone}) : super(key: key);

  final PhoneChange change;

  /// The number the account signs in with now, as the profile shows it.
  final String currentPhone;

  @override
  State<PhoneChangePage> createState() => _PhoneChangePageState();
}

class _PhoneChangePageState extends State<PhoneChangePage> {
  static const int _codeLength = 6;

  final TextEditingController _number = TextEditingController();
  final TextEditingController _oldCode = TextEditingController();
  final TextEditingController _newCode = TextEditingController();
  bool _busy = false;
  String? _error;

  /// The new number as the server stored it, once the two codes are on their way; null on the first step.
  String? _sentTo;

  @override
  void dispose() {
    _number.dispose();
    _oldCode.dispose();
    _newCode.dispose();
    super.dispose();
  }

  String _sentence(Object e) => e is ApiException ? apiMessage(e) : kApiGenericMessage;

  Future<void> _send() async {
    if (_busy || _number.text.trim().isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final String stored = await widget.change.request(_number.text);
      if (!mounted) return;
      final bool again = _sentTo != null;
      _oldCode.clear();
      _newCode.clear();
      setState(() {
        _busy = false;
        _sentTo = stored;
      });
      if (again) showDoneToast('تم إرسال رمزين جديدين', context);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _sentence(e);
      });
    }
  }

  Future<void> _confirm() async {
    if (_busy || _oldCode.text.length != _codeLength || _newCode.text.length != _codeLength) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final UserModel user;
    try {
      user = await widget.change.confirm(_oldCode.text, _newCode.text);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _sentence(e);
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(user);
  }

  Widget _codeField(TextEditingController c, String label) => TextField(
        controller: c,
        enabled: !_busy,
        keyboardType: TextInputType.number,
        textDirection: TextDirection.ltr,
        maxLength: _codeLength,
        inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly],
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: label, counterText: ''),
      );

  @override
  Widget build(BuildContext context) {
    final TextStyle say = TextStyle(fontSize: 15.sp, height: 1.6);
    final String? sentTo = _sentTo;
    final bool codesTyped = _oldCode.text.length == _codeLength && _newCode.text.length == _codeLength;
    return PopScope(
      // No leaving while the change is in flight: a change left behind still lands, and nobody would be told it had.
      canPop: !_busy,
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          backgroundColor: AppTheme.surface,
          appBar: AppTheme.appBar(context, kPhoneChangeTitle),
          body: SafeArea(
            top: false,
            child: ListView(
              padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 24.h),
              children: <Widget>[
                if (sentTo == null) ...<Widget>[
                  Text('رقمك الحالي: \u2066${widget.currentPhone}\u2069', style: say),
                  SizedBox(height: 8.h),
                  Text(kPhoneChangeWhat, style: say),
                  SizedBox(height: 20.h),
                  TextField(
                    controller: _number,
                    enabled: !_busy,
                    keyboardType: TextInputType.phone,
                    textDirection: TextDirection.ltr,
                    maxLength: 20,
                    inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter()],
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(labelText: 'رقم الجوال الجديد', hintText: '05XXXXXXXX', counterText: ''),
                  ),
                ] else ...<Widget>[
                  Text('أرسلنا عبر واتساب رمزًا إلى رقمك الحالي \u2066${widget.currentPhone}\u2069، ورمزًا آخر إلى الرقم الجديد \u2066$sentTo\u2069. '
                      'أدخل الرمزين لتغيير رقمك.', style: say),
                  SizedBox(height: 20.h),
                  _codeField(_oldCode, 'الرمز المرسل إلى رقمك الحالي'),
                  SizedBox(height: 12.h),
                  _codeField(_newCode, 'الرمز المرسل إلى الرقم الجديد'),
                ],
                if (_error != null) ...<Widget>[
                  SizedBox(height: 8.h),
                  Text(_error!, style: TextStyle(fontSize: 13.sp, color: Colors.red.shade700)),
                ],
                SizedBox(height: 24.h),
                if (sentTo == null)
                  AuthPrimaryButton(
                    label: 'إرسال رمزي التأكيد',
                    busy: _busy,
                    onPressed: _number.text.trim().isEmpty ? null : _send,
                  )
                else ...<Widget>[
                  AuthPrimaryButton(label: 'تغيير الرقم', busy: _busy, onPressed: codesTyped ? _confirm : null),
                  SizedBox(height: 8.h),
                  TextButton(onPressed: _busy ? null : _send, child: const Text('إعادة إرسال الرمزين')),
                ],
                TextButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(),
                  child: const Text('إلغاء'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
