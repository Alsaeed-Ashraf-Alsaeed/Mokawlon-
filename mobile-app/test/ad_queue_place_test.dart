// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E2b, THE ADVERTS' QUEUE (the G7 lesson): the advert's page publishes its district and the maps link the advertiser typed
// the moment a moderator approves it, so the moderator reads both first. I10's row carries them (`districtId`, `districtRaw`,
// `locationUrl`, ad-queue-place.db.test.ts on the server); the queue reader maps them, and the page opened with the decision bar
// draws «الحي: …» and «رابط الموقع: …». The public page, and a page opened without the bar, draw neither. Every value is written out
// here by hand.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/sponsored_ad_page.dart';
import 'package:real_state/ui/widgets/moderation/review_decision_bar.dart';
import 'sponsored_chat_support.dart';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const String _listed = '01a0c1d2-0000-7000-8000-0000000ae001';
const String _typed = '01a0c1d2-0000-7000-8000-0000000ae002';
const String _none = '01a0c1d2-0000-7000-8000-0000000ae003';
const String _older = '01a0c1d2-0000-7000-8000-0000000ae004';
const String _link = 'https://maps.example/البناء?q=24.7,46.6';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 41, 'cityId': 7, 'name': 'الملقا'}],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
};

/// I10's row (AD_VIEW plus the publisher), with the place as given; [place] null leaves the three keys out (a server before E2b).
Map<String, dynamic> _row(String id, Map<String, dynamic>? place) => <String, dynamic>{
      'id': id, 'slug': 'ad-$id', 'title': 'إعلان التجربة', 'details': 'تفاصيل الإعلان', 'kind': 'offering', 'priceText': '',
      'price': null, 'status': 'pending', 'reviewNote': '', 'isActive': true, 'ownerVisible': true, 'cityId': 7,
      'tradeIds': <int>[3], 'photos': <Object>[], 'views': 0, 'postedAt': '2026-12-01T10:00:00.000Z', 'expiresAt': null,
      'contactPhone': null, 'publisherId': '01a0c1d2-0000-7000-8000-00000000b001', 'publisherName': 'مؤسسة التجربة',
      'publisherImageUrl': null, 'updatedAt': '2026-12-01T10:00:00.000Z', ...?place,
    };

/// I2's body for the same advert once approved: the public page publishes the three.
Map<String, dynamic> _public(String id) => <String, dynamic>{
      'id': id, 'slug': 'ad-$id', 'title': 'إعلان التجربة', 'details': 'تفاصيل الإعلان', 'kind': 'offering', 'cityId': 7,
      'regionId': 1, 'districtId': 41, 'districtRaw': '', 'price': null, 'priceText': '', 'postedAt': '2026-12-01T10:00:00.000Z',
      'expiresAt': '2026-12-31T10:00:00.000Z', 'coverImage': null, 'tradeIds': <int>[3], 'publisherName': 'مؤسسة التجربة',
      'locationUrl': _link, 'images': <String>[],
    };

ApiClient _client() => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31),
          refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        final String path = req.url.path.replaceFirst('/api/v1', '');
        if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
        if (path == '/trades') return http.Response(jsonEncode(_trades), 200, headers: _json);
        if (path == '/admin/ads') {
          return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[
            _row(_listed, <String, dynamic>{'districtId': 41, 'districtRaw': '', 'locationUrl': _link}),
            _row(_typed, <String, dynamic>{'districtId': null, 'districtRaw': 'حي قديم، خلف السوق', 'locationUrl': ''}),
            _row(_none, <String, dynamic>{'districtId': null, 'districtRaw': '', 'locationUrl': ''}),
            _row(_older, null),
          ], 'nextCursor': null}), 200, headers: _json);
        }
        if (path == '/ads/$_listed') return http.Response(jsonEncode(_public(_listed)), 200, headers: _json);
        return http.Response('{"error":{"code":"not_found"}}', 404, headers: _json);
      }),
    );

Future<List<SponsoredAd>> _queue() {
  final ApiClient c = _client();
  return AdQueueApi(c, PlacesApi(c), TradesApi(c)).pending();
}

Future<SponsoredAd?> _publicAd() {
  final ApiClient c = _client();
  return SponsoredAdsApi(c, PlacesApi(c), TradesApi(c)).fetchById(_listed);
}

/// The advert's page, as the queue opens it ([withBar]: the decision bar under it) or as anywhere else does.
Future<void> _pumpPage(WidgetTester tester, SponsoredAd ad, {required bool withBar}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  // Nobody bound to the cubit: the page asks no server whether the advert is the viewer's, and counts no opening.
  userPhone = '';
  isGuestUser = false;
  final SponsoredCubit sponsored = SponsoredCubit();
  final UsersCubit users = UsersCubit();
  final ChatCubit chat = openChatCubit();
  addTearDown(sponsored.close);
  addTearDown(users.close);
  addTearDown(chat.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          // A fresh page each pump: the page keeps the advert it was built with ([SponsoredAdPage.ad]), as a pushed route does.
          child: SponsoredAdPage(
            key: UniqueKey(),
            ad: ad,
            reviewBar: withBar
                ? ReviewDecisionBar(onApprove: () async => false, onReject: () async => false, check: kSponsoredNoPropertyCheck)
                : null,
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
  });

  test('THE QUEUE READER: a listed district by its catalogue name, a typed one by its words, the maps link as typed; none, and a row from a server before E2b, are empty', () async {
    final Map<String, SponsoredAd> ads = <String, SponsoredAd>{for (final SponsoredAd a in await _queue()) a.id: a};
    List<String> place(String id) => <String>[ads[id]!.districtName, ads[id]!.locationUrl];
    expect(place(_listed), <String>['الملقا', _link]);
    expect(place(_typed), <String>['حي قديم، خلف السوق', '']);
    expect(place(_none), <String>['', '']);
    expect(place(_older), <String>['', '']);
  });

  test('THE PUBLIC READ fills neither, though I2 publishes both: only the queue does', () async {
    final SponsoredAd? ad = await _publicAd();
    expect(ad, isNotNull, reason: 'CONTROL: the public advert was read');
    expect(<String>[ad!.title, ad.districtName, ad.locationUrl], <String>['إعلان التجربة', '', '']);
  });

  testWidgets('OPENED FROM THE QUEUE, with the decision bar: «الحي: …» and «رابط الموقع: …», each only when it holds something', (WidgetTester tester) async {
    final Map<String, SponsoredAd> ads = <String, SponsoredAd>{
      for (final SponsoredAd a in await tester.runAsync(_queue) ?? const <SponsoredAd>[]) a.id: a,
    };
    await _pumpPage(tester, ads[_listed]!, withBar: true);
    expect(find.byType(ReviewDecisionBar), findsOneWidget, reason: 'CONTROL: the page is the queue\'s, with its bar');
    expect(find.text('الحي: الملقا'), findsOneWidget);
    expect(find.text('رابط الموقع: $_link'), findsOneWidget);

    await _pumpPage(tester, ads[_typed]!, withBar: true);
    expect(find.text('الحي: حي قديم، خلف السوق'), findsOneWidget);
    expect(find.textContaining('رابط الموقع'), findsNothing, reason: 'an advert with no link says nothing about one');

    await _pumpPage(tester, ads[_none]!, withBar: true);
    expect(<int>[find.textContaining('الحي:').evaluate().length, find.textContaining('رابط الموقع').evaluate().length], <int>[0, 0]);
  });

  testWidgets('WITHOUT THE BAR (a history row, the public page): neither line, though the queue\'s advert holds both', (WidgetTester tester) async {
    final SponsoredAd queued = (await tester.runAsync(_queue))!.firstWhere((SponsoredAd a) => a.id == _listed);
    expect(<String>[queued.districtName, queued.locationUrl], <String>['الملقا', _link], reason: 'CONTROL: the advert holds both');
    await _pumpPage(tester, queued, withBar: false);
    expect(find.text('إعلان التجربة'), findsWidgets, reason: 'CONTROL: the page is drawn');
    expect(<int>[find.textContaining('الحي:').evaluate().length, find.textContaining('رابط الموقع').evaluate().length], <int>[0, 0]);

    final SponsoredAd? public = await tester.runAsync<SponsoredAd?>(_publicAd);
    await _pumpPage(tester, public!, withBar: false);
    expect(<int>[find.textContaining('الحي:').evaluate().length, find.textContaining('رابط الموقع').evaluate().length], <int>[0, 0]);
  });
}
