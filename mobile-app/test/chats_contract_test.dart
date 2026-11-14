// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CONTRACT LINE IS AT THE TOP OF THE CHATS PAGE (owner, 13 Nov 2026, first-hand: «add to the top of the chats that this is your
// contract with the user», «that chatting with the user is the contract», then «not in the chat . if should be in the main chats
// cards in the top it has to be this is the contract»). ONE card at the top, above the conversations, in the tab and on the
// pushed page, whatever the list holds: the skeleton, the conversations, an empty list, a failed read. A room says nothing of it
// (chat_room_deal_strip_test, «NOT IN THE ROOM»). In the tab nothing sits above it: the tab has no title of its own (the owner,
// 14 Nov 2026, first-hand: «in the chats page remove the chats title no need the bottom bar has it already»); pushed, the page
// is under its AppBar, which names it, since no bottom bar is there to.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:real_state/ui/widgets/home/animations.dart' show SkeletonList;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';

/// The owner's words, written out here on purpose and not read from the source: a change to the copy is a change to this line.
const String _contract = 'محادثتك مع المستخدم هي العقد بينكما';

/// J1, one page: [items], or a failed read; [hold] keeps the read out.
class _Store implements ChatStore {
  _Store(this.items, {this.fail = false});

  final List<ChatThreadModel> items;
  final bool fail;
  Completer<void>? hold;

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    await hold?.future;
    if (fail) throw Exception('offline');
    return ChatPage<ChatThreadModel>(items: items, cursor: null, hasMore: false);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

const String _name = 'مؤسسة البناء الحديث';

ChatThreadModel _thread(String id) => ChatThreadModel(
      id: id,
      participants: const <String>[_me, _other],
      participantNames: const <String, String>{_other: _name},
      lastMessageText: 'رسالة $id',
      lastMessageAt: DateTime.utc(2026, 11, 13, 12, 30),
      lastMessageSender: _other,
      unread: const <String, int>{},
    );

final Finder _card = find.byKey(const ValueKey<String>('chatsContract'));

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The chats page in the phone's size, as the shell's tab ([asTab]) or pushed with its AppBar, with the text at [scale].
Future<void> _pump(WidgetTester tester, _Store store, {required bool asTab, double scale = 1, bool settle = true}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: MaterialApp(
        builder: (BuildContext context, Widget? child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: Directionality(textDirection: TextDirection.rtl, child: child!),
        ),
        home: asTab ? const Scaffold(body: ChatsPage(myPhone: _me, asTab: true)) : const ChatsPage(myPhone: _me),
      ),
    ),
  ));
  if (settle) await _frames(tester);
}

void main() {
  test('the words are the owner\'s', () => expect(chatsContractText, _contract));

  testWidgets('in the tab: no title of its own, ONE card first on the page and above the first conversation, with its signed paper',
      (WidgetTester tester) async {
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1'), _thread('c2')]), asTab: true);
    expect(tester.takeException(), isNull);
    expect(_card, findsOneWidget);
    expect(find.descendant(of: _card, matching: find.text(_contract)), findsOneWidget);
    expect(find.text(_contract), findsOneWidget, reason: 'once on the page, not on every conversation');
    expect(find.descendant(of: _card, matching: find.byIcon(Icons.history_edu_outlined)), findsOneWidget);
    expect(find.text('رسالة c2'), findsOneWidget, reason: 'CONTROL: the conversations are drawn');
    expect(find.text('المحادثات'), findsNothing, reason: 'the bottom bar\'s «المحادثات» names the tab (owner, 14 Nov 2026)');
    final double top = tester.getTopLeft(_card).dy, bottom = tester.getBottomLeft(_card).dy;
    final double first = tester.getTopLeft(find.text('رسالة c1')).dy;
    expect(bottom, lessThanOrEqualTo(first), reason: 'above the first conversation');
    // Nothing of the page above the card: no title, under any name.
    final Finder texts = find.descendant(of: find.byType(ChatsPage), matching: find.byType(Text));
    expect(texts, findsWidgets, reason: 'CONTROL: the page\'s words are found');
    for (int i = 0; i < texts.evaluate().length; i++) {
      expect(tester.getTopLeft(texts.at(i)).dy, greaterThanOrEqualTo(top),
          reason: '«${tester.widget<Text>(texts.at(i)).data}» sits above the card');
    }
  });

  testWidgets('on the pushed page: under the AppBar, which names it, and above the first conversation', (WidgetTester tester) async {
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1')]), asTab: false);
    expect(tester.takeException(), isNull);
    expect(_card, findsOneWidget);
    expect(find.descendant(of: find.byType(AppBar), matching: find.text('المحادثات')), findsOneWidget,
        reason: 'pushed, no bottom bar names the page: its AppBar does, and holds the way back');
    expect(tester.getTopLeft(_card).dy, greaterThanOrEqualTo(tester.getBottomLeft(find.byType(AppBar)).dy), reason: 'under the AppBar');
    expect(tester.getBottomLeft(_card).dy, lessThanOrEqualTo(tester.getTopLeft(find.text('رسالة c1')).dy),
        reason: 'above the first conversation');
  });

  testWidgets('an empty list and a failed read keep the card at the top, above what they say', (WidgetTester tester) async {
    await _pump(tester, _Store(const <ChatThreadModel>[]), asTab: true);
    expect(_card, findsOneWidget);
    expect(find.text('لا توجد محادثات نشطة'), findsOneWidget, reason: 'CONTROL: the empty list is drawn');
    expect(tester.getBottomLeft(_card).dy, lessThanOrEqualTo(tester.getTopLeft(find.text('لا توجد محادثات نشطة')).dy));

    await _pump(tester, _Store(const <ChatThreadModel>[], fail: true), asTab: false);
    expect(_card, findsOneWidget);
    expect(find.text('إعادة المحاولة'), findsOneWidget, reason: 'CONTROL: the failed read is drawn');
    expect(tester.getBottomLeft(_card).dy, lessThanOrEqualTo(tester.getTopLeft(find.text('إعادة المحاولة')).dy));
  });

  testWidgets('while the first page is out (the skeleton), the card is already there', (WidgetTester tester) async {
    final _Store store = _Store(<ChatThreadModel>[_thread('c1')])..hold = Completer<void>();
    await _pump(tester, store, asTab: true, settle: false);
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(SkeletonList), findsOneWidget, reason: 'CONTROL: the read is still out');
    expect(_card, findsOneWidget);
    store.hold!.complete();
    await _frames(tester);
    expect(find.byType(SkeletonList), findsNothing);
    expect(_card, findsOneWidget);
    expect(find.text('رسالة c1'), findsOneWidget);
  });

  testWidgets('at 1.3x text the card keeps to two lines and to the page', (WidgetTester tester) async {
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1')]), asTab: true, scale: 1.3);
    expect(tester.takeException(), isNull, reason: 'no overflow');
    final Text text = tester.widget<Text>(find.descendant(of: _card, matching: find.text(_contract)));
    expect(text.maxLines, 2);
    final double page = tester.getSize(find.byType(ChatsPage)).width;
    expect(tester.getSize(_card).width, lessThanOrEqualTo(page));
  });
}
