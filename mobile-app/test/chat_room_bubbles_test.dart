// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CHAT ROOM'S MESSAGES (owner, 12 Nov 2026, first-hand: «the chat messages should be reversed as of Arabic ? and put the avatar image
// beside each message»). What the signed-in person writes starts from the RIGHT of the Arabic screen and what the other party writes ends on
// the LEFT (it was the other way round); both are chosen by the app's direction, never by a side of the glass. Every message has its sender's
// picture beside it, at the screen's edge and at the bubble's foot: the other party's from the thread the room reads (the API's
// `otherImageUrl`, no read of its own), the signed-in person's from their profile; someone with no picture shows the first letter of their name.
// The clipped corner of a bubble is the one beside that picture.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053', _other = '+966552160050';
const String _chat = '966552160050_966552160053';
const String _myPicture = 'https://files.invalid/me.jpg';
const String _theirPicture = 'https://files.invalid/them.jpg';

/// The room's store: the messages it is told, and the thread it is asked for.
class _Store implements ChatStore {
  final StreamController<List<ChatMessageModel>> live = StreamController<List<ChatMessageModel>>.broadcast();

  /// What the room's read of the thread answers.
  ChatThreadModel? answer;
  bool failing = false;
  int reads = 0;

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => live.stream;

  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    reads++;
    if (failing) throw StateError('no thread');
    return answer;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Deals implements DealStore {
  @override
  Future<ThreadDeal> threadDeal(String chatId) async => const ThreadDeal();

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The signed-in account, already loaded.
class _Me extends UsersCubit {
  _Me({String name = 'مقاول', String imageUrl = ''}) : super() {
    currentUserModel = UserModel(
      name: name, location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: _me, stars: '0',
      wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: imageUrl, hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[], nafathVerified: true,
    );
  }
}

ChatThreadModel _thread({Map<String, String> images = const <String, String>{}}) => ChatThreadModel(
      id: _chat,
      participants: <String>[_me, _other],
      participantNames: const <String, String>{_other: 'سلطان'},
      lastMessageText: '',
      lastMessageAt: DateTime.utc(2026, 11, 10),
      lastMessageSender: '',
      unread: const <String, int>{},
      participantImages: images,
    );

ChatMessageModel _msg(String id, {required bool mine, String image = ''}) => ChatMessageModel(
      id: id,
      senderPhone: mine ? _me : _other,
      text: image.isEmpty ? 'رسالة $id' : '',
      sentAt: DateTime.utc(2026, 11, 10, 12),
      imageUrl: image,
    );

Finder _bubble(String id) => find.byKey(ValueKey<String>('chatBubble-$id'));
Finder _avatar(String id) => find.byKey(ValueKey<String>('chatAvatar-$id'));
final Finder _header = find.byKey(const ValueKey<String>('chatHeaderAvatar'));

/// A room's first page shimmers while it loads and the read of the thread is a future: a few frames, not pumpAndSettle.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 60));
  }
}

void main() {
  late _Store store;
  late DealCubit deals;

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    store = _Store()..answer = _thread();
    deals = DealCubit(_Deals(), _chat);
  });
  tearDown(() async {
    if (!deals.isClosed) await deals.close();
    await store.live.close();
  });

  /// Opens the room over [direction] and hands it [messages], newest first (the order the store hands them in).
  Future<void> open(
    WidgetTester tester,
    List<ChatMessageModel> messages, {
    TextDirection direction = TextDirection.rtl,
    UsersCubit? users,
  }) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final ChatCubit chat = ChatCubit(store: store);
    addTearDown(chat.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<ChatCubit>.value(value: chat),
          if (users != null) BlocProvider<UsersCubit>.value(value: users),
        ],
        child: MaterialApp(
          home: Directionality(
            textDirection: direction,
            child: ChatRoomPage(chatId: _chat, myPhone: _me, otherPhone: _other, otherName: 'سلطان', deals: deals),
          ),
        ),
      ),
    ));
    await _frames(tester);
    store.live.add(messages);
    await _frames(tester);
  }

  double screenWidth(WidgetTester tester) => tester.view.physicalSize.width / tester.view.devicePixelRatio;

  RemoteImage pictureIn(WidgetTester tester, Finder avatar) =>
      tester.widget<RemoteImage>(find.descendant(of: avatar, matching: find.byType(RemoteImage)));

  testWidgets('REVERSED FOR ARABIC: what the signed-in person writes starts from the RIGHT, what the other writes ends on the LEFT',
      (WidgetTester tester) async {
    await open(tester, <ChatMessageModel>[_msg('m2', mine: true), _msg('m1', mine: false)], users: _Me());
    expect(_bubble('m1'), findsOneWidget);
    expect(_bubble('m2'), findsOneWidget);
    final double middle = screenWidth(tester) / 2;
    expect(tester.getCenter(_bubble('m2')).dx, greaterThan(middle), reason: 'mine: the right of an Arabic screen');
    expect(tester.getCenter(_bubble('m1')).dx, lessThan(middle), reason: 'theirs: the left');
  });

  testWidgets('THE SIDE IS THE APP\'S DIRECTION, NOT A SIDE OF THE GLASS: under left-to-right the same rule puts mine on the left',
      (WidgetTester tester) async {
    await open(tester, <ChatMessageModel>[_msg('m2', mine: true), _msg('m1', mine: false)], direction: TextDirection.ltr, users: _Me());
    final double middle = screenWidth(tester) / 2;
    expect(tester.getCenter(_bubble('m2')).dx, lessThan(middle));
    expect(tester.getCenter(_bubble('m1')).dx, greaterThan(middle));
    // The picture is still at the screen's edge, beside the bubble.
    expect(tester.getRect(_avatar('m2')).right, lessThanOrEqualTo(tester.getRect(_bubble('m2')).left));
    expect(tester.getRect(_avatar('m1')).left, greaterThanOrEqualTo(tester.getRect(_bubble('m1')).right));
  });

  testWidgets('EVERY MESSAGE HAS ITS SENDER\'S PICTURE BESIDE IT: at the screen\'s edge, at the bubble\'s foot, mine on the right, theirs on the left',
      (WidgetTester tester) async {
    await open(
      tester,
      <ChatMessageModel>[_msg('m3', mine: false), _msg('m2', mine: true), _msg('m1', mine: false)],
      users: _Me(),
    );
    final double width = screenWidth(tester);
    for (final String id in <String>['m1', 'm2', 'm3']) {
      expect(_avatar(id), findsOneWidget, reason: 'one picture for message $id, whoever sent it');
      final Rect bubble = tester.getRect(_bubble(id));
      final Rect avatar = tester.getRect(_avatar(id));
      expect(avatar.overlaps(bubble), isFalse, reason: 'beside the bubble, never over it');
      expect(avatar.width, avatar.height, reason: 'a circle');
      expect(avatar.width, greaterThan(20));
      expect((avatar.bottom - bubble.bottom).abs(), lessThan(0.5), reason: 'at the bubble\'s foot, where its clipped corner points');
      if (id == 'm2') {
        expect(avatar.left, greaterThanOrEqualTo(bubble.right), reason: 'mine: the picture is right of the bubble');
        expect(width - avatar.right, lessThan(20), reason: 'at the right edge of the screen');
      } else {
        expect(avatar.right, lessThanOrEqualTo(bubble.left), reason: 'theirs: the picture is left of the bubble');
        expect(avatar.left, lessThan(20), reason: 'at the left edge of the screen');
      }
      final double gap = id == 'm2' ? avatar.left - bubble.right : bubble.left - avatar.right;
      expect(gap, inInclusiveRange(2, 12), reason: 'a little room between the picture and its bubble');
    }
    // The room between two messages is the row's now (it was the bubble's margin): the newest is at the bottom.
    expect(tester.getRect(_bubble('m2')).top - tester.getRect(_bubble('m1')).bottom, greaterThan(6));
    expect(tester.getRect(_bubble('m3')).top - tester.getRect(_bubble('m2')).bottom, greaterThan(6));
  });

  test('A THREAD THAT NAMES NO PICTURE ANSWERS «»; the other party\'s is the one asked for, never the caller\'s own', () {
    expect(_thread().otherImageUrl(_me), '');
    expect(_thread(images: const <String, String>{_other: _theirPicture}).otherImageUrl(_me), _theirPicture);
    expect(_thread(images: const <String, String>{_me: _myPicture}).otherImageUrl(_me), '');
  });

  testWidgets('A PHOTO MESSAGE HAS ITS SENDER\'S PICTURE TOO', (WidgetTester tester) async {
    await open(
      tester,
      <ChatMessageModel>[_msg('m2', mine: true, image: 'https://files.invalid/chat/2.jpg'), _msg('m1', mine: false, image: 'https://files.invalid/chat/1.jpg')],
      users: _Me(),
    );
    for (final String id in <String>['m1', 'm2']) {
      expect(_bubble(id), findsOneWidget);
      expect(_avatar(id), findsOneWidget);
      expect(tester.getRect(_avatar(id)).overlaps(tester.getRect(_bubble(id))), isFalse);
    }
  });

  testWidgets('THE OTHER PARTY\'S PICTURE IS THE THREAD\'S, THE PERSON\'S OWN IS THEIR PROFILE\'S, THE HEADER SHOWS THE OTHER\'S',
      (WidgetTester tester) async {
    store.answer = _thread(images: const <String, String>{_other: _theirPicture});
    await open(
      tester,
      <ChatMessageModel>[_msg('m3', mine: false), _msg('m2', mine: true), _msg('m1', mine: false)],
      users: _Me(imageUrl: _myPicture),
    );
    expect(store.reads, 1, reason: 'the room\'s one read of the thread names the picture; it makes no read of its own');
    expect(pictureIn(tester, _avatar('m1')).url, _theirPicture);
    expect(pictureIn(tester, _avatar('m3')).url, _theirPicture);
    expect(pictureIn(tester, _avatar('m2')).url, _myPicture);
    expect(pictureIn(tester, _header).url, _theirPicture);
    expect(find.descendant(of: _avatar('m2'), matching: find.byType(ClipOval)), findsOneWidget, reason: 'a circle, not a square');
  });

  testWidgets('SOMEONE WITH NO PICTURE SHOWS THE FIRST LETTER OF THEIR NAME', (WidgetTester tester) async {
    await open(tester, <ChatMessageModel>[_msg('m2', mine: true), _msg('m1', mine: false)], users: _Me(name: 'مقاول'));
    expect(find.descendant(of: _avatar('m1'), matching: find.text('س')), findsOneWidget, reason: 'theirs: the room is named «سلطان»');
    expect(find.descendant(of: _avatar('m2'), matching: find.text('م')), findsOneWidget, reason: 'mine: the account is named «مقاول»');
    expect(find.descendant(of: _header, matching: find.text('س')), findsOneWidget);
    expect(find.descendant(of: _avatar('m1'), matching: find.byType(RemoteImage)), findsNothing);
    expect(find.descendant(of: _avatar('m2'), matching: find.byType(RemoteImage)), findsNothing);
  });

  testWidgets('A ROOM WITH NO PROFILE ABOVE IT READS NOTHING (as it never did) AND STILL DRAWS EVERY MESSAGE WITH ITS PICTURE', (WidgetTester tester) async {
    store.answer = _thread(images: const <String, String>{_other: _theirPicture});
    await open(tester, <ChatMessageModel>[_msg('m2', mine: true), _msg('m1', mine: false)]);
    expect(store.reads, 0, reason: 'the thread is read for a signed-in account only: the tests that count what a room reads stay as they were');
    expect(tester.takeException(), isNull);
    expect(find.descendant(of: _avatar('m1'), matching: find.text('س')), findsOneWidget, reason: 'theirs: the initial of the name the room was handed');
    expect(find.descendant(of: _avatar('m1'), matching: find.byType(RemoteImage)), findsNothing, reason: 'the picture comes from the read, and there was none');
    expect(find.descendant(of: _avatar('m2'), matching: find.byIcon(Icons.person)), findsOneWidget, reason: 'mine: a person glyph, nothing is known of the account');
  });

  testWidgets('A THREAD THE ROOM CANNOT READ LEAVES THE INITIALS AND BREAKS NOTHING', (WidgetTester tester) async {
    store.failing = true;
    await open(tester, <ChatMessageModel>[_msg('m2', mine: true), _msg('m1', mine: false)], users: _Me(name: 'مقاول'));
    expect(store.reads, 1);
    expect(tester.takeException(), isNull);
    expect(find.descendant(of: _avatar('m1'), matching: find.text('س')), findsOneWidget);
    expect(find.descendant(of: _avatar('m2'), matching: find.text('م')), findsOneWidget);
  });

  testWidgets('THE CLIPPED CORNER OF A BUBBLE IS THE ONE BESIDE ITS SENDER\'S PICTURE', (WidgetTester tester) async {
    await open(tester, <ChatMessageModel>[_msg('m2', mine: true), _msg('m1', mine: false)], users: _Me());
    BorderRadiusDirectional corners(String id) =>
        ((tester.widget<Container>(_bubble(id)).decoration! as BoxDecoration).borderRadius! as BorderRadiusDirectional);
    final BorderRadiusDirectional mine = corners('m2');
    expect(mine.bottomStart.x, lessThan(mine.bottomEnd.x), reason: 'mine starts from the right: its small corner is the START one');
    expect(mine.bottomStart.x, lessThan(mine.topStart.x));
    final BorderRadiusDirectional theirs = corners('m1');
    expect(theirs.bottomEnd.x, lessThan(theirs.bottomStart.x), reason: 'theirs ends on the left: the END one');
    expect(theirs.bottomEnd.x, lessThan(theirs.topEnd.x));
  });
}
