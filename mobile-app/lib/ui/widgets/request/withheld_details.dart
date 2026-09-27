// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// A project's description the server withheld from this reader (H5-0b; 0305, the owner's answer
/// AM: a contractor and the project's own customer read it, nobody else). SAID, never left blank —
/// a blank card reads as a customer who wrote nothing, which is a different fact.
///
/// A guest is told how to read it; a signed-in customer is told who can — the app asks a guest to
/// sign in with a line like this one everywhere else, not with a button.
class WithheldDetails extends StatelessWidget {
  const WithheldDetails({super.key, required this.guest, this.compact = false});

  /// No session: the line says to sign in as a contractor.
  final bool guest;

  /// The board card's form: smaller, one line.
  final bool compact;

  static String textFor({required bool guest}) =>
      guest ? 'سجّل دخولك كمقاول لقراءة وصف المشروع' : 'وصف المشروع يظهر للمقاولين فقط';

  @override
  Widget build(BuildContext context) {
    return Row(
      children: <Widget>[
        Icon(Icons.lock_outline, size: (compact ? 14 : 16).r, color: AppTheme.textFaint),
        SizedBox(width: 6.w),
        Expanded(
          child: Text(
            textFor(guest: guest),
            maxLines: compact ? 1 : 2,
            overflow: TextOverflow.ellipsis,
            textDirection: TextDirection.rtl,
            style: TextStyle(fontSize: (compact ? 12 : 14).r, color: AppTheme.textSecondary, height: 1.5),
          ),
        ),
      ],
    );
  }
}
