// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE READERS ON `Listing` (goods plan B2; PLAN.md §2.3, §6, GO from the owner on 25 Nov 2026): the one place every surface asks how a good is
// offered, what it costs, and where it stands. Four modes (للبيع / للإيجار / مطلوب·شراء / مطلوب·استئجار), with and without a price, the six
// periods, and every OLD key (`clearance`, `exchange`, `dailyRent`, `weeklyRent`, `monthlyRent`, `withOperator`, a sale priced «الإجمالي») —
// because this batch only teaches the app to READ; the form still writes the nine old keys, and listings written before are on the board for
// as long as the server keeps them. Every sentence is written out, not built from the code's own pieces.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/listing_model.dart';

/// A listing of [offer], with whatever the test is about: a price by [priceUnit] in [unit] for [quantity], the seller's words, the specs…
Listing _l(
  String offer, {
  num price = 0,
  String priceUnit = '',
  String unit = '',
  num quantity = 0,
  num minOrder = 0,
  String priceText = '',
  String condition = '',
  String brand = '',
  String model = '',
  String deliveryScope = '',
  Map<String, dynamic> specs = const <String, dynamic>{},
  String dealStatus = 'available',
}) =>
    Listing.fromJson(<String, dynamic>{
      'title': 'عرض اختبار', 'category': 'excavator', 'offerType': offer, 'price': price, 'priceUnit': priceUnit, 'unit': unit,
      'quantity': quantity, 'minOrder': minOrder, 'priceText': priceText, 'condition': condition, 'brand': brand, 'model': model,
      'deliveryScope': deliveryScope, 'deliveryAvailable': deliveryScope.isNotEmpty, 'specs': specs, 'dealStatus': dealStatus,
      'date': '2026-09-01 10:00:00.000000', 'status': 'approved',
    }, id: 'M1');

const List<String> _periodKeys = <String>['perHour', 'perDay', 'perWeek', 'perMonth', 'perSixMonths', 'perYear'];

void main() {
  group('the chip: how it is offered', () {
    test('ALL TEN STORED OFFERS read as one of four words', () {
      expect(<String, String>{
        for (final String o in <String>['sale', 'clearance', 'exchange', 'dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator', 'rent', 'wantedBuy', 'wantedRent'])
          o: _l(o).offerLabel,
      }, <String, String>{
        'sale': 'للبيع', 'clearance': 'للبيع', 'exchange': 'للبيع',
        'dailyRent': 'للإيجار', 'weeklyRent': 'للإيجار', 'monthlyRent': 'للإيجار', 'withOperator': 'للإيجار', 'rent': 'للإيجار',
        'wantedBuy': 'مطلوب للشراء', 'wantedRent': 'مطلوب للإيجار',
      });
    });

    test('A KEY THIS BUILD DOES NOT KNOW reads by its group, and with none as a sale (the parser\'s fallback, which is not a fact)', () {
      expect(Listing.fromJson(<String, dynamic>{'offerType': 'a-newer-offer', 'offerGroup': 'wanted'}, id: 'x').offerLabel, 'مطلوب للشراء');
      expect(Listing.fromJson(<String, dynamic>{'offerType': 'a-newer-offer'}, id: 'x').offerLabel, 'للبيع');
    });
  });

  group('the price line, by mode', () {
    test('A SALE: per its unit, «السعر عند الطلب» with none, the seller\'s words verbatim', () {
      expect(_l('sale', price: 900, priceUnit: 'perUnit', unit: 'طن', quantity: 200).priceLabel, '900 ريال / طن');
      expect(_l('sale', priceUnit: 'perUnit', unit: 'طن', quantity: 200).priceLabel, 'السعر عند الطلب');
      expect(_l('sale', price: 900, priceUnit: 'perUnit', unit: 'طن', priceText: 'من 800 إلى 950 للطن').priceLabel, 'من 800 إلى 950 للطن');
      // «clearance» and «exchange» are a sale.
      for (final String old in <String>['clearance', 'exchange']) {
        expect(_l(old, price: 900, priceUnit: 'perUnit', unit: 'طن').priceLabel, '900 ريال / طن', reason: old);
        expect(_l(old).priceLabel, 'السعر عند الطلب', reason: old);
      }
    });

    test('A SALE PRICED «الإجمالي» (an old row, never converted): the whole lot says so when there is more than one, and is just the number when there is not', () {
      expect(_l('sale', price: 18000, priceUnit: 'total', unit: 'طن', quantity: 20).priceLabel, '18,000 ريال للكمية كاملة');
      expect(_l('sale', price: 18000, priceUnit: 'total', unit: 'طن', quantity: 1).priceLabel, '18,000 ريال');
      expect(_l('sale', price: 18000, priceUnit: 'total', unit: 'طن', quantity: 0).priceLabel, '18,000 ريال');
      expect(_l('clearance', price: 18000, priceUnit: 'total', quantity: 2.5).priceLabel, '18,000 ريال للكمية كاملة');
      // A migrated row that never said what its price was per is not claimed to be the whole.
      expect(_l('sale', price: 18000, priceUnit: '', quantity: 20).priceLabel, '18,000 ريال');
    });

    test('A SALE PRICED BY THE HOUR (an old row): no false «per» — just the riyals', () {
      for (final String u in _periodKeys) {
        expect(_l('sale', price: 450, priceUnit: u, unit: 'قطعة', quantity: 5).priceLabel, '450 ريال', reason: u);
      }
    });

    test('A PRICE PER A UNIT says it in the table\'s words, the halalas it has, and the seller\'s own word where the table has none', () {
      expect(_l('sale', price: 3.75, priceUnit: 'perUnit', unit: 'كيلوجرام').priceLabel, '3.75 ريال / كيلوجرام');
      expect(_l('sale', price: 40, priceUnit: 'perUnit', unit: 'وجبة نقل').priceLabel, '40 ريال / نقلة');
      expect(_l('sale', price: 70, priceUnit: 'perUnit', unit: 'رول').priceLabel, '70 ريال / رول');
      expect(_l('sale', price: 70, priceUnit: 'perUnit').priceLabel, '70 ريال');
      expect(_l('sale', price: 1500000, priceUnit: 'perUnit', unit: 'قطعة').priceLabel, '1,500,000 ريال / قطعة');
    });

    test('A RENT: per each of the six periods with a price, and «إيجار …» + «السعر عند الطلب» with none (the period is kept)', () {
      const List<String> priced = <String>[
        '450 ريال / ساعة', '450 ريال / يوم', '450 ريال / أسبوع', '450 ريال / شهر', '450 ريال / 6 أشهر', '450 ريال / سنة',
      ];
      const List<String> unpriced = <String>[
        'إيجار بالساعة · السعر عند الطلب', 'إيجار يومي · السعر عند الطلب', 'إيجار أسبوعي · السعر عند الطلب', 'إيجار شهري · السعر عند الطلب',
        'إيجار لستة أشهر · السعر عند الطلب', 'إيجار سنوي · السعر عند الطلب',
      ];
      expect(<String>[for (final String u in _periodKeys) _l('rent', price: 450, priceUnit: u).priceLabel], priced);
      expect(<String>[for (final String u in _periodKeys) _l('rent', priceUnit: u).priceLabel], unpriced);
      expect(_l('rent', price: 1234.5, priceUnit: 'perMonth').priceLabel, '1,234.5 ريال / شهر');
      expect(_l('rent', price: 450, priceUnit: 'perDay', priceText: 'حسب المدة').priceLabel, 'حسب المدة');
    });

    test('A RENT STORED WITH NO PERIOD (cannot be written today) has none to say', () {
      expect(_l('rent', price: 450).priceLabel, '450 ريال');
      expect(_l('rent').priceLabel, 'السعر عند الطلب');
    });

    test('THE FOUR OLD RENTS: a stored time unit wins; with none the key is read as the period it is named for (S14)', () {
      // «إيجار يومي» priced «لكل شهر» reads per month.
      expect(_l('dailyRent', price: 450, priceUnit: 'perMonth').priceLabel, '450 ريال / شهر');
      expect(_l('weeklyRent', price: 450, priceUnit: 'perYear').priceLabel, '450 ريال / سنة');
      expect(_l('withOperator', price: 450, priceUnit: 'perSixMonths').priceLabel, '450 ريال / 6 أشهر');
      // No time unit stored: «الإجمالي» (the old form's default for a hire), «لكل وحدة», or nothing.
      expect(_l('dailyRent', price: 450, priceUnit: 'total').priceLabel, '450 ريال / يوم');
      expect(_l('weeklyRent', price: 450, priceUnit: 'perUnit', unit: 'يوم').priceLabel, '450 ريال / أسبوع');
      expect(_l('monthlyRent', price: 450, priceUnit: '').priceLabel, '450 ريال / شهر');
      expect(_l('withOperator', price: 450, priceUnit: 'total').priceLabel, '450 ريال / يوم', reason: 'a hire with its operator is a daily rent, as its price line always said');
      // …and with no price the period the key names is still said.
      expect(<String>[for (final String o in <String>['dailyRent', 'weeklyRent', 'monthlyRent', 'withOperator']) _l(o).priceLabel], <String>[
        'إيجار يومي · السعر عند الطلب', 'إيجار أسبوعي · السعر عند الطلب', 'إيجار شهري · السعر عند الطلب', 'إيجار يومي · السعر عند الطلب',
      ]);
    });

    test('A WISH TO BUY: a budget («الميزانية …»), never «السعر عند الطلب»', () {
      expect(_l('wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن', quantity: 50).priceLabel, 'الميزانية 900 ريال / طن');
      expect(_l('wantedBuy', priceUnit: 'perUnit', unit: 'طن', quantity: 50).priceLabel, 'الميزانية غير محددة');
      expect(_l('wantedBuy').priceLabel, 'الميزانية غير محددة');
      expect(_l('wantedBuy', price: 18000, priceUnit: 'total', quantity: 50).priceLabel, 'الميزانية 18,000 ريال للكمية كاملة');
      expect(_l('wantedBuy', price: 18000, priceUnit: 'total').priceLabel, 'الميزانية 18,000 ريال');
      expect(_l('wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن', priceText: 'حوالي 900').priceLabel, 'حوالي 900', reason: 'the poster\'s own words are theirs');
    });

    test('A WISH TO RENT: a budget per its period, six periods, with and without one', () {
      expect(<String>[for (final String u in _periodKeys) _l('wantedRent', price: 450, priceUnit: u).priceLabel], <String>[
        'الميزانية 450 ريال / ساعة', 'الميزانية 450 ريال / يوم', 'الميزانية 450 ريال / أسبوع', 'الميزانية 450 ريال / شهر',
        'الميزانية 450 ريال / 6 أشهر', 'الميزانية 450 ريال / سنة',
      ]);
      expect(<String>[for (final String u in _periodKeys) _l('wantedRent', priceUnit: u).priceLabel], <String>[
        'استئجار بالساعة · الميزانية غير محددة', 'استئجار يومي · الميزانية غير محددة', 'استئجار أسبوعي · الميزانية غير محددة',
        'استئجار شهري · الميزانية غير محددة', 'استئجار لستة أشهر · الميزانية غير محددة', 'استئجار سنوي · الميزانية غير محددة',
      ]);
      // A wish stored with no period (what today's form writes: «الإجمالي» is its default): a budget, no period to say.
      expect(_l('wantedRent', price: 450, priceUnit: 'total').priceLabel, 'الميزانية 450 ريال');
      expect(_l('wantedRent', priceUnit: 'total').priceLabel, 'الميزانية غير محددة');
    });

    test('«on request» is the seller saying nothing about the price, in any mode', () {
      expect(<bool>[for (final String o in <String>['sale', 'rent', 'wantedBuy', 'wantedRent']) _l(o).priceOnRequest], <bool>[true, true, true, true]);
      expect(<bool>[for (final String o in <String>['sale', 'rent', 'wantedBuy', 'wantedRent']) _l(o, price: 5).priceOnRequest], <bool>[false, false, false, false]);
      expect(_l('sale', priceText: 'اتصل بنا').priceOnRequest, isFalse);
    });

    test('THE FIGURE alone, with no «الميزانية» in front of it, is what the page puts beside its own «الميزانية» label', () {
      expect(_l('wantedBuy', price: 900, priceUnit: 'perUnit', unit: 'طن').priceFigure, '900 ريال / طن');
      expect(_l('wantedBuy').priceFigure, '');
      expect(_l('wantedRent', price: 450, priceUnit: 'perDay').priceFigure, '450 ريال / يوم');
    });
  });

  group('the quantity, the lowest order and the scan line', () {
    test('A QUANTITY prints with its decimals when it has them (2.5 طن) and whole otherwise, in the table\'s word', () {
      expect(_l('sale', quantity: 2.5, unit: 'طن').quantityText, '2.5 طن');
      expect(_l('sale', quantity: 200, unit: 'طن').quantityText, '200 طن');
      expect(_l('sale', quantity: 200.0, unit: 'طن').quantityText, '200 طن');
      expect(_l('sale', quantity: 3, unit: 'وجبة نقل').quantityText, '3 نقلات');
      expect(_l('sale', quantity: 3).quantityText, '3');
      expect(_l('sale').quantityText, '');
      expect(_l('sale', minOrder: 0.5, unit: 'طن').minOrderText, '0.5 طن');
    });

    test('A QUANTITY AGREES WITH ITS UNIT (goods plan §4; the owner\'s «3-fix it», pathwalk 34): «8 أمتار طولية», «4 أيام», «15 طنًا», «طن واحد», «طنان»; a quantity is a subject, so NOMINATIVE', () {
      expect(_l('sale', quantity: 8, unit: 'متر طولي').quantityText, '8 أمتار طولية');
      expect(_l('sale', quantity: 4, unit: 'يوم').quantityText, '4 أيام', reason: 'an old sale\'s time word is a unit like any other');
      expect(_l('sale', quantity: 15, unit: 'طن').quantityText, '15 طنًا');
      expect(_l('sale', quantity: 1, unit: 'طن').quantityText, 'طن واحد');
      expect(_l('sale', quantity: 2, unit: 'طن').quantityText, 'طنان', reason: 'nominative, never «طنين»');
      expect(_l('sale', quantity: 1000, unit: 'كيس').quantityText, '1,000 كيس', reason: 'grouped in thousands, the bare singular after a thousand');
      expect(_l('sale', quantity: 120, unit: 'متر مربع').quantityText, '120 مترًا مربعًا');
      expect(_l('sale', quantity: 5, unit: 'رول').quantityText, '5 رول', reason: 'a unit in the seller\'s own words keeps its text');
      expect(_l('sale', minOrder: 5, unit: 'طن').minOrderText, '5 أطنان');
      expect(_l('sale', minOrder: 2, unit: 'طن').minOrderText, 'طنان');
    });

    test('THE SCAN LINE agrees too: «متوفر 8 أمتار طولية», «مطلوب 15 طنًا», «متوفر طنان», «متوفر طن واحد» (the card of the board, «عروضي», the queue and the home strip)', () {
      expect(_l('sale', quantity: 8, unit: 'متر طولي').metaLine, 'متوفر 8 أمتار طولية');
      expect(_l('wantedBuy', quantity: 15, unit: 'طن').metaLine, 'مطلوب 15 طنًا');
      expect(_l('sale', quantity: 4, unit: 'يوم').metaLine, 'متوفر 4 أيام');
      expect(_l('sale', quantity: 2, unit: 'طن').metaLine, 'متوفر طنان');
      expect(_l('sale', quantity: 1, unit: 'طن').metaLine, 'متوفر طن واحد');
      expect(_l('wantedBuy', quantity: 1, unit: 'كيس').metaLine, 'مطلوب كيس واحد');
    });

    test('A SALE: «متوفر 200 طن · جديد · توصيل داخل المنطقة»; a wish to buy: «مطلوب 50 طن · جديد»', () {
      expect(_l('sale', quantity: 200, unit: 'طن', condition: 'new', deliveryScope: 'region').metaLine, 'متوفر 200 طن · جديد · توصيل داخل المنطقة');
      expect(_l('clearance', quantity: 2.5, unit: 'طن', brand: 'سابك').metaLine, 'متوفر 2.5 طن · سابك');
      expect(_l('sale').metaLine, '', reason: 'a migrated row that says nothing: the card falls back to the seller\'s name');
      expect(_l('wantedBuy', quantity: 50, unit: 'طن', condition: 'new').metaLine, 'مطلوب 50 طنًا · جديد');
      expect(_l('wantedBuy', quantity: 50).metaLine, 'مطلوب 50');
    });

    test('A RENT HAS NO QUANTITY: its scan line starts with its operator (when the specs say so) and says its period only where the price line does not', () {
      // Whatever an old row stored for «كم»: a rent is not «متوفر 3 وحدة».
      expect(_l('rent', price: 450, priceUnit: 'perDay', quantity: 3, unit: 'وحدة', condition: 'new').metaLine, 'جديد');
      expect(_l('rent', price: 450, priceUnit: 'perDay', specs: <String, dynamic>{'withOperator': 'مع مشغل'}, condition: 'new').metaLine, 'مع مشغّل · جديد');
      expect(_l('rent', price: 450, priceUnit: 'perDay', specs: <String, dynamic>{'withOperator': 'بدون مشغل'}).metaLine, '');
      // The old «إيجار مع مشغّل», its question never answered: with its operator, as the offer always said.
      expect(_l('withOperator', price: 450, priceUnit: 'total').metaLine, 'مع مشغّل');
      expect(_l('withOperator', price: 450, priceUnit: 'total', specs: <String, dynamic>{'withOperator': 'بدون مشغل'}).metaLine, '',
          reason: 'an answer given is the answer');
      // The seller's own words for the price do not name the period, so the line does.
      expect(_l('dailyRent', price: 450, priceText: 'حسب المدة', condition: 'used').metaLine, 'إيجار يومي · مستعمل');
      expect(_l('rent', priceUnit: 'perMonth').metaLine, '', reason: 'with no price the price line says «إيجار شهري» already');
      expect(_l('wantedRent', price: 450, priceUnit: 'perMonth', priceText: 'ميزانية مفتوحة').metaLine, 'استئجار شهري');
    });

    test('A WISH TO RENT: the operator it asks for, from its scope question', () {
      expect(_l('wantedRent', specs: <String, dynamic>{'requestScope': 'تأجير مع مشغل'}).metaLine, 'مع مشغّل');
      expect(_l('wantedRent', specs: <String, dynamic>{'requestScope': 'تأجير بدون مشغل'}).metaLine, 'بدون مشغّل');
      expect(_l('wantedRent', specs: <String, dynamic>{'requestScope': 'تأجير'}).metaLine, '');
      expect(_l('wantedBuy', specs: <String, dynamic>{'requestScope': 'تأجير مع مشغل'}).metaLine, '', reason: 'a buyer has no operator');
    });

    test('THE FOOT LINE: the make and model, and the lowest order on a SALE only', () {
      expect(_l('sale', brand: 'كاتربيلر', model: '320D', minOrder: 5, unit: 'طن').footLine, 'كاتربيلر 320D · أقل طلب 5 أطنان');
      expect(_l('sale', brand: 'كاتربيلر', minOrder: 2.5, unit: 'طن').footLine, 'كاتربيلر · أقل طلب 2.5 طن');
      expect(_l('exchange', minOrder: 5).footLine, 'أقل طلب 5');
      // A subject and its predicate, so a lowest order of two is nominative: «أقل طلب طنان», never «طنين».
      expect(_l('sale', minOrder: 2, unit: 'طن').footLine, 'أقل طلب طنان');
      expect(_l('sale', minOrder: 1, unit: 'طن').footLine, 'أقل طلب طن واحد');
      expect(_l('sale').footLine, '');
      for (final String o in <String>['rent', 'dailyRent', 'wantedBuy', 'wantedRent']) {
        expect(_l(o, brand: 'كاتربيلر', model: '320D', minOrder: 5, unit: 'طن').footLine, 'كاتربيلر 320D', reason: '$o has no lowest order');
      }
    });
  });

  group('where it stands, and who is who', () {
    test('THE STATE in each mode: the word on a card, «—» (empty) for an open wish', () {
      Map<String, String> words(String offer) => <String, String>{for (final String s in <String>['available', 'reserved', 'sold']) s: _l(offer, dealStatus: s).statusLabel};
      expect(words('sale'), <String, String>{'available': 'متاح', 'reserved': 'محجوز', 'sold': 'تم البيع'});
      expect(words('clearance'), words('sale'));
      expect(words('rent'), <String, String>{'available': 'متاح للتأجير', 'reserved': 'محجوز', 'sold': 'تم التأجير'});
      expect(words('dailyRent'), words('rent'));
      expect(words('wantedBuy'), <String, String>{'available': '', 'reserved': 'قيد الاتفاق', 'sold': 'تمت تلبية الطلب'});
      expect(words('wantedRent'), words('wantedBuy'));
      expect(_l('wantedBuy').dealWord(ListingDealStatus.available, forChoice: true), 'مفتوح');
    });

    test('THE PARTIES follow the mode', () {
      expect(<String>[_l('sale').parties.publisher, _l('sale').parties.other], <String>['البائع', 'المشتري']);
      expect(<String>[_l('dailyRent').parties.publisher, _l('dailyRent').parties.other], <String>['المؤجّر', 'المستأجر']);
      expect(<String>[_l('wantedBuy').parties.publisher, _l('wantedBuy').parties.other], <String>['صاحب الطلب', 'المورّد']);
      expect(<String>[_l('wantedRent').parties.publisher, _l('wantedRent').parties.other], <String>['صاحب الطلب', 'المؤجّر']);
    });

    test('THE PERIOD of each stored shape', () {
      expect(<ListingPriceUnit?>[for (final String u in _periodKeys) _l('rent', priceUnit: u).period], <ListingPriceUnit?>[
        ListingPriceUnit.perHour, ListingPriceUnit.perDay, ListingPriceUnit.perWeek, ListingPriceUnit.perMonth, ListingPriceUnit.perSixMonths, ListingPriceUnit.perYear,
      ]);
      expect(_l('sale', priceUnit: 'perDay').period, isNull, reason: 'a sale has no period');
      expect(_l('wantedBuy', priceUnit: 'perDay').period, isNull);
      expect(_l('rent').period, isNull);
      expect(_l('wantedRent', priceUnit: 'total').period, isNull);
      expect(_l('dailyRent').period, ListingPriceUnit.perDay);
      expect(_l('withOperator').period, ListingPriceUnit.perDay);
      expect(_l('weeklyRent', priceUnit: 'perHour').period, ListingPriceUnit.perHour);
    });
  });
}
