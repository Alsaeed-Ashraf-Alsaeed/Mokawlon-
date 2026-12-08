// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';

/// A moderator's decision INSIDE an opened advert (the owner, 6 Nov 2026: "the admin can accept or
/// reject when they open the advertise card, the buttons should be inside; when accept or reject
/// show a toast confirmation"). The queue that opened the page decides — its own reason dialog,
/// run sheet, step-up and toast — and answers whether a decision landed; this bar then closes the
/// page, back onto the queue the item has left. A cancelled dialog or a refusal keeps it open.
class ReviewDecisionBar extends StatefulWidget {
  const ReviewDecisionBar({
    super.key,
    required this.onApprove,
    required this.onReject,
    this.approveLabel = 'اعتماد ونشر',
    this.check,
  });

  final Future<bool> Function() onApprove;
  final Future<bool> Function() onReject;
  final String approveLabel;

  /// What the moderator must check before deciding, said above the two buttons; none when null. The sponsored adverts' queue
  /// passes «no property for sale or rent» (legal issue 10, `kSponsoredNoPropertyCheck`); the other queues pass nothing.
  final String? check;

  @override
  State<ReviewDecisionBar> createState() => _ReviewDecisionBarState();
}

class _ReviewDecisionBarState extends State<ReviewDecisionBar> {
  bool _busy = false;

  Future<void> _run(Future<bool> Function() decide) async {
    if (_busy) return;
    setState(() => _busy = true);
    bool decided = false;
    try {
      decided = await decide();
    } finally {
      // A decision that throws must not leave both buttons dead.
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    if (decided) Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      color: Colors.white,
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h),
      child: SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            if (widget.check case final String check) ...<Widget>[
              Row(
                key: const ValueKey<String>('review-check'),
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Icon(Icons.fact_check_outlined, size: 18.r, color: const Color(0xFFB4442F)),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(check,
                        textAlign: TextAlign.right,
                        style:
                            TextStyle(fontSize: 12.r, height: 1.4, fontWeight: FontWeight.bold, color: const Color(0xFF8A2F1E))),
                  ),
                ],
              ),
              SizedBox(height: 8.h),
            ],
            Row(
              children: <Widget>[
                Expanded(
                  child: OutlinedButton.icon(
                    key: const ValueKey<String>('review-reject'),
                    onPressed: _busy ? null : () => _run(widget.onReject),
                    icon: Icon(Icons.close, size: 18.r, color: const Color(0xFFB4442F)),
                    label: Text('رفض', style: TextStyle(fontSize: 14.r, color: const Color(0xFFB4442F))),
                    style: OutlinedButton.styleFrom(
                      minimumSize: Size.fromHeight(46.h),
                      side: const BorderSide(color: Color(0xFFB4442F)),
                    ),
                  ),
                ),
                SizedBox(width: 10.w),
                Expanded(
                  flex: 2,
                  child: FilledButton.icon(
                    key: const ValueKey<String>('review-approve'),
                    onPressed: _busy ? null : () => _run(widget.onApprove),
                    icon: _busy
                        ? SizedBox(
                            width: 16.r,
                            height: 16.r,
                            child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                        : Icon(Icons.check, size: 18.r),
                    label: Text(widget.approveLabel, style: TextStyle(fontSize: 14.r)),
                    style: FilledButton.styleFrom(minimumSize: Size.fromHeight(46.h), backgroundColor: AppTheme.accent),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
