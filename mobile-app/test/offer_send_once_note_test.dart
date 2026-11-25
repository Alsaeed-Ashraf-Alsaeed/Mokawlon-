// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-SEND-ONCE-NOTE (offrw B2, plan §13.1 item 14, case CO42). The first send's sheet says, in words, what happens after it:
// «بعد الإرسال لا يُعدَّل العرض إلا من مساره: سعر جديد، وتحديث التفاصيل». A plain line of the screen, not an API message: it is
// on the sheet before the send and still there under the ✓, and it fits a small phone at the larger text sizes beside the
// send button and the refusal that is said over it. Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart' show QuotePriceLine;
import 'package:real_state/ui/widgets/quotes/quote_form.dart';

const String _pricedNote = 'بعد الإرسال لا يُعدَّل العرض إلا من مساره: سعر جديد، وتحديث التفاصيل';
// B-L-7: an offer sent with no price has no «سعر جديد» until it has one; its way is «حدد السعر».
const String _note = 'بعد الإرسال لا يُعدَّل العرض إلا من مساره: حدد السعر، وتحديث التفاصيل';
const String _message = 'أنفذ العمل خلال شهر بجودة عالية';

Future<List<QuoteSheetValues>> _pump(WidgetTester tester, {Size window = const Size(1080, 2400), double ratio = 2.625, double scale = 1}) async {
  tester.view.physicalSize = window;
  tester.view.devicePixelRatio = ratio;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  final List<QuoteSheetValues> sent = <QuoteSheetValues>[];
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: window.height / ratio * 0.9),
              child: QuoteFormSheet(
                initial: const QuoteSheetValues(lines: <QuotePriceLine>[]),
                today: '2026-11-24',
                onSend: (QuoteSheetValues v) async => sent.add(v),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
  return sent;
}

final Finder _noteLine = find.byKey(const ValueKey<String>('quote-send-once-note'));

void main() {
  testWidgets('THE SHEET SAYS IT, once, in the words of the plan, before anything is sent', (WidgetTester tester) async {
    await _pump(tester);
    expect(_noteLine, findsOneWidget);
    expect(tester.widget<Text>(_noteLine).data, _note);
    expect(find.text(_note), findsOneWidget);
  });

  testWidgets('WITH A PRICE TYPED the line promises «سعر جديد»; with none (the sheet\'s own «السعر بعد المعاينة») it promises «حدد السعر» (B-L-7)',
      (WidgetTester tester) async {
    await _pump(tester);
    expect(tester.widget<Text>(_noteLine).data, _note, reason: 'no price yet: no «سعر جديد» to promise');
    expect(find.text('السعر بعد المعاينة'), findsWidgets, reason: 'CONTROL: the footer\'s own summary says the same state');
    await tester.enterText(find.byKey(const ValueKey<String>('quote-total')), '40000');
    await tester.pump();
    expect(tester.widget<Text>(_noteLine).data, _pricedNote);
    await tester.enterText(find.byKey(const ValueKey<String>('quote-total')), '');
    await tester.pump();
    expect(tester.widget<Text>(_noteLine).data, _note, reason: 'the price cleared again');
  });

  testWidgets('IT IS STILL THERE UNDER THE ✓ once the offer went, and under a refusal', (WidgetTester tester) async {
    final List<QuoteSheetValues> sent = await _pump(tester);
    await tester.tap(find.text('إرسال العرض'));
    await tester.pump();
    expect(find.text('اكتب رسالة أوضح للعميل'), findsOneWidget, reason: 'CONTROL: the refusal is said');
    expect(find.text(_note), findsOneWidget, reason: 'beside the refusal, not instead of it');
    await tester.enterText(find.byKey(const ValueKey<String>('quote-message')), _message);
    await tester.pump();
    await tester.tap(find.text('إرسال العرض'));
    await tester.pump(const Duration(milliseconds: 400));
    expect(sent.length, 1);
    expect(find.byKey(const ValueKey<String>('quote-sent')), findsOneWidget, reason: 'CONTROL: the ✓ is up');
    expect(find.text('تم إرسال عرضك'), findsOneWidget);
    expect(find.text(_note), findsOneWidget, reason: 'the confirmation says how the offer is changed from here');
    await tester.pump(kQuoteSentHold);
    await tester.pump(const Duration(milliseconds: 400));
  });

  for (final double scale in <double>[1.0, 1.3]) {
    testWidgets('A 360x640 PHONE at text $scale: the line, the refusal over the button and the button are all on the screen and '
        'nothing overflows', (WidgetTester tester) async {
      await _pump(tester, window: const Size(360 * 2, 640 * 2), ratio: 2, scale: scale);
      expect(find.text('إرسال العرض'), findsOneWidget);
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump();
      final Size screen = tester.view.physicalSize / tester.view.devicePixelRatio;
      final Rect note = tester.getRect(_noteLine), send = tester.getRect(find.text('إرسال العرض'));
      final Rect error = tester.getRect(find.text('اكتب رسالة أوضح للعميل'));
      expect(send.bottom, lessThanOrEqualTo(screen.height));
      expect(note.bottom, lessThanOrEqualTo(error.top + 0.5), reason: 'the line, then the refusal, then the button');
      expect(error.bottom, lessThanOrEqualTo(send.top + 0.5));
      expect(note.left, greaterThanOrEqualTo(0));
      expect(note.right, lessThanOrEqualTo(screen.width));
      expect(tester.takeException(), isNull, reason: 'no overflow stripes');
    });
  }
}
