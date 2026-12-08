// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PUBLISHER'S WAIT, in the room, after «تم الاتفاق» (pathwalk F33 and item 24; the owner, 25 Nov 2026: «24 — fix it»): the publisher who
// proposed the deal read nothing of it, «the agreement banner disappears and nothing says بانتظار تأكيد <name>». Two ways the state
// was lost, both held here:
//   1. The dialog that confirms the proposal hands the focus back, when it closes, to the field that held it, and the composer's
//      keyboard rises again. The room draws no deal while the keyboard is up (the conversation keeps its room), so the band that
//      says «بانتظار تأكيد …» was hidden the moment it appeared, behind the keyboard the person never asked for. The room now lets
//      go of the composer before it asks, and a person who closes the dialog finds the band.
//   2. Whatever else raises the keyboard while the proposal is open, the wait is still SAID: one quiet line in the card, where the
//      band is not drawn (it is the band's own words, shortened to a line), never nothing.
// And the answer arriving is read again (the push, the app coming back): the line and the band go as the person named answers.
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
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '966552160050_966552160053';
const String _title = 'شقة للإيجار في حي الملقا';

class _Live implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The server's side of one thread's deal: the ad to propose, then the open proposal once it is made, answered when the test says.
class _Deals implements DealStore {
  ThreadDeal thread = const ThreadDeal(candidates: <DealCandidate>[DealCandidate(advertId: 'a-1', title: _title)]);
  int proposed = 0;

  Deal _made(DealPhase phase) => Deal(
      id: 'd-1', advertId: 'a-1', advertTitle: _title, phase: phase, mine: DealSide.owner, proposedAt: DateTime.utc(2026, 11, 25, 9));

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;

  @override
  Future<Deal> propose({required DealCandidate pick, required String chatId, num? quantity}) async {
    proposed++;
    final Deal made = _made(DealPhase.proposed);
    thread = ThreadDeal(deal: made);
    return made;
  }

  /// The person named answers «نعم»: the next read says so.
  void answered() => thread = ThreadDeal(deal: _made(DealPhase.confirmed));

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final Finder _composer = find.byType(TextField);
final Finder _waitingBand = find.byKey(const ValueKey<String>('dealBand-waiting'));
final Finder _waitingLine = find.byKey(const ValueKey<String>('dealWaitingLine'));
final Finder _proposeBand = find.byKey(const ValueKey<String>('dealBand-propose'));
const String _waitingWords = 'بانتظار تأكيد \u2068سلطان\u2069 لأخذ «$_title»';

Future<void> _frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 60));
  }
}

void main() {
  late _Live room;
  late _Deals server;
  late DealCubit deals;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    DealQuestionsAsked.forget();
    room = _Live();
    server = _Deals();
    deals = DealCubit(server, _chat);
  });
  tearDown(() async {
    if (!deals.isClosed) await deals.close();
    await room.live.close();
  });

  Future<void> pump(WidgetTester tester, {ChatThreadModel? thread}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    addTearDown(tester.view.resetViewInsets);
    final ChatCubit chat = ChatCubit(store: room);
    addTearDown(chat.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
        value: chat,
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: ChatRoomPage(chatId: _chat, myPhone: _me, otherPhone: _other, otherName: 'سلطان', deals: deals, thread: thread),
          ),
        ),
      ),
    ));
    await _frames(tester);
  }

  /// Types in the box, so the composer holds the focus, as a person's hand leaves it after writing and pressing «back».
  Future<void> focusComposer(WidgetTester tester) async {
    await tester.tap(_composer);
    await _frames(tester, 2);
    expect(FocusManager.instance.primaryFocus?.context?.findAncestorWidgetOfExactType<EditableText>(), isNotNull,
        reason: 'CONTROL: the composer holds the focus');
  }

  Future<void> propose(WidgetTester tester) async {
    await tester.tap(find.byKey(const ValueKey<String>('dealPropose')));
    await _frames(tester, 3);
    await tester.tap(find.byKey(const ValueKey<String>('dealDialogConfirm')));
    await _frames(tester, 6);
  }

  /// The keyboard up, as the room hears it (`didChangeMetrics`): the bottom inset of the view.
  Future<void> keyboard(WidgetTester tester, {required bool up}) async {
    if (up) {
      tester.view.viewInsets = const FakeViewPadding(bottom: 900);
    } else {
      tester.view.resetViewInsets();
    }
    tester.binding.handleMetricsChanged();
    await _frames(tester, 3);
  }

  bool composerHoldsFocus() => FocusManager.instance.primaryFocus?.context?.findAncestorWidgetOfExactType<EditableText>() != null;

  testWidgets('THE DIALOG LETS GO OF THE COMPOSER: after «تم الاتفاق» nothing holds the focus, so no keyboard comes back over the wait; '
      'the band says whom the publisher waits for, and for which advert', (WidgetTester tester) async {
    await pump(tester);
    await focusComposer(tester);
    expect(_proposeBand, findsOneWidget, reason: 'CONTROL: the question is asked');
    await propose(tester);
    expect(server.proposed, 1, reason: 'the proposal was made');
    expect(composerHoldsFocus(), isFalse, reason: 'the dialog handed the focus back to the box, whose keyboard rises over the band');
    expect(_proposeBand, findsNothing, reason: 'the question is answered');
    expect(_waitingBand, findsOneWidget, reason: '«بانتظار تأكيد …» is drawn');
    expect(find.descendant(of: _waitingBand, matching: find.text(_waitingWords)), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('dealWithdraw')), findsOneWidget, reason: 'and the way to take it back');
  });

  testWidgets('THE WAIT IS NEVER LEFT UNSAID: while the keyboard is up, the band is not drawn and ONE LINE says the same', (WidgetTester tester) async {
    await pump(tester);
    await propose(tester);
    expect(_waitingBand, findsOneWidget, reason: 'CONTROL: with the keyboard down, the band');
    expect(_waitingLine, findsNothing, reason: 'CONTROL: and not the line beside it');
    await keyboard(tester, up: true);
    expect(_waitingBand, findsNothing, reason: 'the conversation keeps its room');
    expect(_waitingLine, findsOneWidget, reason: 'but the person who is typing still reads that the wait is on');
    expect(find.descendant(of: _waitingLine, matching: find.text(_waitingWords)), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('dealWithdraw')), findsNothing, reason: 'no button in a line');
    expect(tester.takeException(), isNull, reason: 'it fits the room it was given');
    await keyboard(tester, up: false);
    expect(_waitingBand, findsOneWidget);
    expect(_waitingLine, findsNothing);
  });

  testWidgets('THE LINE SAYS ONLY THAT: with the keyboard up, a question not yet asked, a deal answered and a room with no deal draw none',
      (WidgetTester tester) async {
    await pump(tester);
    await keyboard(tester, up: true);
    expect(_proposeBand, findsNothing);
    expect(_waitingLine, findsNothing, reason: 'nothing was proposed');
    await keyboard(tester, up: false);
    await propose(tester);
    server.answered();
    await deals.load();
    await _frames(tester, 3);
    expect(find.byKey(const ValueKey<String>('dealBand-confirmed')), findsOneWidget, reason: 'CONTROL: the answer is drawn');
    await keyboard(tester, up: true);
    expect(_waitingLine, findsNothing, reason: 'the person named answered');
  });

  testWidgets('A CHAT THE ADVERT\'S CLOSING MADE READ-ONLY offers no deal and says no wait, keyboard or not', (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: server._made(DealPhase.proposed));
    await pump(
        tester,
        thread: ChatThreadModel(
          id: _chat,
          participants: const <String>[_me, _other],
          participantNames: const <String, String>{_other: 'سلطان'},
          lastMessageText: 'مرحبا',
          lastMessageAt: DateTime.utc(2026, 11, 25, 9),
          lastMessageSender: _other,
          unread: const <String, int>{_me: 0},
          projectSummary: _title,
          advertKind: 'property',
          advertId: 'a-1',
          closedAt: DateTime.utc(2026, 11, 25, 12),
          closedAs: ChatThreadModel.readOnly,
        ));
    expect(_waitingBand, findsNothing, reason: 'nothing can be proposed or answered in a read-only chat');
    await keyboard(tester, up: true);
    expect(_waitingLine, findsNothing, reason: 'and no wait is said there either');
  });

  testWidgets('AN ACCOUNT THAT IS GONE has its deal drawn nowhere: no band, and no wait said in one line while the keyboard is up (0435 voided it)',
      (WidgetTester tester) async {
    server.thread = ThreadDeal(deal: server._made(DealPhase.proposed));
    await pump(
        tester,
        thread: ChatThreadModel(
          id: _chat,
          participants: const <String>[_me, _other],
          participantNames: const <String, String>{_other: 'سلطان'},
          lastMessageText: 'مرحبا',
          lastMessageAt: DateTime.utc(2026, 11, 25, 9),
          lastMessageSender: _other,
          unread: const <String, int>{_me: 0},
          projectSummary: _title,
          advertKind: 'property',
          advertId: 'a-1',
          otherGone: true,
        ));
    expect(_waitingBand, findsNothing, reason: 'no deal is offered or answered with an account that left');
    await keyboard(tester, up: true);
    expect(_waitingBand, findsNothing);
    expect(_waitingLine, findsNothing, reason: 'and the line is not drawn over a person who is not there');
  });

  testWidgets('THE ANSWER ARRIVES (a push, or the app coming back): the room reads the deal again and the wait goes, band and line alike',
      (WidgetTester tester) async {
    await pump(tester);
    await propose(tester);
    expect(_waitingBand, findsOneWidget);
    server.answered();
    for (final AppLifecycleState state in <AppLifecycleState>[
      AppLifecycleState.inactive, AppLifecycleState.hidden, AppLifecycleState.paused,
      AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
      await tester.pump();
    }
    await _frames(tester, 4);
    expect(_waitingBand, findsNothing, reason: 'the page read the deal again when it came back, and the wait is over');
    expect(find.byKey(const ValueKey<String>('dealBand-confirmed')), findsOneWidget);
    await keyboard(tester, up: true);
    expect(_waitingLine, findsNothing);
  });
}
