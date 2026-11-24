// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-MSG-UNIT (offrw B2, plan §13.7.1, case CO41). The offer's message is bounded in CODE POINTS (500 at most, 10 at least once
// trimmed), the unit the server counts: the field stops typing there, the counter says «N / 500» in code points and goes red
// past it, and `quoteSheetProblem` answers with the API's own sentences. Tested with what separates the three units — letters
// with marks (two code points a letter), emoji and flags (one or two code points, two UTF-16 units each) — at the edge, as the
// lesson «a limit is a number AND a unit» asks; and a message LOADED over the limit (an old one, up to 1000) is shown with the
// sentence and a red counter, never silently cut. Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart' show QuotePriceLine;
import 'package:real_state/data/api/api_messages.dart' show kApiMessages;
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/quote_message_limit.dart';

const String _long = 'الرسالة أطول من 500 حرف';
const String _short = 'اكتب رسالة أوضح للعميل';

String _times(String unit, int n) => List<String>.filled(n, unit).join();

/// Code points, counted here by hand of the language's own runes: the oracle of the whole file.
int _points(String s) => s.runes.length;

void main() {
  group('THE SENTENCE for a message, in code points', () {
    test('500 letters are fine, 501 are «$_long», 10 are fine, 9 are «$_short»; the trim is the server\'s', () {
      expect(quoteMessageProblem(_times('ا', 500)), isNull);
      expect(quoteMessageProblem(_times('ا', 501)), _long);
      expect(quoteMessageProblem(_times('ا', 10)), isNull);
      expect(quoteMessageProblem(_times('ا', 9)), _short);
      expect(quoteMessageProblem('   ${_times('ا', 500)}   '), isNull, reason: 'trimmed, as it is sent');
      expect(quoteMessageProblem('${_times('ا', 9)}          '), _short, reason: 'spaces are not words');
      expect(quoteMessageLength('  ابج  '), 3);
    });

    test('LETTERS WITH MARKS are two code points each: 300 of them (600) are too long though 300 letters; 250 (500) are fine', () {
      final String marked300 = _times('بَ', 300), marked250 = _times('بَ', 250);
      expect(<int>[_points(marked300), marked300.characters.length], <int>[600, 300], reason: 'the fixture: 300 letters, 600 points');
      expect(quoteMessageProblem(marked300), _long);
      expect(quoteMessageProblem(marked250), isNull);
      expect(quoteMessageProblem(_times('بَ', 251)), _long, reason: '502 code points');
    });

    test('EMOJI are one code point, two UTF-16 units: 500 are fine (1000 units), 501 are not; a flag is two code points', () {
      final String hearts = _times('😀', 500);
      expect(<int>[hearts.length, _points(hearts)], <int>[1000, 500], reason: 'the fixture');
      expect(quoteMessageProblem(hearts), isNull, reason: 'a `.length` check would refuse these');
      expect(quoteMessageProblem(_times('😀', 501)), _long);
      expect(quoteMessageProblem(_times('🇸🇦', 250)), isNull, reason: '250 flags are 500 code points, 250 characters');
      expect(quoteMessageProblem(_times('🇸🇦', 251)), _long, reason: '502 code points');
      expect(quoteMessageProblem(_times('👍🏽', 250)), isNull, reason: 'a skin tone is a second code point');
      expect(quoteMessageProblem(_times('👍🏽', 251)), _long);
      expect(quoteMessageProblem(_times('👍', 10)), isNull, reason: 'ten code points: enough');
      expect(quoteMessageProblem(_times('👍', 9)), _short, reason: 'nine code points are short though eighteen units long');
    });

    test('THE WORDS ARE THE API\'S: the same two sentences the server answers, and the page\'s own words behind them agree', () {
      expect(_long, 'الرسالة أطول من 500 حرف');
      expect(quoteMessageLongSentence, kApiMessages['message_long']);
      expect(quoteMessageShortSentence, kApiMessages['message_short']);
      expect(kQuoteMessageLong, kApiMessages['message_long'], reason: 'the fallback is the table\'s word for word');
      expect(kQuoteMessageShort, kApiMessages['message_short']);
      expect(kMaxQuoteMessage, 500);
      expect(kMinQuoteMessage, 10);
    });
  });

  group('THE FIELD stops NEW typing at 500 code points and never shortens what is loaded', () {
    const QuoteMessageLimit limit = QuoteMessageLimit();
    TextEditingValue value(String text) => TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
    TextEditingValue typed(String was, String now) => limit.formatEditUpdate(value(was), value(now));

    test('typing the 501st code point is refused; pasting 600 keeps 500', () {
      expect(typed(_times('ا', 499), _times('ا', 500)).text, _times('ا', 500));
      expect(typed(_times('ا', 500), '${_times('ا', 500)}ب').text, _times('ا', 500), reason: 'full: nothing more goes in');
      final TextEditingValue pasted = typed('', _times('ا', 600));
      expect(pasted.text, _times('ا', 500));
      expect(pasted.selection.baseOffset, 500, reason: 'the cursor is inside what is kept');
    });

    test('NEVER INSIDE A LETTER: 300 marked letters pasted keep 250, a mark never left behind; 400 flags keep 250, none cut in half', () {
      expect(typed('', _times('بَ', 300)).text, _times('بَ', 250));
      expect(typed('', _times('🇸🇦', 400)).text, _times('🇸🇦', 250));
      // An odd edge: one code point of room left and a two-code-point character next: the whole character is left out.
      final String almost = '${_times('ا', 499)}🇸🇦';
      expect(typed(_times('ا', 499), almost).text, _times('ا', 499), reason: 'a flag is not cut into its first half');
      final String emoji = typed('', _times('😀', 600)).text;
      expect(<int>[_points(emoji), emoji.length], <int>[500, 1000], reason: 'no lone surrogate');
    });

    test('A LOADED MESSAGE over the limit is let be: shrinking and replacing pass, growing does not', () {
      final String loaded = _times('ا', 700);
      expect(typed(loaded, _times('ا', 699)).text, _times('ا', 699), reason: 'deleting one: kept as typed, not cut to 500');
      expect(typed(loaded, '${_times('ا', 600)}${_times('ب', 100)}').text, '${_times('ا', 600)}${_times('ب', 100)}',
          reason: 'replacing a part by as many');
      expect(typed(loaded, '$loaded ب').text, loaded, reason: 'growing a text already over the limit is refused');
      expect(typed(loaded, _times('ا', 400)).text, _times('ا', 400));
    });
  });

  group('THE SHEET\'S MESSAGE FIELD, counter and refusal', () {
    Future<List<QuoteSheetValues>> pumpSheet(WidgetTester tester, String message) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final List<QuoteSheetValues> sent = <QuoteSheetValues>[];
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: Align(
                alignment: Alignment.bottomCenter,
                child: SizedBox(
                  height: 800,
                  child: QuoteFormSheet(
                    initial: QuoteSheetValues(message: message, lines: const <QuotePriceLine>[]),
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

    final Finder field = find.byKey(const ValueKey<String>('quote-message'));
    final Finder counter = find.byKey(const ValueKey<String>('quote-message-counter'));
    final Finder tooLong = find.byKey(const ValueKey<String>('quote-message-long'), skipOffstage: false);
    String fieldText(WidgetTester tester) => tester.widget<TextField>(field).controller!.text;
    Color? counterColor(WidgetTester tester) => tester.widget<Text>(counter).style?.color;

    Future<void> type(WidgetTester tester, String text) async {
      await tester.ensureVisible(field);
      await tester.enterText(field, text);
      await tester.pump();
    }

    testWidgets('THE COUNTER reads code points: «0 / 500» empty, then what is typed, grey up to the edge and red past it',
        (WidgetTester tester) async {
      await pumpSheet(tester, '');
      await tester.ensureVisible(counter);
      expect(tester.widget<Text>(counter).data, '0 / 500');
      await type(tester, _times('بَ', 250));
      expect(tester.widget<Text>(counter).data, '500 / 500', reason: '250 letters with their marks, as the server counts them');
      expect(counterColor(tester), isNot(Colors.red.shade700));
      expect(tooLong, findsNothing);
      await type(tester, _times('🇸🇦', 100));
      expect(tester.widget<Text>(counter).data, '200 / 500', reason: 'a flag is two code points');
    });

    testWidgets('TYPING STOPS AT THE EDGE in code points: 300 marked letters leave 250 in the field, 600 emoji leave 500, and '
        '«500 / 500» is not red', (WidgetTester tester) async {
      await pumpSheet(tester, '');
      await type(tester, _times('بَ', 300));
      expect(fieldText(tester), _times('بَ', 250), reason: 'a field\'s own `maxLength` would have kept all 300 letters');
      expect(tester.widget<Text>(counter).data, '500 / 500');
      expect(counterColor(tester), isNot(Colors.red.shade700), reason: 'the edge itself is not over it');
      await type(tester, _times('😀', 600));
      expect(_points(fieldText(tester)), 500, reason: '500 emoji, where a UTF-16 count would stop at 250');
    });

    testWidgets('A MESSAGE LOADED AT 700 CODE POINTS is shown whole, with «الرسالة أطول من 500 حرف» and a red «700 / 500», and «إرسال '
        'العرض» is refused with the same sentence; nothing was cut', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await pumpSheet(tester, _times('ا', 700));
      expect(_points(fieldText(tester)), 700, reason: 'no silent cut of what the person wrote last year');
      await tester.ensureVisible(counter);
      expect(tester.widget<Text>(counter).data, '700 / 500');
      expect(counterColor(tester), Colors.red.shade700);
      expect(tooLong, findsOneWidget);
      expect(tester.widget<Text>(tooLong).data, _long);
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump();
      expect(find.text(_long), findsNWidgets(2), reason: 'under the field, and over the button where the refusal is said');
      expect(sent, isEmpty);
    });

    testWidgets('THE LOADED MESSAGE CAN BE FIXED WITHOUT BEING CUT FOR THE PERSON: shortened to 650 it is kept as typed and still '
        'red; at 500 the sentence goes and the send passes with the 500', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await pumpSheet(tester, _times('ا', 700));
      await type(tester, _times('ا', 650));
      expect(_points(fieldText(tester)), 650, reason: 'deleting from a long text is not cut to 500 under the person\'s hand');
      expect(tester.widget<Text>(counter).data, '650 / 500');
      expect(tooLong, findsOneWidget);
      await type(tester, _times('ا', 500));
      expect(tester.widget<Text>(counter).data, '500 / 500');
      expect(tooLong, findsNothing);
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump(kQuoteSentHold);
      for (int i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(sent.length, 1);
      expect(_points(sent.single.message), 500);
    });

    testWidgets('A SHORT MESSAGE is refused with «اكتب رسالة أوضح للعميل», counted in code points: nine emoji are short', (WidgetTester tester) async {
      final List<QuoteSheetValues> sent = await pumpSheet(tester, '');
      await type(tester, _times('👍', 9));
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump();
      expect(find.text(_short), findsOneWidget);
      expect(sent, isEmpty);
      await type(tester, _times('👍', 10));
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump(kQuoteSentHold);
      for (int i = 0; i < 4; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(sent.length, 1, reason: 'ten code points: sent');
    });
  });
}
