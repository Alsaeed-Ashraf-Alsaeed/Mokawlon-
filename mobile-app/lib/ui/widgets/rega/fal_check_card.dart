// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/rega/rega_checks.dart';
import '../../../shared.dart';
import '../../../styles/app_theme.dart';
import '../custom_textformfield.dart';
import '../latin_digits_formatter.dart';
import '../notifications/arabic_relative_time.dart' show arabicDayOf;
import '../reads_again_when_shown.dart';

/// A broker's FAL, once per account (0484; the owner, 18 Nov 2026): read by `GET /rega/fal` when shown; verified and
/// current it is a ✓ line, otherwise the number and «تحقق الآن» (`POST /rega/fal/check`). Every change of what the account
/// holds goes to [onChanged] — null while it could not be read. The property form's last step and «إعلاناتي»'s renewal
/// sheet draw the same card: a valid check is also the renewal that brings back the advertisements its end hid.
class FalCheckCard extends StatefulWidget {
  const FalCheckCard({super.key, required this.onChanged, this.enabled = true, this.verifyNafath});

  final ValueChanged<FalView?> onChanged;
  final bool enabled;

  /// 0559 (legal issue 7): FAL's holder is compared with the person's Nafath identity. Given, a check answered
  /// `nafath_required` opens it (the Nafath sheet) and, once it says verified, asks once more. Without it the card says
  /// to verify first.
  final Future<bool> Function()? verifyNafath;

  @override
  State<FalCheckCard> createState() => _FalCheckCardState();
}

class _FalCheckCardState extends State<FalCheckCard> with ReadsAgainWhenShown<FalCheckCard> {
  final TextEditingController _number = TextEditingController();
  FalView? _fal;
  String? _answer;
  bool _reading = false;
  bool _checking = false;

  bool get _ok => _fal?.current == true;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void dispose() {
    _number.dispose();
    super.dispose();
  }

  Future<void> _read() async {
    if (_reading) return;
    setState(() {
      _reading = true;
      _answer = null;
    });
    FalView? fal;
    String? answer;
    try {
      fal = await RegaChecks.choose().fal();
    } on RegaFailure catch (e) {
      answer = regaFailureText(e.code);
    } catch (_) {
      answer = regaFailureText('unavailable');
    }
    if (!mounted) return;
    setState(() {
      _reading = false;
      _fal = fal;
      _answer = answer;
      if (fal != null && _number.text.trim().isEmpty && fal.number != null) _number.text = fal.number!;
    });
    widget.onChanged(fal);
  }

  /// Shown again, or a push heard while shown (a FAL renewed or ended elsewhere, the owner's rule of 12 Nov 2026):
  /// read quietly, with no spinner, and only when nothing is being read or checked. What was typed stays; a failure
  /// keeps what the card showed.
  @override
  Future<void> readAgain() async {
    if (_reading || _checking) return;
    final FalView fal;
    try {
      fal = await RegaChecks.choose().fal();
    } catch (_) {
      return;
    }
    if (!mounted || _reading || _checking) return;
    setState(() {
      _fal = fal;
      if (fal.current) _answer = null;
      if (_number.text.trim().isEmpty && fal.number != null) _number.text = fal.number!;
    });
    widget.onChanged(fal);
  }

  Future<void> _check({bool afterNafath = false}) async {
    FocusScope.of(context).unfocus();
    final String number = _number.text.trim();
    if (number.isEmpty) {
      setState(() => _answer = 'أدخل رقم رخصة فال أولًا');
      return;
    }
    setState(() {
      _checking = true;
      _answer = null;
    });
    FalCheck? r;
    String? answer;
    bool nafathFirst = false;
    try {
      r = await RegaChecks.choose().checkFal(number);
      if (!r.verified) answer = falAnswerText(r.status);
    } on RegaFailure catch (e) {
      answer = falAnswerText(e.code);
      nafathFirst = e.code == 'nafath_required';
    } catch (_) {
      answer = regaFailureText('unavailable');
    }
    if (!mounted) return;
    setState(() {
      _checking = false;
      if (r != null) _fal = r.fal;
      _answer = answer;
    });
    if (r != null) widget.onChanged(r.fal);
    final Future<bool> Function()? verify = widget.verifyNafath;
    if (nafathFirst && !afterNafath && verify != null && await verify() && mounted && _number.text.trim() == number) {
      await _check(afterNafath: true);
    }
  }

  Widget _spinnerLine(String text) => Row(children: <Widget>[
        SizedBox(width: 16.r, height: 16.r, child: const CircularProgressIndicator(strokeWidth: 2)),
        SizedBox(width: 8.w),
        Expanded(child: Text(text, style: AppTheme.caption)),
      ]);

  @override
  Widget build(BuildContext context) {
    final FalView? fal = _fal;
    final bool enabled = widget.enabled;
    final List<Widget> body = <Widget>[];
    if (_reading) {
      body.add(_spinnerLine('جارٍ قراءة رخصة فال…'));
    } else if (fal == null) {
      // GET /rega/fal did not answer: say why, and offer it again. Nothing that needs the FAL goes meanwhile.
      body.add(Row(children: <Widget>[
        Expanded(
            child: Text(_answer ?? regaFailureText('unavailable'),
                key: const ValueKey<String>('falAnswer'),
                style: TextStyle(fontSize: 12.r, height: 1.6, color: Colors.red.shade700))),
        TextButton(
          key: const ValueKey<String>('falRetry'),
          onPressed: enabled ? _read : null,
          child: const Text('أعد المحاولة'),
        ),
      ]));
    } else if (_ok) {
      final String ends = fal.expiresOn == null ? '' : ' — تنتهي في ${arabicDayOf(fal.expiresOn!)}';
      body.add(Row(key: const ValueKey<String>('falOk'), children: <Widget>[
        Icon(Icons.verified, color: Colors.green.shade700, size: 18.r),
        SizedBox(width: 6.w),
        Expanded(
            child: Text('رخصة فال موثّقة لدى الهيئة العامة للعقار$ends',
                style: TextStyle(fontSize: 12.r, height: 1.6, color: Colors.green.shade800, fontWeight: FontWeight.w600))),
      ]));
    } else {
      if (fal.lapsed) {
        body.add(Padding(
          padding: EdgeInsets.only(bottom: 8.h),
          child: Text(kFalLapsedText,
              style: TextStyle(fontSize: 12.r, height: 1.6, color: Colors.orange.shade900)),
        ));
      }
      body.addAll(<Widget>[
        CustomField(
          key: const ValueKey<String>('falField'),
          width: double.infinity,
          height: 52.h,
          maxLength: 40,
          controller: _number,
          enabled: enabled,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          hint: 'مثال: 1100012345',
          // A licence number typed on an Arabic-numeral keyboard reaches the check as 0-9.
          inputFormatters: const <TextInputFormatter>[LatinDigitsFormatter()],
          onChanged: (_) => setState(() => _answer = null),
          onTap: () => adjustCursor(_number, setState),
        ),
        SizedBox(height: 8.h),
        Row(children: <Widget>[
          Expanded(
            child: _checking
                ? _spinnerLine('جارٍ التحقق لدى الهيئة العامة للعقار…')
                : _answer != null
                    ? Text(_answer!,
                        key: const ValueKey<String>('falAnswer'),
                        style: TextStyle(fontSize: 12.r, height: 1.6, color: Colors.red.shade700))
                    : Text('لم يتم التحقق بعد', style: AppTheme.caption),
          ),
          SizedBox(width: 8.w),
          SizedBox(
            height: 38.h,
            child: ElevatedButton(
              key: const ValueKey<String>('falCheck'),
              onPressed: !enabled || _checking ? null : _check,
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.accent,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
              child: Text('تحقق الآن', style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: Colors.white)),
            ),
          ),
        ]),
      ]);
    }
    return Container(
      key: const ValueKey<String>('falCard'),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: AppTheme.radius,
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text('رخصة فال للوساطة العقارية', style: AppTheme.sectionTitle),
          SizedBox(height: 4.h),
          Text('تُطلب مرة واحدة لحسابك وتُتحقق لدى الهيئة العامة للعقار', style: AppTheme.caption),
          SizedBox(height: 8.h),
          ...body,
        ],
      ),
    );
  }
}

/// What the card says of a FAL that ended: the account's broker advertisements are hidden until it is renewed.
const String kFalLapsedText = 'انتهت رخصة فال — إعلاناتك كوسيط مخفية حتى تجددها لدى الهيئة ثم تتحقق منها هنا';
