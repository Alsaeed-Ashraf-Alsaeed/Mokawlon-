// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The sponsored strip and one advert over the API (P-27): I1 read as whoever is signed in (the
// signing itself is store_choices'), each card the model the strip draws — the city by name, the
// trades by label, the price as text, the cover as its one photograph, live, no publisher, no
// number; I2 the whole advert, 404 none. The cubit reads the strip and one advert through the seam,
// counts no view where the store counts none, and reads the strip again when the server's block
// list moves — held, loading, or still showing cards after a failed read. The strip opens a card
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
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/sponsored_ads_firestore.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/widgets/sponsored/sponsored_strip.dart';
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
        {int? cityId = 7, String? cover = 'https://files.example.invalid/ads/c.webp', Object? end = '2099-01-01T00:00:00.000Z'}) =>
    <String, dynamic>{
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
              jsonEncode(<Map<String, dynamic>>[_card(_id, end: end), _card(_id2, cityId: null, cover: null)]), 200, headers: _json);
        }
        if (p.endsWith('/ads/$_id')) {
          return http.Response(jsonEncode(<String, dynamic>{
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
  _Reads({this.whole = false});
  final bool whole;
  final List<String> asked = <String>[];
  final Map<String, SponsoredAd> byId = <String, SponsoredAd>{};
  List<SponsoredAd> strip = <SponsoredAd>[];
  Completer<void>? hold;
  Completer<void>? holdAd;
  bool down = false;

  @override
  bool get cardsAreWhole => whole;
  @override
  bool get countsViews => false;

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

/// Firestore, which no public read may reach on the API path — and whose view counter must not move.
/// Each call is recorded before it is refused, so a call caught by the caller is still seen.
class _NoFirestore implements SponsoredAdsFirestore {
  final List<Symbol> asked = <Symbol>[];
  @override
  dynamic noSuchMethod(Invocation invocation) {
    asked.add(invocation.memberName);
    throw StateError('Firestore was asked: ${invocation.memberName}');
  }
}

/// Firestore holding one document, in any state — what a Firestore row of the inbox names (a Firebase build's; an API
/// row's names the API's id, read as P-31 reads it).
class _OneDoc implements SponsoredAdsFirestore {
  _OneDoc(this.doc);
  final SponsoredAd doc;
  final List<String> asked = <String>[];
  @override
  Future<SponsoredAd?> fetchById(String id) async {
    asked.add(id);
    return id == doc.id ? doc : null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => throw StateError('Firestore was asked: ${invocation.memberName}');
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// M1–M3 for the block list's signal: every change taken.
class _Blocks implements BlockedRemote {
  @override
  bool get holdsTheList => true;
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

SponsoredAd _ad(String id, {String contact = '', String publisher = '', String title = 'مؤسسة الإنشاءات'}) => SponsoredAd(
      id: id, title: title, details: 'خدمات صيانة', publisherPhone: publisher, publisherName: '',
      date: '2026-10-01T10:00:00.000Z', contactPhone: contact, status: SponsoredAdStatus.approved,
      expiresAt: '2099-01-01T00:00:00.000Z');

SponsoredCubit _cubit(_Reads reads) =>
    SponsoredCubit(adsFirestore: _NoFirestore(), notificationsFirestore: _Bell())..adsReads = reads;

Future<void> _pump(WidgetTester tester, Widget child) => tester.pumpWidget(
      ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          locale: const Locale('ar'),
          home: Directionality(textDirection: TextDirection.rtl, child: child),
        ),
      ),
    );

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('I1 and I2 (SponsoredAdsApi)', () {
    test('I1: the strip, as many as the carousel shows; each card the city by name, the trades by label, the price as text, the cover as its photograph, live, with no publisher and no number', () async {
      final _Api api = _Api();
      final SponsoredAdsPage page = await api.reads().fetchStrip();
      final http.Request get = api.requests.singleWhere((http.Request r) => r.url.path.endsWith('/ads/strip'));
      expect(get.url.queryParameters['limit'], '${SponsoredAdsFirestore.stripSize}');
      expect(page.ads.map((SponsoredAd a) => a.id), <String>[_id, _id2]);
      final SponsoredAd a = page.ads.first;
      expect(<Object?>[a.title, a.location, a.services, a.price, a.images, a.date],
          <Object?>['مؤسسة الإنشاءات', 'الرياض', <String>['سباكة', 'كهرباء'], '١٢٥٠ ريال', <String>['https://files.example.invalid/ads/c.webp'], '2026-10-01T10:00:00.000Z']);
      expect(a.isLive, isTrue, reason: 'I1 serves only what is live, and the strip draws only what is live');
      expect(<String>[a.publisherPhone, a.publisherName, a.contactPhone, a.callablePhone], <String>['', '', '', '']);
      final SponsoredAd b = page.ads.last;
      expect(<Object?>[b.location, b.images], <Object?>['', <String>[]], reason: 'a national placement, and a card with no cover');
    });

    test('I2: the whole advert — the number typed and every photograph; none (404) is null; a strip card is not whole, and no view is counted', () async {
      final _Api api = _Api();
      final SponsoredAdsApi reads = api.reads();
      final SponsoredAd? whole = await reads.fetchById(_id);
      expect(<Object?>[whole?.contactPhone, whole?.callablePhone, whole?.images.length], <Object?>[_typed, _typed, 2]);
      expect(api.requests.last.headers['authorization'], isNull, reason: 'one advert is the same for everybody');
      expect(await reads.fetchById('01a0c1d2-0000-7000-8000-00000000dead'), isNull);
      expect(<bool>[reads.cardsAreWhole, reads.countsViews], <bool>[false, false]);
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
      expect(cubit.cardsAreWhole, isFalse);
    });

    test("A FIRESTORE ROW'S advert is read from Firestore, which named it, in any state — a pending one too, which I2 (live adverts only) would call gone", () async {
      const String firestoreId = 'xYz123FirestoreDoc';
      final SponsoredAd pending = SponsoredAd(
          id: firestoreId, title: 'إعلان قيد المراجعة', details: '', publisherPhone: _me, publisherName: 'السعيد',
          date: '2026-10-01 10:00:00.000', status: SponsoredAdStatus.pending);
      final _OneDoc firestore = _OneDoc(pending);
      final _Reads reads = _Reads();
      final SponsoredCubit cubit = SponsoredCubit(adsFirestore: firestore, notificationsFirestore: _Bell())..adsReads = reads;
      addTearDown(cubit.close);
      expect((await cubit.loadNotified(firestoreId))?.title, 'إعلان قيد المراجعة');
      expect(firestore.asked, <String>[firestoreId]);
      expect(reads.asked, isEmpty, reason: 'I2 was asked for a Firestore id');
    });

    test('A VIEW is neither sent nor marked where the store counts none — Firestore is never asked', () async {
      final _NoFirestore firestore = _NoFirestore();
      final SponsoredCubit cubit = SponsoredCubit(adsFirestore: firestore, notificationsFirestore: _Bell())
        ..adsReads = _Reads()
        ..bind(_me);
      addTearDown(cubit.close);
      await cubit.registerAdView(_ad(_id));
      final SharedPreferences prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool('adViewed|$_id'), isNull);
      expect(firestore.asked, isEmpty, reason: "Firestore's view counter was asked for an API advert");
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

  group('THE STRIP AND THE PAGE, on the new backend', () {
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
          child: const Scaffold(body: SponsoredStrip()),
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
      expect(find.text('اتصال'), findsOneWidget, reason: 'the whole advert carries the number typed');
    });

    testWidgets("a store whose cards are whole (Firestore's) opens the card as it is, reading nothing more", (WidgetTester tester) async {
      final _Reads reads = _Reads(whole: true)..strip = <SponsoredAd>[_ad(_id, contact: _typed)];
      final SponsoredCubit sponsored = _cubit(reads);
      addTearDown(sponsored.close);
      await tester.runAsync(() => sponsored.loadStrip());
      await pumpStrip(tester, sponsored);
      await tester.tap(find.text('مؤسسة الإنشاءات').first);
      await tester.runAsync(() => pumpEventQueue());
      await tester.pumpAndSettle();
      expect(reads.asked, <String>['strip']);
      expect(find.byType(SponsoredAdPage), findsOneWidget);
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
      // The toast's own four seconds, and the strip's dwell, run out before the test ends.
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

    testWidgets('no number, no contact buttons; no publisher, no publisher card', (WidgetTester tester) async {
      await pumpPage(tester, _ad(_id));
      expect(find.text('اتصال'), findsNothing);
      expect(find.text('واتساب'), findsNothing);
      expect(find.text('أحد المستخدمين'), findsNothing);
      expect(find.text('مؤسسة الإنشاءات'), findsWidgets, reason: 'the page drew, or this proves nothing');
    });

    testWidgets('the number typed draws both buttons; a Firestore advert keeps its publisher card', (WidgetTester tester) async {
      await pumpPage(tester, _ad(_id, contact: _typed, publisher: _typed));
      expect(find.text('اتصال'), findsOneWidget);
      expect(find.text('واتساب'), findsOneWidget);
      expect(find.text('أحد المستخدمين'), findsOneWidget, reason: "a Firestore advert names its publisher's account; this one has no name");
    });
  });
}
