// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE GOODS WORDS (goods plan B2; PLAN.md §4, GO from the owner on 25 Nov 2026): every unit, every period, every state and every pair of
// parties as a screen draws them, in ONE file (`lib/data/marketplace/listing_words.dart`). The tables below are the PLAN'S, written out here
// by hand and compared with the code; none is read from the code it checks (an expectation derived from the code is the code agreeing
// with itself). The catalogue is held to the unit table both ways: a unit any type offers has a row, and a row is a unit the catalogue
// still knows or one it is told about here.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

/// §4.1: key, chip, pill, «سعر … الواحد», plural, decimals. 19 rows.
const List<List<Object>> _units = <List<Object>>[
  <Object>['قطعة', 'بالقطعة', 'قطعة', 'القطعة الواحدة', 'القطع', 0],
  <Object>['كيس', 'بالكيس', 'كيس', 'الكيس الواحد', 'الأكياس', 0],
  <Object>['طن', 'بالطن', 'طن', 'الطن الواحد', 'الأطنان', 3],
  <Object>['كيلوجرام', 'بالكيلوجرام', 'كيلوجرام', 'الكيلوجرام الواحد', 'الكيلوجرامات', 3],
  <Object>['متر مكعب', 'بالمتر المكعب', 'متر مكعب', 'المتر المكعب الواحد', 'الأمتار المكعبة', 3],
  <Object>['متر مربع', 'بالمتر المربع', 'متر مربع', 'المتر المربع الواحد', 'الأمتار المربعة', 3],
  <Object>['متر طولي', 'بالمتر الطولي', 'متر طولي', 'المتر الطولي الواحد', 'الأمتار الطولية', 3],
  <Object>['لوح', 'باللوح', 'لوح', 'اللوح الواحد', 'الألواح', 0],
  <Object>['لفة', 'باللفة', 'لفة', 'اللفة الواحدة', 'اللفات', 0],
  <Object>['لتر', 'باللتر', 'لتر', 'اللتر الواحد', 'اللترات', 3],
  <Object>['ملليلتر', 'بالملليلتر', 'ملليلتر', 'الملليلتر الواحد', 'الملليلترات', 0],
  <Object>['جالون', 'بالجالون', 'جالون', 'الجالون الواحد', 'الجالونات', 3],
  <Object>['برميل', 'بالبرميل', 'برميل', 'البرميل الواحد', 'البراميل', 0],
  <Object>['علبة', 'بالعلبة', 'علبة', 'العلبة الواحدة', 'العلب', 0],
  <Object>['كرتون', 'بالكرتون', 'كرتون', 'الكرتون الواحد', 'الكراتين', 0],
  <Object>['طقم', 'بالطقم', 'طقم', 'الطقم الواحد', 'الأطقم', 0],
  <Object>['طبلية', 'بالطبلية', 'طبلية', 'الطبلية الواحدة', 'الطبالي', 0],
  <Object>['وجبة نقل', 'بالنقلة', 'نقلة', 'النقلة الواحدة', 'النقلات', 0],
  <Object>['وحدة', 'بالوحدة', 'وحدة', 'الوحدة الواحدة', 'الوحدات', 0],
];

/// §4.2: period, chip, pill, price label, card word, wanted-rent card word.
const List<List<Object>> _periods = <List<Object>>[
  <Object>[ListingPriceUnit.perHour, 'بالساعة', 'ريال / ساعة', 'سعر الإيجار للساعة الواحدة', 'إيجار بالساعة', 'استئجار بالساعة'],
  <Object>[ListingPriceUnit.perDay, 'باليوم', 'ريال / يوم', 'سعر الإيجار لليوم الواحد', 'إيجار يومي', 'استئجار يومي'],
  <Object>[ListingPriceUnit.perWeek, 'بالأسبوع', 'ريال / أسبوع', 'سعر الإيجار للأسبوع الواحد', 'إيجار أسبوعي', 'استئجار أسبوعي'],
  <Object>[ListingPriceUnit.perMonth, 'بالشهر', 'ريال / شهر', 'سعر الإيجار للشهر الواحد', 'إيجار شهري', 'استئجار شهري'],
  <Object>[ListingPriceUnit.perSixMonths, 'لستة أشهر', 'ريال / 6 أشهر', 'سعر الإيجار لستة أشهر', 'إيجار لستة أشهر', 'استئجار لستة أشهر'],
  <Object>[ListingPriceUnit.perYear, 'بالسنة', 'ريال / سنة', 'سعر الإيجار للسنة الواحدة', 'إيجار سنوي', 'استئجار سنوي'],
];

void main() {
  group('§4.1 the units', () {
    test('EVERY ROW of the unit table, written out: chip, pill, «سعر … الواحد», plural, decimals', () {
      expect(_units, hasLength(19));
      expect(kListingUnitWords.keys.toList(), <String>[for (final List<Object> r in _units) r[0] as String], reason: 'the same units, in the plan\'s order');
      for (final List<Object> r in _units) {
        final String key = r[0] as String;
        expect(<Object>[listingUnitChip(key), listingUnitPill(key), listingUnitEach(key), listingUnitPlural(key), listingUnitDecimals(key)], r.sublist(1),
            reason: key);
      }
    });

    test('EVERY UNIT ANY TYPE OFFERS has a row; the two time words an old row still carries as a sale unit are in the catalogue\'s list and in NO type\'s (kept on old rows, never offered)', () {
      final Set<String> offered = <String>{for (final ListingTypeSpec t in kListingTypes.values) ...t.units};
      expect(offered.difference(kListingUnitWords.keys.toSet()), isEmpty, reason: 'a unit the catalogue offers with no words');
      // And the catalogue's own list: the 21, which are the table's 19 and the two time words an old row carries (the two the database learned in 0517 are in both).
      expect(kListingUnitWords.keys.toSet().difference(kListingUnits.toSet()), isEmpty);
      expect(kListingUnits.toSet().difference(kListingUnitWords.keys.toSet()), <String>{'ساعة', 'يوم'});
      expect(offered, kListingUnitWords.keys.toSet(), reason: 'every one of the 19 is sold in by some type (goods plan §5.1)');
    });

    test('A UNIT THE TABLE DOES NOT KNOW reads as its own key, never as nothing: «ساعة» on an old row, «رول» in a seller\'s own words', () {
      for (final String key in <String>['ساعة', 'يوم', 'رول', 'unit-from-a-newer-build']) {
        expect(<String>[listingUnitChip(key), listingUnitPill(key), listingUnitEach(key), listingUnitPlural(key)], <String>[key, key, key, key], reason: key);
        expect(listingUnitDecimals(key), 0, reason: 'an unknown unit is counted whole');
      }
      expect(listingUnitPill(' طن '), 'طن', reason: 'a key is trimmed');
      expect(listingUnitPill(''), '', reason: 'no unit is no word');
    });
  });

  group('§4.2 the periods', () {
    test('EVERY PERIOD, written out: chip, pill, price label, card word, wanted card word — and the six are exactly the time units', () {
      expect(kListingPeriods, <ListingPriceUnit>[for (final List<Object> r in _periods) r[0] as ListingPriceUnit]);
      expect(<ListingPriceUnit>[for (final ListingPriceUnit u in ListingPriceUnit.values) if (u.isTimed) u], kListingPeriods,
          reason: 'a seventh time unit is a seventh row here');
      for (final List<Object> r in _periods) {
        final ListingPeriodWords w = listingPeriodWords(r[0] as ListingPriceUnit)!;
        expect(<String>[w.chip, w.pill, w.priceLabel, w.card, w.wantedCard], r.sublist(1), reason: '${r[0]}');
      }
    });

    test('A PRICE UNIT THAT IS NOT A PERIOD has no period words', () {
      for (final ListingPriceUnit u in <ListingPriceUnit>[ListingPriceUnit.total, ListingPriceUnit.perUnit, ListingPriceUnit.unstated]) {
        expect(listingPeriodWords(u), isNull, reason: u.name);
      }
    });
  });

  group('§4.3 states and parties', () {
    test('EVERY STATE in each mode, written out', () {
      const ListingDealStatus a = ListingDealStatus.available, r = ListingDealStatus.reserved, s = ListingDealStatus.sold;
      expect(<String>[for (final ListingDealStatus x in <ListingDealStatus>[a, r, s]) listingStatusWord(ListingMode.sale, x)], <String>['متاح', 'محجوز', 'تم البيع']);
      expect(<String>[for (final ListingDealStatus x in <ListingDealStatus>[a, r, s]) listingStatusWord(ListingMode.rent, x)],
          <String>['متاح للتأجير', 'محجوز', 'تم التأجير']);
      for (final ListingMode wanted in <ListingMode>[ListingMode.wantedBuy, ListingMode.wantedRent]) {
        expect(<String>[for (final ListingDealStatus x in <ListingDealStatus>[a, r, s]) listingStatusWord(wanted, x)], <String>['', 'قيد الاتفاق', 'تمت تلبية الطلب'],
            reason: '${wanted.name}: an open wish is marked by no public list');
        expect(listingStatusWord(wanted, a, forChoice: true), 'مفتوح', reason: 'but its owner is offered «مفتوح» (not «متاح») where they pick the state');
      }
      // A choice changes nothing where a word exists.
      for (final ListingMode m in ListingMode.values) {
        for (final ListingDealStatus x in <ListingDealStatus>[r, s]) {
          expect(listingStatusWord(m, x, forChoice: true), listingStatusWord(m, x), reason: '${m.name} ${x.name}');
        }
      }
    });

    test('THE PARTIES in each mode, written out, and the sentences that name them', () {
      expect(<List<String>>[
        for (final ListingMode m in ListingMode.values) <String>[listingParties(m).publisher, listingParties(m).other],
      ], <List<String>>[
        <String>['البائع', 'المشتري'],
        <String>['المؤجّر', 'المستأجر'],
        <String>['صاحب الطلب', 'المورّد'],
        <String>['صاحب الطلب', 'المؤجّر'],
      ]);
      expect(<String>[for (final ListingMode m in ListingMode.values) listingGuestMessageToast(m)], <String>[
        'الرجاء تسجيل الدخول لمراسلة البائع',
        'الرجاء تسجيل الدخول لمراسلة المؤجّر',
        'الرجاء تسجيل الدخول لمراسلة صاحب الطلب',
        'الرجاء تسجيل الدخول لمراسلة صاحب الطلب',
      ]);
      // The sale's undertaking is the sentence the site has always said, word for word; the others change the parties and the verb.
      expect(listingMediationNote(ListingMode.sale),
          'المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين البائع والمشتري. تحقق من المواصفات والكمية قبل الشراء، واطلب فاتورة عند الاستلام.');
      expect(listingMediationNote(ListingMode.rent),
          'المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين المؤجّر والمستأجر. تحقق من المواصفات والمدة قبل الاستئجار، واطلب فاتورة عند الاستلام.');
      expect(listingMediationNote(ListingMode.wantedBuy),
          'المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين صاحب الطلب والمورّد. تحقق من المواصفات والكمية قبل الاتفاق، واطلب فاتورة عند الاستلام.');
      expect(listingMediationNote(ListingMode.wantedRent),
          'المنصة وسيط عرض فقط ولا تكون طرفاً في التعاقد بين صاحب الطلب والمؤجّر. تحقق من المواصفات والمدة قبل الاتفاق، واطلب فاتورة عند الاستلام.');
      // A wish to rent has no quantity: it says «المدة», as a rent does; a wish to buy keeps «الكمية».
      expect(listingMediationNote(ListingMode.wantedRent), isNot(contains('الكمية')));
    });

    test('THE TOAST after a state is picked names it («تم تحديث حالة الإعلان: محجوز»), not the activation of an ad', () {
      expect(listingStatusChangedToast(ListingMode.sale, ListingDealStatus.reserved), 'تم تحديث حالة الإعلان: محجوز');
      expect(listingStatusChangedToast(ListingMode.sale, ListingDealStatus.available), 'تم تحديث حالة الإعلان: متاح');
      expect(listingStatusChangedToast(ListingMode.rent, ListingDealStatus.available), 'تم تحديث حالة الإعلان: متاح للتأجير');
      expect(listingStatusChangedToast(ListingMode.wantedBuy, ListingDealStatus.reserved), 'تم تحديث حالة الإعلان: قيد الاتفاق');
      expect(listingStatusChangedToast(ListingMode.wantedRent, ListingDealStatus.available), 'تم تحديث حالة الإعلان: مفتوح');
      expect(listingStatusChangedToast(ListingMode.wantedBuy, ListingDealStatus.available), 'تم تحديث حالة الإعلان: مفتوح');
      expect(listingStatusChangedToast(ListingMode.rent, ListingDealStatus.sold), 'تم تحديث حالة الإعلان: تم التأجير');
    });
  });

  group('the modes and the numbers', () {
    test('ALL TEN STORED OFFERS fold onto four modes, and each mode has its chip', () {
      expect(<String, String>{for (final ListingOfferType o in ListingOfferType.values) o.name: listingModeOf(o).name}, <String, String>{
        'sale': 'sale', 'clearance': 'sale', 'exchange': 'sale',
        'dailyRent': 'rent', 'weeklyRent': 'rent', 'monthlyRent': 'rent', 'withOperator': 'rent', 'rent': 'rent',
        'wantedBuy': 'wantedBuy', 'wantedRent': 'wantedRent',
      });
      expect(<String>[for (final ListingMode m in ListingMode.values) m.label], <String>['للبيع', 'للإيجار', 'مطلوب للشراء', 'مطلوب للإيجار']);
      expect(<bool>[for (final ListingMode m in ListingMode.values) m.isWanted], <bool>[false, false, true, true]);
      expect(<bool>[for (final ListingMode m in ListingMode.values) m.isTimed], <bool>[false, true, false, true]);
    });

    test('THE NEW OFFER is «للإيجار» in the rent group, appended last, and the nine before it did not move', () {
      expect(ListingOfferType.values.map((ListingOfferType o) => o.name).toList(), <String>[
        'sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'wantedBuy', 'wantedRent', 'rent',
      ]);
      expect(ListingOfferType.rent.label, 'للإيجار');
      expect(ListingOfferType.rent.group, ListingOfferGroup.rent);
      expect(listingOfferTypeFrom('rent'), ListingOfferType.rent);
      // The reference seed's row for it is migration 0517's: no price word of its own, the period is the price unit.
      expect(ListingOfferType.rent.priceUnitLabel, '');
    });

    test('AN OFFER THIS BUILD DOES NOT KNOW degrades to the first of its group, except a rent: «للإيجار», which names no period (never «إيجار يومي»)', () {
      expect(listingOfferTypeFrom('weeklyHire', group: 'rent'), ListingOfferType.rent, reason: 'an unknown rent is not known to be by the day');
      expect(listingOfferTypeFrom(null, group: 'rent'), ListingOfferType.rent);
      expect(listingOfferTypeFrom('', group: 'rent'), ListingOfferType.rent);
      expect(listingOfferTypeFrom('weeklyHire', group: 'sale'), ListingOfferType.sale);
      expect(listingOfferTypeFrom('somethingNew', group: 'wanted'), ListingOfferType.wantedBuy);
      expect(listingOfferTypeFrom('somethingNew', group: 'nowhere'), ListingOfferType.sale);
      expect(listingOfferTypeFrom('somethingNew'), ListingOfferType.sale);
      // The keys it does know are still themselves, in a group that disagrees with them.
      expect(listingOfferTypeFrom('dailyRent', group: 'rent'), ListingOfferType.dailyRent);
      expect(listingOfferTypeFrom('wantedRent', group: 'rent'), ListingOfferType.wantedRent);
    });

    test('AN UNKNOWN RENT priced by a period says that period, and with none says none (it invented «/ يوم» before)', () {
      Listing rent(String unit) => Listing.fromJson(<String, dynamic>{
            'ownerPhone': '', 'ownerName': '', 'contactPhone': '', 'title': 'حفار', 'description': '', 'category': 'excavator',
            'offerType': 'weeklyHire', 'offerGroup': 'rent', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 450,
            'priceUnit': unit, 'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
          }, id: 'x');
      expect(rent('perMonth').priceLabel, '450 ريال / شهر');
      expect(rent('perUnit').priceLabel, '450 ريال', reason: 'no period stored, none invented');
      expect(rent('').priceLabel, '450 ريال');
      expect(rent('perUnit').offerType, ListingOfferType.rent);
      expect(rent('perUnit').offerLabel, 'للإيجار');
    });

    test('A QUANTITY prints its decimals when it has them and is whole otherwise; an amount groups its thousands and keeps its halalas', () {
      expect(<String>[for (final num n in <num>[200, 200.0, 2.5, 0.125, 1000, 12.3456]) listingNumber(n)], <String>['200', '200', '2.5', '0.125', '1000', '12.346']);
      expect(<String>[for (final num n in <num>[0, 3.75, 3.5, 900, 2990, 1000000, 12.999, 18000.5]) listingMoney(n)],
          <String>['0', '3.75', '3.5', '900', '2,990', '1,000,000', '13', '18,000.5']);
    });
  });
}
