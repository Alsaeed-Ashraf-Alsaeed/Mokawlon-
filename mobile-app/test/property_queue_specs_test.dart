// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// PWR5-PQ, THE APP'S HALF. The server now (a) puts everything a waiting property ad publishes on the moderators' queue row (specs, the national
// address, the seller's maps link, «قابل للتفاوض», the extra licence, the written district, the region) and (b) takes every licence NUMBER out
// of the public page, naming the questions in `specLicences` so the page draws each as its badge.
//
// 1. THE ROW REACHES THE PAGE. `PropertyQueueApi` hands the whole row to `propertyJsonFromApi`, which already read every key; held here as the
//    review page draws it, TESTED THE WAY IT HAPPENS: a tap, both doors a moderator could read a waiting advert through answering «not found»,
//    and the page read again (a page above popped), which must keep the row it was opened with. «The moderator opens the page» is not «the
//    moderator sees it» (docs/LESSONS.md).
// 2. A LIVE ADVERT FROM «المنشورة». The only door that answers a moderator is the public one, whose copy serves no FAL, extra licence or spec
//    number: the page's re-read replaced the row and the numbers vanished (review MEDIUM-1). The row's are kept where the copy has none.
// 3. THE BADGE FROM `specLicences`. A viewer reads each licence as a badge; with the number gone from the specs the question's NAME is what
//    the page has, and an older server (none) draws what it drew.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/properties_api.dart' show propertyJsonFromApi;
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:real_state/ui/widgets/moderation/review_decision_bar.dart';
import 'package:real_state/ui/widgets/properties/location_picker.dart' show propertyMapsUrl;
import 'package:real_state/ui/widgets/properties/saved_location_map.dart' show SavedLocationMap;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _moderator = '+966552170074';
const String _id = '01a0c1d2-0000-7000-8000-0000000ac0a1';
const String _live = '01a0c1d2-0000-7000-8000-0000000ac0a2';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 70, 'name': 'النرجس', 'cityId': 7}],
};

const String _maps = 'https://maps.app.goo.gl/PQMARKER';
const String _permit = 'PERMIT-4455', _extra = 'EXTRA-7788', _fal = '1100002222';

/// The seven values a waiting row carries since pwR5-PQ, as the API serialises them.
const Map<String, dynamic> _seven = <String, dynamic>{
  'specs': <String, dynamic>{'finishing': 'لوكس', 'facing': 'أخرى: واجهة جنوبية غربية', 'buildingPermit': _permit},
  'nationalAddress': 'RRRD2929', 'locationUrl': _maps, 'priceNegotiable': true, 'extraLicenseNumber': _extra,
  'districtRaw': 'حي-PQ-قديم', 'regionId': 1,
};

/// A waiting villa of the moderators' queue as G13 serialises it, [more] over it.
Map<String, dynamic> _row({String id = _id, String status = 'pending', Map<String, dynamic> more = const <String, dynamic>{}}) => <String, dynamic>{
      'id': id, 'slug': 'villa-$id', 'title': 'فيلا للمراجعة', 'description': 'وصف البائع كاملًا', 'propertyType': 'villa', 'offerType': 'sale',
      'offerGroup': 'sale', 'price': 1800000, 'area': 400, 'rooms': 6, 'bedrooms': null, 'bathrooms': 4, 'floors': 2, 'status': status,
      'reviewNote': '', 'dealStatus': 'available', 'cityId': 7, 'districtId': null, 'lat': 24.77, 'lng': 46.72, 'contactPhone': null,
      'hasDisputes': false, 'rightsNotes': '', 'adLicenseNumber': '7200000001', 'adLicenseExpiry': '2099-12-31', 'licenceLapsed': false,
      'checks': <String, dynamic>{'adLicenceChecked': true, 'falVerified': false, 'nafathVerified': false, 'falHidden': false},
      'publisherVerified': false, 'advertiserRole': 'owner', 'falLicenseNumber': '', 'photos': <String>['https://files.test/a.webp'],
      'ownerId': '01a0c1d2-0000-7000-8000-00000000b001', 'ownerName': 'مالك التجربة', 'ownerImageUrl': null,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
      ...more,
    };

/// [one]: the moderator's one-row door (PQ-NIT3, `GET /admin/properties/:id`), null for «none» (404); absent, that door is a 404 like any path
/// this fake does not know (an older server). Each of its reads is counted in [said].
ApiClient _client(List<Map<String, dynamic>> Function(String? status) rows, {Map<String, dynamic>? Function(String id)? one, List<String>? said}) => ApiClient(
      baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
      tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
      client: MockClient((http.Request req) async {
        final String path = req.url.path.replaceFirst('/api/v1', '');
        if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
        if (path == '/admin/properties') {
          return http.Response(jsonEncode(<String, dynamic>{'items': rows(req.url.queryParameters['status']), 'nextCursor': null}), 200, headers: _json);
        }
        if (one != null && path.startsWith('/admin/properties/')) {
          said?.add('GET $path');
          final Map<String, dynamic>? row = one(path.substring('/admin/properties/'.length));
          if (row != null) return http.Response(jsonEncode(row), 200, headers: _json);
        }
        return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
      }),
    );

PropertyQueueApi _queue(List<Map<String, dynamic>> Function(String? status) rows) {
  final ApiClient c = _client(rows);
  return PropertyQueueApi(c, PlacesApi(c));
}

// ---------------------------------------------------------------------------------------------------- the page's host

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Owner implements PropertiesOwnerReads {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The two doors a moderator reads an advert through, counted: the seller's own copy answers «not found» to a moderator; the public page
/// answers [publicAnswer] (null: «not found», as for an advert that is still waiting).
class _Properties extends PropertiesCubit {
  _Properties({this.publicAnswer}) : super(propertiesWrites: _Writes(), propertiesOwner: _Owner());
  Property? publicAnswer;
  int mineReads = 0, publicReads = 0;

  @override
  Future<Property?> mineDetail(String id) async {
    mineReads++;
    return null;
  }

  @override
  Future<Property?> loadById(String id) async {
    publicReads++;
    return publicAnswer;
  }

  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

/// The public door answered by hand: each read waits on its own completer, so two may answer out of order (PQ-NIT3).
class _Slow extends _Properties {
  final List<Completer<Property?>> waiting = <Completer<Property?>>[];

  @override
  Future<Property?> loadById(String id) {
    publicReads++;
    final Completer<Property?> c = Completer<Property?>();
    waiting.add(c);
    return c.future;
  }
}

GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _host(WidgetTester tester, Widget home, _Properties properties, {Size screen = const Size(900, 2600)}) async {
  // 900 x 2600 logical and the design size the view's own, so nothing is scaled: the test font draws every letter a full em wide.
  tester.view.physicalSize = screen * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  isGuestUser = false;
  userPhone = _moderator;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  properties.bind(_moderator);
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(properties.close);
  _nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(const SizedBox.shrink());
  // The cubits ABOVE the app, as the real app has them: a page the queue pushes (openPropertyPage) is a route of the navigator, outside `home`.
  await tester.pumpWidget(ScreenUtilInit(
    designSize: screen,
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<ChatCubit>.value(value: chat),
      ],
      child: MaterialApp(
        navigatorKey: _nav,
        home: Directionality(textDirection: TextDirection.rtl, child: home),
      ),
    ),
  ));
  await _frames(tester);
}

/// The page in the PHONE'S FACE: 360 dp wide at the design size of 400 x 800, the app's own font, the text scale given; a tall view so a lazy list
/// builds every section. The test font draws every glyph a full em wide, so a fit is only ever read from a render with the real one.
Future<void> _hostPhone(WidgetTester tester, Widget home, _Properties properties, {double textScale = 1}) async {
  tester.view.physicalSize = const Size(360 * 3, 9000 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  isGuestUser = false;
  userPhone = _moderator;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  properties.bind(_moderator);
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(properties.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<ChatCubit>.value(value: chat),
      ],
      child: MaterialApp(
        builder: (BuildContext context, Widget? child) =>
            MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
        home: Directionality(textDirection: TextDirection.rtl, child: home),
      ),
    ),
  ));
  await _frames(tester);
}

/// An opaque page over the one on top, and taken off again: «the page above popped», which reads the page under it again.
Future<void> _coverAndUncover(WidgetTester tester) async {
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
  await _frames(tester);
  _nav.currentState!.pop();
  await _frames(tester);
}

bool _drawn(Finder f) => f.evaluate().isNotEmpty;

/// What the PUBLIC door serves for the live advert [_live] since pwR5-PQ: the detail with no FAL or extra licence number, no contact number
/// and no licence number of the specs, and the question named in `specLicences`.
Future<Property> _publicCopy(PlacesApi places, {List<String> specLicences = const <String>['buildingPermit'], bool extraLicensed = true}) async {
  final Map<String, dynamic> json = <String, dynamic>{
    'id': _live, 'slug': 'villa-$_live', 'title': 'فيلا منشورة', 'description': 'وصف البائع كاملًا', 'propertyType': 'villa', 'offerType': 'sale',
    'offerGroup': 'sale', 'advertiserRole': 'broker', 'cityId': 7, 'regionId': 1, 'districtId': null, 'districtRaw': 'حي-PQ-قديم',
    'nationalAddress': 'RRRD2929', 'locationUrl': _maps, 'lat': 24.77, 'lng': 46.72, 'area': 400, 'price': 1800000, 'priceNegotiable': true,
    'dealStatus': 'available', 'adLicenseNumber': '7200000001', 'adLicenseExpiry': '2099-12-31', 'falLicenseNumber': '', 'extraLicenseNumber': '',
    'adLicenceChecked': true, 'falVerified': true, 'extraLicensed': extraLicensed, 'hasDisputes': false, 'rightsNotes': '',
    'specs': <String, dynamic>{'finishing': 'لوكس', 'facing': 'أخرى: واجهة جنوبية غربية'}, 'specLicences': specLicences,
    'images': <String>['https://files.test/a.webp'], 'postedAt': '2026-11-01T10:00:00.000Z', 'advertiserName': 'مالك التجربة',
    'advertiserImageUrl': null, 'views': 3, 'takenByYou': false,
  };
  return Property.fromJson(propertyJsonFromApi(json, await places.catalogue(), detail: true), id: _live);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    ModeratorSession.instance.forget();
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    ModeratorSession.instance.forget();
  });

  group('A1: the client reads the seven keys of a row', () {
    test('A ROW WITH ALL SEVEN becomes a Property that holds each: the answers, the flag, the seller\'s link, the address, the extra licence, the written district', () async {
      final PropertyQueueApi api = _queue((_) => <Map<String, dynamic>>[_row(more: _seven)]);
      final Property p = (await api.pending()).single;
      expect(p.specs['finishing'], 'لوكس');
      expect(p.specs['facing'], 'أخرى: واجهة جنوبية غربية', reason: 'a written «أخرى» is an answer');
      expect(p.specs['buildingPermit'], _permit, reason: 'the moderator reads the number on the row');
      expect(p.specs['rooms'], 6, reason: 'the counts still merge into the specs');
      expect(<Object>[p.priceNegotiable, p.nationalAddress, p.locationUrl, p.extraLicenseNumber], <Object>[true, 'RRRD2929', _maps, _extra]);
      expect(p.district, 'حي-PQ-قديم', reason: 'no district of the catalogue: the written one a legacy row holds');
      expect(propertyMapsUrl(locationUrl: p.locationUrl, lat: p.lat, lng: p.lng), _maps, reason: 'the maps button opens the SELLER\'s link, not one built from the pin');
      expect(p.specLicences, isEmpty, reason: 'the row carries the numbers, so no question is named as taken out');
    });

    test('A DISTRICT OF THE CATALOGUE is named by its id, and the written one is only for a row with none', () async {
      final PropertyQueueApi api = _queue((_) => <Map<String, dynamic>>[_row(more: <String, dynamic>{..._seven, 'districtId': 70})]);
      expect((await api.pending()).single.district, 'النرجس');
    });

    test('A SERVER THAT SENDS NONE OF THE SEVEN (an older one) gives the defaults, and no error', () async {
      final PropertyQueueApi api = _queue((_) => <Map<String, dynamic>>[_row()]);
      final Property p = (await api.pending()).single;
      expect(<Object>[p.priceNegotiable, p.nationalAddress, p.locationUrl, p.extraLicenseNumber, p.district], <Object>[false, '', '', '', '']);
      expect(p.specs.containsKey('finishing'), isFalse);
      expect(p.city, 'الرياض', reason: 'CONTROL: the row itself was read');
    });

    test('A MAPS LINK that is no maps host is dropped by the model, as it is on the page: a short link to anywhere is not opened', () async {
      final PropertyQueueApi api = _queue((_) => <Map<String, dynamic>>[_row(more: <String, dynamic>{..._seven, 'locationUrl': 'https://evil.example/x'})]);
      expect((await api.pending()).single.locationUrl, '');
    });
  });

  group('A1b: the public detail names the questions whose numbers it took out', () {
    test('specLicences is read as a list of names, and an older server, a null or a junk list reads as none', () async {
      final PlacesApi places = PlacesApi(_client((_) => const <Map<String, dynamic>>[]));
      expect((await _publicCopy(places)).specLicences, <String>['buildingPermit']);
      expect((await _publicCopy(places, specLicences: const <String>[])).specLicences, isEmpty);
      final PlaceNames names = await places.catalogue();
      for (final Object? junk in <Object?>[null, 'buildingPermit', 7, <Object?>[1, null, '']]) {
        final Property p = Property.fromJson(propertyJsonFromApi(<String, dynamic>{'id': _live, 'title': 't', 'specLicences': junk}, names, detail: true), id: _live);
        expect(p.specLicences, isEmpty, reason: 'a list the server never sends: $junk');
      }
    });

    test('keepModeratorFields puts the row\'s numbers back where the copy has none, and nowhere else', () async {
      final PlacesApi places = PlacesApi(_client((_) => const <Map<String, dynamic>>[]));
      final Property copy = await _publicCopy(places);
      final Property row = Property.fromJson(<String, dynamic>{
        'title': 'فيلا', 'propertyType': 'villa', 'falLicenseNumber': _fal, 'extraLicenseNumber': _extra, 'contactPhone': '+966552160050',
        // The row has two licence answers; the copy names ONE of them: only that one comes back (the other is not the copy's to name).
        'specs': <String, dynamic>{'buildingPermit': _permit, 'municipalLicense': 'M-1', 'finishing': 'عظم'},
      }, id: _live);
      copy.keepModeratorFields(row);
      expect(<String>[copy.falLicenseNumber, copy.extraLicenseNumber, copy.contactPhone], <String>[_fal, _extra, '+966552160050']);
      expect(copy.specs['buildingPermit'], _permit, reason: 'the named licence answer came back');
      expect(copy.specs.containsKey('municipalLicense'), isFalse, reason: 'a licence the copy did not name is not copied');
      expect(copy.specs['finishing'], 'لوكس', reason: 'what the copy HAS is the newer word: the row\'s «عظم» does not overwrite it');
      // A number the copy already has is never overwritten by the row's.
      final Property again = Property.fromJson(<String, dynamic>{'title': 'x', 'falLicenseNumber': 'NEW-FAL', 'specs': <String, dynamic>{'buildingPermit': 'NEW'}, 'specLicences': <String>['buildingPermit']}, id: _live);
      again.keepModeratorFields(row);
      expect(again.falLicenseNumber, 'NEW-FAL');
      expect(again.specs['buildingPermit'], 'NEW');
    });

    test('keepModeratorFields puts NO extra licence number back when the copy says the advert has none (review NIT 4): a stale row\'s number is not drawn over a mark that says no',
        () async {
      final PlacesApi places = PlacesApi(_client((_) => const <Map<String, dynamic>>[]));
      final Property copy = await _publicCopy(places, extraLicensed: false);
      final Property row = Property.fromJson(<String, dynamic>{
        'title': 'فيلا', 'propertyType': 'villa', 'falLicenseNumber': _fal, 'extraLicenseNumber': _extra, 'contactPhone': '+966552160050',
        'specs': <String, dynamic>{'buildingPermit': _permit},
      }, id: _live);
      copy.keepModeratorFields(row);
      expect(copy.extraLicenseNumber, isEmpty, reason: 'the copy\'s own mark says there is no extra licence: the row\'s number is stale');
      // CONTROL: the rest of the keep still ran.
      expect(<String>[copy.falLicenseNumber, copy.contactPhone], <String>[_fal, '+966552160050']);
      expect(copy.specs['buildingPermit'], _permit);
    });
  });

  group('A2: the review page of a WAITING advert draws everything the page will publish', () {
    Future<_Properties> open(WidgetTester tester, Map<String, dynamic> more) async {
      final _Properties doors = _Properties();
      await _host(tester, PropertyQueueApiPage(queue: _queue((_) => <Map<String, dynamic>>[_row(more: more)])), doors);
      await tester.tap(find.text('فيلا للمراجعة'));
      await _frames(tester);
      expect(find.text('اعتماد ونشر'), findsWidgets, reason: 'CONTROL: the review page is open, with the moderator\'s bar');
      return doors;
    }

    testWidgets('THE ANSWERS, THE ADDRESS, «قابل للتفاوض», THE EXTRA LICENCE, THE WRITTEN DISTRICT AND THE MAPS BUTTON ARE ON SCREEN, after both doors answered «not found» and the page read again',
        (WidgetTester tester) async {
      final _Properties doors = await open(tester, _seven);
      void expectAll(String when) {
        for (final String shown in <String>[
          'التشطيب', 'لوكس', 'الواجهة', 'أخرى: واجهة جنوبية غربية', 'رقم رخصة البناء', _permit, 'العنوان الوطني', 'RRRD2929', 'قابل للتفاوض',
          _extra, 'الرياض — حي-PQ-قديم', 'افتح في الخرائط',
        ]) {
          expect(_drawn(find.text(shown)), isTrue, reason: '$when: «$shown» is not on the review page: the moderator would approve it unread');
        }
        // A disclosure row's label is drawn with its colon: «ترخيص إضافي: ».
        expect(_drawn(find.textContaining('ترخيص إضافي')), isTrue, reason: '$when: the extra licence row');
        expect(_drawn(find.byKey(const ValueKey<String>('propertyExtraLicensed'))), isTrue, reason: '$when: the extra licence\'s badge');
        expect(_drawn(find.byKey(const ValueKey<String>('propertySpecLicence-buildingPermit'))), isTrue, reason: '$when: the building permit\'s badge');
        // The map the page draws opens the SELLER's link (a maps host), not one built from the pin: the moderator and the public open one place.
        expect(tester.widget<SavedLocationMap>(find.byType(SavedLocationMap)).mapsUrl, _maps, reason: '$when: the map opens another link than the seller\'s');
      }
      expectAll('opened');
      // The page reads itself again when a page above pops; both doors answer «not found» for an advert that is not live, and the page must
      // keep the row it was opened with.
      await _coverAndUncover(tester);
      expect(doors.mineReads, greaterThan(0), reason: 'CONTROL: the page read again, asking the seller\'s copy');
      expect(doors.publicReads, greaterThan(0), reason: 'CONTROL: and the public page');
      expectAll('read again');
    });

    testWidgets('A SERVER THAT SENDS NONE OF THEM (an older one) draws none: what is on screen above came from the row', (WidgetTester tester) async {
      await open(tester, const <String, dynamic>{});
      for (final String absent in <String>['العنوان الوطني', 'RRRD2929', 'قابل للتفاوض', _extra, 'التشطيب', 'رقم رخصة البناء', _permit, 'حي-PQ-قديم']) {
        expect(find.text(absent), findsNothing, reason: '«$absent» is on a page whose row carried none of it');
      }
      expect(find.textContaining('ترخيص إضافي'), findsNothing);
      expect(find.byKey(const ValueKey<String>('propertyExtraLicensed')), findsNothing);
      expect(find.byKey(const ValueKey<String>('propertySpecLicence-buildingPermit')), findsNothing);
      expect(_drawn(find.text('الرياض')), isTrue, reason: 'CONTROL: the location fact is drawn, with the city alone');
    });
  });

  group('A3: a LIVE advert from «المنشورة» keeps the numbers the row carried after the page reads the public copy', () {
    testWidgets('the FAL and extra licence numbers and the building permit are drawn after the re-read answered the public detail, which has none of them', (WidgetTester tester) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      final ApiClient c = _client((String? status) => status == 'published'
          ? <Map<String, dynamic>>[_row(id: _live, status: 'approved', more: <String, dynamic>{..._seven, 'title': 'فيلا منشورة', 'advertiserRole': 'broker', 'falLicenseNumber': _fal})]
          : const <Map<String, dynamic>>[]);
      final _Properties doors = _Properties(publicAnswer: await _publicCopy(PlacesApi(c)));
      await _host(tester, PropertyQueueApiPage(queue: PropertyQueueApi(c, PlacesApi(c))), doors);
      await tester.tap(find.byKey(const ValueKey<String>('queue-tab-published')));
      await _frames(tester);
      await tester.tap(find.text('فيلا منشورة'));
      await _frames(tester);
      void expectNumbers(String when) {
        for (final String shown in <String>[_permit, _extra, _fal, 'رقم رخصة البناء']) {
          expect(_drawn(find.text(shown)), isTrue, reason: '$when: «$shown» is not on the moderator\'s page');
        }
        expect(_drawn(find.textContaining('رخصة فال')), isTrue, reason: '$when: the broker\'s FAL row');
      }
      expectNumbers('opened from the row');
      await _coverAndUncover(tester);
      expect(doors.publicReads, greaterThan(0), reason: 'CONTROL: the page read the public copy, which carries none of the numbers');
      // THE WRONG-PICK FIXTURE: the copy the door answers has '' for both numbers and no building-permit answer, so a page that took the copy
      // as it came would draw none of the three.
      expectNumbers('after the re-read');
      expect(_drawn(find.byKey(const ValueKey<String>('propertySpecLicence-buildingPermit'))), isTrue, reason: 'the badge, from the copy\'s own list');
    });
  });

  // PQ-NIT3 (the PQ delta review's NIT-3): the numbers the page keeps through its re-read are the advert's NOW, read from the moderator's own
  // door; the row the page opened with may hold one the seller has since changed (a takedown, an edit, a second approval, all while it was open).
  group('A3b (PQ-NIT3): the re-read keeps the moderator door\'s numbers, not the row\'s', () {
    const String permitNew = 'PERMIT-6622', extraNew = 'EXTRA-9911', falNew = '1100003333';
    Map<String, dynamic> listed() => _row(id: _live, status: 'approved', more: <String, dynamic>{..._seven, 'title': 'فيلا منشورة', 'advertiserRole': 'broker', 'falLicenseNumber': _fal});
    Map<String, dynamic> now({String status = 'approved'}) => _row(id: _live, status: status, more: <String, dynamic>{
          ..._seven, 'title': 'فيلا منشورة', 'advertiserRole': 'broker', 'falLicenseNumber': falNew, 'extraLicenseNumber': extraNew,
          'specs': <String, dynamic>{...(_seven['specs'] as Map<String, dynamic>), 'buildingPermit': permitNew},
        });
    // Every door the queue opens the page by: a published row's tile (the default), its «عرض» button, and a waiting row's tile.
    Future<void> openLive(WidgetTester tester, ApiClient c, _Properties doors, {String tab = 'published', bool byView = false}) async {
      ModeratorSession.instance.standing(listed: true, elevated: true);
      await _host(tester, PropertyQueueApiPage(queue: PropertyQueueApi(c, PlacesApi(c))), doors);
      await tester.tap(find.byKey(ValueKey<String>('queue-tab-$tab')));
      await _frames(tester);
      await tester.tap(byView ? find.byKey(const ValueKey<String>('queue-row-view')) : find.text('فيلا منشورة'));
      await _frames(tester);
    }
    void expectShown(List<String> shown, List<String> gone, String when) {
      for (final String n in shown) {
        expect(_drawn(find.text(n)), isTrue, reason: '$when: «$n» is not on the page');
      }
      for (final String n in gone) {
        expect(_drawn(find.text(n)), isFalse, reason: '$when: the stale «$n» is still on the page');
      }
    }

    testWidgets('A NUMBER CHANGED SINCE THE PAGE OPENED: after the re-read the page draws the door\'s FAL, extra licence and building permit, and none of the row\'s', (WidgetTester tester) async {
      final List<String> said = <String>[];
      final ApiClient c = _client((String? status) => status == 'published' ? <Map<String, dynamic>>[listed()] : const <Map<String, dynamic>>[],
          one: (String id) => id == _live ? now() : null, said: said);
      final _Properties doors = _Properties(publicAnswer: await _publicCopy(PlacesApi(c)));
      await openLive(tester, c, doors);
      expectShown(<String>[_permit, _extra, _fal], <String>[permitNew, extraNew, falNew], 'opened from the row');
      expect(said, isEmpty, reason: 'the page asked the door before it was read again');
      await _coverAndUncover(tester);
      expect(said, <String>['GET /admin/properties/$_live'], reason: 'the re-read did not ask the moderator\'s door, once');
      expect(doors.publicReads, greaterThan(0), reason: 'CONTROL: the public copy was read too, and carries none of them');
      expectShown(<String>[permitNew, extraNew, falNew], <String>[_permit, _extra, _fal], 'after the re-read');
    });

    testWidgets('TAKEN DOWN SINCE: the public door answers nothing, the moderator\'s answers the advert as it is now, and the page draws that', (WidgetTester tester) async {
      final ApiClient c = _client((String? status) => status == 'published' ? <Map<String, dynamic>>[listed()] : const <Map<String, dynamic>>[],
          one: (String id) => id == _live ? now(status: 'rejected') : null);
      final _Properties doors = _Properties();
      await openLive(tester, c, doors);
      await _coverAndUncover(tester);
      expect(doors.publicReads, greaterThan(0), reason: 'CONTROL: the public door was asked and answered nothing');
      expectShown(<String>[permitNew, extraNew, falNew], <String>[_permit, _extra, _fal], 'after the re-read');
    });

    testWidgets('THE DOOR ANSWERS NOTHING (an older server, gone): the row\'s numbers, as before; the door was asked', (WidgetTester tester) async {
      final List<String> said = <String>[];
      final ApiClient c = _client((String? status) => status == 'published' ? <Map<String, dynamic>>[listed()] : const <Map<String, dynamic>>[],
          one: (String id) => null, said: said);
      final _Properties doors = _Properties(publicAnswer: await _publicCopy(PlacesApi(c)));
      await openLive(tester, c, doors);
      await _coverAndUncover(tester);
      expect(said, <String>['GET /admin/properties/$_live']);
      expectShown(<String>[_permit, _extra, _fal], <String>[permitNew, extraNew, falNew], 'after a re-read the door could not answer');
    });

    testWidgets('OPENED BY «عرض» UNDER A PUBLISHED ROW: the same re-read, through the moderator\'s door', (WidgetTester tester) async {
      final List<String> said = <String>[];
      final ApiClient c = _client((String? status) => status == 'published' ? <Map<String, dynamic>>[listed()] : const <Map<String, dynamic>>[],
          one: (String id) => id == _live ? now() : null, said: said);
      final _Properties doors = _Properties(publicAnswer: await _publicCopy(PlacesApi(c)));
      await openLive(tester, c, doors, byView: true);
      expectShown(<String>[_permit, _extra, _fal], <String>[permitNew, extraNew, falNew], 'opened by «عرض»');
      await _coverAndUncover(tester);
      expect(said, <String>['GET /admin/properties/$_live'], reason: 'the page «عرض» opened did not ask the moderator\'s door');
      expectShown(<String>[permitNew, extraNew, falNew], <String>[_permit, _extra, _fal], 'after the re-read');
    });

    testWidgets('OPENED FROM «قيد المراجعة»: a waiting advert edited while its page was open draws the new numbers after the re-read', (WidgetTester tester) async {
      final List<String> said = <String>[];
      final Map<String, dynamic> waiting = <String, dynamic>{...listed(), 'status': 'pending'};
      final ApiClient c = _client((String? status) => status == 'pending' ? <Map<String, dynamic>>[waiting] : const <Map<String, dynamic>>[],
          one: (String id) => id == _live ? now(status: 'pending') : null, said: said);
      final _Properties doors = _Properties();
      await openLive(tester, c, doors, tab: 'pending');
      expectShown(<String>[_permit, _extra, _fal], <String>[permitNew, extraNew, falNew], 'opened from the waiting row');
      await _coverAndUncover(tester);
      expect(said, <String>['GET /admin/properties/$_live'], reason: 'the page the waiting row opened did not ask the moderator\'s door');
      expectShown(<String>[permitNew, extraNew, falNew], <String>[_permit, _extra, _fal], 'after the re-read');
    });

    testWidgets('A VIEWER WHO IS NOT A MODERATOR asks no moderator door on a re-read; CONTROL: the same page under a review bar asks it once', (WidgetTester tester) async {
      final List<String> asked = <String>[];
      Future<Property?> door(String id) async {
        asked.add(id);
        return null;
      }
      final Property row = Property(
        id: _live, title: 'فيلا منشورة', ownerPhone: '', ownerName: 'مالك', date: '2099-01-01', propertyType: 'villa', status: PropertyStatus.approved,
        offerType: PropertyOfferType.sale, adLicenseNumber: '7000000012', adLicenseExpiry: '2099-12-31', servedLive: true,
      );
      expect(row.isCard, isFalse, reason: 'CONTROL: a full row, the only kind the moderator\'s door is asked for');
      final _Properties doors = _Properties(publicAnswer: row);
      await _host(tester, PropertyPage(property: row, moderatorRow: door), doors);
      await _coverAndUncover(tester);
      expect(doors.publicReads, greaterThan(0), reason: 'CONTROL: the page read again');
      expect(asked, isEmpty, reason: 'a viewer\'s page asked the moderators\' door, which refuses them: a request for nothing on every return');
      await _host(tester, PropertyPage(property: row, moderatorRow: door, reviewBar: ReviewDecisionBar(onApprove: () async => true, onReject: () async => true)), doors);
      await _coverAndUncover(tester);
      expect(asked, <String>[_live], reason: 'CONTROL: under a review bar the page is a moderator\'s, and asks the door once');
    });

    testWidgets('TWO READS NEVER OVERLAP (the review\'s «out of order» worry): a second return while the first read is out asks nothing, so no older answer can land over a newer', (WidgetTester tester) async {
      final ApiClient c = _client((String? status) => status == 'published' ? <Map<String, dynamic>>[listed()] : const <Map<String, dynamic>>[],
          one: (String id) => null);
      final Property copy = await _publicCopy(PlacesApi(c));
      copy.title = 'فيلا بعد القراءة';
      final _Slow doors = _Slow();
      await openLive(tester, c, doors);
      await _coverAndUncover(tester);
      expect(doors.waiting.length, 1, reason: 'CONTROL: the first return read the advert, and the read is still out');
      await _coverAndUncover(tester);
      expect(doors.waiting.length, 1, reason: 'a second read went out beside the first: their answers could land out of order');
      doors.waiting[0].complete(copy);
      await _frames(tester);
      expect(_drawn(find.text('فيلا بعد القراءة')), isTrue, reason: 'CONTROL: the read landed');
    });
  });

  group('R: the review page of a full row fits the phone', () {
    setUpAll(() async {
      // The app's own font, under the default family too, as test/property_page_fields_test.dart does.
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
    });

    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('360 dp at text x$scale: a long list of answers, the extra licence, the national address, a long written district and the maps button overflow nothing',
          (WidgetTester tester) async {
        final Property p = (await _queue((_) => <Map<String, dynamic>>[
              _row(more: <String, dynamic>{
                ..._seven,
                'specs': <String, dynamic>{
                  'finishing': 'سوبر لوكس', 'facing': 'أخرى: واجهة جنوبية غربية على شارعين وزاوية', 'buildingPermit': _permit,
                  'furnished': 'مفروشة بالكامل', 'utilities': <String>['كهرباء', 'ماء', 'صرف صحي', 'ألياف بصرية', 'غاز مركزي'],
                  'pool': true, 'garden': true, 'elevator': true, 'maidRoom': true, 'driverRoom': true, 'majlis': 3, 'kitchens': 2,
                  'streetWidth': 24.5, 'ageYears': 3,
                },
                'districtRaw': 'حي الملقا القديم شمال طريق الملك عبدالعزيز قرب المخطط رقم ٤٢٠١',
                'advertiserRole': 'broker', 'falLicenseNumber': _fal, 'hasDisputes': true, 'rightsNotes': 'رهن لصالح بنك قائم على الصك رقم ١٢٣٤',
              }),
            ]).pending()).single;
        await _hostPhone(tester, PropertyPage(property: p, reviewBar: ReviewDecisionBar(onApprove: () async => true, onReject: () async => true)), _Properties(), textScale: scale);
        for (final String shown in <String>['العنوان الوطني', 'RRRD2929', _permit, _extra, _fal, 'قابل للتفاوض', 'أخرى: واجهة جنوبية غربية على شارعين وزاوية']) {
          expect(_drawn(find.text(shown)), isTrue, reason: '«$shown» is not on the page at x$scale');
        }
        expect(_drawn(find.text('افتح في الخرائط')), isTrue);
      });
    }
  });

  group('A4: a viewer reads each licence as a badge, from the names the public detail gives', () {
    Property villa({List<String> named = const <String>[], Map<String, dynamic> specs = const <String, dynamic>{}}) => Property(
          id: _live, title: 'فيلا للبيع', ownerPhone: '', ownerName: 'مالك', date: '2099-01-01', propertyType: 'villa', status: PropertyStatus.approved,
          offerType: PropertyOfferType.sale, adLicenseNumber: '7200000001', adLicenseExpiry: '2099-12-31', servedLive: true, specLicences: named, specs: specs,
        );
    const Key chip = ValueKey<String>('propertySpecLicence-buildingPermit');

    testWidgets('A NAMED QUESTION draws its badge, and the number is nowhere', (WidgetTester tester) async {
      await _host(tester, PropertyPage(property: villa(named: <String>['buildingPermit'])), _Properties());
      expect(find.byKey(chip), findsOneWidget);
      expect(find.text('رخصة بناء'), findsWidgets);
      expect(find.textContaining('4455'), findsNothing);
    });

    testWidgets('A QUESTION NOBODY NAMED, with no number in the answers, draws none; nor does an answer with no digit', (WidgetTester tester) async {
      await _host(tester, PropertyPage(property: villa()), _Properties());
      expect(find.byKey(chip), findsNothing, reason: 'an older server with an advert that holds no licence');
      await _host(tester, PropertyPage(property: villa(specs: <String, dynamic>{'buildingPermit': 'لا يوجد'})), _Properties());
      expect(find.byKey(chip), findsNothing, reason: '«لا يوجد» is no licence to badge');
    });

    testWidgets('AN OLDER SERVER (no names) still badges a number it did send, as before', (WidgetTester tester) async {
      await _host(tester, PropertyPage(property: villa(specs: <String, dynamic>{'buildingPermit': _permit})), _Properties());
      expect(find.byKey(chip), findsOneWidget);
      expect(find.text(_permit), findsNothing, reason: 'a viewer never reads the number');
    });

    testWidgets('A NAME FOR A QUESTION THE TYPE DOES NOT ASK draws nothing: the page badges what the advert is asked', (WidgetTester tester) async {
      await _host(tester, PropertyPage(property: villa(named: <String>['healthLicense'])), _Properties());
      expect(find.byKey(const ValueKey<String>('propertySpecLicence-healthLicense')), findsNothing, reason: 'a villa asks no health licence');
    });
  });

  test('every licence the app badges is a question the catalogue asks of some type (the seven the server names)', () {
    expect(kLicenceSpecBadges.keys.toList(), <String>[
      'buildingPermit', 'industrialLicense', 'tourismLicense', 'wellLicense', 'municipalLicense', 'healthLicense', 'educationLicense',
    ]);
  });
}
