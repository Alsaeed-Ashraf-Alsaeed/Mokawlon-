// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../logic/favourites/bid_defaults.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';

/// "عرضي الافتراضي" — the contractor's standing answers on the offer form.
///
/// Writes nothing to any offer. It fills the form in; the contractor still
/// reads it, still sets the price, and still presses send. See [BidDefaults].
class BidDefaultsPage extends StatefulWidget {
  const BidDefaultsPage({Key? key}) : super(key: key);

  @override
  State<BidDefaultsPage> createState() => _BidDefaultsPageState();
}

class _BidDefaultsPageState extends State<BidDefaultsPage> {
  late final TextEditingController _message;

  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final BidDefaults defaults = BidDefaults.instance;
    _message = TextEditingController(text: defaults.message);
  }

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    await BidDefaults.instance.save(message: _message.text);
    if (!mounted) return;
    setState(() => _saving = false);
    showDoneToast('تم حفظ عرضك الافتراضي', context);
    Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'عرضي الافتراضي'),
        body: SafeArea(
          top: false,
          child: ListView(
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 24.h),
            children: <Widget>[
              Text(
                'ما تكتبه هنا يظهر جاهزًا في نموذج تقديم العروض، ويمكنك تعديله في '
                'كل مرة قبل الإرسال. السعر ومدة التنفيذ تبقى لكل مشروع على حدة.',
                textAlign: TextAlign.right,
                style: AppTheme.caption.copyWith(height: 1.7),
              ),
              SizedBox(height: 18.h),
              _label('رسالتك الافتراضية للعميل'),
              SizedBox(height: 8.h),
              TextField(
                controller: _message,
                maxLines: 5,
                maxLength: BidDefaults.maxMessageLength,
                textAlign: TextAlign.right,
                style: AppTheme.body,
                decoration: InputDecoration(
                  hintText: 'خبرتك، وطريقة تنفيذك، وما يشمله السعر وما لا يشمله عادة',
                  hintStyle: AppTheme.caption,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                ),
              ),
              SizedBox(height: 22.h),
              SizedBox(
                height: 46.h,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  onPressed: _saving ? null : _save,
                  child: _saving
                      ? SizedBox(
                          width: 18.r,
                          height: 18.r,
                          child: const CircularProgressIndicator(
                              strokeWidth: 2, color: Colors.white),
                        )
                      : Text('حفظ',
                          style:
                              TextStyle(fontSize: 14.r, color: Colors.white)),
                ),
              ),
              SizedBox(height: 8.h),
              TextButton(
                onPressed: _saving
                    ? null
                    : () async {
                        await BidDefaults.instance.clear();
                        if (!mounted) return;
                        _message.clear();
                        setState(() {});
                        // `mounted` covers the State and its setState above; the
                        // toast goes through this element, whose lifetime is
                        // separate.
                        if (context.mounted) showDoneToast('تم المسح', context);
                      },
                child: Text('مسح الافتراضيات',
                    style: TextStyle(
                        fontSize: 13.r, color: AppTheme.textSecondary)),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _label(String text) => Text(
        text,
        textAlign: TextAlign.right,
        style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
      );
}
