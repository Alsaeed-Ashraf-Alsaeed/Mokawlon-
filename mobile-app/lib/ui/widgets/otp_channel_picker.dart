import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';

/// Chooses how the verification code arrives.
///
/// ## Why the app has two of these at all
///
/// Apple rejected the app under Guideline 4.2.3(i) on 4 September 2026: "We
/// were required to install the WhatsApp app before we could log in." The code
/// had exactly one route, and it went through somebody else's app. A login that
/// cannot be completed without installing a second app is not a login.
///
/// واتساب is preselected — it is what this market uses, and the gateway behind
/// it is cheaper per message than Firebase Phone Auth. What answers the
/// rejection is that رسالة نصية sits beside it, always visible and one tap
/// away, and needs nothing installed. The guideline requires that a login
/// exists which depends on no other app; it does not require that one to be
/// selected first.
///
/// Both options are therefore equally prominent by design. Do not collapse
/// this into a link, a menu item, or anything a reviewer has to go looking
/// for: the moment SMS stops being visible on the screen that asks for a
/// number, the app is back where it was rejected.
class OtpChannelPicker extends StatelessWidget {
  const OtpChannelPicker({
    Key? key,
    required this.channel,
    required this.onChanged,
    this.enabled = true,
  }) : super(key: key);

  /// `sms` or `whatsapp`.
  final String channel;
  final ValueChanged<String> onChanged;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: EdgeInsets.only(bottom: 8.h, right: 2.w),
          child: Text(
            'طريقة استلام كود التحقق',
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 13.r,
              color: AppTheme.textSecondary,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        Row(
          children: <Widget>[
            Expanded(
              child: _option(
                value: 'whatsapp',
                label: 'واتساب',
                icon: Icons.chat_bubble_outline,
              ),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: _option(
                value: 'sms',
                label: 'رسالة نصية',
                icon: Icons.sms_outlined,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _option({
    required String value,
    required String label,
    required IconData icon,
  }) {
    final bool selected = channel == value;
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        onTap: enabled ? () => onChanged(value) : null,
        borderRadius: BorderRadius.circular(12.r),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 48.h,
          decoration: BoxDecoration(
            color: selected
                ? MyStyles.c2.withValues(alpha: 0.10)
                : Colors.transparent,
            border: Border.all(
              color: selected ? MyStyles.c2 : AppTheme.border,
              width: selected ? 1.6 : 1,
            ),
            borderRadius: BorderRadius.circular(12.r),
          ),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: <Widget>[
              Icon(
                icon,
                size: 18.r,
                color: selected ? MyStyles.c2 : AppTheme.textSecondary,
              ),
              SizedBox(width: 8.w),
              Text(
                label,
                style: TextStyle(
                  fontSize: 14.r,
                  color: selected ? MyStyles.c2 : AppTheme.textSecondary,
                  fontWeight: selected ? FontWeight.bold : FontWeight.w500,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
