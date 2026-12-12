// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// E2E E8 and E9 (12 Dec 2026), on the milestones page and its sheet, as the e2e walk met them on a deal agreed at 6,100 ريال:
// - E8 (warn only, the recommended option a): a stage of 9,000 ريال was asked and nothing said the sum would pass the price, and the
//   project closed with 2,500 of the 6,100 in any stage. Now the sum line says how it stands against the price, the request waiting
//   on the reader says what accepting it would make the sum, the sheet says it as the amount is typed, and the close's question says
//   the part of the price outside the stages. Nothing is refused for it.
// - E9: the add sheet's picker offered past days, and «تم الإنجاز» on a stage not yet begun said nothing. Now a new stage starts
//   today or later, an edit keeps its own day within reach, and both sides read «لم يبدأ موعد هذه المرحلة بعد» on an early «done».
// Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/milestones_api.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/ui/pages/project_milestones_page.dart';
import 'package:real_state/ui/widgets/milestones/milestone_chat_cards.dart' show closeAskWarning;
import 'package:real_state/ui/widgets/milestones/milestone_sheets.dart';

const String _chat = '01a0c1d2-0000-7000-8000-00000000c581';
const String _name = 'مؤسسة البناء الحديث';

/// The device's day in every test: 15 December 2026.
DateTime _clock() => DateTime(2026, 12, 15, 10);

Map<String, dynamic> _m(String id,
        {String state = 'active',
        String title = 'التبليط',
        String starts = '2026-12-10',
        String ends = '2026-12-20',
        num amount = 2500,
        bool mine = false,
        Map<String, dynamic>? ask}) =>
    <String, dynamic>{
      'id': id, 'title': title, 'details': '', 'startsOn': starts, 'endsOn': ends, 'amount': amount, 'state': state,
      'mine': mine, 'fromOffer': false, 'createdAt': '2026-12-15T07:00:00.000Z', 'ask': ask,
    };

Map<String, dynamic> _ask(String id, String kind, {bool mine = false, Map<String, dynamic>? change}) =>
    <String, dynamic>{'id': id, 'kind': kind, 'mine': mine, 'askedAt': '2026-12-15T08:00:00.000Z', 'change': change};

ProjectMilestones _page(List<Map<String, dynamic>> milestones, {String role = 'customer'}) => ProjectMilestones.tryParse(<String, dynamic>{
      'requestId': '01a0c1d2-0000-7000-8000-00000000a581', 'role': role, 'hire': 'hired', 'otherGone': false,
      'closing': null, 'canReview': false, 'milestones': milestones,
    })!;

class _Store implements MilestoneStore {
  _Store(this.current);

  ProjectMilestones current;
  final List<String> calls = <String>[];

  Future<ProjectMilestones> _answer(String call) async {
    calls.add(call);
    return current;
  }

  static String _v(MilestoneValues v) => '${milestoneDayWire(v.startsOn)} ${milestoneDayWire(v.endsOn)} ${v.amount} ${v.title}';

  @override
  Future<ProjectMilestones> page(String chatId) => _answer('page');
  @override
  Future<ProjectMilestones> propose(String chatId, MilestoneValues values) => _answer('propose ${_v(values)}');
  @override
  Future<ProjectMilestones> change(String milestoneId, MilestoneValues values) => _answer('change $milestoneId ${_v(values)}');
  @override
  Future<ProjectMilestones> askDone(String milestoneId) => _answer('askDone $milestoneId');
  @override
  Future<ProjectMilestones> askRemove(String milestoneId) => _answer('askRemove $milestoneId');
  @override
  Future<ProjectMilestones> askClose(String chatId) => _answer('askClose');
  @override
  Future<ProjectMilestones> answer(String askId, {required bool accept, String reason = '', int? revision}) =>
      _answer('answer $askId ${accept ? 'yes' : 'no'}');
  @override
  Future<ProjectMilestones> withdraw(String askId) => _answer('withdraw $askId');
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The page drawn in the phone's face: the Pixel 6's 411 dp at 2.625.
Future<void> _pump(WidgetTester tester, _Store store, {num? agreedPrice = 6100}) async {
  tester.view
    ..physicalSize = const Size(1080, 2400)
    ..devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: ProjectMilestonesPage(
          chatId: _chat, otherName: _name, projectTitle: 'ترميم مطبخ', agreedPrice: agreedPrice, store: store, clock: _clock,
        ),
      ),
    ),
  ));
  await _frames(tester);
}

Finder _key(String key) => find.byKey(ValueKey<String>(key));

String? _said(WidgetTester tester, String key) => _key(key).evaluate().isEmpty ? null : tester.widget<Text>(_key(key)).data;

/// Every line in a milestone's ask box, in order.
List<String> _askLines(WidgetTester tester, String id) => <String>[
      for (final Text t in tester.widgetList<Text>(find.descendant(of: _key('milestoneAsk-$id'), matching: find.byType(Text)))) t.data ?? '',
    ];

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
  await _frames(tester);
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('E8: the sentences', () {
    test('how the agreed stages stand against the price: under, over, level, no price; halalas kept', () {
      expect(<String?>[
        milestonesAgainstPriceLine(250000, 6100),
        milestonesAgainstPriceLine(700000, 6100),
        milestonesAgainstPriceLine(610000, 6100),
        milestonesAgainstPriceLine(250000, null),
        milestonesAgainstPriceLine(250050, 6100),
      ], <String?>[
        '3,600 ريال من السعر المتفق عليه خارج المراحل',
        'المراحل تتجاوز السعر المتفق عليه بـ 900 ريال',
        null,
        null,
        '3,599.50 ريال من السعر المتفق عليه خارج المراحل',
      ]);
    });

    test('one more stage: said only when it takes the sum past the price', () {
      expect(<String?>[
        milestoneOverPriceLine(250000, 9000, 6100, lead: 'إذا قبلتها'),
        milestoneOverPriceLine(250000, 3600, 6100, lead: 'إذا قبلتها'),
        milestoneOverPriceLine(250000, 3600.01, 6100, lead: 'مع هذه المرحلة'),
        milestoneOverPriceLine(250000, 9000, null, lead: 'إذا قبلتها'),
      ], <String?>[
        'إذا قبلتها يصبح مجموع المراحل 11,500 ريال، أكثر من السعر المتفق عليه 6,100 ريال',
        null,
        'مع هذه المرحلة يصبح مجموع المراحل 6,100.01 ريال، أكثر من السعر المتفق عليه 6,100 ريال',
        null,
      ]);
    });

    test('the agreed sum leaves out every proposal and the stage a change replaces', () {
      final ProjectMilestones page = _page(<Map<String, dynamic>>[
        _m('a', amount: 2500),
        _m('b', state: 'done', amount: 1000.5),
        _m('p', state: 'proposed', amount: 9000, ask: _ask('x', 'add')),
      ]);
      expect(<int>[agreedMilestoneHalalas(page.milestones), agreedMilestoneHalalas(page.milestones, except: 'a')], <int>[350050, 100050]);
    });

    test('the close\'s two questions say the part of the price outside the stages; none with no stage agreed or no price', () {
      final ProjectMilestones closedShort = _page(<Map<String, dynamic>>[_m('a', state: 'done', amount: 2500)]);
      expect(closeAnswerWarning(closedShort, agreedPrice: 6100),
          'إغلاق المشروع نهائي ولا يمكن التراجع عنه. 3,600 ريال من السعر المتفق عليه خارج المراحل.');
      expect(closeAskWarning(closedShort, otherName: 'أحمد', agreedPrice: 6100),
          'انتبه: بعد موافقة \u2068أحمد\u2069 يُغلق المشروع نهائيًا، ولا يمكن التراجع. 3,600 ريال من السعر المتفق عليه خارج المراحل.');
      expect(closeAnswerWarning(closedShort), 'إغلاق المشروع نهائي ولا يمكن التراجع عنه.', reason: 'no price, no money line');
      final ProjectMilestones none = _page(<Map<String, dynamic>>[]);
      expect(closeAskWarning(none, otherName: 'أحمد', agreedPrice: 6100),
          'انتبه: بعد موافقة \u2068أحمد\u2069 يُغلق المشروع نهائيًا، ولا يمكن التراجع. لم تُسجّل مراحل لهذا المشروع.');
      final ProjectMilestones level = _page(<Map<String, dynamic>>[_m('a', state: 'done', amount: 6100)]);
      expect(closeAnswerWarning(level, agreedPrice: 6100), 'إغلاق المشروع نهائي ولا يمكن التراجع عنه.');
    });
  });

  group('E8: the page', () {
    testWidgets('THE E2E CASE: 2,500 agreed of 6,100, a 9,000 stage asked: the sum line says what is outside, the request says the sum it would make', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[
        _m('mAgreed', amount: 2500),
        _m('mAsked', state: 'proposed', title: 'الدهانات', starts: '2026-12-21', ends: '2027-01-05', amount: 9000, ask: _ask('aAdd', 'add')),
      ])));
      expect(<String?>[_said(tester, 'milestonesMoney'), _said(tester, 'milestonesAgainstPrice')], <String?>[
        'مجموع المراحل المتفق عليها 2,500 ريال من السعر المتفق عليه 6,100 ريال',
        '3,600 ريال من السعر المتفق عليه خارج المراحل',
      ]);
      expect(_askLines(tester, 'mAsked'), <String>['إذا قبلتها يصبح مجموع المراحل 11,500 ريال، أكثر من السعر المتفق عليه 6,100 ريال']);
      expect(_key('milestoneAccept-mAsked'), findsOneWidget, reason: 'warn only: the answer is still the reader\'s');
    });

    testWidgets('A REQUEST WITHIN THE PRICE says nothing; the reader\'s OWN request is not warned on the page (the sheet warned when it was typed)', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[
        _m('mAgreed', amount: 2500),
        _m('mFits', state: 'proposed', starts: '2026-12-21', ends: '2026-12-22', amount: 3600, ask: _ask('aFits', 'add')),
        _m('mMine', state: 'proposed', starts: '2026-12-23', ends: '2026-12-24', amount: 9000, mine: true, ask: _ask('aMine', 'add', mine: true)),
      ])));
      expect(_key('milestoneAsk-mFits'), findsNothing, reason: '2,500 + 3,600 is the price exactly');
      expect(_key('milestoneAsk-mMine'), findsNothing);
    });

    testWidgets('A CHANGE that would take the sum past the price says so, counting the new amount in place of the old', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[
        _m('mOther', title: 'السباكة', amount: 2000),
        _m('mChange', title: 'الجبس', amount: 2500, ask: _ask('aChange', 'change', change: <String, dynamic>{
          'title': 'الجبس', 'details': '', 'startsOn': '2026-12-10', 'endsOn': '2026-12-20', 'amount': 5000,
        })),
      ])));
      expect(_askLines(tester, 'mChange'), <String>[
        'المبلغ: 5,000 ريال بدلًا من 2,500 ريال',
        'يبقى الحالي ساريًا حتى توافق',
        'إذا قبلت التعديل يصبح مجموع المراحل 7,000 ريال، أكثر من السعر المتفق عليه 6,100 ريال',
      ]);
      expect(_said(tester, 'milestonesAgainstPrice'), '1,600 ريال من السعر المتفق عليه خارج المراحل', reason: 'the change is not agreed yet');
    });

    testWidgets('OVER AND LEVEL: past the price the line says by how much; level, or with no price, there is no line', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[_m('a', amount: 4000), _m('b', title: 'السباكة', amount: 3000)])));
      expect(_said(tester, 'milestonesAgainstPrice'), 'المراحل تتجاوز السعر المتفق عليه بـ 900 ريال');
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[_m('a', amount: 6100)])));
      expect(_key('milestonesAgainstPrice'), findsNothing);
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[_m('a', amount: 2500)])), agreedPrice: null);
      expect(<String?>[_said(tester, 'milestonesMoney'), _said(tester, 'milestonesAgainstPrice')], <String?>['مجموع المراحل المتفق عليها 2,500 ريال', null]);
    });
  });

  group('E8 and E9: the sheet', () {
    testWidgets('ADD: past days are greyed out; the over-the-price line follows the amount typed; the stage is still sent', (WidgetTester tester) async {
      final _Store store = _Store(_page(<Map<String, dynamic>>[_m('mAgreed', amount: 2500)], role: 'contractor'));
      await _pump(tester, store);
      await _tap(tester, _key('milestonesAdd'));
      await _tap(tester, _key('milestoneStarts'));
      expect(tester.widget<DatePickerDialog>(find.byType(DatePickerDialog)).firstDate, DateTime(2026, 12, 15), reason: 'a day before today could be picked');
      await _tap(tester, find.text('تم'));
      await _tap(tester, _key('milestoneEnds'));
      expect(tester.widget<DatePickerDialog>(find.byType(DatePickerDialog)).firstDate, DateTime(2026, 12, 15));
      await _tap(tester, find.text('تم'));
      await tester.enterText(_key('milestoneTitle'), 'الدهانات');
      await tester.enterText(_key('milestoneAmount'), '3600');
      await _frames(tester);
      expect(_key('milestoneOverPrice'), findsNothing, reason: 'the price exactly');
      await tester.enterText(_key('milestoneAmount'), '9000');
      await _frames(tester);
      expect(_said(tester, 'milestoneOverPrice'), 'مع هذه المرحلة يصبح مجموع المراحل 11,500 ريال، أكثر من السعر المتفق عليه 6,100 ريال');
      await _tap(tester, _key('milestoneSheetSend'));
      expect(store.calls, contains('propose 2026-12-15 2026-12-15 9000 الدهانات'), reason: 'warn only: the stage is sent');
    });

    testWidgets('CHANGE: an agreed stage that began on the 10th keeps its own start within reach; its end, today; the line counts the new amount in place of the old', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[
        _m('mOther', title: 'السباكة', amount: 2000),
        _m('mEdit', title: 'الجبس', starts: '2026-12-10', ends: '2026-12-20', amount: 2500),
      ], role: 'contractor')));
      await _tap(tester, _key('milestoneEdit-mEdit'));
      await _tap(tester, _key('milestoneStarts'));
      expect(tester.widget<DatePickerDialog>(find.byType(DatePickerDialog)).firstDate, DateTime(2026, 12, 10));
      await _tap(tester, find.text('إلغاء'));
      await _tap(tester, _key('milestoneEnds'));
      expect(tester.widget<DatePickerDialog>(find.byType(DatePickerDialog)).firstDate, DateTime(2026, 12, 15));
      await _tap(tester, find.text('إلغاء'));
      expect(_key('milestoneOverPrice'), findsNothing, reason: '2,000 + 2,500 is within the price');
      await tester.enterText(_key('milestoneAmount'), '4200');
      await _frames(tester);
      expect(_said(tester, 'milestoneOverPrice'), 'مع هذه المرحلة يصبح مجموع المراحل 6,200 ريال، أكثر من السعر المتفق عليه 6,100 ريال');
    });
  });

  group('E9: «تم الإنجاز» before the first day', () {
    testWidgets('THE ASKER is told before the request goes, and it still goes', (WidgetTester tester) async {
      final _Store store = _Store(_page(<Map<String, dynamic>>[_m('mLater', starts: '2026-12-20', ends: '2026-12-31')], role: 'contractor'));
      await _pump(tester, store);
      await _tap(tester, _key('milestoneDone-mLater'));
      expect(find.text('لم يبدأ موعد هذه المرحلة بعد: تبدأ 20 ديسمبر. نرسل إلى \u2068$_name\u2069 طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة \u2068$_name\u2069.'),
          findsOneWidget);
      await _tap(tester, _key('milestoneConfirmYes'));
      expect(store.calls.last, 'askDone mLater');
    });

    testWidgets('A STAGE UNDER WAY asks as before, with no such line', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[_m('mNow', starts: '2026-12-15', ends: '2026-12-31')], role: 'contractor')));
      await _tap(tester, _key('milestoneDone-mNow'));
      expect(find.text('نرسل إلى \u2068$_name\u2069 طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة \u2068$_name\u2069.'), findsOneWidget);
    });

    testWidgets('THE CONFIRMER reads it under the request, and the answer is still theirs', (WidgetTester tester) async {
      await _pump(tester, _Store(_page(<Map<String, dynamic>>[
        _m('mLater', starts: '2027-01-03', ends: '2027-01-09', ask: _ask('aDone', 'done')),
        _m('mBegun', title: 'السباكة', starts: '2026-12-01', ends: '2026-12-09', ask: _ask('aDone2', 'done')),
      ])));
      expect(_askLines(tester, 'mLater'), <String>['من \u2068$_name\u2069: هذه المرحلة اكتملت. هل تؤكد؟', 'لم يبدأ موعد هذه المرحلة بعد: تبدأ 3 يناير 2027']);
      expect(_askLines(tester, 'mBegun'), <String>['من \u2068$_name\u2069: هذه المرحلة اكتملت. هل تؤكد؟']);
      expect(_key('milestoneAccept-mLater'), findsOneWidget);
    });
  });
}
