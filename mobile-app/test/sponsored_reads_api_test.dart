// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The group of sponsored adverts and one advert over the API (P-27): I1 read as whoever is signed in (the
// signing itself is store_choices'), each card the model the boards draw — the city by name, the
// trades by label, the price as text, the cover as its one photograph, live, no publisher, no
// number; I2 the whole advert, 404 none. The cubit reads the group and one advert through the seam,
// and reads the group again when the server's block list moves — held, loading, or still showing
// cards after a failed read. An advert between the listings of a board opens a card
// that is not the whole advert by reading it first; the page draws no contact buttons without a
// number and no publisher card where the publisher is withheld.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'sponsored_chat_support.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/widgets/sponsored/board_ads.dart';
import 'package:shared_preferences/shared_preferences.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _id = '01a0c1d2-0000-7000-8000-00000000ad01';
const String _id2 = '01a0c1d2-0000-7000-8000-00000000ad02';
// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _typed = '+966552160052';

Tokens _live() => Tokens(accountId: 'a', accessToken: 'acc', accessExpiresAt: DateTime.utc(2099), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2099));

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}, <String, dynamic>{'id': 9, 'label': 'كهرباء'}],
};

Map<String, dynamic> _card(String id,
        {int? cityId = 7, String? cover = 'https://files.example.invalid/ads/c.webp', Object? end = '2099-01-01T00:00:00.000Z',
        String? publisher = 'مؤسسة النور'}) =>
    <String, dynamic>{
      // The advertiser's display name (0518; the owner, 25 Nov 2026, item 37): the one thing of them a public advert says.
      if (publisher != null) 'publisherName': publisher,
      'id': id, 'slug': 's-$id', 'title': 'مؤسسة الإنشاءات', 'details': 'خدمات صيانة', 'kind': 'offering', 'cityId': cityId,
      'regionId': null, 'districtId': null, 'districtRaw': '', 'price': 1250, 'priceText': '١٢٥٠ ريال',
      'postedAt': '2026-10-01T10:00:00.000Z', 'expiresAt': end, 'coverImage': cover,
      'tradeIds': <int>[3, 9, 99],
    };

class _Api {
  final List<http.Request> requests = <http.Request>[];

  /// The run's end the wire gives [_id], an ISO instant in UTC as I1 and I2 send it.
  Object? end = '2099-01-01T00:00:00.000Z';

  SponsoredAdsApi reads() {
    final ApiClient client = ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android', tokens: MemoryTokenStore(_live()),
      client: MockClient((http.Request req) async {
        requests.add(req);
        final String p = req.url.path;
        if (p.endsWith('/places')) return http.Response(jsonEncode(_places), 200, headers: _json);
        if (p.endsWith('/trades')) return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (p.endsWith('/ads/strip')) {
          return http.Response(
              jsonEncode(<Map<String, dynamic>>[_card(_id, end: end), _card(_id2, cityId: null, cover: null, publisher: null)]), 200, headers: _json);
        }
        if (p.endsWith('/ads/$_id')) {
          return http.Response(jsonEncode(<String, dynamic>{
            // A server before S3b (99d19d2d) still sends the number on the detail; the app must not take it.
            ..._card(_id, end: end), 'contactPhone': _typed, 'locationUrl': '',
            'images': <String>['https://files.example.invalid/ads/a.webp', 'https://files.example.invalid/ads/b.webp'],
          }), 200, headers: _json);
        }
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      }),
    );
    return SponsoredAdsApi(client, PlacesApi(client), TradesApi(client));
  }
}

/// The seam as the cubit sees it: strips and adverts answered from lists, each read recorded, a strip
/// read held open ([hold]) or failed ([down]).
class _Reads implements SponsoredAdsReads {
  final List<String> asked = <String>[];
  final Map<String, SponsoredAd> byId = <String, SponsoredAd>{};
  List<SponsoredAd> strip = <SponsoredAd>[];
  Completer<void>? hold;
  Completer<void>? holdAd;
  bool down = false;

  @override
  Future<SponsoredAdsPage> fetchStrip() async {
    asked.add('strip');
    if (hold != null) await hold!.future;
    if (down) throw const ApiException(0, 'network');
    return SponsoredAdsPage(ads: List<SponsoredAd>.of(strip), cursor: null, exhausted: true);
  }

  @override
  Future<SponsoredAd?> fetchById(String id) async {
    asked.add('ad $id');
    if (holdAd != null) await holdAd!.future;
    return byId[id];
  }
}

/// M1–M3 for the block list's signal: every change taken.
class _Blocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

SponsoredAd _ad(String id, {String contact = '', String publisher = '', String title = 'مؤسسة الإنشاءات', String name = ''}) => SponsoredAd(
      id: id, title: title, details: 'خدمات صيانة', publisherPhone: publisher, publisherName: name,
      date: '2026-10-01T10:00:00.000Z', contactPhone: contact, status: SponsoredAdStatus.approved,
      expiresAt: '2099-01-01T00:00:00.000Z');

SponsoredCubit _cubit(_Reads reads) =>
    SponsoredCubit()..adsReads = reads;

// The chat cubit sits ABOVE the app, as the shell's does, so a page the strip pushes finds it.
Future<void> _pump(WidgetTester tester, Widget child) => tester.pumpWidget(
      BlocProvider<ChatCubit>.value(
        value: openChatCubit(),
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            locale: const Locale('ar'),
            home: Directionality(textDirection: TextDirection.rtl, child: child),
          ),
        ),
      ),
    );

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('I1 and I2 (SponsoredAdsApi)', () {
    test("I1: the group, as many as the server's cap (30); each card the city by name, the trades by label, the price as text, the cover as its photograph, live, with the advertiser's NAME and no number or picture", () async {
      final _Api api = _Api();
      final SponsoredAdsPage page = await api.reads().fetchStrip();
      final http.Request get = api.requests.singleWhere((http.Request r) => r.url.path.endsWith('/ads/strip'));
      expect(get.url.queryParameters['limit'], '30', reason: "the server's cap is thirty (STRIP_MAX); a literal, so a change to the constant is seen here");
      expect(SponsoredAdsReads.groupSize, 30);
      expect(page.ads.map((SponsoredAd a) => a.id), <String>[_id, _id2]);
      final SponsoredAd a = page.ads.first;
      expect(<Object?>[a.title, a.location, a.services, a.price, a.images, a.date],
          <Object?>['مؤسسة الإنشاءات', 'الرياض', <String>['سباكة', 'كهرباء'], '١٢٥٠ ريال', <String>['https://files.example.invalid/ads/c.webp'], '2026-10-01T10:00:00.000Z']);
      expect(a.isLive, isTrue, reason: 'I1 serves only what is live, and the strip draws only what is live');
      // The name the API gives, and nothing else of the publisher: no phone, no picture, no number to dial.
      expect(<String>[a.publisherPhone, a.publisherName, a.publisherLabel, a.publisherImageUrl, a.contactPhone, a.callablePhone],
          <String>['', 'مؤسسة النور', 'مؤسسة النور', '', '', '']);
      final SponsoredAd b = page.ads.last;
      expect(<String>[b.publisherName, b.publisherLabel], <String>['', 'أحد المستخدمين'], reason: 'a card whose publisher the API gives no name (an older server)');
      expect(<Object?>[b.location, b.images], <Object?>['', <String>[]], reason: 'a national placement, and a card with no cover');
    });

    test('I2: the whole advert — every photograph, and NO number even from a server that still sends one (S3b); none (404) is null; a strip card is not whole, and no view is counted', () async {
      final _Api api = _Api();
      final SponsoredAdsApi reads = api.reads();
      final SponsoredAd? whole = await reads.fetchById(_id);
      expect(<Object?>[whole?.contactPhone, whole?.callablePhone, whole?.images.length, whole?.publisherName, whole?.publisherPhone],
          <Object?>['', '', 2, 'مؤسسة النور', ''],
          reason: "the fixture's detail still carries the number (a server before S3b): the app does not take it");
      expect(api.requests.last.headers['authorization'], isNull, reason: 'one advert is the same for everybody');
      expect(await reads.fetchById('01a0c1d2-0000-7000-8000-00000000dead'), isNull);
    });
  });

  test("I1 AND I2, THE RUN'S END (R22-RN-1): the wire's instant is the device's local stamp of it, as «إعلاناتي»'s, so a "
      'card that ended a minute ago leaves the strip and one ending in an hour stays; I2 the same', () async {
    final DateTime ended = DateTime.now().toUtc().subtract(const Duration(minutes: 1));
    final _Api api = _Api()..end = ended.toIso8601String();
    final SponsoredAd card = (await api.reads().fetchStrip()).ads.first;
    expect(<Object?>[card.expiresAt, card.isExpired, card.isLive], <Object?>[ended.toLocal().toString(), true, false]);
    expect((await api.reads().fetchById(_id))?.isExpired, isTrue);
    final SponsoredCubit cubit = _cubit(_Reads())..adsReads = api.reads();
    addTearDown(cubit.close);
    await cubit.loadStrip();
    expect(cubit.visibleStrip.map((SponsoredAd a) => a.id), <String>[_id2], reason: 'the ended card is not drawn');

    final DateTime running = DateTime.now().toUtc().add(const Duration(hours: 1));
    api.end = running.toIso8601String();
    final SponsoredAd later = (await api.reads().fetchStrip()).ads.first;
    expect(<Object?>[later.expiresAt, later.isLive], <Object?>[running.toLocal().toString(), true]);
    api.end = null;
    expect((await api.reads().fetchStrip()).ads.first.expiresAt, '', reason: 'none: never ends, as before');
  });

  group('THE CUBIT, through the seam', () {
    test('the strip is read through the seam and drawn as the store answered it; one advert too', () async {
      final _Reads reads = _Reads()..strip = <SponsoredAd>[_ad(_id)];
      reads.byId[_id] = _ad(_id, contact: _typed);
      final SponsoredCubit cubit = _cubit(reads);
      addTearDown(cubit.close);
      await cubit.loadStrip();
      expect(cubit.visibleStrip.map((SponsoredAd a) => a.id), <String>[_id]);
      expect((await cubit.loadById(_id))?.contactPhone, _typed);
      expect(reads.asked, <String>['strip', 'ad $_id']);
    });

    group('THE STRIP, read again when the server\'s block list moves', () {
      setUp(() async {
        BlockedUsers.instance.remoteForTesting = _Blocks();
        await BlockedUsers.instance.load(owner: _me);
      });

      test('loaded: read again; nothing loaded: nothing read; a closed cubit hears nothing', () async {
        final _Reads reads = _Reads()..strip = <SponsoredAd>[_ad(_id)];
        final SponsoredCubit cubit = _cubit(reads)..bind(_me);
        final _Reads idleReads = _Reads();
        final SponsoredCubit idle = _cubit(idleReads)..bind(_me);
        await cubit.loadStrip();
        reads.asked.clear();
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b1', ownerPhone: _me);
        await pumpEventQueue();
        expect(reads.asked, <String>['strip']);
        expect(idleReads.asked, isEmpty);

        await cubit.close();
        await idle.close();
        reads.asked.clear();
        await BlockedUsers.instance.unblock('01a0c1d2-0000-7000-8000-0000000000b1', ownerPhone: _me);
        await pumpEventQueue();
        expect(reads.asked, isEmpty);
      });

      test('a read still out — which may have been answered before the move — is followed by another', () async {
        final _Reads reads = _Reads()..hold = Completer<void>();
        final SponsoredCubit cubit = _cubit(reads)..bind(_me);
        addTearDown(cubit.close);
        final Future<void> first = cubit.loadStrip();
        await pumpEventQueue();
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b2', ownerPhone: _me);
        final Completer<void> hold = reads.hold!;
        reads.hold = null;
        hold.complete();
        await first;
        await pumpEventQueue();
        expect(reads.asked, <String>['strip', 'strip']);
      });

      test('cards still on screen after a failed read are read again — the failure drops its mark, not its cards', () async {
        final _Reads reads = _Reads()..strip = <SponsoredAd>[_ad(_id)];
        final SponsoredCubit cubit = _cubit(reads)..bind(_me);
        addTearDown(cubit.close);
        await cubit.loadStrip();
        reads.down = true;
        await cubit.loadStrip(reset: true);
        expect(cubit.visibleStrip, hasLength(1), reason: 'the cards stay after the failure, or this proves nothing');
        reads
          ..down = false
          ..asked.clear();
        await BlockedUsers.instance.block('01a0c1d2-0000-7000-8000-0000000000b3', ownerPhone: _me);
        await pumpEventQueue();
        expect(reads.asked, <String>['strip']);
      });
    });
  });

  group('THE ADVERT IN A BOARD AND THE PAGE, on the new backend', () {
    /// The first advert of the group, drawn as a board draws it between its listings.
    Future<void> pumpStrip(WidgetTester tester, SponsoredCubit sponsored) async {
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: Scaffold(body: BoardAdTile(ad: sponsored.visibleStrip.first, padding: EdgeInsets.zero)),
        ),
      );
      await tester.pump();
    }

    testWidgets('a card that is not the whole advert is read (I2) before the page opens, and the page draws the whole one', (WidgetTester tester) async {
      final _Reads reads = _Reads()..strip = <SponsoredAd>[_ad(_id)];
      reads.byId[_id] = _ad(_id, contact: _typed, title: 'مؤسسة الإنشاءات الكاملة');
      final SponsoredCubit sponsored = _cubit(reads);
      addTearDown(sponsored.close);
      await tester.runAsync(() => sponsored.loadStrip());
      await pumpStrip(tester, sponsored);
      await tester.tap(find.text('مؤسسة الإنشاءات').first);
      await tester.runAsync(() => pumpEventQueue());
      await tester.pumpAndSettle();
      expect(reads.asked, contains('ad $_id'));
      expect(find.byType(SponsoredAdPage), findsOneWidget);
      expect(find.text('مؤسسة الإنشاءات الكاملة'), findsWidgets);
      expect(<int>[find.text('مراسلة').evaluate().length, find.text('اتصال').evaluate().length], <int>[1, 0],
          reason: 'the whole advert: «مراسلة» by the advert, and no call though it carries a number');
    });

    testWidgets('A SECOND TAP while the advert is being read is ignored: one read, one page', (WidgetTester tester) async {
      final _Reads reads = _Reads()..strip = <SponsoredAd>[_ad(_id)];
      reads.byId[_id] = _ad(_id, contact: _typed);
      final SponsoredCubit sponsored = _cubit(reads);
      addTearDown(sponsored.close);
      await tester.runAsync(() => sponsored.loadStrip());
      await pumpStrip(tester, sponsored);
      reads.holdAd = Completer<void>();
      await tester.tap(find.text('مؤسسة الإنشاءات').first);
      await tester.pump();
      await tester.tap(find.text('مؤسسة الإنشاءات').first);
      await tester.pump();
      final Completer<void> hold = reads.holdAd!;
      reads.holdAd = null;
      hold.complete();
      await tester.runAsync(() => pumpEventQueue());
      await tester.pumpAndSettle();
      expect(reads.asked.where((String a) => a == 'ad $_id'), hasLength(1));
      expect(find.byType(SponsoredAdPage), findsOneWidget);
    });

    testWidgets('a card whose advert is gone opens nothing', (WidgetTester tester) async {
      final _Reads reads = _Reads()..strip = <SponsoredAd>[_ad(_id)];
      final SponsoredCubit sponsored = _cubit(reads);
      addTearDown(sponsored.close);
      await tester.runAsync(() => sponsored.loadStrip());
      await pumpStrip(tester, sponsored);
      await tester.tap(find.text('مؤسسة الإنشاءات').first);
      await tester.runAsync(() => pumpEventQueue());
      await tester.pumpAndSettle();
      expect(reads.asked, contains('ad $_id'));
      expect(find.byType(SponsoredAdPage), findsNothing);
      expect(sponsored.visibleStrip, isEmpty, reason: 'a gone advert leaves the group at once, so no board draws it again');
      // The toast's own four seconds run out before the test ends.
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });

    Future<void> pumpPage(WidgetTester tester, SponsoredAd ad) async {
      final SponsoredCubit sponsored = _cubit(_Reads());
      final UsersCubit users = UsersCubit();
      addTearDown(sponsored.close);
      addTearDown(users.close);
      await _pump(
        tester,
        MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdPage(ad: ad),
        ),
      );
      await tester.pump();
    }

    testWidgets("no number: «مراسلة» alone, no call or WhatsApp; the advertiser's name and no more (no phone, no profile to open)", (WidgetTester tester) async {
      await pumpPage(tester, _ad(_id, name: 'مؤسسة النور'));
      expect(find.text('مراسلة'), findsOneWidget);
      expect(find.text('اتصال'), findsNothing);
      expect(find.text('واتساب'), findsNothing);
      expect(find.text('مؤسسة النور'), findsOneWidget, reason: 'the page says who is advertising');
      expect(find.text('أحد المستخدمين'), findsNothing);
      expect(find.text('مؤسسة الإنشاءات'), findsWidgets, reason: 'the page drew, or this proves nothing');
    });

    testWidgets('a number typed draws neither button — contact is through the app only (owner, 10 Nov 2026): «مراسلة» alone', (WidgetTester tester) async {
      await pumpPage(tester, _ad(_id, contact: _typed, publisher: _typed));
      expect(<int>[find.text('مراسلة').evaluate().length, find.text('اتصال').evaluate().length, find.text('واتساب').evaluate().length], <int>[1, 0, 0]);
    });
  });
}
