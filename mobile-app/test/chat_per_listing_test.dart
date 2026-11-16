// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A CHAT PER LISTING (0436; the owner, 12 Nov 2026, first-hand: «the chat is based on the listing, not the user … with every listing
// chat you have to open a new chat, and in the chat card you have to write that the chat is linked to this listing»). The server keeps
// one conversation per pair and advert. Here, what the app draws of it: each card names its advert, so two cards with one person name
// two adverts; a general conversation keeps the label it was opened with; the room names its advert under its header — at once from
// the list's row, else from its own read of the thread — and a tap opens that advert by its kind and id, or says it is gone.
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/widgets/chat/chat_about.dart';
import 'package:real_state/ui/widgets/chat/chats_contract.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _a = '+966552160050';
const String _chatP = 'chat-property', _chatL = 'chat-listing', _chatG = 'chat-general';
const String _ad = '01a0c1d2-0000-7000-8000-0000000000a1', _good = '01a0c1d2-0000-7000-8000-0000000000a2';
const Key _band = ValueKey<String>('chatAboutBand');

/// The list answers [rows]; the room's read of one conversation answers [one]; each room's window stays open and empty.
class _Store implements ChatStore {
  List<ChatThreadModel> rows = <ChatThreadModel>[];
  ChatThreadModel? one;
  final List<String> said = <String>[];
  final List<StreamController<List<ChatMessageModel>>> windows = <StreamController<List<ChatMessageModel>>>[];

  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) async {
    said.add('J1');
    return ChatPage<ChatThreadModel>(items: rows, cursor: null, hasMore: false);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    said.add('J3 $chatId');
    return one;
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    final StreamController<List<ChatMessageModel>> c = StreamController<List<ChatMessageModel>>();
    windows.add(c);
    return c.stream;
  }

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PhoneBlocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError();
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

class _Deals implements DealStore {
  @override
  Future<ThreadDeal> threadDeal(String chatId) async => const ThreadDeal();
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

ChatThreadModel _row(String id, {String kind = '', String advert = '', String summary = '', int minute = 0}) => ChatThreadModel(
      id: id,
      participants: const <String>[_me, _a],
      participantNames: const <String, String>{_a: 'سلطان'},
      lastMessageText: 'مرحبا',
      lastMessageAt: DateTime.utc(2026, 11, 12, 10, minute),
      lastMessageSender: _a,
      unread: const <String, int>{_me: 0},
      projectSummary: summary,
      advertKind: kind,
      advertId: advert,
    );

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 80));
  }
}

void main() {
  late _Store store;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    BlockedUsers.instance.remoteForTesting = _PhoneBlocks();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
    store = _Store();
    // The contract dialog is chats_contract_test's: here it was shown this run already, so none opens over the page.
    ChatsContractPrefs.shownForTesting(_me);
  });
  tearDown(() async {
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    for (final StreamController<List<ChatMessageModel>> c in store.windows) {
      await c.close();
    }
  });

  group('THE LINE', () {
    test('each kind leads with its own words and the advert\'s title; an advert with no title says its kind; a general conversation, an unknown kind or half an advert says nothing', () {
      expect(chatAboutLine(_row('x', kind: 'property', advert: _ad, summary: 'فيلا في النرجس')), 'بخصوص العقار: فيلا في النرجس');
      expect(chatAboutLine(_row('x', kind: 'listing', advert: _ad, summary: 'أسمنت مقاوم')), 'بخصوص السلعة: أسمنت مقاوم');
      expect(chatAboutLine(_row('x', kind: 'sponsoredAd', advert: _ad, summary: 'عرض الموسم')), 'بخصوص الإعلان: عرض الموسم');
      expect(chatAboutLine(_row('x', kind: 'request', advert: _ad, summary: 'ترميم مطبخ')), 'بخصوص المشروع: ترميم مطبخ');
      expect(chatAboutLine(_row('x', kind: 'property', advert: _ad, summary: '   ')), 'بخصوص عقار');
      expect(chatAboutLine(_row('x', summary: 'سؤال قديم')), '');
      expect(chatAboutLine(_row('x', kind: 'boat', advert: _ad, summary: 'قارب')), '');
      expect(chatAboutLine(_row('x', kind: 'property', summary: 'فيلا')), '', reason: 'a kind with no id names nothing to open');
    });
  });

  group('THE CARD', () {
    testWidgets('two conversations with ONE person each name their own advert, with its icon; a general one keeps the label it was opened with '
        '(the approved card: the listing\'s panel, and a people chat\'s «بخصوص:» line)',
        (WidgetTester tester) async {
      store.rows = <ChatThreadModel>[
        _row(_chatP, kind: 'property', advert: _ad, summary: 'فيلا في النرجس', minute: 3),
        _row(_chatL, kind: 'listing', advert: _good, summary: 'أسمنت مقاوم', minute: 2),
        _row(_chatG, summary: 'سؤال قديم', minute: 1),
      ];
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
          value: chat,
          child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: ChatsPage(myPhone: _me, asTab: true)))),
        ),
      ));
      await _frames(tester);
      expect(find.text('سلطان'), findsNWidgets(3), reason: 'one person, three conversations, three cards');
      Finder panel(String chat, IconData icon) =>
          find.descendant(of: find.byKey(ValueKey<String>('chatCardPanel-$chat')), matching: find.byIcon(icon));
      Finder title(String chat) => find.byKey(ValueKey<String>('chatCardTitle-$chat'));
      expect(tester.widget<Text>(title(_chatP)).data, 'فيلا في النرجس');
      expect(panel(_chatP, Icons.home_work_outlined), findsOneWidget);
      expect(tester.widget<Text>(title(_chatL)).data, 'أسمنت مقاوم');
      expect(panel(_chatL, Icons.storefront_outlined), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('chatCardPanel-$_chatG')), findsNothing, reason: 'a general chat is about no listing');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('chatCardLabel-$_chatG')), matching: find.text('بخصوص: سؤال قديم')),
          findsOneWidget);
    });
  });

  // (a mutation round: the parser could drop what a thread is about and every test above still passed, since each fed the
  // model by hand)
  group('THE WIRE', () {
    const String me = '01a0c1d2-0000-7000-8000-0000000000b9', other = '01a0c1d2-0000-7000-8000-0000000000b1';
    Map<String, dynamic> row(String id, Object? kind, Object? advert, {Object? request}) => <String, dynamic>{
          'id': id, 'otherId': other, 'otherName': 'سلطان', 'otherImageUrl': '', 'projectSummary': '', 'requestId': request,
          'advertKind': kind, 'advertId': advert, 'lastMessageText': '', 'lastMessageAt': null, 'lastMessageMine': false,
          'unread': 0, 'createdAt': '2026-11-12T10:00:00.000Z',
        };
    ChatApi api(Map<String, Object> answers) => ChatApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
          tokens: MemoryTokenStore(Tokens(accountId: me, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
              refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
          client: MockClient((http.Request req) async => http.Response(jsonEncode(answers[req.url.path] ?? <String, Object>{}), 200,
              headers: const <String, String>{'content-type': 'application/json; charset=utf-8'})),
        ));
    List<Object?> about(ChatThreadModel t) => <Object?>[t.id, t.advertKind, t.advertId, t.isAboutAdvert];

    test('J1 keeps what each conversation is about, by the API\'s names; a general one, a kind this build does not know, a kind '
        'without its id and an id without its kind are about nothing', () async {
      final ChatPage<ChatThreadModel> page = await api(<String, Object>{
        '/api/v1/chats': <String, Object?>{
          'items': <Object>[
            row('p', 'property', _ad), row('l', 'listing', _good), row('s', 'sponsoredAd', _ad), row('r', 'request', _good, request: _good),
            row('g', null, null), row('u', 'villa', _ad), row('k', 'property', null), row('i', null, _ad),
          ],
          'nextCursor': null,
        },
      }).fetchThreads(myPhone: _me);
      expect(page.items.map(about), <List<Object?>>[
        <Object?>['p', 'property', _ad, true], <Object?>['l', 'listing', _good, true], <Object?>['s', 'sponsoredAd', _ad, true],
        <Object?>['r', 'request', _good, true],
        <Object?>['g', '', '', false], <Object?>['u', '', '', false], <Object?>['k', '', '', false], <Object?>['i', '', '', false],
      ]);
      expect(page.items[3].requestId, _good, reason: 'a project\'s thread keeps its project');
    });

    test('J3, the room\'s own read of one conversation, keeps what it is about the same way', () async {
      final ChatStore store = api(<String, Object>{
        '/api/v1/chats/l': <String, Object?>{'thread': row('l', 'listing', _good), 'messages': <Object>[]},
        '/api/v1/chats/u': <String, Object?>{'thread': row('u', 'villa', _good), 'messages': <Object>[]},
      });
      expect(about((await store.thread('l', myPhone: _me))!), <Object?>['l', 'listing', _good, true]);
      expect(about((await store.thread('u', myPhone: _me))!), <Object?>['u', '', '', false]);
    });
  });

  group('THE ROOM', () {
    Future<List<String>> open(WidgetTester tester, {ChatThreadModel? thread, Widget? page, UsersCubit? users, String chatId = _chatP}) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final List<String> asked = <String>[];
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      final DealCubit deals = DealCubit(_Deals(), chatId);
      addTearDown(deals.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ChatCubit>.value(value: chat),
            if (users != null) BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: ChatRoomPage(
                chatId: chatId, myPhone: _me, otherPhone: _a, otherName: 'سلطان', deals: deals, thread: thread,
                openAdvert: (BuildContext context, String kind, String id) async {
                  asked.add('$kind $id');
                  return page;
                },
              ),
            ),
          ),
        ),
      ));
      await _frames(tester);
      return asked;
    }

    testWidgets('opened from the list, it names its advert at once, and a tap opens THAT advert by its kind and id',
        (WidgetTester tester) async {
      final List<String> asked = await open(tester,
          thread: _row(_chatP, kind: 'property', advert: _ad, summary: 'فيلا في النرجس'),
          page: const Scaffold(body: Text('صفحة العقار')));
      expect(find.byKey(_band), findsOneWidget);
      expect(find.descendant(of: find.byKey(_band), matching: find.text('بخصوص العقار: فيلا في النرجس')), findsOneWidget);
      expect(store.said.where((String s) => s.startsWith('J3')), isEmpty, reason: 'no profile above: the row in hand is all it draws from');
      await tester.tap(find.byKey(_band));
      await _frames(tester);
      expect(asked, <String>['property $_ad']);
      expect(find.text('صفحة العقار'), findsOneWidget);
    });

    testWidgets('an advert that is gone is said, and nothing opens', (WidgetTester tester) async {
      final List<String> asked = await open(tester, thread: _row(_chatL, kind: 'listing', advert: _good, summary: 'أسمنت'), chatId: _chatL);
      await tester.tap(find.byKey(_band));
      await _frames(tester);
      expect(asked, <String>['listing $_good']);
      expect(find.text('لم يعد هذا العنصر متاحا'), findsOneWidget);
    });

    testWidgets('a general conversation has no band', (WidgetTester tester) async {
      await open(tester, thread: _row(_chatG, summary: 'سؤال قديم'), chatId: _chatG);
      expect(find.byKey(_band), findsNothing);
    });

    testWidgets('opened anywhere else, with no row in hand, it names its advert once its own read of the thread lands',
        (WidgetTester tester) async {
      store.one = _row(_chatP, kind: 'sponsoredAd', advert: _ad, summary: 'عرض الموسم');
      final List<String> asked = await open(tester, users: _Me());
      expect(store.said, contains('J3 $_chatP'));
      expect(find.descendant(of: find.byKey(_band), matching: find.text('بخصوص الإعلان: عرض الموسم')), findsOneWidget);
      await tester.tap(find.byKey(_band));
      await _frames(tester);
      expect(asked, <String>['sponsoredAd $_ad']);
    });
  });

  // THE WALK BACK (phone's look at d19b1a4f on 5556, 12 Nov 2026): a card about an ad drew as a general conversation, the label with
  // the clipboard icon and no «بخصوص العقار:», until the list was read again. The server's row was right; the list's own patch of
  // the row, as a room is left, rebuilt it from eight of its twelve fields and dropped what it is about.
  group('THE WALK BACK', () {
    // Every field set, and set by the constructor: a fixture built through copyWith would carry copyWith's own faults into the
    // expectation (the first mutation round: three mutants of copyWith survived a fixture made with it).
    ChatThreadModel whole(String id,
            {required String kind,
            required String advert,
            required String summary,
            int minute = 0,
            DateTime? closedAt,
            String closedAs = '',
            ChatAbout? about,
            ChatPerson? person}) =>
        ChatThreadModel(
          id: id,
          participants: const <String>[_me, _a],
          participantNames: const <String, String>{_a: 'سلطان'},
          lastMessageText: 'مرحبا',
          lastMessageAt: DateTime.utc(2026, 11, 12, 10, minute),
          lastMessageSender: _a,
          unread: const <String, int>{_me: 0},
          projectSummary: summary,
          requestId: kind == 'request' ? advert : '',
          participantImages: const <String, String>{_a: 'https://files.mokawlon.com/public/images/a.webp'},
          advertKind: kind,
          advertId: advert,
          otherGone: true,
          closedAt: closedAt,
          closedAs: closedAs,
          about: about,
          person: person,
        );

    testWidgets('a card about an ad keeps naming it after its room is left (the patch the tab makes as the room goes)',
        (WidgetTester tester) async {
      store.rows = <ChatThreadModel>[
        whole(_chatP, kind: 'property', advert: _ad, summary: 'فيلا في النرجس', minute: 3),
        whole(_chatL, kind: 'listing', advert: _good, summary: 'أسمنت مقاوم', minute: 2),
      ];
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
          value: chat,
          child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: ChatsPage(myPhone: _me, asTab: true)))),
        ),
      ));
      await _frames(tester);
      Finder about(String id, IconData icon) =>
          find.descendant(of: find.byKey(ValueKey<String>('chatCardPanel-$id')), matching: find.byIcon(icon));
      expect(find.text('فيلا في النرجس'), findsOneWidget, reason: 'CONTROL: drawn from the read');
      expect(about(_chatP, Icons.home_work_outlined), findsOneWidget, reason: 'CONTROL: drawn from the read');

      chat.patchThreadAfterRoom(chatId: _chatP, myPhone: _me);
      chat.patchThreadAfterRoom(chatId: _chatL, myPhone: _me);
      await _frames(tester);
      expect(store.said.where((String s) => s == 'J1').length, 1, reason: 'the patch reads nothing: what is drawn is the patched row');
      expect(find.text('فيلا في النرجس'), findsOneWidget);
      expect(about(_chatP, Icons.home_work_outlined), findsOneWidget);
      expect(find.text('أسمنت مقاوم'), findsOneWidget);
      expect(about(_chatL, Icons.storefront_outlined), findsOneWidget);
      expect(find.byIcon(Icons.history_rounded), findsNothing, reason: 'a card drew as a general conversation');
    });

    test('a room left under another carries its newest message into its own row, and the row keeps everything else', () async {
      final ChatThreadModel listed = whole(_chatP, kind: 'request', advert: _ad, summary: 'ترميم مطبخ', minute: 3);
      store.rows = <ChatThreadModel>[listed, whole(_chatL, kind: 'listing', advert: _good, summary: 'أسمنت مقاوم', minute: 2)];
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      await chat.loadThreads(_me, reset: true, force: true);
      chat.watchRoom(_chatP, myPhone: _me);
      final DateTime at = DateTime.utc(2026, 11, 12, 11);
      store.windows.last.add(<ChatMessageModel>[ChatMessageModel(id: 'm1', senderPhone: _a, text: 'هل ما زال متاحا؟', sentAt: at)]);
      await Future<void>.delayed(Duration.zero);
      chat.watchRoom(_chatL, myPhone: _me);          // another room over it: the window is carried into P's row
      chat.patchThreadAfterRoom(chatId: _chatL, myPhone: _me);
      final ChatThreadsState? state = chat.state is ChatThreadsState ? chat.state as ChatThreadsState : null;
      final ChatThreadModel row = (state?.threads ?? const <ChatThreadModel>[]).firstWhere((ChatThreadModel t) => t.id == _chatP);
      expect(row.lastMessageText, 'هل ما زال متاحا؟', reason: 'CONTROL: the newest message was carried');
      expect(row.lastMessageAt, at, reason: 'CONTROL: the newest message was carried');
      expect(<Object>[row.advertKind, row.advertId, row.requestId, row.projectSummary, row.participantImages, row.otherGone],
          <Object>[listed.advertKind, listed.advertId, listed.requestId, listed.projectSummary, listed.participantImages, listed.otherGone]);
    });

    test('copyWith keeps every field it is not given, and every field the model declares is one it takes', () {
      final ChatThreadModel t = whole(_chatP, kind: 'request', advert: _ad, summary: 'ترميم مطبخ', minute: 7,
          closedAt: DateTime.utc(2026, 11, 13, 9), closedAs: ChatThreadModel.agreed,
          about: const ChatAboutRequest(status: ChatAboutStatus.completed, title: 'ترميم مطبخ', mine: true),
          person: const ChatPerson(contractor: true, city: 'الرياض'));
      expect(<bool>[t.projectSummary.isNotEmpty, t.requestId.isNotEmpty, t.participantImages.isNotEmpty, t.advertKind != t.advertId, t.otherGone,
            t.closedAt != null, t.closedAs.isNotEmpty, t.about != null, t.person != null],
          <bool>[true, true, true, true, true, true, true, true, true],
          reason: 'CONTROL: no field the comparison reads is at its default or equal to another');
      final ChatThreadModel c = t.copyWith();
      expect(<Object?>[c.id, c.participants, c.participantNames, c.lastMessageText, c.lastMessageAt, c.lastMessageSender, c.unread,
            c.projectSummary, c.requestId, c.participantImages, c.advertKind, c.advertId, c.otherGone, c.closedAt, c.closedAs, c.about,
            c.person],
          <Object?>[t.id, t.participants, t.participantNames, t.lastMessageText, t.lastMessageAt, t.lastMessageSender, t.unread,
            t.projectSummary, t.requestId, t.participantImages, t.advertKind, t.advertId, t.otherGone, t.closedAt, t.closedAs, t.about,
            t.person]);
      expect(t.copyWith(lastMessageText: 'جديد').lastMessageText, 'جديد');
      // A field added to the model must be added to copyWith, or a patch drops it again: the constructor's fields, read from the
      // source, are the ones listed here, and so are the ones copyWith names. ONE list, compared with both.
      final String src = File('lib/data/models/chat_thread_model.dart').readAsStringSync();
      final String ctor = src.substring(src.indexOf('  ChatThreadModel({'), src.indexOf('});', src.indexOf('  ChatThreadModel({')));
      final List<String> fields = RegExp(r'this\.(\w+)').allMatches(ctor).map((Match m) => m.group(1)!).toList();
      const List<String> declared = <String>['id', 'participants', 'participantNames', 'lastMessageText', 'lastMessageAt',
        'lastMessageSender', 'unread', 'projectSummary', 'requestId', 'participantImages', 'advertKind', 'advertId', 'otherGone',
        'closedAt', 'closedAs', 'about', 'person'];
      expect(fields, declared);
      final String copy = src.substring(src.indexOf('ChatThreadModel copyWith({'), src.indexOf('}) =>', src.indexOf('ChatThreadModel copyWith({')));
      expect(RegExp(r'\? (\w+),').allMatches(copy).map((Match m) => m.group(1)!).toList(), declared);
    });
  });

  // THE GONE PARTY (0442; the owner, 13 Nov 2026, through general: «just in the chat write this account does not exist»). The other
  // party deleted their account: the card and the room name them «حساب غير موجود», and the room says «هذا الحساب غير موجود» where
  // the composer was. Only `otherGone: true` is gone: a live account can have no name, and a server before 0442 sends nothing.
  group('THE GONE PARTY', () {
    const String me = '01a0c1d2-0000-7000-8000-0000000000b9', other = '01a0c1d2-0000-7000-8000-0000000000b1';
    const String goneName = 'حساب غير موجود', goneNotice = 'هذا الحساب غير موجود';
    Map<String, dynamic> row(String id, {required String name, Object? gone, bool sendGone = true}) => <String, dynamic>{
          'id': id, 'otherId': other, 'otherName': name, 'otherImageUrl': '', 'projectSummary': '', 'requestId': null,
          'advertKind': null, 'advertId': null, 'lastMessageText': '', 'lastMessageAt': null, 'lastMessageMine': false,
          'unread': 0, 'createdAt': '2026-11-12T10:00:00.000Z', if (sendGone) 'otherGone': gone,
        };
    ChatApi api(Map<String, Object> answers) => ChatApi(ApiClient(
          baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
          tokens: MemoryTokenStore(Tokens(accountId: me, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
              refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
          client: MockClient((http.Request req) async => http.Response(jsonEncode(answers[req.url.path] ?? <String, Object>{}), 200,
              headers: const <String, String>{'content-type': 'application/json; charset=utf-8'})),
        ));
    Map<String, Object?> page(List<Object> items) => <String, Object?>{'items': items, 'nextCursor': null};
    List<Object?> who(ChatThreadModel t) => <Object?>[t.id, t.otherName(_me), t.otherGone];

    test('J1: only otherGone true is gone, and names them «حساب غير موجود»; no name alone, a missing field, or a string is not', () async {
      final ChatPage<ChatThreadModel> got = await api(<String, Object>{
        '/api/v1/chats': page(<Object>[
          row('gone', name: '', gone: true), row('gone-named', name: 'سلطان', gone: true),
          row('nameless', name: '', gone: false), row('older-server', name: 'سلطان', sendGone: false),
          row('older-nameless', name: '', sendGone: false), row('string', name: 'سلطان', gone: 'true'), row('null', name: 'سلطان'),
        ]),
      }).fetchThreads(myPhone: _me);
      expect(got.items.map(who), <List<Object?>>[
        <Object?>['gone', goneName, true], <Object?>['gone-named', goneName, true],
        <Object?>['nameless', ChatApi.someone, false], <Object?>['older-server', 'سلطان', false],
        <Object?>['older-nameless', ChatApi.someone, false], <Object?>['string', 'سلطان', false], <Object?>['null', 'سلطان', false],
      ]);
    });

    test('J3, the room\'s own read, says gone the same way', () async {
      final ChatStore read = api(<String, Object>{
        '/api/v1/chats/g': <String, Object?>{'thread': row('g', name: '', gone: true), 'messages': <Object>[]},
        '/api/v1/chats/n': <String, Object?>{'thread': row('n', name: '', gone: false), 'messages': <Object>[]},
      });
      expect(who((await read.thread('g', myPhone: _me))!), <Object?>['g', goneName, true]);
      expect(who((await read.thread('n', myPhone: _me))!), <Object?>['n', ChatApi.someone, false]);
    });

    testWidgets('THE CARD, drawn from J1: the gone party is «حساب غير موجود», a nameless live one «أحد المستخدمين»',
        (WidgetTester tester) async {
      final ChatCubit chat = ChatCubit(store: api(<String, Object>{
        '/api/v1/chats': page(<Object>[row(_chatP, name: '', gone: true), row(_chatG, name: '', gone: false)]),
      }));
      addTearDown(chat.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => BlocProvider<ChatCubit>.value(
          value: chat,
          child: const MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: ChatsPage(myPhone: _me, asTab: true)))),
        ),
      ));
      await _frames(tester);
      expect(find.text(goneName), findsOneWidget);
      expect(find.text(ChatApi.someone), findsOneWidget);
    });

    Future<void> open(WidgetTester tester, {ChatThreadModel? thread, UsersCubit? users}) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      final DealCubit deals = DealCubit(_Deals(), _chatP);
      addTearDown(deals.close);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ChatCubit>.value(value: chat),
            if (users != null) BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: ChatRoomPage(chatId: _chatP, myPhone: _me, otherPhone: _a, otherName: 'سلطان', deals: deals, thread: thread),
            ),
          ),
        ),
      ));
      await _frames(tester);
    }

    Future<void> said(WidgetTester tester) async {
      store.windows.last.add(<ChatMessageModel>[
        ChatMessageModel(id: 'm1', senderPhone: _a, text: 'هل ما زال متاحا؟', sentAt: DateTime.utc(2026, 11, 12, 11)),
      ]);
      await _frames(tester);
    }

    Finder header(String text) => find.descendant(of: find.byType(AppBar), matching: find.text(text));
    ChatThreadModel gone(bool g) => _row(_chatP).copyWith(participantNames: <String, String>{_a: g ? goneName : 'سلطان'}, otherGone: g);

    testWidgets('THE ROOM, opened from a gone row with messages: named «حساب غير موجود», the notice where the composer was, and no '
        'composer', (WidgetTester tester) async {
      await open(tester, thread: gone(true));
      await said(tester);
      expect(find.text('هل ما زال متاحا؟'), findsOneWidget, reason: 'CONTROL: the messages are drawn');
      expect(header(goneName), findsOneWidget);
      expect(header('سلطان'), findsNothing, reason: 'the name it was opened with is not drawn');
      expect(find.descendant(of: find.byKey(const ValueKey<String>('chatGoneNotice')), matching: find.text(goneNotice)), findsOneWidget);
      expect(find.byType(TextField), findsNothing, reason: 'a composer to nobody');
      expect(tester.widget<DealStrip>(find.byType(DealStrip)).hidden, isTrue, reason: 'a deal offered to nobody');
    });

    testWidgets('THE ROOM, empty, with a gone party: says it in its middle, invites no first message, and has no composer',
        (WidgetTester tester) async {
      await open(tester, thread: gone(true));
      store.windows.last.add(const <ChatMessageModel>[]);
      await _frames(tester);
      expect(find.text(goneNotice), findsOneWidget, reason: 'said once, in the middle');
      expect(find.byKey(const ValueKey<String>('chatGoneNotice')), findsNothing);
      expect(find.text('ابدأ المحادثة برسالة'), findsNothing);
      expect(find.byType(TextField), findsNothing);
    });

    testWidgets('THE ROOM, a live party (CONTROL): its name, its composer, no notice', (WidgetTester tester) async {
      await open(tester, thread: gone(false));
      await said(tester);
      expect(header('سلطان'), findsOneWidget);
      expect(find.text(goneNotice), findsNothing);
      expect(find.byType(TextField), findsOneWidget);
      expect(tester.widget<DealStrip>(find.byType(DealStrip)).hidden, isFalse);
    });

    testWidgets('THE ROOM, opened anywhere else with a name in hand: its own read of the thread says gone, and the name and the '
        'composer go', (WidgetTester tester) async {
      store.one = gone(true);
      await open(tester, users: _Me());
      await said(tester);
      expect(store.said, contains('J3 $_chatP'));
      expect(header(goneName), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('chatGoneNotice')), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
    });
  });
}
