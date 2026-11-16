// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CONTRACT LINE, SAID ONCE, IN A DIALOG, WHEN THE CHATS ARE OPENED (the owner, 16 Nov 2026, first-hand: «in the chats the your
// chat is the contrat display it onece when the user opnes the chats for the first time in alert dialog and with a chek box don;t
// show again»; the words since 13 Nov: «that chatting with the user is the contract»). The dialog carries the signed paper, the
// owner's words, a box «لا تظهر مرة أخرى» and «فهمت». It opens over the chats page (the tab, or the page a notice pushes), never
// over a page above it; at most once in a run of the app for an account; and never again on this device for that account once
// its box is ticked, however the dialog was closed. Left unticked, it opens again at the next run. The card that said the words
// above the conversations from 13 Nov is gone: the page itself never carries them. A room says nothing of it
// (chat_room_deal_strip_test, «NOT IN THE ROOM»); the page under the dialog, its hint and its tabs, is chats_tabs_test's.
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
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050', _second = '+966552160054';

/// The owner's words, and the box's and the button's, written out here on purpose and not read from the source: a change to the
/// copy is a change to these lines.
const String _contract = 'محادثتك مع المستخدم هي العقد بينكما';
const String _never = 'لا تظهر مرة أخرى';
const String _ok = 'فهمت';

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

final Finder _dialog = find.byKey(const ValueKey<String>('chatsContractDialog'));
final Finder _box = find.byKey(const ValueKey<String>('chatsContractNever'));
final Finder _okButton = find.byKey(const ValueKey<String>('chatsContractOk'));

/// [inner] whole inside [outer], edges included.
bool _inside(Rect outer, Rect inner) =>
    inner.left >= outer.left && inner.top >= outer.top && inner.right <= outer.right && inner.bottom <= outer.bottom;

bool _ticked(WidgetTester tester) => tester.widget<Checkbox>(find.descendant(of: _box, matching: find.byType(Checkbox))).value!;

Future<void> _frames(WidgetTester tester, [int n = 10]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A fresh chats page for [me] on a phone's [screen] (the Pixel 6 face by default), as the shell's tab ([asTab]) or pushed with
/// its AppBar, with the text at [scale], inside [around] when given. What was pumped before is put away first, so the page is a new one: its first opening,
/// not the old page updated.
Future<void> _pump(WidgetTester tester, _Store store,
    {required bool asTab,
    String me = _me,
    double scale = 1,
    GlobalKey<NavigatorState>? nav,
    Widget Function(Widget page)? around,
    Size screen = const Size(1080, 2400),
    double ratio = 2.625,
    bool settle = true}) async {
  tester.view.physicalSize = screen;
  tester.view.devicePixelRatio = ratio;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: MaterialApp(
        navigatorKey: nav,
        builder: (BuildContext context, Widget? child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: Directionality(textDirection: TextDirection.rtl, child: child!),
        ),
        home: asTab
            ? Scaffold(body: (around ?? (Widget page) => page)(ChatsPage(myPhone: me, asTab: true)))
            : ChatsPage(myPhone: me),
      ),
    ),
  ));
  if (settle) await _frames(tester);
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    // Every case starts a run of the app of its own; the device's store is the mock above.
    ChatsContractPrefs.newRunForTesting();
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  test('the words are the owner\'s, and the box and the button say what they do', () {
    expect(<String>[chatsContractText, kChatsContractNever, kChatsContractOk], <String>[_contract, _never, _ok]);
  });

  testWidgets('THE FIRST OPENING (the tab): the dialog over the conversations, with the signed paper, the owner\'s words, the box '
      'unticked and «فهمت»; closed, the words are gone: the page itself carries them no more', (WidgetTester tester) async {
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1'), _thread('c2')]), asTab: true);
    expect(tester.takeException(), isNull);
    expect(_dialog, findsOneWidget);
    expect(find.descendant(of: _dialog, matching: find.text(_contract)), findsOneWidget);
    expect(find.text(_contract), findsOneWidget, reason: 'said in the dialog only, not on the page under it');
    expect(find.descendant(of: _dialog, matching: find.byIcon(Icons.history_edu_outlined)), findsOneWidget);
    expect(find.descendant(of: _box, matching: find.text(_never)), findsOneWidget);
    expect(_ticked(tester), isFalse, reason: 'unticked until ticked');
    expect(find.descendant(of: _okButton, matching: find.text(_ok)), findsOneWidget);
    expect(find.text('رسالة c2'), findsOneWidget, reason: 'CONTROL: the conversations are drawn under it');

    await tester.tap(_okButton);
    await _frames(tester);
    expect(_dialog, findsNothing);
    expect(find.text(_contract), findsNothing, reason: 'no card on the page says it any more (the owner, 16 Nov 2026)');
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: the chats are still drawn');
    expect(tester.takeException(), isNull);
  });

  testWidgets('PUSHED BY A NOTICE (the page under its AppBar): the same dialog, over it', (WidgetTester tester) async {
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1')]), asTab: false);
    expect(find.descendant(of: find.byType(AppBar), matching: find.text('المحادثات')), findsOneWidget, reason: 'CONTROL: the pushed page');
    expect(_dialog, findsOneWidget);
    expect(find.descendant(of: _dialog, matching: find.text(_contract)), findsOneWidget);
    expect(find.text(_contract), findsOneWidget, reason: 'nor on the pushed page under it');
  });

  testWidgets('LEFT UNTICKED: closed with «فهمت», it opens no more in this run, not on a new chats page either (one a notice '
      'pushes); at the next run it opens again', (WidgetTester tester) async {
    final _Store store = _Store(<ChatThreadModel>[_thread('c1')]);
    await _pump(tester, store, asTab: true);
    expect(_dialog, findsOneWidget, reason: 'CONTROL: the first opening shows it');
    await tester.tap(_okButton);
    await _frames(tester);
    expect(_dialog, findsNothing);

    await _pump(tester, store, asTab: false);
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: a new chats page is drawn');
    expect(_dialog, findsNothing, reason: 'once a run');

    ChatsContractPrefs.newRunForTesting();
    await _pump(tester, store, asTab: true);
    expect(_dialog, findsOneWidget, reason: 'the next run: the box was left alone, so it is owed again');
  });

  testWidgets('TICKED (by its words), then «فهمت»: never again for this account on this device, at the next run too; another '
      'account signed in on the same phone is still told once', (WidgetTester tester) async {
    final _Store store = _Store(<ChatThreadModel>[_thread('c1')]);
    await _pump(tester, store, asTab: true);
    await tester.tap(find.text(_never));
    await tester.pump();
    expect(_ticked(tester), isTrue, reason: 'a tap on the words ticks the box');
    await tester.tap(_okButton);
    await _frames(tester);
    expect(_dialog, findsNothing);

    ChatsContractPrefs.newRunForTesting();
    await _pump(tester, store, asTab: true);
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: the next run\'s chats are drawn');
    expect(_dialog, findsNothing, reason: 'ticked: never again on this device');
    await _pump(tester, store, asTab: false);
    expect(_dialog, findsNothing, reason: 'nor on the page a notice pushes');

    await _pump(tester, store, asTab: true, me: _second);
    expect(_dialog, findsOneWidget, reason: 'the box is the account\'s: another account on the phone is told once');
  });

  testWidgets('HOWEVER IT CLOSES the box is read as it was left: ticked, then a tap beside the dialog, keeps it; ticked, unticked, then '
      'the back key, keeps nothing', (WidgetTester tester) async {
    final _Store store = _Store(<ChatThreadModel>[_thread('c1')]);
    await _pump(tester, store, asTab: true);
    await tester.tap(find.descendant(of: _box, matching: find.byType(Checkbox)));
    await tester.pump();
    expect(_ticked(tester), isTrue, reason: 'the box itself ticks too');
    await tester.tapAt(const Offset(8, 8));
    await _frames(tester);
    expect(_dialog, findsNothing, reason: 'CONTROL: a tap beside the dialog closed it');
    ChatsContractPrefs.newRunForTesting();
    await _pump(tester, store, asTab: true);
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: the next run\'s chats are drawn');
    expect(_dialog, findsNothing, reason: 'the tick held through a tap beside the dialog');

    await _pump(tester, store, asTab: true, me: _second);
    expect(_dialog, findsOneWidget, reason: 'CONTROL: the other account is told');
    await tester.tap(find.text(_never));
    await tester.pump();
    await tester.tap(find.text(_never));
    await tester.pump();
    expect(_ticked(tester), isFalse, reason: 'ticked, then unticked');
    await tester.binding.handlePopRoute();
    await _frames(tester);
    expect(_dialog, findsNothing, reason: 'CONTROL: the back key closed it');
    ChatsContractPrefs.newRunForTesting();
    await _pump(tester, store, asTab: true, me: _second);
    expect(_dialog, findsOneWidget, reason: 'unticked before it closed: nothing kept, so the next run tells again');
  });

  testWidgets('TICKED BEFORE: not for a single frame, while the first page is out (the skeleton) or after it lands', (WidgetTester tester) async {
    final _Store store = _Store(<ChatThreadModel>[_thread('c1')]);
    await _pump(tester, store, asTab: true);
    await tester.tap(find.text(_never));
    await tester.pump();
    await tester.tap(_okButton);
    await _frames(tester);

    ChatsContractPrefs.newRunForTesting();
    store.hold = Completer<void>();
    await _pump(tester, store, asTab: true, settle: false);
    for (int i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
      expect(_dialog, findsNothing, reason: 'frame $i, the skeleton');
    }
    expect(find.byType(SkeletonList), findsOneWidget, reason: 'CONTROL: the read is still out');
    store.hold!.complete();
    for (int i = 0; i < 10; i++) {
      await tester.pump(const Duration(milliseconds: 50));
      expect(_dialog, findsNothing, reason: 'frame $i, the list');
    }
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: the list landed');
  });

  testWidgets('AN EMPTY LIST and A FAILED READ: the dialog opens over them just the same', (WidgetTester tester) async {
    await _pump(tester, _Store(const <ChatThreadModel>[]), asTab: true);
    expect(find.text('لا توجد محادثات نشطة'), findsOneWidget, reason: 'CONTROL: the empty list is drawn');
    expect(_dialog, findsOneWidget);

    ChatsContractPrefs.newRunForTesting();
    await _pump(tester, _Store(const <ChatThreadModel>[], fail: true), asTab: false);
    expect(find.text('إعادة المحاولة'), findsOneWidget, reason: 'CONTROL: the failed read is drawn');
    expect(_dialog, findsOneWidget);
  });

  testWidgets('NEVER OVER A PAGE ABOVE IT: a room opened over the chats before the dialog could open keeps it away; the chats shown '
      'again, it opens, once', (WidgetTester tester) async {
    final GlobalKey<NavigatorState> nav = GlobalKey<NavigatorState>();
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1')]), asTab: true, nav: nav, settle: false);
    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('غرفة')))));
    await _frames(tester);
    expect(find.text('غرفة'), findsOneWidget, reason: 'CONTROL: the room is drawn');
    // Offstage counted too: a dialog opened just before the room would sit under it, hidden, and a plain finder would miss it.
    expect(find.byKey(const ValueKey<String>('chatsContractDialog'), skipOffstage: false), findsNothing, reason: 'not over the room, nor under it');

    nav.currentState!.pop();
    await _frames(tester);
    expect(find.text('غرفة'), findsNothing, reason: 'CONTROL: the room is closed');
    expect(_dialog, findsOneWidget, reason: 'the chats shown again: now it opens');
    await tester.tap(_okButton);
    await _frames(tester);

    unawaited(nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('غرفة')))));
    await _frames(tester);
    nav.currentState!.pop();
    await _frames(tester);
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: the chats are shown again');
    expect(_dialog, findsNothing, reason: 'once: shown this run already');
  });

  testWidgets('A HIDDEN TAB: the chats built while another tab of the shell is shown open nothing; their tab chosen, it opens',
      (WidgetTester tester) async {
    final ValueNotifier<bool> shown = ValueNotifier<bool>(false);
    addTearDown(shown.dispose);
    // The shell's own signal for the tab shown: TickerMode, off for every tab but the current one (reads_again_when_shown.dart).
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1')]), asTab: true,
        around: (Widget page) => ValueListenableBuilder<bool>(
              valueListenable: shown,
              builder: (BuildContext context, bool on, Widget? _) => TickerMode(enabled: on, child: page),
            ));
    expect(find.text('رسالة c1'), findsOneWidget, reason: 'CONTROL: the chats are built');
    expect(find.byKey(const ValueKey<String>('chatsContractDialog'), skipOffstage: false), findsNothing,
        reason: 'their tab is not the one shown');

    shown.value = true;
    await _frames(tester);
    expect(_dialog, findsOneWidget, reason: 'their tab chosen: now it opens');
  });

  testWidgets('TWO ASKS AT ONCE (a first opening, and a push heard before it lands) open ONE dialog', (WidgetTester tester) async {
    late BuildContext page;
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Builder(builder: (BuildContext context) {
          page = context;
          return const Scaffold(body: SizedBox());
        }),
      ),
    ));
    unawaited(askChatsContract(page, account: _me, onScreen: () => true));
    unawaited(askChatsContract(page, account: _me, onScreen: () => true));
    await _frames(tester);
    expect(find.byKey(const ValueKey<String>('chatsContractDialog'), skipOffstage: false), findsOneWidget,
        reason: 'the first to open it takes it for the run; the second opens nothing');
  });

  testWidgets('at 1.3x, 2x and 3.1x text (iOS\'s largest), on a tall phone and on a small one, the dialog keeps to the screen, and '
      'the words, the box and «فهمت» can each be brought into view', (WidgetTester tester) async {
    final Map<String, (Size, double)> phones = <String, (Size, double)>{
      'Pixel 6': (const Size(1080, 2400), 2.625),
      'iPhone SE': (const Size(750, 1334), 2.0),
    };
    for (final MapEntry<String, (Size, double)> phone in phones.entries) {
      for (final double scale in <double>[1.3, 2.0, 3.1]) {
        final String where = '${phone.key} at ${scale}x';
        ChatsContractPrefs.newRunForTesting();
        // Over an empty list, so what is held here is the dialog's own fit; a conversation card's fit is chat_card_test's.
        await _pump(tester, _Store(const <ChatThreadModel>[]),
            asTab: true, scale: scale, screen: phone.value.$1, ratio: phone.value.$2);
        expect(tester.takeException(), isNull, reason: 'no overflow: $where');
        expect(_dialog, findsOneWidget, reason: 'CONTROL: $where');
        final Rect screen = Offset.zero & tester.view.physicalSize / tester.view.devicePixelRatio;
        // The card itself (its Material): the dialog's key sits on the padding that fills the screen around it.
        final Rect card = tester.getRect(find.descendant(of: _dialog, matching: find.byType(Material)).first);
        expect(_inside(screen, card), isTrue, reason: 'the dialog inside the screen, $where: $card');
        // What does not fit scrolls inside the dialog: each part brought into view, as a finger would, is whole on the screen.
        for (final Finder part in <Finder>[find.text(_contract), find.text(_never), _okButton]) {
          await tester.ensureVisible(part);
          await tester.pump();
          final Rect rect = tester.getRect(part);
          expect(_inside(screen, rect), isTrue, reason: '$part, $where: $rect');
        }
      }
    }
  });

  testWidgets('a screen reader hears the box and its words as one control, unticked, then ticked', (WidgetTester tester) async {
    final SemanticsHandle semantics = tester.ensureSemantics();
    await _pump(tester, _Store(<ChatThreadModel>[_thread('c1')]), asTab: true);
    expect(tester.getSemantics(_box), isSemantics(label: _never, hasCheckedState: true, isChecked: false, hasTapAction: true));
    await tester.tap(_box);
    await tester.pump();
    expect(tester.getSemantics(_box), isSemantics(label: _never, hasCheckedState: true, isChecked: true));
    semantics.dispose();
  });
}
