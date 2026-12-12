// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MILESTONES PAGE (design D; the owner, 17 and 18 Nov 2026, first-hand: «the page = a timeline with plain dots», «sorted latest
// first», never a count and never a numbered stepper; «edit should be accepted by both sides»; «yes both sides should agree» on a
// removal). Drawn from the page the server answers, as sent; each reader's words and buttons; every step through the store, its
// answer drawn; a «no» with its reason; the close answered with a second «cannot be undone»; the add and edit sheet's checks, in the
// door's own units; a refusal said where it belongs; a push read again. Every word expected is written out here, never read from
// the code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/milestones_api.dart';
import 'package:real_state/data/models/project_milestones.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/ui/pages/project_milestones_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const String _chat = '01a0c1d2-0000-7000-8000-00000000c481';
const String _name = 'مؤسسة البناء الحديث';

/// The name as the page SAYS it inside a sentence: ONE isolate (offrw N2), spelled with the escapes and never built with `isolated()`.
const String _nameIso = '\u2068مؤسسة البناء الحديث\u2069';

/// The device's day in every test: 15 December 2026.
DateTime _clock() => DateTime(2026, 12, 15, 10);

Map<String, dynamic> _m(
  String id, {
  String state = 'active',
  String title = 'التبليط',
  String starts = '2026-12-10',
  String ends = '2026-12-20',
  num amount = 12000,
  bool mine = false,
  bool fromOffer = false,
  Map<String, dynamic>? ask,
}) =>
    <String, dynamic>{
      'id': id, 'title': title, 'details': '', 'startsOn': starts, 'endsOn': ends, 'amount': amount, 'state': state,
      'mine': mine, 'fromOffer': fromOffer, 'createdAt': '2026-12-15T07:00:00.000Z', 'ask': ask,
    };

Map<String, dynamic> _ask(String id, String kind, {bool mine = false, Map<String, dynamic>? change}) =>
    <String, dynamic>{'id': id, 'kind': kind, 'mine': mine, 'askedAt': '2026-12-15T08:00:00.000Z', 'change': change};

ProjectMilestones _page(List<Map<String, dynamic>> milestones,
        {String hire = 'hired', bool otherGone = false, Map<String, dynamic>? closing, String role = 'customer'}) =>
    ProjectMilestones.tryParse(<String, dynamic>{
      'requestId': '01a0c1d2-0000-7000-8000-00000000a481', 'role': role, 'hire': hire, 'otherGone': otherGone,
      'closing': closing, 'canReview': false, 'milestones': milestones,
    })!;

/// Every milestone a reader can meet, latest first (the server's order; the page draws them earliest first).
List<Map<String, dynamic>> _all() => <Map<String, dynamic>>[
      _m('mProposedTheirs', state: 'proposed', title: 'الدهانات', starts: '2027-02-01', ends: '2027-02-10', ask: _ask('aAdd', 'add')),
      _m('mProposedMine', state: 'proposed', title: 'الإنارة', starts: '2027-01-20', ends: '2027-01-25', mine: true,
          ask: _ask('aMine', 'add', mine: true)),
      _m('mUpcoming', title: 'السباكة', starts: '2027-01-05', ends: '2027-01-09'),
      _m('mChange', title: 'الجبس', starts: '2026-12-12', ends: '2026-12-30', ask: _ask('aChange', 'change', change: <String, dynamic>{
        'title': 'الجبس', 'details': '', 'startsOn': '2026-12-12', 'endsOn': '2026-12-30', 'amount': 13500,
      })),
      _m('mDoneMine', title: 'العزل', starts: '2026-12-11', ends: '2026-12-14', ask: _ask('aDone', 'done', mine: true)),
      _m('mRemove', title: 'التكييف', starts: '2026-12-10', ends: '2026-12-12', ask: _ask('aRemove', 'remove')),
      _m('mActive', fromOffer: true, starts: '2026-12-01', ends: '2026-12-20'),
      _m('mDone', state: 'done', title: 'التكسير والإزالة', starts: '2026-11-20', ends: '2026-11-25', fromOffer: true),
    ];

/// The store: records every call as a line; answers [next] when set (once), else the page it holds; refuses with [refuse] once.
class _Store implements MilestoneStore {
  _Store(this.current);

  ProjectMilestones current;
  ProjectMilestones? next;
  Object? refuse;
  final List<String> calls = <String>[];

  /// Held open, a read answers what was current when it was asked, once released; a step waits the same way.
  Completer<void>? readGate;
  Completer<void>? stepGate;

  Future<ProjectMilestones> _answer(String call) async {
    calls.add(call);
    if (call == 'page') {
      final ProjectMilestones asked = current;
      if (readGate != null) await readGate!.future;
      return asked;
    }
    if (stepGate != null) await stepGate!.future;
    final Object? no = refuse;
    if (no != null && call != 'page') {
      refuse = null;
      throw no;
    }
    if (next != null && call != 'page') {
      current = next!;
      next = null;
    }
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
      _answer('answer $askId ${accept ? 'yes' : 'no $reason'}${revision == null ? '' : ' r$revision'}');
  @override
  Future<ProjectMilestones> withdraw(String askId) => _answer('withdraw $askId');
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, _Store store, {num? agreedPrice = 95000, DateTime Function() clock = _clock}) async {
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
          chatId: _chat, otherName: _name, projectTitle: 'ترميم مطبخ كامل', agreedPrice: agreedPrice, store: store, clock: clock,
        ),
      ),
    ),
  ));
  await _frames(tester);
}

Finder _key(String key) => find.byKey(ValueKey<String>(key));
Finder _in(String key, String text) => find.descendant(of: _key(key), matching: find.text(text), matchRoot: true);
Finder _inAny(String key, Pattern text) =>
    find.descendant(
        of: _key(key), matching: find.byWidgetPredicate((Widget w) => w is Text && (w.data ?? '').contains(text)), matchRoot: true);

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await tester.pump();
  await tester.tap(f);
  await _frames(tester);
}

/// Every word the page draws.
List<String> _words(WidgetTester tester) => <String>[
      for (final Text t in tester.widgetList<Text>(find.byType(Text))) t.data ?? t.textSpan?.toPlainText() ?? '',
    ];

const List<String> _everyButton = <String>['Accept', 'Reject', 'Withdraw', 'Edit', 'Done', 'Remove'];

void main() {
  testWidgets('THE TIMELINE: the earliest start first (the owner, 22 Nov 2026, «9-fix it»), though the server sent them latest '
      'first; a plain dot each, and never a count or a numbered step',
      (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    expect(store.calls, <String>['page']);
    expect(find.text('مراحل المشروع'), findsOneWidget);
    expect(find.text('بخصوص المشروع: ترميم مطبخ كامل'), findsOneWidget);
    // _all() is latest first, every start day its own: drawn, it runs the other way.
    final List<Map<String, dynamic>> earliest = _all().reversed.toList();
    final List<double> tops = <double>[
      for (final Map<String, dynamic> m in earliest) tester.getTopLeft(_key('milestone-${m['id']}')).dy,
    ];
    for (int i = 1; i < tops.length; i++) {
      expect(tops[i], greaterThan(tops[i - 1]), reason: 'drawn by the start day, earliest first: ${earliest[i]['id']}');
    }
    expect(tops.first, lessThan(tester.getTopLeft(_key('milestone-mProposedTheirs')).dy),
        reason: 'November\'s «التكسير والإزالة» above February\'s «الدهانات»');
    expect(find.byType(Stepper), findsNothing);
    for (final String w in _words(tester)) {
      expect(RegExp(r'[0-9٠-٩]+\s*(من|/|of)\s*[0-9٠-٩]+').hasMatch(w), isFalse, reason: 'a count: «$w»');
      expect(RegExp(r'(المرحلة|مرحلة)\s*[0-9٠-٩]').hasMatch(w), isFalse, reason: 'a numbered step: «$w»');
    }
    // The foot is money, not a count: every agreed milestone's amount, and the price the customer accepted.
    expect(find.text('مجموع المراحل المتفق عليها 72,000 ريال من السعر المتفق عليه 95,000 ريال'), findsOneWidget);
  });

  testWidgets('THE WORDS each milestone says to its reader: what waits on whom, by name; where it stands; «من العرض»; a change\'s '
      'old and new', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    const Map<String, String> chips = <String, String>{
      'mProposedTheirs': 'بانتظار موافقتك',
      'mProposedMine': 'بانتظار موافقة $_nameIso',
      'mUpcoming': 'قادمة',
      'mChange': 'تعديل بانتظار موافقتك',
      'mDoneMine': 'بانتظار تأكيد $_nameIso',
      'mRemove': 'حذف بانتظار موافقتك',
      'mActive': 'جارية',
      'mDone': 'مكتملة',
    };
    for (final MapEntry<String, String> e in chips.entries) {
      expect(_in('milestoneChip-${e.key}', e.value), findsOneWidget, reason: e.key);
    }
    expect(_in('milestoneWhen-mActive', '1 – 20 ديسمبر · 12,000 ريال'), findsOneWidget);
    expect(_in('milestoneWhen-mProposedTheirs', '1 – 10 فبراير 2027 · 12,000 ريال'), findsOneWidget, reason: 'another year');
    expect(_in('milestoneSub-mActive', 'تنتهي 20 ديسمبر · من العرض'), findsOneWidget);
    expect(_in('milestoneSub-mUpcoming', 'تبدأ 5 يناير'), findsOneWidget);
    expect(_in('milestoneSub-mDone', 'من العرض'), findsOneWidget);
    expect(_inAny('milestoneSub-mProposedTheirs', 'مقترحة من $_nameIso'), findsOneWidget);
    expect(_inAny('milestoneSub-mProposedMine', 'اقترحتها'), findsOneWidget);
    expect(_in('milestoneAsk-mChange', 'المبلغ: 13,500 ريال بدلًا من 12,000 ريال'), findsOneWidget);
    expect(_in('milestoneAsk-mChange', 'يبقى الحالي ساريًا حتى توافق'), findsOneWidget);
    expect(_in('milestoneAsk-mRemove', 'طلب حذف هذه المرحلة من $_nameIso'), findsOneWidget);
    expect(_key('milestoneAsk-mDoneMine'), findsNothing, reason: 'my own «تم الإنجاز»: the chip says it');
  });

  testWidgets('THE BUTTONS each reader has on each milestone, and none at all on a page that is history', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    const Map<String, List<String>> has = <String, List<String>>{
      'mProposedTheirs': <String>['Accept', 'Reject'],
      'mProposedMine': <String>['Edit', 'Withdraw'],
      'mUpcoming': <String>['Done', 'Edit', 'Remove'],
      'mChange': <String>['Accept', 'Reject'],
      'mDoneMine': <String>['Withdraw'],
      'mRemove': <String>['Accept', 'Reject'],
      'mActive': <String>['Done', 'Edit', 'Remove'],
      'mDone': <String>[],
    };
    for (final MapEntry<String, List<String>> e in has.entries) {
      for (final String b in _everyButton) {
        expect(_key('milestone$b-${e.key}'), e.value.contains(b) ? findsOneWidget : findsNothing, reason: '${e.key} $b');
      }
    }
    expect(_in('milestoneAccept-mChange', 'قبول التعديل'), findsOneWidget);
    expect(_in('milestoneAccept-mRemove', 'قبول الحذف'), findsOneWidget);
    expect(_in('milestoneAccept-mProposedTheirs', 'قبول'), findsOneWidget);
    expect(_key('milestonesAdd'), findsOneWidget);
    expect(_key('milestonesReadOnly'), findsNothing);

    for (final (String label, ProjectMilestones page, String said) in <(String, ProjectMilestones, String)>[
      ('closed', _page(_all(), hire: 'done'), 'أُغلق المشروع، والمراحل للاطلاع فقط'),
      ('cancelled', _page(_all(), hire: 'cancelled'), 'أُلغي المشروع، والمراحل للاطلاع فقط'),
      ('gone', _page(_all(), otherGone: true), 'حساب الطرف الآخر لم يعد متاحًا، والمراحل للاطلاع فقط'),
      ('a hire not known', _page(_all(), hire: 'paused'), 'المراحل للاطلاع فقط'),
    ]) {
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, _Store(page));
      expect(_in('milestonesReadOnly', said), findsOneWidget, reason: label);
      for (final Map<String, dynamic> m in _all()) {
        for (final String b in _everyButton) {
          expect(_key('milestone$b-${m['id']}'), findsNothing, reason: '$label ${m['id']} $b');
        }
      }
      expect(_key('milestonesAdd'), findsNothing, reason: label);
      expect(_key('milestone-mActive'), findsOneWidget, reason: '$label: the history is still drawn');
    }
  });

  testWidgets('ONCE THE HIRE HAS ENDED (closed, finished or cancelled; audit 18 Nov, lanes 2-4): nothing waits on anyone — no '
      'close box, no «بانتظار…», no «هل تؤكد؟»; an agreed milestone not done reads «لم تكتمل», a proposal never agreed «لم '
      'تُعتمد», a request left open «انتهى المشروع قبل الرد»', (WidgetTester tester) async {
    const Map<String, String> chips = <String, String>{
      'mProposedTheirs': 'لم تُعتمد',
      'mProposedMine': 'لم تُعتمد',
      'mUpcoming': 'لم تكتمل',
      'mChange': 'لم تكتمل',
      'mDoneMine': 'لم تكتمل',
      'mRemove': 'لم تكتمل',
      'mActive': 'لم تكتمل',
      'mDone': 'مكتملة',
    };
    for (final String hire in <String>['done', 'cancelled']) {
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, _Store(_page(_all(), hire: hire, closing: _ask('aClose', 'close', mine: true))));
      for (final MapEntry<String, String> e in chips.entries) {
        expect(_in('milestoneChip-${e.key}', e.value), findsOneWidget, reason: '$hire ${e.key}');
      }
      expect(_key('milestonesClosing'), findsNothing, reason: '$hire: a close asked before the end waits on nobody');
      expect(_words(tester).where((String w) => w.contains('بانتظار')), isEmpty, reason: hire);
      expect(_words(tester).where((String w) => w.contains('هل تؤكد')), isEmpty, reason: hire);
      for (final String id in <String>['mChange', 'mDoneMine', 'mRemove', 'mProposedTheirs']) {
        expect(_key('milestoneAsk-$id'), findsNothing, reason: '$hire $id');
        expect(_in('milestoneAskEnded-$id', 'انتهى المشروع قبل الرد'), findsOneWidget, reason: '$hire $id');
      }
      expect(_key('milestoneAskEnded-mActive'), findsNothing, reason: '$hire: nothing was asked of it');
      expect(_in('milestoneSub-mActive', 'من العرض'), findsOneWidget, reason: '$hire: no «تنتهي» on a hire that ended');
    }
  });

  testWidgets('A DATE THE HIRE MOVED (0503; the owner, 20 Nov 2026: «keep it but add a hint beside it shifted to this date '
      'because the offer is accepted at this time»): the hint beside it, naming the hire\'s day; none beside one that did not move, '
      'and none without the day it names', (WidgetTester tester) async {
    ProjectMilestones page(String hiredOn) => ProjectMilestones.tryParse(<String, dynamic>{
          'requestId': '01a0c1d2-0000-7000-8000-00000000a481', 'role': 'contractor', 'hire': 'hired', 'otherGone': false,
          'closing': null, 'canReview': false, 'hiredOn': hiredOn,
          'milestones': <Map<String, dynamic>>[
            <String, dynamic>{..._m('mMoved', fromOffer: true, starts: '2026-12-10', ends: '2026-12-20'), 'offeredEndsOn': '2026-12-12'},
            _m('mStill', fromOffer: true, title: 'التكسير', starts: '2026-12-01', ends: '2026-12-09'),
          ],
        })!;
    expect(<Object?>[page('2026-12-08').hiredOn, page('2026-12-32').hiredOn, page('').hiredOn], <Object?>['2026-12-08', '', '']);
    expect(<Object?>[for (final ProjectMilestone m in page('2026-12-08').milestones) '${m.id} ${m.offeredEndsOn}'],
        <Object?>['mStill null', 'mMoved ${DateTime(2026, 12, 12)}'], reason: 'earliest first: «التكسير» on the 1st, then the 10th');
    final _Store store = _Store(page('2026-12-08'));
    await _pump(tester, store);
    expect(_in('milestoneWhen-mMoved', '10 – 20 ديسمبر · 12,000 ريال'), findsOneWidget, reason: 'CONTROL: the milestone is drawn');
    expect(_in('milestoneMoved-mMoved', 'نُقل إلى هذا التاريخ لأن العرض قُبل في 8 ديسمبر'), findsOneWidget);
    expect(tester.getRect(_key('milestoneMoved-mMoved')).top, greaterThanOrEqualTo(tester.getRect(_key('milestoneWhen-mMoved')).bottom),
        reason: 'beside its dates: under them');
    expect(_key('milestoneWhen-mStill'), findsOneWidget);
    expect(_key('milestoneMoved-mStill'), findsNothing, reason: 'its dates did not move');

    // A hire of another year says its year; a page that names no hire day draws no hint.
    for (final (String hired, String? said) in <(String, String?)>[
      ('2025-12-30', 'نُقل إلى هذا التاريخ لأن العرض قُبل في 30 ديسمبر 2025'),
      ('', null),
    ]) {
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, _Store(page(hired)));
      expect(_key('milestoneWhen-mMoved'), findsOneWidget, reason: 'CONTROL $hired');
      if (said == null) {
        expect(_key('milestoneMoved-mMoved'), findsNothing, reason: 'no day to name');
      } else {
        expect(_in('milestoneMoved-mMoved', said), findsOneWidget);
      }
    }
  });

  testWidgets('A MILESTONE PAST ITS LAST DAY, agreed and not confirmed done, is late: «متأخرة», «انتهى موعدها 12 ديسمبر» — '
      'never «جارية · تنتهي» for a day gone; its last day itself is still «جارية»', (WidgetTester tester) async {
    await _pump(tester, _Store(_page(<Map<String, dynamic>>[
      _m('mToday', title: 'السباكة', starts: '2026-12-10', ends: '2026-12-15'),
      _m('mLate', starts: '2026-12-01', ends: '2026-12-12'),
    ])));
    expect(_in('milestoneChip-mLate', 'متأخرة'), findsOneWidget);
    expect(_in('milestoneSub-mLate', 'انتهى موعدها 12 ديسمبر'), findsOneWidget);
    expect(_in('milestoneChip-mToday', 'جارية'), findsOneWidget);
    expect(_in('milestoneSub-mToday', 'تنتهي 15 ديسمبر'), findsOneWidget);
  });

  // The offer plan, §14.10: the page's day, and its add sheet's, are Riyadh's — the day the server's doors count from — whatever
  // zone the phone is set to. At 21:30 UTC on 15 December it is half past midnight on the 16th in Riyadh, and still the 15th on
  // a phone west of it (this suite's machine runs on CET), where the phone's own day used to answer.
  testWidgets('THE DAY IS RIYADH\'S (plan §14.10): half past midnight there, the 15th is gone — a milestone that ended on it is '
      'late, one starting on the 16th is under way, and the add sheet opens on the 16th and sends it', (WidgetTester tester) async {
    final _Store store = _Store(_page(<Map<String, dynamic>>[
      _m('mEnded', title: 'السباكة', starts: '2026-12-10', ends: '2026-12-15'),
      _m('mStarts', starts: '2026-12-16', ends: '2026-12-20'),
    ]));
    store.next = _page(<Map<String, dynamic>>[_m('mNew', state: 'proposed', mine: true, ask: _ask('aNew', 'add', mine: true))]);
    await _pump(tester, store, clock: () => DateTime.utc(2026, 12, 15, 21, 30));
    expect(_in('milestoneChip-mEnded', 'متأخرة'), findsOneWidget, reason: 'its last day was yesterday in Riyadh');
    expect(_in('milestoneChip-mStarts', 'جارية'), findsOneWidget, reason: 'it starts today in Riyadh');
    await _tap(tester, _key('milestonesAdd'));
    await _tap(tester, _key('milestoneStarts'));
    final DatePickerDialog picker = tester.widget<DatePickerDialog>(find.byType(DatePickerDialog));
    // E9: a new milestone starts today or later, so the earliest day is Riyadh's today itself.
    expect(<DateTime?>[picker.initialDate, picker.firstDate], <DateTime>[
      DateTime(2026, 12, 16),
      DateTime(2026, 12, 16),
    ], reason: 'the picker opens on Riyadh\'s today, and no day before it can be picked');
    await _tap(tester, find.text('تم'));
    await _tap(tester, _key('milestoneEnds'));
    await _tap(tester, find.text('تم'));
    await tester.enterText(_key('milestoneTitle'), 'التبليط');
    await tester.enterText(_key('milestoneAmount'), '5000');
    await _tap(tester, _key('milestoneSheetSend'));
    expect(store.calls, contains('propose 2026-12-16 2026-12-16 5000 التبليط'), reason: 'the day sent is Riyadh\'s');
  });

  testWidgets('A YES is one tap, and the page it answers is drawn', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    store.next = _page(<Map<String, dynamic>>[_m('mProposedTheirs', title: 'الدهانات', starts: '2027-02-01', ends: '2027-02-10')]);
    await _pump(tester, store);
    await _tap(tester, _key('milestoneAccept-mProposedTheirs'));
    expect(store.calls, <String>['page', 'answer aAdd yes']);
    expect(_in('milestoneChip-mProposedTheirs', 'قادمة'), findsOneWidget, reason: 'agreed now, as the answer says');
    expect(_key('milestone-mActive'), findsNothing, reason: 'the page answered, not the one before');
  });

  testWidgets('A NO carries its reason: none is said and nothing sent; the reason goes trimmed, bounded in code points',
      (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    store.next = _page(<Map<String, dynamic>>[_m('mActive')]);
    await _pump(tester, store);
    await _tap(tester, _key('milestoneReject-mProposedTheirs'));
    expect(_in('milestoneReasonHeading', 'رفض المرحلة'), findsOneWidget);
    await _tap(tester, _key('milestoneReasonSend'));
    expect(find.text('اكتب سبب الرفض'), findsOneWidget);
    await tester.enterText(_key('milestoneReason'), '   ');
    await _tap(tester, _key('milestoneReasonSend'));
    expect(find.text('اكتب سبب الرفض'), findsOneWidget, reason: 'blanks are no reason');
    expect(store.calls, <String>['page']);
    // 150 thumbs with a skin tone: 300 code points, 600 UTF-16 units, 150 letters as a reader sees them. The field keeps 280
    // code points: 140 of them.
    await tester.enterText(_key('milestoneReason'), '👍🏽' * 150);
    await tester.pump();
    final TextField field = tester.widget<TextField>(_key('milestoneReason'));
    expect(codePointCount(field.controller!.text), 280);
    await tester.enterText(_key('milestoneReason'), '  ليست ضمن الاتفاق  ');
    await _tap(tester, _key('milestoneReasonSend'));
    expect(store.calls, <String>['page', 'answer aAdd no ليست ضمن الاتفاق']);
    expect(_key('milestoneReasonHeading'), findsNothing, reason: 'the sheet closed');
    expect(_key('milestone-mProposedTheirs'), findsNothing, reason: 'the page it answered');
    // Each kind's own words.
    store.current = _page(_all());
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, store);
    for (final (String id, String no, String heading) in <(String, String, String)>[
      ('mChange', 'رفض مع السبب', 'رفض التعديل'),
      ('mRemove', 'رفض مع السبب', 'رفض الحذف'),
    ]) {
      expect(_in('milestoneReject-$id', no), findsOneWidget, reason: id);
      await _tap(tester, _key('milestoneReject-$id'));
      expect(_in('milestoneReasonHeading', heading), findsOneWidget, reason: id);
      await tester.tapAt(const Offset(10, 10));
      await _frames(tester);
    }
  });

  testWidgets('«تم الإنجاز» and «حذف المرحلة» are asked first; «تراجع» sends nothing', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    await _tap(tester, _key('milestoneDone-mActive'));
    expect(find.text('هل اكتملت مرحلة «التبليط»؟'), findsOneWidget);
    expect(find.text('نرسل إلى $_nameIso طلب التأكيد، وتُسجّل المرحلة مكتملة بعد موافقة $_nameIso.'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmNo'));
    expect(store.calls, <String>['page']);
    await _tap(tester, _key('milestoneDone-mActive'));
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(store.calls, <String>['page', 'askDone mActive']);
    await _tap(tester, _key('milestoneRemove-mActive'));
    expect(find.text('حذف مرحلة «التبليط»؟'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(store.calls, <String>['page', 'askDone mActive', 'askRemove mActive']);
    await _tap(tester, _key('milestoneWithdraw-mDoneMine'));
    expect(store.calls.last, 'withdraw aDone', reason: 'taking my own ask back is one tap');
  });

  testWidgets('ONE STEP AT A TIME, and a read older than a step\'s answer is dropped: the page keeps the newer', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    // A push is heard: its read asks now and answers late, with what was current when it asked.
    store.readGate = Completer<void>();
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(store.calls, <String>['page', 'page']);
    // A yes meanwhile, held: every button waits while it is out.
    store.stepGate = Completer<void>();
    store.next = _page(<Map<String, dynamic>>[_m('mProposedTheirs', title: 'الدهانات', starts: '2027-02-01', ends: '2027-02-10')]);
    await _tap(tester, _key('milestoneAccept-mProposedTheirs'));
    expect(tester.widget<FilledButton>(_key('milestoneAccept-mChange')).onPressed, isNull);
    expect(tester.widget<TextButton>(_key('milestoneWithdraw-mDoneMine')).onPressed, isNull);
    await tester.tap(_key('milestoneAccept-mChange'), warnIfMissed: false);
    await _frames(tester);
    expect(store.calls, <String>['page', 'page', 'answer aAdd yes'], reason: 'one step at a time');
    store.stepGate!.complete();
    await _frames(tester);
    expect(_in('milestoneChip-mProposedTheirs', 'قادمة'), findsOneWidget, reason: 'the step\'s answer');
    // The older read lands now: dropped.
    store.readGate!.complete();
    await _frames(tester);
    expect(_in('milestoneChip-mProposedTheirs', 'قادمة'), findsOneWidget, reason: 'not the read from before the step');
    expect(_key('milestone-mActive'), findsNothing);
  });

  testWidgets('A REFUSAL is said in a line, and the page is read again: it may have moved', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    store.refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'ask_settled'});
    await _pump(tester, store);
    await _tap(tester, _key('milestoneAccept-mChange'));
    expect(find.text('سبق الرد على هذا الطلب، أو سُحب'), findsOneWidget);
    expect(store.calls, <String>['page', 'answer aChange yes', 'page']);
  });

  testWidgets('THE VERSION SEEN goes with every answer (0487): «قبول», «لا» and the close\'s answer name the request as the page '
      'drew it; a «لا» refused because it changed since says so in the sheet, the page is read again behind it, and the next '
      'answer names the version read', (WidgetTester tester) async {
    Map<String, dynamic> proposed(int revision, {String starts = '2027-02-01'}) => _m('mProposedTheirs',
        state: 'proposed', title: 'الدهانات', starts: starts, ends: '2027-02-10',
        ask: <String, dynamic>{..._ask('aAdd', 'add'), 'revision': revision});
    final _Store store = _Store(_page(<Map<String, dynamic>>[proposed(3), _m('mActive')],
        closing: <String, dynamic>{..._ask('aClose', 'close'), 'revision': 1}));
    await _pump(tester, store);
    await _tap(tester, _key('milestoneAccept-mProposedTheirs'));
    await _tap(tester, _key('closingAccept'));
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(store.calls, <String>['page', 'answer aAdd yes r3', 'answer aClose yes r1']);

    // The other side revised the proposal after this page read it: the «لا» is refused, and the page reads it again.
    store
      ..calls.clear()
      ..current = _page(<Map<String, dynamic>>[proposed(4, starts: '2027-02-03'), _m('mActive')])
      ..refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'stale'});
    await _tap(tester, _key('milestoneReject-mProposedTheirs'));
    await tester.enterText(_key('milestoneReason'), 'ليست ضمن الاتفاق');
    await _tap(tester, _key('milestoneReasonSend'));
    expect(find.text('تغيّر هذا الطلب بعد أن فتحته، راجعه ثم ردّ'), findsOneWidget, reason: 'said in the sheet, under the field');
    expect(store.calls, <String>['answer aAdd no ليست ضمن الاتفاق r3', 'page'], reason: 'read again behind the sheet');
    Navigator.of(tester.element(_key('milestoneReasonHeading'))).pop();
    await _frames(tester);
    expect(_inAny('milestoneWhen-mProposedTheirs', '3 – 10 فبراير 2027'), findsOneWidget, reason: 'the proposal as it now stands');
    await _tap(tester, _key('milestoneAccept-mProposedTheirs'));
    expect(store.calls.last, 'answer aAdd yes r4', reason: 'the version read, not the one first shown');

    // A server before 0487 sends no version: none is named.
    await tester.pumpWidget(const SizedBox());
    final _Store old = _Store(_page(_all()));
    await _pump(tester, old);
    await _tap(tester, _key('milestoneAccept-mProposedTheirs'));
    expect(old.calls, <String>['page', 'answer aAdd yes']);
  });

  testWidgets('THE CLOSE waiting is pinned above and answered with a second «cannot be undone»; nothing new is asked while it '
      'waits, and the answers still go', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all(), closing: _ask('aClose', 'close')));
    await _pump(tester, store);
    expect(_in('milestonesClosingTitle', 'طلب إغلاق المشروع من $_nameIso'), findsOneWidget);
    expect(tester.getTopLeft(_key('milestonesClosing')).dy, lessThan(tester.getTopLeft(_key('milestone-mProposedTheirs')).dy));
    for (final String b in <String>['Done', 'Edit', 'Remove']) {
      expect(_key('milestone$b-mActive'), findsNothing, reason: b);
    }
    expect(_key('milestoneEdit-mProposedMine'), findsNothing, reason: 'a revise is a change: held too');
    expect(_key('milestoneWithdraw-mProposedMine'), findsOneWidget, reason: 'taking back is not held');
    expect(_key('milestoneAccept-mProposedTheirs'), findsOneWidget, reason: 'answers are not held');
    expect(_key('milestonesAdd'), findsNothing);
    await _tap(tester, _key('closingAccept'));
    expect(find.text('تأكيد الإغلاق'), findsWidgets);
    // C-a (the owner, 19 Nov 2026): the one who confirms is told the milestone not done too, in the asker's words — the
    // earliest agreed one, «التبليط», among several.
    // E8: and, the price known, the part of it outside the agreed milestones: six agreed of 12,000 are 72,000 of 95,000.
    expect(find.text('إغلاق المشروع نهائي ولا يمكن التراجع عنه. ما زالت مراحل لم تكتمل، منها «التبليط». '
        '23,000 ريال من السعر المتفق عليه خارج المراحل.'), findsOneWidget);
    await _tap(tester, _key('milestoneConfirmNo'));
    expect(store.calls, <String>['page']);
    await _tap(tester, _key('closingAccept'));
    await _tap(tester, _key('milestoneConfirmYes'));
    expect(store.calls, <String>['page', 'answer aClose yes']);
    await _tap(tester, _key('closingReject'));
    expect(_in('milestoneReasonHeading', 'رفض إغلاق المشروع'), findsOneWidget);

    // My own close: taken back in one tap.
    await tester.pumpWidget(const SizedBox());
    final _Store mine = _Store(_page(_all(), closing: _ask('aMyClose', 'close', mine: true)));
    await _pump(tester, mine);
    expect(_in('milestonesClosingTitle', 'طلبت إغلاق المشروع'), findsOneWidget);
    expect(_key('closingAccept'), findsNothing);
    await _tap(tester, _key('closingWithdraw'));
    expect(mine.calls, <String>['page', 'withdraw aMyClose']);
  });

  testWidgets('THE ADD SHEET checks what the door checks, in its units, before a send; a refusal stays in the sheet under its input',
      (WidgetTester tester) async {
    final _Store store = _Store(_page(<Map<String, dynamic>>[]));
    store.next = _page(<Map<String, dynamic>>[_m('mNew', state: 'proposed', mine: true, ask: _ask('aNew', 'add', mine: true))]);
    await _pump(tester, store);
    expect(_in('milestonesEmpty', 'لا مراحل بعد'), findsOneWidget);
    expect(_key('milestonesMoney'), findsNothing, reason: 'nothing agreed, no sum');
    await _tap(tester, _key('milestonesAddFirst'));
    expect(_in('milestoneSheetHeading', 'مرحلة جديدة'), findsOneWidget);
    expect(find.text('لا تُسجّل المرحلة إلا بموافقة \u2068$_name\u2069.'), findsOneWidget);
    await _tap(tester, _key('milestoneSheetSend'));
    expect(find.text('اكتب عنوانًا للمرحلة، 120 حرفًا على الأكثر'), findsOneWidget);
    expect(find.text('اختر تاريخ البداية وتاريخ النهاية'), findsOneWidget);
    expect(find.text('اكتب مبلغًا من 0 إلى 100,000,000 ريال'), findsOneWidget);
    expect(store.calls, <String>['page']);
    // A title is bounded in code points: 70 thumbs with a skin tone are 140 code points and 70 letters as a reader sees them;
    // 60 of them are kept, 120 code points.
    await tester.enterText(_key('milestoneTitle'), '👍🏽' * 70);
    await tester.pump();
    expect(codePointCount(tester.widget<TextField>(_key('milestoneTitle')).controller!.text), 120);
    await tester.enterText(_key('milestoneTitle'), '  التبليط   الخارجي ');
    // The end before the start is said here, and nothing is sent.
    await _tap(tester, _key('milestoneEnds'));
    await _tap(tester, find.text('تم'));
    await _tap(tester, _key('milestoneStarts'));
    await _tap(tester, find.text('16').hitTestable());
    await _tap(tester, find.text('تم'));
    await tester.enterText(_key('milestoneAmount'), '100000001');
    await _tap(tester, _key('milestoneSheetSend'));
    expect(_in('milestoneDatesError', 'تاريخ النهاية قبل تاريخ البداية'), findsOneWidget);
    expect(find.text('اكتب مبلغًا من 0 إلى 100,000,000 ريال'), findsOneWidget, reason: 'above the door\'s bound');
    expect(store.calls, <String>['page']);
    await _tap(tester, _key('milestoneStarts'));
    await _tap(tester, find.text('15').hitTestable());
    await _tap(tester, find.text('تم'));
    // Arabic digits and a thousands mark, read as the number: the digits are folded one to one and the mark is kept as typed (offrw MONEY B2, 5 Dec 2026: the box
    // used to drop the mark and show 12500); what is sent below is still 12500.
    await tester.enterText(_key('milestoneAmount'), '١٢٬٥٠٠');
    await tester.pump();
    expect(tester.widget<TextField>(_key('milestoneAmount')).controller!.text, '12٬500');
    store.refuse = const ApiException(400, 'validation_failed', extra: <String, dynamic>{'reason': 'dates_reversed', 'field': 'endsOn'});
    await _tap(tester, _key('milestoneSheetSend'));
    expect(_in('milestoneDatesError', 'تاريخ النهاية قبل تاريخ البداية'), findsOneWidget, reason: 'under its input');
    expect(_key('milestoneSheetHeading'), findsOneWidget, reason: 'the sheet stays, with what was typed');
    await _tap(tester, _key('milestoneSheetSend'));
    expect(store.calls, <String>[
      'page',
      'propose 2026-12-15 2026-12-15 12500 التبليط الخارجي',
      'propose 2026-12-15 2026-12-15 12500 التبليط الخارجي',
    ]);
    expect(_key('milestoneSheetHeading'), findsNothing, reason: 'sent: the sheet closed');
    expect(_in('milestoneChip-mNew', 'بانتظار موافقة $_nameIso'), findsOneWidget, reason: 'the page it answered');
    // A refusal about no input is said at the sheet's foot.
    store.refuse = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'too_many'});
    await _tap(tester, _key('milestonesAdd'));
    await tester.enterText(_key('milestoneTitle'), 'الدهانات');
    await _tap(tester, _key('milestoneStarts'));
    await _tap(tester, find.text('تم'));
    await _tap(tester, _key('milestoneEnds'));
    await _tap(tester, find.text('تم'));
    await tester.enterText(_key('milestoneAmount'), '0');
    await _tap(tester, _key('milestoneSheetSend'));
    expect(_in('milestoneSheetFailure', 'بلغ المشروع الحد الأقصى من المراحل'), findsOneWidget);
  });

  testWidgets('AN EDIT: an agreed milestone\'s change is asked, my own proposal revised; nothing changed is said, never sent',
      (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    await _tap(tester, _key('milestoneEdit-mActive'));
    expect(_in('milestoneSheetHeading', 'تعديل المرحلة'), findsOneWidget);
    expect(find.text('يبقى الحالي ساريًا حتى موافقة \u2068$_name\u2069 على التعديل.'), findsOneWidget);
    expect(_in('milestoneSheetSend', 'إرسال طلب التعديل'), findsOneWidget);
    expect(tester.widget<TextField>(_key('milestoneTitle')).controller!.text, 'التبليط');
    expect(tester.widget<TextField>(_key('milestoneAmount')).controller!.text, '12000');
    await _tap(tester, _key('milestoneSheetSend'));
    expect(_in('milestoneSheetFailure', 'لم تغيّر شيئًا في المرحلة'), findsOneWidget);
    expect(store.calls, <String>['page']);
    await tester.enterText(_key('milestoneAmount'), '13500');
    await _tap(tester, _key('milestoneSheetSend'));
    expect(store.calls, <String>['page', 'change mActive 2026-12-01 2026-12-20 13500 التبليط']);
    await _tap(tester, _key('milestoneEdit-mProposedMine'));
    expect(_in('milestoneSheetHeading', 'تعديل المرحلة المقترحة'), findsOneWidget);
    expect(_in('milestoneSheetSend', 'حفظ التعديل'), findsOneWidget);
  });

  testWidgets('A PUSH heard while the page is shown reads it again, and draws what it reads', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    await _pump(tester, store);
    store.current = _page(<Map<String, dynamic>>[_m('mActive', state: 'done')]);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(store.calls, <String>['page', 'page']);
    expect(_in('milestoneChip-mActive', 'مكتملة'), findsOneWidget);
    expect(_key('milestone-mProposedTheirs'), findsNothing);
  });

  testWidgets('A FIRST READ that fails says so, and reads again on «إعادة المحاولة»', (WidgetTester tester) async {
    final _Store store = _Store(_page(_all()));
    final _Failing failing = _Failing(store);
    tester.view
      ..physicalSize = const Size(400, 800) * 3
      ..devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: ProjectMilestonesPage(chatId: _chat, otherName: _name, store: failing, clock: _clock),
      ),
    ));
    await _frames(tester);
    expect(_in('milestonesFailed', 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget);
    failing.fails = false;
    await _tap(tester, _key('milestonesRetry'));
    expect(_key('milestone-mActive'), findsOneWidget);
  });
}

/// A store whose page read fails while [fails].
class _Failing implements MilestoneStore {
  _Failing(this.inner);
  final _Store inner;
  bool fails = true;
  @override
  Future<ProjectMilestones> page(String chatId) async {
    if (fails) throw const ApiException(0, 'network');
    return inner.page(chatId);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
