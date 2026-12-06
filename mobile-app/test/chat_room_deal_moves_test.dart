// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OPEN CHAT MOVES WITH THE DEAL (the owner, 22 Nov 2026 walk, F45; answered 25 Nov: «4-ffix it»): the buyer taps «لا» and the
// seller's chat, open on his phone, went on saying «بانتظار تأكيد …» until he left it and came back. F45 was NOT REPRODUCED from
// origin: the walk's likely cause was F33's keyboard (the strip is not drawn while the keyboard is up; origin's 5bddc623f stops the
// dialog bringing it back, and M1 below draws the answer in one line while it is up). What this holds are the push gaps the finding
// names and the room's own channel that closes them. A property ad's deal and a goods listing's are the same path, so every arm
// here runs for both.
//
// What reaches an open room, and what the room does:
//   * the server's own event on the room's live stream (`event: deal`, 0520), which reaches a room that holds its stream where a push
//     may not arrive (a cap per recipient, a ceiling a day, no permission, no token, a push dropped while a read was out); a room whose
//     stream was cut off is told as it comes back (chat_api_test, M2);
//   * a push about a notice that names the conversation (a deal's): the same nudge, by the conversation's id;
//   each reads the room's strip and card again AT ONCE, in the same page (never a page left and opened), whether or not a read is
//   still out, and tells the inbox, because a deal that stopped being proposed has read its question's notice on the server (F59).
// ONE MOVE, ONE READ (L1): what is heard in one turn is one read of the strip and one of the thread, and the inbox is told once; a
// signal that comes while the read is out asks for ONE more, however many come.
// M1: while the keyboard is up the publisher still reads the answer, in one line with no button.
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
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '01a0c1d2-0000-7000-8000-0000000000c1';
const String _otherChat = '01a0c1d2-0000-7000-8000-0000000000c2';
const String _name = 'سلطان';

/// [_name] as the room's sentences say it: ONE isolate (pathwalk NAME-ISO), spelled, never built with the helper.
const String _said = '\u2068سلطان\u2069';

class _Live implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  /// The room's read of its thread (J3), counted, and held while [threadGate] is set (a read out).
  int threadReads = 0;
  Completer<void>? threadGate;

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    threadReads++;
    final Completer<void>? g = threadGate;
    if (g != null) await g.future;
    return null;
  }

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

/// The signed-in account, already loaded: a room reads its thread only with a profile above it.
class _Me extends UsersCubit {
  _Me() : super() {
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _me, stars: '0',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[], nafathVerified: true,
    );
  }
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
Finder _line(String key) => find.byKey(ValueKey<String>(key));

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

  /// The room over [_chat]; with [profile], a signed-in account above it, so the room reads its thread too (J3, counted).
  Future<void> pump(WidgetTester tester, {bool profile = false}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    addTearDown(tester.view.resetViewInsets);
    final ChatCubit chat = ChatCubit(store: room);
    addTearDown(chat.close);
    final UsersCubit? me = profile ? _Me() : null;
    if (me != null) addTearDown(me.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<ChatCubit>.value(value: chat),
          if (me != null) BlocProvider<UsersCubit>.value(value: me),
        ],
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

  /// The keyboard up or down, as the room hears it (`didChangeMetrics`): the bottom inset of the view.
  Future<void> keyboard(WidgetTester tester, {required bool up}) async {
    if (up) {
      tester.view.viewInsets = const FakeViewPadding(bottom: 900);
    } else {
      tester.view.resetViewInsets();
    }
    tester.binding.handleMetricsChanged();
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
        expect(find.text(dealWaitingText(_said, title, thing: thing)), findsOneWidget);
        final State<StatefulWidget> before = tester.state(find.byType(ChatRoomPage));

        // The buyer answers «لا»: the server's deal moves, and tells the conversation on its stream.
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        ChatNudge.moved(_chat);
        await _frames(tester);

        expect(_band('waiting'), findsNothing, reason: 'the room still waits on a buyer who answered');
        expect(_band('declined'), findsOneWidget);
        expect(find.text(dealDeclinedOwner(_said, title, thing: thing)), findsOneWidget);
        expect(identical(tester.state(find.byType(ChatRoomPage)), before), isTrue, reason: 'the page was left and opened again');
      });

      testWidgets('«نعم»: the publisher\'s open room draws the closing, then the rating, then its reading', (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.owner));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(_band('confirmed'), findsOneWidget);
        expect(find.text(dealConfirmedOwner(_said, title)), findsOneWidget);
        // The buyer rates: the rating moves the strip too (its wake is the rating's trigger, 0520).
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.owner, review: const DealReview(id: 'r-1', rate: 4, body: 'تعامل جيد')));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(find.text(dealRatedMe(_said)), findsOneWidget, reason: 'the rating did not reach the open room');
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
        // The room starts its read as the event loop turns (what is heard before it does is one read, L1), not in the same breath.
        await tester.pump(const Duration(milliseconds: 1));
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

      testWidgets('L1 — ONE MOVE, ONE READ: the server\'s event and its push heard in one turn read the strip once and the thread once, '
          'and tell the inbox once', (WidgetTester tester) async {
        int told = 0;
        final StreamSubscription<void> sub = NoticesMoved.stream.listen((void _) => told++);
        addTearDown(sub.cancel);
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester, profile: true);
        final int strip = server.reads, thread = room.threadReads;
        expect(thread, greaterThan(0), reason: 'CONTROL: the room reads its thread, so a count of it means something');
        // A read takes a while, as a network read does: the strip's and the thread's are out when the signals come.
        server.gate = Completer<void>();
        room.threadGate = Completer<void>();
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        ChatNudge.moved(_chat);                                              // the stream's event
        PushService.instance.foregroundForTesting(_push('dealDeclined'));    // and its push: the poke by id, and the page-on-screen's read
        await _frames(tester);
        expect(<int>[server.reads - strip, room.threadReads - thread], <int>[1, 1], reason: 'one decline heard twice was read twice');
        server.gate!.complete();
        room.threadGate!.complete();
        server.gate = null;
        room.threadGate = null;
        await _settle(tester);
        expect(<int>[server.reads - strip, room.threadReads - thread], <int>[1, 1], reason: 'a trailing read was made for a move already read');
        expect(told, 1, reason: 'the inbox was told once for one move');
        expect(_band('declined'), findsOneWidget);
      });

      testWidgets('L1 — A MOVE THAT LANDS DURING THE READ asks for ONE more, however many land: the newest state is the one drawn',
          (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester, profile: true);
        final int strip = server.reads, thread = room.threadReads;
        server.gate = Completer<void>();
        room.threadGate = Completer<void>();
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(<int>[server.reads - strip, room.threadReads - thread], <int>[1, 1], reason: 'CONTROL: one read is out');
        // The buyer answers «لا» while that read is out, and the move is told three times in three turns of the event loop.
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        for (int i = 0; i < 3; i++) {
          ChatNudge.moved(_chat);
          await tester.pump(const Duration(milliseconds: 20));
        }
        expect(<int>[server.reads - strip, room.threadReads - thread], <int>[1, 1], reason: 'a second read was started over the one out');
        server.gate!.complete();
        room.threadGate!.complete();
        server.gate = null;
        room.threadGate = null;
        await _settle(tester);
        expect(<int>[server.reads - strip, room.threadReads - thread], <int>[2, 2], reason: 'one trailing read, no more and no less');
        expect(_band('declined'), findsOneWidget, reason: 'the read that ended last drew the older state');
      });

      testWidgets('L1 — A PUSH ALONE reads once; the page-on-screen read it also starts is skipped while the move\'s read is out',
          (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester, profile: true);
        final int strip = server.reads, thread = room.threadReads;
        server.gate = Completer<void>();
        room.threadGate = Completer<void>();
        PushService.instance.foregroundForTesting(_push('dealDeclined'));
        await _frames(tester);
        server.gate!.complete();
        room.threadGate!.complete();
        server.gate = null;
        room.threadGate = null;
        await _settle(tester);
        expect(<int>[server.reads - strip, room.threadReads - thread], <int>[1, 1]);
      });

      testWidgets('M1 — THE PUBLISHER IS TYPING: the keyboard hides the bands, and the buyer\'s «لا» is still drawn, in one line with no button, where the wait was',
          (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        await keyboard(tester, up: true);
        expect(_line('dealWaitingLine'), findsOneWidget, reason: 'CONTROL: while typing, the wait is one line');
        expect(_band('waiting'), findsNothing, reason: 'CONTROL: the keyboard hides the band');
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.declined, DealSide.owner));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(find.text(dealDeclinedOwner(_said, title, thing: thing)), findsOneWidget, reason: 'the answer was not drawn while the publisher typed');
        expect(_line('dealQuietLine-declined'), findsOneWidget);
        expect(_line('dealWaitingLine'), findsNothing, reason: 'the wait is over and still said');
        expect(_band('declined'), findsNothing, reason: 'the band is not drawn over the keyboard');
        expect(tester.takeException(), isNull, reason: 'it fits the room it was given');
        await keyboard(tester, up: false);
        expect(_band('declined'), findsOneWidget, reason: 'the keyboard down brings the band back');
        expect(_line('dealQuietLine-declined'), findsNothing);
      });

      testWidgets('M1 — the closing too: the buyer\'s «نعم» while the publisher types is one line, without the rating prompt or any button',
          (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        await keyboard(tester, up: true);
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.confirmed, DealSide.owner));
        ChatNudge.moved(_chat);
        await _frames(tester);
        expect(find.text(dealConfirmedOwner(_said, title)), findsOneWidget);
        expect(_line('dealQuietLine-confirmed'), findsOneWidget);
        expect(_band('confirmed'), findsNothing);
        expect(find.byType(ElevatedButton), findsNothing);
        expect(find.byType(OutlinedButton), findsNothing);
      });

      testWidgets('M1 — nothing to say, nothing drawn: a withdrawn or voided deal while typing, and the buyer\'s side of a refusal and of a closing',
          (WidgetTester tester) async {
        server.thread = ThreadDeal(deal: _deal(thing, DealPhase.proposed, DealSide.owner));
        await pump(tester);
        await keyboard(tester, up: true);
        for (final DealPhase phase in <DealPhase>[DealPhase.withdrawn, DealPhase.voided]) {
          server.thread = ThreadDeal(deal: _deal(thing, phase, DealSide.owner));
          ChatNudge.moved(_chat);
          await _frames(tester);
          for (final String key in <String>['dealWaitingLine', 'dealQuietLine-declined', 'dealQuietLine-confirmed']) {
            expect(_line(key), findsNothing, reason: '$phase drew $key');
          }
        }
        for (final DealPhase phase in <DealPhase>[DealPhase.declined, DealPhase.confirmed]) {
          server.thread = ThreadDeal(deal: _deal(thing, phase, DealSide.taker));
          ChatNudge.moved(_chat);
          await _frames(tester);
          for (final String key in <String>['dealWaitingLine', 'dealQuietLine-declined', 'dealQuietLine-confirmed']) {
            expect(_line(key), findsNothing, reason: 'the person who answered was told what they answered: $phase drew $key');
          }
        }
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

  testWidgets('A ROOM LEFT BEFORE ITS FOLDED READ STARTS reads nothing and leaves no timer behind (L1)', (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: _deal(DealThing.good, DealPhase.proposed, DealSide.owner));
    await pump(tester);
    final int opened = server.reads;
    ChatNudge.moved(_chat);
    await tester.pump();                          // the event is heard; no time has passed, so the folded read has not started
    await tester.pumpWidget(const SizedBox());    // the room is left; a timer it kept would fail the test as still pending
    expect(server.reads, opened, reason: 'a room that was left read for a move');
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
