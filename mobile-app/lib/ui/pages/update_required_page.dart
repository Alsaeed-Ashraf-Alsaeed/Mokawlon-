// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/app_version_gate.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';

/// Shown instead of the app when this build is older than the backend serves,
/// or was built with no API address at all (`AppVersionStatus.unconfigured`).
///
/// It is a dead end on purpose: there is no back button and no way past it.
/// The alternative is what this exists to prevent — an app that opens, looks
/// entirely normal, and then refuses every write the user attempts, because the
/// security rules ask for a session this build never learned how to obtain.
/// A screen that says so is kinder than a save button that does nothing.
class UpdateRequiredPage extends StatelessWidget {
  const UpdateRequiredPage({super.key, required this.status});

  final AppVersionStatus status;

  /// Said by a build given no API address (`AppVersionStatus.unconfigured`).
  /// The build docs quote it (docs/APPLE_DEPLOY.md, docs/APP_STORE_CONNECT.md).
  static const String unconfiguredTitle = 'هذه النسخة غير مهيأة للاتصال بالخادم';

  @override
  Widget build(BuildContext context) {
    final String? url = status.updateUrl;
    final bool unconfigured = status.noApiAddress;

    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        body: SafeArea(
          child: Padding(
            padding: EdgeInsets.symmetric(horizontal: 28.w),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              children: <Widget>[
                Icon(
                  unconfigured
                      ? Icons.cloud_off_rounded
                      : Icons.system_update_alt_rounded,
                  size: 72.r,
                  color: AppTheme.accent,
                ),
                SizedBox(height: 24.h),
                Text(
                  unconfigured ? unconfiguredTitle : 'يلزم تحديث التطبيق',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 22.r,
                    fontWeight: FontWeight.bold,
                    color: Colors.black87,
                  ),
                ),
                SizedBox(height: 12.h),
                Text(
                  unconfigured
                      // Nothing was read and nothing was sent, so this says
                      // nothing about the person's data either way.
                      ? 'لا تصل هذه النسخة إلى مقاولون. ثبّت التطبيق من المتجر للمتابعة.'
                      : 'هذه النسخة لم تعد مدعومة. حدّث التطبيق للمتابعة — '
                          'بياناتك ومشاريعك كما هي ولن يضيع منها شيء.',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 15.r,
                    height: 1.7,
                    color: Colors.black54,
                  ),
                ),
                SizedBox(height: 32.h),
                // No store link is known to a build that read nothing, and
                // the sentence above already says where to go.
                if (unconfigured)
                  const SizedBox.shrink()
                else if (url != null)
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.accent,
                        padding: EdgeInsets.symmetric(vertical: 14.h),
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12.r),
                        ),
                      ),
                      onPressed: () => openExternalUri(
                        context,
                        Uri.parse(url),
                        failureMessage: 'تعذر فتح المتجر، برجاء التحديث يدويا',
                      ),
                      child: Text(
                        'تحديث الآن',
                        style: TextStyle(
                          fontSize: 16.r,
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ),
                  )
                else
                  // No link configured: say what to do rather than show a
                  // button that goes nowhere.
                  Text(
                    'برجاء تحديث التطبيق من المتجر',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 15.r, color: Colors.black45),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
