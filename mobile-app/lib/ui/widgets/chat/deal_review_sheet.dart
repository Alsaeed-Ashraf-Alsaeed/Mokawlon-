// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/rate__model.dart' show kMaxReviewBodyChars;
import '../../../styles/app_theme.dart';
import '../reviews/review_widgets.dart';
import '../reviews/review_words_limit.dart';

// THE TAKER'S RATING OF THE PUBLISHER (S-B/A-1b; owner, 10 Nov 2026: the person who took the property "gets a rate button in the
// chat", and the rating "is shown to other people so they are trusted"): the stars and the words, nothing else, once and for
// good, as «قيّم العميل» is for a contractor who was hired.

String dealReviewTitle(String name) => 'قيّم $name';
const String kDealReviewHint = 'كيف كان التعامل في هذا الاتفاق؟';
const String kDealReviewNote = 'يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.';
const String kDealReviewSend = 'أرسل التقييم';

/// What the sheet hands back: whole stars (the server takes halves, and a whole number is one) and the words, trimmed.
class DealReviewDraft {
  const DealReviewDraft(this.rate, this.body);

  final double rate;
  final String body;
}

/// Answers the stars and words the person sent, or null if the sheet was dismissed. [onSend] sends them from the box, which
/// stays open with them until the send is done ([BoxSend]).
Future<DealReviewDraft?> showDealReviewSheet(BuildContext context, {required String name, BoxSend<DealReviewDraft>? onSend}) =>
    showModalBottomSheet<DealReviewDraft>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true, // a tall box at the largest text stops below the status bar (the rating walk, 16 Nov)
      backgroundColor: Colors.transparent,
      builder: (_) => DealReviewSheet(name: name, onSend: onSend),
    );

class DealReviewSheet extends StatefulWidget {
  const DealReviewSheet({super.key, required this.name, this.onSend});

  final String name;

  final BoxSend<DealReviewDraft>? onSend;

  @override
  State<DealReviewSheet> createState() => _DealReviewSheetState();
}

class _DealReviewSheetState extends State<DealReviewSheet> with SendsFromBox<DealReviewSheet> {
  final TextEditingController _body = TextEditingController();
  double _stars = 0;

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  /// «أرسل التقييم» is off until a star is chosen (the button below is the only way here), and a star only chooses: a rating
  /// is published and final, so what leaves the sheet always carries one.
  void _send() => sendFromBox(DealReviewDraft(_stars, _body.text.trim()), widget.onSend);

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        // Clear of the keyboard, which otherwise covers the field.
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: Container(
          key: const ValueKey<String>('dealReviewSheet'),
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(color: AppTheme.card, borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Text(dealReviewTitle(widget.name), textAlign: TextAlign.center, style: AppTheme.title),
                  SizedBox(height: 16.h),
                  Center(child: StarInput(value: _stars, onChanged: (double value) => setState(() => _stars = value))),
                  SizedBox(height: 6.h),
                  Center(
                    child: Text(
                      labelForScore(_stars),
                      style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                    ),
                  ),
                  SizedBox(height: 12.h),
                  TextField(
                    key: const ValueKey<String>('dealReviewBody'),
                    controller: _body,
                    maxLines: 4,
                    maxLength: kMaxReviewBodyChars,
                    inputFormatters: kReviewWordsFormatters,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(fontSize: 13.r, height: 1.6),
                    decoration: InputDecoration(
                      hintText: kDealReviewHint,
                      hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
                    ),
                  ),
                  Text(kDealReviewNote, textAlign: TextAlign.right, style: TextStyle(fontSize: 11.r, height: 1.6, color: AppTheme.textSecondary)),
                  SizedBox(height: 10.h),
                  sendFailureLine(),
                  SizedBox(
                    height: 46.h,
                    child: ElevatedButton.icon(
                      key: const ValueKey<String>('dealReviewSend'),
                      onPressed: _stars < 1 || sending ? null : _send,
                      style: ElevatedButton.styleFrom(
                        elevation: 0,
                        backgroundColor: AppTheme.accent,
                        disabledBackgroundColor: sending ? AppTheme.accent : null,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                      ),
                      icon: sending ? const SizedBox.shrink() : Icon(Icons.send, size: 17.r, color: Colors.white),
                      label: sendingFace(
                          Text(kDealReviewSend, style: TextStyle(fontSize: 14.r, color: Colors.white, fontWeight: FontWeight.bold))),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
