// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROPERTY DEAL IN THE CHAT ROOM ITSELF (S-A/A-1; owner, 10 Nov 2026): the strip is in the room, between the header and the
// messages; the room reads the deal when it opens, again when the other party writes (not when this person does) and when the
// app comes back, and gives the conversation the keyboard's room. The strip's own words and buttons are deal_strip_test.dart's.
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

class _Live implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Deals implements DealStore {
  ThreadDeal thread = const ThreadDeal(candidates: <DealCandidate>[DealCandidate(advertId: 'a-1', title: 'شقة للإيجار في حي الملقا')]);

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// A cubit that counts what the room asks of it.
class _Spy extends DealCubit {
  _Spy(DealStore store) : super(store, _chat);

  int loads = 0, refreshes = 0;

  @override
  Future<void> load() {
    loads++;
    return super.load();
  }

  @override
  Future<void> refresh({Duration age = const Duration(seconds: 20)}) {
    refreshes++;
    return super.refresh(age: age);
  }
}

ChatMessageModel _msg(String id, String from) => ChatMessageModel(id: id, senderPhone: from, text: 'رسالة $id', sentAt: DateTime.utc(2026, 11, 10, 12));

final Finder _strip = find.byKey(const ValueKey<String>('dealStrip'));

/// A room's first page shimmers while it loads, so it never settles: a few frames, not pumpAndSettle.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 60));
  }
}

void main() {
  late _Live room;
  late _Spy deals;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    DealQuestionsAsked.forget();
    room = _Live();
    deals = _Spy(_Deals());
  });
  tearDown(() async {
    // A room that closed the cubit it was HANDED has closed it inside the test's fake clock, where this `await` could never be
    // answered: the test would hang instead of saying so. `isClosed` is set at once; the test below it names the fault.
    if (!deals.isClosed) await deals.close();
    await room.live.close();
  });

  /// [own]: hand the room NO cubit, so it builds (and must close) the API's, as it does in the app. [thread]: the list's row,
  /// which names what the conversation is about.
  Future<void> pump(WidgetTester tester, {_Spy? cubit, bool own = false, ChatThreadModel? thread}) async {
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
                chatId: _chat, myPhone: _me, otherPhone: _other, otherName: 'سلطان', deals: own ? null : (cubit ?? deals), thread: thread),
          ),
        ),
      ),
    ));
    await _frames(tester);
  }

  testWidgets('THE STRIP IS IN THE ROOM: read once when it opens, drawn between the header and the messages', (WidgetTester tester) async {
    await pump(tester);
    expect(deals.loads, 1, reason: 'one read of the thread\'s deal on open');
    expect(find.byKey(const ValueKey<String>('dealBand-propose')), findsOneWidget);
    expect(find.text('اتفقت مع \u2068سلطان\u2069؟'), findsOneWidget);
    final double header = tester.getBottomLeft(find.byType(AppBar)).dy;
    final double strip = tester.getTopLeft(_strip).dy;
    final double composer = tester.getTopLeft(find.byType(TextField)).dy;
    expect(strip, greaterThanOrEqualTo(header), reason: 'under the header');
    expect(strip, lessThan(composer), reason: 'above the box the person types in');
  });

  testWidgets('THE TOP CARD (owner, 13 Nov 2026): what the conversation is about and its deal are ONE card under the header, and the '
      'deal does not name again the ad the card\'s first row names', (WidgetTester tester) async {
    const String title = 'شقة للإيجار في حي الملقا';
    final _Spy asked = _Spy(_Deals()
      ..thread = ThreadDeal(
          deal: Deal(
              id: 'd-1', advertId: 'a-1', advertTitle: title, phase: DealPhase.proposed, mine: DealSide.taker,
              proposedAt: DateTime.utc(2026, 11, 13, 9))));
    addTearDown(() async {
      if (!asked.isClosed) await asked.close();
    });
    await pump(tester,
        cubit: asked,
        thread: ChatThreadModel(
          id: _chat,
          participants: const <String>[_me, _other],
          participantNames: const <String, String>{_other: 'سلطان'},
          lastMessageText: 'مرحبا',
          lastMessageAt: DateTime.utc(2026, 11, 13, 9),
          lastMessageSender: _other,
          unread: const <String, int>{_me: 0},
          projectSummary: title,
          advertKind: 'property',
          advertId: 'a-1',
        ));
    final Finder card = find.byKey(const ValueKey<String>('chatTopCard'));
    expect(card, findsOneWidget);
    expect(find.descendant(of: card, matching: find.byKey(const ValueKey<String>('chatAboutBand'))), findsOneWidget);
    expect(find.descendant(of: card, matching: find.byKey(const ValueKey<String>('dealBand-answer'))), findsOneWidget);
    expect(find.text('بخصوص العقار: $title'), findsOneWidget);
    // In the card: the dialog that asks the same question (E6, chat_room_deal_dialog_test) names the ad on its own.
    expect(find.descendant(of: card, matching: find.text('«$title»')), findsNothing, reason: 'named once, in the card\'s first row');
    expect(tester.getTopLeft(card).dy, greaterThanOrEqualTo(tester.getBottomLeft(find.byType(AppBar)).dy), reason: 'under the header');
    expect(tester.getBottomLeft(card).dy, lessThan(tester.getTopLeft(find.byType(TextField)).dy), reason: 'above the box one types in');
  });

  testWidgets('NOT IN THE ROOM (owner, 13 Nov 2026: «not in the chat»): a room about an advert with its deal, and a conversation '
      'about nothing with no deal, say nothing of the contract; the chats page says it (chats_contract_test)', (WidgetTester tester) async {
    final _Spy asked = _Spy(_Deals()
      ..thread = ThreadDeal(
          deal: Deal(
              id: 'd-1', advertId: 'a-1', advertTitle: 'فيلا', phase: DealPhase.proposed, mine: DealSide.taker,
              proposedAt: DateTime.utc(2026, 11, 13, 9))));
    addTearDown(() async {
      if (!asked.isClosed) await asked.close();
    });
    ChatThreadModel thread({String? kind}) => ChatThreadModel(
          id: _chat,
          participants: const <String>[_me, _other],
          participantNames: const <String, String>{_other: 'سلطان'},
          lastMessageText: 'مرحبا',
          lastMessageAt: DateTime.utc(2026, 11, 13, 9),
          lastMessageSender: _other,
          unread: const <String, int>{_me: 0},
          advertKind: kind ?? '',
          advertId: kind == null ? '' : 'a-1',
          projectSummary: kind == null ? '' : 'فيلا',
        );
    await pump(tester, cubit: asked, thread: thread(kind: 'property'));
    expect(find.byKey(const ValueKey<String>('chatTopCard')), findsOneWidget, reason: 'CONTROL: the top card is drawn');
    expect(find.textContaining('العقد'), findsNothing);
    expect(find.byKey(const ValueKey<String>('chatsContractDialog'), skipOffstage: false), findsNothing);
    expect(find.byKey(const ValueKey<String>('chatContract')), findsNothing);

    final _Spy none = _Spy(_Deals()..thread = const ThreadDeal());
    addTearDown(() async {
      if (!none.isClosed) await none.close();
    });
    await pump(tester, cubit: none, thread: thread());
    expect(find.byType(TextField), findsOneWidget, reason: 'CONTROL: the room is drawn');
    expect(find.textContaining('العقد'), findsNothing);
    expect(find.byKey(const ValueKey<String>('chatsContractDialog'), skipOffstage: false), findsNothing);
  });

  testWidgets('a conversation with no deal has no strip', (WidgetTester tester) async {
    final _Spy none = _Spy(_Deals()..thread = const ThreadDeal());
    addTearDown(() async {
      if (!none.isClosed) await none.close();
    });
    await pump(tester, cubit: none);
    expect(_strip, findsNothing);
  });

  testWidgets('THE OTHER PARTY WRITES: the room asks again; a message of this person\'s own does not', (WidgetTester tester) async {
    await pump(tester);
    expect(deals.refreshes, 0);

    room.live.add(<ChatMessageModel>[_msg('m1', _other)]);
    await tester.pump();
    await tester.pump();
    expect(deals.refreshes, 1, reason: 'they wrote: they may have answered since');

    room.live.add(<ChatMessageModel>[_msg('m2', _me), _msg('m1', _other)]);
    await tester.pump();
    await tester.pump();
    expect(deals.refreshes, 1, reason: 'this person\'s own message says nothing about the deal');

    room.live.add(<ChatMessageModel>[_msg('m3', _other), _msg('m2', _me), _msg('m1', _other)]);
    await tester.pump();
    await tester.pump();
    expect(deals.refreshes, 2, reason: 'a new message of theirs');
  });

  testWidgets('THE APP COMES BACK from the background: the room reads the deal AT ONCE, every time (E6, and since E8 through the '
      'page\'s own read again: a deal push that arrived while the app was away reached no room), not after the twenty seconds a '
      'message from the other party waits; a glance at the notification shade reads nothing', (WidgetTester tester) async {
    await pump(tester);
    expect(deals.loads, 1, reason: 'the room opening read it');
    Future<void> go(List<AppLifecycleState> through) async {
      for (final AppLifecycleState state in through) {
        tester.binding.handleAppLifecycleStateChanged(state);
        await tester.pump();
      }
      await tester.pump();
    }

    await go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused]);
    expect(deals.loads, 1, reason: 'going away asks nothing');
    await go(<AppLifecycleState>[AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]);
    expect(deals.loads, 2, reason: 'back within twenty seconds of the last read, and read again');
    await go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused,
        AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]);
    expect(deals.loads, 3, reason: 'each return reads');
    await go(<AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.resumed]);
    expect(deals.loads, 3, reason: 'a glance never left the foreground: a push then is heard in the room as usual');
    expect(deals.refreshes, 0, reason: 'never through the throttled read');
  });

  testWidgets('THE KEYBOARD takes the room, through the room\'s own Scaffold: the strip is hidden while it is up and back after', (WidgetTester tester) async {
    await pump(tester);
    expect(_strip, findsOneWidget);
    tester.view.viewInsets = const FakeViewPadding(bottom: 900);
    await _frames(tester);
    expect(_strip, findsNothing, reason: 'the keyboard is up');
    tester.view.viewInsets = FakeViewPadding.zero;
    await _frames(tester);
    expect(_strip, findsOneWidget, reason: 'the keyboard is down');
  });

  testWidgets('a cubit the room was handed is not the room\'s to close', (WidgetTester tester) async {
    await pump(tester);
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    expect(deals.isClosed, isFalse);
  });

  testWidgets('and the cubit the room BUILT is the room\'s to close: it is closed with the room', (WidgetTester tester) async {
    await pump(tester, own: true);
    final DealCubit built = tester.widget<DealStrip>(find.byType(DealStrip)).cubit;
    expect(built.isClosed, isFalse, reason: 'open while the room is');
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    expect(built.isClosed, isTrue, reason: 'the room built it, so the room closes it');
  });

  testWidgets('A ROOM THAT IS GONE is not asked again when the app comes back: the observer goes with the room', (WidgetTester tester) async {
    await pump(tester);
    expect(deals.loads, 1, reason: 'the room opening read it');
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    // From the background and back, which reads a room still on screen (E8); a glance alone would read nothing either way.
    for (final AppLifecycleState state in <AppLifecycleState>[
      AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused,
      AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
      await tester.pump();
    }
    await tester.pump();
    // The app coming back reads with load() (E6); counting refresh() alone would pass whatever the observer did.
    expect(deals.loads, 1, reason: 'the room is gone: nothing of it may still be listening to the app');
    expect(deals.refreshes, 0);
  });

  testWidgets('A PUSH HEARD while the room is on screen reads the deal again, at once: no deal push opens the conversation, and a '
      'proposal withdrawn or voided comes as `system` (owner, 12 Nov 2026: «every actions should push a notification and update '
      'the relevant page»)', (WidgetTester tester) async {
    await pump(tester);
    expect(deals.loads, 1);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(deals.loads, 2, reason: 'the strip kept what it read when the room opened');
    // A push says the deal may have moved: no twenty-second wait, as for a message from the other party.
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(deals.loads, 3, reason: 'a second push within twenty seconds read nothing');
  });

  testWidgets('A ROOM COVERED by a page hears a push and reads nothing; shown again, it reads the deal', (WidgetTester tester) async {
    await pump(tester);
    expect(deals.loads, 1);
    tester.state<NavigatorState>(find.byType(Navigator)).push(MaterialPageRoute<void>(
        builder: (_) => const Scaffold(body: Center(child: Text('صفحة فوق الغرفة')))));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('صفحة فوق الغرفة'), findsOneWidget);
    ShownPageNudge.pushHeard();
    await _frames(tester);
    expect(deals.loads, 1, reason: 'a room nobody sees read its deal');
    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(deals.loads, 2, reason: 'the room shown again kept the deal it read before');
  });
}
