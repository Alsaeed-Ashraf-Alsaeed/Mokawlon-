// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY DEAL'S STRIP IN THE CHAT (S-A/A-1; owner, 10 Nov 2026), DRAWN: which band each state of a thread makes and what
// each says and does (the publisher's «تم الاتفاق» and its confirmation, the wait and its withdrawal, the other person's
// «نعم، أخذت العقار» / «لا», what came of it), the refusals said once, the keyboard's room, and a phone's width at a large
// text size. A recorded call is not a drawn result: every assertion about words is on the screen.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart' show ReviewStars;

const String _chat = 'chat-1';
const String _name = 'سلطان';

Deal _deal({
  String id = 'd-1',
  String ad = 'a-1',
  String title = 'شقة للإيجار في حي الملقا',
  DealPhase phase = DealPhase.proposed,
  DealSide mine = DealSide.owner,
  bool canRate = false,
  DealReview? review,
  DealThing thing = DealThing.property,
}) =>
    Deal(
        id: id,
        thing: thing,
        advertId: ad,
        advertTitle: title,
        phase: phase,
        mine: mine,
        proposedAt: DateTime.utc(2026, 11, 10, 10),
        canRate: canRate,
        review: review);

DealCandidate _ad(int n, [String? title]) => DealCandidate(advertId: 'a-$n', title: title ?? 'إعلان رقم $n');

class _Store implements DealStore {
  ThreadDeal thread = const ThreadDeal();
  final List<String> calls = <String>[];
  Object? writeFails;
  Completer<Deal>? writeGate;
  Deal Function()? writeAnswer;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;

  Future<Deal> _write(String call, Deal Function() fallback) async {
    calls.add(call);
    if (writeFails != null) throw writeFails!;
    final Completer<Deal>? g = writeGate;
    if (g != null) return g.future;
    return (writeAnswer ?? fallback)();
  }

  @override
  Future<Deal> propose({required DealCandidate pick, required String chatId}) =>
      _write('propose ${pick.thing == DealThing.good ? 'good ' : ''}${pick.advertId} $chatId', () => _deal(ad: pick.advertId, thing: pick.thing));

  @override
  Future<Deal> answer(String dealId, {required bool accept}) => _write(
      'answer $dealId $accept', () => _deal(id: dealId, phase: accept ? DealPhase.confirmed : DealPhase.declined, mine: DealSide.taker));

  @override
  Future<Deal> withdraw(String dealId) => _write('withdraw $dealId', () => _deal(id: dealId, phase: DealPhase.withdrawn));

  @override
  Future<Deal> review(String dealId, {required double rate, String body = ''}) => _write(
      'review $dealId $rate $body',
      () => _deal(id: dealId, phase: DealPhase.confirmed, mine: DealSide.taker, review: DealReview(id: 'r-1', rate: rate, body: body.trim())));
}

Finder _band(String kind) => find.byKey(ValueKey<String>('dealBand-$kind'));
Finder _key(String k) => find.byKey(ValueKey<String>(k));
bool _enabled(WidgetTester tester, String key) {
  final Widget w = tester.widget(_key(key));
  if (w is ElevatedButton) return w.onPressed != null;
  if (w is OutlinedButton) return w.onPressed != null;
  throw StateError('$key is not a button');
}

void main() {
  group('which bands a thread makes (dealBandsOf)', () {
    List<DealBandKind> kinds(ThreadDeal? t) => <DealBandKind>[for (final DealBand b in dealBandsOf(t)) b.kind];
    final List<DealCandidate> ads = <DealCandidate>[_ad(1), _ad(2)];

    test('no thread, nothing to propose and nothing yet: no strip', () {
      expect(kinds(null), isEmpty);
      expect(kinds(const ThreadDeal()), isEmpty);
    });

    test('ads the other person contacted and no deal: the publisher is asked «اتفقت؟»', () {
      expect(kinds(ThreadDeal(candidates: ads)), <DealBandKind>[DealBandKind.propose]);
      expect(dealBandsOf(ThreadDeal(candidates: ads)).single.candidates, ads);
    });

    test('an OPEN proposal is the only thing drawn: the wait for the publisher, the question for the person named', () {
      expect(kinds(ThreadDeal(deal: _deal(), candidates: ads)), <DealBandKind>[DealBandKind.waiting], reason: 'no second proposal over an open one');
      expect(kinds(ThreadDeal(deal: _deal(mine: DealSide.taker), candidates: ads)), <DealBandKind>[DealBandKind.answer], reason: 'the question comes before one\'s own ads');
    });

    test('a confirmed deal is told to both sides; the ads left are still offered', () {
      for (final DealSide side in DealSide.values) {
        expect(kinds(ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: side))), <DealBandKind>[DealBandKind.confirmed]);
      }
      expect(kinds(ThreadDeal(deal: _deal(phase: DealPhase.confirmed), candidates: ads)), <DealBandKind>[DealBandKind.confirmed, DealBandKind.propose]);
    });

    test('a refusal is told only to the publisher who asked; the person who said no is told nothing', () {
      expect(kinds(ThreadDeal(deal: _deal(phase: DealPhase.declined))), <DealBandKind>[DealBandKind.declined]);
      expect(kinds(ThreadDeal(deal: _deal(phase: DealPhase.declined), candidates: ads)), <DealBandKind>[DealBandKind.declined, DealBandKind.propose]);
      expect(kinds(ThreadDeal(deal: _deal(phase: DealPhase.declined, mine: DealSide.taker))), isEmpty);
      expect(kinds(ThreadDeal(deal: _deal(phase: DealPhase.declined, mine: DealSide.taker), candidates: ads)), <DealBandKind>[DealBandKind.propose]);
    });

    test('a withdrawn deal, a voided one and a state this build does not know draw nothing of their own', () {
      for (final DealPhase p in <DealPhase>[DealPhase.withdrawn, DealPhase.voided, DealPhase.unknown]) {
        for (final DealSide side in DealSide.values) {
          expect(kinds(ThreadDeal(deal: _deal(phase: p, mine: side))), isEmpty, reason: '$p/$side');
          expect(kinds(ThreadDeal(deal: _deal(phase: p, mine: side), candidates: ads)), <DealBandKind>[DealBandKind.propose], reason: '$p/$side');
        }
      }
    });
  });

  group('what a confirmed deal says under its line (dealNoteOf)', () {
    Deal confirmed({DealSide mine = DealSide.taker, bool canRate = false, DealReview? review}) =>
        _deal(phase: DealPhase.confirmed, mine: mine, canRate: canRate, review: review);
    const DealReview rated = DealReview(id: 'r', rate: 4, body: '');

    test('the person who took the property is asked while the server says they may, and not before or after', () {
      expect(dealNoteOf(confirmed(canRate: true)), DealNote.rate);
      expect(dealNoteOf(confirmed()), DealNote.none, reason: 'not asked: not confirmed for them, or this deal was rated already');
    });

    test('a rating is told to both sides, and it is the rating that is told, not the question', () {
      expect(dealNoteOf(confirmed(review: rated)), DealNote.rated);
      expect(dealNoteOf(confirmed(mine: DealSide.owner, review: rated)), DealNote.rated);
      expect(dealNoteOf(confirmed(canRate: true, review: rated)), DealNote.rated, reason: 'never the question over an answer');
    });

    test('the publisher is never asked to rate, whatever the flag says', () {
      expect(dealNoteOf(confirmed(mine: DealSide.owner, canRate: true)), DealNote.none);
    });
  });

  group('drawn in the room', () {
    late _Store store;
    late DealCubit cubit;

    setUp(() => store = _Store());

    Future<void> pumpStrip(WidgetTester tester, {double width = 360, double textScale = 1, String name = _name}) async {
      tester.view.physicalSize = Size(width * 3, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      cubit = DealCubit(store, _chat);
      addTearDown(cubit.close);
      await cubit.load();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          builder: (BuildContext context, Widget? child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
            child: Directionality(textDirection: TextDirection.rtl, child: child!),
          ),
          home: Scaffold(
            body: Column(children: <Widget>[DealStrip(cubit: cubit, otherName: name), const Expanded(child: SizedBox())]),
          ),
        ),
      ));
      await tester.pump();
    }

    testWidgets('nothing between the two: a thread with no deal draws no strip at all', (WidgetTester tester) async {
      await pumpStrip(tester);
      expect(_key('dealStrip'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('THE PUBLISHER, one ad: «اتفقت مع سلطان؟», the ad, the reason it matters, «تم الاتفاق»', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1, 'شقة للإيجار في حي الملقا')]);
      await pumpStrip(tester);
      expect(_band('propose'), findsOneWidget);
      expect(find.text('اتفقت مع سلطان؟'), findsOneWidget);
      expect(find.text('«شقة للإيجار في حي الملقا»'), findsOneWidget);
      expect(find.text('تأكيد أخذ العقار يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك'), findsOneWidget);
      expect(find.text('تم الاتفاق'), findsOneWidget);
    });

    testWidgets('«رجوع» sends nothing; «تأكيد» proposes that ad in this thread, and the wait is drawn with its withdrawal', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1, 'شقة للإيجار في حي الملقا')]);
      await pumpStrip(tester);

      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      expect(find.text('تأكيد أخذ العقار'), findsOneWidget, reason: 'the dialog\'s title');
      expect(find.text('سيُغلق الإعلان، ويُطلب من سلطان تأكيد الأمر ثم تقييمك. التقييمات تظهر للآخرين على إعلاناتك وتزيد ثقة الناس بك.'), findsOneWidget);
      expect(find.text('«شقة للإيجار في حي الملقا»'), findsNWidgets(2), reason: 'the ad is named in the strip and again in the dialog');
      expect(find.text('اختر الإعلان الذي اتفقتما عليه'), findsNothing, reason: 'one ad needs no choosing');

      await tester.tap(_key('dealDialogBack'));
      await tester.pumpAndSettle();
      expect(find.text('تأكيد أخذ العقار'), findsNothing);
      expect(store.calls, isEmpty, reason: '«رجوع» asks nothing of the server');
      expect(_band('propose'), findsOneWidget);

      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      store.thread = ThreadDeal(deal: _deal());
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['propose a-1 $_chat']);
      expect(_band('propose'), findsNothing);
      expect(_band('waiting'), findsOneWidget);
      expect(find.text('بانتظار تأكيد سلطان لأخذ «شقة للإيجار في حي الملقا»'), findsOneWidget);
      expect(find.text('سحب الطلب'), findsOneWidget);
    });

    testWidgets('SEVERAL ADS: the strip says how many, the dialog asks which (the newest contact first), and the pick is what is proposed', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1), _ad(2), _ad(3)]);
      await pumpStrip(tester);
      expect(find.text('تواصل معك بشأن 3 إعلانات من إعلاناتك'), findsOneWidget);

      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      expect(find.text('اختر الإعلان الذي اتفقتما عليه'), findsOneWidget);
      for (int i = 1; i <= 3; i++) {
        expect(find.text('إعلان رقم $i'), findsOneWidget);
      }
      expect(find.byIcon(Icons.radio_button_checked), findsOneWidget, reason: 'the first is already chosen');
      expect(find.byIcon(Icons.radio_button_off), findsNWidgets(2));

      await tester.tap(_key('dealDialogPick-1'));
      await tester.pump();
      expect(find.byIcon(Icons.radio_button_checked), findsOneWidget, reason: 'one choice at a time');
      store.thread = ThreadDeal(deal: _deal(ad: 'a-2'));
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['propose a-2 $_chat'], reason: 'the second ad, not the first');
    });

    testWidgets('two ads read «إعلانين»', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1), _ad(2)]);
      await pumpStrip(tester);
      expect(find.text('تواصل معك بشأن إعلانين من إعلاناتك'), findsOneWidget);
    });

    testWidgets('THE WAIT: «سحب الطلب» takes the proposal back, and the ad is offered again', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal());
      await pumpStrip(tester);
      expect(_band('waiting'), findsOneWidget);
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.withdrawn), candidates: <DealCandidate>[_ad(1)]);
      await tester.tap(_key('dealWithdraw'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['withdraw d-1']);
      expect(_band('waiting'), findsNothing);
      expect(_band('propose'), findsOneWidget);
    });

    testWidgets('THE PERSON NAMED: the question in the publisher\'s words, and «نعم، أخذت العقار» says yes', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpStrip(tester);
      expect(_band('answer'), findsOneWidget);
      expect(find.text('سلطان يؤكد أنك أخذت العقار. هل هذا صحيح؟'), findsOneWidget);
      expect(find.text('«شقة للإيجار في حي الملقا»'), findsOneWidget);
      expect(find.text('نعم، أخذت العقار'), findsOneWidget);
      expect(find.text('لا'), findsOneWidget);

      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker, phase: DealPhase.confirmed));
      await tester.tap(_key('dealYes'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['answer d-1 true']);
      expect(_band('answer'), findsNothing);
      expect(_band('confirmed'), findsOneWidget);
      expect(find.text('أكدت أخذ العقار وأُغلق الإعلان «شقة للإيجار في حي الملقا»'), findsOneWidget);
    });

    testWidgets('«لا» says no, and the person who said it is left with nothing on the screen', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpStrip(tester);
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker, phase: DealPhase.declined));
      await tester.tap(_key('dealNo'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['answer d-1 false']);
      expect(_key('dealStrip'), findsNothing);
    });

    testWidgets('WHAT CAME OF IT, to the publisher: the agreement closed the ad; a no is told, and the ad can be asked again', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed));
      await pumpStrip(tester);
      expect(find.text('تم الاتفاق مع سلطان وأُغلق الإعلان «شقة للإيجار في حي الملقا»'), findsOneWidget);

      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.declined), candidates: <DealCandidate>[_ad(1)]);
      await cubit.load();
      await tester.pumpAndSettle();
      expect(find.text('سلطان لم يؤكد أخذ العقار «شقة للإيجار في حي الملقا»'), findsOneWidget);
      expect(_band('propose'), findsOneWidget, reason: 'a new proposal is still the publisher\'s to make (the server holds the wait)');
    });

    // GOODS (S-G2; owner, 12 Nov 2026: «goods too, like property, with a button in the chat ... the same as the property»).
    const DealCandidate good = DealCandidate(thing: DealThing.good, advertId: 'g-1', title: 'خلاطة خرسانة');

    testWidgets('A GOODS LISTING: the publisher is asked the same, in the good\'s words, and the good is what is proposed, at its own door',
        (WidgetTester tester) async {
      store.thread = const ThreadDeal(candidates: <DealCandidate>[good]);
      await pumpStrip(tester);
      expect(find.text('تأكيد أخذ السلعة يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك'), findsOneWidget);
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      expect(find.text('تأكيد أخذ السلعة'), findsOneWidget, reason: 'the dialog\'s title');
      store.thread = ThreadDeal(deal: _deal(ad: 'g-1', title: '', thing: DealThing.good));
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['propose good g-1 $_chat']);
      expect(find.text('بانتظار تأكيد سلطان لأخذ السلعة'), findsOneWidget, reason: 'a good with no title is named by what it is');
    });

    testWidgets('A GOOD, to the person named: «أخذت السلعة», «نعم، أخذت السلعة» says yes, and the confirmation names the good',
        (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(ad: 'g-1', title: 'خلاطة خرسانة', mine: DealSide.taker, thing: DealThing.good));
      await pumpStrip(tester);
      expect(find.text('سلطان يؤكد أنك أخذت السلعة. هل هذا صحيح؟'), findsOneWidget);
      expect(find.text('نعم، أخذت السلعة'), findsOneWidget);
      expect(find.text('نعم، أخذت العقار'), findsNothing);
      store.thread = ThreadDeal(
          deal: _deal(ad: 'g-1', title: 'خلاطة خرسانة', mine: DealSide.taker, phase: DealPhase.confirmed, thing: DealThing.good));
      await tester.tap(_key('dealYes'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['answer d-1 true']);
      expect(find.text('أكدت أخذ السلعة وأُغلق الإعلان «خلاطة خرسانة»'), findsOneWidget);
    });

    testWidgets('A GOOD the person named said no to is told to its publisher in the good\'s words', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(ad: 'g-1', title: 'خلاطة خرسانة', phase: DealPhase.declined, thing: DealThing.good));
      await pumpStrip(tester);
      expect(find.text('سلطان لم يؤكد أخذ السلعة «خلاطة خرسانة»'), findsOneWidget);
    });

    testWidgets('BOTH KINDS offered: the note says «تأكيد الاتفاق», the dialog\'s title follows the ad picked, and the pick is proposed',
        (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1, 'فيلا'), good]);
      await pumpStrip(tester);
      expect(find.text('تأكيد الاتفاق يتيح له تقييمك، وتقييمك يظهر للجميع فيزيد ثقتهم بك'), findsOneWidget);
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      expect(find.text('تأكيد أخذ العقار'), findsOneWidget, reason: 'the first ad, a property, is chosen');
      await tester.tap(_key('dealDialogPick-1'));
      await tester.pump();
      expect(find.text('تأكيد أخذ السلعة'), findsOneWidget, reason: 'the good is chosen now');
      expect(find.text('تأكيد أخذ العقار'), findsNothing);
      store.thread = ThreadDeal(deal: _deal(ad: 'g-1', thing: DealThing.good));
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['propose good g-1 $_chat']);
    });

    testWidgets('an ad with no title is still named by what it is, never by empty guillemets', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(title: '', phase: DealPhase.confirmed));
      await pumpStrip(tester);
      expect(find.text('تم الاتفاق مع سلطان وأُغلق الإعلان'), findsOneWidget);
      store.thread = ThreadDeal(deal: _deal(title: '', mine: DealSide.taker));
      await cubit.load();
      await tester.pumpAndSettle();
      expect(find.textContaining('«»'), findsNothing);
      expect(find.text('سلطان يؤكد أنك أخذت العقار. هل هذا صحيح؟'), findsOneWidget);
    });

    testWidgets('a name the room does not have reads «الطرف الآخر»', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1)]);
      await pumpStrip(tester, name: '  ');
      expect(find.text('اتفقت مع الطرف الآخر؟'), findsOneWidget);
    });

    testWidgets('WITHDRAWN and VOIDED: the strip is gone, and a proposal that expired leaves no question to answer', (WidgetTester tester) async {
      for (final DealPhase p in <DealPhase>[DealPhase.withdrawn, DealPhase.voided]) {
        store.thread = ThreadDeal(deal: _deal(phase: p, mine: DealSide.taker));
        await pumpStrip(tester);
        expect(_key('dealStrip'), findsNothing, reason: '$p');
      }
    });

    testWidgets('A REFUSAL is said once, in its own sentence, on a snack bar', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1)]);
      await pumpStrip(tester);
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'declined_recently'});
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(kDealReasonMessages['declined_recently']!), findsOneWidget);
      expect(_band('propose'), findsOneWidget, reason: 'nothing changed: it can be asked again later');
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('A REFUSAL is said ONCE: not again by the read that follows it, nor by a call that then took', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1)]);
      await pumpStrip(tester);
      store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'declined_recently'});
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(kDealReasonMessages['declined_recently']!), findsOneWidget);
      await tester.pump(const Duration(seconds: 5)); // its 4 s timer fires and the exit animation starts
      await tester.pump(const Duration(seconds: 1)); // the bar leaves; a second one queued by the read after the refusal would take its place
      expect(find.text(kDealReasonMessages['declined_recently']!), findsNothing, reason: 'said once');
      store.writeFails = null; // the server takes it this time
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(kDealReasonMessages['declined_recently']!), findsNothing, reason: 'a call that took does not say the old refusal again');
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('WHILE A CALL IS ON ITS WAY the publisher\'s buttons are off too: «تم الاتفاق» and «سحب الطلب»', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1)]);
      await pumpStrip(tester);
      expect(_enabled(tester, 'dealPropose'), isTrue);
      final Completer<Deal> proposing = Completer<Deal>();
      store.writeGate = proposing;
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      await tester.tap(_key('dealDialogConfirm'));
      await tester.pump();
      expect(_enabled(tester, 'dealPropose'), isFalse, reason: 'a second tap would open a second dialog for a request already sent');
      proposing.complete(_deal(ad: 'a-1'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['propose a-1 $_chat']);

      store.calls.clear();
      store.thread = ThreadDeal(deal: _deal());
      await cubit.load();
      await tester.pumpAndSettle(); // the stream's event is delivered after the first frame is asked for
      expect(_enabled(tester, 'dealWithdraw'), isTrue);
      final Completer<Deal> withdrawing = Completer<Deal>();
      store.writeGate = withdrawing;
      await tester.tap(_key('dealWithdraw'));
      await tester.pump();
      expect(_enabled(tester, 'dealWithdraw'), isFalse, reason: 'a second tap would be a second withdrawal');
      withdrawing.complete(_deal(phase: DealPhase.withdrawn));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['withdraw d-1']);
    });

    testWidgets('WHILE A CALL IS ON ITS WAY the buttons are off, so a second tap cannot be a second request', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpStrip(tester);
      expect(_enabled(tester, 'dealYes'), isTrue);
      final Completer<Deal> gate = Completer<Deal>();
      store.writeGate = gate;
      await tester.tap(_key('dealYes'));
      await tester.pump();
      expect(_enabled(tester, 'dealYes'), isFalse);
      expect(_enabled(tester, 'dealNo'), isFalse);
      gate.complete(_deal(mine: DealSide.taker, phase: DealPhase.confirmed));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['answer d-1 true']);
    });

    testWidgets('HIDDEN (the room says the keyboard is up): nothing is drawn, and the strip is back when it is not', (WidgetTester tester) async {
      store.thread = ThreadDeal(candidates: <DealCandidate>[_ad(1)]);
      await pumpStrip(tester);
      expect(_band('propose'), findsOneWidget);
      Future<void> room({required bool hidden}) => tester.pumpWidget(ScreenUtilInit(
            designSize: const Size(400, 800),
            builder: (BuildContext context, Widget? _) => MaterialApp(
              home: Scaffold(body: DealStrip(cubit: cubit, otherName: _name, hidden: hidden)),
            ),
          ));
      await room(hidden: true);
      expect(_key('dealStrip'), findsNothing);
      expect(_band('propose'), findsNothing);
      await room(hidden: false);
      expect(_band('propose'), findsOneWidget);
    });

    testWidgets('A PHONE\'S WIDTH at a large text size: no band overflows, the buttons stay reachable', (WidgetTester tester) async {
      const String long = 'شقة فاخرة للإيجار السنوي في حي الملقا شمال الرياض بجوار طريق الملك فهد مع موقف سيارتين';
      final List<ThreadDeal> threads = <ThreadDeal>[
        ThreadDeal(candidates: <DealCandidate>[_ad(1, long)]),
        ThreadDeal(candidates: <DealCandidate>[_ad(1, long), _ad(2, long), _ad(3, long), _ad(4, long), _ad(5, long)]),
        ThreadDeal(deal: _deal(title: long)),
        ThreadDeal(deal: _deal(title: long, mine: DealSide.taker)),
        ThreadDeal(deal: _deal(title: long, phase: DealPhase.confirmed)),
        ThreadDeal(deal: _deal(title: long, phase: DealPhase.declined)),
        ThreadDeal(deal: _deal(title: long, phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true)),
        ThreadDeal(deal: _deal(title: long, phase: DealPhase.confirmed, review: DealReview(id: 'r', rate: 4.5, body: long * 4))),
      ];
      for (final ThreadDeal t in threads) {
        store.thread = t;
        await pumpStrip(tester, width: 320, textScale: 1.6, name: 'عبد الرحمن بن محمد العتيبي');
        expect(_key('dealStrip'), findsOneWidget);
        expect(tester.takeException(), isNull, reason: 'a band overflowed');
      }
      // And the dialog with five long ads at the same size.
      store.thread = threads[1];
      await pumpStrip(tester, width: 320, textScale: 1.6, name: 'عبد الرحمن بن محمد العتيبي');
      await tester.tap(_key('dealPropose'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull, reason: 'the dialog overflowed');
      expect(_key('dealDialogConfirm'), findsOneWidget);
    });

    group('the rating (S-B)', () {
      final Deal rateMe = _deal(phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true);
      final Deal rated = _deal(
          phase: DealPhase.confirmed, mine: DealSide.taker, review: const DealReview(id: 'r-1', rate: 4, body: 'تعامل راقٍ والتزام بالموعد'));

      testWidgets('THE PERSON WHO TOOK THE PROPERTY is asked to rate; the sheet needs a star; the rating is sent, thanked, and then drawn',
          (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        expect(_band('confirmed'), findsOneWidget);
        expect(find.text('أكدت أخذ العقار وأُغلق الإعلان «شقة للإيجار في حي الملقا»'), findsOneWidget);
        expect(_key('dealRatePrompt'), findsOneWidget);
        expect(find.text('قيّم سلطان'), findsOneWidget);
        expect(find.text('تقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه'), findsOneWidget);

        await tester.tap(_key('dealRate'));
        await tester.pumpAndSettle();
        expect(_key('dealReviewSheet'), findsOneWidget);
        expect(find.text('قيّم سلطان'), findsNWidgets(2), reason: 'the question under the header and the sheet\'s title');
        expect(tester.widget<ElevatedButton>(_key('dealReviewSend')).onPressed, isNull, reason: 'no star chosen yet');
        // The sheet's own words, as literals: «يُنشر تقييمك» is what S-C shows the rating as, so the note and the profile must agree.
        expect(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.'), findsOneWidget);
        expect(find.text('أرسل التقييم'), findsOneWidget);
        expect(find.text('كيف كان التعامل في هذا الاتفاق؟'), findsOneWidget);

        await tester.tap(find.byIcon(Icons.star_border_rounded).at(3));
        await tester.pump();
        expect(tester.widget<ElevatedButton>(_key('dealReviewSend')).onPressed, isNotNull, reason: 'four stars is a rating');
        await tester.enterText(_key('dealReviewBody'), '  تعامل راقٍ والتزام بالموعد  ');
        store.thread = ThreadDeal(deal: rated);
        await tester.tap(_key('dealReviewSend'));
        await tester.pumpAndSettle();

        expect(store.calls, <String>['review d-1 4.0 تعامل راقٍ والتزام بالموعد'], reason: 'four whole stars and the words, trimmed');
        expect(_key('dealReviewSheet'), findsNothing);
        expect(find.text('شكرًا، تم تسجيل تقييمك'), findsOneWidget);
        expect(_key('dealRatePrompt'), findsNothing, reason: 'asked once: the card is gone');
        expect(_key('dealRated'), findsOneWidget);
        expect(find.text('قيّمت سلطان'), findsOneWidget);
        expect(find.text('4.0'), findsOneWidget, reason: 'one decimal always, as a project\'s tile writes it');
        expect(tester.widget<ReviewStars>(find.byType(ReviewStars)).rating, 4, reason: 'the stars drawn are the stars given');
        expect(find.text('تعامل راقٍ والتزام بالموعد'), findsOneWidget);
      });

      testWidgets('a sheet put away sends nothing, and the question stays', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        await tester.tap(_key('dealRate'));
        await tester.pumpAndSettle();
        await tester.tapAt(const Offset(20, 40));
        await tester.pumpAndSettle();
        expect(_key('dealReviewSheet'), findsNothing);
        expect(store.calls, isEmpty);
        expect(_key('dealRatePrompt'), findsOneWidget);
      });

      testWidgets('stars alone are a rating: no words sends none', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        await tester.tap(_key('dealRate'));
        await tester.pumpAndSettle();
        await tester.tap(find.byIcon(Icons.star_border_rounded).at(4));
        await tester.pump();
        await tester.tap(_key('dealReviewSend'));
        await tester.pumpAndSettle();
        expect(store.calls, <String>['review d-1 5.0 ']);
      });

      testWidgets('the words run to 400 CODE POINTS and no further: the server counts code points and refuses a longer rating', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        await tester.tap(_key('dealRate'));
        await tester.pumpAndSettle();
        final TextEditingController words = tester.widget<TextField>(_key('dealReviewBody')).controller!;
        expect(tester.widget<TextField>(_key('dealReviewBody')).maxLength, 400, reason: 'the counter under the field says the server\'s bound');
        await tester.enterText(_key('dealReviewBody'), 'ا' * 450);
        await tester.pump();
        expect(words.text.length, 400);
        // 300 letters typed with a fatha are 600 code points: they used to pass the field and be refused after the sheet had closed.
        await tester.enterText(_key('dealReviewBody'), 'بَ' * 300);
        await tester.pump();
        expect(codePointCount(words.text), 400);
      });

      testWidgets('THE SHEET RATES THE DEAL IT WAS OPENED FOR: if the strip shows another by the time it is sent, nothing is sent and the person is told', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        await tester.tap(_key('dealRate'));
        await tester.pumpAndSettle();
        await tester.tap(find.byIcon(Icons.star_border_rounded).at(2));
        await tester.pump();
        // The publisher confirmed another ad with the same person while the sheet was open, and the strip read it.
        store.thread = ThreadDeal(deal: _deal(id: 'd-2', ad: 'a-2', phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true));
        await cubit.load();
        await tester.tap(_key('dealReviewSend'));
        await tester.pumpAndSettle();
        expect(store.calls.where((String c) => c.startsWith('review')), isEmpty, reason: 'not to the other deal, and not to any');
        expect(find.text(kDealNotFound), findsOneWidget);
        expect(find.text('شكرًا، تم تسجيل تقييمك'), findsNothing);
      });

      testWidgets('THE PUBLISHER reads the rating, with its words, and has no button to press', (WidgetTester tester) async {
        store.thread = ThreadDeal(
            deal: _deal(phase: DealPhase.confirmed, review: const DealReview(id: 'r-1', rate: 4.5, body: 'تعامل راقٍ والتزام بالموعد')));
        await pumpStrip(tester);
        expect(find.text('تم الاتفاق مع سلطان وأُغلق الإعلان «شقة للإيجار في حي الملقا»'), findsOneWidget);
        expect(find.text('سلطان قيّمك'), findsOneWidget);
        expect(find.text('4.5'), findsOneWidget);
        expect(tester.widget<ReviewStars>(find.byType(ReviewStars)).rating, 4.5, reason: 'the stars drawn are the stars given, a half included');
        expect(find.text('تعامل راقٍ والتزام بالموعد'), findsOneWidget);
        expect(_key('dealRate'), findsNothing);
        expect(_key('dealRatePrompt'), findsNothing);
      });

      testWidgets('a rating with no words draws no empty line; a confirmed deal with neither is just the line it was', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, review: const DealReview(id: 'r-1', rate: 5, body: '')));
        await pumpStrip(tester);
        expect(find.text('سلطان قيّمك'), findsOneWidget);
        expect(find.text('5.0'), findsOneWidget);
        expect(find.text(''), findsNothing, reason: 'no words, no empty line');
        store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed));
        await pumpStrip(tester);
        expect(_band('confirmed'), findsOneWidget);
        expect(_key('dealRated'), findsNothing);
        expect(_key('dealRatePrompt'), findsNothing);
      });

      testWidgets('WHILE THE RATING IS ON ITS WAY the button is off, so a second tap cannot be a second request', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        expect(_enabled(tester, 'dealRate'), isTrue);
        final Completer<Deal> gate = Completer<Deal>();
        store.writeGate = gate;
        unawaited(cubit.rate('d-1', 4, ''));
        // Two pumps, on purpose: the cubit's state reaches the widget in a microtask, and a pump draws a frame only if one is
        // already scheduled, so the first one delivers the state and the second one draws it. (A tap does the first for free,
        // which is why the buttons of the other bands need only one.)
        await tester.pump();
        await tester.pump();
        expect(_enabled(tester, 'dealRate'), isFalse);
        await tester.tap(_key('dealRate'), warnIfMissed: false);
        await tester.pump();
        expect(_key('dealReviewSheet'), findsNothing, reason: 'a button that is off opens no sheet');
        expect(store.calls, <String>['review d-1 4.0 '], reason: 'one request, however many taps');
        gate.complete(_deal(phase: DealPhase.confirmed, mine: DealSide.taker, review: const DealReview(id: 'r', rate: 4, body: '')));
        await tester.pumpAndSettle();
      });

      testWidgets('a refusal is said once in its own sentence, and the question is read again', (WidgetTester tester) async {
        store.thread = ThreadDeal(deal: rateMe);
        await pumpStrip(tester);
        await tester.tap(_key('dealRate'));
        await tester.pumpAndSettle();
        await tester.tap(find.byIcon(Icons.star_border_rounded).at(1));
        await tester.pump();
        store.writeFails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_rated'});
        store.thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker));
        await tester.tap(_key('dealReviewSend'));
        await tester.pumpAndSettle();
        expect(find.text('سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى'), findsOneWidget, reason: 'the sentence as a literal: a property is rated once (owner, 12 Nov)');
        expect(find.text('شكرًا، تم تسجيل تقييمك'), findsNothing, reason: 'no thanks for a rating the server refused');
        expect(_key('dealRatePrompt'), findsNothing, reason: 'the read found the deal already rated');
      });
    });
  });

  // THE ROOM'S TOP CARD (owner, 13 Nov 2026, first-hand: «make the card better and more compact attached to the top chat to be in the
  // same card as the property about this»): what the conversation is about (the header) and the deal are ONE card; a band about the
  // header's own advert does not name it again; the keyboard takes the deal away, never the header.
  group('ONE CARD AT THE TOP (owner, 13 Nov 2026)', () {
    const Key header = ValueKey<String>('aboutRow');
    final Finder card = find.byKey(const ValueKey<String>('chatTopCard'));
    late _Store store;
    late DealCubit cubit;

    setUp(() => store = _Store());

    /// The header is about advert 'a-1', the ad of `_deal()` and of `_ad(1)`.
    Future<void> pumpCard(WidgetTester tester, {bool withHeader = true, bool hidden = false}) async {
      tester.view.physicalSize = const Size(360 * 3, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      cubit = DealCubit(store, _chat);
      addTearDown(cubit.close);
      await cubit.load();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: Column(children: <Widget>[
                DealStrip(
                  cubit: cubit,
                  otherName: _name,
                  hidden: hidden,
                  header: withHeader ? const SizedBox(key: header, height: 30, child: Text('بخصوص العقار: شقة للإيجار في حي الملقا')) : null,
                  aboutAdvertId: withHeader ? 'a-1' : null,
                ),
                const Expanded(child: SizedBox()),
              ]),
            ),
          ),
        ),
      ));
      await tester.pump();
    }

    Finder inCard(Finder f) => find.descendant(of: card, matching: f);

    testWidgets('the question and its buttons are in the SAME card as what the conversation is about, under it', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpCard(tester);
      expect(card, findsOneWidget);
      expect(inCard(find.byKey(header)), findsOneWidget);
      expect(inCard(_band('answer')), findsOneWidget);
      expect(inCard(_key('dealYes')), findsOneWidget);
      expect(inCard(_key('dealNo')), findsOneWidget);
      expect(tester.getTopLeft(_band('answer')).dy, greaterThanOrEqualTo(tester.getBottomLeft(find.byKey(header)).dy), reason: 'under it');
      expect(tester.takeException(), isNull);
    });

    testWidgets('two bands (a refusal, then the question again) are two rows of the one card, not a card each', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(phase: DealPhase.declined), candidates: <DealCandidate>[_ad(2, 'فيلا في النرجس')]);
      await pumpCard(tester);
      expect(card, findsOneWidget);
      expect(inCard(_band('declined')), findsOneWidget);
      expect(inCard(_band('propose')), findsOneWidget);
    });

    testWidgets('a band about the header\'s OWN advert does not name it again; a band about ANOTHER advert names it', (WidgetTester tester) async {
      const String villa = 'فيلا في النرجس';
      // [what the thread holds, the line drawn, the ad's name that must NOT be drawn (or '')].
      final List<(ThreadDeal, String, String)> cases = <(ThreadDeal, String, String)>[
        (ThreadDeal(deal: _deal(mine: DealSide.taker)), 'سلطان يؤكد أنك أخذت العقار. هل هذا صحيح؟', '«شقة للإيجار في حي الملقا»'),
        (ThreadDeal(deal: _deal()), 'بانتظار تأكيد سلطان لأخذ العقار', ''),
        (ThreadDeal(deal: _deal(phase: DealPhase.confirmed)), 'تم الاتفاق مع سلطان وأُغلق الإعلان', ''),
        (ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker)), 'أكدت أخذ العقار وأُغلق الإعلان', ''),
        (ThreadDeal(deal: _deal(phase: DealPhase.declined)), 'سلطان لم يؤكد أخذ العقار', ''),
        (ThreadDeal(candidates: <DealCandidate>[_ad(1, 'شقة للإيجار في حي الملقا')]), 'اتفقت مع سلطان؟', '«شقة للإيجار في حي الملقا»'),
        // Another advert than the header's: named, as without a header.
        (ThreadDeal(deal: _deal(ad: 'a-9', title: villa, mine: DealSide.taker)), '«$villa»', ''),
        (ThreadDeal(deal: _deal(ad: 'a-9', title: villa)), 'بانتظار تأكيد سلطان لأخذ «$villa»', ''),
        (ThreadDeal(deal: _deal(ad: 'a-9', title: villa, phase: DealPhase.confirmed)), 'تم الاتفاق مع سلطان وأُغلق الإعلان «$villa»', ''),
        (ThreadDeal(deal: _deal(ad: 'a-9', title: villa, phase: DealPhase.declined)), 'سلطان لم يؤكد أخذ العقار «$villa»', ''),
        (ThreadDeal(candidates: <DealCandidate>[_ad(9, villa)]), '«$villa»', ''),
      ];
      for (final (ThreadDeal thread, String drawn, String notDrawn) in cases) {
        store.thread = thread;
        await pumpCard(tester);
        expect(inCard(find.text(drawn)), findsOneWidget, reason: drawn);
        if (notDrawn.isNotEmpty) expect(find.text(notDrawn), findsNothing, reason: 'named once, by the header: $drawn');
      }
    });

    testWidgets('THE KEYBOARD takes the deal away and leaves what the conversation is about', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpCard(tester, hidden: true);
      expect(inCard(find.byKey(header)), findsOneWidget);
      expect(_key('dealStrip'), findsNothing);
      expect(_key('dealYes'), findsNothing);
    });

    testWidgets('no deal: the card is what the conversation is about alone; with neither, there is no card', (WidgetTester tester) async {
      store.thread = const ThreadDeal();
      await pumpCard(tester);
      expect(inCard(find.byKey(header)), findsOneWidget);
      expect(_key('dealStrip'), findsNothing);
      await pumpCard(tester, withHeader: false);
      expect(card, findsNothing);
    });

    testWidgets('a button\'s words are in the theme\'s label face, as the words beside it are', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpCard(tester);
      final String? face = Theme.of(tester.element(_key('dealYes'))).textTheme.labelLarge?.fontFamily;
      expect(face, isNotNull);
      for (final String button in <String>['dealYes', 'dealNo']) {
        final RichText label = tester.widget<RichText>(find.descendant(of: _key(button), matching: find.byType(RichText)));
        expect(label.text.style?.fontFamily, face, reason: '$button: a bare style drops the family and the engine\'s default face draws it');
      }
    });
  });

  // THE CONTRACT LINE (owner, 13 Nov 2026, first-hand: «add to the top of the chats that this is your contract with the user», then
  // «that chatting with the user is the contract»): the top card says so, naming the other person, under what the conversation is
  // about and above the deal; in a conversation about no advert and with no deal, the card is that line alone.
  group('THE CONTRACT LINE (owner, 13 Nov 2026)', () {
    const Key header = ValueKey<String>('aboutRow');
    final Finder card = find.byKey(const ValueKey<String>('chatTopCard'));
    final Finder line = find.byKey(const ValueKey<String>('chatContract'));
    // Written out, not built by chatContractText: the words are the owner's, and a pin built by the code agrees with any change to it.
    const String sultan = 'هذه المحادثة هي العقد بينك وبين سلطان';
    late _Store store;
    late DealCubit cubit;

    setUp(() => store = _Store());

    Future<void> pumpCard(WidgetTester tester,
        {bool withHeader = true, bool hidden = false, bool contract = true, String name = _name, double textScale = 1}) async {
      tester.view.physicalSize = const Size(360 * 3, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      cubit = DealCubit(store, _chat);
      addTearDown(cubit.close);
      await cubit.load();
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          builder: (BuildContext context, Widget? child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
            child: Directionality(textDirection: TextDirection.rtl, child: child!),
          ),
          home: Scaffold(
            body: Column(children: <Widget>[
              DealStrip(
                cubit: cubit,
                otherName: name,
                hidden: hidden,
                header: withHeader ? const SizedBox(key: header, height: 30, child: Text('بخصوص العقار: شقة للإيجار في حي الملقا')) : null,
                aboutAdvertId: withHeader ? 'a-1' : null,
                contract: contract,
              ),
              const Expanded(child: SizedBox()),
            ]),
          ),
        ),
      ));
      await tester.pump();
    }

    Finder inCard(Finder f) => find.descendant(of: card, matching: f);

    testWidgets('the card says this conversation is the contract between the two, under what it is about and above the deal', (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpCard(tester);
      expect(card, findsOneWidget);
      expect(inCard(find.text(sultan)), findsOneWidget);
      expect(inCard(line), findsOneWidget);
      expect(tester.getTopLeft(line).dy, greaterThanOrEqualTo(tester.getBottomLeft(find.byKey(header)).dy), reason: 'under what it is about');
      expect(tester.getBottomLeft(line).dy, lessThanOrEqualTo(tester.getTopLeft(_band('answer')).dy), reason: 'above the deal');
      expect(tester.takeException(), isNull);
    });

    testWidgets('a conversation about no advert and with no deal: the card is the contract line alone', (WidgetTester tester) async {
      store.thread = const ThreadDeal();
      await pumpCard(tester, withHeader: false);
      expect(card, findsOneWidget);
      expect(inCard(find.text(sultan)), findsOneWidget);
      expect(_key('dealStrip'), findsNothing);
      // Not asked for: no line, and with nothing else to say, no card.
      await pumpCard(tester, withHeader: false, contract: false);
      expect(line, findsNothing);
      expect(card, findsNothing);
    });

    testWidgets('THE KEYBOARD (or an account that is gone) takes the line away with the deal; what the conversation is about stays',
        (WidgetTester tester) async {
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpCard(tester, hidden: true);
      expect(inCard(find.byKey(header)), findsOneWidget);
      expect(line, findsNothing);
      expect(find.text(sultan), findsNothing);
      await pumpCard(tester, hidden: true, withHeader: false);
      expect(card, findsNothing, reason: 'nothing left to say');
    });

    testWidgets('a room with no name for the other person says «الطرف الآخر»', (WidgetTester tester) async {
      await pumpCard(tester, name: '  ');
      expect(inCard(find.text('هذه المحادثة هي العقد بينك وبين الطرف الآخر')), findsOneWidget);
    });

    testWidgets('a long name at a large text size keeps to two lines and to the card', (WidgetTester tester) async {
      const String long = 'عبدالرحمن بن عبدالعزيز بن عبدالله الشهري للمقاولات العامة والصيانة';
      store.thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      await pumpCard(tester, name: long, textScale: 1.3);
      expect(tester.takeException(), isNull);
      expect(tester.widget<Text>(find.descendant(of: line, matching: find.byType(Text))).maxLines, 2);
      expect(tester.getSize(line).width, lessThanOrEqualTo(tester.getSize(card).width));
    });
  });
}
