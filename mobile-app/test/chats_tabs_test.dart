// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CHATS PAGE'S TABS (the owner, 13 Nov 2026, first-hand: «top two tabs closed and opened … each chat is a listing» ~17:20; the
// people tab ~18:38; the plan, approved ~18:10: PLAN §10.1, §19.6; and 14 Nov, first-hand: three top tabs, «active … completed (for
// the chats that between two parties that reached agreement … and closed for the chats that were about an item but this item is
// sold to another party», with «a small hint so to tell the user what each means», «more smaller and descriptive»). At the top of
// the page, the hint of the tab shown, then «نشطة | مكتملة | مغلقة», each with its red count; under «نشطة» five text chips,
// «الكل» «العقارات» «المشاريع» «السلع» «الأشخاص», under the other two the first four, each with its red count on its corner (J8's
// tabs, «99+» above 99). Each top tab remembers its chip, each tab its scroll position; the row of chips scrolls at a large text
// size and keeps the chosen chip in view; each empty tab says what it would hold; a notice that a chat closed opens the page on
// «مغلقة»; and the tab shown reads again when the page is shown again, when the app comes back, and on a push.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_nudge.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/page.dart' show PageCursor;
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';

const String _me = 'me', _other = 'acct-a';

/// J1 by tab: [rows] per `state/kind` (the rows captured when it is asked), [said] each ask, [hold] keeps the next one out.
class _Store implements ChatStore {
  final Map<String, List<ChatThreadModel>> rows = <String, List<ChatThreadModel>>{};
  final List<String> said = <String>[];
  Completer<void>? hold;

  static String key(ChatTabState? state, ChatTabKind? kind) => '${state?.wire ?? '-'}/${kind?.wire ?? 'all'}';

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads(
      {required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    final String k = key(state, kind);
    said.add(k);
    final List<ChatThreadModel> answer = List<ChatThreadModel>.of(rows[k] ?? const <ChatThreadModel>[]);
    final Completer<void>? held = hold;
    hold = null;
    if (held != null) await held.future;
    return ChatPage<ChatThreadModel>(items: answer, cursor: null, hasMore: false);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// J8 as the test says it: [answer] is each read's answer; [reads] counts them.
class _Counts {
  int reads = 0;
  ChatUnreadRead answer = const ChatUnreadRead(0);
  late final ChatUnread counter = ChatUnread.withTabs(() async {
    reads++;
    return answer;
  });
}

ChatThreadModel _t(String id, {String kind = '', String advert = '', int minute = 0}) => ChatThreadModel(
      id: id,
      participants: const <String>[_me, _other],
      participantNames: const <String, String>{_other: 'الطرف'},
      lastMessageText: 'رسالة $id',
      lastMessageAt: DateTime.utc(2026, 11, 13, 10, minute),
      lastMessageSender: _other,
      unread: const <String, int>{_me: 0},
      advertKind: kind,
      advertId: advert,
    );

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 80));
  }
}

Finder _top(ChatTabState s) => find.byKey(ValueKey<String>('chatsTop-${s.wire}'));
Finder _chip(ChatTabState s, ChatTabKind k) => find.byKey(ValueKey<String>('chatsChip-${s.wire}-${k.wire}'));

/// A chip pressed as a person presses it: brought into view on the row first (the test's face draws every letter a full em wide,
/// so the row is wider than the phone's, where five fit at 1.0: the render check measures that in the phone's own face).
Future<void> _tapChip(WidgetTester tester, ChatTabState s, ChatTabKind k) async {
  await tester.ensureVisible(_chip(s, k));
  await tester.pump();
  await tester.tap(_chip(s, k));
  await _frames(tester);
}

/// Whether the chip is drawn chosen: the accent fill.
bool _chipOn(WidgetTester tester, ChatTabState s, ChatTabKind k) =>
    (tester.widget<Container>(find.descendant(of: _chip(s, k), matching: find.byType(Container)).first).decoration! as BoxDecoration)
        .color ==
    AppTheme.accent;

/// Whether the top tab is drawn chosen: the white pill.
bool _topOn(WidgetTester tester, ChatTabState s) =>
    (tester.widget<Container>(find.descendant(of: _top(s), matching: find.byType(Container)).first).decoration! as BoxDecoration).color ==
    Colors.white;

Future<ChatCubit> _pump(WidgetTester tester, _Store store,
    {ChatTabState initial = ChatTabState.open, double scale = 1.0, Widget Function(Widget page)? around}) async {
  tester.view.physicalSize = const Size(400 * 2.625, 800 * 2.625);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final ChatCubit chat = ChatCubit(store: store);
  addTearDown(chat.close);
  final Widget page = ChatsPage(myPhone: _me, asTab: true, initialState: initial);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
      value: chat,
      child: MaterialApp(
        builder: (BuildContext context, Widget? child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: Directionality(textDirection: TextDirection.rtl, child: child!),
        ),
        home: Scaffold(body: around == null ? page : around(page)),
      ),
    ),
  ));
  await _frames(tester);
  return chat;
}

void main() {
  late _Counts counts;
  setUp(() {
    counts = _Counts();
    ChatUnread.shared = counts.counter;
    WidgetController.hitTestWarningShouldBeFatal = true;
    // The contract dialog is chats_contract_test's: here it was shown this run already, so none opens over the page.
    ChatsContractPrefs.shownForTesting(_me);
  });
  tearDown(() {
    ChatUnread.shared = null;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  group('THE CHIPS', () {
    test('three top tabs, each the chat\'s own mark; five chips under «نشطة», four under «مكتملة» and «مغلقة»: never «الأشخاص» there, where no chat can be', () {
      expect(ChatTabState.values.map((ChatTabState s) => s.label), <String>['نشطة', 'مكتملة', 'مغلقة']);
      expect(ChatTabState.values.map((ChatTabState s) => s.wire), <String>['open', 'agreed', 'readOnly'], reason: 'J1\'s and J8\'s words');
      expect(ChatTabState.open.kinds.map((ChatTabKind k) => k.label), <String>['الكل', 'العقارات', 'المشاريع', 'السلع', 'الأشخاص']);
      expect(ChatTabState.agreed.kinds.map((ChatTabKind k) => k.label), <String>['الكل', 'العقارات', 'المشاريع', 'السلع']);
      expect(ChatTabState.closed.kinds.map((ChatTabKind k) => k.label), <String>['الكل', 'العقارات', 'المشاريع', 'السلع']);
      // A chat is under the tab its own closedAs names: the two who agreed «مكتملة», everyone else's closed chat «مغلقة», and an
      // open one (''), or a word this build does not know, «نشطة».
      expect(<String, ChatTabState>{for (final String w in <String>['', 'agreed', 'readOnly', 'closed', 'Agreed']) w: ChatTabState.of(w)},
          <String, ChatTabState>{
            '': ChatTabState.open,
            'agreed': ChatTabState.agreed,
            'readOnly': ChatTabState.closed,
            'closed': ChatTabState.open,
            'Agreed': ChatTabState.open,
          });
    });

    testWidgets('drawn: «نشطة» first, five chips, «الكل» chosen; «مكتملة» and «مغلقة» chosen, the four each, and its own «الكل»', (WidgetTester tester) async {
      final _Store store = _Store();
      await _pump(tester, store);
      expect(tester.takeException(), isNull);
      expect(<bool>[for (final ChatTabState s in ChatTabState.values) _topOn(tester, s)], <bool>[true, false, false]);
      for (final ChatTabKind k in ChatTabKind.values) {
        expect(_chip(ChatTabState.open, k), findsOneWidget, reason: k.label);
        expect(find.descendant(of: _chip(ChatTabState.open, k), matching: find.text(k.label)), findsOneWidget, reason: k.label);
      }
      expect(_chipOn(tester, ChatTabState.open, ChatTabKind.all), isTrue);
      // Each top tab's own mark: a conversation going on, a deal made, a lock; never another's.
      const Map<ChatTabState, IconData> marks = <ChatTabState, IconData>{
        ChatTabState.open: Icons.forum_outlined,
        ChatTabState.agreed: Icons.handshake_outlined,
        ChatTabState.closed: Icons.lock_outline,
      };
      for (final ChatTabState s in ChatTabState.values) {
        for (final MapEntry<ChatTabState, IconData> m in marks.entries) {
          expect(find.descendant(of: _top(s), matching: find.byIcon(m.value)), m.key == s ? findsOneWidget : findsNothing,
              reason: '${s.label}: ${m.key.label}\'s mark');
        }
      }
      // RTL: «نشطة» on the right, then «مكتملة», then «مغلقة»; «الكل» the first chip on the right.
      expect(tester.getCenter(_top(ChatTabState.open)).dx > tester.getCenter(_top(ChatTabState.agreed)).dx, isTrue);
      expect(tester.getCenter(_top(ChatTabState.agreed)).dx > tester.getCenter(_top(ChatTabState.closed)).dx, isTrue);
      expect(tester.getCenter(_chip(ChatTabState.open, ChatTabKind.all)).dx >
          tester.getCenter(_chip(ChatTabState.open, ChatTabKind.property)).dx, isTrue);

      for (final ChatTabState state in <ChatTabState>[ChatTabState.agreed, ChatTabState.closed]) {
        await tester.tap(_top(state));
        await _frames(tester);
        expect(<bool>[for (final ChatTabState s in ChatTabState.values) _topOn(tester, s)],
            <bool>[for (final ChatTabState s in ChatTabState.values) s == state], reason: state.label);
        for (final ChatTabKind k in state.kinds) {
          expect(_chip(state, k), findsOneWidget, reason: '${state.label} ${k.label}');
        }
        expect(_chip(state, ChatTabKind.people), findsNothing);
        expect(find.text('الأشخاص'), findsNothing, reason: 'no «الأشخاص» under ${state.label}');
        expect(_chipOn(tester, state, ChatTabKind.all), isTrue);
      }
      expect(store.said, <String>['open/all', 'agreed/all', 'readOnly/all'], reason: 'each top tab reads its own «الكل»');
    });

    testWidgets('each top tab remembers its own chip', (WidgetTester tester) async {
      final _Store store = _Store();
      await _pump(tester, store);
      await _tapChip(tester, ChatTabState.open, ChatTabKind.listing);
      expect(_chipOn(tester, ChatTabState.open, ChatTabKind.listing), isTrue);
      await tester.tap(_top(ChatTabState.closed));
      await _frames(tester);
      expect(_chipOn(tester, ChatTabState.closed, ChatTabKind.all), isTrue, reason: '«مغلقة» keeps its own chip, not «نشطة»\'s');
      await _tapChip(tester, ChatTabState.closed, ChatTabKind.request);
      await tester.tap(_top(ChatTabState.agreed));
      await _frames(tester);
      expect(_chipOn(tester, ChatTabState.agreed, ChatTabKind.all), isTrue, reason: '«مكتملة» keeps its own chip, not «مغلقة»\'s');
      await _tapChip(tester, ChatTabState.agreed, ChatTabKind.property);
      await tester.tap(_top(ChatTabState.open));
      await _frames(tester);
      expect(_chipOn(tester, ChatTabState.open, ChatTabKind.listing), isTrue, reason: '«نشطة» is back on «السلع»');
      expect(_chipOn(tester, ChatTabState.open, ChatTabKind.all), isFalse);
      await tester.tap(_top(ChatTabState.closed));
      await _frames(tester);
      expect(_chipOn(tester, ChatTabState.closed, ChatTabKind.request), isTrue, reason: '«مغلقة» is back on «المشاريع»');
      await tester.tap(_top(ChatTabState.agreed));
      await _frames(tester);
      expect(_chipOn(tester, ChatTabState.agreed, ChatTabKind.property), isTrue, reason: '«مكتملة» is back on «العقارات»');
      expect(store.said, <String>['open/all', 'open/listing', 'readOnly/all', 'readOnly/request', 'agreed/all', 'agreed/property'],
          reason: 'each tab read once: a tab chosen again inside its five minutes is served from memory');
    });

    testWidgets('THE COUNTS: each tab\'s from J8, on its chip\'s corner and on its top tab; «99+» above 99; none at 0', (WidgetTester tester) async {
      counts.answer = ChatUnreadRead(7, tabs: ChatUnreadTabs.fromWire(<String, Object?>{
        'open': <String, Object?>{'all': 100, 'property': 2, 'request': 0, 'listing': 99, 'people': 3},
        'agreed': <String, Object?>{'all': 4, 'property': 0, 'request': 4, 'listing': 0, 'people': 0},
        'readOnly': <String, Object?>{'all': 1, 'property': 1, 'request': 0, 'listing': 0, 'people': 0},
        // The two-tab build's «مغلقة», both closings: no tab of this page, and never read for «مغلقة».
        'closed': <String, Object?>{'all': 5, 'property': 1, 'request': 4, 'listing': 0, 'people': 0},
      }));
      final _Store store = _Store();
      await _pump(tester, store);
      expect(counts.reads, 1, reason: 'the page opened reads the counts once');
      String? chipCount(ChatTabState s, ChatTabKind k) {
        final Finder f = find.descendant(of: find.byKey(ValueKey<String>('chatsChipCount-${s.wire}-${k.wire}')), matching: find.byType(Text));
        return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
      }

      String? topCount(ChatTabState s) {
        final Finder f = find.descendant(of: find.byKey(ValueKey<String>('chatsTopCount-${s.wire}')), matching: find.byType(Text));
        return f.evaluate().isEmpty ? null : tester.widget<Text>(f).data;
      }

      expect(<String?>[for (final ChatTabState s in ChatTabState.values) topCount(s)], <String?>['99+', '4', '1']);
      expect(<String?>[for (final ChatTabKind k in ChatTabState.open.kinds) chipCount(ChatTabState.open, k)],
          <String?>['99+', '2', null, '99', '3']);
      // The count sits on the chip's top end corner: above its top, past its end (the left, in Arabic).
      final Rect chip = tester.getRect(_chip(ChatTabState.open, ChatTabKind.property));
      final Rect badge = tester.getRect(find.byKey(const ValueKey<String>('chatsChipCount-open-property')));
      expect(<bool>[badge.top < chip.top, badge.left < chip.left], <bool>[true, true]);
      await tester.tap(_top(ChatTabState.closed));
      await _frames(tester);
      expect(<String?>[for (final ChatTabKind k in ChatTabState.closed.kinds) chipCount(ChatTabState.closed, k)],
          <String?>['1', '1', null, null]);
      expect(counts.reads, 2, reason: 'a tab opened reads the counts');
      await tester.tap(_top(ChatTabState.agreed));
      await _frames(tester);
      expect(<String?>[for (final ChatTabKind k in ChatTabState.agreed.kinds) chipCount(ChatTabState.agreed, k)],
          <String?>['4', null, '4', null]);
    });

    testWidgets('a server before the counts (no `tabs`): no count on any chip, and the page works', (WidgetTester tester) async {
      counts.answer = const ChatUnreadRead(4);
      await _pump(tester, _Store()..rows['open/all'] = <ChatThreadModel>[_t('c1')]);
      expect(find.byKey(const ValueKey<String>('chatsTopCount-open')), findsNothing);
      expect(find.byKey(const ValueKey<String>('chatsChipCount-open-all')), findsNothing);
      expect(find.text('رسالة c1'), findsOneWidget);
    });
  });

  group('THE LISTS', () {
    testWidgets('one list at a time, the tab\'s own: a chip shows what J1 answered for it, and only that', (WidgetTester tester) async {
      final _Store store = _Store()
        ..rows['open/all'] = <ChatThreadModel>[_t('a1', kind: 'property', advert: 'p1'), _t('a2')]
        ..rows['open/property'] = <ChatThreadModel>[_t('p1', kind: 'property', advert: 'p1')]
        ..rows['open/people'] = <ChatThreadModel>[_t('g1')];
      await _pump(tester, store);
      expect(<int>[find.text('رسالة a1').evaluate().length, find.text('رسالة a2').evaluate().length], <int>[1, 1]);
      await _tapChip(tester, ChatTabState.open, ChatTabKind.property);
      expect(<int>[find.text('رسالة p1').evaluate().length, find.text('رسالة a1').evaluate().length, find.text('رسالة a2').evaluate().length],
          <int>[1, 0, 0]);
      await _tapChip(tester, ChatTabState.open, ChatTabKind.people);
      expect(<int>[find.text('رسالة g1').evaluate().length, find.text('رسالة p1').evaluate().length], <int>[1, 0]);
      expect(store.said, <String>['open/all', 'open/property', 'open/people']);
    });

    testWidgets('each tab keeps its own scroll position', (WidgetTester tester) async {
      final _Store store = _Store()
        ..rows['open/all'] = <ChatThreadModel>[for (int i = 0; i < 18; i++) _t('a$i', minute: 59 - i)]
        ..rows['open/property'] = <ChatThreadModel>[for (int i = 0; i < 18; i++) _t('p$i', kind: 'property', advert: 'x$i', minute: 59 - i)];
      await _pump(tester, store);
      ScrollPosition list() => tester.state<ScrollableState>(find.descendant(of: find.byType(ListView), matching: find.byType(Scrollable))).position;
      await tester.drag(find.byType(ListView), const Offset(0, -500));
      await _frames(tester);
      final double allAt = list().pixels;
      expect(allAt, greaterThan(100), reason: 'CONTROL: the list scrolled');
      await _tapChip(tester, ChatTabState.open, ChatTabKind.property);
      expect(list().pixels, 0, reason: 'another tab starts at its own top');
      await tester.drag(find.byType(ListView), const Offset(0, -200));
      await _frames(tester);
      final double propertyAt = list().pixels;
      expect(propertyAt, isNot(allAt), reason: 'CONTROL: the two places differ');
      await _tapChip(tester, ChatTabState.open, ChatTabKind.all);
      expect(list().pixels, allAt, reason: '«الكل» is where it was left');
      await _tapChip(tester, ChatTabState.open, ChatTabKind.property);
      expect(list().pixels, propertyAt, reason: '«العقارات» is where it was left');
    });
  });

  group('EMPTY', () {
    test('each tab says what it would hold (PLAN §19.6)', () {
      const Map<String, String> said = <String, String>{
        'open/all': 'لا توجد محادثات نشطة',
        'open/property': 'لا توجد محادثات نشطة عن عقارات',
        'open/request': 'لا توجد محادثات نشطة عن مشاريع',
        'open/listing': 'لا توجد محادثات نشطة عن سلع',
        'open/people': 'لا توجد محادثات مع أشخاص بعد',
        'agreed/all': 'لا توجد محادثات مكتملة',
        'agreed/property': 'لا توجد محادثات مكتملة عن عقارات',
        'agreed/request': 'لا توجد محادثات مكتملة عن مشاريع',
        'agreed/listing': 'لا توجد محادثات مكتملة عن سلع',
        'readOnly/all': 'لا توجد محادثات مغلقة',
        'readOnly/property': 'لا توجد محادثات مغلقة عن عقارات',
        'readOnly/request': 'لا توجد محادثات مغلقة عن مشاريع',
        'readOnly/listing': 'لا توجد محادثات مغلقة عن سلع',
      };
      expect(<String, String>{
        for (final ChatTabState s in ChatTabState.values)
          for (final ChatTabKind k in s.kinds) '${s.wire}/${k.wire}': chatsEmptyText(ChatTab(s, k)),
      }, said);
      expect(chatsEmptyIcon(const ChatTab(ChatTabState.open, ChatTabKind.people)), Icons.people_alt_outlined);
      expect(<IconData>[for (final ChatTabState s in ChatTabState.values) chatsEmptyIcon(ChatTab(s, ChatTabKind.all))],
          <IconData>[Icons.chat_bubble_outline, Icons.handshake_outlined, Icons.lock_outline]);
    });

    testWidgets('drawn: «الأشخاص» empty, with the people icon, under the tabs; «مغلقة»\'s «العقارات» empty', (WidgetTester tester) async {
      await _pump(tester, _Store());
      await _tapChip(tester, ChatTabState.open, ChatTabKind.people);
      final Finder empty = find.byKey(const ValueKey<String>('chatsEmpty-open-people'));
      expect(find.descendant(of: empty, matching: find.text('لا توجد محادثات مع أشخاص بعد')), findsOneWidget);
      expect(find.descendant(of: empty, matching: find.byIcon(Icons.people_alt_outlined)), findsOneWidget);
      expect(tester.getTopLeft(empty).dy, greaterThan(tester.getBottomLeft(_chip(ChatTabState.open, ChatTabKind.people)).dy));
      await tester.tap(_top(ChatTabState.closed));
      await _frames(tester);
      await _tapChip(tester, ChatTabState.closed, ChatTabKind.property);
      expect(find.text('لا توجد محادثات مغلقة عن عقارات'), findsOneWidget);
      await tester.tap(_top(ChatTabState.agreed));
      await _frames(tester);
      final Finder agreed = find.byKey(const ValueKey<String>('chatsEmpty-agreed-all'));
      expect(find.descendant(of: agreed, matching: find.text('لا توجد محادثات مكتملة')), findsOneWidget);
      expect(find.descendant(of: agreed, matching: find.byIcon(Icons.handshake_outlined)), findsOneWidget);
    });
  });

  group('THE HINT', () {
    /// The hint's words, written out: what each top tab holds (the owner, 14 Nov 2026: «a small hint so to tell the user what
    /// each means», «more smaller and descriptive»).
    const Map<ChatTabState, String> hints = <ChatTabState, String>{
      ChatTabState.open: 'محادثاتك الجارية: عن عقارات وسلع ومشاريع لم تُغلق بعد، ومع الأشخاص مباشرة. يمكنك الكتابة فيها.',
      ChatTabState.agreed:
          'محادثات تم فيها الاتفاق بينك وبين الطرف الآخر: عقار بِيع أو أُجّر، أو سلعة بِيعت، أو مشروع انتهى. يمكنكما متابعة الكتابة فيها.',
      ChatTabState.closed:
          'محادثات عن عقار أو سلعة أو مشروع أُغلق، أو تم الاتفاق فيه مع شخص آخر. يمكنك قراءتها فقط، ولا يمكن إرسال رسائل جديدة فيها.',
    };
    Finder hint(ChatTabState s) => find.byKey(ValueKey<String>('chatsHint-${s.wire}'));

    test('each top tab says what it holds, in its own words', () {
      expect(<ChatTabState, String>{for (final ChatTabState s in ChatTabState.values) s: s.hint}, hints);
    });

    testWidgets('the first words on the page, above the three top tabs: the hint of the tab shown, and only its, changing with the top tab',
        (WidgetTester tester) async {
      await _pump(tester, _Store());
      final List<ChatTabState> walk = <ChatTabState>[ChatTabState.open, ChatTabState.closed, ChatTabState.agreed, ChatTabState.open];
      for (int i = 0; i < walk.length; i++) {
        final ChatTabState state = walk[i];
        if (i > 0) {
          await tester.tap(_top(state));
          await _frames(tester);
        }
        expect(find.descendant(of: hint(state), matching: find.text(hints[state]!)), findsOneWidget, reason: state.label);
        for (final ChatTabState other in ChatTabState.values.where((ChatTabState s) => s != state)) {
          expect(<int>[hint(other).evaluate().length, find.text(hints[other]!).evaluate().length], <int>[0, 0],
              reason: '${other.label}\'s hint while ${state.label} is shown');
        }
        // Above the top tabs, and the first words on the page: no card above it any more (its words are a dialog now, once; the
        // owner, 16 Nov 2026: chats_contract_test), and no title (the owner, 14 Nov 2026: «remove the chats title»).
        expect(tester.getBottomLeft(hint(state)).dy, lessThanOrEqualTo(tester.getTopLeft(_top(ChatTabState.open)).dy), reason: state.label);
        final Finder words = find.descendant(of: find.byType(ChatsPage), matching: find.byType(Text));
        expect(words, findsWidgets, reason: 'CONTROL: the page\'s words are found');
        final double top = tester.getTopLeft(hint(state)).dy;
        for (int w = 0; w < words.evaluate().length; w++) {
          expect(tester.getTopLeft(words.at(w)).dy, greaterThanOrEqualTo(top),
              reason: '«${tester.widget<Text>(words.at(w)).data}» sits above the hint (${state.label})');
        }
      }
      expect(find.text('المحادثات'), findsNothing, reason: 'the tab has no title of its own: the bottom bar names it');
      expect(tester.takeException(), isNull);
    });

    testWidgets('small: its words are smaller than every word of the tabs, quiet grey, with an info mark; a screen reader hears it again when it changes',
        (WidgetTester tester) async {
      await _pump(tester, _Store());
      final Text words = tester.widget<Text>(find.descendant(of: hint(ChatTabState.open), matching: find.byType(Text)));
      final double hintSize = words.style!.fontSize!;
      final List<double> tabSizes = <double>[
        for (final Element e in find.descendant(of: _top(ChatTabState.open), matching: find.byType(Text)).evaluate())
          (e.widget as Text).style!.fontSize!,
        for (final Element e in find.descendant(of: _chip(ChatTabState.open, ChatTabKind.all), matching: find.byType(Text)).evaluate())
          (e.widget as Text).style!.fontSize!,
      ];
      expect(tabSizes, isNotEmpty, reason: 'CONTROL: the tabs\' words were found');
      expect(tabSizes.every((double size) => hintSize < size), isTrue, reason: 'hint $hintSize, tabs $tabSizes');
      expect(words.style!.color, AppTheme.textSecondary);
      expect(find.descendant(of: hint(ChatTabState.open), matching: find.byIcon(Icons.info_outline)), findsOneWidget);
      final Semantics live = tester.widget<Semantics>(find.ancestor(of: hint(ChatTabState.open), matching: find.byType(Semantics)).first);
      expect(live.properties.liveRegion, isTrue);
    });
  });

  group('TEXT SCALE 1.3', () {
    testWidgets('the row of chips scrolls sideways, and the chosen chip is kept in view, chosen again after the other top tab',
        (WidgetTester tester) async {
      await _pump(tester, _Store(), scale: 1.3);
      expect(tester.takeException(), isNull, reason: 'no overflow');
      final ScrollPosition row =
          tester.state<ScrollableState>(find.descendant(of: find.byKey(const ValueKey<String>('chatsChips')), matching: find.byType(Scrollable))).position;
      expect(row.maxScrollExtent, greaterThan(0), reason: 'CONTROL: at 1.3 the five chips do not fit');
      final double width = tester.view.physicalSize.width / tester.view.devicePixelRatio;
      bool whole(Finder f) {
        final Rect r = tester.getRect(f);
        return r.left >= 0 && r.right <= width;
      }

      final Finder people = _chip(ChatTabState.open, ChatTabKind.people);
      expect(whole(people), isFalse, reason: 'CONTROL: «الأشخاص» starts past the screen\'s edge');
      await _tapChip(tester, ChatTabState.open, ChatTabKind.people);
      expect(<bool>[_chipOn(tester, ChatTabState.open, ChatTabKind.people), whole(people)], <bool>[true, true]);
      // Back to the row's start, «الأشخاص» out of view again, then the other top tab and back.
      row.jumpTo(0);
      await _frames(tester);
      expect(whole(people), isFalse, reason: 'CONTROL: the chosen chip is out of view');
      await tester.tap(_top(ChatTabState.closed));
      await _frames(tester);
      await tester.tap(_top(ChatTabState.open));
      await _frames(tester);
      expect(whole(people), isTrue, reason: 'the chosen chip is brought into view');
      // A tap at its centre lands on it (a missed tap is fatal here).
      await tester.tap(people);
      await _frames(tester);
      expect(_chipOn(tester, ChatTabState.open, ChatTabKind.people), isTrue);
    });
  });

  group('THE NOTICE', () {
    testWidgets('a page opened on «مغلقة» (a notice that a chat closed) shows «مغلقة», its four chips, and reads the closed tab',
        (WidgetTester tester) async {
      final _Store store = _Store()..rows['readOnly/all'] = <ChatThreadModel>[_t('k1')];
      await _pump(tester, store, initial: ChatTabState.closed);
      expect(<bool>[for (final ChatTabState s in ChatTabState.values) _topOn(tester, s)], <bool>[false, false, true]);
      expect(_chip(ChatTabState.closed, ChatTabKind.all), findsOneWidget);
      expect(_chip(ChatTabState.open, ChatTabKind.people), findsNothing);
      expect(store.said, <String>['readOnly/all']);
      expect(find.text('رسالة k1'), findsOneWidget);
    });
  });

  group('READ AGAIN', () {
    /// The shell as HomePage builds it: the chats tab (0) and another (1) in an IndexedStack, each under a TickerMode.
    Future<(ChatCubit, ValueNotifier<int>)> shell(WidgetTester tester, _Store store) async {
      final ValueNotifier<int> current = ValueNotifier<int>(0);
      addTearDown(current.dispose);
      final ChatCubit chat = await _pump(tester, store,
          around: (Widget page) => ValueListenableBuilder<int>(
                valueListenable: current,
                builder: (BuildContext context, int index, Widget? _) => IndexedStack(
                  index: index,
                  children: <Widget>[
                    TickerMode(enabled: index == 0, child: page),
                    TickerMode(enabled: index == 1, child: const Center(child: Text('تبويب آخر'))),
                  ],
                ),
              ));
      return (chat, current);
    }

    testWidgets('the page shown again reads the tab it shows, and the counts; the other tabs read when next chosen', (WidgetTester tester) async {
      final _Store store = _Store();
      final (ChatCubit chat, ValueNotifier<int> current) = await shell(tester, store);
      await _tapChip(tester, ChatTabState.open, ChatTabKind.property);
      expect(<Object>[store.said, counts.reads], <Object>[<String>['open/all', 'open/property'], 2]);
      current.value = 1;
      await _frames(tester);
      current.value = 0;
      await _frames(tester);
      expect(<Object>[store.said.last, store.said.length, counts.reads], <Object>['open/property', 3, 3],
          reason: 'the tab shown, «العقارات», read again, with the counts');
      expect(chat.tabStale(ChatTab.openAll), isTrue, reason: 'another tab is stale');
      await _tapChip(tester, ChatTabState.open, ChatTabKind.all);
      expect(<Object>[store.said.last, store.said.length], <Object>['open/all', 4], reason: 'read when chosen, inside its five minutes');
    });

    testWidgets('THE APP BACK from the background (E8) reads the tab shown and the counts; a glance at the shade does not',
        (WidgetTester tester) async {
      final _Store store = _Store();
      await _pump(tester, store);
      await tester.tap(_top(ChatTabState.closed));
      await _frames(tester);
      expect(<Object>[store.said, counts.reads], <Object>[<String>['open/all', 'readOnly/all'], 2]);
      for (final AppLifecycleState s in <AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(s);
        await tester.pump();
      }
      await _frames(tester);
      expect(store.said.length, 2, reason: 'inactive is not away');
      for (final AppLifecycleState s in <AppLifecycleState>[
        AppLifecycleState.inactive,
        AppLifecycleState.hidden,
        AppLifecycleState.paused,
        AppLifecycleState.hidden,
        AppLifecycleState.inactive,
        AppLifecycleState.resumed,
      ]) {
        tester.binding.handleAppLifecycleStateChanged(s);
        await tester.pump();
      }
      await _frames(tester);
      expect(<Object>[store.said, counts.reads], <Object>[<String>['open/all', 'readOnly/all', 'readOnly/all'], 3]);
    });

    testWidgets('A PUSH: about a conversation (ChatNudge) reads the tab shown and marks the others stale; any other push '
        '(ShownPageNudge) reads the tab shown and the counts', (WidgetTester tester) async {
      final _Store store = _Store();
      final ChatCubit chat = await _pump(tester, store);
      await _tapChip(tester, ChatTabState.open, ChatTabKind.request);
      expect(<Object>[store.said, chat.tabStale(ChatTab.openAll)], <Object>[<String>['open/all', 'open/request'], false]);
      ChatNudge.conversation('c9');
      await _frames(tester);
      expect(<Object>[store.said.last, store.said.length, chat.tabStale(ChatTab.openAll)], <Object>['open/request', 3, true]);
      final int before = counts.reads;
      ShownPageNudge.pushHeard();
      await _frames(tester);
      expect(<Object>[store.said.last, store.said.length, counts.reads], <Object>['open/request', 4, before + 1]);
    });
  });

  // F-sweep F35 (the path walk: a chats badge of 23 with rows that showed no mark). One chip's rows and its number are one fact read
  // twice, J1 for the rows and J8 for the number. The server's half is api/test/chat-tabs.db.test.ts (each tab's number is the sum of
  // its rows' `unread`); this is the phone's: every row J1 gives with unread messages draws its number, and one chip's marks add up to
  // that chip's number. Whether the walk's 23 was a fault is for the two GETs of the walk to say, not this test.
  group('F35: ONE CHIP\'S ROWS AND ITS NUMBER', () {
    ChatThreadModel row(String id, Map<String, int> unread) => ChatThreadModel(
          id: id,
          participants: const <String>[_me, _other],
          participantNames: const <String, String>{_other: 'الطرف'},
          lastMessageText: 'رسالة $id',
          lastMessageAt: DateTime.utc(2026, 11, 13, 10),
          lastMessageSender: _other,
          unread: unread,
          advertKind: 'property',
          advertId: 'ad-$id',
        );

    Future<(int, String?)> drawn(WidgetTester tester, List<ChatThreadModel> rows) async {
      counts.answer = ChatUnreadRead(5, tabs: ChatUnreadTabs.fromWire(<String, Object?>{
        'open': <String, Object?>{'all': 5, 'property': 5, 'request': 0, 'listing': 0, 'people': 0},
        'agreed': <String, Object?>{'all': 0, 'property': 0, 'request': 0, 'listing': 0, 'people': 0},
        'readOnly': <String, Object?>{'all': 0, 'property': 0, 'request': 0, 'listing': 0, 'people': 0},
      }));
      final _Store store = _Store()
        ..rows['open/all'] = rows
        ..rows['open/property'] = rows;
      await _pump(tester, store);
      await _tapChip(tester, ChatTabState.open, ChatTabKind.property);
      expect(store.said, contains('open/property'), reason: 'CONTROL: the chip\'s own list was read');
      int marks = 0;
      for (final ChatThreadModel t in rows) {
        final Finder f = find.descendant(of: find.byKey(ValueKey<String>('chatCardUnread-${t.id}')), matching: find.byType(Text));
        if (f.evaluate().isNotEmpty) marks += int.parse(tester.widget<Text>(f).data!);
      }
      final Finder chip = find.descendant(of: find.byKey(const ValueKey<String>('chatsChipCount-open-property')), matching: find.byType(Text));
      return (marks, chip.evaluate().isEmpty ? null : tester.widget<Text>(chip).data);
    }

    testWidgets('every row with unread messages draws its number, and the chip\'s number is their sum', (WidgetTester tester) async {
      final (int marks, String? chip) =
          await drawn(tester, <ChatThreadModel>[row('a', <String, int>{_me: 2}), row('b', <String, int>{_me: 3}), row('c', <String, int>{_me: 0})]);
      expect(chip, '5');
      expect(marks, 5);
      expect(find.byKey(const ValueKey<String>('chatCardUnread-c')), findsNothing, reason: 'a row with none draws no mark');
    });

    testWidgets('THE WRONG PICK: rows whose unread is keyed under another phone draw no mark, and the sum no longer meets the chip',
        (WidgetTester tester) async {
      final (int marks, String? chip) =
          await drawn(tester, <ChatThreadModel>[row('a', <String, int>{'someone-else': 2}), row('b', <String, int>{'someone-else': 3})]);
      expect(chip, '5', reason: 'CONTROL: the number is drawn');
      expect(marks, 0);
    });
  });
}
