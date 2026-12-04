// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT THE PUBLISH FORM DECIDES, asked of the plain functions that decide it (goods plan B4; PLAN.md §2, §3.1, §3.3, §5.1, §5.3, §10). Every expectation is written out by hand from the plan, not read from the code
// under test: the modes each type has, the questions that moved to step 3 and when each is asked, what is sent in each mode, the sentence each mistake gets, and how an old listing or an old draft opens.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/form_number_text.dart' show NumberBoxKind;
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

const ListingPriceUnit _hour = ListingPriceUnit.perHour,
    _day = ListingPriceUnit.perDay,
    _week = ListingPriceUnit.perWeek,
    _month = ListingPriceUnit.perMonth,
    _six = ListingPriceUnit.perSixMonths,
    _year = ListingPriceUnit.perYear;

const ListingOfferType _sale = ListingOfferType.sale,
    _rent = ListingOfferType.rent,
    _buy = ListingOfferType.wantedBuy,
    _wantRent = ListingOfferType.wantedRent;

List<String> _keys(Iterable<SpecField> fields) => <String>[for (final SpecField f in fields) f.key];

ListingTypeSpec _t(String key) => kListingTypes[key]!;

String? _problem3({
  String type = 'cement',
  ListingOfferType offer = _sale,
  String unit = 'طن',
  ListingPriceUnit? period,
  String quantity = '10',
  String minOrder = '',
  String price = '',
  Map<String, dynamic> specs = const <String, dynamic>{'packaging': 'كيس'},
}) =>
    validateStepThree(
      spec: _t(type),
      offer: offer,
      unit: unit,
      period: period,
      quantityText: quantity,
      minOrderText: minOrder,
      priceText: price,
      specs: specs,
    );

void main() {
  group('step 1: the modes a type has', () {
    test('EVERY TYPE has «للبيع» and «مطلوب»; the 74 that were hired also «للإيجار» (and «استئجار» after «مطلوب»); no old key is offered by anything', () {
      int rented = 0;
      for (final ListingTypeSpec t in kListingTypes.values) {
        final bool isRented = typeIsRented(t);
        rented += isRented ? 1 : 0;
        expect(t.offerTypes, isRented ? <ListingOfferType>[_sale, _rent, _buy, _wantRent] : <ListingOfferType>[_sale, _buy], reason: t.key);
        expect(offerChoicesFor(t), isRented
            ? <ListingOfferChoice>[ListingOfferChoice.sale, ListingOfferChoice.rent, ListingOfferChoice.wanted]
            : <ListingOfferChoice>[ListingOfferChoice.sale, ListingOfferChoice.wanted], reason: t.key);
        expect(wantedKindsFor(t), isRented ? <ListingOfferType>[_buy, _wantRent] : <ListingOfferType>[_buy], reason: t.key);
        for (final ListingOfferType old in <ListingOfferType>[
          ListingOfferType.clearance,
          ListingOfferType.exchange,
          ListingOfferType.dailyRent,
          ListingOfferType.weeklyRent,
          ListingOfferType.monthlyRent,
          ListingOfferType.withOperator,
        ]) {
          expect(t.offerTypes, isNot(contains(old)), reason: '${t.key} offers ${old.name}');
        }
      }
      expect(kListingTypes.length, 146);
      expect(rented, 74);
      expect(<String>[for (final ListingTypeSpec t in kListingTypes.values) if (t.key.startsWith('other') && !typeIsRented(t)) t.key], isEmpty,
          reason: 'the 27 «أخرى» types are rented too');
      // Witnesses of each: cement is never hired; an excavator, a power tool and a tower crane are; so is an «أخرى».
      expect(typeIsRented(_t('cement')), isFalse);
      expect(typeIsRented(_t('excavator')), isTrue);
      expect(typeIsRented(_t('powerTool')), isTrue);
      expect(typeIsRented(_t('towerCrane')), isTrue);
      expect(typeIsRented(_t('otherTools')), isTrue);
    });

    test('A FORMER GAP IS CLOSED (F2): a tower crane is wanted to buy as well as to rent, and a tool is wanted to rent as well as to buy', () {
      expect(wantedKindsFor(_t('towerCrane')), <ListingOfferType>[_buy, _wantRent]);
      expect(wantedKindsFor(_t('powerTool')), <ListingOfferType>[_buy, _wantRent]);
      expect(wantedKindsFor(_t('trafficSafety')), <ListingOfferType>[_buy, _wantRent]);
    });

    test('WHAT A CHIP MAKES: «للبيع» is `sale`, «للإيجار» is `rent`, «مطلوب» is `wantedBuy` for a type that is never rented and waits for the way of wanting otherwise', () {
      expect(offerForChoice(_t('cement'), ListingOfferChoice.sale), _sale);
      expect(offerForChoice(_t('excavator'), ListingOfferChoice.rent), _rent);
      expect(offerForChoice(_t('cement'), ListingOfferChoice.wanted), _buy);
      expect(offerForChoice(_t('excavator'), ListingOfferChoice.wanted), isNull);
      expect(<ListingOfferChoice>[for (final ListingOfferType o in ListingOfferType.values) choiceOfOffer(o)], <ListingOfferChoice>[
        ListingOfferChoice.sale, // sale
        ListingOfferChoice.sale, // clearance
        ListingOfferChoice.sale, // exchange
        ListingOfferChoice.rent, // dailyRent
        ListingOfferChoice.rent, // weeklyRent
        ListingOfferChoice.rent, // monthlyRent
        ListingOfferChoice.rent, // withOperator
        ListingOfferChoice.wanted, // wantedBuy
        ListingOfferChoice.wanted, // wantedRent
        ListingOfferChoice.rent, // rent
      ]);
    });

    test('A TYPE SOLD IN ONE UNIT has it picked: a machine in «وحدة», a lift, a generator, ready-mix in «متر مكعب»; nothing else (38 + 1)', () {
      expect(onlyUnitOf(_t('excavator')), 'وحدة');
      expect(onlyUnitOf(_t('elevator')), 'وحدة');
      expect(onlyUnitOf(_t('generatorSet')), 'وحدة');
      expect(onlyUnitOf(_t('readyMixConcrete')), 'متر مكعب');
      expect(onlyUnitOf(_t('cement')), isNull);
      expect(onlyUnitOf(_t('powerTool')), isNull);
      expect(<String>[for (final ListingTypeSpec t in kListingTypes.values) if (onlyUnitOf(t) != null) t.key].length, 39);
    });
  });

  group('the units a type is sold in (§5.1), written out', () {
    test('THE WITNESSES, by family, and no type sells in an hour or a day', () {
      expect(_t('cement').units, <String>['كيس', 'طبلية', 'طن']);
      expect(_t('sand').units, <String>['متر مكعب', 'طن', 'وجبة نقل']);
      expect(_t('asphaltMix').units, <String>['طن', 'متر مكعب', 'وجبة نقل']);
      expect(_t('paint').units, <String>['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة']);
      expect(_t('waterproofing').units, <String>['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة', 'لفة', 'كرتون']);
      expect(_t('timber').units, <String>['قطعة', 'لوح', 'متر مكعب', 'طبلية']);
      expect(_t('kitchenCabinet').units, <String>['قطعة', 'طقم']);
      expect(_t('hvacDuct').units, <String>['متر مربع', 'متر طولي', 'قطعة']);
      expect(_t('trenchShoring').units, <String>['قطعة', 'متر مربع', 'متر طولي']);
      expect(_t('weldingConsumables').units, <String>['كيلوجرام', 'علبة', 'كرتون', 'قطعة']);
      expect(_t('otherSpareParts').units, <String>['قطعة', 'طقم', 'كرتون', 'وحدة', 'لتر']);
      expect(_t('otherBinders').units.length, 19, reason: 'every unit but the hour and the day');
      expect(_t('otherBinders').units, containsAll(<String>['ملليلتر', 'برميل', 'وحدة']));
      for (final ListingTypeSpec t in kListingTypes.values) {
        expect(t.units, isNot(contains('ساعة')), reason: t.key);
        expect(t.units, isNot(contains('يوم')), reason: t.key);
        expect(t.units, isNotEmpty, reason: t.key);
      }
    });

    test('«ملليلتر» THEN «برميل» are appended to the list the server counts, so its ordinals 20 and 21 hold, and the two time words stay for the rows that carry them', () {
      expect(kListingUnits.length, 21);
      expect(kListingUnits.sublist(16), <String>['ساعة', 'يوم', 'وحدة', 'ملليلتر', 'برميل']);
    });
  });

  group('step 2 and step 3 split the questions (§5.3, §3.3)', () {
    test('A SALE of cement asks step 2 none of what step 3 asks: the unit-bound questions, the price terms; the rest is as it was', () {
      final List<String> asked = _keys(askedInStepTwo(_t('cement'), _sale));
      for (final String moved in <String>['packaging', 'palletCount', 'piecesPerUnit', 'packageWeight', 'deliveryIncluded', 'paymentTerms']) {
        expect(asked, isNot(contains(moved)), reason: moved);
      }
      for (final String stays in <String>['cementType', 'strengthClass', 'condition', 'origin', 'sellerKind', 'availability', 'leadTimeDays', 'deliveryScope', 'offloading', 'warrantyMonths', 'sasoCertified']) {
        expect(asked, contains(stays), reason: stays);
      }
    });

    test('THE TWO MINIMUMS asked twice are out of the form: ready-mix\'s «أقل كمية للصبة» and asphalt\'s «أقل كمية للتوريد»', () {
      expect(_keys(askedInStepTwo(_t('readyMixConcrete'), _sale)), isNot(contains('minPourM3')));
      expect(_keys(askedInStepTwo(_t('asphaltMix'), _sale)), isNot(contains('minLoadTon')));
      expect(_keys(askedInStepTwo(_t('readyMixConcrete'), _buy)), isNot(contains('minPourM3')));
      // They are still the catalogue's, for the rows that answered them.
      expect(_keys(fieldsFor(_t('readyMixConcrete'), _sale)), contains('minPourM3'));
      expect(_keys(fieldsFor(_t('asphaltMix'), _sale)), contains('minLoadTon'));
    });

    test('A RENT asks step 3 for its three terms only; what step 2 asks of it is narrowed by B5 (test/listing_form_step_two_test.dart holds the table)', () {
      final List<String> asked = _keys(askedInStepTwo(_t('excavator'), _rent));
      for (final String moved in <String>['transportIncluded', 'rentDeposit', 'paymentTerms']) {
        expect(asked, isNot(contains(moved)), reason: moved);
      }
      for (final String stays in <String>['withOperator', 'minRentalPeriod', 'shiftHours', 'fuelResponsibility', 'maintenanceResponsibility', 'insuranceCover']) {
        expect(asked, contains(stays), reason: stays);
      }
      // …and the supply block's lead time, warranty and «السعر شامل التوصيل» are a sale's, never a hire's (S22).
      for (final String gone in <String>['leadTimeDays', 'warrantyMonths', 'deliveryIncluded', 'offloading']) {
        expect(asked, isNot(contains(gone)), reason: gone);
      }
      // A rent has no unit, so a tool's unit questions are not asked at all.
      final List<String> tool = _keys(askedInStepTwo(_t('powerTool'), _rent));
      expect(tool, isNot(contains('piecesPerUnit')));
      expect(tool, isNot(contains('packageWeight')));
    });

    test('A WISH asks step 3 only «طريقة السداد»; a wish to buy also the unit-bound questions', () {
      expect(_keys(askedInStepTwo(_t('cement'), _buy)), isNot(contains('paymentTerms')));
      expect(_keys(askedInStepTwo(_t('cement'), _buy)), isNot(contains('packaging')));
      expect(_keys(askedInStepTwo(_t('excavator'), _wantRent)), isNot(contains('paymentTerms')));
      expect(_keys(askedInStepTwo(_t('excavator'), _wantRent)), contains('requestScope'));
      expect(stepThreeKeys(_t('excavator'), _wantRent), <String>{'paymentTerms'});
      expect(stepThreeKeys(_t('doorWood'), _sale), <String>{'piecesPerUnit', 'packageWeight', 'deliveryIncluded', 'installationIncluded', 'paymentTerms'});
    });

    test('UNIT-BOUND QUESTIONS, by the unit picked, worded with it (§5.3)', () {
      Map<String, String> asked(String type, String unit, [ListingOfferType offer = _sale]) =>
          <String, String>{for (final SpecField f in unitBoundFieldsFor(_t(type), offer, unit)) f.key: f.label};
      // C1: a pallet of cement counts its bags, and is not asked its pieces as well; B12: it is asked the weight of ONE BAG, after the count, worded with the bag and never with the pallet.
      // CONTROL, a power tool by the same pallet is asked its pieces and no bags and no weight (it has no bag to weigh).
      expect(asked('cement', 'طبلية'), <String, String>{'palletCount': 'عدد الأكياس في الطبلية الواحدة', 'packageWeight': 'وزن الكيس الواحد'});
      expect(asked('cement', 'طبلية').keys, <String>['palletCount', 'packageWeight'], reason: 'the count first, then the weight');
      expect(asked('powerTool', 'طبلية'), <String, String>{'piecesPerUnit': 'عدد القطع في الطبلية الواحدة'});
      expect(asked('cement', 'كيس'), <String, String>{'packageWeight': 'وزن الكيس الواحد'});
      expect(asked('cement', 'طن'), <String, String>{'packaging': 'طريقة التعبئة'});
      expect(asked('paint', 'علبة'), <String, String>{
        'packageVolumeL': 'حجم العلبة الواحدة',
        'coveragePerUnit': 'التغطية لكل علبة',
        'piecesPerUnit': 'عدد القطع في العلبة الواحدة',
        'packageWeight': 'وزن العلبة الواحدة',
      });
      expect(asked('paint', 'لتر'), <String, String>{'coveragePerUnit': 'التغطية لكل لتر'});
      expect(asked('paint', 'برميل'), <String, String>{'coveragePerUnit': 'التغطية لكل برميل'});
      expect(asked('paint', 'جالون'), <String, String>{'coveragePerUnit': 'التغطية لكل جالون'});
      expect(asked('paint', 'ملليلتر'), isEmpty, reason: 'a millilitre has no coverage');
      expect(asked('ceramicPorcelain', 'كرتون'), <String, String>{
        'areaPerBox': 'المساحة في الكرتون الواحد',
        'piecesPerUnit': 'عدد القطع في الكرتون الواحد',
        'packageWeight': 'وزن الكرتون الواحد',
      });
      expect(asked('ceramicPorcelain', 'متر مربع'), isEmpty);
      expect(asked('powerTool', 'طقم'), <String, String>{'piecesPerUnit': 'عدد القطع في الطقم الواحد'});
      expect(asked('excavator', 'وحدة'), isEmpty, reason: 'a machine has no unit block');
      expect(asked('cement', ''), isEmpty, reason: 'nothing before the unit');
      // A wish to buy is asked them too, and a rent never.
      expect(asked('cement', 'طبلية', _buy).keys, <String>['palletCount', 'packageWeight']);
      expect(asked('powerTool', 'طقم', _rent), isEmpty);
    });

    test('CEMENT\'S PACKAGING: asked of a ton as «سائب (بلك)، جامبو باج، كيس», required of a sale and optional of a wish; a bag or a pallet is «كيس» and not asked', () {
      final SpecField sale = unitBoundFieldsFor(_t('cement'), _sale, 'طن').single;
      expect(sale.options, <String>['سائب (بلك)', 'جامبو باج', 'كيس']);
      expect(sale.required, isTrue);
      expect(unitBoundFieldsFor(_t('cement'), _buy, 'طن').single.required, isFalse);
      expect(specsToSend(_t('cement'), _sale, 'كيس', <String, dynamic>{'packaging': 'جامبو باج'})['packaging'], 'كيس');
      expect(specsToSend(_t('cement'), _sale, 'طبلية', <String, dynamic>{})['packaging'], 'كيس');
      expect(specsToSend(_t('cement'), _sale, 'طن', <String, dynamic>{'packaging': 'جامبو باج'})['packaging'], 'جامبو باج');
      expect(specsToSend(_t('cement'), _sale, 'طن', <String, dynamic>{}), isNot(contains('packaging')));
      // Only cement: another type with a `packaging` of its own would be left alone (none has one, and the rule names cement).
      expect(specsToSend(_t('mortarPlaster'), _sale, 'كيس', <String, dynamic>{}), isNot(contains('packaging')));
    });

    test('THE PRICE TERMS, by mode: «شامل التوصيل» only once delivery is offered, «شامل التركيب» of the nine types that ask it, «طريقة السداد» of all', () {
      List<String> terms(String type, ListingOfferType offer, [Map<String, dynamic> specs = const <String, dynamic>{}]) =>
          _keys(priceTermFieldsFor(_t(type), offer, specs));
      expect(terms('cement', _sale), <String>['paymentTerms']);
      expect(terms('cement', _sale, <String, dynamic>{'deliveryScope': 'بدون توصيل'}), <String>['paymentTerms']);
      expect(terms('cement', _sale, <String, dynamic>{'deliveryScope': 'داخل المدينة'}), <String>['deliveryIncluded', 'paymentTerms']);
      expect(terms('doorWood', _sale, <String, dynamic>{'deliveryScope': 'داخل المنطقة'}), <String>['deliveryIncluded', 'installationIncluded', 'paymentTerms']);
      expect(terms('doorWood', _sale), <String>['installationIncluded', 'paymentTerms']);
      expect(terms('excavator', _rent), <String>['transportIncluded', 'rentDeposit', 'paymentTerms']);
      expect(priceTermFieldsFor(_t('excavator'), _rent, const <String, dynamic>{}).first.label, 'السعر شامل النقل إلى الموقع');
      expect(priceTermFieldsFor(_t('excavator'), _rent, const <String, dynamic>{})[1].label, 'مبلغ التأمين (الضمان)');
      expect(terms('cement', _buy), <String>['paymentTerms']);
      expect(terms('excavator', _wantRent), <String>['paymentTerms']);
      // «طريقة السداد» keeps its key, so what a good already holds is read as before.
      expect(priceTermFieldsFor(_t('cement'), _sale, const <String, dynamic>{}).single.key, 'paymentTerms');
      expect(priceTermFieldsFor(_t('cement'), _sale, const <String, dynamic>{}).single.label, 'طريقة السداد');
    });

    test('A QUESTION THE SELLER WAS NOT SHOWN IS NEVER SENT, whatever was typed before: a pallet\'s count under a ton, «شامل التوصيل» without delivery', () {
      final Map<String, dynamic> typed = <String, dynamic>{
        'palletCount': 40,
        'piecesPerUnit': 12,
        'packageWeight': 50,
        'deliveryIncluded': true,
        'deliveryScope': 'بدون توصيل',
        'paymentTerms': 'كاش عند التسليم',
        'condition': 'جديد',
      };
      final Map<String, dynamic> sent = specsToSend(_t('cement'), _sale, 'طن', typed);
      expect(sent.keys.toSet(), <String>{'deliveryScope', 'paymentTerms', 'condition'});
      // C1: «عدد القطع» typed before (12) is not asked of a cement, so it is not sent under a pallet either; its bags are. B12: the weight of one bag typed under the bag (50) is asked under the pallet too, so it is sent.
      expect(specsToSend(_t('cement'), _sale, 'طبلية', typed).keys.toSet(), <String>{'deliveryScope', 'paymentTerms', 'condition', 'palletCount', 'packageWeight', 'packaging'});
      expect(specsToSend(_t('cement'), _sale, 'طبلية', typed)['packageWeight'], 50, reason: 'the bag\'s weight carries over a switch of the unit from the bag to the pallet');
      // CONTROL: a type with no bag to weigh is not sent a weight typed before, under the same pallet.
      expect(specsToSend(_t('ceramicPorcelain'), _sale, 'طبلية', typed), isNot(contains('packageWeight')));
      expect(specsToSend(_t('cement'), _sale, 'كيس', typed).keys.toSet(), <String>{'deliveryScope', 'paymentTerms', 'condition', 'packageWeight', 'packaging'});
      typed['deliveryScope'] = 'داخل المدينة';
      expect(specsToSend(_t('cement'), _sale, 'طن', typed).keys, contains('deliveryIncluded'));
      // A null answer is no answer.
      expect(specsToSend(_t('cement'), _sale, 'طن', <String, dynamic>{'condition': null}), isEmpty);
    });
  });

  group('what is sent (§2.1)', () {
    ListingSentShape shape(ListingMode mode, {String unit = 'طن', ListingPriceUnit? period, String q = '', String m = '', String p = ''}) =>
        listingSentShape(mode: mode, unit: unit, period: period, quantityText: q, minOrderText: m, priceText: p);

    test('A RENT sends its period EVEN WITH NO PRICE, and no unit, no quantity, no lowest order, whatever was typed before the mode changed', () {
      final ListingSentShape s = shape(ListingMode.rent, period: _week, q: '40', m: '5');
      expect([s.unit, s.quantity, s.minOrder, s.price, s.priceUnit], ['', 0, 0, 0, _week]);
      final ListingSentShape priced = shape(ListingMode.rent, period: _six, p: '450.5', unit: 'كيس');
      expect([priced.unit, priced.quantity, priced.minOrder, priced.price, priced.priceUnit], ['', 0, 0, 450.5, _six]);
      for (final ListingPriceUnit p in <ListingPriceUnit>[_hour, _day, _week, _month, _six, _year]) {
        expect(shape(ListingMode.rent, period: p).priceUnit, p);
        expect(shape(ListingMode.wantedRent, period: p).priceUnit, p);
      }
    });

    test('A WISH TO RENT sends its period too, with or without a budget, and nothing counted', () {
      final ListingSentShape s = shape(ListingMode.wantedRent, period: _month, q: '3', m: '2', p: '9000');
      expect([s.unit, s.quantity, s.minOrder, s.price, s.priceUnit], ['', 0, 0, 9000, _month]);
      expect(shape(ListingMode.wantedRent, period: _day).priceUnit, _day);
    });

    test('A SALE sends its unit and quantity, a lowest order, and «لكل وحدة» only WITH a price', () {
      final ListingSentShape s = shape(ListingMode.sale, q: '200.5', m: '10', p: '900');
      expect([s.unit, s.quantity, s.minOrder, s.price, s.priceUnit], ['طن', 200.5, 10, 900, ListingPriceUnit.perUnit]);
      final ListingSentShape none = shape(ListingMode.sale, q: '200', p: '');
      expect([none.unit, none.quantity, none.minOrder, none.price, none.priceUnit], ['طن', 200, 0, 0, ListingPriceUnit.unstated]);
    });

    test('A WISH TO BUY sends a unit and a quantity, never a lowest order, and its budget per unit or nothing', () {
      final ListingSentShape s = shape(ListingMode.wantedBuy, q: '50', m: '10', p: '3.75');
      expect([s.unit, s.quantity, s.minOrder, s.price, s.priceUnit], ['طن', 50, 0, 3.75, ListingPriceUnit.perUnit]);
      expect(shape(ListingMode.wantedBuy, q: '50').priceUnit, ListingPriceUnit.unstated);
    });

    test('A rent with no period picked says so rather than inventing one', () {
      expect(shape(ListingMode.rent).priceUnit, ListingPriceUnit.unstated);
    });
  });

  group('the numbers a seller may type (§4.1)', () {
    test('PARSED AS TYPED: digits and one point, a clean grouping the app writes; nothing else is a number', () {
      // The kind is required (goods IN-4): the same text is a different number in different boxes, and a caller must say which.
      expect(parseFormNumber('2.5', kind: NumberBoxKind.money), 2.5);
      expect(parseFormNumber('.5', kind: NumberBoxKind.money), 0.5);
      expect(parseFormNumber('200', kind: NumberBoxKind.whole), 200);
      expect(parseFormNumber(' 3.75 ', kind: NumberBoxKind.money), 3.75);
      expect(parseFormNumber('10,000', kind: NumberBoxKind.money), 10000, reason: 'a clean grouping is read');
      for (final NumberBoxKind kind in NumberBoxKind.values) {
        for (final String bad in <String>['', ' ', '.', 'abc', '1.2.3', '-4', '1e3', '4,5', '10,00', '1.234,5']) {
          expect(parseFormNumber(bad, kind: kind), isNull, reason: '«$bad» in a $kind box');
        }
      }
      expect(parseFormNumber('٣', kind: NumberBoxKind.whole), 3, reason: 'the reader reads the digits of every script (the box already writes them 0-9)');
      expect(decimalPlacesOf('2.5'), 1);
      expect(decimalPlacesOf('2'), 0);
      expect(decimalPlacesOf('0.125'), 3);
    });

    test('A UNIT HAS ITS DECIMALS: three for what is measured, none for what is counted (§4.1, all 19 written out)', () {
      const Map<String, int> decimals = <String, int>{
        'قطعة': 0, 'كيس': 0, 'طن': 3, 'كيلوجرام': 3, 'متر مكعب': 3, 'متر مربع': 3, 'متر طولي': 3, 'لوح': 0, 'لفة': 0, 'لتر': 3,
        'ملليلتر': 0, 'جالون': 3, 'برميل': 0, 'علبة': 0, 'كرتون': 0, 'طقم': 0, 'طبلية': 0, 'وجبة نقل': 0, 'وحدة': 0,
      };
      expect(decimals.length, 19);
      for (final MapEntry<String, int> e in decimals.entries) {
        expect(listingUnitDecimals(e.key), e.value, reason: e.key);
      }
    });
  });

  group('step 3\'s sentences (§3.3)', () {
    test('EACH MISTAKE, in the plan\'s words', () {
      expect(_problem3(unit: ''), 'اختر وحدة البيع');
      expect(_problem3(offer: _buy, unit: ''), 'اختر الوحدة');
      expect(_problem3(quantity: ''), 'اكتب الكمية المتوفرة بالطن');
      expect(_problem3(quantity: '0'), 'اكتب الكمية المتوفرة بالطن');
      expect(_problem3(offer: _buy, quantity: ''), 'اكتب الكمية المطلوبة بالطن');
      expect(_problem3(unit: 'كيس', quantity: '2.5'), 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3', reason: 'a counted unit takes whole numbers, and says so');
      expect(_problem3(offer: _buy, unit: 'كيس', quantity: '2.5'), 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      expect(_problem3(quantity: '2.5'), isNull);
      expect(_problem3(quantity: '0.1255'), 'اكتب الكمية المتوفرة بالطن', reason: 'three decimals at most');
      expect(_problem3(quantity: '5', minOrder: '10'), 'أقل كمية للطلب (10\u00A0أطنان) أكبر من الكمية المتوفرة (5\u00A0أطنان)');
      expect(_problem3(quantity: '5', minOrder: '5'), isNull);
      expect(_problem3(type: 'excavator', offer: _rent, unit: '', quantity: '', period: null), 'اختر مدة التسعير');
      expect(_problem3(type: 'excavator', offer: _wantRent, unit: '', quantity: '', period: null), 'اختر مدة الاستئجار');
      const String price = 'اكتب السعر بالأرقام بالريال، أو اتركه فارغًا ليظهر «السعر عند الطلب»';
      expect(_problem3(price: '0'), price);
      expect(_problem3(price: '3.756'), 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف', reason: 'IN-4: a third decimal of a price is named, never read as 3.76 or cut');
      expect(_problem3(price: '100000000001'), price);
      expect(_problem3(price: '3.75'), isNull);
      expect(_problem3(price: ''), isNull, reason: '«السعر عند الطلب»');
    });

    test('IN-4: A TEXT THE BOX KEEPS AND CANNOT READ IS NAMED BY THE GATE, in the box\'s own words, before «no quantity» / «no price»; a clean grouping is read', () {
      const String s1 = 'اكتب 4.5 للكسر أو 4500 للآلاف بلا فاصلة أو مسافة';
      const String s2 = 'اكتب رقمًا صحيحًا بلا فاصلة أو مسافة مثل 4500';
      const String s3 = 'نقطة واحدة فقط، اكتب 4.5 للكسر أو 4500 للآلاف';
      const String s4 = 'اكتب رقمًا صحيحًا بلا نقاط مثل 4500';
      const String s5 = 'خانتان على الأكثر بعد النقطة، اكتب 4.5 للكسر أو 4500 للآلاف';
      const String s6 = 'اكتب 4.5 للكسر بلا صفر أخير أو 4500 للآلاف';
      // The quantity of a measured unit (طن) and of a counted one (كيس).
      expect(_problem3(quantity: '4,5'), s1);
      expect(_problem3(unit: 'كيس', quantity: '4,5'), s2);
      expect(_problem3(quantity: '1.2.3'), s3);
      expect(_problem3(unit: 'كيس', quantity: '1.2.3'), s4);
      expect(_problem3(quantity: '2.500'), s6);
      expect(_problem3(quantity: '2،500'), s1);
      expect(_problem3(quantity: '1.125'), isNull, reason: 'a third decimal of a measure is a decimal');
      expect(_problem3(quantity: '1,000'), isNull, reason: 'a clean grouping is read');
      expect(_problem3(unit: 'كيس', quantity: '1,000'), isNull);
      expect(_problem3(unit: 'كيس', quantity: '4،500'), isNull, reason: '«،» is read in a whole-number box');
      expect(_problem3(unit: 'كيس', quantity: '2.5'), 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3', reason: 'IN-3\'s sentence is unchanged');
      // The lowest order, said once the quantity can be read.
      expect(_problem3(quantity: '100', minOrder: '4,5'), s1);
      expect(_problem3(unit: 'كيس', quantity: '100', minOrder: '1.2.3'), s4);
      expect(_problem3(quantity: '100', minOrder: '2.500'), s6);
      expect(_problem3(quantity: '5000', minOrder: '1,000'), isNull);
      expect(_problem3(quantity: '4,5', minOrder: '2.500'), s1, reason: 'the quantity first: the lowest order waits until the quantity can be read');
      // The price.
      expect(_problem3(price: '4,5'), s1);
      expect(_problem3(price: '10.000'), s5);
      expect(_problem3(price: '1.2.3'), s3);
      expect(_problem3(price: '10,000'), isNull);
      expect(_problem3(price: '10،000'), isNull);
      expect(_problem3(price: '12,345.75'), isNull);
      expect(_problem3(price: '2.500'), s5, reason: 'money: «2.500» is a third decimal, never 2.5');
    });

    test('L2: A FRACTION ON A COUNTED UNIT says «تُحسب الأكياس بالعدد الصحيح…» (its own plural), said BEFORE the lowest order is compared with the quantity (P5: 2.5 طن, then the unit became a bag)', () {
      const String whole = 'تُحسب الأكياس بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3';
      // P5, as the reviewer ran it: 10 and a lowest order of 2.5, the unit changed from a ton to a bag. 2.5 is not «أكبر من» 10, and the sentence says nothing of the kind.
      expect(_problem3(unit: 'كيس', quantity: '10', minOrder: '2.5'), whole);
      // Larger than the quantity AND a fraction: the fraction is what is wrong first.
      expect(_problem3(unit: 'كيس', quantity: '2', minOrder: '3.5'), whole);
      expect(_problem3(unit: 'كيس', quantity: '2', minOrder: '2.5'), whole, reason: 'the old pin: 2.5 over 2 bags read as a comparison');
      // The quantity is read first.
      expect(_problem3(unit: 'كيس', quantity: '10.5', minOrder: '2.5'), whole);
      // The lowest order's own fraction says the unit's own plural, not the bag's.
      expect(_problem3(unit: 'قطعة', quantity: '10', minOrder: '2.5'), 'تُحسب القطع بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3');
      // A wish has no lowest order: its fraction is the quantity's.
      expect(_problem3(offer: _buy, unit: 'قطعة', quantity: '4.5', minOrder: '9'), 'تُحسب القطع بالعدد الصحيح، فاكتب رقمًا بلا كسور، مثل 3', reason: 'each counted unit says its own plural');
      // CONTROLS: a whole lowest order above the quantity IS the comparison; a measured unit keeps its fraction and its own sentences.
      expect(_problem3(unit: 'كيس', quantity: '2', minOrder: '3'), 'أقل كمية للطلب (3\u00A0أكياس) أكبر من الكمية المتوفرة (كيسان)');
      expect(_problem3(unit: 'كيس', quantity: '10', minOrder: '2'), isNull);
      expect(_problem3(unit: 'طن', quantity: '10', minOrder: '2.5'), isNull);
      expect(_problem3(unit: 'طن', quantity: '2', minOrder: '2.5'), 'أقل كمية للطلب (2.5\u00A0طن) أكبر من الكمية المتوفرة (طنان)');
      expect(_problem3(unit: 'طن', quantity: '0.1255'), 'اكتب الكمية المتوفرة بالطن', reason: 'a measured unit with a fourth decimal is the quantity\'s own sentence');
      // Nothing to do with a fraction: a missing, zero or huge quantity is still the quantity's sentence.
      expect(_problem3(unit: 'كيس', quantity: '0'), 'اكتب الكمية المتوفرة بالكيس');
      expect(_problem3(unit: 'كيس', quantity: ''), 'اكتب الكمية المتوفرة بالكيس');
    });

    test('A RENT AND A WISH TO RENT need a period and nothing else: no price, no unit, no quantity', () {
      for (final ListingOfferType offer in <ListingOfferType>[_rent, _wantRent]) {
        for (final ListingPriceUnit p in <ListingPriceUnit>[_hour, _day, _week, _month, _six, _year]) {
          expect(_problem3(type: 'excavator', offer: offer, unit: '', quantity: '', period: p, specs: const <String, dynamic>{}), isNull, reason: '${offer.name} ${p.name}');
        }
      }
      // A time unit that is not one of the six is no period.
      expect(_problem3(type: 'excavator', offer: _rent, unit: '', quantity: '', period: ListingPriceUnit.total), 'اختر مدة التسعير');
    });

    test('A SALE of cement by the ton must say its packaging; a wish need not; a bag does not say it at all', () {
      expect(_problem3(specs: const <String, dynamic>{}), 'اختر طريقة التعبئة');
      expect(_problem3(offer: _buy, specs: const <String, dynamic>{}), isNull);
      expect(_problem3(unit: 'كيس', specs: const <String, dynamic>{}), isNull);
      expect(_problem3(specs: const <String, dynamic>{'packaging': 'جامبو باج'}), isNull);
    });
  });

  group('opening a good, or a draft (§2.3, §10)', () {
    ListingOpening open(
      String type,
      ListingOfferType stored, {
      ListingPriceUnit? unit,
      String perUnit = '',
      String q = '',
      String m = '',
      String price = '',
      Map<String, dynamic> specs = const <String, dynamic>{},
    }) =>
        openListingInForm(spec: _t(type), stored: stored, storedPriceUnit: unit, unit: perUnit, quantity: q, minOrder: m, price: price, specs: specs, model: '');

    test('S14: AN OLD DAILY RENT priced «لكل شهر» opens as «للإيجار» by the month — the stored time unit wins; with none stored, the key\'s own period', () {
      final ListingOpening o = open('excavator', ListingOfferType.dailyRent, unit: _month, price: '9000');
      expect([o.offer, o.period, o.price, o.unit, o.quantity, o.minOrder], [_rent, _month, '9000', '', '', '']);
      expect(open('excavator', ListingOfferType.dailyRent).period, _day);
      expect(open('excavator', ListingOfferType.weeklyRent).period, _week);
      expect(open('excavator', ListingOfferType.monthlyRent).period, _month);
      expect(open('excavator', ListingOfferType.withOperator).period, _day);
      expect(open('excavator', ListingOfferType.rent).period, isNull);
      // A rent that was priced for six months or a year keeps it: it must not reset to the old key's own (§2.3).
      expect(open('excavator', ListingOfferType.monthlyRent, unit: _six).period, _six);
      expect(open('excavator', ListingOfferType.dailyRent, unit: _year).period, _year);
      expect(open('excavator', ListingOfferType.rent, unit: _six).period, _six);
      // The old key's own period is not a «total» or a «per unit» price's.
      expect(open('excavator', ListingOfferType.weeklyRent, unit: ListingPriceUnit.total).period, _week);
    });

    test('A RENT drops its unit, its quantity and its lowest order, and `withOperator` answers «التأجير مع مشغّل» when it never was', () {
      final ListingOpening o = open('excavator', ListingOfferType.withOperator, perUnit: 'قطعة', q: '3', m: '1', price: '700');
      expect([o.unit, o.quantity, o.minOrder, o.price], ['', '', '', '700']);
      expect(o.specs['withOperator'], 'مع مشغل');
      expect(open('excavator', ListingOfferType.withOperator, specs: <String, dynamic>{'withOperator': 'بدون مشغل'}).specs['withOperator'], 'بدون مشغل');
      expect(open('excavator', ListingOfferType.dailyRent).specs, isNot(contains('withOperator')));
    });

    test('S15: AN OLD «تصفية» OR «مبادلة» opens as «للبيع»', () {
      for (final ListingOfferType old in <ListingOfferType>[ListingOfferType.clearance, ListingOfferType.exchange]) {
        final ListingOpening o = open('rebar', old, unit: ListingPriceUnit.perUnit, perUnit: 'طن', q: '10', price: '2500');
        expect([o.offer, o.unit, o.quantity, o.price, o.emptiedTotal], [_sale, 'طن', '10', '2500', null]);
      }
    });

    test('S16: A SALE PRICED AS THE WHOLE LOT opens with its price EMPTY and the total it was; a lot of one is the same number, kept', () {
      final ListingOpening o = open('cement', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', q: '100', price: '18000');
      expect([o.offer, o.price, o.emptiedTotal, o.unit, o.quantity], [_sale, '', 18000, 'طن', '100']);
      expect(listingOldTotalNote(o.emptiedTotal!, o.unit), 'كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل طن. اكتب سعر الطن الواحد');
      expect(open('cement', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', q: '1', price: '18000').price, '18000');
      expect(open('cement', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', q: '1', price: '18000').emptiedTotal, isNull);
      // A time unit on a sale is nobody's «per»: the same.
      final ListingOpening timed = open('cement', _sale, unit: _day, perUnit: 'طن', q: '5', price: '45');
      expect([timed.price, timed.emptiedTotal], ['', 45]);
      // Priced per unit, or not priced: nothing to empty.
      expect(open('cement', _sale, unit: ListingPriceUnit.perUnit, perUnit: 'طن', q: '100', price: '900').price, '900');
      expect(open('cement', _sale, perUnit: 'طن', q: '100').price, '');
      // A wish to buy that was budgeted as a whole says so in its own words.
      final ListingOpening wish = open('cement', _buy, unit: ListingPriceUnit.total, perUnit: 'طن', q: '50', price: '40000');
      expect([wish.offer, wish.price, wish.emptiedTotal], [_buy, '', 40000]);
      expect(listingOldTotalNote(40000, 'طن', wanted: true), 'كانت ميزانيتك محفوظة للكمية كلها (40,000 ريال)، والإعلان يعرض الميزانية الآن لكل طن. اكتب ميزانيتك للطن الواحد');
      expect(listingOldTotalNote(18000, ''), 'كان سعرك محفوظًا للكمية كلها (18,000 ريال)، والإعلان يعرض السعر الآن لكل وحدة. اكتب سعر الوحدة الواحدة');
    });

    test('M2: AN OLD TOTAL WITH NO QUANTITY (an old wish, a lot sold by its price) is a whole too: emptied, with the note — a quantity of exactly one is the only lot that keeps its price', () {
      const String note = 'كانت ميزانيتك محفوظة للكمية كلها (50,000 ريال)، والإعلان يعرض الميزانية الآن لكل وحدة. اكتب ميزانيتك للوحدة الواحدة';
      // An old wish to buy: budgeted as a whole (the old default), no quantity, no unit.
      final ListingOpening wish = open('rebar', _buy, unit: ListingPriceUnit.total, price: '50000');
      expect([wish.offer, wish.price, wish.emptiedTotal, wish.quantity, wish.unit], [_buy, '', 50000, '', '']);
      expect(listingOldTotalNote(wish.emptiedTotal!, wish.unit, wanted: true), note);
      // A sale priced as a whole with no quantity.
      final ListingOpening sale = open('rebar', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', price: '18000');
      expect([sale.price, sale.emptiedTotal, sale.unit], ['', 18000, 'طن']);
      // CONTROLS: exactly one keeps its price; priced per unit keeps it with any quantity or none; no price is nothing to empty.
      expect(open('rebar', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', q: '1', price: '18000').price, '18000');
      expect(open('rebar', _buy, unit: ListingPriceUnit.total, perUnit: 'طن', q: '1', price: '900').emptiedTotal, isNull);
      expect(open('rebar', _buy, unit: ListingPriceUnit.perUnit, price: '900').price, '900');
      expect(open('rebar', _sale, unit: ListingPriceUnit.perUnit, perUnit: 'طن', price: '900').price, '900');
      expect(open('rebar', _buy, unit: ListingPriceUnit.total).emptiedTotal, isNull);
      // Two, or a fraction of one, is a lot.
      expect(open('rebar', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', q: '2', price: '18000').emptiedTotal, 18000);
      expect(open('rebar', _sale, unit: ListingPriceUnit.total, perUnit: 'طن', q: '0.5', price: '18000').emptiedTotal, 18000);
    });

    test('L1: AN OLD WISH TO RENT budgeted as a whole, or with no period, opens with its budget EMPTY and the note; an old SELLER\'s rent keeps §2.3\'s rule', () {
      // The old default for a wish was «الإجمالي»: 30,000 ريال is nobody's «per month».
      final ListingOpening total = open('excavator', _wantRent, unit: ListingPriceUnit.total, price: '30000');
      expect([total.offer, total.period, total.price, total.emptiedTotal], [_wantRent, null, '', 30000]);
      expect(listingOldBudgetPeriodNote(30000), 'كانت ميزانيتك محفوظة كمبلغ إجمالي (30,000 ريال)، والإعلان يعرض الميزانية الآن لكل مدة. اختر مدة الاستئجار، ثم اكتب ميزانيتك لها');
      expect(listingOldBudgetPeriodNote(1250000.5), 'كانت ميزانيتك محفوظة كمبلغ إجمالي (1,250,000.5 ريال)، والإعلان يعرض الميزانية الآن لكل مدة. اختر مدة الاستئجار، ثم اكتب ميزانيتك لها');
      // No period stored at all (a draft with no «السعر لكل» picked, a row that never said): the same.
      final ListingOpening none = open('excavator', _wantRent, price: '30000');
      expect([none.period, none.price, none.emptiedTotal], [null, '', 30000]);
      // A per-unit price on a wish to rent is no period's either.
      expect(open('excavator', _wantRent, unit: ListingPriceUnit.perUnit, price: '100').emptiedTotal, 100);
      // CONTROLS: a wish to rent that HAS its period keeps the budget; no budget is nothing to empty.
      final ListingOpening kept = open('excavator', _wantRent, unit: _week, price: '300');
      expect([kept.period, kept.price, kept.emptiedTotal], [_week, '300', null]);
      expect(open('excavator', _wantRent).emptiedTotal, isNull);
      expect(open('excavator', _wantRent, unit: ListingPriceUnit.total).price, '');
      // The old SELLER's rents keep §2.3's rule: the period their key is named for, and the price they had.
      final ListingOpening daily = open('excavator', ListingOfferType.dailyRent, unit: ListingPriceUnit.total, price: '450');
      expect([daily.offer, daily.period, daily.price, daily.emptiedTotal], [_rent, _day, '450', null]);
      expect(open('excavator', ListingOfferType.monthlyRent, price: '9000').price, '9000');
      // A wish to rent of a type that is never hired is no offer: nothing is asked of it.
      expect(open('cement', _wantRent, unit: ListingPriceUnit.total, price: '30000').emptiedTotal, isNull);
    });

    test('A UNIT THE TYPE NO LONGER SELLS IN is asked again: an hour, a day, «وحدة» on cement', () {
      for (final String old in <String>['ساعة', 'يوم', 'وحدة']) {
        final ListingOpening o = open('cement', _sale, perUnit: old, q: '5');
        expect([o.unit, o.quantity], ['', '5'], reason: old);
      }
      expect(open('cement', _sale, perUnit: 'طن', q: '5').unit, 'طن', reason: 'a unit the type still sells in is kept');
    });

    test('AN OFFER THE TYPE DOES NOT HAVE is cleared (a rent of cement), and a draft of a wish to rent opens as one', () {
      final ListingOpening gone = open('cement', ListingOfferType.dailyRent, price: '40');
      expect(gone.offer, isNull);
      expect(gone.period, isNull);
      final ListingOpening wish = open('excavator', _wantRent, unit: _week, price: '300');
      expect([wish.offer, wish.period, wish.unit, wish.price], [_wantRent, _week, '', '300']);
      expect(open('excavator', _wantRent).period, isNull);
    });

    test('A WISH TO BUY keeps its unit and quantity, and never a lowest order', () {
      final ListingOpening o = open('cement', _buy, perUnit: 'كيس', q: '500', m: '20');
      expect([o.unit, o.quantity, o.minOrder], ['كيس', '500', '']);
    });
  });

  // ------------------------------------------------------------------ every problem, at once (§8.1)

  group('EVERY problem of a step at once (§8.1): one per field, in the order the fields are drawn, each under its field id', () {
    List<ListingProblem> three({
      String type = 'cement',
      ListingOfferType offer = _sale,
      String unit = 'طن',
      ListingPriceUnit? period,
      String quantity = '10',
      String minOrder = '',
      String price = '',
      Map<String, dynamic> specs = const <String, dynamic>{'packaging': 'كيس'},
    }) =>
        listingStepThreeProblems(
          spec: _t(type),
          offer: offer,
          unit: unit,
          period: period,
          quantityText: quantity,
          minOrderText: minOrder,
          priceText: price,
          specs: specs,
        );

    test('STEP 2: cement for sale with nothing answered lists its five required questions in the order they are asked, each under `spec:` and its key', () {
      final List<({String key, String message})> problems = listingSpecProblems(_t('cement'), _sale, const <String, dynamic>{}, asked: askedInStepTwo(_t('cement'), _sale));
      expect(problems.map((({String key, String message}) p) => p.key).toList(), <String>['cementType', 'condition', 'sellerKind', 'availability', 'deliveryScope']);
      expect(problems.map((({String key, String message}) p) => p.message).toList(),
          <String>['اختر نوع الأسمنت', 'اختر الحالة', 'اختر صفة المعلن', 'اختر التوفر', 'اختر نطاق التوصيل']);
      expect(validateListingSpecs(_t('cement'), _sale, const <String, dynamic>{}, asked: askedInStepTwo(_t('cement'), _sale)), 'اختر نوع الأسمنت', reason: 'the one-problem reader is the first of them');
    });

    test('STEP 2: an answered question is not a problem, and too many answers is one that belongs to no question', () {
      final Map<String, dynamic> some = <String, dynamic>{
        for (final SpecField f in askedInStepTwo(_t('cement'), _sale))
          if (f.key == 'cementType' || f.key == 'condition') f.key: f.options.first,
      };
      final List<String> left = listingSpecProblems(_t('cement'), _sale, some, asked: askedInStepTwo(_t('cement'), _sale)).map((({String key, String message}) p) => p.key).toList();
      expect(left, <String>['sellerKind', 'availability', 'deliveryScope']);
      final Map<String, dynamic> many = <String, dynamic>{for (int i = 0; i < kMaxSpecEntries + 1; i++) 'k$i': 'x'};
      expect(listingSpecProblems(_t('cement'), _sale, many), <({String key, String message})>[(key: '', message: 'عدد المواصفات أكبر من المسموح')]);
    });

    test('STEP 3: a ton of cement with no packaging and no quantity is two problems, the packaging (drawn under the unit) first', () {
      final List<ListingProblem> p = three(quantity: '', specs: const <String, dynamic>{});
      expect(p, <ListingProblem>[(field: 'spec:packaging', message: 'اختر طريقة التعبئة'), (field: 'quantity', message: 'اكتب الكمية المتوفرة بالطن')]);
      expect(validateStepThree(spec: _t('cement'), offer: _sale, unit: 'طن', period: null, quantityText: '', minOrderText: '', priceText: '', specs: const <String, dynamic>{}), 'اختر طريقة التعبئة');
    });

    test('STEP 3: with no unit the unit is the only problem: the quantity and the lowest order are greyed, and have no unit to be said in', () {
      expect(three(unit: '', quantity: '', minOrder: '3'), <ListingProblem>[(field: 'unit', message: 'اختر وحدة البيع')]);
      expect(three(offer: _buy, unit: '', quantity: ''), <ListingProblem>[(field: 'unit', message: 'اختر الوحدة')]);
    });

    test('STEP 3: the quantity, the lowest order and the price are each their own field', () {
      expect(three(quantity: '5', minOrder: '9').map((ListingProblem p) => p.field).toList(), <String>['minOrder']);
      expect(three(quantity: '0').map((ListingProblem p) => p.field).toList(), <String>['quantity']);
      expect(three(price: 'abc').map((ListingProblem p) => p.field).toList(), <String>['price']);
      expect(three(quantity: '', price: '0').map((ListingProblem p) => p.field).toList(), <String>['quantity', 'price']);
      expect(three(quantity: '5', minOrder: '9', price: '0').map((ListingProblem p) => p.field).toList(), <String>['minOrder', 'price']);
    });

    test('STEP 3: a quantity that cannot be read says nothing about the lowest order, which is compared with it', () {
      expect(three(quantity: '', minOrder: '9').map((ListingProblem p) => p.field).toList(), <String>['quantity']);
    });

    test('STEP 3: a hire needs its period and nothing else; a wish to hire says «اختر مدة الاستئجار»', () {
      expect(three(type: 'excavator', offer: _rent, unit: '', quantity: '', specs: const <String, dynamic>{}), <ListingProblem>[(field: 'period', message: 'اختر مدة التسعير')]);
      expect(three(type: 'excavator', offer: _wantRent, unit: '', quantity: '', specs: const <String, dynamic>{}), <ListingProblem>[(field: 'period', message: 'اختر مدة الاستئجار')]);
      expect(three(type: 'excavator', offer: _rent, unit: '', quantity: '', period: _day, specs: const <String, dynamic>{}), isEmpty);
    });

    test('STEP 3: a step that is fine has no problem', () {
      expect(three(), isEmpty);
    });
  });
}
