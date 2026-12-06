// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, CP-UNITS-PROP (item 03): a user's REPORT («إبلاغ») counts CODE POINTS, as the server does.
// O1 and O1b (`report-routes.ts:51`, `:78`; Ajv `maxLength` counts code points) take `details` to 500 and O1 `contentSummary` to 1000. The sheet's details box stopped at a text field's own
// `maxLength: 500` (letters as a reader sees them), and `ReportsApi` cut the words again with `cutText`, in UTF-16 units: 251 to 500 emoji, which the server takes, went out as 250 (a report
// of 300 emoji was filed with 50 of them gone), and the summary of a report was cut at 500 units where the route takes 1000 code points. The box now stops at 500 CODE POINTS
// (`CodePointLimit`) with a `CodePointCounter` under it, and the three cuts (`cutTextToCodePoints`) count the same unit.
//
// EVERY LIMIT IS A LITERAL (the server's 500 and 1000), never read from `ReportsApi.maxDetails` or the sheet's constant. The sheet is drawn in the Small_Phone's face (1080 x 2400 at 2.625); the
// requests are read as the existing tests of `ReportsApi` read them: the real client over a recording HTTP client. The keyboard is the test's own (`updateEditingValue` against a
// controller whose selection was set), so the old selection and the new caret are the ones a keyboard sends.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/reports_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart';
import 'package:real_state/ui/widgets/reviews/review_words_limit.dart' show CodePointCounter;

const String _account = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _advert = '01a0c1d2-0000-7000-8000-0000000000b1';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking Arabic letters, so a letter that went missing from the end or the middle shows.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

/// What the sheet hands over to be filed.
class _Filer implements ReportFiler {
  final List<String> details = <String>[];

  @override
  Future<void> file(ContentReport report, {String reportedId = ''}) async => details.add(report.details);

  @override
  Future<void> fileByContent(ContentRef content, {required ReportReason reason, required String details}) async => this.details.add(details);
}

Future<ReportFiler> _open(WidgetTester tester, {ReportFiler? filer}) async {
  final ReportFiler to = filer ?? _Filer();
  tester.view
    ..physicalSize = const Size(1080, 2400)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Builder(
        builder: (BuildContext context) => Scaffold(
          body: TextButton(
            onPressed: () => showReportSheet(context, reportedPhone: '', reportedId: _account, kind: ReportedContentKind.profile, filer: to),
            child: const Text('افتح'),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('افتح'));
  await tester.pumpAndSettle();
  return to;
}

final Finder _details = find.byType(TextField);

TextEditingController _controller(WidgetTester tester) => tester.widget<TextField>(_details).controller!;

/// The records of the requests the real client made, and the client.
final List<http.Request> _sent = <http.Request>[];

ReportsApi _api() => ReportsApi(ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: _account, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
      client: MockClient((http.Request r) async {
        _sent.add(r);
        return http.Response(jsonEncode(<String, dynamic>{'id': _advert}), 200, headers: _json);
      }),
    ));

ContentReport _report({String details = '', String summary = ''}) => ContentReport(
      reporterPhone: '',
      reportedPhone: '',
      kind: ReportedContentKind.offer,
      reason: ReportReason.scam,
      details: details,
      contentId: '',
      contentSummary: summary,
      createdAt: DateTime.utc(2026, 10, 26),
    );

Map<String, dynamic> _body() => jsonDecode(_sent.single.body) as Map<String, dynamic>;

void main() {
  setUp(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
    _sent.clear();
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  // ------------------------------------------------------------------------------------------------------------------------------ the box
  group('THE DETAILS BOX stops at 500 CODE POINTS', () {
    testWidgets('R1 exactly 500 go in, of ASCII, letters with a fatha and emoji, and the rest is refused; the box has no limit of its own', (WidgetTester tester) async {
      await _open(tester);
      for (final (String typed, String kept, String what) in <(String, String, String)>[
        ('a' * 500, 'a' * 500, '500 ASCII: all taken'),
        ('a' * 501, 'a' * 500, '501 ASCII: the 501st is refused'),
        ('بَ' * 250, 'بَ' * 250, '250 letters with a fatha (500 code points): all taken'),
        ('بَ' * 251, 'بَ' * 250, '251 letters with a fatha (502 code points): the 251st letter is left out whole (a text field\'s own limit counted letters and took all 251)'),
        ('😀' * 500, '😀' * 500, '500 emoji (1000 UTF-16 units): all taken'),
        ('😀' * 501, '😀' * 500, '501 emoji: the 501st is refused'),
      ]) {
        await tester.enterText(_details, '');
        await tester.enterText(_details, typed);
        await tester.pump();
        expect(_controller(tester).text, kept, reason: what);
      }
      expect(tester.widget<TextField>(_details).maxLength, isNull, reason: 'a text field\'s own limit counts what a reader sees as one letter, so it is gone');
    });

    testWidgets('R2 a full box refuses a letter in the middle and a mark at the end; the last letter, the text and the caret stay', (WidgetTester tester) async {
      await _open(tester);
      await tester.showKeyboard(_details);
      final TextEditingController c = _controller(tester);
      final String full = _letters(500);
      c.value = TextEditingValue(text: full, selection: const TextSelection.collapsed(offset: 5));
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(text: '${full.substring(0, 5)}ز${full.substring(5)}', selection: const TextSelection.collapsed(offset: 6)));
      await tester.pump();
      expect(c.text, full, reason: 'a letter typed in the middle of a full box is refused; the old stop kept it and cut the last letter');
      expect(c.selection, const TextSelection.collapsed(offset: 5), reason: 'the caret is where it was');

      c.selection = TextSelection.collapsed(offset: full.length);
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(text: '$fullَ', selection: TextSelection.collapsed(offset: full.length + 1)));
      await tester.pump();
      expect(c.text, full, reason: 'a fatha typed on the last letter of a full box is refused; the old stop deleted that letter');
      expect(c.selection, TextSelection.collapsed(offset: full.length));

      // CONTROL: the mechanism is the limit. One code point short, the same keystroke is taken.
      final String short = _letters(499);
      c.value = TextEditingValue(text: short, selection: TextSelection.collapsed(offset: short.length));
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(text: '$shortَ', selection: TextSelection.collapsed(offset: short.length + 1)));
      await tester.pump();
      expect(c.text, '$shortَ', reason: 'CONTROL: a fatha on the last letter of a box one short makes exactly 500 code points and is taken');
    });

    testWidgets('R3 a paste into the room left (3 of 500) is cut to it, at the caret, whole characters', (WidgetTester tester) async {
      await _open(tester);
      await tester.showKeyboard(_details);
      final TextEditingController c = _controller(tester);
      final String before = _letters(497);
      c.value = TextEditingValue(text: before, selection: const TextSelection.collapsed(offset: 5));
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(
        text: '${before.substring(0, 5)}سشصضطظعغفق${before.substring(5)}',
        selection: const TextSelection.collapsed(offset: 15),
      ));
      await tester.pump();
      expect(c.text, '${before.substring(0, 5)}سشص${before.substring(5)}', reason: 'the first three letters of the paste enter at the caret; the text after the caret is not cut');
      expect(c.text.runes.length, 500);
      expect(c.selection, const TextSelection.collapsed(offset: 8), reason: 'the caret follows the three letters');

      c.value = TextEditingValue(text: before, selection: const TextSelection.collapsed(offset: 5));
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(
        text: '${before.substring(0, 5)}${'بَ' * 5}${before.substring(5)}',
        selection: const TextSelection.collapsed(offset: 15),
      ));
      await tester.pump();
      expect(c.text, '${before.substring(0, 5)}بَ${before.substring(5)}', reason: 'room 3: one marked letter (2 code points) goes in; the next does not fit and is left out whole');
      expect(c.selection, const TextSelection.collapsed(offset: 7));
    });

    testWidgets('R4 THE COUNTER reads CODE POINTS, under the box and above the send button: «0 / 500», «بَ» ×100 is «200 / 500» (Flutter\'s own would read 100), 100 emoji «100 / 500»', (WidgetTester tester) async {
      await _open(tester);
      final Finder mine = find.byType(CodePointCounter);
      expect(mine, findsOneWidget);
      Text counter() => tester.widget<Text>(find.descendant(of: mine, matching: find.byType(Text)));
      expect(counter().data, '0 / 500');
      await tester.enterText(_details, 'بَ' * 100);
      await tester.pump();
      expect(counter().data, '200 / 500', reason: 'a letter with its fatha is two code points');
      await tester.enterText(_details, '😀' * 100);
      await tester.pump();
      expect(counter().data, '100 / 500', reason: 'an emoji is one code point (and two UTF-16 units)');
      await tester.enterText(_details, 'a' * 500);
      await tester.pump();
      expect(counter().data, '500 / 500');
      expect(counter().textDirection, TextDirection.ltr, reason: 'in a right-to-left column the counter would read «500 / 17» for 17 of 500');
      expect(find.descendant(of: find.byType(TextField), matching: find.byWidgetPredicate((Widget w) => w is Text && RegExp(r'^\d+/\d+$').hasMatch(w.data ?? ''))), findsNothing,
          reason: 'Flutter\'s own «N/500» is gone with its maxLength');

      final Rect text = tester.getRect(find.descendant(of: _details, matching: find.byType(EditableText)));
      final Rect at = tester.getRect(mine);
      expect(at.top, greaterThanOrEqualTo(text.bottom), reason: 'the counter is under the box\'s text');
      expect(at.bottom, lessThanOrEqualTo(tester.getTopLeft(find.text('إرسال البلاغ')).dy), reason: 'and above the send button, overlapping nothing');
    });

    testWidgets('R5 THE WHOLE WAY: 501 emoji typed into the sheet are on the wire as 500 emoji (the sheet over the real ReportsApi: what the box holds is what the report says; the old cut sent 250)', (WidgetTester tester) async {
      await _open(tester, filer: _api());
      await tester.tap(find.text(ReportReason.spam.label));
      await tester.pumpAndSettle();
      await tester.enterText(_details, '😀' * 501);
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(_sent.single.url.path, '/api/v1/reports');
      expect(_body()['details'], '😀' * 500);
    });

    testWidgets('R6 THE SHEET TRIMS what it hands over: 5 spaces and 495 emoji reach the filer as the 495 emoji (CONTROL: the trim is the sheet\'s own, before any cut)', (WidgetTester tester) async {
      final _Filer filer = await _open(tester) as _Filer;
      await tester.tap(find.text(ReportReason.spam.label));
      await tester.pumpAndSettle();
      await tester.enterText(_details, '     ${'😀' * 495}');
      await tester.pump();
      await tester.tap(find.text('إرسال البلاغ'));
      await tester.pumpAndSettle();
      expect(filer.details, <String>['😀' * 495]);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the cuts
  group('THE CUTS behind the box are in CODE POINTS: `details` to 500, `contentSummary` to 1000, between characters', () {
    for (final (String details, String sent, String what) in <(String, String, String)>[
      ('😀' * 500, '😀' * 500, '500 emoji (1000 UTF-16 units) are sent whole (the old cut sent 250)'),
      ('     ${'😀' * 501}', '😀' * 500, '5 spaces and 501 emoji: trimmed first, then cut to exactly 500 emoji'),
      ('😀' * 300, '😀' * 300, '300 emoji: all sent (the old cut sent 250: 50 of them gone)'),
      ('${'ب' * 499}😀', '${'ب' * 499}😀', '499 letters and an emoji (500 code points): all sent'),
      ('${'ب' * 499}بَ', 'ب' * 499, '499 letters and a letter with its fatha (501 code points): the character across the cut is left out whole, not split'),
      ('a' * 500, 'a' * 500, '500 ASCII: all sent'),
      ('  سعر وهمي  ', 'سعر وهمي', 'a short text is trimmed and sent as it is'),
    ]) {
      test('D1 O1 details: $what', () async {
        await _api().file(_report(details: details), reportedId: _account);
        expect(_body()['details'], sent);
      });

      test('D2 O1b details: $what', () async {
        await _api().fileByContent(const ContentRef(ContentRefKind.listing, _advert), reason: ReportReason.spam, details: details);
        expect(jsonDecode(_sent.single.body)['details'], sent);
      });
    }

    for (final (String summary, String sent, String what) in <(String, String, String)>[
      ('😀' * 1000, '😀' * 1000, '1000 emoji (2000 UTF-16 units) are sent whole (the old cut sent 500)'),
      ('😀' * 1001, '😀' * 1000, '1001 emoji are cut to 1000'),
      ('${'س' * 999}😀x', '${'س' * 999}😀', '999 letters, an emoji and a letter (1001 code points): cut to the first 1000'),
      ('${'س' * 999}سَ', 'س' * 999, '999 letters and a letter with its fatha (1001 code points): the character across the cut is left out whole'),
      ('عرض', 'عرض', 'a short summary is sent as it is'),
    ]) {
      test('D3 O1 contentSummary: $what', () async {
        await _api().file(_report(summary: summary), reportedId: _account);
        expect(_body()['contentSummary'], sent);
      });
    }
  });
}
