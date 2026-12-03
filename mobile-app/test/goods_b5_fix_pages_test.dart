// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B5 FIXES F1 AND F7, as the two pages draw them.
//
// F1. THE REVIEW PAGE OPENED FROM THE QUEUE DRAWS THE GOOD'S ANSWERS, so a moderator reads a written «أخرى: …» and every text answer BEFORE he approves them to the public page. «The
//     moderator opens the page» is not «the moderator sees it»: the page read a pending good through two doors that answer 404 to a moderator (the seller's own copy, the public page)
//     and fell back to the queue row, which had no specs. TESTED THE WAY IT HAPPENS: the queue row as the API serialises it, a tap, both doors answering «not found», and the page read
//     again (a page above popped), which must keep the row it was opened with.
// F7. THE GOODS PAGE LABELS EACH ANSWER WITH THE WORDS THE MODE ASKED IT IN: a wish says «سنة الصنع (من)», «الحالة المقبولة», «مطلوب نقلها للموقع», «المشغّل»; a hire «نطاق الخدمة»;
//     and a wish that accepts any condition says so, where it folded onto «not stated» and showed nothing. A key the mode does not ask (an old row) keeps the catalogue's wording.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _moderator = '+966552170074', _viewer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000cc07';

const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'cityId': 7, 'name': 'الملقا'}],
};

GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The two doors a moderator reads a PENDING good through, both answering «not found»: the seller's own copy (`/me/listings/:id`) and the public page (`/listings/:id`).
class _NotFound implements ListingsOwnerReads, ListingsReads {
  int mineReads = 0, publicReads = 0;
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async {
    mineReads++;
    return null;
  }

  @override
  Future<Listing?> fetchOne(String id) async {
    publicReads++;
    return null;
  }

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async => const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Listings extends ListingsCubit {
  _Listings(_NotFound doors) : super(listingsReads: doors, listingsOwner: doors);
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, Widget home, _NotFound doors, {Size screen = const Size(900, 2600)}) async {
  // 900 x 2600 logical, and the design size is the view's own, so nothing is scaled: the test font draws every letter a full em wide, which a 400-wide phone's pending footer line (a sentence of
  // forty letters) overflows by itself; the phone's own font is rendered in goods/b5-fix-render.
  tester.view.physicalSize = screen * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  isGuestUser = false;
  userPhone = _moderator;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  final _Listings listings = _Listings(doors)..phone = _moderator;
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(listings.close);
  _nav = GlobalKey<NavigatorState>();
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: screen,
    builder: (BuildContext context, Widget? _) => MaterialApp(
      navigatorKey: _nav,
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()..phone = _viewer),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: home,
        ),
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

/// A pending good of the moderator's queue as the API serialises it, carrying [specs] when it is given (an older server sends none), and [more]: the other
/// words of the seller the row carries since G1 (`brand`, `model`, `districtId`, `districtRaw`, …).
Map<String, dynamic> _queueRow(Map<String, dynamic>? specs, {Map<String, dynamic> more = const <String, dynamic>{}}) => <String, dynamic>{
      'id': _id, 'slug': 'x-$_id', 'title': 'حفار للمراجعة', 'description': 'حفار بحالة ممتازة للعمل', 'categoryKey': 'excavator', 'offerType': 'sale',
      'price': 100, 'priceText': '', 'priceUnit': 'total', 'quantity': 1, 'unitKey': 'وحدة', 'unitRaw': null, 'condition': 'isNew',
      'status': 'pending', 'reviewNote': '', 'dealStatus': 'available', 'cityId': 7, 'photos': <String>['https://files.test/a.webp'],
      'sellerId': '01a0c1d2-0000-7000-8000-00000000b001', 'sellerName': 'مؤسسة البائع', 'sellerNafathVerified': true,
      if (specs != null) 'specs': specs,
      'postedAt': '2026-11-01T10:00:00.000Z', 'updatedAt': '2026-11-01T10:00:00.000Z',
      ...more,
    };

ListingQueueApi _queue(Map<String, dynamic> row) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'mod', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      if (path == '/admin/listings') return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[row], 'nextCursor': null}), 200, headers: _json);
      return http.Response(jsonEncode(<String, dynamic>{'error': <String, dynamic>{'code': 'not_found'}}), 404, headers: _json);
    }),
  );
  return ListingQueueApi(client, PlacesApi(client));
}

Listing _l(String offer, {String condition = 'new', Map<String, dynamic> specs = const <String, dynamic>{}, String category = 'excavator', bool delivery = false, String scope = 'unstated', String model = ''}) =>
    Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': _viewer, 'title': 'حفار للعمل', 'description': 'وصف كافٍ للاختبار', 'category': category, 'offerType': offer,
      'condition': condition, 'brand': '', 'model': model, 'city': 'الرياض', 'images': <String>[], 'price': 0, 'priceUnit': offer.startsWith('wanted') ? 'perMonth' : '', 'unit': '',
      'quantity': 0, 'minOrder': 0, 'specs': specs, 'deliveryAvailable': delivery, 'deliveryScope': scope, 'dealStatus': 'available', 'date': '2026-09-01 10:00:00.000000',
      'expiresAt': '2099-01-01 00:00:00.000000', 'status': 'approved', 'isActive': true,
    }, id: _id);

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  group('F1: the review page opened from a queue row draws the good\'s answers', () {
    const Map<String, dynamic> answers = <String, dynamic>{
      'maintenanceStatus': 'أخرى: صيانة كل 250 ساعة',
      'serialNumber': 'SN-REVIEW-1',
      'availability': 'متوفر الآن',
    };

    testWidgets('A WRITTEN «أخرى: …», A TEXT ANSWER AND A DECLARED ANSWER ARE ON SCREEN, with the moderator\'s two buttons, after both doors answered «not found» and the page read again',
        (WidgetTester tester) async {
      final _NotFound doors = _NotFound();
      await _pump(tester, ListingQueueApiPage(queue: _queue(_queueRow(answers))), doors);
      await tester.tap(find.text('حفار للمراجعة'));
      await _frames(tester);
      expect(find.text('اعتماد ونشر'), findsWidgets, reason: 'CONTROL: the review page is open, with the moderator\'s bar');
      for (final String shown in <String>[
        'حالة الصيانة', 'أخرى: صيانة كل 250 ساعة', 'الرقم التسلسلي (الشاصي)', 'SN-REVIEW-1', 'التوفر', 'متوفر الآن',
      ]) {
        expect(_drawn(find.text(shown)), isTrue, reason: '«$shown» is not on the review page: the moderator would approve it unread');
      }
      // The page reads itself again when a page above pops; both doors answer «not found» to a moderator for a good that is not live, and the page must keep the row it was opened with.
      await _coverAndUncover(tester);
      expect(doors.mineReads + doors.publicReads, greaterThan(0), reason: 'CONTROL: the page did read again, through the two doors that answer 404');
      expect(_drawn(find.text('أخرى: صيانة كل 250 ساعة')), isTrue, reason: 'the read that found nothing took the answers off the page');
      expect(_drawn(find.text('SN-REVIEW-1')), isTrue);
    });

    testWidgets('A SERVER THAT SENDS NO ANSWERS (an older one) draws none: the answers on screen above came from the row', (WidgetTester tester) async {
      final _NotFound doors = _NotFound();
      await _pump(tester, ListingQueueApiPage(queue: _queue(_queueRow(null))), doors);
      await tester.tap(find.text('حفار للمراجعة'));
      await _frames(tester);
      expect(find.text('اعتماد ونشر'), findsWidgets);
      expect(find.text('SN-REVIEW-1'), findsNothing);
      expect(find.text('الرقم التسلسلي (الشاصي)'), findsNothing);
    });
  });

  group('G1: the review page opened from a queue row draws the brand, the model and the district the seller wrote', () {
    // The seller's own words the public page publishes on approval. Neither is a phone-shaped fixture: a brand is the one place a number slipped in
    // unread (the app's word filter catches only obscene words).
    const Map<String, dynamic> words = <String, dynamic>{'brand': 'ماركة المراجعة', 'model': 'موديل-77'};

    testWidgets('THE BRAND, THE MODEL AND THE WRITTEN DISTRICT (a legacy row\'s, not one of the catalogue) ARE ON SCREEN, after both doors answered «not found» and the page read again',
        (WidgetTester tester) async {
      final _NotFound doors = _NotFound();
      await _pump(tester, ListingQueueApiPage(queue: _queue(_queueRow(null, more: <String, dynamic>{...words, 'districtRaw': 'حي الملقا القديم'}))), doors);
      await tester.tap(find.text('حفار للمراجعة'));
      await _frames(tester);
      expect(find.text('اعتماد ونشر'), findsWidgets, reason: 'CONTROL: the review page is open, with the moderator\'s bar');
      for (final String shown in <String>['الماركة', 'ماركة المراجعة', 'الموديل', 'موديل-77', 'حي الملقا القديم، الرياض']) {
        expect(_drawn(find.text(shown)), isTrue, reason: '«$shown» is not on the review page: the moderator would approve it unread');
      }
      // Both doors answer «not found» to a moderator for a good that is not live: the page must keep the row it was opened with.
      await _coverAndUncover(tester);
      expect(doors.mineReads + doors.publicReads, greaterThan(0), reason: 'CONTROL: the page did read again, through the two doors that answer 404');
      expect(_drawn(find.text('ماركة المراجعة')), isTrue, reason: 'the read that found nothing took the brand off the page');
      expect(_drawn(find.text('حي الملقا القديم، الرياض')), isTrue);
    });

    testWidgets('A DISTRICT OF THE CATALOGUE is named by its id, as the page names it', (WidgetTester tester) async {
      await _pump(tester, ListingQueueApiPage(queue: _queue(_queueRow(null, more: <String, dynamic>{...words, 'districtId': 3, 'regionId': 1}))), _NotFound());
      await tester.tap(find.text('حفار للمراجعة'));
      await _frames(tester);
      expect(_drawn(find.text('الملقا، الرياض')), isTrue, reason: 'the district named by its id is not on the review page');
      expect(_drawn(find.text('موديل-77')), isTrue);
    });

    testWidgets('A SERVER THAT SENDS NONE OF THEM (an older one) draws none: the words above came from the row', (WidgetTester tester) async {
      await _pump(tester, ListingQueueApiPage(queue: _queue(_queueRow(null))), _NotFound());
      await tester.tap(find.text('حفار للمراجعة'));
      await _frames(tester);
      expect(find.text('اعتماد ونشر'), findsWidgets);
      for (final String absent in <String>['الماركة', 'ماركة المراجعة', 'الموديل', 'موديل-77', 'حي الملقا القديم، الرياض', 'الملقا، الرياض']) {
        expect(find.text(absent), findsNothing, reason: '«$absent» is on a page whose row carried none of it');
      }
      expect(_drawn(find.text('الرياض')), isTrue, reason: 'CONTROL: the location fact is drawn, with the city alone');
    });
  });

  group('F7: the goods page words each answer as its mode asked it', () {
    Future<void> page(WidgetTester tester, Listing l) => _pump(tester, ListingPage(listing: l), _NotFound());

    testWidgets('A WISH TO BUY a machine: «سنة الصنع (من)» (never the sale\'s «سنة الصنع»), «الحالة المقبولة: أي حالة» (it folded to «not stated» and showed nothing)', (WidgetTester tester) async {
      await page(tester, _l('wantedBuy', condition: 'unstated', specs: <String, dynamic>{'manufactureYear': 2015, 'condition': 'أي حالة'}));
      expect(_drawn(find.text('سنة الصنع (من)')), isTrue);
      expect(_drawn(find.text('2015')), isTrue);
      expect(find.text('سنة الصنع'), findsNothing, reason: 'a seller would read «made in 2015» for what the form asked as «from 2015»');
      expect(_drawn(find.text('الحالة المقبولة')), isTrue);
      expect(_drawn(find.text('أي حالة')), isTrue, reason: '«الحالة المقبولة: أي حالة» is not on the page');
      expect(find.text('الحالة'), findsNothing);
    });

    testWidgets('A WISH THAT NAMES A CONDITION shows it as before, and one that said nothing shows no condition row', (WidgetTester tester) async {
      await page(tester, _l('wantedBuy', condition: 'used', specs: <String, dynamic>{'condition': 'مستعمل - جيد'}));
      expect(_drawn(find.text('الحالة المقبولة')), isTrue);
      expect(find.text('أي حالة'), findsNothing);
      await page(tester, _l('wantedBuy', condition: 'unstated'));
      expect(find.text('الحالة المقبولة'), findsNothing);
    });

    testWidgets('A SALE does not say «أي حالة» even if its row holds it (the sale never offers it), and says «سنة الصنع» and «الحالة»', (WidgetTester tester) async {
      await page(tester, _l('sale', condition: 'unstated', specs: <String, dynamic>{'manufactureYear': 2015, 'condition': 'أي حالة'}));
      expect(find.text('أي حالة'), findsNothing);
      expect(_drawn(find.text('سنة الصنع')), isTrue);
      expect(find.text('سنة الصنع (من)'), findsNothing);
    });

    testWidgets('A WISH TO HIRE: «مطلوب نقلها للموقع» (not the buy\'s «مطلوب التوصيل للموقع») and «المشغّل» (not «نطاق الطلب»)', (WidgetTester tester) async {
      await page(tester, _l('wantedRent', specs: <String, dynamic>{'deliveryToSite': true, 'requestScope': 'تأجير مع مشغل'}));
      expect(_drawn(find.text('مطلوب نقلها للموقع')), isTrue);
      expect(find.text('مطلوب التوصيل للموقع'), findsNothing);
      expect(_drawn(find.text('المشغّل')), isTrue);
      expect(_drawn(find.text('تأجير مع مشغل')), isTrue);
      expect(find.text('نطاق الطلب'), findsNothing);
    });

    testWidgets('A WISH TO BUY keeps the buy\'s words: «مطلوب التوصيل للموقع», «نطاق الطلب»', (WidgetTester tester) async {
      await page(tester, _l('wantedBuy', specs: <String, dynamic>{'deliveryToSite': true, 'requestScope': 'توريد فقط'}));
      expect(_drawn(find.text('مطلوب التوصيل للموقع')), isTrue);
      expect(_drawn(find.text('نطاق الطلب')), isTrue);
      expect(find.text('مطلوب نقلها للموقع'), findsNothing);
    });

    testWidgets('A HIRE says «نطاق الخدمة» for where the machine goes; a sale says «التوصيل»', (WidgetTester tester) async {
      await page(tester, _l('rent', specs: <String, dynamic>{'deliveryScope': 'داخل المدينة'}, delivery: true, scope: 'city'));
      expect(_drawn(find.text('نطاق الخدمة')), isTrue);
      expect(find.text('التوصيل'), findsNothing);
      await page(tester, _l('sale', specs: <String, dynamic>{'deliveryScope': 'داخل المدينة'}, delivery: true, scope: 'city'));
      expect(_drawn(find.text('التوصيل')), isTrue);
      expect(find.text('نطاق الخدمة'), findsNothing);
    });

    testWidgets('A KEY THE MODE DOES NOT ASK (an old row held it) is still shown, in the catalogue\'s own words: a wish row with a serial number', (WidgetTester tester) async {
      await page(tester, _l('wantedBuy', specs: <String, dynamic>{'serialNumber': 'SN-OLD-9', 'manufactureYear': 2012}));
      expect(_drawn(find.text('الرقم التسلسلي (الشاصي)')), isTrue, reason: 'an old row\'s answer vanished because the mode does not ask it');
      expect(_drawn(find.text('SN-OLD-9')), isTrue);
      expect(_drawn(find.text('سنة الصنع (من)')), isTrue, reason: 'and the one the mode asks is worded as asked');
    });
  });

  group('C3: the page names a spare part\'s model «الموديل أو رقم القطعة», and every other type\'s «الموديل»', () {
    Future<void> page(WidgetTester tester, Listing l) => _pump(tester, ListingPage(listing: l), _NotFound());

    testWidgets('A SPARE PART (a tyre sale, a part wish to buy, an attachment hire and the «أخرى» type of the family): the row is «الموديل أو رقم القطعة» with the model, and no bare «الموديل»', (WidgetTester tester) async {
      for (final (String offer, String category) in <(String, String)>[
        ('sale', 'tyresWheels'), ('wantedBuy', 'engineParts'), ('rent', 'equipmentAttachment'), ('sale', 'otherSpareParts'), ('sale', 'otherMiscSpareParts'),
      ]) {
        await page(tester, _l(offer, category: category, model: 'TR-4455'));
        expect(_drawn(find.text('الموديل أو رقم القطعة')), isTrue, reason: '$category / $offer: the page says where the number is');
        expect(_drawn(find.text('TR-4455')), isTrue, reason: '$category / $offer: the model is on the page');
        expect(find.text('الموديل'), findsNothing, reason: '$category / $offer');
      }
    });

    testWidgets('AN EXCAVATOR, A TOOL AND AN ELECTRICAL GOOD keep «الموديل», and a good with no model has no row at all', (WidgetTester tester) async {
      for (final String category in <String>['excavator', 'powerTool', 'generatorSet', 'lighting']) {
        await page(tester, _l('sale', category: category, model: 'م-440'));
        expect(_drawn(find.text('الموديل')), isTrue, reason: category);
        expect(_drawn(find.text('م-440')), isTrue, reason: category);
        expect(find.text('الموديل أو رقم القطعة'), findsNothing, reason: category);
      }
      await page(tester, _l('sale', category: 'tyresWheels'));
      expect(find.text('الموديل أو رقم القطعة'), findsNothing, reason: 'an empty model draws no row, whatever it is called');
      expect(find.text('الموديل'), findsNothing);
    });

    testWidgets('THE MODERATOR\'S REVIEW PAGE opened from the queue says it the same way for a spare part', (WidgetTester tester) async {
      final _NotFound doors = _NotFound();
      await _pump(tester, ListingQueueApiPage(queue: _queue(_queueRow(null, more: <String, dynamic>{'categoryKey': 'tyresWheels', 'model': 'TR-4455', 'title': 'إطارات للمراجعة'}))), doors);
      await tester.tap(find.text('إطارات للمراجعة'));
      await _frames(tester);
      expect(find.text('اعتماد ونشر'), findsWidgets, reason: 'CONTROL: the review page is open, with the moderator\'s bar');
      expect(_drawn(find.text('الموديل أو رقم القطعة')), isTrue);
      expect(_drawn(find.text('TR-4455')), isTrue);
      expect(find.text('الموديل'), findsNothing);
    });
  });
}
