// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CHATS TAB READS AGAIN WHEN IT IS CHOSEN AGAIN, AND NOT ON A WALK BACK FROM A ROOM (the owner, 12 Nov 2026, first-hand:
// «update any page you navigate to it»). The tab is kept in the shell, so it was read once, when first opened, and served
// from memory for five minutes after (ChatCubit.threadsTtl): a conversation that moved while another tab was in front
// showed as it was. Now choosing the tab again reads its first page again, quietly, inside the five minutes too. A page
// above the list closing reads nothing: a room left patches its own row (ChatCubit.patchThreadAfterRoom), which is the
// read on every walk back that patch exists to save. A push heard while the list is on screen reads it again
// (ShownPageNudge). The shell is built the way HomePage builds it: an IndexedStack, each tab under a TickerMode.
import 'dart:async';
import 'dart:math' show min;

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
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';

/// J1, counted: one page per read, the last page again after the pages run out; [hold] keeps a read out.
class _Store implements ChatStore {
  _Store(this.pages);

  final List<List<ChatThreadModel>> pages;
  int reads = 0;
  Completer<void>? hold;

  /// The tab each read was for: the page reads the tab it shows, «مفتوحة · الكل» here.
  final Set<String> tabs = <String>{};

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    reads++;
    tabs.add('${state?.wire}/${kind?.wire}');
    final List<ChatThreadModel> page = pages[min(reads - 1, pages.length - 1)];
    await hold?.future;
    return ChatPage<ChatThreadModel>(items: page, cursor: null, hasMore: false);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

ChatThreadModel _thread(String id, String last) => ChatThreadModel(
      id: id,
      participants: const <String>[_me, _other],
      participantNames: const <String, String>{_other: 'مؤسسة البناء الحديث'},
      lastMessageText: last,
      lastMessageAt: DateTime.utc(2026, 11, 12, 12, 30),
      lastMessageSender: _other,
      unread: const <String, int>{},
    );

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The shell: the chats tab (0) and another (1), the current one under TickerMode on.
Future<(_Store, ValueNotifier<int>)> _shell(WidgetTester tester) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Store store = _Store(<List<ChatThreadModel>>[
    <ChatThreadModel>[_thread('c1', 'قبل')],
    <ChatThreadModel>[_thread('c1', 'بعد'), _thread('c2', 'محادثة جديدة')],
  ]);
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  final ValueNotifier<int> current = ValueNotifier<int>(0);
  addTearDown(current.dispose);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: MaterialApp(
        navigatorKey: _nav,
        home: Scaffold(
          body: ValueListenableBuilder<int>(
            valueListenable: current,
            builder: (BuildContext context, int index, Widget? _) => IndexedStack(
              index: index,
              children: <Widget>[
                TickerMode(enabled: index == 0, child: const ChatsPage(myPhone: _me, asTab: true)),
                TickerMode(enabled: index == 1, child: const Center(child: Text('تبويب آخر'))),
              ],
            ),
          ),
        ),
      ),
    ),
  ));
  await _settle(tester);
  return (store, current);
}

Future<void> _choose(WidgetTester tester, ValueNotifier<int> current, int tab) async {
  current.value = tab;
  await _settle(tester);
}

void main() {
  // The contract dialog is chats_contract_test's: here it was shown this run already, so none opens over the page.
  setUp(() => ChatsContractPrefs.shownForTesting(_me));

  testWidgets('the tab chosen again reads its first page again, inside the five minutes too, and draws it',
      (WidgetTester tester) async {
    final (_Store store, ValueNotifier<int> current) = await _shell(tester);
    expect(store.reads, 1, reason: 'the opening read');
    expect(find.text('قبل'), findsOneWidget);

    await _choose(tester, current, 1);
    expect(store.reads, 1, reason: 'a tab left reads nothing');
    await _choose(tester, current, 0);
    expect(store.reads, 2);
    expect(find.text('بعد'), findsOneWidget);
    expect(find.text('محادثة جديدة'), findsOneWidget, reason: 'a conversation begun while another tab was in front shows');
    expect(store.tabs, <String>{'open/all'}, reason: 'every read is of the tab the page shows');
  });

  testWidgets('while the read is out the list stays drawn, with no skeleton over it', (WidgetTester tester) async {
    final (_Store store, ValueNotifier<int> current) = await _shell(tester);
    store.hold = Completer<void>();
    await _choose(tester, current, 1);
    await _choose(tester, current, 0);
    expect(store.reads, 2, reason: 'the read is out, or this proves nothing');
    expect(find.text('قبل'), findsOneWidget);
    store.hold!.complete();
    await _settle(tester);
    expect(find.text('بعد'), findsOneWidget);
  });

  testWidgets('a page above the list closing reads nothing; a push heard after it, or the tab chosen again, still reads',
      (WidgetTester tester) async {
    final (_Store store, ValueNotifier<int> current) = await _shell(tester);
    unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('غرفة')))));
    await _settle(tester);
    expect(find.text('غرفة'), findsOneWidget, reason: 'the page above is shown, or this proves nothing');
    _nav.currentState!.pop();
    await _settle(tester);
    expect(store.reads, 1, reason: 'a walk back from a room is patched from the room, not read');

    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(store.reads, 2, reason: 'the walk back did not stick: a push heard after it reads');
    await _choose(tester, current, 1);
    await _choose(tester, current, 0);
    expect(store.reads, 3, reason: 'and the tab chosen again reads');
  });

  testWidgets('a push heard while the list is on screen reads it again; one heard on another tab does not',
      (WidgetTester tester) async {
    final (_Store store, ValueNotifier<int> current) = await _shell(tester);
    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(store.reads, 2);

    await _choose(tester, current, 1);
    ShownPageNudge.pushHeard();
    await _settle(tester);
    expect(store.reads, 2, reason: 'a hidden tab reads when it is chosen again');
  });
}
