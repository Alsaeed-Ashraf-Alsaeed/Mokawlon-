// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OFFER'S MESSAGE, COUNTED AS THE SERVER COUNTS IT (offrw B2; the plan §13.7.1, case CO41). One limit at every door: the
// first send, «تحديث التفاصيل» and the app's fields all say 500 CODE POINTS, which is what the API's schema (`maxLength`, Ajv)
// and the database's CHECK count. A text field's own `maxLength` counts what a reader sees as one letter instead, so 'بَ' × 300
// (300 letters, 600 code points) passed the field and was refused by the server after the sheet had closed; and 250 emoji the
// server takes (500 code points) were cut at 250. The lesson is the property rating card's (LESSONS, 12 Nov 2026: «a limit is a
// number AND a unit»).
//
// A message ALREADY longer than the limit (an old one, loaded at 501-1000 code points: 0501 allowed 1000) is never cut for the
// person: the field keeps it, the counter goes red, and the sentence says it is too long. Typing stops growing it; deleting and
// replacing are always allowed, so it can be brought under the limit.
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_messages.dart' show writeFailureText;
import '../../../data/text_cut.dart';

/// The offer's message, at most, in CODE POINTS (the API's `message` `maxLength` and the `offer_changes.message` CHECK).
const int kMaxQuoteMessage = 500;

/// The offer's message, at least, in code points once trimmed (the server's `message_short`).
const int kMinQuoteMessage = 10;

/// What the server counts of [text]: its code points, after the trim the app and the server both apply.
int quoteMessageLength(String text) => codePointCount(text.trim());

/// The sentences the API says for the two bounds (api_messages.dart, read by their codes as every page reads the table:
/// `writeFailureText`), so the sheet and the server say the same thing; the words after `otherwise` only stand if the table lost
/// the code, and a test holds them equal to it.
const String kQuoteMessageShort = 'اكتب رسالة أوضح للعميل';
const String kQuoteMessageLong = 'الرسالة أطول من 500 حرف';
String get quoteMessageShortSentence => writeFailureText('message_short', otherwise: kQuoteMessageShort);
String get quoteMessageLongSentence => writeFailureText('message_long', otherwise: kQuoteMessageLong);

/// The sentence that says what is wrong with the message, or null: `message_short` under [kMinQuoteMessage] and `message_long`
/// over [kMaxQuoteMessage].
String? quoteMessageProblem(String text) {
  final int n = quoteMessageLength(text);
  if (n < kMinQuoteMessage) return quoteMessageShortSentence;
  if (n > kMaxQuoteMessage) return quoteMessageLongSentence;
  return null;
}

/// Stops what is typed or pasted past [kMaxQuoteMessage] code points, between letters as a reader sees them (never inside a
/// letter and its marks, never half an emoji), and NEVER shortens a text that is merely loaded: a value already over the limit
/// may shrink or be replaced by something no longer, and may not grow.
class QuoteMessageLimit extends TextInputFormatter {
  const QuoteMessageLimit();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final int now = codePointCount(newValue.text);
    if (now <= kMaxQuoteMessage) return newValue;
    final int before = codePointCount(oldValue.text);
    // A text loaded over the limit is the person's to fix: deleting or replacing never grows it, so it is let through.
    if (now <= before) return newValue;
    // Already full (or loaded over): nothing more goes in.
    if (before >= kMaxQuoteMessage) return oldValue;
    final String kept = cutTextToCodePoints(newValue.text, kMaxQuoteMessage);
    return TextEditingValue(
      text: kept,
      selection: newValue.selection.copyWith(
        baseOffset: math.min(newValue.selection.baseOffset, kept.length),
        extentOffset: math.min(newValue.selection.extentOffset, kept.length),
      ),
    );
  }
}

/// «N / 500» under the message field, in code points, red past the limit with the sentence that says so. It reads the controller,
/// so a text set from outside the field (a kept draft, an old message loaded for a change) is counted too.
class QuoteMessageCounter extends StatelessWidget {
  const QuoteMessageCounter({super.key, required this.controller});

  final TextEditingController controller;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<TextEditingValue>(
      valueListenable: controller,
      builder: (BuildContext context, TextEditingValue value, Widget? _) {
        final int n = quoteMessageLength(value.text);
        final bool over = n > kMaxQuoteMessage;
        return Padding(
          padding: EdgeInsets.only(top: 4.h),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Expanded(
                child: over
                    ? Text(
                        quoteMessageLongSentence,
                        key: const ValueKey<String>('quote-message-long'),
                        textAlign: TextAlign.right,
                        style: TextStyle(fontSize: 11.5.r, color: Colors.red.shade700),
                      )
                    : const SizedBox.shrink(),
              ),
              SizedBox(width: 8.w),
              Text(
                '$n / $kMaxQuoteMessage',
                key: const ValueKey<String>('quote-message-counter'),
                // Left-to-right as the price sheet's counter is: in an RTL sheet it drew «500 / 49» for 49 of 500 (B NIT 1).
                textDirection: TextDirection.ltr,
                style: TextStyle(fontSize: 10.r, color: over ? Colors.red.shade700 : Colors.black38, fontWeight: over ? FontWeight.bold : FontWeight.normal),
              ),
            ],
          ),
        );
      },
    );
  }
}
