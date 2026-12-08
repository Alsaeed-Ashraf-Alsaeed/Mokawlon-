// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PRE-2 and PRE-2b (the owner, 2 Nov 2026): a viewer looking at their own advert — a listing, a
// property, a sponsored advert — or at their own contractor profile is offered no «مراسلة», call
// or WhatsApp; and, since 10 Nov 2026, is told it is theirs by the banner «إعلانك» (and on a project
// «مشروعك»). Contact through the app only (the owner, 10 Nov 2026): a listing, a property, a
// sponsored advert and a contractor's profile offer «مراسلة» alone — no call, no WhatsApp. A page that already knows the advert is theirs hides the bar and asks nothing. An
// API row names no publisher (D1), so a signed-in viewer's page asks their own door once,
// `GET /me/listings|properties|ads/:id`, which answers a stranger's advert 404 as it answers none:
// only its 200 takes the bar away, and a 404, a refusal or no network keeps it. A guest is asked
// nothing. A profile is the viewer's by account as well as by phone: the API's C2 answers the
// proved contact as the phone, which need not be the number its owner signs in with.
import 'dart:convert';

import 'dart:io';
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader, MethodCall, MethodChannel;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_reviews.dart';
import 'package:real_state/data/api/contractors_reads.dart' show ReviewsPage;
import 'package:real_state/data/api/own_advert.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_tab.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar;
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/own_content_banner.dart';
import 'package:real_state/ui/widgets/properties/property_card.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_card.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _publisher = '+966552160051', _customer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000aa01';
const String _me = '01a0c1d2-0000-7000-8000-00000000cc53';
const String _other = '01a0c1d2-0000-7000-8000-00000000cc71';

/// The viewer's own doors as the server answers them: [status] for every one (0 is no network),
/// each request recorded as `METHOD path bearer`.
class _Doors {
  _Doors(this.status);
  int status;
  final List<http.Request> requests = <http.Request>[];

  List<String> get said =>
      <String>[for (final http.Request r in requests) '${r.method} ${r.url.path} ${r.headers['authorization'] ?? 'unsigned'}'];

  static http.Response _json(int status, Object body) =>
      http.Response(jsonEncode(body), status, headers: <String, String>{'content-type': 'application/json; charset=utf-8'});

  OwnAdvertCheck check() => OwnAdvertCheck(ApiClient(
        baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
        tokens: MemoryTokenStore(Tokens(
            accountId: _me, accessToken: 'acc', accessExpiresAt: DateTime.utc(2099),
            refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099))),
        client: MockClient((http.Request req) async {
          requests.add(req);
          if (status == 0) throw http.ClientException('offline');
          if (status == 200) return _json(200, <String, dynamic>{'id': _id});
          return _json(status, <String, dynamic>{
            'error': <String, dynamic>{'code': status == 404 ? 'not_found' : (status == 403 ? 'forbidden' : 'internal')},
          });
        }),
      ));
}

/// A chat store that can open any conversation: these tests are about whether «مراسلة» is drawn.
class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  Future<ChatOpened> open(
          {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) =>
      throw UnimplementedError();
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) => throw UnimplementedError();
  @override
  Future<void> markRead({required String chatId, required String myPhone}) => throw UnimplementedError();
  @override
  Future<ChatPage<ChatThreadModel>> fetchThreads({required String myPhone, PageCursor? cursor, ChatTabState? state, ChatTabKind? kind}) => throw UnimplementedError();
  @override
  Future<ChatPage<ChatMessageModel>> fetchOlderMessages({required String chatId, required PageCursor before, required String myPhone}) =>
      throw UnimplementedError();
  @override
  Future<PageCursor?> messageCursor(String chatId, String messageId) => throw UnimplementedError();
  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) => throw UnimplementedError();
  @override
  Future<void> sendMessage(
          {required String chatId, required String senderPhone, required String recipientPhone, required String text, String uploadId = ''}) =>
      throw UnimplementedError();
}

/// A review store that addresses nobody: these tests are about the contact bar.
class _NoHire implements ContractorReviews {
  @override
  bool canAsk(UserModel contractor) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The viewer hired this contractor once (B7 answers a standing): the profile's «مراسلة» is theirs (the owner, 8 Dec 2026: «only after the
/// customer has hired the contrctor show hte button»).
/// The page asks, and the customer never hired this contractor (B7 answers no standing): no «مراسلة» (8 Dec 2026). Unlike [_NoHire], the
/// question is asked and answered, so the bar is hidden by the answer and not by a question never put.
class _NeverHired extends _NoHire {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => null;
}

class _Hired extends _NoHire {
  @override
  bool canAsk(UserModel contractor) => true;
  @override
  Future<HireStanding?> standingWith(UserModel contractor) async => const HireStanding(project: 'p-hired');
}

/// The signed-in viewer — account [account], signing in with [_customer] — or nobody, for a
/// guest. [hired]: true, they hired the contractor whose profile they open; false, asked and never; null, nobody the store can ask about.
class _Viewer extends UsersCubit {
  _Viewer({required bool guest, String account = _me, bool? hired}) : _guest = guest, super() {
    contractorReviews = switch (hired) { true => _Hired(), false => _NeverHired(), null => _NoHire() };
    if (!guest) {
      currentUserModel = UserModel.fromJson(<String, dynamic>{
        'apiId': account, 'name': 'مستخدم', 'phone': _customer, 'wasCustomer': false,
      });
    }
  }
  final bool _guest;
  @override
  String get phone => _guest ? '' : _customer;
  @override
  Future<UserModel?> loadProfile(String address) async => null;
  @override
  Future<ReviewsPage> loadReviewsPage(String address, {PageCursor? startAfter}) async => ReviewsPage.end;
}

class _Listings extends ListingsCubit {
  _Listings(OwnAdvertCheck? check) : super(ownAdvert: check);
}

/// What «عقارات مشابهة» answers; none unless a test says.
List<Property> _similarRows = const <Property>[];

class _Properties extends PropertiesCubit {
  _Properties(OwnAdvertCheck? check) : super(ownAdvert: check);
  @override
  Future<List<Property>> loadSimilar(Property property) async => _similarRows;
}

class _Sponsored extends SponsoredCubit {
  _Sponsored(OwnAdvertCheck? check) {
    ownAdvert = check;
  }
}

/// An advert as the new backend serves it — no publisher's phone or account, and the number typed —
/// or, with [owner], as «عروضي» stamps one of the viewer's own.
Property _property({String owner = '', String title = 'شقة للبيع', String description = 'ثلاث غرف', Object? stars}) => Property.fromJson(<String, dynamic>{
      'ownerRatings': stars,
      'ownerPhone': owner, 'ownerName': 'معلن', 'contactPhone': _publisher, 'title': title, 'description': description,
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'area': 150,
      'price': 900000, 'images': <String>[], 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved',
      'isActive': true,
    }, id: _id);

Listing _listing({String owner = '', int views = 0, String title = 'حديد تسليح للبيع', String description = 'وصف', String seller = 'مورد',
        String picture = '', Object? stars}) => Listing.fromJson(<String, dynamic>{
      'views': views,
      'ownerRatings': stars,
      'ownerPhone': owner, 'ownerName': seller, 'ownerImageUrl': picture, 'contactPhone': _publisher, 'title': title, 'description': description,
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: _id);

SponsoredAd _ad({String owner = '', String title = 'مؤسسة الإنشاءات', String details = 'خدمات صيانة'}) => SponsoredAd(
      id: _id, title: title, details: details, publisherPhone: owner, publisherName: '',
      date: '2026-10-01T10:00:00.000Z', contactPhone: _publisher, status: SponsoredAdStatus.approved,
      expiresAt: '2099-01-01T00:00:00.000Z');

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The page, signed in as [_me] (or as a guest), with each cubit asking [check] — and each cubit's
/// phone what home_page binds: the viewer's, or `''` for a guest.
Future<void> _pump(WidgetTester tester, Widget page, {OwnAdvertCheck? check, bool guest = false, String account = _me, bool? hired}) async {
  isGuestUser = guest;
  userPhone = guest ? null : _customer;
  final String phone = guest ? '' : _customer;
  final ChatCubit chat = ChatCubit(store: _Chat());
  addTearDown(chat.close);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<NotificationsCubit>(
              create: (_) => NotificationsCubit()),
          BlocProvider<UsersCubit>(create: (_) => _Viewer(guest: guest, account: account, hired: hired)),
          BlocProvider<PropertiesCubit>(create: (_) => _Properties(check)..phone = phone),
          BlocProvider<ListingsCubit>(create: (_) => _Listings(check)..phone = phone),
          BlocProvider<SponsoredCubit>(create: (_) => _Sponsored(check)..phone = phone),
          BlocProvider<ChatCubit>.value(value: chat),
        ],
        child: Directionality(textDirection: TextDirection.rtl, child: page),
      ),
    ),
  ));
  await _settle(tester);
}

/// What the contact bar offers: «مراسلة», the call, WhatsApp — by label on the sponsored page,
/// which draws them as text, and by tooltip on the others.
List<int> _bar({bool byText = false}) => <int>[
      find.text('مراسلة').evaluate().length,
      (byText ? find.text('اتصال') : find.byTooltip('اتصال')).evaluate().length,
      (byText ? find.text('واتساب') : find.byTooltip('واتساب')).evaluate().length,
    ];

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
  });

  group("OwnAdvertCheck: the viewer's own door (H4a, H4e-1, I9)", () {
    test("A 200 is the viewer's: each kind asks its own door, signed, once", () async {
      final _Doors doors = _Doors(200);
      final OwnAdvertCheck check = doors.check();
      expect(<bool>[await check.listing(_id), await check.property(_id), await check.ad(_id)], <bool>[true, true, true]);
      expect(doors.said, <String>[
        'GET /api/v1/me/listings/$_id Bearer acc',
        'GET /api/v1/me/properties/$_id Bearer acc',
        'GET /api/v1/me/ads/$_id Bearer acc',
      ]);
    });

    test('A 404 is not — a stranger\'s answers as none does; a refusal or no network is thrown; no id asks nothing', () async {
      final _Doors doors = _Doors(404);
      final OwnAdvertCheck check = doors.check();
      expect(<bool>[await check.listing(_id), await check.property(_id), await check.ad(_id)], <bool>[false, false, false]);
      for (final int status in <int>[403, 500, 0]) {
        doors.status = status;
        await expectLater(check.listing(_id), throwsA(isA<ApiException>().having((ApiException e) => e.status, 'status', status)));
      }
      doors.requests.clear();
      expect(<bool>[await check.listing(''), await check.property(''), await check.ad('')], <bool>[false, false, false]);
      expect(doors.said, isEmpty);
    });
  });

  group("The cubits: a guest asks nothing, and any answer but a 200 is \"not yours\"", () {
    for (final (String what, Future<bool> Function(OwnAdvertCheck? check, String phone) owns, String door)
        in <(String, Future<bool> Function(OwnAdvertCheck?, String), String)>[
      ('LISTINGS', (OwnAdvertCheck? c, String p) => (ListingsCubit(ownAdvert: c)..phone = p).ownsOnServer(_id), 'listings'),
      ('PROPERTIES', (OwnAdvertCheck? c, String p) => (PropertiesCubit(ownAdvert: c)..phone = p).ownsOnServer(_id), 'properties'),
      ('ADS', (OwnAdvertCheck? c, String p) => (SponsoredCubit()
            ..ownAdvert = c
            ..phone = p).ownsOnServer(_id), 'ads'),
    ]) {
      test('$what: signed in, a 200 is yours and nothing else is; a guest asks nothing; a build with no check asks nothing (API)', () async {
        final _Doors doors = _Doors(200);
        final List<bool> answers = <bool>[];
        for (final int status in <int>[200, 404, 403, 500, 0]) {
          doors.status = status;
          answers.add(await owns(doors.check(), _customer));
        }
        expect(answers, <bool>[true, false, false, false, false]);
        expect(doors.said, List<String>.filled(5, 'GET /api/v1/me/$door/$_id Bearer acc'));

        doors
          ..status = 200
          ..requests.clear();
        expect(await owns(doors.check(), ''), isFalse, reason: 'a guest');
        expect(doors.said, isEmpty, reason: 'a guest is asked nothing');
      });
    }
  });

  // main2's WRAP-SET (the site: a poster's long unbroken run widened the ad, property, listing and request pages
  // 802–869px past a 360/390 screen). The app's three advert pages and their cards, on the app's own font, 360 wide,
  // at the default text size and the largest: a run of 120 letters with no space, in the title and in the
  // description, breaks to its box. Nothing overflows, and every line of it is drawn inside the screen.
  testWidgets('WRAP-SET: A 120-LETTER RUN WITH NO SPACE in an advert\'s title and description breaks to its box on the property, listing and sponsored pages and cards, at 1.0 and 2.0',
      (WidgetTester tester) async {
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
    final String run = 'https://example.com/${'a' * 100}';
    expect(run.length, 120);
    final String title = 'عرض $run';
    final String body = 'للتواصل $run شقة';
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    // «عقارات مشابهة» drawn too: its carousel is as tall as the card, at every text size.
    _similarRows = <Property>[_property(title: title, description: body)];
    addTearDown(() => _similarRows = const <Property>[]);
    final Map<String, Widget Function()> screens = <String, Widget Function()>{
      'PropertyPage': () => PropertyPage(property: _property(title: title, description: body)),
      'ListingPage': () => ListingPage(listing: _listing(title: title, description: body)),
      'SponsoredAdPage': () => SponsoredAdPage(ad: _ad(title: title, details: body)),
      'PropertyCard': () => Scaffold(body: ListView(children: <Widget>[
            PropertyCard(property: _property(title: title, description: body), onTap: () {}),
          ])),
      'ListingCard': () => Scaffold(body: ListView(children: <Widget>[
            ListingCard(listing: _listing(title: title, description: body), onTap: () {}),
          ])),
      'SponsoredAdCard': () => Scaffold(body: ListView(children: <Widget>[
            SponsoredAdCard(ad: _ad(title: title, details: body), onTap: () {}),
          ])),
    };
    for (final double scale in <double>[1.0, 2.0]) {
      tester.platformDispatcher.textScaleFactorTestValue = scale;
      for (final MapEntry<String, Widget Function()> screen in screens.entries) {
        final String at = '${screen.key} at $scale';
        await _pump(tester, screen.value());
        expect(tester.takeException(), isNull, reason: at);
        final List<RenderParagraph> drawn = tester.renderObjectList<RenderParagraph>(find.byType(RichText))
            .where((RenderParagraph p) => p.text.toPlainText().contains('aaaa'))
            .toList();
        expect(drawn, isNotEmpty, reason: '$at: the run is drawn');
        if (screen.key == 'PropertyPage') {
          await tester.scrollUntilVisible(find.text('عقارات مشابهة'), 300, scrollable: find.byType(Scrollable).first);
          await tester.pump();
          expect(find.byType(PropertyCard), findsOneWidget, reason: '$at: «عقارات مشابهة» draws its card');
          expect(tester.takeException(), isNull, reason: '$at: «عقارات مشابهة»');
        }
        for (final RenderParagraph p in drawn) {
          final Rect r = p.localToGlobal(Offset.zero) & p.size;
          expect(r.left, greaterThanOrEqualTo(-0.5), reason: '$at: «${p.text.toPlainText().substring(0, 12)}…» starts inside the screen');
          expect(r.right, lessThanOrEqualTo(360.5), reason: '$at: «${p.text.toPlainText().substring(0, 12)}…» ends inside the screen');
        }
      }
    }
  });

  group('The pages', () {
    for (final (String what, Widget Function(String owner) page, String door, bool byText)
        in <(String, Widget Function(String), String, bool)>[
      ('A LISTING', (String o) => ListingPage(listing: _listing(owner: o)), 'listings', false),
      ('A PROPERTY', (String o) => PropertyPage(property: _property(owner: o)), 'properties', false),
      ('A SPONSORED ADVERT', (String o) => SponsoredAdPage(ad: _ad(owner: o)), 'ads', true),
    ]) {
      // Every advert page offers «مراسلة» alone (the sponsored one by its advert, J2 `sponsoredAdId`).
      final List<int> whole = <int>[1, 0, 0];

      testWidgets("$what the server says is the viewer's (200): no contact bar; their own door asked once", (WidgetTester tester) async {
        final _Doors doors = _Doors(200);
        await _pump(tester, page(''), check: doors.check());
        expect(_bar(byText: byText), <int>[0, 0, 0]);
        expect(doors.said, <String>['GET /api/v1/me/$door/$_id Bearer acc']);
        expect(find.text(kOwnAdvertBanner), findsOneWidget, reason: '«إعلانك» to its publisher, by the server\'s word');
      });

      for (final int status in <int>[404, 403, 0]) {
        testWidgets("$what answered $status: the bar stays whole", (WidgetTester tester) async {
          final _Doors doors = _Doors(status);
          await _pump(tester, page(''), check: doors.check());
          expect(_bar(byText: byText), whole);
          expect(doors.said, <String>['GET /api/v1/me/$door/$_id Bearer acc']);
          expect(find.text(kOwnAdvertBanner), findsNothing, reason: 'not to a stranger');
        });
      }

      testWidgets('$what seen by a guest: the bar stays whole, and nothing is asked', (WidgetTester tester) async {
        final _Doors doors = _Doors(200);
        await _pump(tester, page(''), check: doors.check(), guest: true);
        expect(_bar(byText: byText), whole);
        expect(doors.said, isEmpty);
        expect(find.text(kOwnAdvertBanner), findsNothing, reason: 'not to a guest');
      });

      // REPORT-BY-CONTENT: the same word takes the report menu away; any other answer leaves it, by the advert's id.
      final Map<String, String> byContent = <String, Map<String, String>>{
        'listings': <String, String>{'listingId': _id},
        'properties': <String, String>{'propertyId': _id},
        'ads': <String, String>{'sponsoredAdId': _id},
      }[door]!;

      testWidgets("$what the server says is the viewer's (200): no report menu either", (WidgetTester tester) async {
        await _pump(tester, page(''), check: _Doors(200).check());
        expect(find.byType(ModerationMenu), findsNothing);
      });

      for (final int status in <int>[404, 0]) {
        testWidgets("$what answered $status: the report menu, by the advert's id", (WidgetTester tester) async {
          await _pump(tester, page(''), check: _Doors(status).check());
          expect(tester.widget<ModerationMenu>(find.byType(ModerationMenu)).content?.body, byContent);
          expect(find.byIcon(Icons.more_vert), findsOneWidget);
        });
      }

      // rev22's F-2: the door failed, so the owner was drawn the ⋮ and the bar on their own advert; the server's 409
      // `self` to a report or a block by content (the menu's onOwnContent) is the word the page then has.
      testWidgets("$what whose door failed: the ⋮ and the bar, until the server refuses one's own (409 self) — then neither",
          (WidgetTester tester) async {
        await _pump(tester, page(''), check: _Doors(0).check());
        expect(find.byIcon(Icons.more_vert), findsOneWidget);
        expect(_bar(byText: byText), whole);
        expect(find.text(kOwnAdvertBanner), findsNothing);
        tester.widget<ModerationMenu>(find.byType(ModerationMenu)).onOwnContent!.call();
        await tester.pump();
        expect(find.byType(ModerationMenu), findsNothing);
        expect(_bar(byText: byText), <int>[0, 0, 0]);
        expect(find.text(kOwnAdvertBanner), findsOneWidget, reason: 'the 409 self is the word the banner then has');
      });

      testWidgets('$what seen by a guest: the report menu, by the advert\'s id, and nothing asked', (WidgetTester tester) async {
        final _Doors doors = _Doors(200);
        await _pump(tester, page(''), check: doors.check(), guest: true);
        expect(tester.widget<ModerationMenu>(find.byType(ModerationMenu)).content?.body, byContent);
        expect(doors.said, isEmpty);
      });

      testWidgets("$what the page already knows is the viewer's (its owner is their phone): no bar, and nothing is asked",
          (WidgetTester tester) async {
        final _Doors doors = _Doors(404);
        await _pump(tester, page(_customer), check: doors.check());
        expect(_bar(byText: byText), <int>[0, 0, 0]);
        expect(find.byType(ModerationMenu), findsNothing, reason: 'no report menu on your own advert');
        expect(doors.said, isEmpty);
        expect(find.text(kOwnAdvertBanner), findsOneWidget, reason: '«إعلانك» to its publisher, by the row');
      });
    }

    for (final (String what, Map<String, dynamic> worker, bool mine) in <(String, Map<String, dynamic>, bool)>[
      // C2 answers the proved contact as the phone: not the number the viewer signs in with.
      ("THE VIEWER'S OWN PROFILE, by account (the API's, whose phone is the proved contact)",
          <String, dynamic>{'apiId': _me, 'phone': _publisher}, true),
      ("ANOTHER CONTRACTOR'S PROFILE", <String, dynamic>{'apiId': _other, 'phone': _publisher}, false),
    ]) {
      testWidgets('$what: ${mine ? 'no contact bar' : 'no bar to a viewer who never hired them; «مراسلة» alone — no call, no WhatsApp — to one who did'}',
          (WidgetTester tester) async {
        Widget profile() => EachWorkerPage(key: UniqueKey(), worker: UserModel.fromJson(<String, dynamic>{
              ...worker, 'name': 'مقاول الاختبار', 'wasCustomer': false,
            }));
        await _pump(tester, profile(), hired: false);
        expect(_bar(), <int>[0, 0, 0], reason: 'never hired (8 Dec 2026)');
        if (mine) return;
        await _pump(tester, profile(), hired: true);
        expect(_bar(), <int>[1, 0, 0], reason: 'hired: «مراسلة», and through the app alone (10 Nov 2026)');
      });
    }

    // Owner, 10 Nov 2026: contact is through the app only — a forwarded advert or contractor carries no number, so
    // the person it reaches finds them in the app and writes to them there.
    for (final (String what, Widget page, String tooltip) in <(String, Widget, String)>[
      ('A SPONSORED ADVERT', SponsoredAdPage(ad: _ad()), 'مشاركة الإعلان'),
      ("A CONTRACTOR'S PROFILE", EachWorkerPage(worker: UserModel.fromJson(<String, dynamic>{
        'apiId': _other, 'phone': _publisher, 'name': 'مقاول الاختبار', 'wasCustomer': false,
      })), 'مشاركة الملف'),
    ]) {
      testWidgets('$what: the shared text carries no phone number', (WidgetTester tester) async {
        final List<String> launched = <String>[];
        const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
        tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
          if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
          return true;
        });
        addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
        await _pump(tester, page);
        await tester.tap(find.byTooltip(tooltip));
        await _settle(tester);
        expect(launched, hasLength(1), reason: 'the share opened WhatsApp, or nothing below proves anything');
        final String text = Uri.parse(launched.single).queryParameters['text'] ?? '';
        expect(text, isNotEmpty);
        expect(text, isNot(contains('للتواصل')));
        expect(text, isNot(contains('552160051')));
        await tester.pump(const Duration(seconds: 5));
      });
    }

    testWidgets('A LISTING\'S VIEWS: the API serves no count (listingJsonFromApi reads 0), so no eye and no «0 مشاهدة»; a count '
        'there is, drawn (the control)', (WidgetTester tester) async {
      for (final int views in <int>[0, 7]) {
        await _pump(tester, ListingPage(listing: _listing(owner: _publisher, views: views)));
        await _settle(tester);
        expect(<int>[find.text('$views مشاهدة').evaluate().length, find.byIcon(Icons.visibility_outlined).evaluate().length],
            views > 0 ? <int>[1, 1] : <int>[0, 0], reason: '$views');
      }
    });

    // S-C3 (gen4 a8ee3e11): the detail carries the seller's name and picture, so the line that opens their profile shows.
    testWidgets('A LISTING\'S SELLER LINE: their picture when the detail carries one, else the shop icon; no name, no line',
        (WidgetTester tester) async {
      final Finder line = find.byKey(const ValueKey<String>('listingPublisherProfile'));
      final Finder avatar = find.byKey(const ValueKey<String>('listingPublisherAvatar'));
      await _pump(tester, ListingPage(listing: _listing(picture: 'https://img.test/seller.jpg')));
      await _settle(tester);
      expect(find.descendant(of: line, matching: find.text('المعلن: \u2068مورد\u2069')), findsOneWidget);
      expect(tester.widget<RemoteAvatar>(avatar).url, 'https://img.test/seller.jpg');
      expect(find.descendant(of: line, matching: find.byIcon(Icons.storefront_outlined)), findsNothing);

      await _pump(tester, ListingPage(key: UniqueKey(), listing: _listing()));
      await _settle(tester);
      expect(avatar, findsNothing);
      expect(find.descendant(of: line, matching: find.byIcon(Icons.storefront_outlined)), findsOneWidget);

      await _pump(tester, ListingPage(key: UniqueKey(), listing: _listing(seller: '', picture: 'https://img.test/seller.jpg')));
      await _settle(tester);
      expect(line, findsNothing, reason: 'a seller the profile no longer shows (deleted or suspended: no name) has no line');
    });

    testWidgets("A CONTRACTOR'S PROFILE seen by a guest: no contact bar (a guest has hired nobody: the owner, 8 Dec 2026)", (WidgetTester tester) async {
      await _pump(tester, EachWorkerPage(worker: UserModel.fromJson(<String, dynamic>{
        'apiId': _me, 'phone': _customer, 'name': 'مقاول الاختبار', 'wasCustomer': false,
      })), guest: true, hired: false);
      expect(find.text('مقاول الاختبار'), findsWidgets, reason: 'CONTROL: the profile is drawn');
      expect(_bar(), <int>[0, 0, 0]);
    });
  });

  // The owner, 14 Nov 2026: «Show the publisher's stars on the property page and the goods page».
  group('THE PUBLISHER\'S STARS on an advert\'s page', () {
    Map<String, dynamic> card(int count, double? avg) => <String, dynamic>{
          'overall': <String, dynamic>{'count': count, 'avg': avg},
          'project': <String, dynamic>{'count': count, 'avg': avg},
          'property': <String, dynamic>{'count': 0, 'avg': null},
          'good': <String, dynamic>{'count': 0, 'avg': null},
        };
    final List<(String, Widget Function(Object?), String, String)> pages = <(String, Widget Function(Object?), String, String)>[
      ('A PROPERTY', (Object? s) => PropertyPage(property: _property(stars: s)), 'propertyPublisherProfile', 'propertyPublisherStars'),
      ('A LISTING', (Object? s) => ListingPage(listing: _listing(stars: s)), 'listingPublisherProfile', 'listingPublisherStars'),
    ];
    for (final (String what, Widget Function(Object?) page, String row, String starsKey) in pages) {
      testWidgets('$what: the overall, its stars and how many, inside the row that opens the profile; «none yet» at none; nothing when '
          'the detail carried no card', (WidgetTester tester) async {
        final Finder stars = find.byKey(ValueKey<String>(starsKey));
        await _pump(tester, page(card(3, 4.3)));
        expect(find.descendant(of: find.byKey(ValueKey<String>(row)), matching: stars), findsOneWidget, reason: 'inside the row whose tap opens the profile');
        expect(<int>[
          find.descendant(of: stars, matching: find.text('4.3')).evaluate().length,
          find.descendant(of: stars, matching: find.text('(3 تقييمات)')).evaluate().length,
          find.descendant(of: stars, matching: find.byIcon(Icons.star)).evaluate().length,
          find.descendant(of: stars, matching: find.byIcon(Icons.star_half)).evaluate().length,
        ], <int>[1, 1, 4, 1], reason: '$what: 4.3 is four stars and a half');
        await _pump(tester, page(card(1, 5)));
        expect(find.descendant(of: stars, matching: find.text('(تقييم واحد)')), findsOneWidget);
        await _pump(tester, page(card(0, null)));
        expect(find.descendant(of: stars, matching: find.text('لا توجد تقييمات بعد')), findsOneWidget, reason: '$what: never «0.0»');
        await _pump(tester, page(null));
        expect(stars, findsNothing, reason: '$what: a card the detail did not carry is not drawn as zero');
      });
    }
  });
}
