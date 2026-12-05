// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROJECT FORM'S TWO BUDGET BOXES READ RIYALS WITH K1 (goods B20, 5 Dec 2026; DECISIONS R74, R81, R81a, R84, R86; PLAN-B20 v2.1). «الميزانية التقريبية» («من» and «إلى») used to drop a comma or a point at the key
// («10.5» was 105, «4,5» was 45), cut a TYPED «1,000,000,000» to 100,000,000 (nine characters) and publish it, and read a grouped «38,000» as 0 on the wire. Both boxes are now offrw's K1: `RiyalAmountFormatter`
// alone, no key limit, and ONE reader (`readBudgetBox`) at every door. A text the box cannot read is KEPT as typed and named LIVE, from the first held key, by ONE line in the budget frame («أقل ميزانية: » /
// «أعلى ميزانية: » + K1's sentence; over 100,000,000 the form's own «أكبر من المسموح» line), the same words the gate says at «التالي», never a second copy under the box; «التالي» still blocks; the backwards line
// stays at «التالي»; the draft keeps the TEXT; an edit opens on the stored number grouped, and on a stored fraction as its exact text.
// Driven as a seller drives it, through the REAL RequestFormPage on the phone's face (1080x2400 at 2.625), typed key by key, pasted whole, pasted over a selected price and composed by an IME. Every sentence and
// every number below is a LITERAL from the plan and the owner's rules, never the output of K1 or of the rules under test. Every send assertion is a COUNT (`published.length`), because «nothing was sent» is also
// true of a send that went out priceless.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _key = 'requestFormDraft|$_phone';

// The sentences, as the plan and the owner have them (never read back from the code under test).
const String _whole = 'اكتب المبلغ بالريال الكامل بلا كسور مثل 4500';
const String _digitsOnly = 'اكتب المبلغ بالأرقام فقط';
const String _minTooBig = 'أقل ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى';
const String _maxTooBig = 'أعلى ميزانية أكبر من المسموح — 100,000,000 ريال كحد أقصى';
const String _backwards = 'أقل ميزانية يجب أن تكون أصغر من أعلى ميزانية';

/// The red ground a marked frame draws.
const Color _redGround = Color(0xFFFDEDED);

String _draft({String min = '', String max = ''}) => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'bathroom',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': <String, dynamic>{
        'bathroomCount': 2,
        'propertyKind': 'شقة',
        'propertyStatus': 'مسكون حالياً',
        'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
        'materialsBy': 'على المقاول بالكامل',
      },
      'city': 'الرياض',
      'locationUrl': '',
      'budgetMin': min,
      'budgetMax': max,
      'services': kProjectTypes['bathroom']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': 'تجديد حمامين في شقة مسكونة بحي الملقا',
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

/// The publish succeeds, and is counted.
class _Users extends UsersCubit {
  final List<AskedService> published = <AskedService>[];
  final List<AskedService> saved = <AskedService>[];

  @override
  Future uploadAskedService(AskedService askedService, BuildContext context) async {
    published.add(askedService);
  }

  @override
  Future<bool> updateAskedServiceFromCubit(AskedService edited, BuildContext context) async {
    saved.add(edited);
    return true;
  }
}

/// One of the two boxes: its hint, its label in the frame's line, its own over-range line, and the key its text has in the draft.
class _Box {
  const _Box(this.name, this.hint, this.label, this.tooBig, this.draftKey, this.otherDraftKey, this.isMin);
  final String name, hint, label, tooBig, draftKey, otherDraftKey;
  final bool isMin;

  num bodyOf(AskedService s) => isMin ? s.budgetMin : s.budgetMax;
  num otherBodyOf(AskedService s) => isMin ? s.budgetMax : s.budgetMin;

  /// The frame's line for a text written two ways, and for one that is no number.
  String get named => '$label$_whole';
  String get notNumber => '$label$_digitsOnly';
}

const _Box _min = _Box('MIN «من»', 'من', 'أقل ميزانية: ', _minTooBig, 'budgetMin', 'budgetMax', true);
const _Box _max = _Box('MAX «إلى»', 'إلى', 'أعلى ميزانية: ', _maxTooBig, 'budgetMax', 'budgetMin', false);
const List<_Box> _boxes = <_Box>[_min, _max];

AskedService _project({num min = 750000, num max = 1500000}) => AskedService(
      customerName: 'سلطان',
      customerImageUrl: '',
      customerPhone: _phone,
      serviceDetails: 'تجديد حمامين في شقة مسكونة بحي الملقا',
      date: DateTime.now().toString(),
      location: 'الرياض',
      status: AskedServiceStatus.open,
      services: kProjectTypes['bathroom']!.trades.take(1).toList(),
      projectType: 'bathroom',
      contractScope: ProjectScope.supplyAndInstall.name,
      budgetMin: min,
      budgetMax: max,
      specs: <String, dynamic>{
        'bathroomCount': 2, 'propertyKind': 'شقة', 'propertyStatus': 'مسكون حالياً', 'accessRoad': 'شارع فرعي',
        'startWindow': 'خلال أسبوع',
      },
      apiId: 'p-1',
    );

/// A stored project whose box [b] holds the fraction 4500.5 and whose other box holds an ordinary number that stays no obstacle once [b] is retyped «4500»
/// (the min stays below the max, so «backwards» never muddies the row).
AskedService _fractionProject(_Box b) => b.isMin ? _project(min: 4500.5, max: 750000) : _project(min: 1000, max: 4500.5);
String _otherShown(_Box b) => b.isMin ? '750,000' : '1,000';
num _otherStored(_Box b) => b.isMin ? 750000 : 1000;

Finder _fieldFinder(_Box b) =>
    find.byWidgetPredicate((Widget w) => w is CustomField && w.hint == b.hint, description: 'the budget box «${b.hint}»');
Finder _boxFinder(_Box b) => find.descendant(of: _fieldFinder(b), matching: find.byType(TextField));

String _shown(WidgetTester tester, _Box b) => tester.widget<TextField>(_boxFinder(b)).controller!.text;

/// The text of the budget frame's one message, or null while the frame says nothing.
String? _line(WidgetTester tester) {
  final Finder f = find.byKey(const ValueKey<String>('request-error-budget'));
  return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
}

/// How many lines the budget frame draws (its message is its problems joined by a newline).
int _lineCount(WidgetTester tester) => _line(tester)?.split('\n').length ?? 0;

/// «ONE PLACE», asked while nobody has pressed «التالي»: the held line is drawn ONCE on the whole page (the frame's message) and inside neither budget box
/// (a `CustomField` can draw a copy through its `perText` and through its `counter` slot).
void _expectOnlyInTheFrame(WidgetTester tester, String line) {
  expect(find.textContaining(line), findsOneWidget, reason: 'the live line is drawn exactly once on the page: «$line»');
  for (final _Box box in _boxes) {
    expect(find.descendant(of: _fieldFinder(box), matching: find.textContaining(line)), findsNothing,
        reason: 'no copy of the live line inside the «${box.hint}» box');
  }
}

/// Whether the budget frame is drawn red (the marked ground behind the two boxes).
bool _red(WidgetTester tester) => find
    .ancestor(
      of: _fieldFinder(_min),
      matching: find.byWidgetPredicate(
          (Widget w) => w is Container && w.decoration is BoxDecoration && (w.decoration as BoxDecoration).color == _redGround),
    )
    .evaluate()
    .isNotEmpty;

bool _summary(WidgetTester tester) => find.byKey(const ValueKey<String>('request-problems')).evaluate().isNotEmpty;

/// The summary rows above the form, as their texts.
List<String> _rows(WidgetTester tester) => <String>[
      for (int i = 0; find.byKey(ValueKey<String>('request-problem-$i')).evaluate().isNotEmpty; i++)
        tester.widget<Text>(find.descendant(of: find.byKey(ValueKey<String>('request-problem-$i')), matching: find.byType(Text))).data!,
    ];

bool _hasFocus(WidgetTester tester, _Box b) =>
    tester.widget<EditableText>(find.descendant(of: _fieldFinder(b), matching: find.byType(EditableText))).focusNode.hasFocus;

Future<void> _focus(WidgetTester tester, _Box b) async {
  await tester.ensureVisible(_boxFinder(b));
  await tester.pump();
  await tester.showKeyboard(_boxFinder(b));
}

/// A key at a time, as a keyboard sends them: each one is the text so far plus the key, through the platform's own channel, so the field's formatters run on every key.
Future<void> _type(WidgetTester tester, _Box b, String keys) async {
  await _focus(tester, b);
  for (final int rune in keys.runes) {
    final String next = tester.widget<TextField>(_boxFinder(b)).controller!.text + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

/// A paste: the whole text arrives at once.
Future<void> _paste(WidgetTester tester, _Box b, String text) async {
  await tester.ensureVisible(_boxFinder(b));
  await tester.pump();
  await tester.enterText(_boxFinder(b), text);
  await tester.pump();
}

Future<void> _next(WidgetTester tester) async {
  await tester.tap(find.text('التالي'));
  await tester.pumpAndSettle();
}

bool _onStep(WidgetTester tester, int n) => find.textContaining('الخطوة $n من 6').evaluate().isNotEmpty;

/// What the draft the last step change wrote holds.
Future<Map<String, dynamic>> _savedDraft() async =>
    jsonDecode((await SharedPreferences.getInstance()).getString(_key)!) as Map<String, dynamic>;

/// One row of the table: what is typed, what the box then shows, what it is, and (for a readable one) the number the project carries.
enum _Kind { ok, named, notNumber, big }

class _Row {
  const _Row(this.typed, this.box, this.kind, [this.body = 0]);
  final String typed, box;
  final _Kind kind;
  final num body;
  bool get held => kind != _Kind.ok;

  String lineFor(_Box b) => switch (kind) {
        _Kind.named => b.named,
        _Kind.notNumber => b.notNumber,
        _Kind.big => b.tooBig,
        _Kind.ok => '',
      };
}

/// Every row of PLAN-B20 §2 for the project form, typed key by key (the box column is what the box holds after the last key).
const List<_Row> _rows20 = <_Row>[
  _Row('4,5', '4,5', _Kind.named),
  _Row('4٫5', '4.5', _Kind.named),
  _Row('10.5', '10.5', _Kind.named),
  _Row('10,000', '10,000', _Kind.ok, 10000),
  _Row('10.000', '10.000', _Kind.named),
  _Row('1.2.3', '1.2.3', _Kind.named),
  _Row('٤٥٠٠', '4,500', _Kind.ok, 4500),
  _Row('۴۵۰۰٫۵', '4,500.5', _Kind.named),
  _Row('.', '.', _Kind.named),
  _Row('4500.', '4,500.', _Kind.ok, 4500),
  _Row('.5', '.5', _Kind.named),
  _Row('000123', '000123', _Kind.ok, 123),
  _Row('0050', '0050', _Kind.ok, 50),
  _Row('100000001', '100,000,001', _Kind.big),
  _Row('100000000', '100,000,000', _Kind.ok, 100000000),
  _Row('1,000,000,000', '1,000,000,000', _Kind.big),
  _Row('100,000,000.50', '100,000,000.50', _Kind.named),
  _Row('1234567890', '1,234,567,890', _Kind.big),
  _Row('abc', 'abc', _Kind.notNumber),
  _Row('0', '0', _Kind.ok, 0),
  _Row('4500 ريال', '4,500 ريال', _Kind.ok, 4500),
];

void main() {
  late String? wasPhone;
  setUp(() {
    wasPhone = userPhone;
    userPhone = _phone;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  Future<void> pumpForm(WidgetTester tester, _Users users, {AskedService? existing}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: RequestFormPage(cubit: users, user: user, existing: existing),
        ),
      ),
    ));
    await tester.pumpAndSettle();
  }

  Future<void> toStep(WidgetTester tester, int target) async {
    for (int step = 1; step < target; step++) {
      await _next(tester);
      expect(_onStep(tester, step + 1), isTrue, reason: 'step ${step + 1} not reached: the fixture draft is not a whole project');
    }
  }

  /// The form at the budget step (the fifth), over a draft whose budgets are [min] and [max] (empty by default), the publish counted.
  Future<_Users> openAtBudget(WidgetTester tester, {String min = '', String max = ''}) async {
    SharedPreferences.setMockInitialValues(<String, Object>{_key: _draft(min: min, max: max)});
    final _Users users = _Users();
    await pumpForm(tester, users);
    await toStep(tester, 5);
    expect(_boxFinder(_min), findsOneWidget, reason: 'the «من» box is not on the fifth step, or nothing below proves anything');
    expect(_boxFinder(_max), findsOneWidget, reason: 'the «إلى» box is not on the fifth step');
    return users;
  }

  /// «أنشر طلبك» on step 6, and what was published.
  Future<AskedService?> publish(WidgetTester tester, _Users users) async {
    await tester.tap(find.text('أنشر طلبك'));
    await tester.pumpAndSettle();
    return users.published.isEmpty ? null : users.published.single;
  }

  // ------------------------------------------------------------------ G1: every row, typed key by key, in both boxes

  for (final _Box b in _boxes) {
    for (final _Row r in _rows20) {
      testWidgets('G1 ${b.name}: «${r.typed}» typed key by key ${r.held ? 'is KEPT as «${r.box}» and named: «التالي» stays on the step' : 'shows «${r.box}», says nothing and goes on carrying ${r.body}'}', (WidgetTester tester) async {
        final _Users users = await openAtBudget(tester);
        expect(_line(tester), isNull, reason: 'CONTROL: the empty box says nothing');
        expect(_red(tester), isFalse);
        await _type(tester, b, r.typed);
        expect(_shown(tester, b), r.box, reason: 'the box');
        // BEFORE «التالي»: the held line is live, in the frame, once.
        if (r.held) {
          expect(_line(tester), r.lineFor(b), reason: 'the labelled line is on screen from the key that made the box held');
          expect(_lineCount(tester), 1);
          _expectOnlyInTheFrame(tester, r.lineFor(b));
          expect(_summary(tester), isFalse, reason: 'nobody pressed «التالي»: the summary above the form is empty');
          expect(_red(tester), isTrue, reason: 'the frame is red');
        } else {
          expect(_line(tester), isNull, reason: 'a readable box says nothing');
          expect(_red(tester), isFalse);
        }
        await _next(tester);
        if (r.held) {
          expect(_onStep(tester, 5), isTrue, reason: 'a held box does not go on');
          expect(_line(tester), r.lineFor(b), reason: 'the frame still says the SAME single line after «التالي»');
          expect(_lineCount(tester), 1);
          expect(_rows(tester), <String>['الخطوة 5 · ${r.lineFor(b)}'], reason: 'the summary gains exactly one row, the same words');
          expect(_hasFocus(tester, b), isTrue, reason: 'the cursor is in the held box');
          expect(_hasFocus(tester, b.isMin ? _max : _min), isFalse);
          expect(users.published.length, 0);
          // Gone on the fix: «4500» replaces the text, the line and the summary go, and «التالي» goes on.
          await _paste(tester, b, '4500');
          expect(_shown(tester, b), '4,500');
          expect(_line(tester), isNull, reason: 'the line goes with the fix');
          expect(_summary(tester), isFalse);
          expect(_red(tester), isFalse);
          await _next(tester);
          expect(_onStep(tester, 6), isTrue, reason: 'the mended box goes on');
          expect((await _savedDraft())[b.draftKey], '4,500');
          expect((await publish(tester, users))!.let(b.bodyOf), 4500);
        } else {
          expect(_onStep(tester, 6), isTrue);
          final Map<String, dynamic> saved = await _savedDraft();
          expect(saved[b.draftKey], r.box, reason: 'the draft the step wrote keeps the TEXT as the box shows it');
          expect(saved[b.otherDraftKey], '', reason: 'the other box was never touched');
          final AskedService? sent = await publish(tester, users);
          expect(users.published.length, 1);
          expect(b.bodyOf(sent!), r.body, reason: 'the project handed to the cubit carries the NUMBER');
          expect(b.otherBodyOf(sent), 0, reason: 'the other box was never touched');
        }
        expect(tester.takeException(), isNull);
      });
    }
  }

  // ------------------------------------------------------------------ G1b: LIVE, ONE PLACE (R84 / P2)

  group('G1b LIVE, ONE PLACE', () {
    for (final _Box b in _boxes) {
      testWidgets('${b.name}: «4,5» typed by hand: the line is on screen after «4,» and after «4,5», and no summary exists (nobody pressed «التالي»)', (WidgetTester tester) async {
        await openAtBudget(tester);
        await _type(tester, b, '4,');
        expect(_line(tester), b.named, reason: 'a comma with nothing after it is a mark');
        expect(_summary(tester), isFalse);
        await _type(tester, b, '5');
        expect(_shown(tester, b), '4,5');
        expect(_line(tester), b.named);
        expect(_lineCount(tester), 1);
        _expectOnlyInTheFrame(tester, b.named);
        expect(_summary(tester), isFalse);
      });

      testWidgets('${b.name}: «100000001» typed key by key: no line through «10,000,000», the over-range line at the ninth digit, and gone when the ninth digit is taken back', (WidgetTester tester) async {
        await openAtBudget(tester);
        await _type(tester, b, '10000000');
        expect(_shown(tester, b), '10,000,000');
        expect(_line(tester), isNull, reason: 'eight digits are within the ceiling');
        await _type(tester, b, '1');
        expect(_shown(tester, b), '100,000,001');
        expect(_line(tester), b.tooBig);
        _expectOnlyInTheFrame(tester, b.tooBig);
        await _paste(tester, b, '10000000');
        expect(_line(tester), isNull, reason: 'the line goes with the key that mends it');
      });

      testWidgets('${b.name}: «4,500» typed by hand shows the line for the keys in between and clears at the last (the accepted flicker, pinned so nobody changes it silently)', (WidgetTester tester) async {
        await openAtBudget(tester);
        await _focus(tester, b);
        final List<String?> seen = <String?>[];
        for (final String key in <String>['4', ',', '5', '0', '0']) {
          await _type(tester, b, key);
          seen.add(_line(tester));
        }
        expect(_shown(tester, b), '4,500');
        expect(seen, <String?>[null, b.named, b.named, b.named, null], reason: '«4», «4,», «4,5», «4,50», «4,500»');
      });

      testWidgets('${b.name}: after «التالي» the frame holds ONE line and the words appear in exactly two places: the frame and the summary row, never under the box', (WidgetTester tester) async {
        await openAtBudget(tester);
        await _type(tester, b, '4,5');
        await _next(tester);
        expect(_line(tester)!.split('\n'), <String>[b.named], reason: 'one entry, not the held line twice');
        expect(find.textContaining(b.named), findsNWidgets(2), reason: 'the frame and the summary row, no more');
        expect(find.descendant(of: _fieldFinder(_min), matching: find.textContaining(b.named)), findsNothing, reason: 'never under the min box');
        expect(find.descendant(of: _fieldFinder(_max), matching: find.textContaining(b.named)), findsNothing, reason: 'never under the max box');
        expect(find.descendant(of: _fieldFinder(b), matching: find.byType(Text)).evaluate().where((Element e) => (e.widget as Text).data == b.named), isEmpty);
      });

      testWidgets('${b.name}: a line shown after «التالي» is gone on the fix: the frame, the summary and the red go', (WidgetTester tester) async {
        await openAtBudget(tester);
        await _type(tester, b, '4,5');
        await _next(tester);
        expect(_line(tester), b.named);
        await _paste(tester, b, '');
        await _type(tester, b, '4500');
        expect(_line(tester), isNull);
        expect(_summary(tester), isFalse);
        expect(_red(tester), isFalse);
      });

      testWidgets('${b.name}: THE SAME WORDS AS THE GATE: the line read before «التالي» and the line after it are one literal, for «4,5», «abc» and «100000001»', (WidgetTester tester) async {
        for (final (String text, String line) in <(String, String)>[('4,5', b.named), ('abc', b.notNumber), ('100000001', b.tooBig)]) {
          await tester.pumpWidget(const SizedBox.shrink());
          await openAtBudget(tester);
          await _type(tester, b, text);
          expect(_line(tester), line, reason: 'live, «$text»');
          _expectOnlyInTheFrame(tester, line);
          await _next(tester);
          expect(_line(tester), line, reason: 'at «التالي», «$text»');
          expect(_rows(tester), <String>['الخطوة 5 · $line']);
        }
      });

      testWidgets('${b.name}: with a live line on screen «التالي» does not move, and a COUNT of 0 sends left the phone', (WidgetTester tester) async {
        final _Users users = await openAtBudget(tester);
        await _type(tester, b, '10.5');
        expect(_line(tester), b.named);
        await _next(tester);
        expect(_onStep(tester, 5), isTrue);
        await _next(tester);
        expect(_onStep(tester, 5), isTrue, reason: 'pressed twice, still the same step');
        expect(users.published.length, 0);
        expect(users.saved.length, 0);
      });

      testWidgets('${b.name}: the boxes do not move when the line appears (the line goes under the row, the field is not pushed under the finger)', (WidgetTester tester) async {
        await openAtBudget(tester);
        await tester.ensureVisible(_boxFinder(_min));
        await tester.pumpAndSettle();
        final Offset minBefore = tester.getTopLeft(_boxFinder(_min)), maxBefore = tester.getTopLeft(_boxFinder(_max));
        await _type(tester, b, '10.5');
        expect(_line(tester), b.named, reason: 'CONTROL: the line is there');
        expect(tester.getTopLeft(_boxFinder(_min)), minBefore);
        expect(tester.getTopLeft(_boxFinder(_max)), maxBefore);
      });
    }

    testWidgets('THE BACKWARDS LINE STAYS AT «التالي»: «500,000» then «300,000» says nothing live, exactly the one backwards line after «التالي», and goes when the max is mended', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _min, '500000');
      await _type(tester, _max, '300000');
      expect(_shown(tester, _min), '500,000');
      expect(_shown(tester, _max), '300,000');
      expect(_line(tester), isNull, reason: 'live it would flicker while the second box is typed');
      expect(_red(tester), isFalse);
      await _next(tester);
      expect(_onStep(tester, 5), isTrue);
      expect(_line(tester)!.split('\n'), <String>[_backwards]);
      expect(_rows(tester), <String>['الخطوة 5 · $_backwards']);
      await _paste(tester, _max, '600000');
      expect(_line(tester), isNull);
      expect(_summary(tester), isFalse);
    });

    testWidgets('a held min beside a readable max is the min\'s line alone, never backwards; a held max beside a readable min likewise', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _min, '4,5');
      await _type(tester, _max, '300000');
      expect(_line(tester)!.split('\n'), <String>[_min.named]);
      await _next(tester);
      expect(_line(tester)!.split('\n'), <String>[_min.named], reason: 'min 4,5 would be 45 in the old reading, below the max: backwards never fires on a held text');
      await _paste(tester, _min, '500000');
      await _paste(tester, _max, 'abc');
      expect(_line(tester)!.split('\n'), <String>[_max.notNumber], reason: '500,000 against a max that is no number: not backwards');
      await _paste(tester, _max, '10.000');
      await _next(tester);
      expect(_line(tester)!.split('\n'), <String>[_max.named], reason: '«10.000» is ten for goods\' reader: 500,000 against it is held and named, never backwards');
      expect(_rows(tester), <String>['الخطوة 5 · ${_max.named}']);
    });

    for (final _Box b in _boxes) {
      testWidgets('${b.name}: AN EDIT THAT OPENS ON 4500.5: the line is on screen on ARRIVAL at step 5 (no key, no «التالي»), and «التالي» blocks', (WidgetTester tester) async {
        SharedPreferences.setMockInitialValues(<String, Object>{});
        final _Users users = _Users();
        await pumpForm(tester, users, existing: _fractionProject(b));
        await toStep(tester, 5);
        expect(_shown(tester, b), '4500.5');
        expect(_shown(tester, b.isMin ? _max : _min), _otherShown(b));
        expect(_line(tester), b.named, reason: 'live from the first frame of the step');
        _expectOnlyInTheFrame(tester, b.named);
        expect(_summary(tester), isFalse);
        await _next(tester);
        expect(_onStep(tester, 5), isTrue);
        expect(users.saved.length, 0);
      });
    }
  });

  // ------------------------------------------------------------------ G2: pasted whole into an empty box

  for (final _Box b in _boxes) {
    testWidgets('G2 ${b.name}: PASTED whole into an empty box: «4,5», «٤,٥», «10.5» and «10.000» are kept and named; «1,000,000,000» is kept and over the ceiling (the old cut to nine was the silent ÷10); «12,500,000» is read', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      for (final (String pasted, String shown, String? line) in <(String, String, String?)>[
        ('4,5', '4,5', b.named),
        ('٤,٥', '4,5', b.named),
        ('10.5', '10.5', b.named),
        ('10.000', '10.000', b.named),
        ('1,000,000,000', '1,000,000,000', b.tooBig),
        ('12,500,000', '12,500,000', null),
        ('1234567890123456789012345', '1,234,567,890,123,456,789,012,345', b.tooBig),
        ('ريال', 'ريال', b.notNumber),
      ]) {
        await _paste(tester, b, '');
        await _paste(tester, b, pasted);
        expect(_shown(tester, b), shown, reason: 'pasted «$pasted»');
        expect(_line(tester), line, reason: 'pasted «$pasted»: the live line');
      }
      await _paste(tester, b, '');
      await _paste(tester, b, '12,500,000');
      await _next(tester);
      expect(_onStep(tester, 6), isTrue);
      expect(b.bodyOf((await publish(tester, users))!), 12500000, reason: 'the pasted 12,500,000 is the budget, not a tenth of it');
      expect(tester.takeException(), isNull);
    });

    testWidgets('G2 ${b.name}: a paste of a hundred thousand digits throws nothing, is kept, and is over the ceiling', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _paste(tester, b, '1' * 100000);
      expect(_shown(tester, b).length, 133333, reason: '100000 digits and 33333 commas: kept, grouped, never turned into a number');
      expect(_line(tester), b.tooBig);
      expect(tester.takeException(), isNull);
    });
  }

  // ------------------------------------------------------------------ G3: a paste over a price the box wrote

  group('G3 PASTE OVER A PRICE the box wrote (the H1/H2 class of offrw\'s LESSONS): through Flutter\'s own select-all and toolbar paste', () {
    void clipboard(WidgetTester tester, String text) {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
        if (call.method == 'Clipboard.getData') return <String, dynamic>{'text': text};
        if (call.method == 'Clipboard.hasStrings') return <String, dynamic>{'value': true};
        return null;
      });
    }

    EditableTextState editable(WidgetTester tester, _Box b) =>
        tester.state<EditableTextState>(find.descendant(of: _fieldFinder(b), matching: find.byType(EditableText)));

    /// The field focused (a tap), the controller's selection set to [from]..[to], then the keyboard hands over [text]: a key or a paste over that selection.
    Future<void> handOver(WidgetTester tester, _Box b, int from, int to, String text) async {
      await tester.ensureVisible(_boxFinder(b));
      await tester.tap(_boxFinder(b));
      await tester.pump();
      tester.widget<TextField>(_boxFinder(b)).controller!.selection = TextSelection(baseOffset: from, extentOffset: to);
      await tester.pump();
      tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length)));
      await tester.pump();
    }

    const List<(String, String, String, String)> rows = <(String, String, String, String)>[
      ('4500', '4,500', '4,5', '4,5'),
      ('4500', '4,500', '4,50', '4,50'),
      ('4500', '4,500', '٤,٥', '4,5'),
      ('1000', '1,000', '1,0000', '1,0000'),
    ];

    for (final _Box b in _boxes) {
      testWidgets('${b.name}: select all and paste «4,5», «4,50», «٤,٥» over «4,500» and «1,0000» over «1,000»: each is kept as pasted, named, and 0 sends left the phone', (WidgetTester tester) async {
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
        for (final (String typed, String shown, String pasted, String kept) in rows) {
          await tester.pumpWidget(const SizedBox.shrink());
          clipboard(tester, pasted);
          final _Users users = await openAtBudget(tester);
          await _type(tester, b, typed);
          expect(_shown(tester, b), shown, reason: 'CONTROL: the box wrote the price');
          expect(_line(tester), isNull);
          await tester.tap(_boxFinder(b));
          await tester.pump();
          final EditableTextState state = editable(tester, b);
          state.selectAll(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(tester.widget<TextField>(_boxFinder(b)).controller!.selection, TextSelection(baseOffset: 0, extentOffset: shown.length),
              reason: 'CONTROL: the whole price is REALLY selected, as the toolbar leaves it');
          await state.pasteText(SelectionChangedCause.toolbar);
          await tester.pump();
          expect(_shown(tester, b), kept, reason: '«$pasted» pasted over the selected «$shown»');
          expect(_line(tester), b.named, reason: '«$pasted» over the selected «$shown» is named');
          await _next(tester);
          expect(_onStep(tester, 5), isTrue, reason: '«$pasted» over «$shown»: the step stays');
          expect(users.published.length, 0, reason: '«$pasted» over «$shown»: nothing sent');
        }
      });

      testWidgets('${b.name}: CONTROLS the selection must not break: «500» of «4,500» selected and «5» typed is «45»; «38000» pasted over the whole price is «38,000»; «50» of «4,500» selected and «7» typed is «4,700»', (WidgetTester tester) async {
        await openAtBudget(tester);
        await _type(tester, b, '4500');
        await handOver(tester, b, 2, 5, '4,5');
        expect(_shown(tester, b), '45', reason: 'a digits-only edit at one place');
        expect(_line(tester), isNull);
        await _paste(tester, b, '');
        await _type(tester, b, '4500');
        await handOver(tester, b, 0, 5, '38000');
        expect(_shown(tester, b), '38,000', reason: 'a paste that reads cleanly over a price is written canonical');
        expect(_line(tester), isNull);
        await _paste(tester, b, '');
        await _type(tester, b, '4500');
        await handOver(tester, b, 2, 4, '4,700');
        expect(_shown(tester, b), '4,700');
        expect(_line(tester), isNull);
      });

      testWidgets('${b.name}: G4 an IME that RE-WRITES a composing «4,500» as «4,5» is kept and named; digits typed while the keyboard composes them are written as before', (WidgetTester tester) async {
        final _Users users = await openAtBudget(tester);
        await tester.ensureVisible(_boxFinder(b));
        await tester.tap(_boxFinder(b));
        await tester.pump();
        tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,500', selection: TextSelection.collapsed(offset: 5), composing: TextRange(start: 0, end: 5)));
        await tester.pump();
        expect(_shown(tester, b), '4,500');
        expect(tester.widget<TextField>(_boxFinder(b)).controller!.value.composing, const TextRange(start: 0, end: 5), reason: 'CONTROL: the field really holds the composing range the keyboard sent');
        tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3), composing: TextRange(start: 0, end: 3)));
        await tester.pump();
        expect(_shown(tester, b), '4,5', reason: 'kept as the keyboard handed it, never turned into 45');
        expect(_line(tester), b.named);
        await _next(tester);
        expect(_onStep(tester, 5), isTrue);
        expect(users.published.length, 0);
        await _paste(tester, b, '');
        await tester.tap(_boxFinder(b));
        await tester.pump();
        for (final String text in <String>['4', '45', '450', '4500']) {
          tester.testTextInput.updateEditingValue(TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length), composing: TextRange(start: 0, end: text.length)));
          await tester.pump();
        }
        expect(_shown(tester, b), '4,500', reason: 'typing digits while they are composed is written as before');
        expect(_line(tester), isNull);
      });
    }
  });

  // ------------------------------------------------------------------ G5: the draft keeps the TEXT

  group('G5 THE DRAFT keeps the TEXT', () {
    testWidgets('«4,5» typed in min then «السابق»: the draft holds the TEXT «4,5» (not 0, not «45»); reopened over it the box shows «4,5», the line is on screen on arrival, «التالي» blocks and 0 sends left', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _min, '4,5');
      await tester.tap(find.text('السابق'));
      await tester.pumpAndSettle();
      final Map<String, dynamic> saved = await _savedDraft();
      expect(saved['budgetMin'], '4,5', reason: 'the TEXT, never a re-read number');
      expect(saved['budgetMax'], '');
      await tester.pumpWidget(const SizedBox.shrink());
      SharedPreferences.setMockInitialValues(<String, Object>{_key: jsonEncode(saved)});
      final _Users users = _Users();
      await pumpForm(tester, users);
      await toStep(tester, 5);
      expect(_shown(tester, _min), '4,5');
      expect(_line(tester), _min.named, reason: 'live from the first frame of step 5');
      expect(_summary(tester), isFalse);
      await _next(tester);
      expect(_onStep(tester, 5), isTrue);
      expect(users.published.length, 0);
    });

    for (final _Box b in _boxes) {
      testWidgets('${b.name}: an OLD draft «38000» reopens «38,000» and publishes 38000; a grouped «38,000» reads 38000, never 0', (WidgetTester tester) async {
        for (final String saved in <String>['38000', '38,000']) {
          await tester.pumpWidget(const SizedBox.shrink());
          final _Users users = await openAtBudget(tester, min: b.isMin ? saved : '', max: b.isMin ? '' : saved);
          expect(_shown(tester, b), '38,000', reason: 'draft «$saved»');
          expect(_shown(tester, b.isMin ? _max : _min), '', reason: 'the other box was saved empty');
          expect(_line(tester), isNull);
          await _next(tester);
          expect(_onStep(tester, 6), isTrue);
          final AskedService sent = (await publish(tester, users))!;
          expect(users.published.length, 1);
          expect(b.bodyOf(sent), 38000, reason: 'draft «$saved» is 38000');
          expect(b.otherBodyOf(sent), 0, reason: 'the other box was empty');
        }
      });
    }

    testWidgets('a forged draft «10.5» is held (named) on arrival, and a draft «4500 ريال» is kept as it was saved and reads 4500', (WidgetTester tester) async {
      await openAtBudget(tester, min: '10.5');
      expect(_shown(tester, _min), '10.5');
      expect(_line(tester), _min.named);
      await tester.pumpWidget(const SizedBox.shrink());
      final _Users users = await openAtBudget(tester, min: '4500 ريال');
      expect(_shown(tester, _min), '4500 ريال', reason: 'a text that is not plain digits comes back exactly as saved');
      expect(_line(tester), isNull);
      await _next(tester);
      expect(_min.bodyOf((await publish(tester, users))!), 4500);
    });

    testWidgets('closing the form with a held text saves the TEXT (the page\'s dispose), and a restored «0050» stays «0050»', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _max, '10.5');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect((await _savedDraft())['budgetMax'], '10.5');
      await openAtBudget(tester, min: '0050');
      expect(_shown(tester, _min), '0050');
    });
  });

  // ------------------------------------------------------------------ G6: the edit opens on the stored number

  group('G6 THE EDIT opens on the stored number', () {
    testWidgets('750000 and 1500000 open «750,000» and «1,500,000», and the save sends 750000 and 1500000 unchanged', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final _Users users = _Users();
      await pumpForm(tester, users, existing: _project());
      await toStep(tester, 5);
      expect(_shown(tester, _min), '750,000');
      expect(_shown(tester, _max), '1,500,000');
      expect(_line(tester), isNull);
      await _next(tester);
      await tester.tap(find.text('حفظ التعديلات'));
      await tester.pumpAndSettle();
      expect(users.saved.length, 1);
      expect(users.saved.single.budgetMin, 750000);
      expect(users.saved.single.budgetMax, 1500000);
    });

    testWidgets('100000000 opens «100,000,000» and is readable; 0 and 0 open empty and say nothing', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{});
      final _Users users = _Users();
      await pumpForm(tester, users, existing: _project(min: 100000000, max: 0));
      await toStep(tester, 5);
      expect(_shown(tester, _min), '100,000,000');
      expect(_shown(tester, _max), '');
      expect(_line(tester), isNull);
      await _next(tester);
      expect(_onStep(tester, 6), isTrue);
      await tester.tap(find.text('حفظ التعديلات'));
      await tester.pumpAndSettle();
      expect(users.saved.single.budgetMin, 100000000);
      expect(users.saved.single.budgetMax, 0);
    });

    for (final _Box b in _boxes) {
      testWidgets('${b.name}: 4500.5 opens as its exact text «4500.5», named on arrival, the save is refused (0 saves), and once retyped «4500» the save sends 4500 (the unrelated-edit row toInt() used to resend silently)', (WidgetTester tester) async {
        SharedPreferences.setMockInitialValues(<String, Object>{});
        final _Users users = _Users();
        final _Box other = b.isMin ? _max : _min;
        await pumpForm(tester, users, existing: _fractionProject(b));
        await toStep(tester, 5);
        expect(_shown(tester, b), '4500.5');
        expect(_shown(tester, other), _otherShown(b));
        expect(_line(tester), b.named);
        await _next(tester);
        expect(_onStep(tester, 5), isTrue);
        expect(users.saved.length, 0);
        await _paste(tester, b, '');
        await _type(tester, b, '4500');
        expect(_line(tester), isNull);
        await _next(tester);
        expect(_onStep(tester, 6), isTrue);
        await tester.tap(find.text('حفظ التعديلات'));
        await tester.pumpAndSettle();
        expect(users.saved.length, 1);
        expect(b.bodyOf(users.saved.single), 4500);
        expect(b.otherBodyOf(users.saved.single), _otherStored(b));
      });
    }
  });

  // ------------------------------------------------------------------ G7: the frame and the summary

  group('G7 THE FRAME AND THE SUMMARY', () {
    testWidgets('both boxes held with different sentences: two lines in the frame, min first; after «التالي» two summary rows, and a tap on row 2 focuses the MAX', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _type(tester, _min, '4,5');
      await _type(tester, _max, 'abc');
      expect(_line(tester)!.split('\n'), <String>[_min.named, _max.notNumber]);
      expect(_summary(tester), isFalse);
      await _next(tester);
      expect(_line(tester)!.split('\n'), <String>[_min.named, _max.notNumber], reason: 'after «التالي» still two lines, not four');
      expect(_rows(tester), <String>['الخطوة 5 · ${_min.named}', 'الخطوة 5 · ${_max.notNumber}']);
      expect(_hasFocus(tester, _min), isTrue);
      await tester.tap(find.byKey(const ValueKey<String>('request-problem-1')));
      await tester.pumpAndSettle();
      expect(_hasFocus(tester, _max), isTrue, reason: 'row 2 is the max box');
      expect(_hasFocus(tester, _min), isFalse);
      expect(users.published.length, 0);
    });

    testWidgets('both boxes held with the SAME K1 sentence: two lines that differ by their label, never the same line twice', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _min, '4,5');
      await _type(tester, _max, '10.5');
      expect(_line(tester)!.split('\n'), <String>[
        'أقل ميزانية: اكتب المبلغ بالريال الكامل بلا كسور مثل 4500',
        'أعلى ميزانية: اكتب المبلغ بالريال الكامل بلا كسور مثل 4500',
      ]);
      await _next(tester);
      expect(_rows(tester).length, 2);
      expect(_lineCount(tester), 2);
    });

    testWidgets('both boxes over the ceiling say each its own line (one «أقل», one «أعلى»)', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _min, '100000001');
      await _type(tester, _max, '200000000');
      expect(_line(tester)!.split('\n'), <String>[_minTooBig, _maxTooBig]);
    });

    testWidgets('«500,000» then «300,000» is exactly the backwards line (the grouped texts the old num.tryParse read as 0 and 0); equal «300,000» and «300,000» are fine', (WidgetTester tester) async {
      final _Users users = await openAtBudget(tester);
      await _type(tester, _min, '500000');
      await _type(tester, _max, '300000');
      await _next(tester);
      expect(_rows(tester), <String>['الخطوة 5 · $_backwards']);
      expect(_hasFocus(tester, _min), isTrue, reason: 'the backwards line is the minimum box\'s');
      await _paste(tester, _max, '300000');
      expect(_shown(tester, _min), '500,000');
      expect(_shown(tester, _max), '300,000');
      await _paste(tester, _min, '300000');
      expect(_line(tester), isNull, reason: 'equal is not backwards');
      await _next(tester);
      expect(_onStep(tester, 6), isTrue);
      final AskedService sent = (await publish(tester, users))!;
      expect(sent.budgetMin, 300000);
      expect(sent.budgetMax, 300000);
    });
  });

  // ------------------------------------------------------------------ G8: controls the change must not move

  group('G8 CONTROLS the change must not move', () {
    testWidgets('no budget at all publishes 0 and 0; a min alone, a max alone and both 0 publish what they hold', (WidgetTester tester) async {
      for (final (String min, String max, num wantMin, num wantMax) in <(String, String, num, num)>[
        ('', '', 0, 0),
        ('750000', '', 750000, 0),
        ('', '1500000', 0, 1500000),
        ('0', '0', 0, 0),
      ]) {
        await tester.pumpWidget(const SizedBox.shrink());
        final _Users users = await openAtBudget(tester);
        await _type(tester, _min, min);
        await _type(tester, _max, max);
        expect(_line(tester), isNull);
        await _next(tester);
        expect(_onStep(tester, 6), isTrue, reason: 'min «$min» max «$max»');
        final AskedService sent = (await publish(tester, users))!;
        expect(sent.budgetMin, wantMin, reason: 'min «$min» max «$max»');
        expect(sent.budgetMax, wantMax, reason: 'min «$min» max «$max»');
      }
    });

    testWidgets('both boxes draw their digits left to right and aligned to the right, as the offer sheet does', (WidgetTester tester) async {
      await openAtBudget(tester);
      for (final _Box b in _boxes) {
        final TextField f = tester.widget<TextField>(_boxFinder(b));
        expect(f.textDirection, TextDirection.ltr, reason: b.name);
        expect(f.textAlign, TextAlign.right, reason: b.name);
        expect(f.maxLength, isNull, reason: '${b.name}: no key limit');
      }
    });

    testWidgets('a held budget box puts no line in any other frame, and no other frame\'s problem is drawn in the budget frame', (WidgetTester tester) async {
      await openAtBudget(tester);
      await _type(tester, _min, '4,5');
      for (final String frame in <String>['type', 'scope', 'city', 'pin', 'trades', 'details']) {
        expect(find.byKey(ValueKey<String>('request-error-$frame')), findsNothing, reason: 'frame «$frame»');
      }
      expect(_line(tester), _min.named);
    });
  });
}

extension _Let<T> on T {
  R let<R>(R Function(T it) f) => f(this);
}
