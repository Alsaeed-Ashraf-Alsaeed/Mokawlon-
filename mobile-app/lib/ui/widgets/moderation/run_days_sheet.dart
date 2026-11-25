// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// «مدة النشر» — «Approve for how long?», the sheet a moderator answers when he approves an item for a run: the chips of [days], the one
/// the board's default is pre-marked, a tap decides. The property queue's and the goods queue's sheet in one place, for the sponsored
/// advert's approval (the owner, 25 Nov 2026, first-hand, pathwalk item 39 «3-yes»: «approving an ad asks a duration, like properties and
/// goods»), which asks it only when no run is held yet (`SponsoredAd.awaitsItsRun`).
///
/// Answers the days chosen, or `null` when the sheet was dismissed: nothing was decided. The server bounds the number (1 to 365, I11) and the
/// sheet offers only what a moderator would pick.
Future<int?> showRunDaysSheet(
  BuildContext context, {
  required List<int> days,
  required int initial,
  required String note,
}) {
  return showModalBottomSheet<int>(
    context: context,
    backgroundColor: Colors.white,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
    builder: (BuildContext ctx) => SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 12.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text('مدة النشر', textAlign: TextAlign.start, style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
            SizedBox(height: 4.h),
            Text(note, textAlign: TextAlign.start, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 12.h),
            Wrap(
              spacing: 8.w,
              runSpacing: 8.h,
              children: <Widget>[
                for (final int d in days)
                  ChoiceChip(
                    key: ValueKey<String>('run-days-$d'),
                    label: Text('$d يوماً'),
                    selected: d == initial,
                    selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                    labelStyle: TextStyle(
                      fontSize: 13.r,
                      fontWeight: d == initial ? FontWeight.bold : FontWeight.normal,
                      color: d == initial ? AppTheme.accent : Colors.black87,
                    ),
                    onSelected: (_) => Navigator.of(ctx).pop(d),
                  ),
              ],
            ),
            SizedBox(height: 8.h),
          ],
        ),
      ),
    ),
  );
}
