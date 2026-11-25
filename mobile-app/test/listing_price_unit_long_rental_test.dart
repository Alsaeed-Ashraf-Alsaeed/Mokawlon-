// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «لكل 6 أشهر» and «لكل سنة» (goods plan B1a, 0516): the two words the database enum gained for a long rental. The app's enum is held to the
// database's, value for value and in order, by `backend/db/test/0015_enums.test.mjs`; this holds what the app DOES with them. They parse, they read
// as a price, they round-trip the wire, they count as time (the server's `TIMED_PRICE_UNITS`: pathwalk's refusal of a time unit on an offer that is
// not a hire covers them). The form that offers them (goods plan B4) is held by `listing_form_modes_test.dart`: six period chips on every rent.

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/listing_model.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

Listing _priced(String? unit, {double price = 900, String unitWord = ''}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض للقياس', 'description': 'وصف كافٍ للاختبار',
      'category': 'excavator', 'offerType': 'rent', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': '2026-11-25 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'price': price, 'priceUnit': unit, 'unit': unitWord,
    }, id: 'P1');

void main() {
  test('the enum is the database\'s nine words in the database\'s order, and the two new ones are the rental\'s', () {
    expect(ListingPriceUnit.values.map((ListingPriceUnit u) => u.name).toList(),
        <String>['total', 'perUnit', 'perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear', 'unstated']);
    expect(ListingPriceUnit.values.where((ListingPriceUnit u) => u.isTimed).toList(), <ListingPriceUnit>[
      ListingPriceUnit.perHour, ListingPriceUnit.perDay, ListingPriceUnit.perWeek, ListingPriceUnit.perMonth,
      ListingPriceUnit.perSixMonths, ListingPriceUnit.perYear,
    ]);
  });

  test('each reads as a price, and the wire says its own name — written out, not read from the code', () {
    expect(_priced('perSixMonths').priceUnit, ListingPriceUnit.perSixMonths);
    expect(_priced('perYear').priceUnit, ListingPriceUnit.perYear);
    expect(_priced('perSixMonths').priceLabel, '900 ريال / 6 أشهر');
    expect(_priced('perYear').priceLabel, '900 ريال / سنة');
    expect(priceUnitToJson(ListingPriceUnit.perSixMonths), 'perSixMonths');
    expect(priceUnitToJson(ListingPriceUnit.perYear), 'perYear');
    // The four it kept beside them are not changed by them (control).
    expect(_priced('perMonth').priceLabel, '900 ريال / شهر');
    expect(_priced('perHour').priceLabel, '900 ريال / ساعة');
    // A word this build does not know is still «unstated», never an exception: an older build meets a newer server's.
    expect(_priced('perDecade').priceUnit, ListingPriceUnit.unstated);
  });
}
