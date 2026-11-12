// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT BECAME OF A CLOSED PROPERTY, to its owner (0424; owner, 12 Nov 2026: «add the name of the one who took it … then to check
// the messages press here, then redirect the user to that messages page», and «show the rating of that property … the client rated
// you with … based on this property»): how GET /me/properties' `taker` and `rating` are read, what the box says, where its link goes,
// and that «عقاراتي» and the ad's page opened from it both draw it, to the owner only.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/places_api.dart' show PlaceNames;
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/widgets/properties/deal_outcome.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';
const String _thread = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3c316';
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

const Map<String, Object> _takerWire = <String, Object>{'name': 'السيد', 'threadId': _thread};
const Map<String, Object> _ratingWire = <String, Object>{
  'rate': 4.5, 'body': 'تعامل راقٍ وصادق', 'raterName': 'السيد', 'writtenAt': '2026-11-12T12:54:46.356Z',
};

/// A card of «عقاراتي» as the API serves it, read the way the app reads it.
Property _mine({
  String id = 'p1',
  String deal = 'closed',
  String offer = 'sale',
  Object? taker = _takerWire,
  Object? rating = _ratingWire,
}) =>
    Property.fromJson(
      propertyJsonFromMine(<String, dynamic>{
        'id': id, 'slug': 's-$id', 'title': 'فيلا $id', 'propertyType': 'apartment', 'offerType': offer, 'offerGroup': offer == 'sale' ? 'sale' : 'rent',
        'price': 900000, 'status': 'approved', 'reviewNote': '', 'dealStatus': deal, 'isActive': true, 'ownerVisible': true,
        'adLicenseNumber': '7200012345', 'adLicenseExpiry': '2999-01-01', 'licenceLapsed': false, 'coverImage': null, 'photos': 3,
        'views': 4, 'postedAt': '2026-11-01T10:00:00.000Z', 'expiresAt': _future, 'takenDown': false, 'taker': taker, 'rating': rating,
      }, PlaceNames.fromJson(const <String, dynamic>{}), phone: _seller),
      id: id,
      isCard: true,
    );

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _seller, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The ad's page holds a chat cubit for «مراسلة»; nothing here talks.
class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner implements PropertiesOwnerReads {
  _Owner(this.mine);
  final List<Property> mine;
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit}) async =>
      PropertiesPage(properties: <Property>[...mine], cursor: null, exhausted: true);
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

/// The cubit the pages read: the owner's list, and no similar ads and no advert read whole (a closed ad is not on the board).
class _Properties extends PropertiesCubit {
  _Properties(List<Property> mine) : super(propertiesWrites: _Writes(), propertiesOwner: _Owner(mine));
  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<Property?> loadById(String id) async => null;
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

Future<void> _pump(WidgetTester tester, Widget page, List<Property> mine, {double width = 400, double textScale = 1}) async {
  userPhone = _seller;
  isGuestUser = false;
  final PropertiesCubit properties = _Properties(mine);
  final UsersCubit users = UsersCubit();
  final ChatCubit chat = ChatCubit(store: _Chat());
  properties.bind(_seller);
  addTearDown(chat.close);
  addTearDown(properties.close);
  addTearDown(users.close);
  tester.view.physicalSize = Size(width * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext context, Widget? child) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: child!,
      ),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: page,
        ),
      ),
    ),
  ));
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _box(WidgetTester tester, Property p, {void Function(BuildContext, String)? openChat}) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: DealOutcome(property: p, openChat: openChat)),
      ),
    ),
  ));
}

final Finder _outcome = find.byKey(const ValueKey<String>('dealOutcome'));
final Finder _chat = find.byKey(const ValueKey<String>('dealOutcomeChat'));
final Finder _rating = find.byKey(const ValueKey<String>('dealOutcomeRating'));

String _takerLine(WidgetTester tester) =>
    tester.widget<Text>(find.byKey(const ValueKey<String>('dealOutcomeTaker'))).textSpan!.toPlainText();

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('read from GET /me/properties', () {
    test('a taker and a rating, by value; neither is written back', () {
      final Property p = _mine();
      expect(p.taker?.name, 'السيد');
      expect(p.taker?.threadId, _thread);
      expect(<Object?>[p.dealRating?.rate, p.dealRating?.body, p.dealRating?.raterName], <Object?>[4.5, 'تعامل راقٍ وصادق', 'السيد']);
      expect(p.toJson().keys, isNot(contains('taker')));
      expect(p.toJson().keys, isNot(contains('dealRating')));
      expect(showsDealOutcome(p), isTrue);
    });

    test('null, absent, or malformed: nothing to draw, never a line that opens nothing', () {
      expect(_mine(taker: null, rating: null).taker, isNull);
      expect(showsDealOutcome(_mine(taker: null, rating: null)), isFalse);
      final Property absent = Property.fromJson(propertyJsonFromMine(<String, dynamic>{'id': 'x', 'title': 'x'}, PlaceNames.fromJson(const <String, dynamic>{}), phone: _seller), id: 'x');
      expect(<Object?>[absent.taker, absent.dealRating], <Object?>[null, null], reason: 'a server from before 0424 sends neither');
      expect(_mine(taker: <String, Object>{'name': 'السيد', 'threadId': ''}).taker, isNull, reason: 'no thread, no line');
      expect(_mine(taker: 'السيد').taker, isNull);
      expect(_mine(rating: <String, Object>{'rate': 0, 'body': ''}).dealRating, isNull, reason: 'no rate the server writes');
      expect(_mine(rating: <String, Object>{'rate': 'x'}).dealRating, isNull);
      expect(_mine(rating: <String, Object>{'rate': 6}).dealRating, isNull);
    });

    test('a blank name is the server\'s generic one', () {
      expect(_mine(taker: <String, Object>{'name': '  ', 'threadId': _thread}).taker?.name, kNoPersonName);
      expect(_mine(rating: <String, Object>{'rate': 3, 'body': '', 'raterName': ''}).dealRating?.raterName, kNoPersonName);
    });
  });

  group('the box', () {
    testWidgets('a sale: «تم البيع إلى» the taker, the link, then the rating with its stars, number and words', (WidgetTester tester) async {
      await _box(tester, _mine());
      expect(_takerLine(tester), 'تم البيع إلى السيد');
      expect(find.text(kDealChatLink), findsOneWidget);
      expect(find.text('قيّمك السيد على هذا العقار'), findsOneWidget);
      expect(find.text('4.5'), findsOneWidget);
      expect(find.text('«تعامل راقٍ وصادق»'), findsOneWidget);
      expect(tester.getTopLeft(_chat).dy, lessThan(tester.getTopLeft(_rating).dy), reason: 'the rating comes at the end');
    });

    testWidgets('a rental reads «تم التأجير إلى»; a whole rate has no decimal; no words, no quotes', (WidgetTester tester) async {
      await _box(tester, _mine(offer: 'yearlyRent', rating: <String, Object>{'rate': 4, 'body': '', 'raterName': 'السيد'}));
      expect(_takerLine(tester), 'تم التأجير إلى السيد');
      expect(find.text('4'), findsOneWidget);
      expect(find.textContaining('«'), findsNothing);
    });

    testWidgets('«اضغط هنا» opens the chat of THIS deal, once', (WidgetTester tester) async {
      final List<String> opened = <String>[];
      await _box(tester, _mine(), openChat: (BuildContext _, String id) => opened.add(id));
      await tester.tap(find.text(kDealChatLink));
      await tester.pump();
      expect(opened, <String>[_thread]);
    });

    testWidgets('a rating with nobody named (reopened, then closed by hand): the rating alone, no link', (WidgetTester tester) async {
      await _box(tester, _mine(taker: null));
      expect(_outcome, findsOneWidget);
      expect(_chat, findsNothing);
      expect(_rating, findsOneWidget);
    });

    testWidgets('a taker not yet rating: the line and the link, no rating', (WidgetTester tester) async {
      await _box(tester, _mine(rating: null));
      expect(_chat, findsOneWidget);
      expect(_rating, findsNothing);
    });

    testWidgets('neither: nothing at all', (WidgetTester tester) async {
      await _box(tester, _mine(taker: null, rating: null));
      expect(_outcome, findsNothing);
    });
  });

  group('drawn where the owner looks', () {
    testWidgets('«عقاراتي»: under the closed ad that has them, and under no other', (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()), <Property>[
        _mine(id: 'sold'),
        _mine(id: 'byhand', taker: null, rating: null),
        _mine(id: 'open', deal: 'available', taker: null, rating: null),
      ]);
      expect(_outcome, findsOneWidget);
      expect(find.text('تم البيع / التأجير'), findsNWidgets(2), reason: 'the status pill stays beside it');
      expect(find.text(kDealChatLink), findsOneWidget);
    });

    testWidgets('«عقاراتي» at a phone\'s width and a large text size: nothing overflows', (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()),
          // Two, so the list's end line (a separate widget, list_footer.dart) is below the screen: this is about the box and the pill row.
          <Property>[
            _mine(taker: <String, Object>{'name': 'عبدالرحمن بن عبدالعزيز بن عبدالله آل سعود القحطاني', 'threadId': _thread}),
            _mine(id: 'p2'),
          ],
          width: 320, textScale: 1.6);
      expect(tester.takeException(), isNull);
      expect(_outcome, findsWidgets);
    });

    testWidgets('the ad\'s page opened from «عقاراتي»: the same box, to its owner', (WidgetTester tester) async {
      await _pump(tester, PropertyPage(property: _mine()), const <Property>[]);
      expect(_outcome, findsOneWidget);
      expect(find.text(kDealChatLink), findsOneWidget);
      expect(find.text('قيّمك السيد على هذا العقار'), findsOneWidget);
    });

    testWidgets('the same row seen by anyone else draws no box', (WidgetTester tester) async {
      final Property p = _mine();
      final Property theirs = Property(
        id: p.id, title: p.title, ownerPhone: '+966552170079', ownerName: '', date: p.date, propertyType: p.propertyType,
        dealStatus: PropertyDealStatus.closed, status: PropertyStatus.approved, taker: p.taker, dealRating: p.dealRating,
        offerType: PropertyOfferType.sale, expiresAt: _future,
      );
      await _pump(tester, PropertyPage(property: theirs), const <Property>[]);
      expect(_outcome, findsNothing);
    });
  });
}
