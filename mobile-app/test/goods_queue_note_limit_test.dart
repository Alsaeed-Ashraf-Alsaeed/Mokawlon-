// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS IN-2, «THE MODERATORS' NOTE COUNTS CODE POINTS» (PLAN-IN §1b(5), §1e G11, G12): the box of the refusal dialog of the goods queue («سبب الرفض», `listing_queue_api_page.dart`), whose note the
// seller reads. The server counts it in CODE POINTS (`note` maxLength 300, `listing-routes.ts:188`, Ajv); the box stopped at a text field's own `maxLength`, which counts what a reader sees as one
// letter, and drew Flutter's «N/300» in that unit. It now carries the shared `CodePointLimit(ListingQueueApi.noteMax)` and a `CodePointCounter` as the decoration's counter, which shares a row with
// the error sentence («اختر سبب الرفض …», two lines: one clipped the sentence beside the counter, rev22 Q-N1).
//
// EVERY EXPECTATION IS A LITERAL (300; the letters and counts written out), never read from `codePointCount`, the counter or `noteMax`. The keyboard is the test's own (`updateEditingValue`
// against a controller whose selection was set). The widget tests lay text out in the TEST's face, so that the sentence and the counter do not overlap is a layout check here; that they fit
// in the PHONE's face is the render of G12 (the scratch render under goods/catalogue/in2-render).
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart' show CodePointCounter;

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _l1 = '01a0c1d2-0000-7000-8000-0000000ab001';
const String _sentence = 'اختر سبب الرفض — يصل صاحب العرض كما هو.';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

Map<String, dynamic> _row(String id) => <String, dynamic>{
      'id': id, 'slug': 'cement-$id', 'title': 'أسمنت التجربة', 'description': 'أسمنت بورتلاندي مقاوم للأملاح', 'categoryKey': 'cement',
      'offerType': 'sale', 'price': 20, 'priceText': '٢٠ ريال', 'priceUnit': 'perUnit', 'quantity': 40, 'unitKey': 'ton',
      'unitRaw': null, 'condition': 'isNew', 'status': 'pending', 'reviewNote': '', 'cityId': 7,
      'photos': <String>[], 'sellerId': '01a0c1d2-0000-7000-8000-00000000b001',
      'sellerName': 'مؤسسة البائع', 'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
    };

/// The queue with one row and a decision that answers «rejected»; every request kept.
class _Server {
  final List<http.Request> requests = <http.Request>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2030, 12, 31))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      requests.add(req);
      if (path.endsWith('/decision')) return http.Response(jsonEncode(<String, dynamic>{'status': 'rejected'}), 200, headers: _json);
      return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[_row(_l1)]}), 200, headers: _json);
    }),
  );
  late final ListingQueueApi api = ListingQueueApi(client, PlacesApi(client));
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The queue page in the Small_Phone's face (1080x2400 at 2.625), one row waiting, and the refusal dialog open.
Future<void> _openDialog(WidgetTester tester, _Server s) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      key: UniqueKey(),
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ListingQueueApiPage(queue: s.api))),
              child: const Text('افتح القائمة'),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('افتح القائمة'));
  await _settle(tester);
  await tester.tap(find.text('رفض'));
  await _settle(tester);
  expect(find.text('سبب الرفض'), findsOneWidget, reason: 'the refusal dialog is open');
}

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking Arabic letters, so a letter that went missing from the end or the middle shows.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

TextEditingController _box(WidgetTester tester) => tester.widget<TextField>(find.byType(TextField)).controller!;

Future<TextEditingController> _hold(WidgetTester tester, String text, {int? caret}) async {
  await tester.showKeyboard(find.byType(TextField));
  final TextEditingController c = _box(tester);
  c.value = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret ?? text.length));
  await tester.pump();
  return c;
}

Future<void> _keyboard(WidgetTester tester, String text, int caret) async {
  tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: caret)));
  await tester.pump();
}

Finder get _counter => find.descendant(of: find.byType(TextField), matching: find.byType(CodePointCounter));

Text _counterText(WidgetTester tester) => tester.widget<Text>(find.descendant(of: _counter, matching: find.byType(Text)));

void main() {
  tearDown(ModeratorSession.instance.forget);

  group('THE REFUSAL NOTE STOPS AT 300 CODE POINTS (G11)', () {
    testWidgets('G11 (full) a box that holds exactly 300 code points REFUSES a letter in the middle and a fatha after the last letter: the text, the caret and the last letter are as they were; one short of it both are taken', (WidgetTester tester) async {
      await _openDialog(tester, _Server());
      final String full = _letters(300);
      final TextEditingController c = await _hold(tester, full, caret: 5);
      await _keyboard(tester, '${full.substring(0, 5)}ز${full.substring(5)}', 6);
      expect(c.text, full, reason: 'a letter typed mid-box in a full note is refused; the old stop kept it and cut the last letter');
      expect(c.text.substring(299), 'ف', reason: 'the last letter (the 300th of the cycle of letters) is still there');
      expect(c.selection, const TextSelection.collapsed(offset: 5));

      c.selection = const TextSelection.collapsed(offset: 300);
      await tester.pump();
      await _keyboard(tester, '$fullَ', 301);
      expect(c.text, full, reason: 'a fatha after the last letter of a full note is refused');
      expect(c.selection, const TextSelection.collapsed(offset: 300));

      final String short = _letters(299);
      await _hold(tester, short, caret: 299);
      await _keyboard(tester, '$shortَ', 300);
      expect(c.text, '$shortَ', reason: 'CONTROL: a fatha on the 299th letter makes exactly 300 code points and is taken');
    });

    testWidgets('G11 (paste) a paste into a box with room for 3 is cut to those 3 whole characters at the caret, and the text on both sides stays; «بَ» ×5 into room 3 brings in one marked letter and never a bare one', (WidgetTester tester) async {
      await _openDialog(tester, _Server());
      final String before = _letters(297);
      final TextEditingController c = await _hold(tester, before, caret: 5);
      await _keyboard(tester, '${before.substring(0, 5)}سشصضطظعغفق${before.substring(5)}', 15);
      expect(c.text, '${before.substring(0, 5)}سشص${before.substring(5)}', reason: 'the first three letters of the paste enter at the caret; the text after the caret is not cut');
      expect(c.selection, const TextSelection.collapsed(offset: 8));

      await _hold(tester, before, caret: 5);
      await _keyboard(tester, '${before.substring(0, 5)}${'بَ' * 5}${before.substring(5)}', 15);
      expect(c.text, '${before.substring(0, 5)}بَ${before.substring(5)}', reason: 'room 3: one marked letter (2 code points); the next does not fit and is left out whole');
      expect(c.selection, const TextSelection.collapsed(offset: 7));
    });

    testWidgets('G11 a note typed whole is cut to what the server takes: 150 letters with a fatha are 300 code points and go in; 200 of them are cut to the first 150 (the old stop took all 200 letters)', (WidgetTester tester) async {
      await _openDialog(tester, _Server());
      await tester.enterText(find.byType(TextField), 'بَ' * 150);
      await tester.pump();
      expect(_box(tester).text, 'بَ' * 150);
      await tester.enterText(find.byType(TextField), '');
      await tester.enterText(find.byType(TextField), 'بَ' * 200);
      await tester.pump();
      expect(_box(tester).text, 'بَ' * 150, reason: '200 letters with a fatha are 400 code points: cut to 300');
      await tester.enterText(find.byType(TextField), '');
      await tester.enterText(find.byType(TextField), '😀' * 301);
      await tester.pump();
      expect(_box(tester).text, '😀' * 300, reason: '301 emoji: the 301st is refused (300 code points, 600 UTF-16 units)');
    });

    testWidgets('G11 THE COUNTER READS CODE POINTS in the decoration\'s counter: «0 / 300» empty, «بَ» ×100 «200 / 300», 100 emoji «100 / 300», bold red «301 / 300» for a text set from outside; Flutter\'s own «N/300» is gone', (WidgetTester tester) async {
      await _openDialog(tester, _Server());
      expect(_counter, findsOneWidget);
      expect(_counterText(tester).data, '0 / 300');
      await tester.enterText(find.byType(TextField), 'بَ' * 100);
      await tester.pump();
      expect(_counterText(tester).data, '200 / 300', reason: 'a letter with its fatha is two code points');
      await tester.enterText(find.byType(TextField), '😀' * 100);
      await tester.pump();
      expect(_counterText(tester).data, '100 / 300');
      expect(_counterText(tester).style!.color, const Color(0x61000000));
      _box(tester).text = 'ا' * 301;
      await tester.pump();
      expect(_counterText(tester).data, '301 / 300');
      expect(_counterText(tester).style!.color, const Color(0xFFD32F2F));
      expect(_counterText(tester).style!.fontWeight, FontWeight.bold);
      expect(find.text('301/300'), findsNothing);
      expect(find.text('100/300'), findsNothing);
      expect(tester.widget<TextField>(find.byType(TextField)).maxLength, isNull, reason: 'a text field\'s own maxLength counts letters as a reader sees them and is gone');
    });

    testWidgets('G11 A QUICK-REASON CHIP fills the box and the counter counts it; the note SENT is within 300 code points: 150 letters with a fatha go whole, a chip goes as it is', (WidgetTester tester) async {
      final _Server s = _Server();
      await _openDialog(tester, s);
      await tester.tap(find.text(kListingRejectReasons.first));
      await tester.pump();
      expect(_box(tester).text, kListingRejectReasons.first);
      expect(_counterText(tester).data, '33 / 300', reason: 'the first quick reason is 33 code points, written out (review N3)');
      await tester.enterText(find.byType(TextField), 'بَ' * 150);
      await tester.pump();
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      await tester.pump(const Duration(seconds: 6));
      final Map<String, dynamic> body = jsonDecode(s.requests.last.body) as Map<String, dynamic>;
      expect(body['status'], 'rejected');
      expect(body['note'], 'بَ' * 150);
      expect((body['note'] as String).runes.length, 300);
      expect(body['seenStatus'], 'pending', reason: 'Q3: the refusal from the waiting tab says it saw the listing waiting');
    });

    testWidgets('G11 THE NOTE SENT OF A BOX TYPED PAST THE STOP is the 300 code points the box kept, whole: 200 letters with a fatha are kept as 150 of them (300 code points) and sent as 150 of them (a letter with its fatha is two UTF-16 units too, so the unit of the send\'s cut cannot show here: the emoji test below can)', (WidgetTester tester) async {
      final _Server s = _Server();
      await _openDialog(tester, s);
      await tester.enterText(find.byType(TextField), 'بَ' * 200);
      await tester.pump();
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      await tester.pump(const Duration(seconds: 6));
      final Map<String, dynamic> body = jsonDecode(s.requests.last.body) as Map<String, dynamic>;
      final String sent = body['note'] as String;
      expect(sent, 'بَ' * 150);
      expect(sent.runes.length, 300);
      expect(body['seenStatus'], 'pending');
    });

    testWidgets('G11 300 EMOJI TYPED ARE SENT WHOLE: the box keeps 300 code points (600 UTF-16 units) and the send does not cut them again in the old unit (it sent 150 emoji); a 301st is refused by the box', (WidgetTester tester) async {
      final _Server s = _Server();
      await _openDialog(tester, s);
      await tester.enterText(find.byType(TextField), '😀' * 301);
      await tester.pump();
      expect(_box(tester).text, '😀' * 300, reason: 'the box keeps 300 emoji: 300 code points');
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      await tester.pump(const Duration(seconds: 6));
      final Map<String, dynamic> body = jsonDecode(s.requests.last.body) as Map<String, dynamic>;
      final String sent = body['note'] as String;
      expect(sent, '😀' * 300, reason: 'what the box accepts the wire carries whole: 300 emoji, not 150');
      expect(sent.runes.length, 300);
      expect(body['seenStatus'], 'pending');
    });
  });

  group('THE COUNTER BESIDE THE ERROR SENTENCE does not clip it (G12)', () {
    testWidgets('G12 an empty note refused: the sentence and the counter are both drawn, on one row, side by side and not over each other, inside the box\'s own width (a layout check in the test\'s face; the phone\'s face is the render)', (WidgetTester tester) async {
      await _openDialog(tester, _Server());
      await tester.tap(find.text('رفض العرض'));
      await _settle(tester);
      expect(find.text(_sentence), findsOneWidget);
      expect(_counterText(tester).data, '0 / 300');
      final Rect sentence = tester.getRect(find.text(_sentence));
      final Rect counter = tester.getRect(_counter);
      final Rect box = tester.getRect(find.byType(TextField));
      expect(sentence.overlaps(counter), isFalse, reason: 'the counter does not sit over the sentence');
      expect(counter.center.dy, greaterThan(box.bottom - 40), reason: 'the counter is on the decoration\'s row, under the box\'s frame');
      expect(sentence.left, greaterThanOrEqualTo(box.left));
      expect(sentence.right, lessThanOrEqualTo(box.right));
      expect(counter.left, greaterThanOrEqualTo(box.left));
      expect(counter.right, lessThanOrEqualTo(box.right));
      expect(tester.widget<TextField>(find.byType(TextField)).decoration!.errorMaxLines, 2, reason: 'two lines for the sentence (rev22, Q-N1)');
      expect(tester.takeException(), isNull);
    });
  });
}
