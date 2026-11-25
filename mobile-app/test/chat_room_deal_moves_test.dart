// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OPEN CHAT MOVES WITH THE DEAL (the owner, 22 Nov 2026 walk, F45; answered 25 Nov: «4-ffix it»): the buyer taps «لا» and the
// seller's chat, open on his phone, went on saying «بانتظار تأكيد …» until he left it and came back. A property ad's deal and a
// goods listing's are the same path, so every arm here runs for both.
//
// What reaches an open room, and what the room does:
//   * the server's own event on the room's live stream (`event: deal`, 0520), which is certain where a push is not (a cap per
//     recipient, a ceiling a day, no permission, no token, a push dropped while a read was out);
//   * a push about a notice that names the conversation (a deal's): the same nudge, by the conversation's id;
//   each reads the room's strip and card again AT ONCE, in the same page (never a page left and opened), whether or not a read is
//   still out, and tells the inbox, because a deal that stopped being proposed has read its question's notice on the server (F59).
// A move of another conversation, and a message's push, read nothing; a room that was left listens to nothing.
import 'dart:async';

import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/notices_moved.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _otherChat = '01a0c1d2-0000-7000-8000-0000000000c2';
const String _name = 'سلطان';

class _Live implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The deal as the server holds it NOW: the test moves it, then tells the room; a read is answered as it stands when it is ANSWERED,
/// after [gate] when one is set (so a read can be out while the deal moves).
class _Deals implements DealStore {
  ThreadDeal thread = const ThreadDeal();
  int reads = 0;
  Completer<void>? gate;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async {
    reads++;
    final Completer<void>? g = gate;
    if (g != null) await g.future;
    return thread;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Deal _deal(DealThing thing, DealPhase phase, DealSide mine, {DealReview? review, bool canRate = false}) => Deal(
      id: 'd-1',
      thing: thing,
      advertId: 'a-1',
      advertTitle: thing == DealThing.good ? 'بورسلان ٦٠×٦٠' : 'شقة للإيجار في حي الملقا',
      phase: phase,
      mine: mine,
      proposedAt: DateTime.utc(2026, 11, 25, 9),
      review: review,
      canRate: canRate,
    );

String _title(DealThing thing) => thing == DealThing.good ? 'بورسلان ٦٠×٦٠' : 'شقة للإيجار في حي الملقا';

Finder _band(String kind) => find.byKey(ValueKey<String>('dealBand-$kind'));

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 60));
  }
}

/// The in-app banner of a push heard while the app is open has its own timer: run out, so a test leaves nothing pending.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(seconds: 1));
  }
}

RemoteMessage _push(String type, {String targetType = 'chat', String? target}) => RemoteMessage(
      data: <String, dynamic>{'type': type, 'targetType': targetType, 'targetId': target ?? _chat},
      notification: const RemoteNotification(title: 'صفقة', body: 'تفاصيل'),
    );

void main() {
  late _Live room;
  late _Deals server;
  late DealCubit cubit;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    DealQuestionsAsked.forget();
    room = _Live();
    server = _Deals();
    cubit = DealCubit(server, _chat);
  });
  tearDown(() async {
    if (!cubit.isClosed) await cubit.close();
    await room.live.close();
  });

  Future<void> pump(WidgetTester tester) async {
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
          navigatorKey: PushService.instance.navigatorKey,
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: ChatRoomPage(chatId: _chat, myPhone: _me, otherPhone: _other, otherName: _name, deals: cubit),
          ),
        ),
      ),
    ));
    await _frames(tester);
  }

  for (final DealThing thing in DealThing.values) {
    final String kind = thing == DealThing.good ? 'goods' : 'property';
    final String title = _title(thing);

    group('a $kind deal', () {
      testWidgets('THE PUBLISHER\'S OPEN ROOM: the buyer\'s «لا» (the server\'s event) draws «لم يؤكد» in the SAME page, with no leaving', (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        expect(_band('waiting'), findsOneWidget, reason: 'CONTROL: waiting on the buyer');
        expect(find.text(dealWaitingText(_name, title, thing: thing)), findsOneWidget);
        final State<StatefulWidget> before = tester.state(find.byType(ChatRoomPage));

        // The buyer answers «لا»: the server's deal moves, and tells the conversation on its stream.
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        ChatNudge.moved(_chat);
        await _frames(tester);

        expect(_band('waiting'), findsNothing, reason: 'the room still waits on a buyer who answered');
        expect(_band('declined'), findsOneWidget);
        expect(find.text(dealDeclinedOwner(_name, title, thing: thing)), findsOneWidget);
        expect(identical(tester.state(find.byType(ChatRoomPage)), before), isTrue, reason: 'the page was left and opened again');
      });

      testWidgets('«نعم»: the publisher\'s open room draws the closing, then the rating, then its reading', (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.owner));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(_band('confirmed'), findsOneWidget);
        expect(find.text(dealConfirmedOwner(_name, title)), findsOneWidget);
        // The buyer rates: the rating moves the strip too (its wake is the rating's trigger, 0520).
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.owner, review: const DealReview(id: 'r-1', rate: 4, body: 'تعامل جيد')));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(find.text(dealRatedMe(_name)), findsOneWidget, reason: 'the rating did not reach the open room');
      });

      testWidgets('THE BUYER\'S OPEN ROOM: a proposal reaches it, and the publisher taking it back removes the question', (WidgetTester tester) async {
        await pump(tester);
        expect(_band('answer'), findsNothing, reason: 'CONTROL: nothing is asked yet');
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.taker));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(_band('answer'), findsOneWidget, reason: 'the proposal did not reach the open room');
        // The dialog the proposal asks (E6) is the room\'s own business; put it away so the strip is what is read.
        final NavigatorState nav = tester.state(find.byType(Navigator).first);
        while (nav.canPop()) {
          nav.pop();
          await _frames(tester);
        }
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.withdrawn, DealSide.taker));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(_band('answer'), findsNothing, reason: 'the withdrawn question is still asked');
      });

      testWidgets('THE BUYER\'S RATING PROMPT arrives on the «نعم» of the open room', (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.taker));
        await pump(tester);
        expect(find.text(kDealRateButton), findsNothing, reason: 'CONTROL: nothing to rate yet');
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.taker, canRate: true));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(find.text(kDealRateButton), findsOneWidget, reason: 'the prompt to rate did not reach the open room');
      });

      testWidgets('A READ STILL OUT does not swallow the move: the newest read is the one drawn (the deal moved while it was out)', (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        final int opened = server.reads;
        // A read that was asked before the deal moved, and has not been answered.
        server.gate = Completer<void>();
        unawaited(cubit.load());
        await tester.pump();
        expect(server.reads, opened + 1, reason: 'CONTROL: a read is out');
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        ChatNudge.moved(_chat);
        await tester.pump();
        expect(server.reads, opened + 2, reason: 'the move was dropped because a read was out');
        server.gate!.complete();
        server.gate = null;
        await _frames(tester);
        expect(_band('declined'), findsOneWidget);
        expect(_band('waiting'), findsNothing, reason: 'the older read, answered last, drew over the newer');
      });

      testWidgets('A PUSH about a notice naming this conversation tells the room by its id; a message\'s push, a milestone\'s and another '
          'conversation\'s do not', (WidgetTester tester) async {
        final List<String> told = <String>[];
        final StreamSubscription<String> sub = ChatNudge.moves.listen(told.add);
        addTearDown(sub.cancel);
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);

        PushService.instance.foregroundForTesting(_push('dealDeclined'));
        await _settle(tester);
        expect(told, <String>[_chat]);
        PushService.instance.foregroundForTesting(_push('dealConfirmed'));
        PushService.instance.foregroundForTesting(_push('system'));
        PushService.instance.foregroundForTesting(_push('newComment'));
        await _settle(tester);
        expect(told, <String>[_chat, _chat, _chat, _chat], reason: 'each notice about the conversation tells it');
        told.clear();
        PushService.instance.foregroundForTesting(_push('newMessage'));
        PushService.instance.foregroundForTesting(_push('projectMilestone'));
        PushService.instance.foregroundForTesting(_push('dealDeclined', targetType: 'property'));
        PushService.instance.foregroundForTesting(_push('moderation', targetType: 'listing'));
        await _settle(tester);
        expect(told, isEmpty, reason: 'a message, a milestone (its own nudge), or a notice that names no conversation moved a deal');
      });

      testWidgets('THE PUSH ALONE moves the room, with the stream silent: a «لا» pushed to the open room is drawn', (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        PushService.instance.foregroundForTesting(_push('dealDeclined'));
        await _settle(tester);
        expect(_band('declined'), findsOneWidget);
      });
    });
  }

  testWidgets('ANOTHER CONVERSATION\'S move reads nothing here', (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: _deal(DealThing.good, DealPhase.proposed, DealSide.owner));
    await pump(tester);
    final int opened = server.reads;
    ChatNudge.moved(_otherChat);
    ChatNudge.moved('');
    await _frames(tester);
    expect(server.reads, opened, reason: 'the room read for a conversation that is not its own');
  });

  testWidgets('THE INBOX IS TOLD once per move the room hears (F59): the deal that stopped being proposed has read its question', (WidgetTester tester) async {
    int told = 0;
    final StreamSubscription<void> sub = NoticesMoved.stream.listen((void _) => told++);
    addTearDown(sub.cancel);
    server.thread = ThreadDeal(deal: _deal(DealThing.good, DealPhase.proposed, DealSide.taker));
    await pump(tester);
    expect(told, 0, reason: 'opening the room tells nobody');
    ChatNudge.moved(_chat);
    await _frames(tester);
    expect(told, 1);
    ChatNudge.moved(_otherChat);
    await _frames(tester);
    expect(told, 1, reason: 'another conversation\'s move is not this person\'s');
  });

  testWidgets('A ROOM THAT WAS LEFT listens to nothing, and reads nothing for a move', (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: _deal(DealThing.property, DealPhase.proposed, DealSide.owner));
    final int listeningBefore = ChatNudge.listeningToMoves;
    await pump(tester);
    expect(ChatNudge.listeningToMoves, listeningBefore + 1, reason: 'the room listens while it lives, or this proves nothing');
    final int opened = server.reads;
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    expect(ChatNudge.listeningToMoves, listeningBefore, reason: 'a room that was left went on listening for the life of the app');
    ChatNudge.moved(_chat);
    await _frames(tester);
    expect(server.reads, opened);
  });
}
