// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// G6 (owner, 7 Nov, first-hand: "Additions as own phase"): the customer's work after the
// handover, one milestone at a time — «إضافة أعمال إضافية». The site's AddWork (PlanBoard.tsx),
// in the app editor's words: a name required, an amount a whole number of riyals, the
// one-milestone cap said before anything is sent. A refusal from the server is the page's
// toast; the dialog stays open on it, so what was typed is not lost.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/project_plan_model.dart';
import '../../../styles/app_theme.dart';
import '../auth/auth_widgets.dart' show LatinDigitsFormatter;

const String kAddWorkTitle = 'إضافة أعمال إضافية';
const String kAdditionsHeading = 'أعمال إضافية بعد التسليم';

/// Why [title] and [amount] cannot be an addition yet, or null when they can. [cap] is the
/// store's one-milestone cap ([PlanStore.maxStageAmount]).
String? addWorkError(String title, String amount, num? cap) {
  if (title.trim().isEmpty) return 'اكتب اسمًا لكل مرحلة';
  final String digits = amount.trim();
  if (!RegExp(r'^\d+$').hasMatch(digits)) return 'اكتب مبلغًا صحيحًا لكل مرحلة';
  if (cap != null && num.parse(digits) > cap) return kPlanStageAmountTooLarge;
  return null;
}

class AddWorkDialog extends StatefulWidget {
  const AddWorkDialog({Key? key, required this.onSave, this.maxStageAmount}) : super(key: key);

  /// Sends the new milestone; true once the server took it.
  final Future<bool> Function(ProjectStage addition) onSave;
  final num? maxStageAmount;

  @override
  State<AddWorkDialog> createState() => _AddWorkDialogState();
}

class _AddWorkDialogState extends State<AddWorkDialog> {
  final TextEditingController _title = TextEditingController();
  final TextEditingController _amount = TextEditingController();
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _title.dispose();
    _amount.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final String? invalid = addWorkError(_title.text, _amount.text, widget.maxStageAmount);
    if (invalid != null) {
      setState(() => _error = invalid);
      return;
    }
    setState(() {
      _error = null;
      _busy = true;
    });
    // A key of its own, as the editor mints one: what E2 matches the milestone by on every
    // later redraft.
    final bool done = await widget.onSave(ProjectStage(
      id: 's${DateTime.now().millisecondsSinceEpoch}',
      title: _title.text.trim(),
      amount: num.parse(_amount.text.trim()),
    ));
    if (!mounted) return;
    if (done) {
      Navigator.of(context).pop(true);
    } else {
      setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(kAddWorkTitle, style: AppTheme.title),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          TextField(
            controller: _title,
            textAlign: TextAlign.right,
            maxLength: 80,
            enabled: !_busy,
            style: AppTheme.body,
            decoration: InputDecoration(
              counterText: '',
              hintText: 'اسم المرحلة',
              hintStyle: AppTheme.caption,
            ),
          ),
          SizedBox(height: 10.h),
          TextField(
            controller: _amount,
            textAlign: TextAlign.right,
            keyboardType: TextInputType.number,
            inputFormatters: <TextInputFormatter>[const LatinDigitsFormatter(), FilteringTextInputFormatter.digitsOnly],
            // Digits stay left-to-right even inside the RTL page.
            textDirection: TextDirection.ltr,
            maxLength: 9,
            enabled: !_busy,
            style: AppTheme.body,
            decoration: InputDecoration(
              counterText: '',
              hintText: '0',
              hintStyle: AppTheme.caption,
              suffixText: 'ريال',
              suffixStyle: AppTheme.caption,
            ),
          ),
          if (_error != null) ...<Widget>[
            SizedBox(height: 10.h),
            Text(_error!, style: AppTheme.caption.copyWith(color: Colors.red.shade700)),
          ],
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(false),
          child: const Text('إلغاء'),
        ),
        ElevatedButton(
          style: ElevatedButton.styleFrom(backgroundColor: AppTheme.accent, elevation: 0),
          onPressed: _busy ? null : _submit,
          child: _busy
              ? SizedBox(
                  width: 16.r,
                  height: 16.r,
                  child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              : const Text('حفظ', style: TextStyle(color: Colors.white)),
        ),
      ],
    );
  }
}
