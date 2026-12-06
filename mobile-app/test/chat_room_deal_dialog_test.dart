// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// E6, THE QUESTION ASKED IN A DIALOG (the owner, 13 Nov 2026, first-hand: «when the user send that a properrty is confirmed by one
// side the request goes to the other side but doees not update and show the confimration the notfication should update the chat
// and show the dialog»). The publisher's «تم الاتفاق» sends the person named a push; the room they are in reads its deal (on the
// push heard, on the app coming back, on opening, on being shown again) and a proposal waiting on THIS person is asked in a dialog
// as well as in the band: once per proposal, with the band's words and answers, through the same cubit, to that proposal only.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '966552160050_966552160053';
const String _ad = 'فيلا في مكة';

class _Live implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The server: what the thread's deal reads as, and every answer it was sent, in order.
class _Deals implements DealStore {
  ThreadDeal thread = const ThreadDeal();
  final List<(String, bool)> answered = <(String, bool)>[];

  /// While set, an answer waits for it: the call is out.
  Completer<void>? hold;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;

  @override
  Future<Deal> answer(String dealId, {required bool accept}) async {
    answered.add((dealId, accept));
    if (hold != null) await hold!.future;
    final Deal now = _deal(dealId, phase: accept ? DealPhase.confirmed : DealPhase.declined);
    thread = ThreadDeal(deal: now);
    return now;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A cubit that counts the room's reads.
class _Spy extends DealCubit {
  _Spy(DealStore store) : super(store, _chat);

  int loads = 0;

  @override
  Future<void> load() {
    loads++;
    return super.load();
  }
}

Deal _deal(String id, {DealPhase phase = DealPhase.proposed, DealSide mine = DealSide.taker, String title = _ad}) => Deal(
    id: id, advertId: 'ad-$id', advertTitle: title, phase: phase, mine: mine, proposedAt: DateTime.utc(2026, 11, 13, 14));

/// A proposal from the publisher, waiting on this person.
ThreadDeal _asks(String id, {String title = _ad}) => ThreadDeal(deal: _deal(id, title: title));

final Finder _dialog = find.byKey(const ValueKey<String>('dealAnswerDialog'));
final Finder _yes = find.byKey(const ValueKey<String>('dealAnswerYes'));
final Finder _no = find.byKey(const ValueKey<String>('dealAnswerNo'));
final Finder _later = find.byKey(const ValueKey<String>('dealAnswerLater'));
final Finder _band = find.byKey(const ValueKey<String>('dealBand-answer'));
final Finder _room = find.byType(ChatRoomPage);

Finder _inDialog(String text) => find.descendant(of: _dialog, matching: find.text(text));

/// A room's first page shimmers while it loads, so it never settles: frames, not pumpAndSettle. Enough of them for a dialog to
/// come in or go out.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 60));
  }
}

/// The app to the background and back, as Flutter tells it (E8: only a return from the background reads the room again).
Future<void> _comeBack(WidgetTester tester) async {
  for (final AppLifecycleState state in <AppLifecycleState>[
    AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused,
    AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed,
  ]) {
    tester.binding.handleAppLifecycleStateChanged(state);
    await tester.pump();
  }
  await _frames(tester);
}

void main() {
  late _Live room;
  late _Deals server;
  late _Spy deals;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // A tap that lands on nothing fails the test instead of warning (docs/LESSONS.md, 13 Nov 2026).
    WidgetController.hitTestWarningShouldBeFatal = true;
    DealQuestionsAsked.forget();
    room = _Live();
    server = _Deals();
    deals = _Spy(server);
  });
  tearDown(() async {
    WidgetController.hitTestWarningShouldBeFatal = false;
    if (!deals.isClosed) await deals.close();
    await room.live.close();
  });

  Future<void> pump(WidgetTester tester, {bool gone = false}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final ChatCubit chat = ChatCubit(store: room);
    addTearDown(chat.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
        value: chat,
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: ChatRoomPage(
              chatId: _chat,
              myPhone: _me,
              otherPhone: _other,
              otherName: 'سلطان',
              deals: deals,
              thread: !gone
                  ? null
                  : ChatThreadModel(
                      id: _chat,
                      participants: const <String>[_me, _other],
                      participantNames: const <String, String>{_other: 'سلطان'},
                      lastMessageText: 'مرحبا',
                      lastMessageAt: DateTime.utc(2026, 11, 13, 9),
                      lastMessageSender: _other,
                      unread: const <String, int>{_me: 0},
                      otherGone: true,
                    ),
            ),
          ),
        ),
      ),
    ));
    await _frames(tester);
  }

  testWidgets('A PROPOSAL WAITING ON THIS PERSON is asked in a dialog when the room opens: the band\'s own question, the ad, «نعم» '
      '«لا» «لاحقًا»; the band asks too', (WidgetTester tester) async {
    server.thread = _asks('d-1');
    await pump(tester);
    expect(_dialog, findsOneWidget);
    expect(_inDialog(dealAnswerTitle('\u2068سلطان\u2069', thing: DealThing.property)), findsOneWidget);
    expect(_inDialog('«$_ad»'), findsOneWidget);
    expect(_inDialog(dealYes(DealThing.property)), findsOneWidget);
    expect(_inDialog(kDealNo), findsOneWidget);
    expect(_inDialog(kDealLater), findsOneWidget);
    expect(_band, findsOneWidget, reason: 'the band under the dialog asks the same question');
    expect(server.answered, isEmpty, reason: 'asking answers nothing');
  });

  testWidgets('«نعم» in the dialog answers THAT proposal, yes, through the room\'s cubit; the dialog closes when the answer lands, '
      'and the room stays', (WidgetTester tester) async {
    server.thread = _asks('d-1');
    await pump(tester);
    await tester.tap(_yes);
    await _frames(tester);
    expect(server.answered, <(String, bool)>[('d-1', true)]);
    expect(_dialog, findsNothing);
    expect(_room, findsOneWidget, reason: 'closing the dialog did not take the room with it');
    expect(find.byKey(const ValueKey<String>('dealBand-confirmed')), findsOneWidget, reason: 'the strip shows what came of it');
    // Later reads land after the dialog has gone: none of them may pop the room.
    unawaited(deals.load());
    await _frames(tester);
    expect(_room, findsOneWidget);
  });

  testWidgets('«لا» in the dialog answers THAT proposal, no; the dialog closes and the room stays', (WidgetTester tester) async {
    server.thread = _asks('d-1');
    await pump(tester);
    await tester.tap(_no);
    await _frames(tester);
    expect(server.answered, <(String, bool)>[('d-1', false)]);
    expect(_dialog, findsNothing);
    expect(_room, findsOneWidget);
  });

  testWidgets('WHILE AN ANSWER IS OUT the dialog\'s two answers wait, so one tap is one answer', (WidgetTester tester) async {
    server.thread = _asks('d-1');
    server.hold = Completer<void>();
    await pump(tester);
    await tester.tap(_yes);
    await tester.pump();
    expect(tester.widget<ElevatedButton>(_yes).onPressed, isNull);
    expect(tester.widget<OutlinedButton>(_no).onPressed, isNull);
    server.hold!.complete();
    await _frames(tester);
    expect(server.answered, <(String, bool)>[('d-1', true)]);
    expect(_dialog, findsNothing);
  });

  testWidgets('«لاحقًا» closes it and sends nothing; the band still asks; a push, the app coming back and the room opened again do '
      'not ask about that proposal again; a NEW proposal is asked', (WidgetTester tester) async {
    server.thread = _asks('d-1');
    await pump(tester);
    await tester.tap(_later);
    await _frames(tester);
    expect(_dialog, findsNothing);
    expect(server.answered, isEmpty);
    expect(_band, findsOneWidget, reason: 'the question stays in the band');
    expect(_room, findsOneWidget);

    final int before = deals.loads;
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(deals.loads, before + 1, reason: 'the push was heard and the deal read');
    expect(_dialog, findsNothing, reason: '«لاحقًا» stays said');
    await _comeBack(tester);
    expect(deals.loads, before + 2);
    expect(_dialog, findsNothing);

    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    deals = _Spy(server);
    await pump(tester);
    expect(_band, findsOneWidget);
    expect(_dialog, findsNothing, reason: 'the room opened again: still the same proposal, asked once in this run of the app');

    server.thread = _asks('d-2', title: 'شقة في جدة');
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(_dialog, findsOneWidget, reason: 'another proposal is another question');
    expect(_inDialog('«شقة في جدة»'), findsOneWidget);
  });

  testWidgets('THE OWNER\'S CASE: the room is open with no question; the publisher asks; the push is heard while the room is shown, '
      'and the band AND the dialog come without a touch', (WidgetTester tester) async {
    await pump(tester);
    expect(_dialog, findsNothing);
    expect(_band, findsNothing);
    server.thread = _asks('d-3');
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(_band, findsOneWidget);
    expect(_dialog, findsOneWidget);
  });

  testWidgets('THE APP WAS AWAY when the push came: coming back reads the deal at once, within twenty seconds of the last read, and '
      'asks', (WidgetTester tester) async {
    await pump(tester);
    server.thread = _asks('d-4');
    await _comeBack(tester);
    expect(_band, findsOneWidget);
    expect(_dialog, findsOneWidget);
  });

  testWidgets('NOT ASKED: the publisher\'s own proposal (it waits on the OTHER person)', (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: _deal('d-5', mine: DealSide.owner));
    await pump(tester);
    expect(find.byKey(const ValueKey<String>('dealBand-waiting')), findsOneWidget, reason: 'the publisher sees the wait');
    expect(_dialog, findsNothing);
  });

  testWidgets('NOT ASKED: a proposal already answered, and one taken back', (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: _deal('d-6', phase: DealPhase.confirmed));
    await pump(tester);
    expect(_dialog, findsNothing);
    server.thread = ThreadDeal(deal: _deal('d-7', phase: DealPhase.withdrawn));
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(_dialog, findsNothing);
  });

  testWidgets('NOT ASKED: an account that is gone (no deal is drawn for one)', (WidgetTester tester) async {
    server.thread = _asks('d-8');
    await pump(tester, gone: true);
    expect(_dialog, findsNothing);
  });

  testWidgets('THE PROPOSAL LEAVES while the dialog is open (the publisher took it back): the dialog closes itself, sends nothing, and '
      'the room stays, however many reads land', (WidgetTester tester) async {
    server.thread = _asks('d-9');
    await pump(tester);
    expect(_dialog, findsOneWidget);
    server.thread = ThreadDeal(deal: _deal('d-9', phase: DealPhase.withdrawn));
    unawaited(deals.load());
    await _frames(tester);
    expect(_dialog, findsNothing);
    expect(server.answered, isEmpty);
    expect(_room, findsOneWidget);
    unawaited(deals.load());
    await _frames(tester);
    expect(_room, findsOneWidget, reason: 'a second read after the close pops nothing');
  });

  testWidgets('ANOTHER PROPOSAL arrives while the dialog is open: the dialog for the first closes, and the new one is asked', (WidgetTester tester) async {
    server.thread = _asks('d-10');
    await pump(tester);
    server.thread = _asks('d-11', title: 'أرض في الرياض');
    unawaited(deals.load());
    await _frames(tester);
    expect(_dialog, findsOneWidget);
    expect(_inDialog('«أرض في الرياض»'), findsOneWidget);
    expect(_inDialog('«$_ad»'), findsNothing);
    await tester.tap(_yes);
    await _frames(tester);
    expect(server.answered, <(String, bool)>[('d-11', true)], reason: 'the answer went to the proposal on screen');
  });

  testWidgets('A ROOM UNDER ANOTHER PAGE does not ask over that page; shown again, it reads the deal and asks', (WidgetTester tester) async {
    await pump(tester);
    tester.state<NavigatorState>(find.byType(Navigator)).push(MaterialPageRoute<void>(
        builder: (_) => const Scaffold(body: Center(child: Text('صفحة فوق الغرفة')))));
    await _frames(tester);
    server.thread = _asks('d-12');
    unawaited(deals.load());
    await _frames(tester);
    expect(find.text('صفحة فوق الغرفة'), findsOneWidget);
    expect(_dialog, findsNothing, reason: 'nothing pops up over another page');
    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    await _frames(tester);
    expect(_dialog, findsOneWidget, reason: 'shown again, the room read the deal and asked: the covered read did not use up the ask');
  });

  testWidgets('THE CUBIT sends an answer only to the proposal it was asked about: another one on screen is not answered, the person is '
      'told, and the strip is read again; the band\'s answer (no id) answers the open one', (WidgetTester tester) async {
    final DealCubit cubit = DealCubit(server, _chat);
    addTearDown(cubit.close);
    server.thread = _asks('d-13');
    await cubit.load();
    final int reads = server.answered.length;
    expect(await cubit.answer(true, dealId: 'd-old'), isFalse);
    await tester.pump();
    expect(server.answered.length, reads, reason: 'nothing was sent');
    expect(cubit.state.error, kDealNotFound);
    expect(cubit.state.errors, 1);
    expect(await cubit.answer(true), isTrue);
    expect(server.answered, <(String, bool)>[('d-13', true)]);
  });
}
