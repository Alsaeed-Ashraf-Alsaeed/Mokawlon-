// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';
import '../quotes/quote_terms.dart' show quoteDaysLabel;

/// The button that publishes, saying the run it publishes for: «نشر لمدة 30 يومًا».
String runDaysPublishLabel(int days) => 'نشر لمدة ${quoteDaysLabel(days)}';

/// «مدة النشر» — «Approve for how long?», the sheet a moderator answers when he approves an item for a run, on every queue that publishes
/// for a run: sponsored adverts (the owner, 25 Nov 2026, first-hand, pathwalk item 39 «3-yes»: «approving an ad asks a duration, like
/// properties and goods»; asked only when no run is held yet, `SponsoredAd.awaitsItsRun`), properties and goods. [note] is each queue's own
/// line under the title. A chip says its days as the rest of the app does ([quoteDaysLabel]: «7 أيام», «30 يومًا»), the words the item's
/// own «متبقٍ 30 يومًا» uses after the approval.
///
/// E2E E4 (12 Dec 2026): a chip only CHOOSES, [initial] chosen at first; the button under them, [runDaysPublishLabel], publishes. Before,
/// a tap on any chip published at once, so a finger that missed the marked chip published for the wrong run, with no way back.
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
    builder: (BuildContext ctx) => SafeArea(child: _RunDaysSheet(days: days, initial: initial, note: note)),
  );
}

class _RunDaysSheet extends StatefulWidget {
  const _RunDaysSheet({required this.days, required this.initial, required this.note});

  final List<int> days;
  final int initial;
  final String note;

  @override
  State<_RunDaysSheet> createState() => _RunDaysSheetState();
}

class _RunDaysSheetState extends State<_RunDaysSheet> {
  late int _chosen = widget.initial;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 12.h),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text('مدة النشر', textAlign: TextAlign.start, style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
          SizedBox(height: 4.h),
          Text(widget.note, textAlign: TextAlign.start, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
          SizedBox(height: 12.h),
          Wrap(
            spacing: 8.w,
            runSpacing: 8.h,
            children: <Widget>[
              for (final int d in widget.days)
                ChoiceChip(
                  key: ValueKey<String>('run-days-$d'),
                  label: Text(quoteDaysLabel(d)),
                  selected: d == _chosen,
                  selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                  labelStyle: TextStyle(
                    fontSize: 13.r,
                    fontWeight: d == _chosen ? FontWeight.bold : FontWeight.normal,
                    color: d == _chosen ? AppTheme.accent : Colors.black87,
                  ),
                  onSelected: (_) => setState(() => _chosen = d),
                ),
            ],
          ),
          SizedBox(height: 16.h),
          ElevatedButton(
            key: const ValueKey<String>('run-days-publish'),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.accent,
              padding: EdgeInsets.symmetric(vertical: 12.h),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
            ),
            onPressed: () => Navigator.of(context).pop(_chosen),
            child: Text(runDaysPublishLabel(_chosen), style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: Colors.white)),
          ),
          SizedBox(height: 4.h),
        ],
      ),
    );
  }
}
