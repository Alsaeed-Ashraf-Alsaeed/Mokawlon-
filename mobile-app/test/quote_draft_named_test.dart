// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B1a (the owner, 4 Dec 2026: «1-a»), the offer's DRAFT: a box that holds what it cannot read keeps its TEXT in the draft beside the numbers, and
// comes back named, never empty. The number a named box saves is 0, so a draft that kept only numbers brought a text typed as «10.5» back as a blank box,
// and a blank total is a valid, priceless offer (the draft's own hole, H2).
//
// The draft is on the phone: no read, no write of the server's. Every send assertion is a COUNT (`onSend` called 0 times). The stored shapes are written by
// hand, never produced by the code under test. Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160052).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/ui/widgets/quotes/quote_draft.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _me = '+966552160052';
const String _project = '01a0c1d2-0000-7000-8000-00000000ee03';
const String _message = 'أنفذ العمل خلال شهر بجودة عالية';
const String _s1 = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _s2 = 'اكتب المبلغ بالأرقام فقط';
const String _s4 = 'اكتب مبلغًا من 1 إلى 100,000,000 ريال';

Finder _k(String key) => find.byKey(ValueKey<String>(key));

String _box(WidgetTester tester, String key) => tester.widget<TextField>(_k(key)).controller!.text;

Future<void> _paste(WidgetTester tester, String key, String text) async {
  await tester.ensureVisible(_k(key));
  await tester.enterText(_k(key), text);
  await tester.pump();
}

/// The draft is handed over [kQuoteDraftSaveAfter] after the last change.
Future<void> _wait(WidgetTester tester) => tester.pump(kQuoteDraftSaveAfter + const Duration(milliseconds: 100));

QuoteSheetValues _base({
  num total = 0,
  QuotePriceMode mode = QuotePriceMode.total,
  List<QuotePriceLine>? lines,
  List<ProposedStage>? stages,
  QuoteNamedTexts named = const QuoteNamedTexts(),
}) =>
    QuoteSheetValues(
      message: _message,
      total: total,
      mode: mode,
      lines: lines ?? <QuotePriceLine>[const QuotePriceLine(label: 'المصنعية', amount: 0), const QuotePriceLine(label: 'المواد', amount: 0)],
      startsOn: '2026-12-01',
      endsOn: '2026-12-31',
      stages: stages ?? <ProposedStage>[ProposedStage(id: 'p1', title: 'الأساسات', amount: 0, endsOn: '2026-12-15')],
      named: named,
    );

/// Opens the sheet on [initial], or on [draft] when given; every value handed to be kept lands in [kept], every send in [sent].
Future<({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept})> _open(
  WidgetTester tester, {
  QuoteSheetValues? initial,
  QuoteSheetValues? draft,
}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final List<QuoteSheetValues> sent = <QuoteSheetValues>[];
  final List<QuoteSheetValues?> kept = <QuoteSheetValues?>[];
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(
          body: Align(
            alignment: Alignment.bottomCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxHeight: 760),
              child: QuoteFormSheet(
                initial: initial ?? _base(),
                draft: draft,
                today: '2026-11-24',
                onSend: (QuoteSheetValues v) async => sent.add(v),
                onDraft: kept.add,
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
  return (sent: sent, kept: kept);
}

Future<void> _send(WidgetTester tester) async {
  await tester.tap(find.text('إرسال العرض'));
  await tester.pump();
}

/// A draft as the store keeps it, written by hand; [named] is the key under test (null: absent).
Map<String, dynamic> _stored({Object? named, bool withNamed = true}) => <String, dynamic>{
      'message': _message,
      'total': 0,
      'mode': 'total',
      'lines': <Map<String, dynamic>>[
        <String, dynamic>{'label': 'المصنعية', 'amount': 0},
        <String, dynamic>{'label': 'المواد', 'amount': 0},
      ],
      'startsOn': '2026-12-01',
      'endsOn': '2026-12-31',
      'stages': <Map<String, dynamic>>[
        <String, dynamic>{'id': 'p1', 'title': 'الأساسات', 'amount': 0, 'durationDays': 0, 'note': '', 'endsOn': '2026-12-15'},
      ],
      'warranty': '',
      if (withNamed) 'named': named,
    };

void main() {
  group('THE SHAPE: one key, `named`, only when something is named', () {
    test('a sheet that holds nothing named has no `named` key at all (so a sheet that is as it opened is as it was)', () {
      final QuoteSheetValues v = _base(total: 5000);
      expect(v.toJson().containsKey('named'), isFalse);
      expect(v.named.isEmpty, isTrue);
    });

    test('every text is written as typed: the total, the parts by index, the milestones by id', () {
      final QuoteSheetValues v = _base(named: const QuoteNamedTexts(total: '10.5', lines: <int, String>{1: 'abc'}, stages: <String, String>{'p1': '300,000,000'}));
      expect(v.toJson()['named'], <String, dynamic>{
        'total': '10.5',
        'lines': <String, String>{'1': 'abc'},
        'stages': <String, String>{'p1': '300,000,000'},
      });
    });

    test('it reads back: the same sheet, the same texts', () {
      final QuoteSheetValues v = _base(named: const QuoteNamedTexts(total: '10.5', lines: <int, String>{0: '4,5', 1: 'abc'}, stages: <String, String>{'p1': '4500.50'}));
      final QuoteSheetValues? back = QuoteSheetValues.fromJson(jsonDecode(jsonEncode(v.toJson())));
      expect(back, isNotNull);
      expect(back!.named.total, '10.5');
      expect(back.named.lines, <int, String>{0: '4,5', 1: 'abc'});
      expect(back.named.stages, <String, String>{'p1': '4500.50'});
      expect(jsonEncode(back.toJson()), jsonEncode(v.toJson()));
    });

    test('a draft from before this key (no `named`) is read as it always was, with nothing named', () {
      final QuoteSheetValues? v = QuoteSheetValues.fromJson(_stored(withNamed: false));
      expect(v, isNotNull);
      expect(v!.named.isEmpty, isTrue);
      expect(v.toJson().containsKey('named'), isFalse);
    });

    test('an empty `named` is fine, and a key this build does not know at the top of it is ignored', () {
      expect(QuoteSheetValues.fromJson(_stored(named: <String, dynamic>{}))!.named.isEmpty, isTrue);
      final QuoteSheetValues? v = QuoteSheetValues.fromJson(_stored(named: <String, dynamic>{'total': '10.5', 'future': 7}));
      expect(v!.named.total, '10.5');
    });

    test('V7 MALFORMED is no draft at all (the sheet is never half read): not a map, a value that is not text, a part key that is not an index in range, a milestone key that is not one of the draft\'s', () {
      final List<(String, Object?)> bad = <(String, Object?)>[
        ('a string', '10.5'),
        ('a list', <Object?>['10.5']),
        ('a number', 10.5),
        ('null', null),
        ('a total that is not text', <String, dynamic>{'total': 10.5}),
        ('a null total', <String, dynamic>{'total': null}),
        ('lines that is not a map', <String, dynamic>{'lines': <Object?>['10.5']}),
        ('a part value that is not text', <String, dynamic>{'lines': <String, dynamic>{'0': 5}}),
        ('a part key that is no index', <String, dynamic>{'lines': <String, dynamic>{'x': '10.5'}}),
        ('a negative part key', <String, dynamic>{'lines': <String, dynamic>{'-1': '10.5'}}),
        ('a part key with a zero in front', <String, dynamic>{'lines': <String, dynamic>{'01': '10.5'}}),
        ('a fractional part key', <String, dynamic>{'lines': <String, dynamic>{'1.5': '10.5'}}),
        ('a part key past the list (the draft has two parts)', <String, dynamic>{'lines': <String, dynamic>{'2': '10.5'}}),
        ('a huge part key', <String, dynamic>{'lines': <String, dynamic>{'99999999999999999999': '10.5'}}),
        ('stages that is not a map', <String, dynamic>{'stages': '10.5'}),
        ('a stage value that is not text', <String, dynamic>{'stages': <String, dynamic>{'p1': 5}}),
        ('a stage key that is none of the draft\'s', <String, dynamic>{'stages': <String, dynamic>{'p9': '10.5'}}),
      ];
      for (final (String what, Object? named) in bad) {
        expect(QuoteSheetValues.fromJson(_stored(named: named)), isNull, reason: what);
      }
    });

    test('CONTROL: the last part and the draft\'s own stage id are in range', () {
      final QuoteSheetValues? v = QuoteSheetValues.fromJson(_stored(named: <String, dynamic>{
        'lines': <String, dynamic>{'1': '10.5'},
        'stages': <String, dynamic>{'p1': '10.5'},
      }));
      expect(v, isNotNull);
      expect(v!.named.lines, <int, String>{1: '10.5'});
      expect(v.named.stages, <String, String>{'p1': '10.5'});
    });
  });

  group('THE SHEET saves a named box\'s text, and opens on it named', () {
    testWidgets('O20 a draft holding «10.5» in the total, in a part and in a stage opens NAMED, each sentence under its box, and a send is 0 sends, by count',
        (WidgetTester tester) async {
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) o = await _open(
        tester,
        draft: _base(named: const QuoteNamedTexts(total: '10.5', lines: <int, String>{1: '10.5'}, stages: <String, String>{'p1': '10.5'})),
      );
      expect(_box(tester, 'quote-total'), '10.5');
      expect(_box(tester, 'quote-line-amount-1'), '10.5');
      expect(_box(tester, 'stage-amount-0'), '10.5');
      expect(_k('quote-draft-restored'), findsOneWidget);
      // The rows are built twice in a sheet opened on a draft (the initial, then the draft): the part rows' ids go on from there, so the second part is «l4».
      for (final String id in <String>['total', 'line:l4', 'stage:p1']) {
        expect(_k('quote-amount-sentence-$id'), findsOneWidget, reason: id);
      }
      expect(find.text(_s1), findsWidgets);
      await _send(tester);
      expect(o.sent.length, 0, reason: 'a restore that came back empty would have sent a priceless offer');
    });

    testWidgets('A SAVED DRAFT, CLOSED AND REOPENED: the texts come back named, the numbers saved are 0 (a restore that ignored `named` could never send a number nobody wrote), and 0 sends',
        (WidgetTester tester) async {
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) first = await _open(tester);
      await _paste(tester, 'quote-total', '10.5');
      await _paste(tester, 'quote-line-amount-1', 'abc');
      await _paste(tester, 'stage-amount-0', '300000000');
      await _wait(tester);
      final QuoteSheetValues? saved = first.kept.last;
      expect(saved, isNotNull, reason: 'a sheet with only named texts differs from the one it opened as, so it is kept');
      expect(saved!.named.total, '10.5');
      expect(saved.named.lines, <int, String>{1: 'abc'});
      expect(saved.named.stages, <String, String>{'p1': '300,000,000'});
      expect(saved.total, 0);
      expect(saved.lines[1].amount, 0);
      expect(saved.stages.single.amount, 0);
      // As the phone keeps it: through JSON, and back.
      final QuoteSheetValues? stored = QuoteSheetValues.fromJson(jsonDecode(jsonEncode(saved.toJson())));
      expect(stored, isNotNull);
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) second = await _open(tester, draft: stored);
      expect(_box(tester, 'quote-total'), '10.5');
      expect(_box(tester, 'quote-line-amount-1'), 'abc');
      expect(_box(tester, 'stage-amount-0'), '300,000,000');
      expect(find.text(_s1), findsWidgets);
      expect(find.text(_s2), findsWidgets);
      expect(find.text(_s4), findsWidgets);
      await _send(tester);
      expect(second.sent.length, 0);
    });

    testWidgets('A DRAFT SAVED WHILE A BOX IS NAMED, THEN EDITED READABLE, saves the number and no text', (WidgetTester tester) async {
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) o = await _open(tester);
      await _paste(tester, 'quote-total', '10.5');
      await _wait(tester);
      expect(o.kept.last!.named.total, '10.5');
      await _paste(tester, 'quote-total', '10500');
      await _wait(tester);
      final QuoteSheetValues saved = o.kept.last!;
      expect(saved.total, 10500);
      expect(saved.named.isEmpty, isTrue);
      expect(saved.toJson().containsKey('named'), isFalse);
    });

    testWidgets('A NAMED TOTAL THAT «سعر بالبنود» HIDES is kept, and is there when the person switches back; while it is hidden the offer goes for the parts\' sum',
        (WidgetTester tester) async {
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) o = await _open(tester, initial: _base(lines: <QuotePriceLine>[
        const QuotePriceLine(label: 'المصنعية', amount: 10000),
        const QuotePriceLine(label: 'المواد', amount: 5000),
      ], stages: <ProposedStage>[]));
      await _paste(tester, 'quote-total', '10.5');
      await tester.ensureVisible(find.text('سعر بالبنود'));
      await tester.tap(find.text('سعر بالبنود'));
      await tester.pump();
      await _wait(tester);
      final QuoteSheetValues saved = o.kept.last!;
      expect(saved.mode, QuotePriceMode.parts);
      expect(saved.named.total, '10.5', reason: 'hidden, not forgotten');
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) again = await _open(tester, draft: QuoteSheetValues.fromJson(jsonDecode(jsonEncode(saved.toJson()))));
      expect(_k('quote-total'), findsNothing, reason: 'parts mode: the total is not a box');
      expect(again.sent.length, 0);
      await tester.ensureVisible(find.text('سعر إجمالي'));
      await tester.tap(find.text('سعر إجمالي'));
      await tester.pump();
      expect(_box(tester, 'quote-total'), '10.5', reason: 'back in «سعر إجمالي» the named total is there, named');
      expect(find.text(_s1), findsWidgets);
    });

    testWidgets('«تجاهل» sets the named texts aside with the rest of the draft: the boxes go back to the offer as it was', (WidgetTester tester) async {
      await _open(tester, draft: _base(named: const QuoteNamedTexts(total: '10.5', lines: <int, String>{1: 'abc'})));
      expect(_box(tester, 'quote-total'), '10.5');
      await tester.ensureVisible(_k('quote-draft-discard'));
      await tester.tap(_k('quote-draft-discard'));
      await tester.pump();
      expect(_box(tester, 'quote-total'), '');
      expect(_box(tester, 'quote-line-amount-1'), '');
      expect(find.text(_s1), findsNothing);
      expect(find.text(_s2), findsNothing);
    });

    testWidgets('CONTROL: a sheet as it opened keeps no draft (nothing named, nothing typed)', (WidgetTester tester) async {
      final ({List<QuoteSheetValues> sent, List<QuoteSheetValues?> kept}) o = await _open(tester);
      await _paste(tester, 'quote-total', '10.5');
      await _paste(tester, 'quote-total', '');
      await _wait(tester);
      expect(o.kept.last, isNull, reason: 'back to what it opened as: no draft');
    });
  });

  group('THE STORE reads a draft with `named`, and drops one whose `named` is broken', () {
    setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

    Future<void> keep(Map<String, dynamic> values) async {
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      await prefs.setString(
        quoteDraftKey(_me, _project),
        jsonEncode(<String, dynamic>{'savedAt': DateTime.now().toUtc().toIso8601String(), 'values': values}),
      );
    }

    test('written by the sheet\'s own values and read again: the texts are there', () async {
      await QuoteDrafts.write(
        account: _me,
        project: _project,
        values: _base(named: const QuoteNamedTexts(total: '10.5', stages: <String, String>{'p1': '4,5'})),
      );
      final QuoteSheetValues? read = await QuoteDrafts.read(account: _me, project: _project);
      expect(read, isNotNull);
      expect(read!.named.total, '10.5');
      expect(read.named.stages, <String, String>{'p1': '4,5'});
    });

    test('written by hand, with `named`: read', () async {
      await keep(_stored(named: <String, dynamic>{'lines': <String, dynamic>{'1': '10.5'}}));
      final QuoteSheetValues? read = await QuoteDrafts.read(account: _me, project: _project);
      expect(read!.named.lines, <int, String>{1: '10.5'});
    });

    test('V7 a hand-edited or downgraded `named` that cannot be read gives NO draft, and the broken one is forgotten', () async {
      await keep(_stored(named: <String, dynamic>{'lines': <String, dynamic>{'7': '10.5'}}));
      expect(await QuoteDrafts.read(account: _me, project: _project), isNull);
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.containsKey(quoteDraftKey(_me, _project)), isFalse);
    });

    test('a stored draft from before the key is read as before', () async {
      await keep(_stored(withNamed: false));
      final QuoteSheetValues? read = await QuoteDrafts.read(account: _me, project: _project);
      expect(read, isNotNull);
      expect(read!.named.isEmpty, isTrue);
    });
  });
}
