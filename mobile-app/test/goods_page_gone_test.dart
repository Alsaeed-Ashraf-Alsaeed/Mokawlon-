// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A GOOD THAT WENT WHILE ITS PAGE WAS OPEN (goods polish P1; pathwalk's walk, 9 Dec 2026: the supplier's page of a wish they had just
// met, read again after their «yes», still drew the open post with «مراسلة», a button whose door answers that good with a 404, as it
// does a sold sale or a paused good). The read again tells three answers apart (ListingsCubit.readWholeAgain): FOUND, drawn; GONE,
// every door asked answering 404, which takes «مراسلة» away from a good the page drew as live and says in its place the property
// page's sentence for its advert gone the same way (kPropertyGoneLine, one for both ad pages, agreed with pathwalk 9 Dec); FAILED, a
// read that could not be made, which keeps everything drawn. A tap on «مراسلة» that meets the server's 404 does what a gone read does,
// as on the property page. The owner's own good is read through the owner's door, which answers it in every state, so it is never
// gone to its owner; the review queue's bar stays whatever the doors say; a good the page drew as not live is not news.
import 'dart:io' show SocketException;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/property_page.dart' show kPropertyGoneLine;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053', _stranger = '+966552160051';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';

const Key _goneBar = ValueKey<String>('listing-gone-bar');
final Finder _contact = find.text('مراسلة');

const ApiException _broken = ApiException(500, 'internal');
const ApiException _noSession = ApiException(401, 'unauthenticated');

Listing _good({String owner = _stranger, String title = 'حديد تسليح للبيع', bool card = false, String deal = 'available', bool active = true}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': card ? '' : owner, 'ownerName': 'مورد', 'contactPhone': '', 'title': title, 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'dealStatus': deal,
      'isActive': active,
    }, id: _id, isCard: card);

/// A door's scripted answer: a [Listing] (found), null (its 404), or anything else, thrown (a read that could not be made).
Future<Listing?> _answer(Object? a) async {
  if (a == null || a is Listing) return a as Listing?;
  throw a;
}

// ------------------------------------------------------------------------------------------------- the cubit's read

/// The two stores behind the cubit's two doors, scripted, every call recorded in order.
class _Stores implements ListingsReads, ListingsOwnerReads, ListingsWrites {
  Object? mine, public;
  final List<String> asked = <String>[];

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) {
    asked.add('mine');
    return _answer(mine);
  }

  @override
  Future<Listing?> fetchOne(String id) {
    asked.add('public');
    return _answer(public);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// What one read again answered, in words a test can compare: «found: <title>», «gone» or «failed».
Future<String> _readAgain(_Stores stores, {required bool mineFirst}) async {
  final ListingsCubit cubit = ListingsCubit(listingsReads: stores, listingsWrites: stores, listingsOwner: stores)..phone = _viewer;
  addTearDown(cubit.close);
  final ListingReread read = await cubit.readWholeAgain(_id, mineFirst: mineFirst);
  final Listing? found = read.listing;
  if (found != null) return 'found: ${found.title}';
  return read.gone ? 'gone' : 'failed';
}

// ------------------------------------------------------------------------------------------------- the page

/// The page's two doors, scripted as [_Stores] are, and the server's word on whose the good is.
class _Doors extends ListingsCubit {
  _Doors({this.publicDoor, this.serverSaysMine = false});
  Object? ownDoor, publicDoor;
  final bool serverSaysMine;
  final List<String> reads = <String>[];

  @override
  Future<Listing?> mineDetailOrThrow(String id) {
    reads.add('mine');
    return _answer(ownDoor);
  }

  @override
  Future<Listing?> loadByIdOrThrow(String id) {
    reads.add('public');
    return _answer(publicDoor);
  }

  @override
  Future<bool> ownsOnServer(String id) async => serverSaysMine;

  @override
  Future<void> registerListingView(Listing listing) async {}
}

/// The chat behind «مراسلة»: it can open a conversation with anyone, and a tap is answered with [refusal], thrown (every arm here
/// refuses: a room that opened is the chat suites' business); each party asked is recorded.
class _Chat implements ChatStore {
  Object refusal = const ApiException(404, 'not_found');
  final List<ChatParty> asked = <ChatParty>[];

  @override
  bool canOpen(ChatParty other) => true;

  @override
  Future<ChatOpened> open({
    required String myPhone,
    required String myName,
    required ChatParty other,
    String projectSummary = '',
    String requestId = '',
  }) async {
    asked.add(other);
    throw refusal;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The page, signed in as [_viewer], over [doors]; the chat behind «مراسلة» is [store] when one is handed in.
Future<void> _pump(WidgetTester tester, _Doors doors, ListingPage page, {_Chat? store}) async {
  isGuestUser = false;
  userPhone = _viewer;
  doors.phone = _viewer;
  final ChatCubit chat = ChatCubit(store: store ?? _Chat());
  final UsersCubit users = UsersCubit();
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(doors.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
          BlocProvider<UsersCubit>.value(value: users),
          BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
          BlocProvider<ListingsCubit>.value(value: doors),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
  await _frames(tester);
}

/// A push heard while the page is on screen: the page reads the good again (the owner, 12 Nov 2026).
Future<void> _pushHeard(WidgetTester tester) async {
  ShownPageNudge.pushHeard();
  await _frames(tester);
}

/// What the bar under the good offers: «مراسلة», the gone line, or nothing.
String _bar() {
  final bool contact = _contact.evaluate().isNotEmpty, gone = find.byKey(_goneBar).evaluate().isNotEmpty;
  if (contact && gone) return 'both';
  return contact ? 'مراسلة' : (gone ? 'gone' : 'none');
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    ModeratorSession.instance.forget();
  });

  group('THE READ AGAIN (ListingsCubit.readWholeAgain): found, gone or failed, never one for another', () {
    test('the reader\'s own door first: what it answers is the answer, and the public door is not asked', () async {
      final _Stores s = _Stores()..mine = _good(owner: _viewer, title: 'سلعتي', active: false);
      expect(await _readAgain(s, mineFirst: true), 'found: سلعتي');
      expect(s.asked, <String>['mine']);
    });

    test('its 404 asks the public door: found there, or GONE when that door answers 404 too', () async {
      final _Stores found = _Stores()..public = _good();
      expect(await _readAgain(found, mineFirst: true), 'found: حديد تسليح للبيع');
      final _Stores gone = _Stores();
      expect(await _readAgain(gone, mineFirst: true), 'gone');
      expect(<List<String>>[found.asked, gone.asked], <List<String>>[<String>['mine', 'public'], <String>['mine', 'public']]);
    });

    test('a reader with no session (the owner\'s door\'s 401) has no door of their own: the public door decides, gone included', () async {
      expect(await _readAgain(_Stores()..mine = _noSession, mineFirst: true), 'gone');
      expect(await _readAgain(_Stores()..mine = _noSession..public = _good(), mineFirst: true), 'found: حديد تسليح للبيع');
    });

    test('an owner\'s door that FAILED may have been about to answer: a public 404 after it is «failed», never «gone»', () async {
      expect(await _readAgain(_Stores()..mine = _broken, mineFirst: true), 'failed');
      expect(await _readAgain(_Stores()..mine = const SocketException('no network'), mineFirst: true), 'failed');
      expect(await _readAgain(_Stores()..mine = _broken..public = _good(), mineFirst: true), 'found: حديد تسليح للبيع',
          reason: 'what the public door answers is still drawn');
    });

    test('a public door that fails is «failed», whatever the owner\'s door said', () async {
      expect(await _readAgain(_Stores()..public = _broken, mineFirst: true), 'failed');
      expect(await _readAgain(_Stores()..public = const SocketException('no network'), mineFirst: false), 'failed');
    });

    test('a stranger\'s card asks the public door alone: its 404 is GONE', () async {
      final _Stores s = _Stores()..mine = _good(title: 'لا يُسأل');
      expect(await _readAgain(s, mineFirst: false), 'gone');
      expect(s.asked, <String>['public'], reason: 'no second request for a stranger\'s good');
      expect(await _readAgain(_Stores()..public = _good(), mineFirst: false), 'found: حديد تسليح للبيع');
    });

    test('the old reads keep their word for every other caller: null for a 404 and null for a read that could not be made', () async {
      final _Stores s = _Stores()
        ..mine = _broken
        ..public = _broken;
      final ListingsCubit cubit = ListingsCubit(listingsReads: s, listingsWrites: s, listingsOwner: s)..phone = _viewer;
      addTearDown(cubit.close);
      expect(<Listing?>[await cubit.mineDetail(_id), await cubit.loadById(_id)], <Listing?>[null, null], reason: 'failed: null, as before');
      s
        ..mine = null
        ..public = null;
      expect(<Listing?>[await cubit.mineDetail(_id), await cubit.loadById(_id)], <Listing?>[null, null], reason: '404: null');
      s.public = _good();
      expect((await cubit.loadById(_id))?.title, 'حديد تسليح للبيع');
      expect(s.asked, <String>['mine', 'public', 'mine', 'public', 'public'], reason: 'through the same doors');
    });
  });

  group('THE PAGE, read again: a good that went is said as gone where «مراسلة» stood', () {
    testWidgets('a stranger\'s good drawn live, every door answering 404: «مراسلة» gives way to «لم يعد هذا العنصر متاحًا», the good stays drawn',
        (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, ListingPage(listing: _good()));
      expect(<Object>[_bar(), doors.reads], <Object>['مراسلة', <String>[]], reason: 'CONTROL: handed in whole, drawn with «مراسلة», no read');
      await _pushHeard(tester);
      expect(doors.reads, <String>['mine', 'public'], reason: 'handed in whole: the reader\'s own door first, then the public one');
      expect(_bar(), 'gone');
      expect(find.descendant(of: find.byKey(_goneBar), matching: find.text(kPropertyGoneLine)), findsOneWidget);
      expect(find.text('حديد تسليح للبيع'), findsWidgets, reason: 'what was drawn stays drawn; only the bar changed');
    });

    testWidgets('a read that could not be made KEEPS «مراسلة»: the public door broken, or the owner\'s door broken before a public 404',
        (WidgetTester tester) async {
      final _Doors doors = _Doors(publicDoor: const SocketException('no network'));
      await _pump(tester, doors, ListingPage(listing: _good()));
      await _pushHeard(tester);
      expect(<Object>[doors.reads, _bar()], <Object>[<String>['mine', 'public'], 'مراسلة'], reason: 'the read was made, and said nothing');
      doors
        ..ownDoor = _broken
        ..publicDoor = null;
      await _pushHeard(tester);
      expect(<Object>[doors.reads.length, _bar()], <Object>[4, 'مراسلة']);
    });

    testWidgets('gone, then answered again (the seller resumed it): «مراسلة» comes back, with the good the door answered',
        (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, ListingPage(listing: _good()));
      await _pushHeard(tester);
      expect(_bar(), 'gone', reason: 'CONTROL');
      doors.publicDoor = _good(title: 'حديد تسليح للبيع من جديد');
      await _pushHeard(tester);
      expect(_bar(), 'مراسلة');
      expect(find.text('حديد تسليح للبيع من جديد'), findsWidgets);
    });

    testWidgets('a board\'s card whose opening read answers 404: the card stays drawn, and the gone line stands in the bar at once',
        (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, ListingPage(listing: _good(card: true)));
      expect(<Object>[doors.reads, _bar()], <Object>[<String>['public'], 'gone']);
      expect(find.text('حديد تسليح للبيع'), findsWidgets);
    });

    testWidgets('THE OWNER\'S OWN GOOD is never said as gone to its owner: drawn live with every door 404, still no bar (none on one\'s '
        'own good); their door answering it paused draws it paused', (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, ListingPage(listing: _good(owner: _viewer)));
      expect(_bar(), 'none', reason: 'CONTROL: no «مراسلة» on one\'s own good');
      await _pushHeard(tester);
      expect(<Object>[doors.reads, _bar()], <Object>[<String>['mine', 'public'], 'none'],
          reason: 'drawn live and every door said 404 (gone, by the read): its owner is shown no gone line');
      doors.ownDoor = _good(owner: _viewer, title: 'سلعتي موقوفة', active: false);
      await _pushHeard(tester);
      expect(<Object>[doors.reads.length, _bar()], <Object>[3, 'none'], reason: 'their door answered: the public one is not asked');
      expect(find.text('سلعتي موقوفة'), findsWidgets, reason: 'the owner\'s door answered it paused: drawn as it is now');
    });

    testWidgets('the owner\'s own good from the board (the row names no owner, the server says theirs): read again through THEIR door',
        (WidgetTester tester) async {
      final _Doors doors = _Doors(publicDoor: _good(), serverSaysMine: true);
      await _pump(tester, doors, ListingPage(listing: _good(card: true)));
      expect(doors.reads, <String>['public'], reason: 'CONTROL: the opening read, before the server\'s word');
      doors
        ..ownDoor = _good(owner: _viewer, title: 'سلعتي موقوفة', active: false)
        ..publicDoor = null;
      await _pushHeard(tester);
      expect(doors.reads, <String>['public', 'mine'], reason: 'theirs by the server\'s word: their own door, which answers it paused');
      expect(<Object>[find.text('سلعتي موقوفة').evaluate().isNotEmpty, _bar()], <Object>[true, 'none']);
    });

    testWidgets('the review queue\'s bar stays whatever the doors say', (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, ListingPage(listing: _good(), reviewBar: const Text('شريط المراجعة')));
      await _pushHeard(tester);
      expect(doors.reads, <String>['mine', 'public'], reason: 'CONTROL: the read was made and answered 404');
      expect(<Object>[find.text('شريط المراجعة').evaluate().length, _bar()], <Object>[1, 'none']);
    });

    testWidgets('a good the page drew as NOT live (sold) is not news: a 404 leaves its bar as it was', (WidgetTester tester) async {
      final _Doors doors = _Doors();
      await _pump(tester, doors, ListingPage(listing: _good(deal: 'sold')));
      final String before = _bar();
      await _pushHeard(tester);
      expect(doors.reads, <String>['mine', 'public'], reason: 'CONTROL: the read was made and answered 404');
      expect(<String>[before, _bar()], <String>['مراسلة', 'مراسلة']);
    });
  });

  group('THE TAP on «مراسلة» that meets the server\'s 404 (as the property page, a83386285)', () {
    setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
    tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

    Future<void> tap(WidgetTester tester) async {
      await tester.tap(_contact);
      await _frames(tester);
    }

    testWidgets('on a good drawn live: no room, the line in the bar and in the toast, and the bar stops offering the tap',
        (WidgetTester tester) async {
      final _Chat store = _Chat();
      await _pump(tester, _Doors(), ListingPage(listing: _good()), store: store);
      await tap(tester);
      expect(store.asked.map((ChatParty p) => p.listingId), <String>[_id], reason: 'CONTROL: the room was asked for, by the good');
      expect(_bar(), 'gone');
      expect(find.text(kPropertyGoneLine), findsNWidgets(2), reason: 'the bar and the toast: the same sentence');
      await tester.pump(const Duration(seconds: 6)); // the toast leaves
    });

    testWidgets('any other refusal keeps «مراسلة» and says its own words: a failure is not a close', (WidgetTester tester) async {
      final _Chat store = _Chat()..refusal = const ApiException(500, 'internal');
      await _pump(tester, _Doors(), ListingPage(listing: _good()), store: store);
      await tap(tester);
      expect(<Object>[store.asked.length, _bar()], <Object>[1, 'مراسلة']);
      expect(find.text(ChatCubit.openFailure(store.refusal)), findsOneWidget);
      expect(find.text(kPropertyGoneLine), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('a good drawn as NOT live opens by its party, not by the good: its 404 keeps the bar and its own words',
        (WidgetTester tester) async {
      final _Chat store = _Chat();
      await _pump(tester, _Doors(), ListingPage(listing: _good(deal: 'sold')), store: store);
      await tap(tester);
      expect(store.asked.map((ChatParty p) => p.listingId), <String>[''], reason: 'CONTROL: asked, by the party alone');
      expect(_bar(), 'مراسلة');
      expect(find.text(ChatCubit.openFailure(store.refusal)), findsOneWidget);
      expect(find.text(kPropertyGoneLine), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });
  });
}
