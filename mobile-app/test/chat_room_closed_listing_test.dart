// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A CHAT CLOSES WITH ITS ADVERT (B4 of the owner's approved chats plan, 13 Nov 2026, first-hand: «5-yes the plan is good»; and
// D1: the others' chats are READ-ONLY, the two who agreed keep writing). The server marks the conversation (0447's closed_at and
// closed_as) and refuses a message into a read-only one (0448's `advert_closed`). Here, what the room makes of it:
//  - read-only: the composer gives way to «هذه المحادثة مغلقة لأن الإعلان أُغلق», the top card says «تم إغلاق هذا الإعلان» and
//    offers no deal, and the old messages stay;
//  - agreed: the composer stays, and the card says so where no deal band already does;
//  - the room reads its thread again when a push is heard and when the app comes back, so it closes, and opens again, while
//    watched;
//  - a refused send closes it at once, and what was typed can still be copied.
// A chat about no property, good or project never closes (0447's CHECK), and B4 leaves it as it was.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/chat_cubit/chat_states.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:real_state/ui/widgets/project_cancelled_banner.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _a = '+966552160050';
const String _chat = 'chat-about-a-villa';
const String _ad = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _draft = 'هل ما زالت الفيلا متاحة للبيع؟';

/// The room's read of its conversation answers [one] as it was when asked, after [held] completes when one is set; each window
/// stays open; a send fails with [refusal] when one is set, and is recorded either way.
class _Store implements ChatStore {
  ChatThreadModel? one;
  Completer<void>? held;
  Object? refusal;
  final List<String> said = <String>[];
  final List<StreamController<List<ChatMessageModel>>> windows = <StreamController<List<ChatMessageModel>>>[];

  int get threadReads => said.where((String s) => s == 'J3 $_chat').length;

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    said.add('J3 $chatId');
    final ChatThreadModel? answer = one;
    final Completer<void>? wait = held;
    if (wait != null) await wait.future;
    return answer;
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) {
    final StreamController<List<ChatMessageModel>> c = StreamController<List<ChatMessageModel>>();
    windows.add(c);
    return c.stream;
  }

  @override
  Future<void> sendMessage({
    required String chatId,
    required String senderPhone,
    required String recipientPhone,
    required String text,
    String uploadId = '',
  }) async {
    said.add('J5 $chatId $text');
    final Object? r = refusal;
    if (r != null) throw r;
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

/// The deal the conversation has, as the deal door answers it.
class _Deals implements DealStore {
  _Deals(this.thread);
  final ThreadDeal thread;

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The signed-in account, already loaded: a room reads its thread only with a profile above it. A project the room reads is
/// counted, and is [cancelled] or not; nothing reaches a server.
class _Me extends UsersCubit {
  _Me({this.cancelled = false}) : super() {
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _me, stars: '0',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[], nafathVerified: true,
    );
  }

  final bool cancelled;
  final List<String> projectReads = <String>[];

  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    projectReads.add(apiId);
    return AskedService.fromJson(<String, dynamic>{
      'apiId': apiId, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'posterFirstName': '',
      'serviceDetails': 'ترميم مطبخ', 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': !cancelled, 'status': cancelled ? 'closed' : 'open', 'cancelledAt': cancelled ? '2026-11-09T08:00:00.000Z' : null,
      'services': <String>['سباكة'], 'photoCount': 0, 'budgetMin': 0, 'budgetMax': 0,
    });
  }
}

ChatThreadModel _thread({String kind = 'property', String advert = _ad, String closedAs = '', bool gone = false, String name = 'سلطان'}) => ChatThreadModel(
      id: _chat,
      participants: const <String>[_me, _a],
      participantNames: <String, String>{_a: gone ? ChatApi.gone : name},
      lastMessageText: 'مرحبا',
      lastMessageAt: DateTime.utc(2026, 11, 13, 10),
      lastMessageSender: _a,
      unread: const <String, int>{_me: 0},
      projectSummary: kind.isEmpty ? '' : 'فيلا في النرجس',
      requestId: kind == 'request' ? advert : '',
      advertKind: kind,
      advertId: kind.isEmpty ? '' : advert,
      otherGone: gone,
      closedAt: closedAs.isEmpty ? null : DateTime.utc(2026, 11, 13, 12),
      closedAs: closedAs,
    );

Deal _deal(DealPhase phase, {DealSide mine = DealSide.taker, DealReview? review}) => Deal(
    id: 'deal-1', advertId: _ad, advertTitle: 'فيلا في النرجس', phase: phase, mine: mine,
    proposedAt: DateTime.utc(2026, 11, 13, 9), review: review);

/// The publisher's ad this person contacted, which the publisher may say was taken: a propose band in an open room.
const ThreadDeal _canPropose = ThreadDeal(candidates: <DealCandidate>[DealCandidate(advertId: _ad, title: 'فيلا في النرجس')]);

Finder _keyed(String key) => find.byKey(ValueKey<String>(key));
Finder _in(String key, String text) => find.descendant(of: _keyed(key), matching: find.text(text));
final Finder _composer = find.byType(TextField);
final Finder _dealBands = _keyed('dealStrip');

/// A room's first page shimmers while it loads, so it never settles: frames, not pumpAndSettle.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 8; i++) {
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
    DealQuestionsAsked.forget();
    store = _Store();
    // A tap that hits nothing fails the test, rather than warning and passing.
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() async {
    WidgetController.hitTestWarningShouldBeFatal = false;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    for (final StreamController<List<ChatMessageModel>> c in store.windows) {
      await c.close();
    }
  });

  /// The room over [_chat], opened from the list's [row] (none: from a push), with a profile above it unless [profile] is false.
  Future<void> open(WidgetTester tester,
      {ChatThreadModel? row, ThreadDeal deal = const ThreadDeal(), bool profile = true, _Me? users, String otherName = 'سلطان'}) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    final DealCubit deals = DealCubit(_Deals(deal), _chat);
    addTearDown(deals.close);
    final UsersCubit? me = users ?? (profile ? _Me() : null);
    if (me != null) addTearDown(me.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<ChatCubit>.value(value: chat),
          if (me != null) BlocProvider<UsersCubit>.value(value: me),
        ],
        child: MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: ChatRoomPage(chatId: _chat, myPhone: _me, otherPhone: _a, otherName: otherName, deals: deals, thread: row),
          ),
        ),
      ),
    ));
    await _frames(tester);
  }

  /// The conversation so far: one message from the other side.
  Future<void> said(WidgetTester tester) async {
    store.windows.last.add(<ChatMessageModel>[
      ChatMessageModel(id: 'm1', senderPhone: _a, text: 'الفيلا ما زالت معروضة', sentAt: DateTime.utc(2026, 11, 13, 11)),
    ]);
    await _frames(tester);
  }

  Future<void> pushHeard(WidgetTester tester) async {
    ShownPageNudge.pushHeard();
    await _frames(tester);
  }

  Future<void> send(WidgetTester tester, String text) async {
    await tester.enterText(_composer, text);
    await tester.pump();
    await tester.tap(find.byTooltip('إرسال'));
    await _frames(tester);
  }

  group('READ-ONLY: the advert closed, and this is not the pair who agreed', () {
    testWidgets('CONTROL, open: the composer, a deal to propose, and no word of a closing', (WidgetTester tester) async {
      await open(tester, row: _thread(), deal: _canPropose, profile: false);
      await said(tester);
      expect(_composer, findsOneWidget);
      expect(_keyed('dealBand-propose'), findsOneWidget, reason: 'the deal door\'s answer is drawn in an open room');
      expect(_keyed('chatClosedLine'), findsNothing);
      expect(_keyed('chatClosedNotice'), findsNothing);
    });

    testWidgets('from the list\'s row: the old messages stay, «هذه المحادثة مغلقة لأن الإعلان أُغلق» where the composer was, the '
        'top card says «تم إغلاق هذا الإعلان», and no deal is offered', (WidgetTester tester) async {
      await open(tester, row: _thread(closedAs: ChatThreadModel.readOnly), deal: _canPropose, profile: false);
      await said(tester);
      expect(find.text('الفيلا ما زالت معروضة'), findsOneWidget, reason: 'the old messages stay');
      expect(_in('chatClosedNotice', 'هذه المحادثة مغلقة لأن الإعلان أُغلق'), findsOneWidget);
      expect(_composer, findsNothing);
      expect(find.byTooltip('إرفاق صورة'), findsNothing, reason: 'no photograph is sent either');
      expect(_in('chatClosedLine', 'تم إغلاق هذا الإعلان'), findsOneWidget);
      expect(_in('chatTopCard', 'بخصوص العقار: فيلا في النرجس'), findsOneWidget, reason: 'the card still names the advert');
      expect(_dealBands, findsNothing, reason: 'nothing about a closed advert is proposed or answered here');
    });

    testWidgets('a project says «المشروع»: «هذه المحادثة مغلقة لأن المشروع أُغلق» and «تم إغلاق هذا المشروع»', (WidgetTester tester) async {
      await open(tester, row: _thread(kind: 'request', closedAs: ChatThreadModel.readOnly), profile: false);
      await said(tester);
      expect(_in('chatClosedNotice', 'هذه المحادثة مغلقة لأن المشروع أُغلق'), findsOneWidget);
      expect(_in('chatClosedLine', 'تم إغلاق هذا المشروع'), findsOneWidget);
      expect(find.text('هذه المحادثة مغلقة لأن الإعلان أُغلق'), findsNothing);
      expect(_composer, findsNothing);
    });

    testWidgets('empty: says it in its middle, invites no first message, and has no composer', (WidgetTester tester) async {
      await open(tester, row: _thread(closedAs: ChatThreadModel.readOnly), profile: false);
      store.windows.last.add(const <ChatMessageModel>[]);
      await _frames(tester);
      expect(find.text('هذه المحادثة مغلقة لأن الإعلان أُغلق'), findsOneWidget, reason: 'said once, in the middle');
      expect(_keyed('chatClosedNotice'), findsNothing);
      expect(find.text('ابدأ المحادثة برسالة'), findsNothing);
      expect(_composer, findsNothing);
    });

    testWidgets('a proposal waiting on this person is not asked, in a dialog or in the card', (WidgetTester tester) async {
      await open(tester, row: _thread(closedAs: ChatThreadModel.readOnly), deal: ThreadDeal(deal: _deal(DealPhase.proposed)), profile: false);
      expect(_keyed('dealAnswerDialog'), findsNothing);
      expect(_keyed('dealBand-answer'), findsNothing);
    });

    testWidgets('CONTROL: the same proposal in an open room is asked', (WidgetTester tester) async {
      await open(tester, row: _thread(), deal: ThreadDeal(deal: _deal(DealPhase.proposed)), profile: false);
      expect(_keyed('dealAnswerDialog'), findsOneWidget);
    });

    testWidgets('an account that is gone is said first, as the server refuses it first', (WidgetTester tester) async {
      await open(tester, row: _thread(closedAs: ChatThreadModel.readOnly, gone: true), profile: false);
      await said(tester);
      expect(_in('chatGoneNotice', 'هذا الحساب غير موجود'), findsOneWidget);
      expect(_keyed('chatClosedNotice'), findsNothing);
      expect(_keyed('chatClosedLine'), findsNothing, reason: 'the card offers nothing to an account that is gone, a closing included');
      expect(_composer, findsNothing);
    });
  });

  group('AGREED: the two who agreed on the advert keep writing', () {
    testWidgets('the composer stays, and with no deal band the top card says «تم الاتفاق وأُغلق الإعلان، ويمكنكما متابعة المحادثة»',
        (WidgetTester tester) async {
      await open(tester, row: _thread(closedAs: ChatThreadModel.agreed), profile: false);
      await said(tester);
      expect(_composer, findsOneWidget);
      expect(_in('chatClosedLine', 'تم الاتفاق وأُغلق الإعلان، ويمكنكما متابعة المحادثة'), findsOneWidget);
      expect(_keyed('chatClosedNotice'), findsNothing);
    });

    testWidgets('over a confirmed deal, its band says it and the rating stays under it; the card does not say it twice',
        (WidgetTester tester) async {
      final ThreadDeal done = ThreadDeal(deal: _deal(DealPhase.confirmed,
          mine: DealSide.owner, review: const DealReview(id: 'r1', rate: 4, body: 'تعامل ممتاز')));
      await open(tester, row: _thread(closedAs: ChatThreadModel.agreed), deal: done, profile: false);
      expect(_keyed('dealBand-confirmed'), findsOneWidget);
      expect(_in('dealBand-confirmed', 'تم الاتفاق مع \u2068سلطان\u2069 وأُغلق الإعلان'), findsOneWidget);
      expect(find.descendant(of: _keyed('dealBand-confirmed'), matching: find.text(dealRatedMe('\u2068سلطان\u2069'))), findsOneWidget);
      expect(_keyed('chatClosedLine'), findsNothing);
      expect(_composer, findsOneWidget);
    });

    testWidgets('a project: «أُغلق المشروع، ويمكنكما متابعة المحادثة», which is true done and cancelled after a hire alike',
        (WidgetTester tester) async {
      await open(tester, row: _thread(kind: 'request', closedAs: ChatThreadModel.agreed), profile: false);
      expect(_in('chatClosedLine', 'أُغلق المشروع، ويمكنكما متابعة المحادثة'), findsOneWidget);
      expect(find.textContaining('اكتمل'), findsNothing);
      expect(_composer, findsOneWidget);
    });
  });

  group('LIVE: the room reads its thread again, so it closes while watched', () {
    testWidgets('a push heard while it is shown reads the thread and closes the room; another opens it again, composer and all',
        (WidgetTester tester) async {
      store.one = _thread();
      await open(tester, row: _thread());
      await said(tester);
      expect(store.threadReads, 1, reason: 'CONTROL: the room\'s own first read');
      expect(_composer, findsOneWidget);

      store.one = _thread(closedAs: ChatThreadModel.readOnly);
      await pushHeard(tester);
      expect(store.threadReads, 2);
      expect(_in('chatClosedNotice', 'هذه المحادثة مغلقة لأن الإعلان أُغلق'), findsOneWidget);
      expect(_in('chatClosedLine', 'تم إغلاق هذا الإعلان'), findsOneWidget);
      expect(_composer, findsNothing);

      store.one = _thread();
      await pushHeard(tester);
      expect(store.threadReads, 3);
      expect(_keyed('chatClosedNotice'), findsNothing);
      expect(_keyed('chatClosedLine'), findsNothing);
      expect(_composer, findsOneWidget);
    });

    testWidgets('the app back from the background reads it the same way', (WidgetTester tester) async {
      store.one = _thread();
      await open(tester, row: _thread());
      await said(tester);
      store.one = _thread(closedAs: ChatThreadModel.readOnly);
      for (final AppLifecycleState s in <AppLifecycleState>[AppLifecycleState.inactive, AppLifecycleState.hidden,
          AppLifecycleState.paused, AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(s);
        await tester.pump();
      }
      await _frames(tester);
      expect(store.threadReads, 2);
      expect(_keyed('chatClosedNotice'), findsOneWidget);
      expect(_composer, findsNothing);
    });

    testWidgets('opened from a push with no row: its first read closes it', (WidgetTester tester) async {
      store.one = _thread(kind: 'request', closedAs: ChatThreadModel.readOnly);
      await open(tester);
      await said(tester);
      expect(_in('chatClosedNotice', 'هذه المحادثة مغلقة لأن المشروع أُغلق'), findsOneWidget);
      expect(_composer, findsNothing);
    });

    testWidgets('a cancelled project is read once: the thread is read again, and not the project, which stays cancelled (0390)',
        (WidgetTester tester) async {
      final _Me users = _Me(cancelled: true);
      store.one = _thread(kind: 'request', closedAs: ChatThreadModel.readOnly);
      await open(tester, users: users);
      await said(tester);
      expect(find.text(kProjectCancelledBanner), findsOneWidget, reason: 'CONTROL: the project was read, and is cancelled');
      expect(users.projectReads, <String>[_ad]);
      await pushHeard(tester);
      expect(store.threadReads, 2, reason: 'CONTROL: the thread was read again');
      expect(users.projectReads, <String>[_ad]);
    });

    testWidgets('CONTROL: a project not cancelled is read again with the thread, so a cancel shows while watched',
        (WidgetTester tester) async {
      final _Me users = _Me();
      store.one = _thread(kind: 'request');
      await open(tester, users: users);
      await said(tester);
      expect(users.projectReads, <String>[_ad]);
      await pushHeard(tester);
      expect(users.projectReads, <String>[_ad, _ad]);
    });

    for (final String kind in <String>['', 'sponsoredAd']) {
      final String name = kind.isEmpty ? 'a general chat' : 'a sponsored-ad chat';
      testWidgets('$name is left as it was: read again like any room, and nothing closes', (WidgetTester tester) async {
        store.one = _thread(kind: kind);
        await open(tester, row: _thread(kind: kind));
        await said(tester);
        await pushHeard(tester);
        expect(store.threadReads, 2, reason: 'CONTROL: it was read again');
        expect(_composer, findsOneWidget);
        expect(_keyed('chatClosedLine'), findsNothing);
        expect(_keyed('chatClosedNotice'), findsNothing);
        expect(find.textContaining('مغلقة'), findsNothing);
      });
    }
  });

  group('A SEND REFUSED BECAUSE THE ADVERT CLOSED (0448: 409 advert_closed)', () {
    const ApiException closedNow = ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'advert_closed'});

    testWidgets('closes the room at once, says the message was not sent, and «نسخ الرسالة» copies what was typed',
        (WidgetTester tester) async {
      String? copied;
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (MethodCall call) async {
        if (call.method == 'Clipboard.setData') copied = (call.arguments as Map<dynamic, dynamic>)['text'] as String?;
        return null;
      });
      addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
      await open(tester, row: _thread(), profile: false);
      await said(tester);
      store.refusal = closedNow;
      await send(tester, _draft);
      expect(store.said, contains('J5 $_chat $_draft'), reason: 'CONTROL: the send was made');
      expect(_in('chatClosedNotice', 'هذه المحادثة مغلقة لأن الإعلان أُغلق'), findsOneWidget);
      expect(_composer, findsNothing);
      expect(find.text('لم تُرسل رسالتك: هذه المحادثة مغلقة لأن الإعلان أُغلق'), findsOneWidget);
      await tester.tap(find.text('نسخ الرسالة'));
      await tester.pump();
      expect(copied, _draft);
    });

    testWidgets('the bar goes by itself, and leaves the notice it repeats', (WidgetTester tester) async {
      await open(tester, row: _thread(), profile: false);
      await said(tester);
      store.refusal = closedNow;
      await send(tester, _draft);
      expect(find.text('نسخ الرسالة'), findsOneWidget, reason: 'CONTROL: the bar is up');
      await tester.pump(const Duration(seconds: 7));
      await _frames(tester);
      expect(find.textContaining('لم تُرسل رسالتك'), findsNothing, reason: 'a bar with an action otherwise stays until dismissed');
      expect(_keyed('chatClosedNotice'), findsOneWidget);
    });

    testWidgets('CONTROL: a send that fails for another reason closes nothing, and the words stay in the box', (WidgetTester tester) async {
      await open(tester, row: _thread(), profile: false);
      await said(tester);
      store.refusal = const ApiException(0, 'network');
      await send(tester, _draft);
      expect(_composer, findsOneWidget);
      expect(tester.widget<TextField>(_composer).controller!.text, _draft);
      expect(_keyed('chatClosedNotice'), findsNothing);
      expect(find.textContaining('لم تُرسل رسالتك'), findsNothing);
    });

    testWidgets('the closing is taken once: opened again by a read, the words are back, and a later failure of another kind '
        'closes nothing', (WidgetTester tester) async {
      store.one = _thread();
      await open(tester, row: _thread());
      await said(tester);
      store.refusal = closedNow;
      await send(tester, _draft);
      expect(_composer, findsNothing, reason: 'CONTROL: the refusal closed it');

      await tester.pump(const Duration(seconds: 7));   // the bar goes, and uncovers the box
      await pushHeard(tester);
      expect(_composer, findsOneWidget, reason: 'the server says open: the advert is back on the market');
      expect(tester.widget<TextField>(_composer).controller!.text, _draft, reason: 'what was not sent is still in the box');

      store.refusal = const ApiException(0, 'network');
      await tester.tap(find.byTooltip('إرسال'));
      await _frames(tester);
      expect(_composer, findsOneWidget);
      expect(_keyed('chatClosedNotice'), findsNothing);
    });

    testWidgets('a read of the thread sent before the refusal and answered after it does not open the room again',
        (WidgetTester tester) async {
      store.one = _thread();
      await open(tester, row: _thread());
      await said(tester);
      final Completer<void> slow = Completer<void>();
      store.held = slow;
      await pushHeard(tester);
      expect(store.threadReads, 2, reason: 'CONTROL: the read is out');

      store.refusal = closedNow;
      await send(tester, _draft);
      expect(_composer, findsNothing);

      slow.complete();
      await _frames(tester);
      expect(_composer, findsNothing, reason: 'the read left before the refusal: what it says of the closing is older');
      expect(_keyed('chatClosedNotice'), findsOneWidget);

      store.held = null;
      await pushHeard(tester);
      expect(store.threadReads, 3);
      expect(_composer, findsOneWidget, reason: 'CONTROL: a read sent after the refusal is believed');
    });
  });

  group('THE CUBIT, and the sentence', () {
    test('a send refused with advert_closed: false, the window not ended, and the room takes the closing once', () async {
      store.refusal = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'advert_closed'});
      final ChatCubit chat = ChatCubit(store: store);
      addTearDown(chat.close);
      chat.watchRoom(_chat, myPhone: _me);
      expect(await chat.send(chatId: _chat, senderPhone: _me, recipientPhone: _a, text: _draft), isFalse);
      final ChatRoomState room = chat.state as ChatRoomState;
      expect(<Object?>[room.ended, room.notice, room.error, room.sending], <Object?>[false, null, null, false]);
      expect(chat.takeAdvertClosed('another-chat'), isFalse);
      expect(chat.takeAdvertClosed(_chat), isTrue);
      expect(chat.takeAdvertClosed(_chat), isFalse, reason: 'taken once');

      store.refusal = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'other_gone'});
      expect(await chat.send(chatId: _chat, senderPhone: _me, recipientPhone: _a, text: _draft), isFalse);
      expect(chat.takeAdvertClosed(_chat), isFalse, reason: 'another conflict is not a closing');
    });

    test('apiMessage says advert_closed in its own words', () {
      final String said = apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'advert_closed'}));
      expect(said, 'أُغلقت هذه المحادثة، ولا يمكن إرسال رسائل فيها');
      expect(said, isNot(kApiGenericMessage));
    });
  });

  // offrw walkfix N7 (the walk of 7 Dec 2026): one hire chat was titled «عميل تجريبي» from its notice and «عميل» from «فتح المحادثة»,
  // which passed the project page's first name. The room is titled by its own read of the thread, so every door says the same.
  group('THE TITLE is the thread\'s own name for the other party', () {
    Finder header(String name) => find.descendant(of: _keyed('chatHeaderProfile'), matching: find.text(name));

    testWidgets('opened with a first name, the room says the name its thread read gives, once the read lands', (WidgetTester tester) async {
      store.one = _thread(name: 'سلطان العتيبي');
      await open(tester, otherName: 'سلطان');
      expect(store.threadReads, greaterThan(0), reason: 'CONTROL: the thread was read');
      expect(header('سلطان العتيبي'), findsOneWidget);
      expect(header('سلطان'), findsNothing);
    });

    testWidgets('the list\'s row names them at once, before any read lands', (WidgetTester tester) async {
      store
        ..one = _thread(name: 'سلطان العتيبي')
        ..held = Completer<void>();
      await open(tester, row: _thread(name: 'سلطان العتيبي'), otherName: 'سلطان');
      expect(header('سلطان العتيبي'), findsOneWidget);
      store.held!.complete();
      await _frames(tester);
    });

    testWidgets('a thread that names nobody («أحد المستخدمين», the server sent no name) keeps the name the room was opened with', (WidgetTester tester) async {
      store.one = _thread(name: ChatApi.someone);
      await open(tester, otherName: 'سلطان');
      expect(store.threadReads, greaterThan(0), reason: 'CONTROL: the thread was read');
      expect(header('سلطان'), findsOneWidget);
      expect(header(ChatApi.someone), findsNothing);
    });

    testWidgets('a thread that lists no other party never titles the room with the caller\'s own name', (WidgetTester tester) async {
      store.one = ChatThreadModel(
        id: _chat,
        participants: const <String>[_me],
        participantNames: const <String, String>{_me: 'اسمي أنا'},
        lastMessageText: '',
        lastMessageAt: DateTime.utc(2026, 11, 13, 10),
        lastMessageSender: '',
        unread: const <String, int>{_me: 0},
        projectSummary: '',
      );
      await open(tester, otherName: 'سلطان');
      expect(store.threadReads, greaterThan(0), reason: 'CONTROL: the thread was read');
      expect(header('سلطان'), findsOneWidget);
      expect(header('اسمي أنا'), findsNothing);
    });

    testWidgets('CONTROL: an account that is gone is «حساب غير موجود», whatever name either side gives', (WidgetTester tester) async {
      store.one = _thread(gone: true);
      await open(tester, otherName: 'سلطان');
      expect(header(ChatApi.gone), findsOneWidget);
    });
  });
}
