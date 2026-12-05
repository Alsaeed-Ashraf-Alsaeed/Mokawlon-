// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw MONEY B2b (the owner, first-hand, 4 Dec 2026: «1-a 2-yes 3-a 4-yes approved»; D2: the milestone amount KEEPS HALALAS). Two things B2 left disagreeing, written out
// here by hand from the rule and never read back from the code under test:
//
//   L2. A milestone's amount is said with its halalas everywhere the app draws it (the page's card, the chat's two cards, the page's sum line and the agreed price in
//       it): 4500.50 reads «4,500.50 ريال», never «4,501 ريال» (more than what is stored, directly above «المبلغ: 4,600 ريال بدلًا من 4,500.50 ريال»), a whole amount
//       reads «4,500 ريال» with no «.00», and a half riyal reads «0.50 ريال», never «1 ريال». The sum is the sum of what the cards say, added in whole halalas.
//   L1. A refusal never outlives the text it was about: any edit of any input of the sheet takes the foot line away («لم تغيّر شيئًا في المرحلة», a 409's), and an edit of
//       the title or of the details takes its own refusal away, while the amount's live sentence stays exactly B2's. What is in view is counted over the WHOLE sheet, so
//       two lines at once is a failure.
//
// Fixtures: no phone-shaped digit run anywhere (a 5 followed by 8 digits); the amounts are grouped with «,» and the long ones are made of 1s, 2s and 4s.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/milestones_api.dart' show MilestoneStore;
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/ui/pages/project_milestones_page.dart';
import 'package:real_state/ui/widgets/milestones/milestone_chat_cards.dart';
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart';

const String _chat = '01a0c1d2-0000-7000-8000-00000000c4b2';

// ------------------------------------------------------------------------------------------------------------------------------------------------------
// L2: the amounts a milestone is drawn with.

/// The amounts every card is held to, and the words each says (written by hand: whole riyals as before, halalas said, two digits, grouped).
const List<(num, String)> _amounts = <(num, String)>[
  (4500.50, '4,500.50 ريال'),
  (4500.5, '4,500.50 ريال'),
  (4500, '4,500 ريال'),
  (4500.0, '4,500 ريال'),
  (4500.4, '4,500.40 ريال'),
  (4500.05, '4,500.05 ريال'),
  (0.5, '0.50 ريال'),
  (0.05, '0.05 ريال'),
  (0, '0 ريال'),
  (1234567.89, '1,234,567.89 ريال'),
  (12000, '12,000 ريال'),
  (100000000, '100,000,000 ريال'),
];

Map<String, dynamic> _m(String id, {String state = 'active', String title = 'التبليط', num amount = 12000, Map<String, dynamic>? ask}) => <String, dynamic>{
      'id': id, 'title': title, 'details': '', 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'amount': amount, 'state': state,
      'mine': false, 'fromOffer': false, 'createdAt': '2026-12-15T07:00:00.000Z', 'ask': ask,
    };

Map<String, dynamic> _openAsk(String id, String kind, {Map<String, dynamic>? change}) =>
    <String, dynamic>{'id': id, 'kind': kind, 'mine': false, 'askedAt': '2026-12-15T08:00:00.000Z', 'change': change};

ProjectMilestones _page(List<Map<String, dynamic>> milestones) => ProjectMilestones.tryParse(<String, dynamic>{
      'requestId': '01a0c1d2-0000-7000-8000-00000000a4b2', 'role': 'customer', 'hire': 'hired', 'otherGone': false, 'closing': null, 'canReview': false,
      'milestones': milestones,
    })!;

class _PageStore implements MilestoneStore {
  _PageStore(this.current);
  final ProjectMilestones current;
  @override
  Future<ProjectMilestones> page(String chatId) async => current;
  @override
  Future<ProjectMilestones> propose(String chatId, MilestoneValues values) => throw UnimplementedError();
  @override
  Future<ProjectMilestones> change(String milestoneId, MilestoneValues values) => throw UnimplementedError();
  @override
  Future<ProjectMilestones> askDone(String milestoneId) => throw UnimplementedError();
  @override
  Future<ProjectMilestones> askRemove(String milestoneId) => throw UnimplementedError();
  @override
  Future<ProjectMilestones> askClose(String chatId) => throw UnimplementedError();
  @override
  Future<ProjectMilestones> answer(String askId, {required bool accept, String reason = '', int? revision}) => throw UnimplementedError();
  @override
  Future<ProjectMilestones> withdraw(String askId) => throw UnimplementedError();
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pumpPage(WidgetTester tester, List<Map<String, dynamic>> milestones, {num? agreedPrice}) async {
  tester.view
    ..physicalSize = const Size(400, 800) * 3
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ProjectMilestonesPage(
          chatId: _chat,
          otherName: 'مؤسسة البناء الحديث',
          projectTitle: 'ترميم مطبخ كامل',
          agreedPrice: agreedPrice,
          store: _PageStore(_page(milestones)),
          clock: () => DateTime(2026, 12, 15, 10),
        ),
      ),
    ),
  ));
  await _frames(tester);
}

Finder _key(String key) => find.byKey(ValueKey<String>(key));
Finder _in(String key, String text) => find.descendant(of: _key(key), matching: find.text(text), matchRoot: true);

/// The words of the Text under [key], whole.
String _said(WidgetTester tester, String key) => tester.widget<Text>(_key(key)).data ?? '';

/// A card of the chat, drawn alone over a phone-sized screen.
Future<void> _pumpCard(WidgetTester tester, Widget card) async {
  tester.view
    ..physicalSize = const Size(400, 800) * 3
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: SingleChildScrollView(child: card))),
    ),
  ));
  await tester.pump();
}

Map<String, dynamic> _vals({String title = 'التبليط', num amount = 12000}) =>
    <String, dynamic>{'title': title, 'details': '', 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'amount': amount};

MessageAsk _ask(String kind, {required Map<String, dynamic> values, Map<String, dynamic>? was}) => MessageAsk.tryParse(<String, dynamic>{
      'id': 'k1', 'step': 'asked', 'kind': kind, 'state': 'open', 'mine': false, 'latest': true, 'milestoneId': 'ms-k1', 'values': values, 'was': was,
      'reason': null,
    })!;

Widget _askCard(MessageAsk ask) => MilestoneAskCard(messageId: 'm1', ask: ask, state: AskState.open, otherName: 'مؤسسة البناء الحديث', thisYear: 2026);

Map<String, dynamic> _offerOne(String id, num amount) => <String, dynamic>{
      'id': id, 'title': 'التبليط $id', 'amount': amount, 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'offeredEndsOn': null, 'state': 'active',
    };

// ------------------------------------------------------------------------------------------------------------------------------------------------------
// L1: the sheet.

// The sentences, byte for byte as the owner and the doors say them (written out, never read from the constants).
const String _unchanged = 'لم تغيّر شيئًا في المرحلة';
const String _openAskFoot = 'على هذه المرحلة طلب لم يُرد عليه بعد، ردّ عليه أو انتظر الرد أولًا';
const String _badTitle = 'اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر';
const String _badDetails = 'التفاصيل أطول من المسموح (500 حرف)';
const String _badAmount = 'اكتب مبلغًا من 0 إلى 100,000,000 ريال';
const String _s1 = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';

/// Every refusal the sheet can say, in the order they are listed: what is in view is counted against this list over the whole sheet.
const List<String> _catalogue = <String>[
  _unchanged,
  _openAskFoot,
  _badTitle,
  _badDetails,
  _badAmount,
  _s1,
  'اختر تاريخ البداية وتاريخ النهاية',
];

final Finder _titleBox = _key('milestoneTitle');
final Finder _detailsBox = _key('milestoneDetails');
final Finder _amountBox = _key('milestoneAmount');

/// Every line of the catalogue that is in view, each as many times as it is drawn (a Text anywhere in the sheet: the foot, and each box's own errorText).
List<String> _inView() => <String>[
      for (final String s in _catalogue)
        for (int i = 0; i < find.text(s).evaluate().length; i++) s,
    ];

/// The foot line (the sheet's `_failure`), or null when the sheet draws none.
String? _foot(WidgetTester tester) => _key('milestoneSheetFailure').evaluate().isEmpty ? null : _said(tester, 'milestoneSheetFailure');

String? _under(WidgetTester tester, Finder box) => tester.widget<TextField>(box).decoration!.errorText;

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
  await _frames(tester);
}

Future<void> _send(WidgetTester tester) => _tap(tester, _key('milestoneSheetSend'));

/// A text typed into a box, then the error animation let run.
Future<void> _type(WidgetTester tester, Finder box, String text) async {
  await tester.ensureVisible(box);
  await tester.pump();
  await tester.enterText(box, text);
  await tester.pump(const Duration(milliseconds: 300));
}

/// The end date moved to the 26th: the picker opened on the 25th, a day chosen, «تم».
Future<void> _pickEnd(WidgetTester tester) async {
  await _tap(tester, _key('milestoneEnds'));
  // The calendar builds the neighbouring months too: the 26th that can be hit is the one on show.
  await _tap(tester, find.text('26').hitTestable());
  await _tap(tester, find.text('تم'));
}

/// The sheet over a host page, opened the way the page opens it: «تعديل المرحلة» of a milestone at 4500, titled «التبليط», with details, from the 20th to the 25th of
/// December. Every send is recorded; each answers the next of [failures] (then a generic error), which keeps the sheet open, so one sheet can be sent many times.
Future<List<MilestoneValues>> _openSheet(WidgetTester tester, {List<Object> failures = const <Object>[], Completer<ProjectMilestones>? gate}) async {
  tester.view
    ..physicalSize = const Size(1080, 2400)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final List<MilestoneValues> sent = <MilestoneValues>[];
  final List<Object> queue = List<Object>.of(failures);
  final MilestoneValues initial = MilestoneValues(
    title: 'التبليط',
    details: 'تمديدات المياه',
    startsOn: DateTime(2026, 12, 20),
    endsOn: DateTime(2026, 12, 25),
    amount: 4500,
  );
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                key: const ValueKey<String>('open-sheet'),
                onPressed: () => showMilestoneSheet(
                  context,
                  mode: MilestoneSheetMode.change,
                  otherName: 'العميل',
                  initial: initial,
                  clock: () => DateTime(2026, 12, 15, 10),
                  send: (MilestoneValues v) async {
                    sent.add(v);
                    // A [gate] holds the send in flight until the test lands it.
                    if (gate != null) return gate.future;
                    throw queue.isEmpty ? StateError('the sheet stays open') : queue.removeAt(0);
                  },
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  await tester.tap(_key('open-sheet'));
  await tester.pumpAndSettle();
  return sent;
}

/// Each edit a person can make to the sheet, by the input it is made in.
final List<(String, Future<void> Function(WidgetTester))> _edits = <(String, Future<void> Function(WidgetTester))>[
  ('the amount', (WidgetTester t) => _type(t, _amountBox, '4500.5')),
  ('the title', (WidgetTester t) => _type(t, _titleBox, 'التبليط والسباكة')),
  ('the details', (WidgetTester t) => _type(t, _detailsBox, 'تمديدات المياه والصرف')),
  ('a date', _pickEnd),
];

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

ApiException _field(String reason, String field) => ApiException(400, 'validation_failed', extra: <String, dynamic>{'reason': reason, 'field': field});

void main() {
  // ----------------------------------------------------------------------------------------------------------------------------------------------------
  group('L2: every milestone amount the app draws says its halalas', () {
    testWidgets('THE PAGE CARD: «1 – 20 ديسمبر · 4,500.50 ريال» for 4500.50, «4,500 ريال» for 4500 (no «.00»), «0.50 ريال» for a half riyal, never «1 ريال»; every row of the table', (WidgetTester tester) async {
      await _pumpPage(tester, <Map<String, dynamic>>[
        for (final (int i, (num, String) row) in _amounts.indexed) _m('c$i', amount: row.$1),
      ]);
      for (final (int i, (num, String) row) in _amounts.indexed) {
        expect(_in('milestoneWhen-c$i', '1 – 20 ديسمبر · ${row.$2}'), findsOneWidget, reason: '${row.$1} is said «${row.$2}»');
      }
      expect(find.textContaining('4,501'), findsNothing, reason: '4500.50 is never rounded up');
      expect(find.textContaining('· 1 ريال'), findsNothing, reason: 'a half riyal is never one riyal');
      expect(find.textContaining('.00'), findsNothing, reason: 'a whole amount gains no «.00»');
    });

    testWidgets('ONE AMOUNT, ONE FIGURE: a milestone of 4500.50 with a change to 4600 says «4,500.50 ريال» on its card and in the change line beside it', (WidgetTester tester) async {
      await _pumpPage(tester, <Map<String, dynamic>>[
        _m('mChange', amount: 4500.50, ask: _openAsk('aChange', 'change', change: <String, dynamic>{
          'title': 'التبليط', 'details': '', 'startsOn': '2026-12-01', 'endsOn': '2026-12-20', 'amount': 4600,
        })),
      ]);
      expect(_in('milestoneWhen-mChange', '1 – 20 ديسمبر · 4,500.50 ريال'), findsOneWidget);
      expect(_in('milestoneAsk-mChange', 'المبلغ: 4,600 ريال بدلًا من 4,500.50 ريال'), findsOneWidget);
    });

    // The sum of the agreed ones (not the proposed), added in whole halalas, and the price the customer accepted, each said with its halalas.
    const List<(String, List<num>, num?, String)> sums = <(String, List<num>, num?, String)>[
      ('the brief\'s row: 1000.10 and 2000.20 make 3,000.30 (in doubles 3000.3000000000002)', <num>[1000.10, 2000.20], null, 'مجموع المراحل المتفق عليها 3,000.30 ريال'),
      ('the same with the price at 3000.30', <num>[1000.10, 2000.20], 3000.30, 'مجموع المراحل المتفق عليها 3,000.30 ريال من السعر المتفق عليه 3,000.30 ريال'),
      ('a price with halalas over a whole sum', <num>[4500], 95000.75, 'مجموع المراحل المتفق عليها 4,500 ريال من السعر المتفق عليه 95,000.75 ريال'),
      ('a sum with halalas under a whole price', <num>[4500.50], 4600, 'مجموع المراحل المتفق عليها 4,500.50 ريال من السعر المتفق عليه 4,600 ريال'),
      ('a whole sum and a whole price read as before, no «.00»', <num>[12000, 60000], 95000, 'مجموع المراحل المتفق عليها 72,000 ريال من السعر المتفق عليه 95,000 ريال'),
      ('whole amounts add to a whole sum', <num>[4500, 4500], 9000, 'مجموع المراحل المتفق عليها 9,000 ريال من السعر المتفق عليه 9,000 ريال'),
      ('halves add to a whole', <num>[1000.50, 2000.50], null, 'مجموع المراحل المتفق عليها 3,001 ريال'),
      ('a tenth and two tenths', <num>[0.10, 0.20], null, 'مجموع المراحل المتفق عليها 0.30 ريال'),
      ('half a riyal and a quarter', <num>[0.5, 0.25], 0.75, 'مجموع المراحل المتفق عليها 0.75 ريال من السعر المتفق عليه 0.75 ريال'),
      ('REAL TWO-DECIMAL AMOUNTS the box accepts: 4500.40 sums to 4,500.40 (4500.4 * 100 is 450039.99999999994, so a truncation says 4,500.39)', <num>[4500.40], null, 'مجموع المراحل المتفق عليها 4,500.40 ريال'),
      ('4500.40 and a whole 1000 sum to 5,500.40', <num>[4500.40, 1000], null, 'مجموع المراحل المتفق عليها 5,500.40 ريال'),
      ('0.29 and 0.57 sum to 0.86 (0.29 * 100 is 28.999999999999996)', <num>[0.29, 0.57], null, 'مجموع المراحل المتفق عليها 0.86 ريال'),
      ('1.15 and 0.29 sum to 1.44 (1.15 * 100 is 114.99999999999999), over a price with halalas', <num>[1.15, 0.29], 1.44, 'مجموع المراحل المتفق عليها 1.44 ريال من السعر المتفق عليه 1.44 ريال'),
      ('THE SUM IS WHAT THE CARDS SAY, ADDED: two cards at 0.006 each say «0.01 ريال» (a halala each), so the sum says «0.02 ريال», where doubles say 0.012 and one halala', <num>[0.006, 0.006], null, 'مجموع المراحل المتفق عليها 0.02 ريال'),
    ];
    for (final (String name, List<num> amounts, num? price, String line) in sums) {
      testWidgets('THE SUM LINE: $name', (WidgetTester tester) async {
        await _pumpPage(tester, <Map<String, dynamic>>[
          for (final (int i, num a) in amounts.indexed) _m('s$i', state: i.isEven ? 'active' : 'done', amount: a),
          // A proposal that was never agreed is not in the sum.
          _m('sP', state: 'proposed', amount: 777.77, ask: _openAsk('aP', 'add')),
        ], agreedPrice: price);
        expect(_said(tester, 'milestonesMoney'), line, reason: name);
        expect(find.text(line), findsOneWidget, reason: name);
        expect(_in('milestonesMoney', line), findsOneWidget);
        expect(_key('milestone-sP'), findsOneWidget, reason: 'CONTROL: the proposal is drawn (its own card), and its 777.77 is not in the sum line');
      });
    }

    testWidgets('the cards of the sum row at 0.006 each say «0.01 ريال» (the figures the sum adds)', (WidgetTester tester) async {
      await _pumpPage(tester, <Map<String, dynamic>>[_m('s0', amount: 0.006), _m('s1', amount: 0.006)]);
      expect(_in('milestoneWhen-s0', '1 – 20 ديسمبر · 0.01 ريال'), findsOneWidget);
      expect(_in('milestoneWhen-s1', '1 – 20 ديسمبر · 0.01 ريال'), findsOneWidget);
    });

    testWidgets('NO PRICE: the sum alone, and no «من السعر المتفق عليه»', (WidgetTester tester) async {
      await _pumpPage(tester, <Map<String, dynamic>>[_m('s0', amount: 4500.50)]);
      expect(_said(tester, 'milestonesMoney'), 'مجموع المراحل المتفق عليها 4,500.50 ريال');
    });

    for (final (num amount, String label) in _amounts) {
      testWidgets('THE CHAT\'S REQUEST CARD says $amount as «$label» (a new milestone asked, the card draws the milestone as asked)', (WidgetTester tester) async {
        await _pumpCard(tester, _askCard(_ask('add', values: _vals(amount: amount))));
        expect(find.text('1 – 20 ديسمبر · $label'), findsOneWidget);
      });

      testWidgets('THE HIRE\'S CARD OF THE OFFER\'S MILESTONES says $amount as «$label»', (WidgetTester tester) async {
        await _pumpCard(tester, OfferMilestonesCard(messageId: 'm1', card: OfferMilestones.tryParse(<String, dynamic>{
          'hiredOn': '2026-12-06', 'milestones': <Object?>[_offerOne('o1', amount)],
        })!, today: '2026-12-15'));
        expect(_said(tester, 'offerMilestoneAmount-o1'), label);
      });
    }

    testWidgets('THE CHAT\'S CHANGE CARD: the milestone as it stands now says «4,500.50 ريال», and the change line says «4,600 ريال بدلًا من 4,500.50 ريال»: one amount, one figure', (WidgetTester tester) async {
      await _pumpCard(tester, _askCard(_ask('change', values: _vals(amount: 4600), was: _vals(amount: 4500.50))));
      expect(find.text('1 – 20 ديسمبر · 4,500.50 ريال'), findsOneWidget, reason: 'named by what it says now');
      expect(find.text('المبلغ: 4,600 ريال بدلًا من 4,500.50 ريال'), findsOneWidget);
      expect(find.textContaining('4,501'), findsNothing);
    });

    testWidgets('THE OFFER\'S CARD with three milestones says each its own halalas', (WidgetTester tester) async {
      await _pumpCard(tester, OfferMilestonesCard(messageId: 'm1', card: OfferMilestones.tryParse(<String, dynamic>{
        'hiredOn': '2026-12-06', 'milestones': <Object?>[_offerOne('o1', 4500.50), _offerOne('o2', 4500), _offerOne('o3', 0.5)],
      })!, today: '2026-12-15'));
      expect(<String>[for (final String id in <String>['o1', 'o2', 'o3']) _said(tester, 'offerMilestoneAmount-$id')], <String>['4,500.50 ريال', '4,500 ريال', '0.50 ريال']);
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------------------------
  group('F1 (fix round 1): the boxes are HELD while the send is in flight, as the day buttons are, so a refusal that lands is about the text that was sent', () {
    // The sheet opens on «التبليط», «تمديدات المياه», 4500; the amount is made 4600 so the send is a change, and the send waits on [gate].
    Future<(List<MilestoneValues>, Completer<ProjectMilestones>)> inFlight(WidgetTester tester) async {
      final Completer<ProjectMilestones> gate = Completer<ProjectMilestones>();
      final List<MilestoneValues> sent = await _openSheet(tester, gate: gate);
      await _type(tester, _amountBox, '4600');
      await tester.ensureVisible(_key('milestoneSheetSend'));
      await tester.pump();
      await tester.tap(_key('milestoneSheetSend'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(find.byType(CircularProgressIndicator), findsOneWidget, reason: 'CONTROL: the send is in flight');
      expect(sent.length, 1, reason: 'CONTROL: it reached the door once');
      return (sent, gate);
    }

    Future<void> land(WidgetTester tester, Completer<ProjectMilestones> gate, Object error) async {
      gate.completeError(error);
      await _frames(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'CONTROL: the send landed');
    }

    String boxText(WidgetTester tester, Finder box) => tester.widget<TextField>(box).controller!.text;

    for (final (String name, Finder box, String sentText, String typed) in <(String, Finder, String, String)>[
      ('the title', _titleBox, 'التبليط', 'التبليط والسباكة'),
      ('the details', _detailsBox, 'تمديدات المياه', 'تمديدات المياه والصرف'),
      ('the amount', _amountBox, '4600', '4700'),
    ]) {
      testWidgets('HELD: typing into $name while the send is in flight changes nothing (the text stays, no line moves); once the send has landed, typing works again and takes the foot away', (WidgetTester tester) async {
        final (List<MilestoneValues> sent, Completer<ProjectMilestones> gate) = await inFlight(tester);
        expect(tester.widget<TextField>(box).readOnly, isTrue, reason: '$name is held while sending');
        await _type(tester, box, typed);
        expect(boxText(tester, box), sentText, reason: 'typing into $name in flight changes nothing');
        expect(_inView(), isEmpty, reason: 'no line moved');
        expect(sent.length, 1, reason: 'typing sends nothing');
        await land(tester, gate, _conflict('open_ask'));
        expect(_inView(), <String>[_openAskFoot], reason: 'the refusal\'s one line, about what was sent');
        expect(boxText(tester, box), sentText, reason: '$name still holds the text that was sent');
        expect(tester.widget<TextField>(box).readOnly, isFalse, reason: 'held only while sending');
        await _type(tester, box, typed);
        expect(boxText(tester, box), typed, reason: 'after the send, typing into $name works again');
        expect(_inView(), isEmpty, reason: 'and takes the foot away, as before');
      });
    }

    testWidgets('P0 CONTROL: while the send is in flight the three boxes and both day buttons are held; before it and after it the boxes are free', (WidgetTester tester) async {
      final Completer<ProjectMilestones> gate = Completer<ProjectMilestones>();
      await _openSheet(tester, gate: gate);
      for (final Finder box in <Finder>[_titleBox, _detailsBox, _amountBox]) {
        expect(tester.widget<TextField>(box).readOnly, isFalse, reason: 'CONTROL: free before the send');
      }
      await _type(tester, _amountBox, '4600');
      await tester.ensureVisible(_key('milestoneSheetSend'));
      await tester.pump();
      await tester.tap(_key('milestoneSheetSend'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      for (final Finder box in <Finder>[_titleBox, _detailsBox, _amountBox]) {
        expect(tester.widget<TextField>(box).readOnly, isTrue, reason: 'held in flight');
      }
      expect(tester.widget<OutlinedButton>(_key('milestoneStarts')).onPressed, isNull);
      expect(tester.widget<OutlinedButton>(_key('milestoneEnds')).onPressed, isNull);
      await _frames(tester);
      gate.completeError(_conflict('open_ask'));
      await _frames(tester);
      for (final Finder box in <Finder>[_titleBox, _detailsBox, _amountBox]) {
        expect(tester.widget<TextField>(box).readOnly, isFalse, reason: 'free again after the send');
      }
    });

    testWidgets('P1 A LINE THE PERSON STILL NEEDS: «4,5» typed in flight is not taken, so the box holds 4600 and says nothing, and the door\'s bad_title lands as the one line, under the title that was sent', (WidgetTester tester) async {
      final (_, Completer<ProjectMilestones> gate) = await inFlight(tester);
      await _type(tester, _amountBox, '4,5');
      expect(boxText(tester, _amountBox), '4600', reason: '«4,5» was not taken');
      expect(_inView(), isEmpty, reason: 'so no sentence stands for it');
      await land(tester, gate, _field('bad_title', 'title'));
      expect(_inView(), <String>[_badTitle]);
      expect(_under(tester, _titleBox), _badTitle);
      expect(boxText(tester, _titleBox), 'التبليط', reason: 'the refusal is about the title that was sent, which is the title in the box');
      expect(boxText(tester, _amountBox), '4600');
      expect(_under(tester, _amountBox), isNull);
    });

    testWidgets('P2 A STALE FIELD REFUSAL cannot happen: the title typed in flight is not taken, and the door\'s bad_title lands under the title that was sent', (WidgetTester tester) async {
      final (List<MilestoneValues> sent, Completer<ProjectMilestones> gate) = await inFlight(tester);
      await _type(tester, _titleBox, 'التبليط والسباكة');
      await land(tester, gate, _field('bad_title', 'title'));
      expect(_inView(), <String>[_badTitle]);
      expect(boxText(tester, _titleBox), sent.single.title, reason: 'the title in the box is the title the refusal is about');
    });

    testWidgets('P3 A STALE FOOT cannot happen: the amount typed in flight is not taken, and the 409 lands at the foot about the 4600 that was sent and still stands in the box', (WidgetTester tester) async {
      final (List<MilestoneValues> sent, Completer<ProjectMilestones> gate) = await inFlight(tester);
      await _type(tester, _amountBox, '4700');
      await land(tester, gate, _conflict('open_ask'));
      expect(_inView(), <String>[_openAskFoot]);
      expect(sent.single.amount, 4600);
      expect(boxText(tester, _amountBox), '4600', reason: 'the foot is about the values in the boxes');
    });

    testWidgets('P4 NEVER TWO LINES AT ONCE: «4,5» typed in flight is not taken, so when the 409 lands the foot is the one line (no sentence under the box)', (WidgetTester tester) async {
      final (_, Completer<ProjectMilestones> gate) = await inFlight(tester);
      await _type(tester, _amountBox, '4,5');
      await land(tester, gate, _conflict('open_ask'));
      expect(_inView(), <String>[_openAskFoot]);
      expect(_under(tester, _amountBox), isNull);
    });

    testWidgets('P5 CONTROL (no edit in flight): a 409 lands, the foot is the one line; the first edit after it takes it away', (WidgetTester tester) async {
      final (_, Completer<ProjectMilestones> gate) = await inFlight(tester);
      await land(tester, gate, _conflict('open_ask'));
      expect(_inView(), <String>[_openAskFoot]);
      await _type(tester, _amountBox, '4700');
      expect(_inView(), isEmpty);
    });
  });

  // ----------------------------------------------------------------------------------------------------------------------------------------------------
  group('L1: a refusal never outlives the text it was about', () {
    for (final (String name, Future<void> Function(WidgetTester) edit) in _edits) {
      testWidgets('THE FOOT LINE «$_unchanged» goes with an edit of $name: resend unchanged, the foot says it, one edit, it is gone', (WidgetTester tester) async {
        final List<MilestoneValues> sent = await _openSheet(tester);
        expect(_foot(tester), isNull, reason: 'CONTROL: nothing is said before the first send');
        expect(_inView(), isEmpty);
        await _send(tester);
        expect(sent.length, 0, reason: 'CONTROL: nothing changed, nothing sent');
        expect(_foot(tester), _unchanged, reason: 'CONTROL: the foot says it');
        expect(_inView(), <String>[_unchanged], reason: 'CONTROL: one line in view');
        await tester.pump(const Duration(seconds: 3));
        expect(_inView(), <String>[_unchanged], reason: 'CONTROL: it stays while nothing is edited');
        await edit(tester);
        expect(_foot(tester), isNull, reason: 'an edit of $name takes the foot away');
        expect(_inView(), isEmpty, reason: 'nothing at all is in view');
      });

      testWidgets('A 409 FOOT LINE (open_ask) goes with an edit of $name', (WidgetTester tester) async {
        final List<MilestoneValues> sent = await _openSheet(tester, failures: <Object>[_conflict('open_ask')]);
        await _type(tester, _amountBox, '4600');
        await _send(tester);
        expect(sent.length, 1, reason: 'CONTROL: the send reached the door');
        expect(_foot(tester), _openAskFoot, reason: 'CONTROL: the door\'s sentence is the foot');
        expect(_inView(), <String>[_openAskFoot]);
        await tester.pump(const Duration(seconds: 3));
        expect(_inView(), <String>[_openAskFoot], reason: 'CONTROL: it stays while nothing is edited');
        // The edit: for the amount it is another amount, so the box's text is changed.
        if (name == 'the amount') {
          await _type(tester, _amountBox, '4601');
        } else {
          await edit(tester);
        }
        expect(_foot(tester), isNull, reason: 'an edit of $name takes the 409\'s foot away');
        expect(_inView(), isEmpty);
        expect(sent.length, 1, reason: 'an edit sends nothing');
      });
    }

    testWidgets('THE FOOT NEXT TO THE BOX\'S OWN LINE: resend unchanged, then a digit that names the amount: only the box\'s sentence is in view, the foot is gone', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _openSheet(tester);
      await _send(tester);
      expect(_inView(), <String>[_unchanged]);
      await _type(tester, _amountBox, '4,5');
      expect(_foot(tester), isNull);
      expect(_inView(), <String>[_s1], reason: 'one line: B2\'s live sentence, the foot gone');
      expect(_under(tester, _amountBox), _s1);
      expect(sent.length, 0);
    });

    testWidgets('type ONE digit into the amount (the box says «45000»): the foot is gone, and no sentence is in view because «45000» is readable', (WidgetTester tester) async {
      await _openSheet(tester);
      await _send(tester);
      expect(_inView(), <String>[_unchanged]);
      await _type(tester, _amountBox, '45000');
      expect(_inView(), isEmpty);
    });

    testWidgets('THE AMOUNT\'S LIVE SENTENCE IS B2\'S, unchanged by any of this: a title edit and a date pick leave «4,5»\'s sentence in view, and a send that names it says it once', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _openSheet(tester);
      await _type(tester, _amountBox, '4,5');
      expect(_inView(), <String>[_s1]);
      await _type(tester, _titleBox, 'التبليط والسباكة');
      expect(_inView(), <String>[_s1], reason: 'a title edit takes only the title\'s own refusal away');
      await _type(tester, _detailsBox, 'تمديدات المياه والصرف');
      expect(_inView(), <String>[_s1], reason: 'a details edit too');
      await _pickEnd(tester);
      expect(_inView(), <String>[_s1], reason: 'and a date pick');
      await _send(tester);
      expect(sent.length, 0, reason: 'named: not sent');
      expect(_inView(), <String>[_s1], reason: 'one sentence after the refused send');
      await _type(tester, _amountBox, '4500.5');
      expect(_inView(), isEmpty, reason: 'the amount\'s own edit takes it away, as in B2');
    });

    testWidgets('THE TITLE\'S REFUSAL goes with an edit of the title and comes back at the next send while the title is still bad; no live check in between', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _openSheet(tester);
      await _type(tester, _titleBox, '');
      expect(_inView(), isEmpty, reason: 'no live check of the title: a blank title says nothing until the send');
      await _type(tester, _amountBox, '4600');
      await _send(tester);
      expect(sent.length, 0, reason: 'a blank title is not sent');
      expect(_inView(), <String>[_badTitle]);
      expect(_under(tester, _titleBox), _badTitle);
      await _type(tester, _titleBox, 'ا');
      expect(_under(tester, _titleBox), isNull, reason: 'the stale refusal went with the edit of the title');
      expect(_inView(), isEmpty);
      await _type(tester, _titleBox, '   ');
      expect(_inView(), isEmpty, reason: 'a title still bad says nothing between sends');
      await _send(tester);
      expect(sent.length, 0);
      expect(_inView(), <String>[_badTitle], reason: 'it comes back at the next send, the title being bad');
    });

    testWidgets('THE SERVER\'S TITLE REFUSAL (400 bad_title) stays until the title is edited, and an edit of the DETAILS does not take it away', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _openSheet(tester, failures: <Object>[_field('bad_title', 'title')]);
      await _type(tester, _amountBox, '4600');
      await _send(tester);
      expect(sent.length, 1);
      expect(_inView(), <String>[_badTitle], reason: 'CONTROL: the door\'s refusal is under the title');
      expect(_under(tester, _titleBox), _badTitle);
      await tester.pump(const Duration(seconds: 3));
      expect(_inView(), <String>[_badTitle], reason: 'it stays while the title is not edited');
      await _type(tester, _detailsBox, 'تمديدات المياه والصرف');
      expect(_inView(), <String>[_badTitle], reason: 'the details are another input');
      await _type(tester, _amountBox, '4700');
      expect(_inView(), <String>[_badTitle], reason: 'so is the amount');
      await _type(tester, _titleBox, 'التبليط والسباكة');
      expect(_inView(), isEmpty, reason: 'the title\'s own edit takes it away');
    });

    testWidgets('THE SERVER\'S DETAILS REFUSAL (400 bad_details) goes with an edit of the details, and an edit of the title does not take it away', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _openSheet(tester, failures: <Object>[_field('bad_details', 'details')]);
      await _type(tester, _amountBox, '4600');
      await _send(tester);
      expect(sent.length, 1);
      expect(_inView(), <String>[_badDetails], reason: 'CONTROL: the door\'s refusal is under the details');
      expect(_under(tester, _detailsBox), _badDetails);
      await _type(tester, _titleBox, 'التبليط والسباكة');
      expect(_inView(), <String>[_badDetails], reason: 'the title is another input');
      await _type(tester, _detailsBox, 'تمديدات المياه والصرف');
      expect(_inView(), isEmpty, reason: 'the details\' own edit takes it away');
    });

    testWidgets('THE SERVER\'S AMOUNT REFUSAL (400 bad_amount) stays through an edit of the title and goes with the amount\'s own edit (B2\'s one slot, unchanged)', (WidgetTester tester) async {
      await _openSheet(tester, failures: <Object>[_field('bad_amount', 'amount')]);
      await _type(tester, _amountBox, '4600');
      await _send(tester);
      expect(_inView(), <String>[_badAmount]);
      await _type(tester, _titleBox, 'التبليط والسباكة');
      expect(_inView(), <String>[_badAmount], reason: 'a title edit leaves the amount\'s refusal');
      await _type(tester, _amountBox, '4700');
      expect(_inView(), isEmpty);
    });

    testWidgets('A GENERIC FOOT LINE (no reason the doors name) goes with an edit too, and a field refusal does not become a foot line', (WidgetTester tester) async {
      final List<MilestoneValues> sent = await _openSheet(tester);
      await _type(tester, _amountBox, '4600');
      await _send(tester);
      expect(sent.length, 1);
      expect(_foot(tester), 'حدث خطأ غير متوقع، برجاء المحاولة مرة أخرى', reason: 'CONTROL: a failure no door names is the generic sentence, at the foot');
      await _type(tester, _detailsBox, 'تمديدات المياه والصرف');
      expect(_foot(tester), isNull);
    });
  });
}
