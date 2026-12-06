// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROJECT FORM'S NUMBER QUESTIONS KEEP WHAT THEY CANNOT READ, AND NAME IT (goods E10, PLAN-E10 §2e T2; R48, R85, R88). The real `RequestFormPage` on the phone's surface (1080 x 2400 at 2.625), a solar request on its
// specs step, where all three kinds of box are: «solarMonthlyBill» («ريال»: money), «solarCapacityKw» (a measure) and «solarBackupHours» (a whole number, a follow-up of the batteries switch). Before E10 the page
// read «4,5» as 45, «1.2.3» as 1.23 and «10.000» as ten, and sent them with no word; now the box keeps the text, names it under itself, and the step's gate (`specAnswerProblem`) refuses it with the same words.
// Every sentence below is WRITTEN OUT BY HAND from the owner-approved list, never read back from the reader, the gate or the page. A box and its frame never say it twice (R48): the box says it until the form's
// frame carries a message, then the box is silent, and the sentence is counted by TEXT as well as by key. Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/projects/project_schema.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/request_form_page.dart';
import 'package:real_state/ui/widgets/properties/spec_field_input.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';
const String _draftKey = 'requestFormDraft|$_phone';

const String _bill = 'solarMonthlyBill';
const String _kw = 'solarCapacityKw';
const String _hours = 'solarBackupHours';

const String _billLabel = 'متوسط فاتورة الكهرباء الشهرية';
const String _kwLabel = 'قدرة النظام المطلوبة';
const String _hoursLabel = 'ساعات التشغيل من البطاريات';

const String _markMoney = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
const String _pointMoney = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _thousand = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
const String _trailingZero = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
const String _markWhole = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
const String _pointWhole = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
const String _fraction = 'أدخل رقمًا صحيحًا بلا كسور';

const String _billMark = '$_billLabel: $_markMoney';
const String _hoursFraction = '$_hoursLabel: $_fraction';
const String _hoursRange = '$_hoursLabel: أعلى قيمة 72';

Map<String, dynamic> _solarSpecs([Map<String, dynamic> extra = const <String, dynamic>{}]) => <String, dynamic>{
      'solarSubType': 'نظام مربوط بالشبكة',
      'solarBatteries': true,
      'propertyKind': 'شقة',
      'propertyStatus': 'مسكون حالياً',
      'startWindow': 'خلال أسبوع',
      'materialsBy': 'على المقاول بالكامل',
      ...extra,
    };

String _draft(Map<String, dynamic> specs) => jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': 'solar',
      'scope': ProjectScope.supplyAndInstall.name,
      'specs': specs,
      'city': 'الرياض',
      'locationUrl': '',
      'budgetMin': '200000',
      'budgetMax': '400000',
      'services': kProjectTypes['solar']!.trades.take(1).toList(),
      'isUrgent': false,
      'details': 'تركيب ألواح شمسية لفيلا في الرياض وربطها بالشبكة',
      'images': <dynamic>[],
      'inspiration': <dynamic>[],
    });

class _Users extends UsersCubit {
  final List<AskedService> published = <AskedService>[];
  final List<AskedService> saved = <AskedService>[];
  @override
  Future uploadAskedService(AskedService askedService, BuildContext context) async => published.add(askedService);
  @override
  Future<bool> updateAskedServiceFromCubit(AskedService edited, BuildContext context) async {
    saved.add(edited);
    return true;
  }
}

Finder _q(String key) => find.byWidgetPredicate((Widget w) => w is SpecFieldInput && w.field.key == key, description: 'the question $key');
Finder _box(String key) => find.descendant(of: _q(key), matching: find.byType(TextField));
String _text(WidgetTester t, String key) => t.widget<TextField>(_box(key)).controller!.text;
int _count(Finder f) => f.evaluate().length;
Finder _marks(String key) => find.byKey(ValueKey<String>('spec-marks-$key'));
Finder _whole(String key) => find.byKey(ValueKey<String>('spec-whole-$key'));
Finder _frame(String key) => find.byKey(ValueKey<String>('request-error-spec:$key'));

/// How many of the question's OWN sentences are drawn under its box (the marks one and the fraction one).
int _boxSays(String key) => _count(_marks(key)) + _count(_whole(key));

/// The answer the page holds for the question, as `type:json`, so 4 and 4.0 are told apart.
String _held(WidgetTester t, String key) {
  final Object? v = t.widget<SpecFieldInput>(_q(key)).value;
  return v == null ? 'null' : '${v.runtimeType}:${jsonEncode(v)}';
}

List<String> _banner(WidgetTester t) => <String>[
      for (int i = 0; i < 20; i++)
        if (find.byKey(ValueKey<String>('request-problem-$i')).evaluate().isNotEmpty)
          t.widgetList<Text>(find.descendant(of: find.byKey(ValueKey<String>('request-problem-$i')), matching: find.byType(Text))).map((Text x) => x.data).join(),
    ];

String _step() {
  for (int i = 1; i <= 6; i++) {
    if (find.textContaining('الخطوة $i من 6').evaluate().isNotEmpty) return '$i';
  }
  return '?';
}

bool _onScreen(WidgetTester t, String key) {
  final Rect r = t.getRect(_box(key));
  final Size s = t.view.physicalSize / t.view.devicePixelRatio;
  return r.top >= 0 && r.bottom <= s.height;
}

Future<void> _type(WidgetTester tester, String key, String keys) async {
  final Finder box = _box(key);
  await tester.ensureVisible(box);
  await tester.pump();
  await tester.showKeyboard(box);
  for (final int rune in keys.runes) {
    final String next = tester.widget<TextField>(box).controller!.text + String.fromCharCode(rune);
    tester.testTextInput.updateEditingValue(TextEditingValue(text: next, selection: TextSelection.collapsed(offset: next.length)));
    await tester.pump();
  }
}

Future<void> _paste(WidgetTester tester, String key, String text) async {
  await tester.ensureVisible(_box(key));
  await tester.pump();
  await tester.enterText(_box(key), '');
  await tester.pump();
  await tester.enterText(_box(key), text);
  await tester.pump();
}

Future<void> _enter(WidgetTester tester, String key, String text, {required bool typed}) async {
  if (typed) {
    await tester.enterText(_box(key), '');
    await tester.pump();
    await _type(tester, key, text);
  } else {
    await _paste(tester, key, text);
  }
}

Future<void> _tap(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.text(label));
  await tester.tap(find.text(label));
  await tester.pumpAndSettle();
}

/// Only the keys of [keys] that the published or saved specs hold, as JSON: an answer the form did not send is left out, never `null`.
String _wire(Map<String, dynamic> specs) => jsonEncode(<String, dynamic>{for (final String k in <String>[_bill, _kw, _hours]) if (specs.containsKey(k)) k: specs[k]});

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

  /// The project form on the phone's surface, taken to its specs step (step 2), where the three boxes are.
  Future<_Users> open(WidgetTester tester, {Map<String, dynamic>? specs, AskedService? existing}) async {
    SharedPreferences.setMockInitialValues(<String, Object>{if (existing == null) _draftKey: _draft(specs ?? _solarSpecs())});
    final _Users users = _Users();
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2.625;
    addTearDown(tester.view.reset);
    addTearDown(users.close);
    final UserModel user = UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'سلطان', 'location': 'الرياض'});
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: RequestFormPage(cubit: users, user: user, existing: existing)),
      ),
    ));
    await tester.pumpAndSettle();
    await _tap(tester, 'التالي');
    expect(_step(), '2', reason: 'the specs step, or nothing below proves anything');
    return users;
  }

  Future<void> toPublish(WidgetTester tester) async {
    for (int i = 0; i < 6 && _step() != '6'; i++) {
      await _tap(tester, 'التالي');
    }
    expect(_step(), '6', reason: 'every step went on');
    await _tap(tester, 'أنشر طلبك');
  }

  // ---------------------------------------------------------------------------------------------------- T2a, R48
  testWidgets('T2a THE SENTENCE IS ON SCREEN ONCE, IN EVERY STATE: under the box until the form marks the question, then in the form\'s frame, then nowhere once mended', (WidgetTester tester) async {
    await open(tester);
    await _type(tester, _bill, '4,5');
    // (a) before «التالي»: the box says it, once (counted by text as well as by key); the form's frame has nothing.
    expect(find.text(_billMark), findsOneWidget, reason: '(a) one copy on screen');
    expect(_count(_marks(_bill)), 1, reason: '(a) it is the box\'s');
    expect(_count(_frame(_bill)), 0, reason: '(a) the form marks nothing yet');
    expect(_banner(tester), isEmpty);
    // (b) after «التالي»: the same words, once, and now they are the frame\'s; the box is silent.
    await _tap(tester, 'التالي');
    expect(_step(), '2', reason: '(b) the step is refused');
    expect(find.text(_billMark), findsOneWidget, reason: '(b) still one copy: the frame\'s');
    expect(_count(_marks(_bill)), 0, reason: '(b) the box went quiet');
    expect(_count(_frame(_bill)), 1);
    expect(tester.widget<Text>(_frame(_bill)).data, _billMark);
    expect(_banner(tester), <String>['الخطوة 2 · $_billMark'], reason: '(b) the banner lists it once');
    expect(_onScreen(tester, _bill), isTrue, reason: '(b) the box is on screen with its frame (the form scrolled to it; it does not focus a spec box)');
    expect(tester.widget<SpecFieldInput>(_q(_bill)).alreadyMarked, isTrue);
    // (c) mended: nothing is said anywhere, and the step goes on.
    await _paste(tester, _bill, '4500.5');
    expect(find.text(_billMark), findsNothing, reason: '(c) no copy');
    expect(_boxSays(_bill), 0);
    expect(_count(_frame(_bill)), 0);
    expect(_banner(tester), isEmpty);
    expect(tester.widget<SpecFieldInput>(_q(_bill)).alreadyMarked, isFalse);
    await _tap(tester, 'التالي');
    expect(_step(), '3');
    expect(tester.takeException(), isNull);
  });

  testWidgets('T2a A THIRD BOX TYPED AFTER «التالي» is named in its frame at once, once, and the box under it is silent', (WidgetTester tester) async {
    await open(tester);
    await _type(tester, _bill, '4,5');
    await _type(tester, _hours, '2.5');
    await _tap(tester, 'التالي');
    expect(_banner(tester), <String>['الخطوة 2 · $_billMark', 'الخطوة 2 · $_hoursFraction'], reason: 'catalogue order');
    await _type(tester, _kw, '1.2.3');
    const String kwSaid = '$_kwLabel: $_pointMoney';
    expect(find.text(kwSaid), findsOneWidget, reason: 'live, once');
    expect(_boxSays(_kw), 0, reason: 'the frame carries it, so the box is silent');
    expect(tester.widget<Text>(_frame(_kw)).data, kwSaid);
    expect(_banner(tester), <String>['الخطوة 2 · $_billMark', 'الخطوة 2 · $kwSaid', 'الخطوة 2 · $_hoursFraction']);
    expect(tester.takeException(), isNull);
  });

  // ---------------------------------------------------------------------------------------------------- T2b, the inputs
  // (question, text, the answer the page holds, the box's own sentence, which of the box's two keys says it)
  final List<(String, String, String, String, String)> refused = <(String, String, String, String, String)>[
    (_bill, '4,5', 'String:"4,5"', '$_billLabel: $_markMoney', 'spec-marks'),
    (_bill, '1.2.3', 'String:"1.2.3"', '$_billLabel: $_pointMoney', 'spec-marks'),
    (_bill, '10.000', 'String:"10.000"', '$_billLabel: $_thousand', 'spec-marks'),
    (_bill, '4.000', 'String:"4.000"', '$_billLabel: $_thousand', 'spec-marks'),
    (_bill, '10.255', 'String:"10.255"', '$_billLabel: $_thousand', 'spec-marks'),
    (_kw, '4,5', 'String:"4,5"', '$_kwLabel: $_markMoney', 'spec-marks'),
    (_kw, '1.2.3', 'String:"1.2.3"', '$_kwLabel: $_pointMoney', 'spec-marks'),
    (_kw, '2.500', 'String:"2.500"', '$_kwLabel: $_trailingZero', 'spec-marks'),
    (_kw, '4،500', 'String:"4،500"', '$_kwLabel: $_markMoney', 'spec-marks'),
    (_hours, '2.5', 'double:2.5', '$_hoursLabel: $_fraction', 'spec-whole'),
    (_hours, '4.000', 'double:4.0', '$_hoursLabel: $_fraction', 'spec-whole'),
    (_hours, '4,5', 'String:"4,5"', '$_hoursLabel: $_markWhole', 'spec-marks'),
    (_hours, '1.2.3', 'String:"1.2.3"', '$_hoursLabel: $_pointWhole', 'spec-marks'),
  ];
  for (final bool typed in <bool>[true, false]) {
    for (final (String, String, String, String, String) row in refused) {
      testWidgets('T2b ${typed ? 'TYPED' : 'PASTED'} «${row.$2}» in ${row.$1}: the box keeps it, names it under itself, and «التالي» refuses it with the same words, once', (WidgetTester tester) async {
        final _Users users = await open(tester);
        await _enter(tester, row.$1, row.$2, typed: typed);
        expect(_text(tester, row.$1), row.$2, reason: 'the box keeps exactly what was given');
        expect(_held(tester, row.$1), row.$3, reason: 'the page holds the text (or the double a whole box makes of a fraction), never another number');
        final Finder own = find.byKey(ValueKey<String>('${row.$5}-${row.$1}'));
        expect(own, findsOneWidget, reason: 'the box says it under itself');
        expect(tester.widget<Text>(own).data, row.$4);
        expect(find.text(row.$4), findsOneWidget, reason: 'one copy on screen before «التالي»');
        await _tap(tester, 'التالي');
        expect(_step(), '2', reason: 'the step is held');
        expect(find.text(row.$4), findsOneWidget, reason: 'one copy on screen after «التالي»: the frame\'s');
        expect(_boxSays(row.$1), 0, reason: 'the box is silent once the frame says it');
        expect(tester.widget<Text>(_frame(row.$1)).data, row.$4);
        expect(_banner(tester), <String>['الخطوة 2 · ${row.$4}']);
        expect(_text(tester, row.$1), row.$2, reason: 'the refusal leaves the text as it was');
        expect(users.published, isEmpty, reason: 'nothing was sent');
        expect(tester.takeException(), isNull);
      });
    }
  }

  // A clean grouping is READ as a number, never named: «4 500» and «4،500» in a whole question are the number 4500, so the only thing the step says is the question's own range.
  for (final bool typed in <bool>[true, false]) {
    for (final String text in <String>['4 500', '4،500']) {
      testWidgets('T2b ${typed ? 'TYPED' : 'PASTED'} «$text» in a whole question is READ as 4500: no mark sentence, and the step says the range', (WidgetTester tester) async {
        await open(tester);
        await _enter(tester, _hours, text, typed: typed);
        expect(_text(tester, _hours), text);
        expect(_held(tester, _hours), 'int:4500');
        expect(_boxSays(_hours), 0, reason: 'a clean grouping is no problem of the box\'s');
        await _tap(tester, 'التالي');
        expect(_step(), '2');
        expect(tester.widget<Text>(_frame(_hours)).data, _hoursRange, reason: 'the gate saw the number 4500, not a text');
        expect(_banner(tester), <String>['الخطوة 2 · $_hoursRange']);
        expect(tester.takeException(), isNull);
      });
    }
  }

  // ---------------------------------------------------------------------------------------------------- T2c, the controls and the wire
  // Each set is one form: the boxes it types, the box each shows, the answer each holds, what each box says after a trip to step 3 and back (since goods E11, what it showed), and the wire.
  final List<(String, Map<String, String>, Map<String, String>, Map<String, String>, String)> clean = <(String, Map<String, String>, Map<String, String>, Map<String, String>, String)>[
    ('digits of every script and a decimal point',
        <String, String>{_bill: '٤٥٠٠٫٥', _kw: '٢٫٥', _hours: '٦'},
        <String, String>{_bill: '4500.5', _kw: '2.5', _hours: '6'},
        <String, String>{_bill: 'double:4500.5', _kw: 'double:2.5', _hours: 'int:6'},
        '{"solarMonthlyBill":4500.5,"solarCapacityKw":2.5,"solarBackupHours":6}'),
    ('«4500.» (a bare point) sends the whole number 4500, never 4500.0',
        <String, String>{_bill: '4500.', _kw: '4500.'},
        <String, String>{_bill: '4500.', _kw: '4500.'},
        <String, String>{_bill: 'int:4500', _kw: 'int:4500'},
        '{"solarMonthlyBill":4500,"solarCapacityKw":4500}'),
    ('«4 500» (a space) is READ as 4500',
        <String, String>{_bill: '4 500', _kw: '4 500'},
        <String, String>{_bill: '4 500', _kw: '4 500'},
        <String, String>{_bill: 'int:4500', _kw: 'int:4500'},
        '{"solarMonthlyBill":4500,"solarCapacityKw":4500}'),
    ('«10,000» (a comma between thousands) is READ as 10000',
        <String, String>{_bill: '10,000', _kw: '10,000'},
        <String, String>{_bill: '10,000', _kw: '10,000'},
        <String, String>{_bill: 'int:10000', _kw: 'int:10000'},
        '{"solarMonthlyBill":10000,"solarCapacityKw":10000}'),
    ('«4،500» (an Arabic comma) is READ as 4500 in a «ريال» box',
        <String, String>{_bill: '4،500'},
        <String, String>{_bill: '4،500'},
        <String, String>{_bill: 'int:4500'},
        '{"solarMonthlyBill":4500}'),
    ('a lone point is no answer and says nothing',
        <String, String>{_bill: '.', _kw: '.', _hours: '.'},
        <String, String>{_bill: '.', _kw: '.', _hours: '.'},
        <String, String>{_bill: 'null', _kw: 'null', _hours: 'null'},
        '{}'),
  ];
  // What a rebuilt box shows for each answer. Since goods E11 it is what the seller typed, the grouping marks and a bare point included, while that text still means the answer the page holds
  // (it printed the answer before: «4500», «10000»). A lone point is no answer, and the box comes back empty, as before.
  final Map<String, Map<String, String>> reopened = <String, Map<String, String>>{
    clean[0].$1: <String, String>{_bill: '4500.5', _kw: '2.5', _hours: '6'},
    clean[1].$1: <String, String>{_bill: '4500.', _kw: '4500.'},
    clean[2].$1: <String, String>{_bill: '4 500', _kw: '4 500'},
    clean[3].$1: <String, String>{_bill: '10,000', _kw: '10,000'},
    clean[4].$1: <String, String>{_bill: '4،500'},
    clean[5].$1: <String, String>{_bill: '', _kw: '', _hours: ''},
  };
  for (final bool typed in <bool>[true, false]) {
    for (final (String, Map<String, String>, Map<String, String>, Map<String, String>, String) set in clean) {
      testWidgets('T2c ${typed ? 'TYPED' : 'PASTED'}: ${set.$1}', (WidgetTester tester) async {
        final _Users users = await open(tester);
        for (final MapEntry<String, String> e in set.$2.entries) {
          await _enter(tester, e.key, e.value, typed: typed);
          expect(_text(tester, e.key), set.$3[e.key], reason: '${e.key}: the box shows');
          expect(_held(tester, e.key), set.$4[e.key], reason: '${e.key}: the page holds');
          expect(_boxSays(e.key), 0, reason: '${e.key}: nothing to say about a number it can read');
        }
        await _tap(tester, 'التالي');
        expect(_step(), '3', reason: 'a readable number goes on');
        await _tap(tester, 'السابق');
        expect(_step(), '2');
        for (final MapEntry<String, String> e in reopened[set.$1]!.entries) {
          expect(_text(tester, e.key), e.value, reason: '${e.key}: a rebuilt box shows what was typed (goods E11)');
        }
        await toPublish(tester);
        expect(users.published, hasLength(1));
        expect(_wire(users.published.single.specs), set.$5, reason: 'the wire, as JSON writes it (4500, never 4500.0)');
        expect(tester.takeException(), isNull);
      });
    }
  }

  // ---------------------------------------------------------------------------------------------------- T2d, composing
  testWidgets('T2d COMPOSING: an IME\'s «4,5» keeps its composing range, the box names it, and «التالي» refuses it', (WidgetTester tester) async {
    await open(tester);
    await tester.ensureVisible(_box(_bill));
    await tester.showKeyboard(_box(_bill));
    tester.testTextInput.updateEditingValue(const TextEditingValue(text: '4,5', selection: TextSelection.collapsed(offset: 3), composing: TextRange(start: 0, end: 3)));
    await tester.pump();
    final TextEditingValue v = tester.widget<TextField>(_box(_bill)).controller!.value;
    expect(v.text, '4,5');
    expect(v.composing, const TextRange(start: 0, end: 3), reason: 'the IME\'s composition survives the box');
    expect(find.text(_billMark), findsOneWidget);
    await _tap(tester, 'التالي');
    expect(_step(), '2');
    expect(find.text(_billMark), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  // ---------------------------------------------------------------------------------------------------- T2e, the PageView return
  testWidgets('T2e THE PAGEVIEW RETURN: a kept text comes back as typed with its frame, once; a whole question\'s fraction comes back as typed too (goods E11), still refused', (WidgetTester tester) async {
    await open(tester);
    await _type(tester, _bill, '4,5');
    await _type(tester, _hours, '4.000');
    await _tap(tester, 'التالي');
    await _tap(tester, 'السابق');
    expect(_step(), '1');
    await _tap(tester, 'التالي');
    expect(_step(), '2');
    expect(_text(tester, _bill), '4,5', reason: 'a text the box kept re-opens as typed');
    expect(find.text(_billMark), findsOneWidget, reason: 'state (b) again: the sentence is on screen once');
    expect(_boxSays(_bill), 0);
    // The whole question re-opens «4.000» as typed (goods E11; it re-printed the double the page holds, «4.0»). The sentence and the refusal are the same.
    expect(_text(tester, _hours), '4.000', reason: 'E11: the box comes back with what was typed');
    expect(find.text(_hoursFraction), findsOneWidget);
    expect(_banner(tester), <String>['الخطوة 2 · $_billMark', 'الخطوة 2 · $_hoursFraction']);
    await _tap(tester, 'التالي');
    expect(_step(), '2', reason: 'still refused');
    expect(tester.takeException(), isNull);
  });

  // ---------------------------------------------------------------------------------------------------- T2f, the draft
  testWidgets('T2f (i) A DRAFT that holds a kept text and a whole fraction opens with both sentences from the first frame, and «التالي» refuses both in catalogue order', (WidgetTester tester) async {
    await open(tester, specs: _solarSpecs(<String, dynamic>{_bill: '4,5', _hours: 4.0}));
    expect(_text(tester, _bill), '4,5');
    expect(_text(tester, _hours), '4.0');
    expect(find.text(_billMark), findsOneWidget);
    expect(find.text(_hoursFraction), findsOneWidget);
    expect(_boxSays(_bill) + _boxSays(_hours), 2, reason: 'the boxes say them (the form has marked nothing yet)');
    await _tap(tester, 'التالي');
    expect(_step(), '2');
    expect(_banner(tester), <String>['الخطوة 2 · $_billMark', 'الخطوة 2 · $_hoursFraction']);
    expect(find.text(_billMark), findsOneWidget);
    expect(find.text(_hoursFraction), findsOneWidget);
    expect(_boxSays(_bill) + _boxSays(_hours), 0);
    expect(tester.takeException(), isNull);
  });

  testWidgets('T2f (ii) THE DRAFT SAVES the text as a text and the fraction as the double it is held as', (WidgetTester tester) async {
    await open(tester);
    await _type(tester, _bill, '4,5');
    await _type(tester, _hours, '4.000');
    await _tap(tester, 'السابق');
    final String raw = (await SharedPreferences.getInstance()).getString(_draftKey)!;
    final Map<String, dynamic> specs = (jsonDecode(raw) as Map<String, dynamic>)['specs'] as Map<String, dynamic>;
    expect('${specs[_bill].runtimeType}:${jsonEncode(specs[_bill])}', 'String:"4,5"');
    expect('${specs[_hours].runtimeType}:${jsonEncode(specs[_hours])}', 'double:4.0');
    expect(raw, contains('"solarMonthlyBill":"4,5"'));
    expect(raw, contains('"solarBackupHours":4.0'));
  });

  // ---------------------------------------------------------------------------------------------------- T2g, the edit of an old project
  AskedService old(Map<String, dynamic> specs) => AskedService(
        customerName: 'سلطان',
        customerImageUrl: '',
        customerPhone: _phone,
        serviceDetails: 'تركيب ألواح شمسية لفيلا في الرياض وربطها بالشبكة',
        date: DateTime.now().toString(),
        location: 'الرياض',
        status: AskedServiceStatus.open,
        services: kProjectTypes['solar']!.trades.take(1).toList(),
        projectType: 'solar',
        contractScope: ProjectScope.supplyAndInstall.name,
        budgetMin: 200000,
        budgetMax: 400000,
        specs: _solarSpecs(specs),
        apiId: 'p-1',
      );

  testWidgets('T2g THE EDIT OF AN OLD PROJECT: a stored 10.125 and a stored 2.5 open named, are refused until mended, and save what was mended', (WidgetTester tester) async {
    final _Users users = await open(tester, existing: old(<String, dynamic>{_bill: 10.125, _hours: 2.5}));
    expect(_text(tester, _bill), '10.125');
    expect(_text(tester, _hours), '2.5');
    expect(find.text('$_billLabel: $_thousand'), findsOneWidget, reason: 'a third decimal of a «ريال» question is named on opening');
    expect(find.text(_hoursFraction), findsOneWidget);
    await _tap(tester, 'التالي');
    expect(_step(), '2');
    expect(_banner(tester), <String>['الخطوة 2 · $_billLabel: $_thousand', 'الخطوة 2 · $_hoursFraction']);
    expect(find.text('$_billLabel: $_thousand'), findsOneWidget, reason: 'after «التالي» the frame says it and the box is silent: one copy on screen');
    expect(find.text(_hoursFraction), findsOneWidget, reason: 'after «التالي» the frame says it and the box is silent: one copy on screen');
    await _paste(tester, _bill, '10.12');
    await _paste(tester, _hours, '6');
    await toPublishOrSave(tester);
    expect(users.saved, hasLength(1));
    expect(_wire(users.saved.single.specs), '{"solarMonthlyBill":10.12,"solarBackupHours":6}');
    expect(tester.takeException(), isNull);
  });

  testWidgets('T2g THE EDIT: a stored 4500.46 and a stored 6 open as stored, say nothing, and save the same', (WidgetTester tester) async {
    final _Users users = await open(tester, existing: old(<String, dynamic>{_bill: 4500.46, _hours: 6}));
    expect(_text(tester, _bill), '4500.46');
    expect(_text(tester, _hours), '6');
    expect(_boxSays(_bill) + _boxSays(_hours), 0);
    await toPublishOrSave(tester);
    expect(users.saved, hasLength(1));
    expect(_wire(users.saved.single.specs), '{"solarMonthlyBill":4500.46,"solarBackupHours":6}', reason: 'an untouched save sends the halalas it opened with');
    expect(tester.takeException(), isNull);
  });

  testWidgets('T2g THE EDIT: a stored whole 4.0 opens «4.0» named as a fraction, and is refused until mended', (WidgetTester tester) async {
    final _Users users = await open(tester, existing: old(<String, dynamic>{_hours: 4.0}));
    expect(_text(tester, _hours), '4.0');
    expect(find.text(_hoursFraction), findsOneWidget);
    await _tap(tester, 'التالي');
    expect(_step(), '2');
    expect(_banner(tester), <String>['الخطوة 2 · $_hoursFraction']);
    expect(find.text(_hoursFraction), findsOneWidget, reason: 'after «التالي» the frame says it and the box is silent: one copy on screen');
    await _paste(tester, _hours, '6');
    await toPublishOrSave(tester);
    expect(_wire(users.saved.single.specs), '{"solarBackupHours":6}');
    expect(tester.takeException(), isNull);
  });

  // ---------------------------------------------------------------------------------------------------- T2h, a hidden follow-up
  testWidgets('T2h A HIDDEN FOLLOW-UP holds nothing and is not sent: a fraction in the battery hours, then the batteries switched off', (WidgetTester tester) async {
    final _Users users = await open(tester);
    await _type(tester, _hours, '2.5');
    expect(find.text(_hoursFraction), findsOneWidget);
    final Finder sw = find.descendant(of: _q('solarBatteries'), matching: find.byType(Switch));
    await tester.ensureVisible(sw);
    await tester.tap(sw);
    await tester.pumpAndSettle();
    expect(_q(_hours), findsNothing, reason: 'the follow-up is gone with its «yes»');
    await toPublish(tester);
    expect(users.published, hasLength(1));
    expect(users.published.single.specs.containsKey(_hours), isFalse, reason: 'a question that is not asked is not sent');
    expect(tester.takeException(), isNull);
  });

  // ---------------------------------------------------------------------------------------------------- T2i, the wire
  testWidgets('T2i THE WIRE: three boxes refused, each mended in turn, send numbers and no text', (WidgetTester tester) async {
    final _Users users = await open(tester);
    await _type(tester, _bill, '4,5');
    await _type(tester, _kw, '2.500');
    await _type(tester, _hours, '2.5');
    await _tap(tester, 'التالي');
    expect(_step(), '2');
    expect(_banner(tester), hasLength(3));
    await _paste(tester, _bill, '4500.5');
    await _paste(tester, _kw, '2.5');
    await _paste(tester, _hours, '6');
    expect(_banner(tester), isEmpty);
    await toPublish(tester);
    expect(users.published, hasLength(1));
    expect(_wire(users.published.single.specs), '{"solarMonthlyBill":4500.5,"solarCapacityKw":2.5,"solarBackupHours":6}');
    expect(tester.takeException(), isNull);
  });
}

/// An edit is saved with «حفظ التعديلات» at the last step, where a new project is published.
Future<void> toPublishOrSave(WidgetTester tester) async {
  for (int i = 0; i < 6 && _step() != '6'; i++) {
    await _tap(tester, 'التالي');
  }
  expect(_step(), '6', reason: 'every step went on');
  await _tap(tester, 'حفظ التعديلات');
}
