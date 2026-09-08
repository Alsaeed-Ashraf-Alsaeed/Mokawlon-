// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../styles/app_theme.dart';
import '../../styles/my_style.dart';

/// Chooses how the verification code arrives: واتساب, or a text message.
///
/// ## Why the app has two of these at all
///
/// Apple rejected the app under Guideline 4.2.3(i) on 4 September 2026: "We
/// were required to install the WhatsApp app before we could log in." The code
/// had exactly one route, and it went through somebody else's app. A login that
/// cannot be completed without installing a second app is not a login.
///
/// ## Why WhatsApp leads and SMS is a line of text
///
/// WhatsApp is what this market uses and its gateway costs less per message, so
/// it is the tile, preselected. SMS is the escape hatch, and it is written as
/// one tappable line underneath rather than a second tile of equal weight.
///
/// The line is the whole of the app's answer to that rejection, which makes it
/// load-bearing in a way its size does not suggest. Two properties have to
/// hold, and both are pinned by `otp_channel_picker_test.dart`:
///
///   * it is **on this screen**, not behind a menu, an overflow, a "more
///     options" disclosure or a second step. The moment a reviewer has to go
///     looking for it, the app is back where it was rejected;
///   * it is **legible** — real text saying رسالة نصية, not an icon, and not
///     grey-on-white at eight points.
///
/// Selecting it flips the styling both ways: the line goes bold and green, and
/// the WhatsApp tile drops its tick, so which one is armed is never ambiguous.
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

  bool get _smsSelected => channel == 'sms';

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
        _whatsAppTile(),
        SizedBox(height: 6.h),
        _smsLine(),
      ],
    );
  }

  Widget _whatsAppTile() {
    final bool selected = !_smsSelected;
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        onTap: enabled ? () => onChanged('whatsapp') : null,
        borderRadius: BorderRadius.circular(12.r),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 50.h,
          padding: EdgeInsets.symmetric(horizontal: 14.w),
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
            children: <Widget>[
              Icon(
                selected
                    ? Icons.check_circle
                    : Icons.radio_button_unchecked,
                size: 20.r,
                color: selected ? MyStyles.c2 : AppTheme.textSecondary,
              ),
              const Spacer(),
              Text(
                'واتساب',
                style: TextStyle(
                  fontSize: 15.r,
                  color: selected ? MyStyles.c2 : AppTheme.textSecondary,
                  fontWeight: selected ? FontWeight.bold : FontWeight.w500,
                ),
              ),
              SizedBox(width: 8.w),
              Icon(
                Icons.chat_bubble_outline,
                size: 18.r,
                color: selected ? MyStyles.c2 : AppTheme.textSecondary,
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// The one line that answers Guideline 4.2.3(i). See the class doc.
  ///
  /// A full-width tap target rather than the width of the glyphs: it is small
  /// on purpose, and a small control that is also hard to hit is just a wall
  /// with an explanation next to it.
  Widget _smsLine() {
    return Semantics(
      selected: _smsSelected,
      button: true,
      child: InkWell(
        onTap: enabled ? () => onChanged('sms') : null,
        borderRadius: BorderRadius.circular(8.r),
        child: Container(
          height: 38.h,
          alignment: Alignment.center,
          child: AnimatedDefaultTextStyle(
            duration: const Duration(milliseconds: 150),
            style: TextStyle(
              fontSize: 13.r,
              color: _smsSelected ? MyStyles.c2 : AppTheme.textSecondary,
              fontWeight: _smsSelected ? FontWeight.bold : FontWeight.w500,
              decoration:
                  _smsSelected ? TextDecoration.none : TextDecoration.underline,
            ),
            child: const Text('أو عبر رسالة نصية'),
          ),
        ),
      ),
    );
  }
}
