// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../logic/session/account_deletion.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/auth/auth_widgets.dart';

/// The code step of «حذف الحساب» (BG, B6), opened once the code is
/// on its way. Pops `true` once the account is deleted, `false` when the person
/// cancels; a refusal stays on the page, in the API's own sentence for it.
///
/// The words are the site's too, agreed with the site lane, so the same
/// decision reads the same in both front ends.
class DeleteAccountCodePage extends StatefulWidget {
  const DeleteAccountCodePage({Key? key, required this.deletion}) : super(key: key);

  final AccountDeletion deletion;

  @override
  State<DeleteAccountCodePage> createState() => _DeleteAccountCodePageState();
}

class _DeleteAccountCodePageState extends State<DeleteAccountCodePage> {
  static const int _codeLength = 6;

  final TextEditingController _code = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  String _sentence(Object e) => e is ApiException ? apiMessage(e) : kApiGenericMessage;

  Future<void> _delete() async {
    if (_busy || _code.text.length != _codeLength) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.deletion.confirm(_code.text);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _sentence(e);
      });
      return;
    }
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  Future<void> _resend() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.deletion.requestCode();
      if (!mounted) return;
      _code.clear();
      setState(() => _busy = false);
      // The sign-in code page's own sentence for the same moment.
      showDoneToast('تم إرسال كود جديد', context);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = _sentence(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    // No leaving while BG or B6 is in flight, by the arrow or by Back: a
    // delete left behind still lands, and with the page gone nobody would be
    // told it had, or sign this device out of the account it ended.
    return PopScope(
      canPop: !_busy,
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          backgroundColor: AppTheme.surface,
          appBar: AppTheme.appBar(context, 'تأكيد حذف الحساب'),
          body: SafeArea(
            top: false,
            child: ListView(
              padding: EdgeInsets.symmetric(horizontal: 20.w, vertical: 24.h),
              children: <Widget>[
                Text(
                  'أرسلنا رمز التأكيد عبر واتساب إلى رقمك المسجّل. أدخله لحذف حسابك نهائيا.',
                  style: TextStyle(fontSize: 15.sp, height: 1.6),
                ),
                SizedBox(height: 20.h),
                TextField(
                  controller: _code,
                  enabled: !_busy,
                  keyboardType: TextInputType.number,
                  textDirection: TextDirection.ltr,
                  maxLength: _codeLength,
                  inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly],
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(labelText: 'رمز التأكيد', counterText: ''),
                ),
                if (_error != null) ...<Widget>[
                  SizedBox(height: 8.h),
                  Text(_error!, style: TextStyle(fontSize: 13.sp, color: Colors.red.shade700)),
                ],
                SizedBox(height: 24.h),
                AuthPrimaryButton(
                  label: 'حذف الحساب نهائيا',
                  busy: _busy,
                  onPressed: _code.text.length == _codeLength ? _delete : null,
                ),
                SizedBox(height: 8.h),
                TextButton(
                  onPressed: _busy ? null : _resend,
                  child: const Text('إعادة إرسال الرمز'),
                ),
                TextButton(
                  onPressed: _busy ? null : () => Navigator.of(context).pop(false),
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
