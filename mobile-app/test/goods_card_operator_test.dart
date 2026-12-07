// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B3c: THE BOARD'S CARD SAYS «مع مشغّل» / «بدون مشغّل». A card carries no specs, so a hire's «التأجير مع مشغّل» and a wish to
// rent's «نطاق الطلب» never reached the card's line, and only an old `withOperator` offer said it (goods/PLAN.md §6). The server's card now
// carries `rentOperator`, the answer as stored (CARD_COLUMNS' `rent_operator`), and the card reader keeps it as `operatorAnswer`, which
// `operatorWord` reads where the specs say nothing. The words stay `operatorWord`'s (listing_readers_test pins them from the specs). Every row
// below is written out as the server sends it, and every sentence is written out, not built from the code's own pieces.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_api.dart' show listingJsonFromApi;
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/widgets/marketplace/listing_card.dart';

final PlaceNames _noPlaces = PlaceNames(regions: const <int, String>{}, cities: const <int, PlaceCity>{}, districts: const <int, PlaceDistrict>{});

/// A board's row (H1) of [offerType] in [offerGroup], with [rentOperator] when the server names one.
Map<String, dynamic> _row(String offerType, String offerGroup, {Object? rentOperator, bool named = true}) => <String, dynamic>{
      'id': '01a0c1d2-0000-7000-8000-0000000000b3',
      'slug': 'excavator-b3c',
      'title': 'حفارة كاتربيلر 320',
      'description': '',
      'categoryKey': 'excavator',
      'offerType': offerType,
      'offerGroup': offerGroup,
      'condition': null,
      'brand': null,
      'model': null,
      'quantity': null,
      'minOrder': null,
      'unitKey': null,
      'unitRaw': null,
      'price': offerGroup == 'rent' ? 900 : null,
      'priceText': '',
      'priceUnit': offerGroup == 'rent' ? 'perDay' : null,
      'priceNegotiable': false,
      'vatIncluded': false,
      'cityId': null,
      'regionId': null,
      'districtId': null,
      'districtRaw': null,
      'deliveryScope': null,
      'deliveryAvailable': false,
      'dealStatus': 'available',
      'coverImage': null,
      'postedAt': '2026-12-07T09:00:00.000Z',
      if (named) 'rentOperator': rentOperator,
    };

Listing _card(Map<String, dynamic> row) => Listing.fromJson(listingJsonFromApi(row, _noPlaces), id: '${row['id']}', isCard: true);

void main() {
  group('1. THE CARD READS THE ANSWER: «مع مشغّل» / «بدون مشغّل» on the card line, as the detail page says it', () {
    // [row, the card's line]. The server sends the answer only for the rent group and a wish to rent; the two last rows are what the app does
    // if a row of another mode ever named one: its own mode decides, as the server's CASE does.
    final List<(String, Map<String, dynamic>, String)> cases = <(String, Map<String, dynamic>, String)>[
      ('a hire WITH its operator', _row('rent', 'rent', rentOperator: 'مع مشغل'), 'مع مشغّل'),
      ('a hire WITHOUT one', _row('rent', 'rent', rentOperator: 'بدون مشغل'), ''),
      ('a hire with EITHER', _row('rent', 'rent', rentOperator: 'الخياران متاحان'), ''),
      ('a hire that did not say', _row('rent', 'rent', rentOperator: null), ''),
      ('an old daily hire WITH its operator', _row('dailyRent', 'rent', rentOperator: 'مع مشغل'), 'مع مشغّل'),
      ('a wish to rent WITHOUT an operator', _row('wantedRent', 'wanted', rentOperator: 'تأجير بدون مشغل'), 'بدون مشغّل'),
      ('a wish to rent WITH one', _row('wantedRent', 'wanted', rentOperator: 'تأجير مع مشغل'), 'مع مشغّل'),
      ('a wish to BUY naming one', _row('wantedBuy', 'wanted', rentOperator: 'تأجير مع مشغل'), ''),
      ('a SALE naming one', _row('sale', 'sale', rentOperator: 'مع مشغل'), ''),
    ];
    for (final (String name, Map<String, dynamic> row, String line) in cases) {
      test('$name: «$line»', () {
        final Listing card = _card(row);
        expect(card.isCard, isTrue, reason: 'CONTROL: a card, with no specs of its own');
        expect(card.specs, isEmpty, reason: 'CONTROL: the answer is not planted in the specs (the page draws its answer rows from them)');
        expect(<String>[card.operatorWord, card.metaLine], <String>[line, line]);
      });
    }

    test('CONTROL: the same rows from a server before B3c (no `rentOperator`) say nothing, so the key is what moved', () {
      expect(<String>[
        for (final (String, String, String) r in <(String, String, String)>[('rent', 'rent', 'مع مشغل'), ('wantedRent', 'wanted', 'تأجير بدون مشغل')])
          _card(_row(r.$1, r.$2, rentOperator: r.$3, named: false)).operatorWord,
      ], <String>['', '']);
    });

    test('the read: the stored answer is kept as is, a null as nothing', () {
      expect(<String>[
        _card(_row('rent', 'rent', rentOperator: 'أخرى: مع سائق خاص')).operatorAnswer,
        _card(_row('rent', 'rent', rentOperator: null)).operatorAnswer,
        _card(_row('rent', 'rent', named: false)).operatorAnswer,
      ], <String>['أخرى: مع سائق خاص', '', '']);
    });
  });

  group('2. THE GOOD WHOLE KEEPS ITS OWN ANSWER, and the card\'s is never written back', () {
    test('a whole good\'s specs win over a card\'s answer: what the seller answered is what the page says', () {
      final Listing whole = Listing.fromJson(<String, dynamic>{
        'title': 'حفارة', 'category': 'excavator', 'offerType': 'rent', 'price': 900, 'priceUnit': 'perDay',
        'specs': <String, dynamic>{'withOperator': 'بدون مشغل'}, 'operatorAnswer': 'مع مشغل', 'status': 'approved',
      }, id: 'W1');
      expect(whole.operatorWord, '');
      final Listing wish = Listing.fromJson(<String, dynamic>{
        'title': 'مطلوب حفارة', 'category': 'excavator', 'offerType': 'wantedRent',
        'specs': <String, dynamic>{'requestScope': 'تأجير مع مشغل'}, 'operatorAnswer': 'تأجير بدون مشغل', 'status': 'approved',
      }, id: 'W2');
      expect(wish.operatorWord, 'مع مشغّل');
    });

    test('`toJson` does not carry it: a card\'s answer is never sent as the good\'s', () {
      final Listing card = _card(_row('rent', 'rent', rentOperator: 'مع مشغل'));
      expect(card.toJson().containsKey('operatorAnswer'), isFalse);
      expect(card.toJson()['specs'], isEmpty);
    });
  });

  group('3. DRAWN: the board\'s card of a hire with its operator', () {
    testWidgets('«للإيجار», «900 ريال / يوم» and «مع مشغّل» on the card; a hire without one draws no operator word', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      Future<void> draw(Listing l) async {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(
              textDirection: TextDirection.rtl,
              child: Center(child: SizedBox(width: 240, height: 260, child: ListingCard(listing: l, onTap: () {}))),
            ),
          ),
        ));
        for (int i = 0; i < 4; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
      }

      await draw(_card(_row('rent', 'rent', rentOperator: 'مع مشغل')));
      expect(<int>[
        find.text('للإيجار').evaluate().length,
        find.text('900 ريال / يوم').evaluate().length,
        find.text('مع مشغّل').evaluate().length,
      ], <int>[1, 1, 1]);
      await draw(_card(_row('rent', 'rent', rentOperator: 'بدون مشغل')));
      expect(<int>[find.text('900 ريال / يوم').evaluate().length, find.textContaining('مشغّل').evaluate().length], <int>[1, 0]);
    });
  });
}
