// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// B10 PT1c-d (goods/partial/PLAN.md §2.6, §2.7): THE SELLER'S SIDE OF A GOOD SOLD IN PARTS. «عروضي» and the edit's read carry what deals have
// taken (`soldQuantity`), whether the good is sold in parts (`takesInPart`), and whether the last deal emptied it (`mustRestate`); the edit
// sends `soldQuantity` back so a save made while a deal took some is refused (`taken_since`), and then reads the good again so the next save
// can go; the availability door's `restate_quantity` and the edit's `taken_since` each have their sentence, in both tables.
// `hitTestWarningShouldBeFatal` is on.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart' show ListingsPage;
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/tokens.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';

import 'goods_form_harness.dart';

const String _restate = 'بيعت الكمية كلها. لعرض الإعلان من جديد اكتب الكمية المتوفرة الآن من «تعديل»';
const String _takenSince = 'تغيّرت الكمية المتوفرة أثناء تعديلك، راجعها ثم احفظ';
const String _id = '01a0c1d2-0000-7000-8000-00000000d001';
const Map<String, String> _json = <String, String>{'content-type': 'application/json; charset=utf-8'};
const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'name': 'الرياض', 'regionId': 1, 'isRegion': false}],
  'districts': <Map<String, dynamic>>[],
};

String get _routes => File('../backend/api/src/listing-routes.ts').readAsStringSync();
String get _owner => File('lib/data/api/listings_owner.dart').readAsStringSync();
String get _writes => File('lib/data/api/listings_writes.dart').readAsStringSync();

/// The keys a schema block declares, in order (`name: { type: …`).
List<String> _declared(String block) => <String>[for (final RegExpMatch m in RegExp(r'(\w+): \{ type:').allMatches(block)) m[1]!];

/// The text from [from] up to the first [to] after it.
String _between(String source, String from, String to) {
  final int start = source.indexOf(from);
  expect(start, isNot(-1), reason: 'not found: $from');
  final int end = source.indexOf(to, start);
  expect(end, isNot(-1), reason: 'not found after $from: $to');
  return source.substring(start, end);
}

/// One item of GET /me/listings (MY_LISTING), cement sold by the bag, with [extra] over it.
Map<String, dynamic> _mineRow(Map<String, dynamic> extra) => <String, dynamic>{
      'id': _id, 'slug': 's-pd01', 'title': 'أسمنت مقاوم', 'categoryKey': 'cement', 'offerType': 'sale', 'offerGroup': 'sale', 'price': 20,
      'priceText': '', 'priceUnit': 'perUnit', 'unitKey': 'كيس', 'unitRaw': null, 'status': 'approved', 'reviewNote': '', 'dealStatus': 'sold',
      'isActive': true, 'ownerVisible': true, 'coverImage': null, 'photos': 1, 'views': 0, 'postedAt': '2026-12-01T10:00:00.000Z',
      'expiresAt': '2099-01-01T00:00:00.000Z', 'takenDown': false, 'description': '', 'condition': null, 'brand': null, 'model': null,
      'quantity': 500, 'minOrder': null, 'priceNegotiable': false, 'vatIncluded': false, 'cityId': 7, 'regionId': 1, 'districtId': null,
      'districtRaw': null, 'deliveryScope': null, 'deliveryAvailable': false, 'rentOperator': null,
      ...extra,
    };

/// GET /me/listings/:id (MY_LISTING_DETAIL), with [extra] over it.
Map<String, dynamic> _detail(Map<String, dynamic> extra) => <String, dynamic>{
      'id': _id, 'slug': 's-pd01', 'status': 'approved', 'reviewNote': '', 'dealStatus': 'available', 'isActive': true, 'ownerVisible': true,
      'postedAt': '2026-12-01T10:00:00.000Z', 'expiresAt': '2099-01-01T00:00:00.000Z', 'title': 'أسمنت مقاوم', 'description': '',
      'categoryKey': 'cement', 'offerType': 'sale', 'offerGroup': 'sale', 'contactPhone': null, 'condition': null, 'brand': '', 'model': '',
      'quantity': 380, 'minOrder': 0, 'unitKey': 'كيس', 'unitRaw': null, 'price': 20, 'priceUnit': 'perUnit', 'priceNegotiable': false,
      'vatIncluded': false, 'priceText': '', 'cityId': 7, 'districtId': null, 'locationUrl': '', 'deliveryScope': null,
      'specs': <String, dynamic>{}, 'photos': <Map<String, dynamic>>[<String, dynamic>{'uploadId': 'u-1', 'url': 'https://files.mokawlon.com/a.webp'}],
      'views': 0,
      ...extra,
    };

ListingsOwnerApi _ownerApi(Map<String, dynamic> row, Map<String, dynamic> detail) {
  final ApiClient client = ApiClient(
    baseUrl: 'https://mokawlon.test/api/v1', build: '34', platform: 'android',
    tokens: MemoryTokenStore(Tokens(accountId: 'me', accessToken: 'acc', accessExpiresAt: DateTime.utc(2030, 12, 31), refreshToken: 'ref', refreshValidUntil: DateTime.utc(2027))),
    client: MockClient((http.Request req) async {
      final String path = req.url.path.replaceFirst('/api/v1', '');
      if (path == '/places') return http.Response(jsonEncode(_places), 200, headers: _json);
      if (path == '/me/listings') return http.Response(jsonEncode(<String, dynamic>{'items': <Map<String, dynamic>>[row], 'nextCursor': null}), 200, headers: _json);
      return http.Response(jsonEncode(detail), 200, headers: _json);
    }),
  );
  return ListingsOwnerApi(client, PlacesApi(client));
}

/// The seller's reads, counted, answering the edit's read with [fresh].
class _Owner implements ListingsOwnerReads {
  _Owner(this.fresh);
  final Listing? fresh;
  final List<String> asked = <String>[];
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async {
    asked.add(id);
    return fresh;
  }

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);
}

Listing _cement({num quantity = 500, num? soldQuantity, bool mustRestate = false, String status = 'approved'}) => savedListing(
    type: 'cement', offer: ListingOfferType.sale, priceUnit: ListingPriceUnit.perUnit, unit: 'كيس', quantity: quantity, price: 20,
    soldQuantity: soldQuantity, mustRestate: mustRestate, status: status);

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('the wire: what the server declares, the app reads', () {
    test('«عروضي» declares the three and the owner\'s reader copies each; the edit\'s read declares what deals took', () {
      final List<String> card = _declared(_between(_routes, 'const MY_LISTING = {', "required: ['id', 'slug', 'title'"));
      expect(card, containsAll(<String>['soldQuantity', 'takesInPart', 'mustRestate']));
      for (final String f in <String>['soldQuantity', 'takesInPart', 'mustRestate']) {
        expect(_owner, contains("a['$f']"), reason: 'the owner\'s reader never reads `$f`');
      }
      final List<String> detail = _declared(_between(_routes, 'const MY_LISTING_DETAIL = {', "required: ['id', 'slug', 'status'"));
      // goods PT2c: the detail says mustRestate too, so the form opened from it knows the good was sold out.
      expect(detail, containsAll(<String>['soldQuantity', 'mustRestate']));
      // Not required: a server from before PT1c-d sends none of them, and the app reads that as «not told».
      expect(_between(_routes, 'const MY_LISTING = {', '} as const;'), isNot(contains("required: ['soldQuantity'")));
    });

    test('the EDIT takes `soldQuantity` and the create does not; the app sends it on an edit only', () {
      expect(_between(_routes, 'const EDIT_BODY = {', '} as const;'), contains("soldQuantity: { type: 'number', minimum: 0"));
      expect(_between(_routes, "app.put('/api/v1/listings/:id'", 'async (req, reply)'), contains('body: EDIT_BODY'));
      expect(_between(_routes, "app.post('/api/v1/listings'", 'async (req, reply)'), contains('body: DRAFT_BODY'));
      expect(_writes, contains("if (edit && l.soldQuantity != null) 'soldQuantity': l.soldQuantity"));
    });

    test('the two refusals the routes give are the reasons the tables say', () {
      expect(_routes, contains("reason: 'taken_since', field: 'quantity'"));
      expect(_routes, contains("reason: 'restate_quantity'"));
      expect(_between(_routes, "app.patch('/api/v1/listings/:id/availability'", 'async (req, reply)'), contains('409: ERROR_WITH_FIELD'));
    });
  });

  group('the owner\'s reads', () {
    test('«عروضي»: a good a deal emptied reads as sold in parts, what was taken, and waiting for a new quantity', () async {
      final ListingsPage page = await _ownerApi(_mineRow(<String, dynamic>{'soldQuantity': 500, 'takesInPart': true, 'mustRestate': true}), _detail(const <String, dynamic>{}))
          .fetchMine('+966552170078');
      final Listing l = page.listings.single;
      expect(<Object?>[l.soldQuantity, l.takesInPart, l.mustRestate], <Object?>[500, true, true]);
    });

    test('«عروضي» from a server that says none of them: not told, not sold in parts, nothing to restate', () async {
      final ListingsPage page = await _ownerApi(_mineRow(const <String, dynamic>{}), _detail(const <String, dynamic>{})).fetchMine('+966552170078');
      final Listing l = page.listings.single;
      expect(<Object?>[l.soldQuantity, l.takesInPart, l.mustRestate], <Object?>[null, false, false]);
    });

    test('only a number is an amount and only a true is a yes: odd values are «not told»', () async {
      final ListingsPage page = await _ownerApi(
              _mineRow(<String, dynamic>{'soldQuantity': '120', 'takesInPart': 'true', 'mustRestate': 1}), _detail(const <String, dynamic>{}))
          .fetchMine('+966552170078');
      final Listing l = page.listings.single;
      expect(<Object?>[l.soldQuantity, l.takesInPart, l.mustRestate], <Object?>[null, false, false]);
    });

    test('the edit\'s read carries what deals took (a fraction kept as it is)', () async {
      final Listing? l = await _ownerApi(_mineRow(const <String, dynamic>{}), _detail(<String, dynamic>{'soldQuantity': 120.5}))
          .fetchMineDetail(_id, phone: '+966552170078');
      expect(l!.soldQuantity, 120.5);
      expect(l.quantity, 380);
    });

    test('a round trip through the document keeps the three', () {
      final Listing a = Listing.fromJson(<String, dynamic>{..._cement(soldQuantity: 120).toJson(), 'takesInPart': true, 'mustRestate': true}, id: 'M1');
      final Listing b = Listing.fromJson(a.toJson(), id: 'M1');
      expect(<Object?>[b.soldQuantity, b.takesInPart, b.mustRestate], <Object?>[120, true, true]);
      expect(_cement().toJson().containsKey('soldQuantity'), isFalse, reason: '«not told» stays not told');
    });
  });

  group('the edit\'s body', () {
    final PlaceNames names = PlaceNames.fromJson(_places);
    test('an edit sends what the form read; a zero is an amount and is sent', () {
      expect(listingDraftToApi(_cement(soldQuantity: 120), names, edit: true)['soldQuantity'], 120);
      expect(listingDraftToApi(_cement(soldQuantity: 0), names, edit: true)['soldQuantity'], 0);
    });

    test('an edit of a read that said nothing sends nothing, and a create never sends it', () {
      expect(listingDraftToApi(_cement(), names, edit: true).containsKey('soldQuantity'), isFalse);
      expect(listingDraftToApi(Listing.fromJson(<String, dynamic>{..._cement(soldQuantity: 120).toJson()}, id: '', uploadIds: _cement().uploadIds), names)
          .containsKey('soldQuantity'), isFalse);
    });
  });

  group('the sentences', () {
    test('`restate_quantity` (the availability door) and `taken_since` (the edit) read as their sentences, in both tables', () {
      expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'restate_quantity'})), _restate);
      expect(apiMessage(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'taken_since', 'field': 'quantity'})), _takenSince);
      for (final MapEntry<String, String> e in <String, String>{'restate_quantity': _restate, 'taken_since': _takenSince}.entries) {
        expect(kApiMessages[e.key], e.value);
        expect(kApiConflictMessages[e.key], e.value);
        expect(writeFailureText(e.key, otherwise: 'x'), e.value, reason: 'the door «عروضي» and the form take');
        expect(ListingsCubit.failureText(e.key, otherwise: 'x'), e.value);
        expect(e.value.endsWith('.'), isFalse, reason: 'the house form has no final stop');
        expect(e.value, isNot(contains('اً')), reason: 'the tanween sits on the alif\'s letter: «ًا»');
      }
    });
  });

  group('the form and a take at the same time (§2.7)', () {
    testWidgets('A SAVE REFUSED BY `taken_since` READS THE GOOD AGAIN: the quantity box shows what is there now, the sentence is under it, '
        'and the next save carries what deals have taken since', (WidgetTester tester) async {
      final _Owner owner = _Owner(_cement(quantity: 380, soldQuantity: 120));
      final ApiWrites api = await openGoodsForm(tester,
          existing: _cement(soldQuantity: 0),
          owner: owner,
          refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'taken_since', 'field': 'quantity'}),
          refuseOnce: true);
      await nextStep(tester, 4);
      await sendForm(tester, edit: true);
      expect(api.tried.single.soldQuantity, 0, reason: 'the first save sent what the form read');
      expect(api.updated, isEmpty);
      expect(owner.asked, <String>['M1'], reason: 'the good was read again, once');
      expectMarked(tester, 'quantity', _takenSince, banner: false);
      expect(bannerText(tester), 'الخطوة 3: $_takenSince', reason: 'the banner names the step the box is on, as for every problem found there');
      expect(textOf(tester, 'goods-quantity'), '380');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object?>[sent.soldQuantity, sent.quantity], <Object?>[120, 380]);
    });

    testWidgets('CONTROL: another refusal on the quantity reads nothing again and keeps what was typed', (WidgetTester tester) async {
      final _Owner owner = _Owner(_cement(quantity: 380, soldQuantity: 120));
      final ApiWrites api = await openGoodsForm(tester,
          existing: _cement(soldQuantity: 0),
          owner: owner,
          refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'rent_has_no_quantity', 'field': 'quantity'}),
          refuseOnce: true);
      await nextStep(tester, 4);
      await sendForm(tester, edit: true);
      expect(api.tried, hasLength(1));
      expect(owner.asked, isEmpty);
      expect(textOf(tester, 'goods-quantity'), '500');
    });

    testWidgets('CONTROL: an edit of a read that said nothing sends no amount to check', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _cement());
      await nextStep(tester, 4);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).soldQuantity, isNull);
    });
  });

  // goods PT2c (partial plan §2.6): a good deals sold out keeps its quantity from before the last deal, which is not what it has now.
  // «تعديل» (and «اعرض كمية جديدة», which opens it) shows the box EMPTY under the hint that says why; once the restating edit is sent
  // (pending) or refused, the stored quantity is the seller's new one and the box shows it.
  group('PT2c: the form opened on a good deals sold out', () {
    const String restateHint = 'بيعت الكمية السابقة كلها. اكتب الكمية المتوفرة الآن';
    const String usualHint = 'اكتب عدد الأكياس المتوفرة للبيع الآن';

    test('the detail read says it, as the list does', () async {
      final Listing? whole = await _ownerApi(_mineRow(const <String, dynamic>{}), _detail(<String, dynamic>{'dealStatus': 'sold', 'soldQuantity': 500, 'mustRestate': true}))
          .fetchMineDetail(_id, phone: '+966552170078');
      expect(<Object?>[whole!.mustRestate, whole.soldQuantity, whole.quantity], <Object?>[true, 500, 380]);
      final Listing? before = await _ownerApi(_mineRow(const <String, dynamic>{}), _detail(const <String, dynamic>{})).fetchMineDetail(_id, phone: '+966552170078');
      expect(before!.mustRestate, isFalse, reason: 'a server that does not say it: not told');
    });

    test('the seller\'s words for what deals took: the pill when they sold it out, the line under the card while it is on offer, both as a subject', () {
      String? pill(num? sold) => _cement(soldQuantity: sold, mustRestate: true).soldOutLabel;
      expect(<String?>[pill(1), pill(2), pill(5), pill(15), pill(500), pill(2.5), pill(0), pill(null)], <String?>[
        'بيعت الكمية كلها (كيس واحد)', 'بيعت الكمية كلها (كيسان)', 'بيعت الكمية كلها (5\u00A0أكياس)', 'بيعت الكمية كلها (15\u00A0كيسًا)',
        'بيعت الكمية كلها (500\u00A0كيس)', 'بيعت الكمية كلها (2.5\u00A0كيس)', 'بيعت الكمية كلها', 'بيعت الكمية كلها',
      ]);
      String? line(num? sold, {String deal = 'available'}) =>
          Listing.fromJson(<String, dynamic>{..._cement(soldQuantity: sold).toJson(), 'dealStatus': deal}, id: _id).partSoldLine;
      expect(<String?>[line(1), line(2), line(120), line(2, deal: 'reserved'), line(2, deal: 'sold'), line(0), line(null)], <String?>[
        'بيع منها كيس واحد', 'بيع منها كيسان', 'بيع منها 120\u00A0كيسًا', 'بيع منها كيسان', null, null, null,
      ]);
    });

    testWidgets('SOLD OUT, STILL APPROVED: the quantity box is empty, and its hint says why', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: _cement(quantity: 380, soldQuantity: 500, mustRestate: true), openOnStep: 2);
      expect(textOf(tester, 'goods-quantity'), '');
      expect(find.text(restateHint), findsOneWidget);
      expect(find.text(usualHint), findsNothing);
    });

    testWidgets('THE NEW AMOUNT TYPED is what the edit sends, with what deals took', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _cement(quantity: 380, soldQuantity: 500, mustRestate: true), openOnStep: 2);
      await typeInto(tester, 'goods-quantity', '200');
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(<Object?>[sent.quantity, sent.soldQuantity], <Object?>[200, 500]);
    });

    testWidgets('THE RESTATING EDIT SENT (pending) or REFUSED: the box shows the seller\'s new amount, under the usual hint', (WidgetTester tester) async {
      for (final String status in <String>['pending', 'rejected']) {
        await openGoodsForm(tester, existing: _cement(quantity: 200, soldQuantity: 500, mustRestate: true, status: status), openOnStep: 2);
        expect(textOf(tester, 'goods-quantity'), '200', reason: status);
        expect(find.text(usualHint), findsOneWidget, reason: status);
        expect(find.text(restateHint), findsNothing, reason: status);
      }
    });

    testWidgets('CONTROL: a good not sold out by deals opens with its quantity and the usual hint', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: _cement(soldQuantity: 120), openOnStep: 2);
      expect(textOf(tester, 'goods-quantity'), '500');
      expect(find.text(usualHint), findsOneWidget);
      expect(find.text(restateHint), findsNothing);
    });
  });
}
