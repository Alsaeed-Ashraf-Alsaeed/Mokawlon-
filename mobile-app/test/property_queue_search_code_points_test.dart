// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PATHWALK ROUND 5, CP-UNITS-PROP (item 02): the property queue's SEARCH WORD counts CODE POINTS, as the server does.
// G13's `q` (`property-routes.ts:466`: `minLength: 1, maxLength: 60`, Ajv, which counts code points) was bounded by a text field's own `maxLength: 60` (what a reader sees as one letter) and
// then cut again by `cutText(t, 60)`, which counts UTF-16 units. So 60 emoji (120 units) typed into the box went out as 30, and a query of 60 marked letters passed the box and was cut to 30
// at the send. The box now stops at 60 CODE POINTS (`CodePointLimit`), so what is typed is what is asked, and the cut behind it (`cutTextToCodePoints`) is the same unit.
//
// EVERY LIMIT IS A LITERAL (the server's 60), never read from `PropertyQueueFilter.qMax`. The request is read as the existing tests of the queue read it: the real `PropertyQueueApi` over a
// recording HTTP client, `query` alone. The page is drawn in the Small_Phone's face (1080 x 2400 at 2.625), as its other tests draw it.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/property_queue_filter.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 70, 'name': 'النرجس', 'cityId': 7}],
};

const String _alphabet = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';

/// [n] code points of distinct-looking Arabic letters, so a letter that went missing from the end or the middle shows.
String _letters(int n) => String.fromCharCodes(<int>[for (int i = 0; i < n; i++) _alphabet.runes.elementAt(i % _alphabet.runes.length)]);

/// What the server was asked: each request's query, and the answer (an empty queue).
class _Server {
  final List<Map<String, String>> asked = <Map<String, String>>[];

  late final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      asked.add(req.url.queryParameters);
      return http.Response(jsonEncode(<String, dynamic>{'items': <Object>[], 'nextCursor': null, 'total': 0, 'totalCapped': false}), 200, headers: _json);
    }),
  );
  late final PropertyQueueApi api = PropertyQueueApi(client, PlacesApi(client));
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

final Finder _search = find.byKey(const ValueKey<String>('propertyQueueSearch'));

TextEditingController _controller(WidgetTester tester) => tester.widget<TextField>(_search).controller!;

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  Future<_Server> pump(WidgetTester tester) async {
    final _Server s = _Server();
    tester.view
      ..physicalSize = const Size(1080, 2400)
      ..devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(key: UniqueKey(), home: PropertyQueueApiPage(queue: s.api)),
    ));
    await _settle(tester);
    expect(_search, findsOneWidget);
    return s;
  }

  // ------------------------------------------------------------------------------------------------------------------------------ the box
  group('THE SEARCH BOX stops at 60 CODE POINTS', () {
    testWidgets('Q1 exactly 60 go in, of ASCII, letters with a fatha and emoji, and the rest is refused; the box has no limit of its own', (WidgetTester tester) async {
      await pump(tester);
      for (final (String typed, String kept, String what) in <(String, String, String)>[
        ('a' * 60, 'a' * 60, '60 ASCII: all taken'),
        ('a' * 61, 'a' * 60, '61 ASCII: the 61st is refused'),
        ('بَ' * 30, 'بَ' * 30, '30 letters with a fatha (60 code points): all taken'),
        ('بَ' * 31, 'بَ' * 30, '31 letters with a fatha (62 code points): the 31st letter is left out whole (a text field\'s own limit counted letters and took all 31, and the cut behind it dropped them again at the send)'),
        ('بَ' * 60, 'بَ' * 30, '60 letters with a fatha (120 code points): cut to 30 letters, what the server takes'),
        ('😀' * 60, '😀' * 60, '60 emoji (120 UTF-16 units): all taken'),
        ('😀' * 61, '😀' * 60, '61 emoji: the 61st is refused'),
      ]) {
        await tester.enterText(_search, '');
        await tester.enterText(_search, typed);
        await tester.pump();
        expect(_controller(tester).text, kept, reason: what);
      }
      expect(tester.widget<TextField>(_search).maxLength, isNull, reason: 'a text field\'s own limit counts what a reader sees as one letter, so it is gone');
    });

    testWidgets('Q2 a full box refuses a letter in the middle and a mark at the end; the last letter, the text and the caret stay', (WidgetTester tester) async {
      await pump(tester);
      await tester.showKeyboard(_search);
      final TextEditingController c = _controller(tester);
      final String full = _letters(60);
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
      final String short = _letters(59);
      c.value = TextEditingValue(text: short, selection: TextSelection.collapsed(offset: short.length));
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(text: '$shortَ', selection: TextSelection.collapsed(offset: short.length + 1)));
      await tester.pump();
      expect(c.text, '$shortَ', reason: 'CONTROL: a fatha on the last letter of a box one short makes exactly 60 code points and is taken');
    });

    testWidgets('Q3 a paste into the room left (3 of 60) is cut to it, at the caret, whole characters', (WidgetTester tester) async {
      await pump(tester);
      await tester.showKeyboard(_search);
      final TextEditingController c = _controller(tester);
      final String before = _letters(57);
      c.value = TextEditingValue(text: before, selection: const TextSelection.collapsed(offset: 5));
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(
        text: '${before.substring(0, 5)}سشصضطظعغفق${before.substring(5)}',
        selection: const TextSelection.collapsed(offset: 15),
      ));
      await tester.pump();
      expect(c.text, '${before.substring(0, 5)}سشص${before.substring(5)}', reason: 'the first three letters of the paste enter at the caret; the text after the caret is not cut');
      expect(c.text.runes.length, 60);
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

    testWidgets('Q4 THE WHOLE WAY: 61 emoji typed into the box are asked as 60, and 31 letters with a fatha as 30 (what the box holds is what the server is asked)', (WidgetTester tester) async {
      final _Server s = await pump(tester);
      for (final (String typed, String asked) in <(String, String)>[('😀' * 61, '😀' * 60), ('بَ' * 31, 'بَ' * 30)]) {
        await tester.enterText(_search, '');
        await tester.enterText(_search, typed);
        await tester.testTextInput.receiveAction(TextInputAction.search);
        await _settle(tester);
        expect(s.asked.last['q'], asked);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the cut
  group('THE CUT behind the box is in CODE POINTS: what is sent as `q` is at most 60 of them, between characters', () {
    for (final (String q, String sent, String what) in <(String, String, String)>[
      ('😀' * 60, '😀' * 60, '60 emoji (120 UTF-16 units) are sent whole (the old cut sent 30)'),
      ('😀' * 61, '😀' * 60, '61 emoji are cut to 60'),
      ('   ${'😀' * 61}   ', '😀' * 60, 'spaces round 61 emoji are trimmed first, then it is cut to 60'),
      ('بَ' * 31, 'بَ' * 30, '31 letters with a fatha (62 code points) are cut to 30 letters, never to a letter without its fatha'),
      ('${'a' * 59}بَ', 'a' * 59, '59 letters and a letter with its fatha (61 code points): the character across the cut is left out whole, not split'),
      ('${'a' * 58}بَ', '${'a' * 58}بَ', '58 letters and a letter with its fatha (60 code points): all sent'),
      ('a' * 60, 'a' * 60, '60 ASCII: all sent'),
      ('فيلا', 'فيلا', 'a short word is sent as it is'),
    ]) {
      test('C1 $what', () async {
        expect(PropertyQueueFilter(q: q).toQuery()['q'], sent);
        final _Server s = _Server();
        await s.api.search(PropertyQueueFilter(q: q));
        expect(s.asked.single['q'], sent, reason: 'and the request the client makes carries it');
      });
    }
  });
}
