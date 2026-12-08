// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT BECAME OF A CLOSED PROPERTY, to its owner (0424; owner, 12 Nov 2026: «add the name of the one who took it … then to check
// the messages press here, then redirect the user to that messages page», and «show the rating of that property … the client rated
// you with … based on this property»): how GET /me/properties' `taker` and `rating` are read, what the box says, where its link goes,
// and that «عقاراتي» and the ad's page opened from it both draw it, to the owner only.
import 'package:real_state/ui/widgets/badges/official_badge.dart';
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/my_ratings_api.dart' show MyRatingsStore;
import 'package:real_state/data/api/public_profile_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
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
import 'package:real_state/ui/widgets/properties/property_card.dart'
    show PropertyOfferChip, kLicensed, kVerifiedAd, kVerifiedByRega, propertyPriceLabel;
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

/// Filters as GET /me/properties?deal= does, and keeps every chip it was asked for (null = «الكل»).
class _Owner implements PropertiesOwnerReads {
  _Owner(this.mine);
  final List<Property> mine;
  final List<String?> asked = <String?>[];
  @override
  Future<PropertiesPage> fetchByOwner(String phone, {startAfter, int? limit, String? deal}) async {
    asked.add(deal);
    final bool Function(Property) keep = switch (deal) {
      kMineDealClosed => (Property p) => p.dealStatus == PropertyDealStatus.closed,
      kMineDealOpen => (Property p) => p.dealStatus != PropertyDealStatus.closed,
      _ => (Property p) => true,
    };
    return PropertiesPage(properties: mine.where(keep).toList(), cursor: null, exhausted: true);
  }
  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

/// The cubit the pages read: the owner's list, and no similar ads and no advert read whole (a closed ad is not on the board).
class _Properties extends PropertiesCubit {
  _Properties(List<Property> mine, {bool mineOnServer = false, Completer<Property?>? whole}) : this._(_Owner(mine), mineOnServer, whole);
  _Properties._(this.owner, this.mineOnServer, this.whole) : super(propertiesWrites: _Writes(), propertiesOwner: owner);
  final _Owner owner;

  /// The advert's read whole, answered when the test says; none given: it answers null at once.
  final Completer<Property?>? whole;

  /// The server's word that an advert the row cannot place is the viewer's (GET /me/properties/:id answering 200).
  final bool mineOnServer;
  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<Property?> loadById(String id) => whole?.future ?? Future<Property?>.value();
  @override
  Future<bool> ownsOnServer(String id) async => mineOnServer;
}

/// [me] is the signed-in account the app's UsersCubit holds (none by default); [mineOnServer] and [whole], see [_Properties].
Future<void> _pump(WidgetTester tester, Widget page, List<Property> mine,
    {double width = 400, double textScale = 1, UserModel? me, bool mineOnServer = false, Completer<Property?>? whole}) async {
  userPhone = _seller;
  isGuestUser = false;
  final PropertiesCubit properties = _Properties(mine, mineOnServer: mineOnServer, whole: whole);
  final UsersCubit users = UsersCubit()..currentUserModel = me;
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
final Finder _line = find.byKey(const ValueKey<String>('dealOutcomeLine'));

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

  group('the trail', () {
    testWidgets('a sale: «تم البيع إلى» the taker, the link, then the rating with its stars, number and words', (WidgetTester tester) async {
      await _box(tester, _mine());
      expect(_takerLine(tester), 'تم البيع إلى \u2068السيد\u2069');
      expect(find.text(kDealChatLink), findsOneWidget);
      expect(find.text('قيّمك \u2068السيد\u2069 على هذا العقار'), findsOneWidget);
      expect(find.text('4.5'), findsOneWidget);
      expect(find.text('«تعامل راقٍ وصادق»'), findsOneWidget);
      expect(tester.getTopLeft(_chat).dy, lessThan(tester.getTopLeft(_rating).dy), reason: 'the rating comes at the end');
      expect(_line, findsNWidgets(2), reason: 'one branch of the line to each: the taker, then the rating');
      expect(tester.getTopRight(_line.first).dx, greaterThan(tester.getTopRight(_chat).dx),
          reason: 'the line runs at the start side (the right, in Arabic), the words beside it');
    });

    testWidgets('the line is OPAQUE in every branch: its pieces meet end to end, and a translucent stroke drew a darker '
        'tick where they overlapped (phone\'s crop, 12 Nov)', (WidgetTester tester) async {
      await _box(tester, _mine());
      expect(_line, findsNWidgets(2));
      for (final CustomPaint p in tester.widgetList<CustomPaint>(_line)) {
        final Color c = (p.painter! as dynamic).color as Color;
        expect(c.a, 1.0, reason: 'opaque');
        expect(c, Color.alphaBlend(AppTheme.accent.withValues(alpha: 0.5), AppTheme.surface),
            reason: 'the same half-strength accent it was, laid on the page\'s white');
      }
    });

    testWidgets('the space under the chat link is no bigger than the space above it (phone\'s crop: ~90 px of empty line '
        'before the rating)', (WidgetTester tester) async {
      await _box(tester, _mine());
      final Rect taker = tester.getRect(find.byKey(const ValueKey<String>('dealOutcomeTaker')));
      final Rect link = tester.getRect(find.text(kDealChatLink));
      final Rect rated = tester.getRect(find.text('قيّمك \u2068السيد\u2069 على هذا العقار'));
      final double above = link.top - taker.bottom, below = rated.top - link.bottom;
      expect(above, greaterThan(0));
      expect(below, lessThanOrEqualTo(above * 1.25), reason: 'above $above, below $below');
    });

    testWidgets('a rental reads «تم التأجير إلى»; a whole rate has no decimal; no words, no quotes', (WidgetTester tester) async {
      await _box(tester, _mine(offer: 'yearlyRent', rating: <String, Object>{'rate': 4, 'body': '', 'raterName': 'السيد'}));
      expect(_takerLine(tester), 'تم التأجير إلى \u2068السيد\u2069');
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
      expect(_line, findsOneWidget, reason: 'one branch, the last, from the title to the rating');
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
    testWidgets('«عقاراتي»: the card carries the status pill only, never the details (owner: «not in the outer card»)',
        (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()), <Property>[
        _mine(id: 'sold'),
        _mine(id: 'byhand', taker: null, rating: null),
        _mine(id: 'rented', offer: 'yearlyRent'),
        _mine(id: 'open', deal: 'available', taker: null, rating: null),
      ]);
      // The pill says the offer's own verb (pathwalk, 25 Nov 2026), not the deal's combined «تم البيع / التأجير».
      expect(find.text('تم البيع'), findsNWidgets(2), reason: 'the two closed sales keep their pill');
      expect(find.text('تم التأجير'), findsOneWidget, reason: 'the closed rental says rented');
      expect(find.text('تم البيع / التأجير'), findsNothing);
      expect(_outcome, findsNothing);
      expect(find.text(kDealChatLink), findsNothing);
      expect(find.textContaining('قيّمك'), findsNothing);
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
      expect(_outcome, findsNothing);
    });

    testWidgets('the ad\'s page opened from «عقاراتي»: under the title, on a line that starts at it, before the price',
        (WidgetTester tester) async {
      final Property p = _mine();
      await _pump(tester, PropertyPage(property: p), const <Property>[]);
      expect(_outcome, findsOneWidget);
      expect(find.text(kDealChatLink), findsOneWidget);
      expect(find.text('قيّمك \u2068السيد\u2069 على هذا العقار'), findsOneWidget);
      final Rect title = tester.getRect(find.text(p.title));
      final Rect trail = tester.getRect(_outcome);
      final Rect line = tester.getRect(_line.first);
      expect(line.top, title.bottom, reason: 'nothing between the title and the line: the line itself starts at the title');
      expect(line.right, moreOrLessEquals(title.right, epsilon: 0.5), reason: 'the line hangs from the title\'s first letter');
      expect(trail.bottom, lessThanOrEqualTo(tester.getRect(find.text(propertyPriceLabel(p))).top), reason: 'then the price');
    });

    testWidgets('the ad\'s page at a phone\'s width and a large text size: the trail does not overflow', (WidgetTester tester) async {
      await _pump(tester, PropertyPage(
          property: _mine(taker: <String, Object>{'name': 'عبدالرحمن بن عبدالعزيز بن عبدالله آل سعود القحطاني', 'threadId': _thread})),
          const <Property>[], width: 320, textScale: 1.6);
      expect(tester.takeException(), isNull);
      expect(_line, findsNWidgets(2));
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

  group('«عقاراتي»\'s chips: «الكل» · «المفتوحة» · «المغلقة» (owner: «add filters my properties page with closed and opened»)', () {
    final List<Property> three = <Property>[
      _mine(id: 'sold'),
      _mine(id: 'open', deal: 'available', taker: null, rating: null),
      _mine(id: 'held', deal: 'reserved', taker: null, rating: null),
    ];
    Finder chip(String key) => find.byKey(ValueKey<String>('mine-deal-$key'));
    Future<void> tap(WidgetTester tester, String key) async {
      await tester.tap(chip(key));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('opens on «الكل»; each chip asks the SERVER for its own list, and the list shows only that', (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()), three);
      final _Properties cubit = tester.element(find.byType(MyPropertiesPage)).read<PropertiesCubit>() as _Properties;
      expect(<String>[for (final String k in <String>['all', 'open', 'closed']) tester.widget<ChoiceChip>(chip(k)).label is Text
          ? (tester.widget<ChoiceChip>(chip(k)).label as Text).data! : ''], <String>['الكل', 'المفتوحة', 'المغلقة']);
      expect(tester.widget<ChoiceChip>(chip('all')).selected, isTrue);
      expect(find.text('فيلا sold'), findsOneWidget);
      expect(find.text('فيلا open'), findsOneWidget);

      await tap(tester, 'closed');
      expect(cubit.owner.asked.last, kMineDealClosed);
      expect(tester.widget<ChoiceChip>(chip('closed')).selected, isTrue);
      expect(find.text('فيلا sold'), findsOneWidget);
      expect(find.text('فيلا open'), findsNothing);
      expect(find.text('فيلا held'), findsNothing);

      await tap(tester, 'open');
      expect(cubit.owner.asked.last, kMineDealOpen);
      expect(find.text('فيلا sold'), findsNothing);
      expect(find.text('فيلا open'), findsOneWidget);
      expect(find.text('فيلا held'), findsOneWidget, reason: 'a reserved ad is still open');

      await tap(tester, 'all');
      expect(cubit.owner.asked.last, isNull);
      expect(find.text('فيلا sold'), findsOneWidget);
      expect(find.text('فيلا open'), findsOneWidget);
    });

    testWidgets('a chip with nothing in it says so, and the chips stay to go back', (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()), <Property>[_mine(id: 'open', deal: 'available', taker: null, rating: null)]);
      await tap(tester, 'closed');
      expect(find.textContaining('لا توجد عقارات مغلقة'), findsOneWidget);
      expect(find.textContaining('لم تنشر أي إعلان'), findsNothing, reason: 'the owner HAS ads; this chip has none');
      expect(chip('all'), findsOneWidget);
      await tap(tester, 'all');
      expect(find.text('فيلا open'), findsOneWidget);
    });

    testWidgets('an owner with no ad at all: no chips, the first-ad message', (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()), const <Property>[]);
      expect(chip('all'), findsNothing);
      expect(find.textContaining('لم تنشر أي إعلان'), findsOneWidget);
    });

    testWidgets('the same chip twice reads nothing more', (WidgetTester tester) async {
      await _pump(tester, MyPropertiesPage(user: _user()), three);
      final _Properties cubit = tester.element(find.byType(MyPropertiesPage)).read<PropertiesCubit>() as _Properties;
      await tap(tester, 'closed');
      final int n = cubit.owner.asked.length;
      await tap(tester, 'closed');
      expect(cubit.owner.asked.length, n);
    });
  });


  // The owner, 12 Nov 2026: «the property details page should have the avatar of the user who published it that is tappable»,
  // «the admin page should have the same avatar» (the moderator's review opens this same page), and «in the property details
  // page don't display the ad verification number, hide it and write verified ad».
  group('the ad\'s publisher and its licence', () {
    Property ad({String licence = 'L-77', String expiry = '2030-12-31', PropertyOfferType offer = PropertyOfferType.sale,
            String owner = '', String name = 'سلطان', String picture = '', bool isCard = false, String fal = '', String extra = '',
            bool falVerified = false, bool extraLicensed = false, bool checked = true, PropertyStatus status = PropertyStatus.approved,
            bool nafath = false, bool publisher = false, AdvertiserRole role = AdvertiserRole.owner}) =>
        Property(
          id: 'ad-1', title: 'شقة للبيع', ownerPhone: owner, ownerName: name, ownerImageUrl: picture, date: _future, propertyType: 'apartment',
          advertiserRole: role,
          dealStatus: PropertyDealStatus.available, status: status, offerType: offer, expiresAt: _future,
          adLicenseNumber: licence, adLicenseExpiry: expiry, isCard: isCard, falLicenseNumber: fal, extraLicenseNumber: extra,
          falVerified: falVerified, extraLicensed: extraLicensed, adLicenceChecked: checked, nafathVerified: nafath, publisherVerified: publisher,
        );

    testWidgets('the publisher\'s picture comes once their profile is read, and a tap opens it with that read (no second)',
        (WidgetTester tester) async {
      final _Profiles store = _Profiles(PublicProfile.tryParse(_who()));
      await _pump(tester, PropertyPage(property: ad(), profiles: store), const <Property>[]);
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('propertyPublisherAvatar')), findsOneWidget);
      expect(tester.widget<RemoteAvatar>(find.byKey(const ValueKey<String>('propertyPublisherAvatar'))).url, 'https://img.test/s.jpg');
      expect(store.loads, <String>['by-property ad-1']);
      // The row's own handler: on this short test screen the row sits under the contact bar once scrolled to.
      tester.widget<InkWell>(find.byKey(const ValueKey<String>('propertyPublisherProfile'))).onTap!();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      final PublicProfilePage page = tester.widget<PublicProfilePage>(find.byType(PublicProfilePage));
      expect((page.door, page.thing), (ProfileDoor.property, 'ad-1'));
      expect(page.initial?.name, 'سلطان');
      expect(store.loads, hasLength(1), reason: 'the page opens with the profile already read');
    });

    testWidgets('S-C3: the advert\'s own copy of the picture is drawn at once, and the profile\'s replaces it once read',
        (WidgetTester tester) async {
      final Finder avatar = find.byKey(const ValueKey<String>('propertyPublisherAvatar'));
      // The door does not answer (or not yet): the advert's copy.
      await _pump(tester, PropertyPage(property: ad(picture: 'https://img.test/body.jpg'), profiles: _Profiles(null)), const <Property>[]);
      expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/body.jpg', reason: 'on the first frame, before any read');
      await tester.pump();
      expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/body.jpg');
      // The door answers: the profile's.
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(picture: 'https://img.test/body.jpg'),
          profiles: _Profiles(PublicProfile.tryParse(_who()))), const <Property>[]);
      await tester.pump();
      expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/s.jpg');
    });

    testWidgets('a profile that cannot be read: the plain icon, and the tap still opens the profile', (WidgetTester tester) async {
      final _Profiles store = _Profiles(null, fail: true);
      await _pump(tester, PropertyPage(property: ad(), profiles: store), const <Property>[]);
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('propertyPublisherAvatar')), findsNothing);
      // The row's own handler: on this short test screen the row sits under the contact bar once scrolled to.
      tester.widget<InkWell>(find.byKey(const ValueKey<String>('propertyPublisherProfile'))).onTap!();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byType(PublicProfilePage), findsOneWidget);
      expect(tester.widget<PublicProfilePage>(find.byType(PublicProfilePage)).initial, isNull);
    });

    // The owner, 13 Nov 2026, asked whether one tap away would do: «no licence number but type verified», then «any
    // licence don't show the number just show a badge as nafath licensed fal licensed and so on». Two numbers are every
    // viewer's since: the ad licence's (18 Nov) and the broker's FAL (7 Dec 2026: «the broker licence number should be displayed»).
    testWidgets('a viewer reads every licence as a badge, the ad licence\'s number beside its badge (REGA; the owner, 18 Nov '
        '2026), the broker\'s FAL number (the owner, 7 Dec 2026), and no other number anywhere, not even on a tap',
        (WidgetTester tester) async {
      for (final (PropertyOfferType offer, String extraBadge) in <(PropertyOfferType, String)>[
        (PropertyOfferType.dailyRent, 'مرخّص من وزارة السياحة'),
        (PropertyOfferType.offPlanSale, 'مرخّص من وافي'),
        (PropertyOfferType.sale, kLicensed),
      ]) {
        await _pump(tester,
            PropertyPage(key: UniqueKey(), property: ad(offer: offer, fal: 'F-55', extra: 'X-99', falVerified: true, extraLicensed: true,
                role: AdvertiserRole.broker), profiles: _Profiles(null)),
            const <Property>[]);
        for (final String badge in <String>[kVerifiedAd, extraBadge]) {
          expect(find.text(badge), findsOneWidget, reason: '$offer: $badge');
        }
        // «فال» beside the publisher's name, and REGA's mark beside the licence number (the owner, 19 Nov 2026).
        expect(find.byKey(const ValueKey<String>('propertyFalLicensed')), findsOneWidget, reason: '$offer: the FAL badge');
        expect(find.descendant(of: find.byKey(const ValueKey<String>('propertyAdLicenceRega')),
            matching: find.byKey(const ValueKey<String>('officialBadge-rega'))), findsOneWidget, reason: '$offer: REGA\'s mark beside the number');
        // And beside «للبيع»/«للإيجار» under the photos, with its sentence to the mark's left (placement: the next test).
        final Finder offerRega = find.byKey(const ValueKey<String>('propertyOfferRega'));
        final Finder offerLogo = find.descendant(of: offerRega, matching: find.byKey(const ValueKey<String>('officialBadgeIcon-rega')));
        final Finder offerWords = find.descendant(of: offerRega, matching: find.text(kVerifiedByRega));
        expect(<int>[offerLogo.evaluate().length, offerWords.evaluate().length], <int>[1, 1], reason: '$offer: REGA beside the offer');
        expect(tester.getRect(offerWords).right, lessThanOrEqualTo(tester.getRect(offerLogo).left), reason: '$offer: the words left of the mark');
        expect(find.bySemanticsLabel(OfficialMark.rega.meaning), findsNWidgets(2), reason: '$offer: both read aloud as REGA\'s');
        expect(find.text('L-77'), findsOneWidget, reason: '$offer: the ad licence\'s number, shown');
        expect(find.textContaining('رقم ترخيص الإعلان', findRichText: true), findsOneWidget);
        // The broker's FAL number, in its own row under its label, written out here by hand.
        final Finder falRow = find.byKey(const ValueKey<String>('propertyFalNumber'));
        expect(find.descendant(of: falRow, matching: find.text('F-55')), findsOneWidget, reason: '$offer: the FAL number, shown');
        expect(find.descendant(of: falRow, matching: find.textContaining('رقم رخصة فال', findRichText: true)), findsOneWidget,
            reason: '$offer: under «رقم رخصة فال»');
        expect(find.text('F-55'), findsOneWidget, reason: '$offer: the FAL number, once');
        for (final String hidden in <String>['X-99', '31 ديسمبر 2030', 'ينتهي في']) {
          expect(find.textContaining(hidden, findRichText: true), findsNothing, reason: '$offer: $hidden');
        }
        for (final String key in <String>['propertyVerifiedAd', 'propertyExtraLicensed']) {
          await tester.ensureVisible(find.byKey(ValueKey<String>(key)));
          await tester.tap(find.byKey(ValueKey<String>(key)));
          await tester.pumpAndSettle();
          expect(find.byType(BottomSheet), findsNothing, reason: '$offer: $key opens nothing');
        }
        expect(find.textContaining('X-99', findRichText: true), findsNothing, reason: '$offer: X-99, not even on a tap');
      }
    });

    // The FAL row is a broker's or an agent's advert's: a «مطلوب» advert carries no licence (the server sends none for one either),
    // an owner's advert none (its owner's own copy may hold a number an older row kept), and no number draws no empty row.
    testWidgets('the FAL number\'s row: a broker\'s and an agent\'s; none on a «مطلوب» advert, an owner\'s, or with no number',
        (WidgetTester tester) async {
      for (final PropertyOfferType offer in <PropertyOfferType>[PropertyOfferType.wantedBuy, PropertyOfferType.wantedRent]) {
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: offer, fal: 'F-55', role: AdvertiserRole.broker),
            profiles: _Profiles(null)), const <Property>[]);
        expect(find.byKey(const ValueKey<String>('propertyFalNumber')), findsNothing, reason: '$offer: no FAL row');
        expect(find.textContaining('F-55', findRichText: true), findsNothing, reason: '$offer: no FAL number');
      }
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(fal: 'F-55'), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyFalNumber')), findsNothing, reason: 'an owner\'s advert: no FAL row');
      expect(find.textContaining('F-55', findRichText: true), findsNothing, reason: 'an owner\'s advert: no FAL number');
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(falVerified: true, role: AdvertiserRole.broker),
          profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyFalNumber')), findsNothing, reason: 'no number, no row');
      expect(find.textContaining('رخصة فال', findRichText: true), findsNothing, reason: 'no empty FAL label');
      // CONTROL: a broker's and an agent's advert with a number draw the row.
      for (final AdvertiserRole role in <AdvertiserRole>[AdvertiserRole.broker, AdvertiserRole.agent]) {
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(fal: 'F-55', role: role), profiles: _Profiles(null)),
            const <Property>[]);
        expect(find.byKey(const ValueKey<String>('propertyFalNumber')), findsOneWidget, reason: 'CONTROL: $role\'s row');
      }
    });

    // The owner, 19 Nov 2026: «the verification icon should be also beside the for sale or rent below the image; show the icon
    // to the left of the word and to the left of the icon verified by REGA». On a line wide enough for the test font's square
    // letters (each as wide as it is tall, so «موثّق من الهيئة العامة للعقار» takes 336 px where a phone's Arabic takes about half).
    testWidgets('REGA beside «للبيع»: the word, the mark on its left on the same line, then «موثّق من الهيئة العامة للعقار»',
        (WidgetTester tester) async {
      for (final PropertyOfferType offer in <PropertyOfferType>[PropertyOfferType.sale, PropertyOfferType.monthlyRent]) {
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: offer), profiles: _Profiles(null)), const <Property>[],
            width: 900);
        final Finder offerRega = find.byKey(const ValueKey<String>('propertyOfferRega'));
        final Finder logo = find.descendant(of: offerRega, matching: find.byKey(const ValueKey<String>('officialBadgeIcon-rega')));
        final Finder words = find.descendant(of: offerRega, matching: find.text(kVerifiedByRega));
        final Finder word = find.byType(PropertyOfferChip);
        expect(tester.getRect(logo).right, lessThanOrEqualTo(tester.getRect(word).left), reason: '$offer: the mark left of the word');
        expect(tester.getRect(words).right, lessThanOrEqualTo(tester.getRect(logo).left), reason: '$offer: the words left of the mark');
        expect((tester.getCenter(logo).dy - tester.getCenter(word).dy).abs(), lessThan(4), reason: '$offer: on the word\'s line');
      }
    });

    testWidgets("0484: the FAL and extra badges are the server's marks, not a number the row happens to hold; a lapsed ad "
        "licence shows neither its badge nor its number", (WidgetTester tester) async {
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(fal: 'F-55'), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyFalLicensed')), findsNothing, reason: 'a FAL number with no verified mark');
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(falVerified: true), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyFalLicensed')), findsOneWidget, reason: "the public detail's mark, no number in hand");
      await _pump(tester,
          PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.dailyRent, extraLicensed: true), profiles: _Profiles(null)),
          const <Property>[]);
      expect(find.text('مرخّص من وزارة السياحة'), findsOneWidget);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(expiry: '2020-01-01'), profiles: _Profiles(null)), const <Property>[]);
      expect(<int>[find.text('L-77').evaluate().length, find.text(kVerifiedAd).evaluate().length], <int>[0, 0]);
      expect(find.byKey(const ValueKey<String>('propertyAdLicenceRega')), findsNothing, reason: 'REGA\'s mark on a lapsed licence');
      expect(find.byKey(const ValueKey<String>('propertyOfferRega')), findsNothing, reason: 'REGA beside the offer, on a lapsed licence');
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(licence: ''), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyOfferRega')), findsNothing, reason: 'REGA beside the offer, with no licence');
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.wantedBuy), profiles: _Profiles(null)),
          const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyOfferRega')), findsNothing, reason: 'REGA beside a wanted post');
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyOfferRega')), findsOneWidget, reason: 'the control: a live licence');
    });

    // The owner, 25 Nov 2026, pathwalk F31: «ad should be verified to display it is verified». A licence number nobody checked at
    // REGA is still SHOWN (the owner, 18 Nov 2026), and claims nothing: no «إعلان موثّق», no REGA mark beside the offer or the number.
    testWidgets('F31: a typed licence number with no REGA check is shown as a number and is NOT «إعلان موثّق»: no REGA mark anywhere, '
        'for a viewer and for a moderator alike', (WidgetTester tester) async {
      for (final bool moderator in <bool>[false, true]) {
        await _pump(tester,
            PropertyPage(
                key: UniqueKey(),
                property: ad(checked: false, falVerified: true, extraLicensed: true),
                reviewBar: moderator ? const SizedBox.shrink() : null,
                profiles: _Profiles(null)),
            const <Property>[]);
        final String who = moderator ? 'a moderator' : 'a viewer';
        expect(find.text(kVerifiedAd), findsNothing, reason: '$who: «$kVerifiedAd» over an advert nobody checked');
        expect(find.byKey(const ValueKey<String>('propertyVerifiedAd')), findsNothing, reason: who);
        expect(find.byKey(const ValueKey<String>('propertyOfferRega')), findsNothing, reason: '$who: REGA beside the offer');
        expect(find.byKey(const ValueKey<String>('propertyAdLicenceRega')), findsNothing, reason: '$who: REGA beside the number');
        expect(find.text('L-77'), findsOneWidget, reason: '$who: the number stays on every advert');
        // The other marks are the server's own words and do not depend on this one.
        expect(find.byKey(const ValueKey<String>('propertyFalLicensed')), findsOneWidget, reason: '$who: «فال» is its own check');
      }
      // THE CONTROL: the same advert, checked, reads all of them.
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyVerifiedAd')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('propertyOfferRega')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('propertyAdLicenceRega')), findsOneWidget);
    });

    // The owner, 21 Nov 2026: «why the verification badge beside the title in the other user not the publisher is not
    // displayed» (read on a moderator's phone), then, asked whether the review queue should show them too: «every one who sees
    // the listing should see the badges».
    testWidgets('a moderator, who checks them, reads every number and the ad\'s expiry AND every badge any viewer reads: on '
        'the review queue\'s page, and as a listed moderator from anywhere', (WidgetTester tester) async {
      addTearDown(ModeratorSession.instance.forget);
      for (final (String how, bool listed, Widget? bar) in <(String, bool, Widget?)>[
        ('the review queue\'s page', false, const SizedBox(key: ValueKey<String>('reviewBar'))),
        ('a listed moderator, from anywhere', true, null),
      ]) {
        ModeratorSession.instance.standing(listed: listed, elevated: false);
        // The marks set too, as the queue's rows carry them (`checks`): without them a badge is absent whatever the rule.
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.dailyRent, fal: 'F-55', extra: 'X-99',
            falVerified: true, extraLicensed: true), reviewBar: bar, profiles: _Profiles(null)), const <Property>[]);
        for (final String number in <String>['L-77', '31 ديسمبر 2030', 'F-55', 'X-99']) {
          expect(find.text(number), findsOneWidget, reason: '$how: $number');
        }
        for (final String key in <String>['propertyVerifiedAd', 'propertyExtraLicensed', 'propertyFalLicensed', 'propertyOfferRega',
            'propertyAdLicenceRega']) {
          expect(find.byKey(ValueKey<String>(key)), findsOneWidget, reason: '$how: the badge $key beside the numbers');
        }
        expect(find.text(kVerifiedAd), findsOneWidget, reason: '$how: «$kVerifiedAd»');
        expect(find.text('مرخّص من وزارة السياحة'), findsOneWidget, reason: '$how: the extra licence\'s badge');
        // REGA's mark sits beside the moderator's own number row: one row, the mark in it.
        expect(find.textContaining('رقم ترخيص الإعلان', findRichText: true), findsOneWidget, reason: '$how: the number\'s row, once');
        final Finder numberRow = find.ancestor(of: find.text('L-77'), matching: find.byType(Row)).first;
        expect(find.descendant(of: numberRow, matching: find.byKey(const ValueKey<String>('propertyAdLicenceRega'))), findsOneWidget,
            reason: '$how: REGA\'s mark beside the number');
      }
      // CONTROL: the queue's page with the marks unset and a lapsed licence: numbers, and no badge for what is not so.
      ModeratorSession.instance.forget();
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.dailyRent, fal: 'F-55', expiry: '2020-01-01'),
          reviewBar: const SizedBox(key: ValueKey<String>('reviewBar')), profiles: _Profiles(null)), const <Property>[]);
      expect(find.text('F-55'), findsOneWidget, reason: 'CONTROL: the FAL number');
      for (final String key in <String>['propertyVerifiedAd', 'propertyFalLicensed', 'propertyOfferRega', 'propertyAdLicenceRega']) {
        expect(find.byKey(ValueKey<String>(key)), findsNothing, reason: 'CONTROL: no $key');
      }
    });

    // The owner, 20 Nov 2026: «for the fal badge it does not appear for other user so if the user who published the add hey can
    // see the badge but the other users whoe applies for the property they don't see the badge». The public detail served the FAL
    // and extra numbers as '' to everyone from 0484, a moderator too (the FAL's is served again since 7 Dec 2026, for a broker's
    // advert), and the page drew a listed moderator the numbers in the badges' place: so neither, when a number is ''.
    testWidgets('a listed moderator who opens the public detail (FAL and extra numbers \'\', their marks set) reads «فال» and the '
        'extra licence\'s badge, and still the ad licence\'s number and expiry', (WidgetTester tester) async {
      addTearDown(ModeratorSession.instance.forget);
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.dailyRent, falVerified: true, extraLicensed: true),
          profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyFalLicensed')), findsOneWidget, reason: 'the FAL badge, its number not in hand');
      expect(find.byKey(const ValueKey<String>('propertyExtraLicensed')), findsOneWidget, reason: 'the extra badge, its number not in hand');
      expect(find.text('مرخّص من وزارة السياحة'), findsOneWidget);
      for (final String number in <String>['L-77', '31 ديسمبر 2030']) {
        expect(find.text(number), findsOneWidget, reason: 'the moderator\'s $number, as before');
      }
      expect(find.textContaining('رخصة فال', findRichText: true), findsNothing, reason: 'no FAL row with nothing in it');
      // The ad licence's badges as any viewer reads them (21 Nov 2026): REGA beside «للبيع»/«للإيجار», and «إعلان موثّق».
      final Finder offerRega = find.byKey(const ValueKey<String>('propertyOfferRega'));
      expect(find.descendant(of: offerRega, matching: find.text(kVerifiedByRega)), findsOneWidget, reason: 'REGA beside the offer');
      expect(find.byKey(const ValueKey<String>('propertyVerifiedAd')), findsOneWidget, reason: '«$kVerifiedAd»');
      // CONTROL: the marks unset, no badge (the badge is the server's mark, never the moderator's standing).
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.dailyRent), profiles: _Profiles(null)),
          const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyFalLicensed')), findsNothing, reason: 'CONTROL: no FAL mark');
      expect(find.byKey(const ValueKey<String>('propertyExtraLicensed')), findsNothing, reason: 'CONTROL: no extra mark');
    });

    testWidgets('the publisher\'s own badges come from their profile, the same chips their profile page draws',
        (WidgetTester tester) async {
      await _pump(tester, PropertyPage(property: ad(), profiles: _Profiles(PublicProfile.tryParse(_who(verified: true, nafath: true)))),
          const <Property>[]);
      await tester.pump();
      // The platform's seal beside the publisher's name, first (the owner, 27 Nov 2026), in place of the chip «حساب موثق» among the licence badges.
      expect(find.byKey(const ValueKey<String>('propertyPublisherVerified')), findsOneWidget);
      expect(find.descendant(of: find.byKey(const ValueKey<String>('propertyPublisherVerified')), matching: find.text('موثّق')), findsOneWidget);
      expect(find.text('حساب موثق'), findsNothing, reason: 'one mark, one place: the chip is gone');
      // «نفاذ» beside the publisher's name (the owner, 19 Nov 2026).
      expect(find.byKey(const ValueKey<String>('propertyPublisherNafath')), findsOneWidget);
      expect(tester.getCenter(find.byKey(const ValueKey<String>('propertyPublisherVerified'))).dx,
          greaterThan(tester.getCenter(find.byKey(const ValueKey<String>('propertyPublisherNafath'))).dx),
          reason: 'right to left: the platform\'s seal comes before «نفاذ»');
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(), profiles: _Profiles(PublicProfile.tryParse(_who()))),
          const <Property>[]);
      await tester.pump();
      expect(find.text(kVerifiedAd), findsOneWidget, reason: 'CONTROL: the badges are built');
      expect(find.byKey(const ValueKey<String>('propertyPublisherVerified')), findsNothing);
      expect(find.byKey(const ValueKey<String>('officialBadge-mokawlon')), findsNothing);
      expect(find.byKey(const ValueKey<String>('propertyPublisherNafath')), findsNothing);
    });

    // Pathwalk item 50, REVIEW A-50-2 and S-C3b: the moderators' queue opens this page for an advert that is not live yet, and the profile
    // door that gives every other viewer the publisher's badges answers a live advert only (null here, as the real door's 404 is). Without the
    // row's own flags the moderator saw neither the platform badge nor «نفاذ» on the page, the one place he decides.
    testWidgets('A MODERATOR OPENS AN ADVERT WAITING FOR REVIEW: the publisher\'s platform badge and «نفاذ» come from the queue\'s row when the profile door has none',
        (WidgetTester tester) async {
      const Widget bar = SizedBox(key: ValueKey<String>('reviewBar'));
      final _Profiles none = _Profiles(null);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(status: PropertyStatus.pending, publisher: true, nafath: true), reviewBar: bar, profiles: none),
          const <Property>[]);
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('reviewBar')), findsOneWidget, reason: 'CONTROL: this is the review page');
      expect(none.loads, isNotEmpty, reason: 'CONTROL: the profile door was asked, and had nobody to give');
      expect(find.byKey(const ValueKey<String>('propertyPublisherVerified')), findsOneWidget, reason: 'the platform badge, from the row');
      expect(find.byKey(const ValueKey<String>('officialBadge-mokawlon')), findsOneWidget, reason: 'the seal, not a chip');
      expect(find.byKey(const ValueKey<String>('propertyPublisherNafath')), findsOneWidget, reason: '«نفاذ», from the row (S-C3b)');
      // Each flag is its own: the platform's alone, «نفاذ» alone, and neither, from the same page.
      for (final (bool publisher, bool nafath) in <(bool, bool)>[(true, false), (false, true), (false, false)]) {
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(status: PropertyStatus.pending, publisher: publisher, nafath: nafath), reviewBar: bar,
            profiles: _Profiles(null)), const <Property>[]);
        await tester.pump();
        expect(find.byKey(const ValueKey<String>('propertyPublisherVerified')).evaluate().length, publisher ? 1 : 0, reason: 'platform: $publisher');
        expect(find.byKey(const ValueKey<String>('propertyPublisherNafath')).evaluate().length, nafath ? 1 : 0, reason: 'نفاذ: $nafath');
      }
      // CONTROL: the badge is the server's mark, never the moderator's standing or the page's status: a waiting advert with no flags draws none.
      ModeratorSession.instance.standing(listed: true, elevated: true);
      addTearDown(ModeratorSession.instance.forget);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(status: PropertyStatus.pending), reviewBar: bar, profiles: _Profiles(null)), const <Property>[]);
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('propertyPublisherVerified')), findsNothing);
      expect(find.byKey(const ValueKey<String>('propertyPublisherNafath')), findsNothing);
    });

    // REVIEW N1: the profile door answers a LIVE advert with the account as it stands now; the queue's row is a copy read earlier. When the profile has answered, it wins
    // in both directions (a rename after the queue was read took the badge away, a verdict after it gave one); the row speaks only for a profile that did not answer.
    testWidgets('THE LIVE PROFILE WINS OVER THE ROW\'S COPY: a profile that says «not verified» beats a row that says verified (both seals), one that says verified beats a row that says not; '
        'no profile, the row speaks', (WidgetTester tester) async {
      Finder seal(String key) => find.byKey(ValueKey<String>(key));
      for (final (bool rowPlatform, bool rowNafath, bool profPlatform, bool profNafath) in <(bool, bool, bool, bool)>[
        (true, true, false, false), (false, false, true, true), (true, false, false, true), (false, true, true, false),
      ]) {
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(publisher: rowPlatform, nafath: rowNafath),
            profiles: _Profiles(PublicProfile.tryParse(_who(verified: profPlatform, nafath: profNafath)))), const <Property>[]);
        await tester.pump();
        final String why = 'row $rowPlatform/$rowNafath, profile $profPlatform/$profNafath';
        expect(seal('propertyPublisherVerified').evaluate().length, profPlatform ? 1 : 0, reason: 'the platform seal follows the profile: $why');
        expect(seal('propertyPublisherNafath').evaluate().length, profNafath ? 1 : 0, reason: '«نفاذ» follows the profile: $why');
      }
      // No profile answered (a waiting advert, or the read failed): the row's copy is what there is.
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(publisher: true, nafath: true), profiles: _Profiles(null)), const <Property>[]);
      await tester.pump();
      expect(<int>[seal('propertyPublisherVerified').evaluate().length, seal('propertyPublisherNafath').evaluate().length], <int>[1, 1]);
    });

    testWidgets('THE PUBLISHER\'S SEALS stand in one order beside the name: the platform\'s, «نفاذ», «فال» (right to left), and a seal is not a licence chip',
        (WidgetTester tester) async {
      await _pump(tester, PropertyPage(property: ad(falVerified: true), profiles: _Profiles(PublicProfile.tryParse(_who(verified: true, nafath: true)))),
          const <Property>[]);
      await tester.pump();
      final List<double> x = <double>[
        for (final String k in <String>['propertyPublisherVerified', 'propertyPublisherNafath', 'propertyFalLicensed'])
          tester.getCenter(find.byKey(ValueKey<String>(k))).dx
      ];
      expect(x[0] > x[1] && x[1] > x[2], isTrue, reason: 'platform, «نفاذ», «فال»: right to left (x: $x)');
      expect(find.byKey(const ValueKey<String>('propertyVerifiedAd')), findsOneWidget, reason: 'CONTROL: the licence chip «إعلان موثّق» is REGA\'s, and stays');
      expect(find.byKey(const ValueKey<String>('officialBadge-mokawlon')), findsOneWidget, reason: 'one platform seal, in the publisher\'s row only');
    });

    testWidgets('a lapsed licence: no «إعلان موثّق» for a viewer, as on the board\'s card; a moderator still reads the '
        'number with its expiry', (WidgetTester tester) async {
      addTearDown(ModeratorSession.instance.forget);
      await _pump(tester, PropertyPage(property: ad(expiry: '2020-01-01'), profiles: _Profiles(null)), const <Property>[]);
      expect(find.byKey(const ValueKey<String>('propertyPublisherProfile')), findsOneWidget, reason: 'CONTROL: the strip is built');
      expect(find.text(kVerifiedAd), findsNothing);
      expect(find.textContaining('L-77', findRichText: true), findsNothing);
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(expiry: '2020-01-01'), profiles: _Profiles(null)),
          const <Property>[]);
      expect(find.text('L-77'), findsOneWidget);
      expect(find.text('1 يناير 2020'), findsOneWidget);
    });

    testWidgets('no licence, or a wanted ad (which carries none to show): no «إعلان موثّق»', (WidgetTester tester) async {
      await _pump(tester, PropertyPage(property: ad(licence: ''), profiles: _Profiles(null)), const <Property>[]);
      expect(find.text(kVerifiedAd), findsNothing);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(offer: PropertyOfferType.wantedBuy), profiles: _Profiles(null)),
          const <Property>[]);
      expect(find.text(kVerifiedAd), findsNothing);
    });

    // phone's crop on 5556, 13 Nov 2026: the specs table printed «رقم رخصة البناء 1111» to every viewer. The owner's «any
    // licence don't show the number just show a badge» covers the licences a type's questions hold too.
    Property typed(String type, Map<String, dynamic> specs, {PropertyOfferType offer = PropertyOfferType.sale, String extra = ''}) =>
        Property(
          id: 'ad-2', title: 'إعلان للاختبار', ownerPhone: '', ownerName: 'سلطان', date: _future, propertyType: type,
          dealStatus: PropertyDealStatus.available, status: PropertyStatus.approved, offerType: offer, expiresAt: _future,
          adLicenseNumber: 'L-77', adLicenseExpiry: '2030-12-31', extraLicenseNumber: extra, specs: specs,
        );
    // The question: a type that asks it, the number written, the question as the form asks it, the badge. By value.
    const Map<String, (String, String, String, String)> licences = <String, (String, String, String, String)>{
      'buildingPermit': ('villa', 'BP-4471', 'رقم رخصة البناء', 'رخصة بناء'),
      'industrialLicense': ('factory', 'IN-4472', 'رقم الرخصة الصناعية', 'رخصة صناعية'),
      'tourismLicense': ('hotel', 'TL-4473', 'رقم الترخيص السياحي', 'مرخّص من وزارة السياحة'),
      'wellLicense': ('farm', 'WL-4474', 'رقم رخصة البئر', 'رخصة بئر'),
      'municipalLicense': ('shop', 'ML-4475', 'رقم الرخصة البلدية', 'رخصة بلدية'),
      'healthLicense': ('clinic', 'HL-4476', 'رقم الترخيص الصحي', 'ترخيص صحي'),
      'educationLicense': ('school', 'EL-4477', 'رقم ترخيص التعليم', 'ترخيص تعليمي'),
    };
    final Finder specsBuilt = find.text('عمر العقار');
    // What else each advert of the loop below holds, so its specs table has a row besides the licence: «عمر العقار» —
    // except a farm's, which is not asked its age (owner, 19 Nov 2026: each type its own questions) and whose well
    // licence is asked only once «بئر» is yes; it holds «بئر» and draws that row.
    Map<String, dynamic> alongside(String type) =>
        type == 'farm' ? <String, dynamic>{'well': true} : <String, dynamic>{'ageYears': 7};
    Finder builtFor(String type) => type == 'farm' ? find.text('بئر') : specsBuilt;

    testWidgets('a licence the specs hold: a viewer reads its badge, and its number neither in the specs table nor anywhere, '
        'not even on a tap', (WidgetTester tester) async {
      for (final MapEntry<String, (String, String, String, String)> l in licences.entries) {
        final (String type, String number, String question, String badge) = l.value;
        await _pump(tester, PropertyPage(key: UniqueKey(), property: typed(type, <String, dynamic>{l.key: number, ...alongside(type)}),
            profiles: _Profiles(null)), const <Property>[]);
        expect(builtFor(type), findsOneWidget, reason: '${l.key}: CONTROL, the specs table is built');
        final Finder chip = find.byKey(ValueKey<String>('propertySpecLicence-${l.key}'));
        expect(chip, findsOneWidget, reason: l.key);
        expect(find.text(badge), findsOneWidget, reason: '${l.key}: «$badge»');
        expect(find.textContaining(number, findRichText: true), findsNothing, reason: '${l.key}: $number');
        expect(find.textContaining(question, findRichText: true), findsNothing, reason: '${l.key}: «$question»');
        await tester.ensureVisible(chip);
        await tester.tap(chip);
        await tester.pumpAndSettle();
        expect(find.byType(BottomSheet), findsNothing, reason: '${l.key}: the badge opens nothing');
        expect(find.textContaining(number, findRichText: true), findsNothing, reason: '${l.key}: $number, not even on a tap');
      }
    });

    // Owner, 19 Nov 2026: each type its own questions. The page reads what the form asks this type under this offer
    // (`askedFields`), so an answer the advert still holds from an offer it no longer has, or under a «نعم» since
    // turned «لا», is not drawn — not even a licence's badge.
    testWidgets('the specs table draws what the form asks this type under this offer, and nothing it holds besides',
        (WidgetTester tester) async {
      final Map<String, dynamic> held = <String, dynamic>{'ageYears': 7, 'pool': false, 'heatedPool': true, 'deposit': 5000};
      await _pump(tester, PropertyPage(property: typed('villa', held), profiles: _Profiles(null)), const <Property>[]);
      expect(specsBuilt, findsOneWidget, reason: 'CONTROL: the specs table is built');
      expect(find.text('مسبح مدفأ'), findsNothing, reason: 'a heated pool under «مسبح: لا»');
      expect(find.text('مبلغ التأمين'), findsNothing, reason: 'a deposit on a sale');
      await _pump(tester, PropertyPage(key: UniqueKey(),
          property: typed('villa', <String, dynamic>{...held, 'pool': true}, offer: PropertyOfferType.yearlyRent),
          profiles: _Profiles(null)), const <Property>[]);
      expect(find.text('مسبح مدفأ'), findsOneWidget, reason: 'CONTROL: asked once the pool is yes');
      expect(find.text('مبلغ التأمين'), findsOneWidget, reason: 'CONTROL: asked under a yearly lease');
      // A farm's well licence is asked only once «بئر» is yes: held without it, it earns no badge.
      await _pump(tester, PropertyPage(key: UniqueKey(),
          property: typed('farm', <String, dynamic>{'wellLicense': 'WL-4474', 'palmsCount': 7}), profiles: _Profiles(null)),
          const <Property>[]);
      expect(find.text('عدد النخيل'), findsOneWidget, reason: 'CONTROL: the farm\'s table is built');
      expect(find.byKey(const ValueKey<String>('propertySpecLicence-wellLicense')), findsNothing);
      expect(find.textContaining('WL-4474', findRichText: true), findsNothing);
    });

    testWidgets('a licence answer with no number in it stays as written and earns no badge; Arabic-Indic digits are a number',
        (WidgetTester tester) async {
      await _pump(tester, PropertyPage(property: typed('villa', <String, dynamic>{'buildingPermit': 'قيد الإصدار', 'ageYears': 7}),
          profiles: _Profiles(null)), const <Property>[]);
      expect(specsBuilt, findsOneWidget, reason: 'CONTROL: the specs table is built');
      expect(find.text('رقم رخصة البناء'), findsOneWidget);
      expect(find.text('قيد الإصدار'), findsOneWidget);
      expect(find.text('رخصة بناء'), findsNothing, reason: 'no licence to badge');
      await _pump(tester, PropertyPage(key: UniqueKey(),
          property: typed('villa', <String, dynamic>{'buildingPermit': '١٢٣٤', 'ageYears': 7}), profiles: _Profiles(null)),
          const <Property>[]);
      expect(specsBuilt, findsOneWidget, reason: 'CONTROL: the specs table is built');
      expect(find.text('رخصة بناء'), findsOneWidget);
      expect(find.textContaining('١٢٣٤', findRichText: true), findsNothing);
      expect(find.textContaining('رقم رخصة البناء', findRichText: true), findsNothing);
    });

    testWidgets('a moderator reads the specs\' licence numbers in the table, and their badges as every viewer does (the owner, '
        '21 Nov 2026: «every one who sees the listing should see the badges»): on the review queue\'s page, and as a listed '
        'moderator from anywhere', (WidgetTester tester) async {
      addTearDown(ModeratorSession.instance.forget);
      for (final (String how, bool listed, Widget? bar) in <(String, bool, Widget?)>[
        ('the review queue\'s page', false, const SizedBox(key: ValueKey<String>('reviewBar'))),
        ('a listed moderator, from anywhere', true, null),
      ]) {
        ModeratorSession.instance.standing(listed: listed, elevated: false);
        await _pump(tester, PropertyPage(key: UniqueKey(),
            property: typed('villa', <String, dynamic>{'buildingPermit': 'BP-4471', 'ageYears': 7}), reviewBar: bar,
            profiles: _Profiles(null)), const <Property>[]);
        expect(specsBuilt, findsOneWidget, reason: '$how: CONTROL, the specs table is built');
        expect(find.text('رقم رخصة البناء'), findsOneWidget, reason: how);
        expect(find.text('BP-4471'), findsOneWidget, reason: how);
        expect(find.text('رخصة بناء'), findsOneWidget, reason: '$how: the badge beside the number');
        expect(find.byKey(const ValueKey<String>('propertySpecLicence-buildingPermit')), findsOneWidget, reason: how);
      }
    });

    testWidgets('one badge per licence: a daily-rent hotel apartment\'s tourism licence and the offer\'s own read the same, '
        'and show once', (WidgetTester tester) async {
      expect(kPropertyTypes['hotelApartment']!.offerTypes, contains(PropertyOfferType.dailyRent), reason: 'the case exists');
      await _pump(tester, PropertyPage(property: typed('hotelApartment', <String, dynamic>{'tourismLicense': 'TL-4473', 'ageYears': 7},
          offer: PropertyOfferType.dailyRent, extra: 'X-99'), profiles: _Profiles(null)), const <Property>[]);
      expect(specsBuilt, findsOneWidget, reason: 'CONTROL: the specs table is built');
      expect(find.text('مرخّص من وزارة السياحة'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('propertyExtraLicensed')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('propertySpecLicence-tourismLicense')), findsNothing);
      for (final String hidden in <String>['TL-4473', 'X-99', 'رقم الترخيص السياحي']) {
        expect(find.textContaining(hidden, findRichText: true), findsNothing, reason: hidden);
      }
    });

    test('every question whose label names a licence has its badge, and is a text question; the badges are these; no type '
        'asks two', () {
      final Set<String> named = <String>{};
      for (final PropertyTypeSpec spec in kPropertyTypes.values) {
        for (final PropertyOfferType offer in spec.offerTypes) {
          final List<String> asked = <String>[];
          for (final SpecField field in fieldsFor(spec, offer)) {
            if (!RegExp('رخص|ترخيص|تصريح').hasMatch(field.label)) continue;
            named.add(field.key);
            asked.add(field.key);
            expect(field.kind, SpecKind.text, reason: '${spec.key}.${field.key}');
          }
          expect(asked.length, lessThan(2), reason: '${spec.key} under $offer asks $asked: the page draws one badge each');
        }
      }
      expect(named, kLicenceSpecBadges.keys.toSet());
      expect(kLicenceSpecBadges, <String, String>{for (final MapEntry<String, (String, String, String, String)> l in licences.entries) l.key: l.value.$4});
      expect(kLicenceSpecBadges['tourismLicense'], PropertyOfferType.dailyRent.extraLicenceBadge, reason: 'so it shows once');
    });

    test('a licence answer holds a number when it holds a numeral: a digit of any script, a superscript, a circled or a Roman numeral '
        '(review LOW-1: the same set as the server\'s `\\p{N}`)', () {
      for (final Object? yes in <Object?>[
        '1111', 'BP-4471', '١٢٣٤', '۱۲۳۴', 'رخصة ٥٥/أ', 1111,
        // Not a decimal digit, all a number to the eye: the create door stores each, and the server takes each out of the public page.
        'رقم ¹²³⁴⁵', '₁₂₃', '①②③④⑤', '⑴⑵⑶', '⒈⒉⒊', 'Ⅻ', 'ⅣⅩ', '½', '１２٣', '𝟏𝟐𝟑',
      ]) {
        expect(licenceNumberGiven(yes), isTrue, reason: '$yes');
      }
      for (final Object? no in <Object?>[
        'لا يوجد', 'قيد الإصدار', 'رخصة بناء', 'x ـ y', '', '   ', null, 0, true, <String>['1'],
        // Spelled in words: out of reach of any rule, and accepted as such (the server's strip has the same blind spot).
        'سبعة آلاف وأربعمائة وخمسة',
      ]) {
        expect(licenceNumberGiven(no), isFalse, reason: '$no');
      }
    });

    testWidgets('a licence answer in circled, superscript or Roman numerals is a number too: a viewer reads the badge and not the '
        'numerals, a moderator reads them in the table (review LOW-1)', (WidgetTester tester) async {
      addTearDown(ModeratorSession.instance.forget);
      for (final String written in <String>['①②③④⑤', 'رقم ¹²³', 'Ⅻ']) {
        await _pump(tester, PropertyPage(key: UniqueKey(), property: typed('villa', <String, dynamic>{'buildingPermit': written, 'ageYears': 7}),
            profiles: _Profiles(null)), const <Property>[]);
        expect(specsBuilt, findsOneWidget, reason: '$written: CONTROL, the specs table is built');
        expect(find.byKey(const ValueKey<String>('propertySpecLicence-buildingPermit')), findsOneWidget, reason: '$written: the badge');
        expect(find.textContaining(written, findRichText: true), findsNothing, reason: '$written: a viewer never reads the numerals');
        expect(find.textContaining('رقم رخصة البناء', findRichText: true), findsNothing, reason: '$written: no row for the number');
      }
      ModeratorSession.instance.standing(listed: true, elevated: false);
      await _pump(tester, PropertyPage(key: UniqueKey(), property: typed('villa', <String, dynamic>{'buildingPermit': '①②③④⑤', 'ageYears': 7}),
          profiles: _Profiles(null)), const <Property>[]);
      expect(find.text('①②③④⑤'), findsOneWidget, reason: 'a moderator checks the licence: the numerals are in the table');
    });

    // mokawlon-25's crop on 5558, 12 Nov 2026: opened from a board's card, which names no publisher, the row read
    // «أحد المستخدمين» for the moment before the advert's own read landed, and then the name.
    group('opened from a board\'s card', () {
      final Finder row = find.byKey(const ValueKey<String>('propertyPublisherProfile'));
      final Finder awaited = find.byKey(const ValueKey<String>('propertyPublisherAwaited'));
      Finder inRow(String text) => find.descendant(of: row, matching: find.textContaining(text));

      testWidgets('a placeholder until the advert\'s read answers, then the name it carries; never «أحد المستخدمين» meanwhile',
          (WidgetTester tester) async {
        final Completer<Property?> read = Completer<Property?>();
        await _pump(tester, PropertyPage(property: ad(name: '', isCard: true), profiles: _Profiles(null)), const <Property>[],
            whole: read);
        expect(find.descendant(of: row, matching: awaited), findsOneWidget);
        expect(inRow('أحد المستخدمين'), findsNothing);
        read.complete(ad());
        await tester.pump();
        expect(awaited, findsNothing);
        expect(inRow('سلطان'), findsOneWidget);
      });

      testWidgets('a read that answers nothing (the ad is gone): «أحد المستخدمين», and the placeholder goes',
          (WidgetTester tester) async {
        final Completer<Property?> read = Completer<Property?>();
        await _pump(tester, PropertyPage(property: ad(name: '', isCard: true), profiles: _Profiles(null)), const <Property>[],
            whole: read);
        expect(awaited, findsOneWidget);
        read.complete(null);
        await tester.pump();
        expect(awaited, findsNothing);
        expect(inRow('أحد المستخدمين'), findsOneWidget);
      });

      testWidgets('a card that carries the name, or the viewer\'s own card: the name at once, no placeholder',
          (WidgetTester tester) async {
        await _pump(tester, PropertyPage(property: ad(isCard: true), profiles: _Profiles(null)), const <Property>[],
            whole: Completer<Property?>());
        expect(awaited, findsNothing);
        expect(inRow('سلطان'), findsOneWidget);
        await _pump(tester, PropertyPage(key: UniqueKey(), property: ad(owner: _seller, name: '', isCard: true), profiles: _Profiles(null)),
            const <Property>[], me: _user(), whole: Completer<Property?>());
        expect(awaited, findsNothing);
        expect(inRow('مورد'), findsOneWidget);
      });

      testWidgets('THE CONTROL: an advert handed in whole has no read to wait for: no placeholder on its first frame',
          (WidgetTester tester) async {
        await _pump(tester, PropertyPage(property: ad(name: ''), profiles: _Profiles(null)), const <Property>[],
            whole: Completer<Property?>());
        expect(awaited, findsNothing);
        expect(inRow('أحد المستخدمين'), findsOneWidget);
      });
    });

    // Phone's crop, 12 Nov 2026: on the viewer's own closed ad the row read «أحد المستخدمين», with no picture.
    group('the viewer\'s own ad names the viewer', () {
      final Finder row = find.byKey(const ValueKey<String>('propertyPublisherProfile'));
      final Finder avatar = find.byKey(const ValueKey<String>('propertyPublisherAvatar'));
      UserModel me() => _user()..imageUrl = 'https://img.test/me.jpg';
      Finder inRow(String text) => find.descendant(of: row, matching: find.textContaining(text));

      testWidgets('a door that cannot answer (closed, or waiting): their name and picture from their account, and no tap',
          (WidgetTester tester) async {
        // The ad carries no name for its owner, as the owner's own reads do not; the door answers 404 (null).
        await _pump(tester, PropertyPage(property: ad(owner: _seller, name: ''), profiles: _Profiles(null)), const <Property>[],
            me: me());
        await tester.pump();
        expect(inRow('مورد'), findsOneWidget);
        expect(inRow('أحد المستخدمين'), findsNothing);
        expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/me.jpg');
        expect(tester.widget<InkWell>(row).onTap, isNull, reason: 'the door could not open it: no profile is offered');
      });

      testWidgets('the same when only the server knows it is theirs (a row with no phone)', (WidgetTester tester) async {
        await _pump(tester, PropertyPage(property: ad(name: ''), profiles: _Profiles(null)), const <Property>[],
            me: me(), mineOnServer: true);
        await tester.pump();
        expect(inRow('مورد'), findsOneWidget);
        expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/me.jpg');
        expect(tester.widget<InkWell>(row).onTap, isNull);
      });

      testWidgets('a live ad of theirs: the door answers, so its picture shows and the tap opens it', (WidgetTester tester) async {
        await _pump(tester, PropertyPage(property: ad(owner: _seller, name: ''), profiles: _Profiles(PublicProfile.tryParse(_who()))),
            const <Property>[], me: me());
        await tester.pump();
        expect(inRow('مورد'), findsOneWidget);
        expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/s.jpg', reason: 'the profile\'s picture, once read');
        tester.widget<InkWell>(row).onTap!();
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 50));
        expect(find.byType(PublicProfilePage), findsOneWidget);
      });

      testWidgets('THE CONTROL: someone else\'s ad with no name still reads «أحد المستخدمين», never the viewer, and keeps its tap',
          (WidgetTester tester) async {
        await _pump(tester, PropertyPage(property: ad(name: ''), profiles: _Profiles(null)), const <Property>[], me: me());
        await tester.pump();
        expect(inRow('أحد المستخدمين'), findsOneWidget);
        expect(inRow('مورد'), findsNothing);
        expect(avatar, findsNothing);
        expect(tester.widget<InkWell>(row).onTap, isNotNull);
      });
    });
  });
}


Map<String, dynamic> _who({bool verified = false, bool nafath = false}) => <String, dynamic>{
      'name': 'سلطان', 'imageUrl': 'https://img.test/s.jpg', 'kind': 'customer', 'city': 'الرياض', 'joinedAt': '2026-10-01',
      'verified': verified, 'nafathVerified': nafath, 'contractorSlug': null,
      'ratings': <String, dynamic>{
        'overall': <String, dynamic>{'count': 0, 'avg': null}, 'project': <String, dynamic>{'count': 0, 'avg': null},
        'property': <String, dynamic>{'count': 0, 'avg': null}, 'good': <String, dynamic>{'count': 0, 'avg': null},
      },
    };

/// The publisher's profile, from memory; the lists are empty pages.
class _Profiles implements PublicProfileStore {
  _Profiles(this.profile, {this.fail = false});

  final PublicProfile? profile;
  final bool fail;
  final List<String> loads = <String>[];

  @override
  Future<PublicProfile?> load(ProfileDoor door, String key) async {
    loads.add('${door.segment} $key');
    if (fail) throw StateError('no profile');
    return profile;
  }

  @override
  Future<ProfileItems<Property>> properties(ProfileDoor door, String key, {String? cursor}) async => const ProfileItems<Property>(<Property>[], null);
  @override
  Future<ProfileItems<Listing>> listings(ProfileDoor door, String key, {String? cursor}) async => const ProfileItems<Listing>(<Listing>[], null);
  @override
  Future<ProfileItems<AskedService>> projects(ProfileDoor door, String key, {String? cursor}) async =>
      const ProfileItems<AskedService>(<AskedService>[], null);
  @override
  MyRatingsStore ratings(ProfileDoor door, String key) => throw UnimplementedError('not opened here');
}
