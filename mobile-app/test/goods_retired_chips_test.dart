// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C2, «RETIRED CHIPS AND WORDS»: the chips that repeat another question or name one case twice are never offered again, the hints that go with them are reworded, and every old answer stays valid.
// `retired` keeps a chip in the catalogue's `options` (so the seed, the server and an old app are untouched, and a row that answered it still reads) and takes it out of what a form OFFERS; the chip is drawn again only as the stored answer of an edit.
//
// WHAT IS PINNED HERE. (1) THE CHIPS A QUESTION OFFERS, per type and mode, as LITERAL lists written out below and walked over every type and mode that asks the question (the counts are literal too): «نوع القطعة» (أصلية (وكالة), تجارية, أخرى), «الوقود على»
// (المؤجر, المستأجر, أخرى), a generator set's «مصدر الطاقة» (ديزل, بنزين, هجين, أخرى), a concrete block's «نوع البلوك», «حالة الصيانة» of a sale and a hire, «التوفر» of a sale. (2) THE CATALOGUE KEEPS EVERY CHIP: the options of those six
// questions as literals, and the retirements the catalogue declares as a whole literal set, so a deleted `retired:` is a red test. (3) F7: every declaration of «مصدر الطاقة» (the generator's own included) is the same six options in the same order, a literal,
// which is what the database test compares between a type and the machine block (`listing-detail.db.test.ts`), checked here without a database. (4) THE WORDS of every changed hint, per mode where it is drawn. (5) THE PAVERS keep the seed's order,
// kinds, units and ranges. (6) A STORED RETIRED ANSWER, as plain functions and through the form: an edit of a row holding it draws it SELECTED (and no other retired chip), checks, and sends it back unchanged. (7) THE FORM DRAWN. (8) THE ONE FOLD of the batch: a concrete block whose «المقاس» is the retired «مقاس خاص» and which holds its size in the piece's «المقاس» (no longer asked of a block)
// opens with the size written in «أخرى» (the whole opened map, an edit and a draft through the form).
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

typedef _Ask = ({ListingTypeSpec spec, ListingOfferType offer, SpecField field});

ListingTypeSpec _t(String key) => kListingTypes[key]!;

/// Every (type, mode) that is asked the question [key], with the question as the form asks it.
List<_Ask> _asks(String key) => <_Ask>[
      for (final ListingTypeSpec spec in kListingTypes.values)
        for (final ListingOfferType offer in spec.offerTypes)
          for (final SpecField f in askedFor(spec, offer))
            if (f.key == key) (spec: spec, offer: offer, field: f),
    ];

SpecField? _asked(String type, ListingOfferType offer, String key) {
  for (final SpecField f in askedFor(_t(type), offer)) {
    if (f.key == key) return f;
  }
  return null;
}

/// What a question OFFERS: its options less the retired ones, in the order the catalogue declares them.
List<String> _offered(SpecField f) => <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];

String _where(_Ask a) => '${a.spec.key} / ${a.offer.name}';

/// The eight spare-part types: «نوع القطعة» is asked of these and of no other.
const List<String> _partTypes = <String>['equipmentAttachment', 'tyresWheels', 'filtersOils', 'engineParts', 'hydraulicParts', 'undercarriage', 'electricalParts', 'transmissionParts'];

// The six questions' options as the catalogue declares them (the seed's), written out. A retired chip is one of these.
const List<String> _partGradeOptions = <String>['أصلية (وكالة)', 'تجارية', 'مستعملة', 'مجدّدة', 'أخرى'];
const List<String> _fuelOptions = <String>['المؤجر', 'المستأجر', 'مشمول في السعر', 'أخرى'];
const List<String> _powerSourceOptions = <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'بطارية (شحن)', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى']; // nine since goods B18
const List<String> _blockKindOptions = <String>['عادي', 'مصمت', 'عازل', 'بركاني', 'هوردي', 'بخار (أوتوكليف)', 'سوبركس', 'ديكوري', 'خرساني خفيف', 'أخرى'];
const List<String> _maintenanceOptions = <String>['صيانة دورية بالوكالة', 'صيانة دورية بورشة', 'تحتاج صيانة', 'غير معروف', 'أخرى'];
const List<String> _availabilityOptions = <String>['متوفر الآن', 'متوفر حسب الطلب', 'دفعة قادمة', 'كمية محدودة', 'أخرى'];
const List<String> _blockSizeOptions = <String>['10 سم', '15 سم', '20 سم', '25 سم', '30 سم', '40 سم', 'مقاس خاص', 'أخرى'];

// What each of them OFFERS now, written out.
const List<String> _partGradeOffered = <String>['أصلية (وكالة)', 'تجارية', 'أخرى'];
const List<String> _fuelOffered = <String>['المؤجر', 'المستأجر', 'أخرى'];
const List<String> _generatorPowerOffered = <String>['ديزل', 'بنزين', 'غاز', 'هجين', 'أخرى']; // «غاز» since goods B18
const List<String> _blockKindOffered = <String>['عادي', 'بركاني', 'بخار (أوتوكليف)', 'سوبركس', 'ديكوري', 'خرساني خفيف', 'أخرى'];
const List<String> _blockSizeOffered = <String>['10 سم', '15 سم', '20 سم', '25 سم', '30 سم', '40 سم', 'أخرى'];
const List<String> _maintenanceOffered = <String>['صيانة دورية بالوكالة', 'صيانة دورية بورشة', 'غير معروف', 'أخرى'];
const List<String> _saleAvailabilityOffered = <String>['متوفر الآن', 'متوفر حسب الطلب', 'دفعة قادمة', 'أخرى'];
const List<String> _rentAvailabilityOffered = <String>['متوفر الآن', 'متوفر حسب الطلب', 'أخرى'];

// The words of the changed hints, written out.
const String _partGradeHint = 'الأصلية من الوكيل والتجارية من مصنع آخر، وحالتها تُسأل أدناه';
const String _fuelHint = 'من يدفع ثمن الوقود، وإن دفعه المؤجر فهو داخل الإيجار';
const String _generatorPowerHint = 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته';
const String _paverSizeHint = 'طول القطعة وعرضها، مثل 20×10 سم';
const String _paverThicknessHint = 'سُمك البلاطة بالمليمتر، مثل 60 أو 80';

typedef _Case = ({String type, ListingOfferType offer, String key, String chip});

/// Every old answer that is a retired chip, one per (type, mode, chip) the batch retires in a type with a distinct declaration: a stored one must stay valid, be opened unchanged and be sent back.
const List<_Case> _retiredCases = <_Case>[
  (type: 'engineParts', offer: _sale, key: 'partGrade', chip: 'مستعملة'),
  (type: 'engineParts', offer: _sale, key: 'partGrade', chip: 'مجدّدة'),
  (type: 'tyresWheels', offer: _buy, key: 'partGrade', chip: 'مستعملة'),
  (type: 'equipmentAttachment', offer: _rent, key: 'partGrade', chip: 'مجدّدة'),
  (type: 'equipmentAttachment', offer: _wantRent, key: 'partGrade', chip: 'مستعملة'),
  (type: 'excavator', offer: _rent, key: 'fuelResponsibility', chip: 'مشمول في السعر'),
  (type: 'generatorSet', offer: _rent, key: 'fuelResponsibility', chip: 'مشمول في السعر'),
  (type: 'generatorSet', offer: _sale, key: 'powerSource', chip: 'كهرباء'),
  (type: 'generatorSet', offer: _sale, key: 'powerSource', chip: 'يدوي'),
  (type: 'generatorSet', offer: _rent, key: 'powerSource', chip: 'كهرباء'),
  (type: 'generatorSet', offer: _rent, key: 'powerSource', chip: 'يدوي'),
  (type: 'generatorSet', offer: _buy, key: 'powerSource', chip: 'كهرباء'),
  (type: 'generatorSet', offer: _wantRent, key: 'powerSource', chip: 'يدوي'),
  // Goods B18: the generator set's declaration retires the battery and the sun as well; nothing stores them yet, and a stored one would be valid all the same.
  (type: 'generatorSet', offer: _sale, key: 'powerSource', chip: 'بطارية (شحن)'),
  (type: 'generatorSet', offer: _rent, key: 'powerSource', chip: 'طاقة شمسية'),
  (type: 'concreteBlock', offer: _sale, key: 'blockKind', chip: 'مصمت'),
  (type: 'concreteBlock', offer: _sale, key: 'blockKind', chip: 'عازل'),
  (type: 'concreteBlock', offer: _sale, key: 'blockKind', chip: 'هوردي'),
  (type: 'concreteBlock', offer: _buy, key: 'blockKind', chip: 'مصمت'),
  (type: 'concreteBlock', offer: _sale, key: 'blockSize', chip: 'مقاس خاص'),
  (type: 'concreteBlock', offer: _buy, key: 'blockSize', chip: 'مقاس خاص'),
  (type: 'excavator', offer: _sale, key: 'maintenanceStatus', chip: 'تحتاج صيانة'),
  (type: 'excavator', offer: _rent, key: 'maintenanceStatus', chip: 'تحتاج صيانة'),
  (type: 'portableCabin', offer: _sale, key: 'maintenanceStatus', chip: 'تحتاج صيانة'),
  (type: 'cement', offer: _sale, key: 'availability', chip: 'كمية محدودة'),
  (type: 'excavator', offer: _sale, key: 'availability', chip: 'كمية محدودة'),
  // C4: a demolition hammer's kind retires the two chips that named a drive («طريقة التشغيل» asks it now).
  (type: 'demolitionHammer', offer: _sale, key: 'hammerKind', chip: 'هوائية'),
  (type: 'demolitionHammer', offer: _rent, key: 'hammerKind', chip: 'هيدروليكية'),
  (type: 'demolitionHammer', offer: _buy, key: 'hammerKind', chip: 'هوائية'),
  (type: 'demolitionHammer', offer: _wantRent, key: 'hammerKind', chip: 'هيدروليكية'),
];

/// A good saved earlier, holding [specs] over the answers the type requires.
Listing _old(String type, ListingOfferType offer, Map<String, dynamic> specs) {
  final ListingTypeSpec spec = _t(type);
  final bool timed = listingModeOf(offer).isTimed;
  return savedListing(
    type: type,
    offer: offer,
    priceUnit: timed ? ListingPriceUnit.perMonth : ListingPriceUnit.perUnit,
    unit: timed ? '' : spec.units.first,
    quantity: timed ? 0 : 10,
    price: timed ? 9000 : 100,
    specs: <String, dynamic>{...filledSpecs(spec, offer), ...specs},
  );
}

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

Future<void> _another(WidgetTester tester, Map<String, dynamic> draft) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pump();
  await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
}

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ what a question offers
  group('THE CHIPS A QUESTION OFFERS, per type and mode: the retired ones are not among them', () {
    test('«نوع القطعة» offers «أصلية (وكالة)», «تجارية» and «أخرى» under each of the eight spare-part types in every mode they are offered in (18 type-modes), and no other type asks it', () {
      final List<_Ask> asks = _asks('partGrade');
      expect(asks.length, 18);
      expect(<String>{for (final _Ask a in asks) a.spec.key}, _partTypes.toSet());
      for (final _Ask a in asks) {
        expect(_offered(a.field), _partGradeOffered, reason: _where(a));
      }
      // The two chips say the part's condition, which «الحالة» asks (CONTROL: it offers «مستعمل» and «مجدّد», in a sale and in a wish).
      expect(_offered(_asked('engineParts', _sale, 'condition')!), contains('مستعمل - جيد'));
      expect(_offered(_asked('engineParts', _sale, 'condition')!), contains('مجدّد'));
    });

    test('«الوقود على» is asked of a hire of the 41 types with an engine, and offers «المؤجر», «المستأجر» and «أخرى»; a sale and a wish are not asked it', () {
      final List<_Ask> asks = _asks('fuelResponsibility');
      expect(asks.length, 41);
      for (final _Ask a in asks) {
        expect(a.offer, _rent, reason: _where(a));
        expect(_offered(a.field), _fuelOffered, reason: _where(a));
      }
      expect(<String>{for (final _Ask a in asks) a.spec.key}, containsAll(<String>['excavator', 'dumpTruck', 'generatorSet', 'mobileCrane']));
      // CONTROL: the other two questions of the block still offer every answer they declare.
      expect(_offered(_asked('excavator', _rent, 'maintenanceResponsibility')!), <String>['المؤجر', 'المستأجر', 'أخرى']);
    });

    test('a generator set\'s «مصدر الطاقة» offers «ديزل», «بنزين», «غاز», «هجين» and «أخرى» in all four modes; every other type is offered what `kRetiredChipsOfType` leaves it (C5a: «يدوي» is retired per type, and the 90 type-modes are walked in goods_power_source_test.dart)', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        expect(_offered(_asked('generatorSet', offer, 'powerSource')!), _generatorPowerOffered, reason: offer.name);
      }
      // CONTROL, literal since C5a: a water pump (a hand pump exists) and a forklift (a hand stacker) keep «يدوي», the machine block's other types and a power tool lose it (five chips), a bulldozer loses «كهرباء» too (four).
      // Goods B18: each of B18's three chips is offered only where it is sold (a gas forklift, a cordless tool, a solar lighting tower and pump), and all nine to the six «أخرى» types.
      final List<_Ask> others = <_Ask>[for (final _Ask a in _asks('powerSource')) if (a.spec.key != 'generatorSet') a];
      expect(others, isNotEmpty);
      const List<String> six = <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'];
      const List<String> five = <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى'];
      const List<String> four = <String>['ديزل', 'بنزين', 'هجين', 'أخرى'];
      const List<String> pump = <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى'];
      const List<String> forklift = <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'يدوي', 'أخرى'];
      const List<String> tool = <String>['ديزل', 'بنزين', 'كهرباء', 'بطارية (شحن)', 'هجين', 'أخرى'];
      const List<String> light = <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'أخرى'];
      final Map<String, List<String>> expected = <String, List<String>>{
        'waterPump': pump, 'forklift': forklift, 'hoistWinch': six,
        'excavator': five, 'powerTool': tool, 'dumpTruck': five, 'lightingTower': light,
        'bulldozer': four, 'otherHeavyEquipment': _powerSourceOptions,
      };
      for (final _Ask a in others) {
        final List<String>? literal = expected[a.spec.key];
        if (literal != null) expect(_offered(a.field), literal, reason: _where(a));
        expect(_offered(a.field), anyOf(<Matcher>[equals(_powerSourceOptions), equals(six), equals(five), equals(four), equals(pump), equals(forklift), equals(tool), equals(light)]), reason: '${_where(a)}: one of the eight sets and no other');
      }
      expect(<String>{for (final _Ask a in others) a.spec.key}, containsAll(expected.keys));
    });

    test('a concrete block\'s «نوع البلوك» offers seven answers, not «مصمت», «عازل» or «هوردي»; the questions that ask them are asked beside it', () {
      final List<_Ask> asks = _asks('blockKind');
      expect(asks.length, 2);
      expect(<String>{for (final _Ask a in asks) a.offer.name}, <String>{'sale', 'wantedBuy'});
      for (final _Ask a in asks) {
        expect(_offered(a.field), _blockKindOffered, reason: _where(a));
      }
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        expect(_offered(_asked('concreteBlock', offer, 'solidHollow')!), <String>['مصمت', 'مفرغ فتحتين', 'مفرغ 3 فتحات', 'هوردي', 'أخرى'], reason: offer.name);
        expect(_asked('concreteBlock', offer, 'insulated')!.kind, SpecKind.boolean, reason: offer.name);
      }
    });

    test('a concrete block\'s «المقاس» offers six sizes and «أخرى», not «مقاس خاص» (a special size is written in «أخرى»), in a sale and a wish to buy', () {
      final List<_Ask> asks = _asks('blockSize');
      expect(asks.length, 2);
      expect(<String>{for (final _Ask a in asks) a.spec.key}, <String>{'concreteBlock'});
      expect(<String>{for (final _Ask a in asks) a.offer.name}, <String>{'sale', 'wantedBuy'});
      for (final _Ask a in asks) {
        expect(_offered(a.field), _blockSizeOffered, reason: _where(a));
      }
    });

    test('«حالة الصيانة» offers four answers, not «تحتاج صيانة», in a sale and a hire of each of the 48 equipment types (96 type-modes); a wish is not asked it', () {
      final List<_Ask> asks = _asks('maintenanceStatus');
      expect(asks.length, 96);
      expect(<String>{for (final _Ask a in asks) a.offer.name}, <String>{'sale', 'rent'});
      expect(<String>{for (final _Ask a in asks) a.spec.key}.length, 48);
      for (final _Ask a in asks) {
        expect(a.spec.group.family, ListingFamily.equipment, reason: _where(a));
        expect(_offered(a.field), _maintenanceOffered, reason: _where(a));
      }
      for (final ListingOfferType wish in <ListingOfferType>[_buy, _wantRent]) {
        expect(_asked('excavator', wish, 'maintenanceStatus'), isNull, reason: '${wish.name}: a wish asks the year of the block and nothing else');
        expect(_asked('excavator', wish, 'manufactureYear'), isNotNull, reason: 'CONTROL: ${wish.name} asks the year');
      }
    });

    test('«التوفر» offers «متوفر الآن», «متوفر حسب الطلب», «دفعة قادمة» and «أخرى» in a sale of every type (146), and a hire still offers three (74); a wish is not asked it', () {
      final List<_Ask> asks = _asks('availability');
      expect(asks.length, 220);
      int sales = 0, hires = 0;
      for (final _Ask a in asks) {
        if (a.offer == _sale) {
          sales++;
          expect(_offered(a.field), _saleAvailabilityOffered, reason: _where(a));
        } else {
          hires++;
          expect(a.offer, _rent, reason: _where(a));
          expect(_offered(a.field), _rentAvailabilityOffered, reason: _where(a));
        }
      }
      expect(<int>[sales, hires], <int>[146, 74]);
      expect(_asked('cement', _buy, 'availability'), isNull, reason: 'a wish has no stock');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ what the catalogue keeps
  group('THE CATALOGUE KEEPS EVERY CHIP, and declares the retirements written out here', () {
    SpecField declared(String type, String key) => _t(type).fields.firstWhere((SpecField f) => f.key == key);

    test('the options of the six questions are the seed\'s, in order, retired chips included', () {
      expect(declared('engineParts', 'partGrade').options, _partGradeOptions);
      expect(kRentFields.firstWhere((SpecField f) => f.key == 'fuelResponsibility').options, _fuelOptions);
      expect(declared('generatorSet', 'powerSource').options, _powerSourceOptions);
      expect(declared('concreteBlock', 'blockKind').options, _blockKindOptions);
      expect(kMachineFields.firstWhere((SpecField f) => f.key == 'maintenanceStatus').options, _maintenanceOptions);
      expect(kSupplyFields.firstWhere((SpecField f) => f.key == 'availability').options, _availabilityOptions);
      expect(declared('concreteBlock', 'blockSize').options, _blockSizeOptions);
    });

    test('the retirements the catalogue DECLARES (the form adds two more per mode, below): this set, and no other, and each is one of its question\'s options', () {
      final Map<String, Set<String>> byKey = <String, Set<String>>{};
      final Map<String, Set<String>> typesOf = <String, Set<String>>{};
      void walk(String where, Iterable<SpecField> fields) {
        for (final SpecField f in fields) {
          if (f.retired.isEmpty) continue;
          expect(f.options, containsAll(f.retired), reason: '$where / ${f.key}: a retired chip is one of the options');
          byKey.putIfAbsent(f.key, () => <String>{}).addAll(f.retired);
          typesOf.putIfAbsent(f.key, () => <String>{}).add(where);
        }
      }
      for (final ListingTypeSpec spec in kListingTypes.values) {
        walk(spec.key, spec.fields);
      }
      walk('kCommonFields', kCommonFields);
      walk('kUnitFields', kUnitFields);
      walk('kMachineFields', kMachineFields);
      walk('kSupplyFields', kSupplyFields);
      walk('kRentFields', kRentFields);
      walk('kWantedFields', kWantedFields);
      expect(byKey, <String, Set<String>>{
        'partGrade': <String>{'مستعملة', 'مجدّدة'},
        'fuelResponsibility': <String>{'مشمول في السعر'},
        'powerSource': <String>{'كهرباء', 'بطارية (شحن)', 'طاقة شمسية', 'يدوي'},
        'blockKind': <String>{'مصمت', 'عازل', 'هوردي'},
        'blockSize': <String>{'مقاس خاص'},
        'minRentalPeriod': <String>{'نصف يوم', '3 أشهر'},
        'requestScope': <String>{'تأجير'},
        'hammerKind': <String>{'هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)'},
        // Goods catalogue C5b: eight questions whose chip carried an English word keep it as an option and retire it, the Arabic chip taking its place. One type declares each.
        'excavatorClass': <String>{'ذراع طويل (Long Reach)', 'هدم عالي (High Reach)'},
        'craneKind': <String>{'أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)'},
        'systemType': <String>{'كابلوك (Cuplock)'},
        'tyreKind': <String>{'مصمت (Solid)'},
        'facadeSystem': <String>{'ستيك (Stick)'},
        'driveSystem': <String>{'جر بتروس (Traction)'},
        'weldingMachineKind': <String>{'MIG', 'TIG'},
        // Goods B16: a rebar's four «Grade» chips, the same way («درجة …» in their place).
        'rebarGrade': <String>{'Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)'},
      });
      expect(typesOf['powerSource'], <String>{'generatorSet'}, reason: 'only the generator set DECLARES a retirement of power chips; the machine block, a water pump and a power tool declare all nine, and the form retires «يدوي» (and «كهرباء» of seven) and B18\'s chips per type in askedFor, `kRetiredChipsOfType` (C5a, B18)');
      expect(typesOf['partGrade'], _partTypes.toSet(), reason: 'the spare-part block is one declaration spread under the eight types');
      expect(typesOf['hammerKind'], <String>{'demolitionHammer'}, reason: 'C4: the hammer alone');
      expect(<String, Set<String>>{for (final String k in <String>['excavatorClass', 'craneKind', 'systemType', 'tyreKind', 'facadeSystem', 'driveSystem', 'weldingMachineKind', 'rebarGrade']) k: typesOf[k]!}, <String, Set<String>>{
        'excavatorClass': <String>{'excavator'},
        'craneKind': <String>{'towerCrane'},
        'systemType': <String>{'scaffoldFrame'},
        'tyreKind': <String>{'tyresWheels'},
        'facadeSystem': <String>{'curtainWall'},
        'driveSystem': <String>{'elevator'},
        'weldingMachineKind': <String>{'weldingMachine'},
        'rebarGrade': <String>{'rebar'},
      }, reason: 'C5b and B16: each renamed question is declared by one type alone');
    });

    test('the two retirements a MODE makes: «تحتاج صيانة» in a sale and a hire, «كمية محدودة» in a sale (a hire retires it and «دفعة قادمة» already) are not in the catalogue\'s declarations', () {
      expect(kMachineFields.firstWhere((SpecField f) => f.key == 'maintenanceStatus').retired, isEmpty);
      expect(kSupplyFields.firstWhere((SpecField f) => f.key == 'availability').retired, isEmpty);
      expect(_asked('excavator', _sale, 'maintenanceStatus')!.retired, <String>['تحتاج صيانة']);
      expect(_asked('excavator', _rent, 'maintenanceStatus')!.retired, <String>['تحتاج صيانة']);
      expect(_asked('cement', _sale, 'availability')!.retired, <String>['كمية محدودة']);
      expect(_asked('excavator', _rent, 'availability')!.retired, <String>['دفعة قادمة', 'كمية محدودة']);
    });

    test('F7: every declaration of «مصدر الطاقة» in the catalogue is a choice with the same nine options in the same order and no range, the generator set\'s own included', () {
      final List<(String, SpecField)> all = <(String, SpecField)>[
        for (final ListingTypeSpec spec in kListingTypes.values)
          for (final SpecField f in spec.fields)
            if (f.key == 'powerSource') (spec.key, f),
        for (final SpecField f in kMachineFields)
          if (f.key == 'powerSource') ('kMachineFields', f),
      ];
      expect(<String>{for (final (String, SpecField) p in all) p.$1}, containsAll(<String>['generatorSet', 'waterPump', 'powerTool', 'solarSystem', 'demolitionHammer', 'kMachineFields']));
      for (final (String, SpecField) p in all) {
        final SpecField f = p.$2;
        expect(<Object?>[f.kind, f.min, f.max, f.options, f.label], <Object?>[SpecKind.choice, null, null, _powerSourceOptions, 'مصدر الطاقة'], reason: p.$1);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the words
  group('THE WORDS of the changed hints, per type and mode where they are drawn', () {
    test('«نوع القطعة»: one hint under the eight spare-part types, in every mode (18 type-modes)', () {
      final List<_Ask> asks = _asks('partGrade');
      expect(asks.length, 18);
      for (final _Ask a in asks) {
        expect(a.field.hint, _partGradeHint, reason: _where(a));
      }
      expect(_partGradeHint.length, 60);
    });

    test('the two hints that send the seller below («تُسأل أدناه») are true: in the one step 2, «مصمت / مفرغ» and «عازل» are drawn below «نوع البلوك», and «الحالة» (a wish\'s «الحالة المقبولة») below «نوع القطعة», in all 20 type-modes that ask them', () {
      const String blockHint = 'خامة البلوك وصنعه، والمصمت والعازل والهوردي تُسأل أدناه';
      final List<_Ask> blocks = _asks('blockKind');
      final List<_Ask> parts = _asks('partGrade');
      expect(blocks.length, 2);
      expect(parts.length, 18);
      for (final _Ask a in blocks) {
        final List<String> drawn = <String>[for (final SpecField f in askedInStepTwo(a.spec, a.offer)) f.key];
        expect(a.field.hint, blockHint, reason: _where(a));
        expect(drawn.indexOf('blockKind'), greaterThanOrEqualTo(0), reason: _where(a));
        expect(drawn.indexOf('solidHollow'), greaterThan(drawn.indexOf('blockKind')), reason: _where(a));
        expect(drawn.indexOf('insulated'), greaterThan(drawn.indexOf('blockKind')), reason: _where(a));
      }
      for (final _Ask a in parts) {
        final List<String> drawn = <String>[for (final SpecField f in askedInStepTwo(a.spec, a.offer)) f.key];
        expect(drawn.indexOf('partGrade'), greaterThanOrEqualTo(0), reason: _where(a));
        expect(drawn.indexOf('condition'), greaterThan(drawn.indexOf('partGrade')), reason: _where(a));
      }
    });

    test('«الوقود على»: one hint under a hire of each of the 41 types with an engine', () {
      final List<_Ask> asks = _asks('fuelResponsibility');
      expect(asks.length, 41);
      for (final _Ask a in asks) {
        expect(a.field.hint, _fuelHint, reason: _where(a));
      }
      expect(_fuelHint.length, 52);
    });

    test('a generator set\'s «مصدر الطاقة» says the fuel of its engine in every mode, and it is the only type that says so', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent]) {
        expect(_asked('generatorSet', offer, 'powerSource')!.hint, _generatorPowerHint, reason: offer.name);
      }
      // A wish says the fuel it wants, not the plate it reads (goods D2).
      for (final ListingOfferType offer in <ListingOfferType>[_buy, _wantRent]) {
        expect(_asked('generatorSet', offer, 'powerSource')!.hint, 'الوقود الذي تريد أن يعمل به محرك المولد', reason: offer.name);
      }
      expect(_generatorPowerHint.length, 50);
      expect(<String>{for (final _Ask a in _asks('powerSource')) if (a.spec.key != 'generatorSet') '${a.field.hint}'}.contains(_generatorPowerHint), isFalse);
    });

    test('interlock pavers say their own «المقاس» (length and width) and «السماكة» (a tile\'s) in a sale and a wish to buy; a red brick and a precast piece keep the three dimensions, a tile its thickness', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        expect(_asked('interlockPavers', offer, 'dimensions')!.hint, _paverSizeHint, reason: offer.name);
        expect(_asked('interlockPavers', offer, 'thicknessMm')!.hint, _paverThicknessHint, reason: offer.name);
        expect(_asked('redBrick', offer, 'dimensions')!.hint, 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم', reason: 'CONTROL: ${offer.name}');
        expect(_asked('ceramicPorcelain', offer, 'thicknessMm')!.hint, offer == _buy ? 'سُمك القطعة الذي تحتاجه بالمليمتر، مثل 12' : 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12',
            reason: 'CONTROL: ${offer.name} (a wish says what it needs: goods D2)');
      }
      expect(_paverSizeHint.length, 31);
      expect(_paverThicknessHint.length, 36);
    });

    test('each is short, ends in no full stop, opens with no order, holds a Latin digit and no Arabic-Indic one, and is not its label', () {
      for (final (String, String) h in <(String, String)>[('نوع القطعة', _partGradeHint), ('الوقود على', _fuelHint), ('مصدر الطاقة', _generatorPowerHint), ('المقاس', _paverSizeHint), ('السماكة', _paverThicknessHint)]) {
        expect(h.$2.length, lessThanOrEqualTo(60), reason: h.$1);
        expect(h.$2.endsWith('.'), isFalse, reason: h.$1);
        expect(h.$2.startsWith('اختر ') || h.$2.startsWith('أدخل ') || h.$2.startsWith('اكتب '), isFalse, reason: h.$1);
        expect(RegExp('[٠-٩۰-۹]').hasMatch(h.$2), isFalse, reason: h.$1);
        expect(h.$2, isNot(h.$1));
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the pavers
  group('INTERLOCK PAVERS keep the seed: the same keys, labels, kinds, units, ranges and order as before their own words', () {
    String line(SpecField f) => '${f.key}|${f.label}|${f.kind.name}|${f.unit ?? ''}|${f.min ?? ''}|${f.max ?? ''}|${f.required}|${f.options.join('/')}';

    test('the eight declarations, in order', () {
      expect(<String>[for (final SpecField f in _t('interlockPavers').fields) line(f)], <String>[
        'dimensions|المقاس|text||||false|',
        'compressiveStrength|مقاومة الضغط|decimal|كجم/سم²|0|2000|false|',
        'waterAbsorption|امتصاص الماء|decimal|٪|0|100|false|',
        'colour|اللون|text||||false|',
        'sasoCertified|مطابق للمواصفة السعودية (SASO)|boolean||||false|',
        'solidHollow|مصمت / مفرغ|choice||||false|مصمت/مفرغ فتحتين/مفرغ 3 فتحات/هوردي/أخرى',
        'insulated|عازل|boolean||||false|',
        'thicknessMm|السماكة|decimal|مم|0|5000|false|',
      ]);
    });

    test('the other masonry types keep their order (the two questions extracted from the shared list went back in the same place)', () {
      expect(<String>[for (final SpecField f in _t('redBrick').fields) f.key], <String>['dimensions', 'compressiveStrength', 'waterAbsorption', 'colour', 'sasoCertified', 'solidHollow', 'insulated']);
      expect(<String>[for (final SpecField f in _t('precastConcrete').fields) f.key], <String>['precastKind', 'dimensions', 'compressiveStrength', 'waterAbsorption', 'colour', 'sasoCertified', 'solidHollow', 'insulated']);
      expect(<String>[for (final SpecField f in _t('concreteBlock').fields) f.key], <String>['blockKind', 'blockSize', 'dimensions', 'compressiveStrength', 'waterAbsorption', 'colour', 'sasoCertified', 'solidHollow', 'insulated']);
    });

    test('what a seller of pavers is asked, in order: the six own questions (the solid or hollow and the insulation are never asked, C1)', () {
      final List<String> own = <String>[for (final SpecField f in askedFor(_t('interlockPavers'), _sale)) f.key].take(6).toList();
      expect(own, <String>['dimensions', 'compressiveStrength', 'waterAbsorption', 'colour', 'sasoCertified', 'thicknessMm']);
      expect(_asked('interlockPavers', _sale, 'solidHollow'), isNull);
      expect(_asked('interlockPavers', _sale, 'insulated'), isNull);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ a stored retired answer
  group('A STORED RETIRED ANSWER, as plain functions: it checks, it is opened unchanged, and it is sent back', () {
    for (final _Case c in _retiredCases) {
      test('${c.type} / ${c.offer.name} / ${c.key}: «${c.chip}»', () {
        final ListingTypeSpec spec = _t(c.type);
        final SpecField asked = _asked(c.type, c.offer, c.key)!;
        expect(asked.retired, contains(c.chip), reason: 'CONTROL: the chip is retired in this type and mode');
        expect(asked.options, contains(c.chip), reason: 'and is still an option, so a stored answer is valid');
        final Map<String, dynamic> specs = <String, dynamic>{...filledSpecs(spec, c.offer), c.key: c.chip};
        expect(listingAnswerProblem(asked, c.chip), isNull);
        expect(listingSpecProblems(spec, c.offer, specs, asked: askedFor(spec, c.offer)).where((({String key, String message}) p) => p.key == c.key), isEmpty);
        final String unit = listingModeOf(c.offer).isTimed ? '' : spec.units.first;
        final ListingOpening opened = openListingInForm(spec: spec, stored: c.offer, storedPriceUnit: ListingPriceUnit.perUnit, unit: unit, quantity: '10', minOrder: '', price: '100', specs: specs, model: '');
        expect(opened.specs[c.key], c.chip, reason: 'opened unchanged');
        expect(specsToSend(spec, c.offer, unit, opened.specs)[c.key], c.chip, reason: 'sent back unchanged');
      });
    }
  });

  group('A STORED RETIRED ANSWER, through the form: an edit draws it SELECTED (and no other retired chip), and sends it back', () {
    // name, type, mode, the answers the saved row holds, and the chips each question DRAWS with it (written out: the stored retired chip in its place, no other retired one).
    final List<({String name, String type, ListingOfferType offer, Map<String, String> held, Map<String, List<String>> drawn})> cases = <({String name, String type, ListingOfferType offer, Map<String, String> held, Map<String, List<String>> drawn})>[
      (
        name: 'engine parts sale holding «مستعملة»', type: 'engineParts', offer: _sale, held: <String, String>{'partGrade': 'مستعملة'},
        drawn: <String, List<String>>{'partGrade': <String>['أصلية (وكالة)', 'تجارية', 'مستعملة', 'أخرى']},
      ),
      (
        name: 'engine parts sale holding «مجدّدة»', type: 'engineParts', offer: _sale, held: <String, String>{'partGrade': 'مجدّدة'},
        drawn: <String, List<String>>{'partGrade': <String>['أصلية (وكالة)', 'تجارية', 'مجدّدة', 'أخرى']},
      ),
      (
        name: 'excavator hire holding «مشمول في السعر» and «تحتاج صيانة»', type: 'excavator', offer: _rent, held: <String, String>{'fuelResponsibility': 'مشمول في السعر', 'maintenanceStatus': 'تحتاج صيانة'},
        drawn: <String, List<String>>{
          'fuelResponsibility': <String>['المؤجر', 'المستأجر', 'مشمول في السعر', 'أخرى'],
          'maintenanceStatus': <String>['صيانة دورية بالوكالة', 'صيانة دورية بورشة', 'تحتاج صيانة', 'غير معروف', 'أخرى'],
        },
      ),
      (
        name: 'excavator sale holding «تحتاج صيانة»', type: 'excavator', offer: _sale, held: <String, String>{'maintenanceStatus': 'تحتاج صيانة'},
        drawn: <String, List<String>>{'maintenanceStatus': <String>['صيانة دورية بالوكالة', 'صيانة دورية بورشة', 'تحتاج صيانة', 'غير معروف', 'أخرى']},
      ),
      (
        name: 'generator sale holding «كهرباء»', type: 'generatorSet', offer: _sale, held: <String, String>{'powerSource': 'كهرباء'},
        drawn: <String, List<String>>{'powerSource': <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'أخرى']},
      ),
      (
        name: 'generator hire holding «يدوي»', type: 'generatorSet', offer: _rent, held: <String, String>{'powerSource': 'يدوي'},
        drawn: <String, List<String>>{'powerSource': <String>['ديزل', 'بنزين', 'غاز', 'هجين', 'يدوي', 'أخرى']},
      ),
      (
        name: 'demolition hammer sale holding «هوائية»', type: 'demolitionHammer', offer: _sale, held: <String, String>{'hammerKind': 'هوائية'},
        drawn: <String, List<String>>{'hammerKind': <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'هوائية', 'أخرى']},
      ),
      (
        name: 'demolition hammer hire holding «هيدروليكية»', type: 'demolitionHammer', offer: _rent, held: <String, String>{'hammerKind': 'هيدروليكية'},
        drawn: <String, List<String>>{'hammerKind': <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'هيدروليكية', 'أخرى']},
      ),
      (
        name: 'concrete block sale holding «مصمت»', type: 'concreteBlock', offer: _sale, held: <String, String>{'blockKind': 'مصمت'},
        drawn: <String, List<String>>{'blockKind': <String>['عادي', 'مصمت', 'بركاني', 'بخار (أوتوكليف)', 'سوبركس', 'ديكوري', 'خرساني خفيف', 'أخرى']},
      ),
      (
        name: 'concrete block sale holding «عازل»', type: 'concreteBlock', offer: _sale, held: <String, String>{'blockKind': 'عازل'},
        drawn: <String, List<String>>{'blockKind': <String>['عادي', 'عازل', 'بركاني', 'بخار (أوتوكليف)', 'سوبركس', 'ديكوري', 'خرساني خفيف', 'أخرى']},
      ),
      (
        name: 'concrete block sale holding «هوردي»', type: 'concreteBlock', offer: _sale, held: <String, String>{'blockKind': 'هوردي'},
        drawn: <String, List<String>>{'blockKind': <String>['عادي', 'بركاني', 'هوردي', 'بخار (أوتوكليف)', 'سوبركس', 'ديكوري', 'خرساني خفيف', 'أخرى']},
      ),
      (
        name: 'concrete block sale holding «مقاس خاص» and no size written', type: 'concreteBlock', offer: _sale, held: <String, String>{'blockSize': 'مقاس خاص'},
        drawn: <String, List<String>>{'blockSize': <String>['10 سم', '15 سم', '20 سم', '25 سم', '30 سم', '40 سم', 'مقاس خاص', 'أخرى']},
      ),
      (
        name: 'cement sale holding «كمية محدودة»', type: 'cement', offer: _sale, held: <String, String>{'availability': 'كمية محدودة'},
        drawn: <String, List<String>>{'availability': <String>['متوفر الآن', 'متوفر حسب الطلب', 'دفعة قادمة', 'كمية محدودة', 'أخرى']},
      ),
    ];

    for (final c in cases) {
      testWidgets('an edit of an ${c.name}', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: _old(c.type, c.offer, c.held), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        for (final MapEntry<String, List<String>> q in c.drawn.entries) {
          final Finder scope = scopeOf(c.type, c.offer, q.key);
          expect(scope, findsOneWidget, reason: q.key);
          expect(chipsOf(tester, scope), q.value, reason: '${q.key}: the stored retired chip is drawn in its place, and no other retired one');
          expect(_picked(tester, scope, c.held[q.key]!), isTrue, reason: '${q.key}: «${c.held[q.key]}» is selected');
          for (final String other in q.value) {
            if (other != c.held[q.key]) expect(_picked(tester, scope, other), isFalse, reason: '${q.key}: «$other»');
          }
        }
        await nextStep(tester, 3);
        await sendForm(tester, edit: true);
        final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
        for (final MapEntry<String, String> h in c.held.entries) {
          expect(specs[h.key], h.value, reason: '${h.key}: sent back unchanged, so the form checked it');
        }
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the fold
  group('THE FOLD of «مقاس خاص»: a concrete block that holds its size opens with it written in «أخرى» (the whole opened map)', () {
    ListingOpening open(String type, ListingOfferType stored, Map<String, dynamic> specs) => openListingInForm(
        spec: _t(type), stored: stored, storedPriceUnit: ListingPriceUnit.perUnit, unit: _t(type).units.first, quantity: '10', minOrder: '', price: '100', specs: specs, model: '');

    test('the size becomes «أخرى: {the size}» and the size stays (a save drops it, it is not asked), in a sale and a wish to buy', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        expect(open('concreteBlock', offer, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40×20×15 سم'}).specs,
            <String, dynamic>{'blockSize': 'أخرى: 40×20×15 سم', 'dimensions': '40×20×15 سم'}, reason: offer.name);
      }
      // The other answers are carried as they are.
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockKind': 'عادي', 'blockSize': 'مقاس خاص', 'dimensions': '60×20×20'}).specs,
          <String, dynamic>{'blockKind': 'عادي', 'blockSize': 'أخرى: 60×20×20', 'dimensions': '60×20×20'});
    });

    test('the size is cleaned and trimmed as the «أخرى» box would: the white space at both ends and the hidden characters go, the words in the middle stay', () {
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '  40×20×15 سم \n'}).specs['blockSize'], 'أخرى: 40×20×15 سم');
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40\u200B×20×15'}).specs['blockSize'], 'أخرى: 40×20×15');
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40 سم\tعرض'}).specs['blockSize'], 'أخرى: 40 سم عرض');
    });

    test('NO SIZE, nothing to write: the chip stays as it was (a missing key, a blank, a size of hidden characters only, a number)', () {
      for (final Map<String, dynamic> specs in <Map<String, dynamic>>[
        <String, dynamic>{'blockSize': 'مقاس خاص'},
        <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': ''},
        <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '   '},
        <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '\u200B\u200E'},
        <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': 40},
        <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': null},
      ]) {
        expect(open('concreteBlock', _sale, specs).specs, specs, reason: '$specs');
      }
    });

    test('A SIZE THAT STARTS WITH «أخرى» folds nothing, in a sale and a wish to buy (the whole opened map): «مقاس خاص» stays selected and the size stays, never «أخرى: أخرى…»', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        for (final String size in <String>['أخرى', 'أخرى:', 'أخرى: 50×20×25', '  أخرى: 50×20×25 \n', '\u200Bأخرى: 50×20×25']) {
          final Map<String, dynamic> specs = <String, dynamic>{'blockKind': 'عادي', 'blockSize': 'مقاس خاص', 'dimensions': size};
          expect(open('concreteBlock', offer, specs).specs, specs, reason: '${offer.name}: «$size»');
        }
      }
      // CONTROL: the word anywhere but at the start is a size like any other, and folds.
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '50×20×25 أخرى'}).specs['blockSize'], 'أخرى: 50×20×25 أخرى');
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '50×20×25'}).specs['blockSize'], 'أخرى: 50×20×25');
    });

    test('TOO LONG: 100 characters fold and 101 do not (the limit of a written «أخرى», counted after the trim)', () {
      final String hundred = 'س' * 100;
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': hundred}).specs['blockSize'], 'أخرى: $hundred');
      expect(open('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': ' $hundred '}).specs['blockSize'], 'أخرى: $hundred', reason: 'the white space at the ends is not counted');
      final Map<String, dynamic> long = <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '$hundredس'};
      expect(open('concreteBlock', _sale, long).specs, long);
      expect(listingAnswerProblem(_asked('concreteBlock', _sale, 'blockSize')!, 'أخرى: $hundred'), isNull, reason: 'CONTROL: the folded answer checks');
      expect(listingAnswerProblem(_asked('concreteBlock', _sale, 'blockSize')!, 'أخرى: $hundredس'), isNotNull, reason: 'CONTROL: 101 would not, so the bound is the limit of the box');
    });

    test('ANY OTHER ANSWER to «المقاس» folds nothing, however it is written: another size, the bare «أخرى», an «أخرى» already written, a near miss of the chip', () {
      for (final Object? size in <Object?>['20 سم', 'أخرى', 'أخرى: 45 سم', 'مقاس  خاص', 'مقاس خاص ', ' مقاس خاص', 'مقاس', null]) {
        final Map<String, dynamic> specs = <String, dynamic>{'blockSize': size, 'dimensions': '40×20×15 سم'};
        expect(open('concreteBlock', _sale, specs).specs, specs, reason: '«$size»');
      }
    });

    test('AN OFFER THE TYPE DOES NOT MAKE folds nothing: an old hire of blocks opens with no offer and its answers as they were', () {
      final Map<String, dynamic> specs = <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40×20×15 سم'};
      final ListingOpening opened = openListingInForm(
          spec: _t('concreteBlock'), stored: _rent, storedPriceUnit: ListingPriceUnit.perMonth, unit: '', quantity: '', minOrder: '', price: '100', specs: specs, model: '');
      expect(opened.offer, isNull, reason: 'CONTROL: the type is not hired, so the opening has no offer');
      expect(opened.specs, specs);
    });

    test('ONLY A CONCRETE BLOCK folds: the same two answers under a red brick or a precast piece (which keep the piece\'s «المقاس» and have no «مقاس خاص») are carried as they are', () {
      for (final String type in <String>['redBrick', 'precastConcrete', 'interlockPavers']) {
        final Map<String, dynamic> specs = <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40×20×15 سم'};
        expect(open(type, _sale, specs).specs, specs, reason: type);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the form drawn
  group('THE FORM DRAWN: step 2 of a new listing draws the chips and the words of the batch, and not the retired chips', () {
    testWidgets('a sale of engine parts: «نوع القطعة» draws three chips under its new hint, and «الحالة» beside it still offers the used and the reconditioned', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('engineParts', _sale));
      expect(stepTwoTitle, findsOneWidget);
      final Finder grade = scopeOf('engineParts', _sale, 'partGrade');
      expect(chipsOf(tester, grade), _partGradeOffered);
      for (final String retired in <String>['مستعملة', 'مجدّدة']) {
        expect(inside(grade, find.widgetWithText(ChoiceChip, retired)), findsNothing, reason: retired);
      }
      expect(inside(grade, find.text(_partGradeHint)), findsOneWidget);
      expect(chipsOf(tester, scopeOf('engineParts', _sale, 'condition')), containsAll(<String>['مستعمل - جيد', 'مجدّد']));
    });

    testWidgets('a hire of an excavator: «الوقود على» draws three chips under its new hint, «حالة الصيانة» four, «التوفر» three; CONTROL: its «مصدر الطاقة» (the machine block\'s) draws five, no «يدوي» (C5a)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _rent));
      expect(stepTwoTitle, findsOneWidget);
      final Finder fuel = scopeOf('excavator', _rent, 'fuelResponsibility');
      expect(chipsOf(tester, fuel), _fuelOffered);
      expect(inside(fuel, find.text(_fuelHint)), findsOneWidget);
      expect(chipsOf(tester, scopeOf('excavator', _rent, 'maintenanceStatus')), _maintenanceOffered);
      expect(chipsOf(tester, scopeOf('excavator', _rent, 'availability')), _rentAvailabilityOffered);
      expect(chipsOf(tester, scopeOf('excavator', _rent, 'powerSource')), <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى']);
    });

    testWidgets('a sale of an excavator: «حالة الصيانة» draws four chips and «التوفر» four', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      expect(chipsOf(tester, scopeOf('excavator', _sale, 'maintenanceStatus')), _maintenanceOffered);
      expect(chipsOf(tester, scopeOf('excavator', _sale, 'availability')), _saleAvailabilityOffered);
    });

    testWidgets('a sale of a generator set: «مصدر الطاقة» draws five chips under the generator\'s own hint; CONTROL: a water pump draws seven under the machine block\'s (B18: no gas, no battery)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('generatorSet', _sale));
      expect(stepTwoTitle, findsOneWidget);
      final Finder power = scopeOf('generatorSet', _sale, 'powerSource');
      expect(chipsOf(tester, power), _generatorPowerOffered);
      expect(inside(power, find.text(_generatorPowerHint)), findsOneWidget);
      await _another(tester, stepTwoDraft('waterPump', _sale));
      expect(chipsOf(tester, scopeOf('waterPump', _sale, 'powerSource')), <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى']);
    });

    testWidgets('a sale of concrete blocks: «نوع البلوك» draws seven chips; CONTROL: «مصمت / مفرغ» still draws «مصمت» and «هوردي», and a red brick\'s asks the same', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('concreteBlock', _sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(chipsOf(tester, scopeOf('concreteBlock', _sale, 'blockKind')), _blockKindOffered);
      expect(chipsOf(tester, scopeOf('concreteBlock', _sale, 'solidHollow')), <String>['مصمت', 'مفرغ فتحتين', 'مفرغ 3 فتحات', 'هوردي', 'أخرى']);
      await _another(tester, stepTwoDraft('redBrick', _sale));
      expect(chipsOf(tester, scopeOf('redBrick', _sale, 'solidHollow')), <String>['مصمت', 'مفرغ فتحتين', 'مفرغ 3 فتحات', 'هوردي', 'أخرى']);
    });

    testWidgets('a sale of concrete blocks: «المقاس» draws six sizes and «أخرى»; a wish to buy draws the same', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('concreteBlock', _sale));
      expect(chipsOf(tester, scopeOf('concreteBlock', _sale, 'blockSize')), _blockSizeOffered);
      await _another(tester, stepTwoDraft('concreteBlock', _buy));
      expect(chipsOf(tester, scopeOf('concreteBlock', _buy, 'blockSize')), _blockSizeOffered);
    });

    testWidgets('a sale of cement: «التوفر» draws «متوفر الآن», «متوفر حسب الطلب», «دفعة قادمة» and «أخرى»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('cement', _sale));
      expect(chipsOf(tester, scopeOf('cement', _sale, 'availability')), _saleAvailabilityOffered);
    });

    testWidgets('a sale of interlock pavers: «المقاس» and «السماكة» draw their own hints, in the order the seed has, and a red brick draws the three dimensions', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('interlockPavers', _sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(inside(scopeOf('interlockPavers', _sale, 'dimensions'), find.text(_paverSizeHint)), findsOneWidget);
      expect(inside(scopeOf('interlockPavers', _sale, 'thicknessMm'), find.text(_paverThicknessHint)), findsOneWidget);
      final double size = tester.getTopLeft(scopeOf('interlockPavers', _sale, 'dimensions')).dy;
      final double thickness = tester.getTopLeft(scopeOf('interlockPavers', _sale, 'thicknessMm')).dy;
      expect(size, lessThan(thickness), reason: 'the size is asked before the thickness, as before');
      await _another(tester, stepTwoDraft('redBrick', _sale));
      expect(inside(scopeOf('redBrick', _sale, 'dimensions'), find.text('الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم')), findsOneWidget);
    });
  });

  group('THE FOLD through the form: an edit and a draft open with «أخرى» picked and the size in its box, and the save sends the written answer and not the size', () {
    bool otherPicked(WidgetTester tester, Finder scope) => tester.widget<ChoiceChip>(inside(scope, find.byKey(const ValueKey<String>('spec-other-chip')))).selected;
    String otherBox(WidgetTester tester, Finder scope) => tester.widget<TextField>(inside(scope, find.byKey(const ValueKey<String>('spec-other-text')))).controller!.text;

    testWidgets('THE EDIT of a concrete block holding «مقاس خاص» and its size: «أخرى» is picked, its box holds the size, «مقاس خاص» is not drawn, and what is sent holds blockSize «أخرى: …» and no dimensions', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _old('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40×20×15 سم'}), screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      final Finder scope = scopeOf('concreteBlock', _sale, 'blockSize');
      expect(chipsOf(tester, scope), _blockSizeOffered, reason: 'the retired chip is not the stored answer any more, so it is not drawn');
      expect(otherPicked(tester, scope), isTrue);
      expect(otherBox(tester, scope), '40×20×15 سم');
      for (final String size in <String>['10 سم', '40 سم']) {
        expect(_picked(tester, scope, size), isFalse, reason: size);
      }
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(specs['blockSize'], 'أخرى: 40×20×15 سم');
      expect(specs, isNot(contains('dimensions')), reason: 'not asked, so not sent (F4)');
    });

    testWidgets('THE DRAFT of a wish to buy blocks: the same, and the wish sends it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft('concreteBlock', _buy, specs: <String, dynamic>{'blockSize': 'مقاس خاص', 'dimensions': '40×20×15 سم'}, extra: <String, dynamic>{'unit': 'قطعة', 'quantity': '5'}), screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      final Finder scope = scopeOf('concreteBlock', _buy, 'blockSize');
      expect(otherPicked(tester, scope), isTrue);
      expect(otherBox(tester, scope), '40×20×15 سم');
      await nextStep(tester, 3);
      await sendForm(tester);
      final Map<String, dynamic> specs = sentOne(api).specs;
      expect(specs['blockSize'], 'أخرى: 40×20×15 سم');
      expect(specs, isNot(contains('dimensions')));
    });

    testWidgets('AN EDIT HOLDING «مقاس خاص» WITH NO SIZE keeps the chip selected and drawn, and sends it back (CONTROL of the fold: nothing to write, nothing changed)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _old('concreteBlock', _sale, <String, dynamic>{'blockSize': 'مقاس خاص'}), screen: kTallStep, openOnStep: 1);
      final Finder scope = scopeOf('concreteBlock', _sale, 'blockSize');
      expect(_picked(tester, scope, 'مقاس خاص'), isTrue);
      expect(otherPicked(tester, scope), isFalse);
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['blockSize'], 'مقاس خاص');
    });
  });
}
