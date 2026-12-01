// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHAT STEP 2 ASKS, PER MODE (goods plan B5; PLAN.md §3.2, §5.2, §11 S21-S23), asked of the plain functions that decide it. The §5.2 table is written out here by hand, row by row, and
// held to witnesses of every family in each of the four modes: the questions asked, which are required, the words each is asked in, the answers it offers. The catalogue's declarations are
// the SUPERSET (the server keeps its per-group composition); `askedFor` is the narrower thing the form asks, and every test of it says which row of the table it holds.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';

const ListingOfferType _sale = ListingOfferType.sale,
    _rent = ListingOfferType.rent,
    _buy = ListingOfferType.wantedBuy,
    _wantRent = ListingOfferType.wantedRent;

const List<ListingOfferType> _modes = <ListingOfferType>[_sale, _rent, _buy, _wantRent];

ListingTypeSpec _t(String key) => kListingTypes[key]!;

List<String> _keys(Iterable<SpecField> fields) => <String>[for (final SpecField f in fields) f.key];

SpecField _field(String type, ListingOfferType offer, String key) => askedFor(_t(type), offer).singleWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type under ${offer.name} does not ask «$key»'));

bool _asks(String type, ListingOfferType offer, String key) => askedFor(_t(type), offer).any((SpecField f) => f.key == key);

/// The answers a question OFFERS: its options less the ones retired from the chips (still valid in an old answer, never drawn again).
List<String> _offered(SpecField f) => <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];

/// Every type that is hired, by the offers it declares.
List<ListingTypeSpec> get _hired => <ListingTypeSpec>[for (final ListingTypeSpec t in kListingTypes.values) if (t.offerTypes.contains(_rent)) t];

/// The types WITH AN ENGINE (a motor that burns fuel, or a driver), written out by group, one type at a time, and never read from `typeHasEngine`: 41 of the equipment family's 56 types and the
/// generators. Out of it, each for its own reason: the 6 shoring types (a scaffold is put up, not driven), a caravan or site office (`portableCabin`: towed and lifted) and the surveyor's
/// instruments (`surveyEquipment`: no motor). Every «أخرى» type of the equipment family is IN: an unknown machine is not told it has none.
const Map<String, List<String>> _enginesByGroup = <String, List<String>>{
  'heavyEquipment': <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer', 'bulldozer', 'grader', 'roller', 'pilingRig', 'otherHeavyEquipment'],
  'liftingEquipment': <String>['mobileCrane', 'towerCrane', 'forklift', 'manLift', 'scissorLift', 'telehandler', 'hoistWinch', 'gantryCrane', 'otherLiftingEquipment'],
  'plantEquipment': <String>['crusherScreen', 'batchPlant', 'asphaltPlant', 'asphaltPaver', 'otherPlantEquipment'],
  'siteEquipment': <String>['airCompressor', 'concreteMixer', 'weldingMachine', 'lightingTower', 'dewateringPump', 'rebarMachine', 'otherSiteEquipment'],
  'transport': <String>['dumpTruck', 'mixerTruck', 'concretePumpTruck', 'waterTanker', 'lowbedTrailer', 'flatbedTruck', 'fuelTanker', 'vacuumTruck', 'otherTransport'],
  'miscEquipment': <String>['otherMiscEquipment'],
  'electrical': <String>['generatorSet'],
};

/// The equipment family's types that have NO engine, by hand: the three that are not a machine at all, and the six of shoring.
const List<String> _engineless = <String>['portableCabin', 'surveyEquipment', 'scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring', 'otherShoring'];

final Set<String> _engineTypes = <String>{for (final List<String> keys in _enginesByGroup.values) ...keys};

bool _isMachineByHand(ListingTypeSpec t) => _engineTypes.contains(t.key);

/// The four questions of the machine block that describe an engine, and the four that stay asked of the whole equipment family.
const List<String> _engineQuestionKeys = <String>['operatingHours', 'powerSource', 'serialNumber', 'hercRegistered'];
const List<String> _wholeFamilyMachineKeys = <String>['manufactureYear', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc'];

/// The witnesses, one or more of each family and kind (the plan's «a witness of each family»): materials sold only (cement, a tile), a machine of each kind (an excavator, a tower
/// crane, a generator), scaffolding and a second shoring type, tools sold only and a tool that is hired, a spare part sold only and an attachment that is hired, and each «أخرى» kind.
const List<String> _witnesses = <String>[
  'cement',
  'ceramicPorcelain',
  'excavator',
  'towerCrane',
  'generatorSet',
  'scaffoldFrame',
  'trenchShoring',
  'handTool',
  'powerTool',
  'engineParts',
  'equipmentAttachment',
  'otherMiscMaterials',
  'otherMiscEquipment',
  'otherMiscTools',
  'otherMiscSpareParts',
  'otherMiscGeneral',
  'otherShoring',
];

/// The supply block's six questions, and the machine block's eight.
const List<String> _supplyKeys = <String>['availability', 'leadTimeDays', 'deliveryScope', 'deliveryIncluded', 'offloading', 'warrantyMonths'];
const List<String> _machineBlockKeys = <String>['manufactureYear', 'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc'];

void main() {
  group('the witnesses are the families the plan names', () {
    test('every witness exists, and between them they stand for every family, every shoring type and every «أخرى» kind', () {
      final Set<ListingFamily> families = <ListingFamily>{};
      for (final String k in _witnesses) {
        expect(kListingTypes, contains(k));
        families.add(_t(k).group.family);
      }
      expect(families, ListingFamily.values.toSet());
    });

    test('THE ENGINES: 41 of the 146 types (the equipment family less its shoring, its caravans and its survey instruments, and the generators), listed by group by hand; the other 105 have none', () {
      expect(_engineTypes.length, 41);
      for (final MapEntry<String, List<String>> g in _enginesByGroup.entries) {
        for (final String key in g.value) {
          expect(kListingTypes, contains(key));
          expect(kListingTypes[key]!.group.name, g.key, reason: '$key is listed under the wrong group');
        }
      }
      final List<ListingTypeSpec> engines = <ListingTypeSpec>[for (final ListingTypeSpec t in kListingTypes.values) if (typeHasEngine(t)) t];
      expect(engines.length, 41);
      for (final ListingTypeSpec t in kListingTypes.values) {
        expect(typeHasEngine(t), _isMachineByHand(t), reason: t.key);
      }
      expect(<String>[for (final ListingTypeSpec t in typesInGroup(ListingGroup.shoring)) t.key], <String>['scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring', 'otherShoring']);
      for (final String key in _engineless) {
        expect(typeHasEngine(_t(key)), isFalse, reason: key);
        expect(_t(key).group.family, ListingFamily.equipment, reason: '$key is of the equipment family and still has no engine');
      }
    });
  });

  group('EVERY TYPE, every mode it is offered in: the form asks a subset of the catalogue, in its order', () {
    test('askedFor never invents a question: each is one the superset declares, by key, kind and answers, in the superset\'s order', () {
      for (final ListingTypeSpec t in kListingTypes.values) {
        for (final ListingOfferType o in t.offerTypes) {
          final List<SpecField> superset = fieldsFor(t, o);
          int at = -1;
          for (final SpecField asked in askedFor(t, o)) {
            final int found = superset.indexWhere((SpecField d) => d.key == asked.key);
            expect(found, greaterThan(at), reason: '${t.key} under ${o.name}: «${asked.key}» is declared, after the one before it');
            at = found;
            final SpecField declared = superset[found];
            expect(asked.kind, declared.kind, reason: '${t.key}/${asked.key}');
            expect(asked.options, declared.options, reason: '${t.key}/${asked.key}: the answers are the declaration\'s (what is not offered is retired, never taken out)');
            expect(asked.unit, declared.unit, reason: '${t.key}/${asked.key}');
          }
        }
      }
    });

    test('a question is asked once, and step 2 and step 3 share none', () {
      for (final ListingTypeSpec t in kListingTypes.values) {
        for (final ListingOfferType o in t.offerTypes) {
          final List<String> asked = _keys(askedFor(t, o));
          expect(asked.toSet().length, asked.length, reason: '${t.key} under ${o.name}');
          expect(_keys(askedInStepTwo(t, o)).toSet().intersection(stepThreeKeys(t, o)), isEmpty, reason: '${t.key} under ${o.name}');
        }
      }
    });

    test('A SALE AND A HIRE ASK SOMETHING REQUIRED (so the line under the title is never false); A WISH REQUIRES NOTHING but «نطاق الطلب» of a purchase and «حدد الصنف» of an «أخرى» type', () {
      for (final ListingTypeSpec t in kListingTypes.values) {
        for (final ListingOfferType o in t.offerTypes) {
          final List<String> required = <String>[for (final SpecField f in askedInStepTwo(t, o)) if (f.required) f.key];
          if (o == _sale || o == _rent) {
            expect(required, contains('condition'), reason: '${t.key} under ${o.name}');
            continue;
          }
          final List<String> expected = <String>[if (o == _buy) 'requestScope', if (t.key.startsWith('other')) 'otherKind'];
          expect(required.toSet(), expected.toSet(), reason: '${t.key} under ${o.name}');
          // …and the step 3 ones a wish asks (the unit-bound, the payment) are optional too.
          for (final SpecField f in <SpecField>[...unitBoundFieldsFor(t, o, 'كرتون'), ...unitBoundFieldsFor(t, o, 'طبلية'), ...priceTermFieldsFor(t, o, <String, dynamic>{'deliveryScope': 'داخل المدينة'})]) {
            expect(f.required, isFalse, reason: '${t.key} under ${o.name}: «${f.key}» is a wish\'s question');
          }
        }
      }
    });

    test('«حدد الصنف» of an «أخرى» type is required in EVERY mode: a moderator must know what it is', () {
      final List<ListingTypeSpec> others = <ListingTypeSpec>[for (final ListingTypeSpec t in kListingTypes.values) if (t.key.startsWith('other')) t];
      expect(others.length, 27);
      for (final ListingTypeSpec t in others) {
        for (final ListingOfferType o in _modes) {
          final SpecField f = _field(t.key, o, 'otherKind');
          expect(f.required, isTrue, reason: '${t.key} under ${o.name}');
          expect(f.label, 'حدد الصنف');
        }
      }
    });

    test('NO MODE asks the question of the one it is not: «التركيب والفك» only of a hire, the three machine-only questions only of a machine\'s hire', () {
      for (final ListingTypeSpec t in kListingTypes.values) {
        for (final ListingOfferType o in t.offerTypes) {
          expect(_asks(t.key, o, 'installDismantle'), o == _rent && t.group == ListingGroup.shoring, reason: '${t.key} under ${o.name}');
          for (final String k in <String>['withOperator', 'shiftHours', 'fuelResponsibility']) {
            expect(_asks(t.key, o, k), o == _rent && _isMachineByHand(t), reason: '${t.key} under ${o.name}: «$k»');
          }
        }
      }
    });
  });

  group('THE ENGINE QUESTIONS (goods B5 fix F5): one predicate decides what an engine is, and it drives both blocks', () {
    test('«ساعات التشغيل», «مصدر الطاقة», «الرقم التسلسلي (الشاصي)» and «مسجّلة في مركز تنظيم المعدات الثقيلة» are asked only of a type with an engine; the other four of the machine block stay asked of the whole equipment family', () {
      int equipment = 0;
      for (final ListingTypeSpec t in kListingTypes.values) {
        if (t.group.family != ListingFamily.equipment) continue;
        equipment++;
        final bool engine = _isMachineByHand(t);
        for (final ListingOfferType o in _modes.where(t.offerTypes.contains)) {
          final bool wish = o == _buy || o == _wantRent;
          for (final String k in _engineQuestionKeys) {
            expect(_asks(t.key, o, k), engine && !wish, reason: '${t.key} under ${o.name}: «$k» is an engine question');
          }
          expect(_asks(t.key, o, 'manufactureYear'), isTrue, reason: '${t.key} under ${o.name}: the year of make is asked of the whole family, in every mode');
          for (final String k in <String>['inspectionValidTo', 'maintenanceStatus', 'ownershipDoc']) {
            expect(_asks(t.key, o, k), !wish, reason: '${t.key} under ${o.name}: «$k» is asked of the whole equipment family, as a sale and a hire ask it');
          }
        }
      }
      expect(equipment, 48, reason: 'the equipment family: 9 heavy, 9 lifting, 5 plant, 9 site, 9 transport, 6 shoring and 1 misc');
    });

    test('A CARAVAN, A SURVEY INSTRUMENT AND A SCAFFOLD: a hire asks «سنة الصنع», the inspection, the upkeep and the proof of ownership, and no engine question, no operator, no shift and no fuel', () {
      for (final String key in <String>['portableCabin', 'surveyEquipment', 'scaffoldFrame', 'otherShoring']) {
        for (final ListingOfferType o in <ListingOfferType>[_sale, _rent]) {
          for (final String k in <String>[..._engineQuestionKeys, 'withOperator', 'shiftHours', 'fuelResponsibility']) {
            expect(_asks(key, o, k), isFalse, reason: '$key under ${o.name}: «$k»');
          }
          for (final String k in _wholeFamilyMachineKeys) {
            expect(_asks(key, o, k), isTrue, reason: '$key under ${o.name}: «$k»');
          }
        }
        expect(_asks(key, _wantRent, 'requestScope'), isFalse, reason: '$key: a wish to hire a thing with no driver asks nobody who drives it');
      }
      // …and an excavator still asks all of it.
      for (final String k in <String>[..._engineQuestionKeys, ..._wholeFamilyMachineKeys]) {
        expect(_asks('excavator', _sale, k), isTrue, reason: k);
        expect(_asks('excavator', _rent, k), isTrue, reason: k);
      }
      for (final String k in <String>['withOperator', 'shiftHours', 'fuelResponsibility']) {
        expect(_asks('excavator', _rent, k), isTrue, reason: k);
      }
    });

    test('a generator is asked none of the machine block (it never was) but the three questions its own type declares, and still asks its operator, shift and fuel when hired', () {
      // «مصدر الطاقة» is the generator's OWN question (its type declares it), not the machine block's; since goods catalogue C4 so are «سنة الصنع» and «ساعات التشغيل» (its own words): the other five of the block are still not asked.
      for (final String k in _machineBlockKeys.where((String k) => k != 'manufactureYear' && k != 'powerSource' && k != 'operatingHours')) {
        expect(_asks('generatorSet', _rent, k), isFalse, reason: k);
      }
      for (final String k in <String>['manufactureYear', 'operatingHours', 'powerSource']) {
        expect(_asks('generatorSet', _rent, k), isTrue, reason: k);
        expect(kListingTypes['generatorSet']!.fields.any((SpecField f) => f.key == k), isTrue, reason: '$k: declared by the type itself, not drawn from the machine block');
      }
      for (final String k in <String>['withOperator', 'shiftHours', 'fuelResponsibility']) {
        expect(_asks('generatorSet', _rent, k), isTrue, reason: k);
      }
    });
  });

  group('للبيع: as declared (§5.2, the first column)', () {
    test('a sale of cement asks its own questions and the batch, the shelf life and what is declared under «الحالة», and its «التوفر» keeps its three answers and «أخرى» (C2: «كمية محدودة» is retired)', () {
      final List<String> asked = _keys(askedInStepTwo(_t('cement'), _sale));
      expect(asked, <String>[
        'cementType', 'strengthClass', 'batchDate', 'shelfLifeMonths', 'sasoCertified', 'saberCert', 'storageCondition',
        'condition', 'origin', 'sellerKind',
        'availability', 'leadTimeDays', 'deliveryScope', 'offloading', 'warrantyMonths',
      ]);
      expect(stepThreeKeys(_t('cement'), _sale), <String>{'palletCount', 'packageWeight', 'packaging', 'deliveryIncluded', 'paymentTerms'}, reason: 'C1: a cement counts the bags of its pallet and is not asked «عدد القطع»');
      final SpecField availability = _field('cement', _sale, 'availability');
      expect(availability.required, isTrue);
      expect(_offered(availability), <String>['متوفر الآن', 'متوفر حسب الطلب', 'دفعة قادمة', 'أخرى'], reason: 'C2: «كمية محدودة» is retired in a sale as it is in a hire (step 3\'s quantity says how much there is)');
      expect(_field('cement', _sale, 'deliveryScope').required, isTrue);
      expect(_field('cement', _sale, 'deliveryScope').label, 'نطاق التوصيل');
    });

    test('«الحالة» of a sale is required, seven answers, and «أي حالة» is never offered', () {
      for (final String type in _witnesses) {
        final SpecField f = _field(type, _sale, 'condition');
        expect(f.label, 'الحالة', reason: type);
        expect(f.required, isTrue, reason: type);
        expect(_offered(f), <String>['جديد', 'مستعمل - ممتاز', 'مستعمل - جيد', 'مستعمل - يحتاج صيانة', 'مجدّد', 'فائض مشروع', 'سكراب'], reason: type);
      }
    });

    test('an excavator for sale asks its whole machine block; a scaffold asks the four questions of it that are not an engine\'s: the plan says «all» of a sale, less what describes an engine', () {
      for (final String type in <String>['excavator', 'towerCrane', 'scaffoldFrame']) {
        for (final String k in _machineBlockKeys) {
          expect(_asks(type, _sale, k), type != 'scaffoldFrame' || !_engineQuestionKeys.contains(k), reason: '$type: $k');
        }
        for (final String k in _supplyKeys) {
          expect(_asks(type, _sale, k), isTrue, reason: '$type: $k');
        }
      }
    });
  });

  group('للإيجار (§5.2, S21, S22)', () {
    test('«الحالة» of a hire is required and offers five answers: «سكراب» and «فائض مشروع» are not offered to someone who hires, and «أي حالة» is not either', () {
      for (final ListingTypeSpec t in _hired) {
        final SpecField f = _field(t.key, _rent, 'condition');
        expect(f.required, isTrue, reason: t.key);
        expect(_offered(f), <String>['جديد', 'مستعمل - ممتاز', 'مستعمل - جيد', 'مستعمل - يحتاج صيانة', 'مجدّد'], reason: t.key);
        // Retired, not removed: an old hire that held one of them still passes its check.
        for (final String old in <String>['سكراب', 'فائض مشروع']) {
          expect(f.options, contains(old), reason: '${t.key}: «$old» stays a valid answer');
        }
      }
    });

    test('THE SUPPLY BLOCK of a hire is «التوفر» (required: «متوفر الآن», «متوفر حسب الطلب», «أخرى») and «نطاق الخدمة» (required, with its hint); never the lead time, the unloading, the warranty or «السعر شامل التوصيل» (S22)', () {
      for (final ListingTypeSpec t in _hired) {
        final SpecField availability = _field(t.key, _rent, 'availability');
        expect(availability.required, isTrue, reason: t.key);
        expect(_offered(availability), <String>['متوفر الآن', 'متوفر حسب الطلب', 'أخرى'], reason: t.key);
        for (final String old in <String>['دفعة قادمة', 'كمية محدودة']) {
          expect(availability.options, contains(old), reason: '${t.key}: «$old» stays valid in an old answer');
        }
        final SpecField scope = _field(t.key, _rent, 'deliveryScope');
        expect(scope.label, 'نطاق الخدمة', reason: t.key);
        expect(scope.hint, 'إلى أين تنقل المعدة للمستأجر', reason: t.key);
        expect(scope.required, isTrue, reason: t.key);
        expect(scope.options, <String>['بدون توصيل', 'داخل المدينة', 'داخل المنطقة', 'جميع مناطق المملكة'], reason: t.key);
        for (final String never in <String>['leadTimeDays', 'offloading', 'warrantyMonths', 'deliveryIncluded']) {
          expect(_asks(t.key, _rent, never), isFalse, reason: '${t.key}: «$never»');
        }
      }
    });

    test('«أقل مدة إيجار» offers the periods in the order of their length, ending «مدة المشروع», «أخرى»; «نصف يوم» and «3 أشهر» are retired and stay valid', () {
      for (final ListingTypeSpec t in _hired) {
        final SpecField f = _field(t.key, _rent, 'minRentalPeriod');
        expect(f.required, isTrue, reason: t.key);
        expect(_offered(f), <String>['ساعة', 'يوم', 'أسبوع', 'شهر', 'ستة أشهر', 'سنة', 'مدة المشروع', 'أخرى'], reason: t.key);
        expect(f.retired, <String>['نصف يوم', '3 أشهر'], reason: t.key);
        for (final String old in f.retired) {
          expect(f.options, contains(old), reason: '${t.key}: «$old» is still a good stored answer');
          expect(validateListingSpecs(t, _rent, <String, dynamic>{'minRentalPeriod': old}, asked: <SpecField>[f]), isNull, reason: '${t.key}: an old hire of half a day passes');
        }
      }
    });

    test('A MACHINE\'S HIRE asks «التأجير مع مشغّل» (required), the shift and the fuel; a SCAFFOLD, A FORMWORK, A TOOL AND AN ATTACHMENT\'S asks none of the three (S21)', () {
      for (final ListingTypeSpec t in _hired) {
        final bool machine = _isMachineByHand(t);
        expect(_asks(t.key, _rent, 'withOperator'), machine, reason: t.key);
        expect(_asks(t.key, _rent, 'shiftHours'), machine, reason: t.key);
        expect(_asks(t.key, _rent, 'fuelResponsibility'), machine, reason: t.key);
        if (machine) {
          expect(_field(t.key, _rent, 'withOperator').required, isTrue, reason: t.key);
          expect(_field(t.key, _rent, 'withOperator').label, 'التأجير مع مشغّل', reason: t.key);
        }
      }
      for (final String t in <String>['scaffoldFrame', 'steelFormwork', 'powerTool', 'equipmentAttachment', 'otherMiscTools', 'otherShoring']) {
        expect(_asks(t, _rent, 'withOperator'), isFalse, reason: t);
        expect(_asks(t, _rent, 'minRentalPeriod'), isTrue, reason: '$t still asks its least hire');
        expect(_asks(t, _rent, 'maintenanceResponsibility'), isTrue, reason: t);
        expect(_asks(t, _rent, 'insuranceCover'), isTrue, reason: t);
      }
    });

    test('«التركيب والفك» is a question of EVERY shoring type, asked of a hire alone: three answers and «أخرى», optional, with its hint', () {
      for (final ListingTypeSpec t in typesInGroup(ListingGroup.shoring)) {
        final SpecField f = _field(t.key, _rent, 'installDismantle');
        expect(f.label, 'التركيب والفك', reason: t.key);
        expect(f.kind, SpecKind.choice, reason: t.key);
        expect(f.required, isFalse, reason: t.key);
        expect(f.options, <String>['مشمول', 'على المستأجر', 'برسوم إضافية', 'أخرى'], reason: t.key);
        expect(f.hint, 'من يركّبها ويفكّها عند المستأجر، وهل في ذلك رسوم', reason: t.key);
        for (final ListingOfferType o in <ListingOfferType>[_sale, _buy, _wantRent]) {
          expect(_asks(t.key, o, 'installDismantle'), isFalse, reason: '${t.key} under ${o.name}');
        }
        // The catalogue declares it on the type, so the server keeps it for the type whatever the mode.
        expect(_t(t.key).fields.map((SpecField d) => d.key), contains('installDismantle'), reason: t.key);
      }
    });

    test('a hire of scaffolding does not ask the old «التركيب والفك مشمول» as well: the new question is the one', () {
      for (final String t in <String>['scaffoldFrame', 'steelFormwork']) {
        expect(_t(t).fields.map((SpecField d) => d.key), contains('installationIncluded'), reason: '$t declares it');
        expect(_asks(t, _rent, 'installationIncluded'), isFalse, reason: t);
        expect(_asks(t, _sale, 'installationIncluded'), isTrue, reason: '$t: a sale prices it in, as before');
      }
      // …but a type that has no «التركيب والفك» keeps what it declared.
      expect(_asks('gantryCrane', _rent, 'installationIncluded'), isTrue);
    });

    test('A HIRE HAS NO UNIT BLOCK: none of the questions that are bound to a unit', () {
      for (final ListingTypeSpec t in _hired) {
        for (final String k in kUnitBoundKeys) {
          expect(_asks(t.key, _rent, k), isFalse, reason: '${t.key}: $k');
        }
      }
    });

    test('the hire\'s price terms and its own questions: «النقل إلى الموقع مشمول», «مبلغ التأمين (الضمان)» and «طريقة السداد» go to step 3, the rest stay', () {
      expect(stepThreeKeys(_t('excavator'), _rent), <String>{'transportIncluded', 'rentDeposit', 'paymentTerms'});
      expect(_keys(askedInStepTwo(_t('excavator'), _rent)), <String>[
        'excavatorClass', 'enginePowerHp', 'operatingWeightTon', 'bucketCapacityM3', 'driveType', 'cabinAc', 'attachmentsIncluded', 'digDepthM', 'hammerLine',
        'condition', 'origin', 'sellerKind',
        'manufactureYear', 'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc',
        'availability', 'deliveryScope',
        'withOperator', 'minRentalPeriod', 'shiftHours', 'fuelResponsibility', 'maintenanceResponsibility', 'insuranceCover',
      ]);
      expect(_keys(askedInStepTwo(_t('scaffoldFrame'), _rent)), <String>[
        'systemType', 'maxHeightM', 'galvanized', 'installDismantle',
        'condition', 'origin', 'sellerKind',
        'manufactureYear', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc',
        'availability', 'deliveryScope',
        'minRentalPeriod', 'maintenanceResponsibility', 'insuranceCover',
      ]);
    });
  });

  group('مطلوب (§5.2, S23): the type\'s own questions, all optional', () {
    test('A WANTED MACHINE (an excavator): its own questions optional; «الحالة المقبولة» with «أي حالة»; the machine block is «سنة الصنع (من)» alone; no supply block', () {
      for (final ListingOfferType o in <ListingOfferType>[_buy, _wantRent]) {
        final List<String> asked = _keys(askedInStepTwo(_t('excavator'), o));
        expect(asked.sublist(0, 9), <String>['excavatorClass', 'enginePowerHp', 'operatingWeightTon', 'bucketCapacityM3', 'driveType', 'cabinAc', 'attachmentsIncluded', 'digDepthM', 'hammerLine'], reason: o.name);
        expect(asked.sublist(9, 13), <String>['condition', 'origin', 'sellerKind', 'manufactureYear'], reason: o.name);
        for (final String never in <String>[..._supplyKeys, 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc', 'operatingHours', 'powerSource', 'batchDate', 'shelfLifeMonths', 'installationIncluded']) {
          expect(_asks('excavator', o, never), isFalse, reason: '${o.name}: «$never»');
        }
        expect(_field('excavator', o, 'excavatorClass').required, isFalse, reason: 'its own required question is optional for a wish: ${o.name}');
        final SpecField year = _field('excavator', o, 'manufactureYear');
        expect(year.label, 'سنة الصنع (من)');
        expect(year.required, isFalse);
        final SpecField condition = _field('excavator', o, 'condition');
        expect(condition.label, 'الحالة المقبولة');
        expect(condition.required, isFalse);
        // A wish to buy accepts all seven and «أي حالة»; a wish to RENT is not offered «سكراب» or «فائض مشروع»: no hire offers them, so such a wish could never be matched (F12).
        expect(_offered(condition), o == _buy
            ? <String>['جديد', 'مستعمل - ممتاز', 'مستعمل - جيد', 'مستعمل - يحتاج صيانة', 'مجدّد', 'فائض مشروع', 'سكراب', 'أي حالة']
            : <String>['جديد', 'مستعمل - ممتاز', 'مستعمل - جيد', 'مستعمل - يحتاج صيانة', 'مجدّد', 'أي حالة'], reason: o.name);
        if (o == _wantRent) {
          expect(condition.retired, containsAll(<String>['سكراب', 'فائض مشروع']), reason: 'retired from the chips');
          expect(condition.options, containsAll(<String>['سكراب', 'فائض مشروع']), reason: 'and still a good answer of an old wish');
        }
        expect(_field('excavator', o, 'origin').required, isFalse);
        expect(_field('excavator', o, 'sellerKind').required, isFalse, reason: '«صفة المعلن» is optional for a wish');
        expect(_field('excavator', o, 'sellerKind').label, 'صفة المعلن');
      }
    });

    test('A WANTED TILE and A WANTED CEMENT never ask the batch, the shelf life or «السعر شامل التركيب»', () {
      for (final String t in <String>['cement', 'ceramicPorcelain']) {
        for (final String never in <String>['batchDate', 'shelfLifeMonths', 'installationIncluded', ..._supplyKeys]) {
          expect(_asks(t, _buy, never), isFalse, reason: '$t: «$never»');
        }
        expect(_asks(t, _sale, 'batchDate') || _asks(t, _sale, 'availability'), isTrue, reason: '…while a sale of it does ask them');
      }
      // A door has «السعر شامل التركيب» of its own, and a wish is never asked it.
      expect(_asks('doorWood', _sale, 'installationIncluded'), isTrue);
      expect(_asks('doorWood', _buy, 'installationIncluded'), isFalse);
      expect(stepThreeKeys(_t('doorWood'), _buy), isNot(contains('installationIncluded')));
    });

    test('«نطاق الطلب» of a PURCHASE is required: «توريد فقط», «توريد وتركيب», «أخرى»; the hiring answers are retired from it and stay valid', () {
      for (final String type in _witnesses) {
        final SpecField f = _field(type, _buy, 'requestScope');
        expect(f.label, 'نطاق الطلب', reason: type);
        expect(f.required, isTrue, reason: type);
        expect(_offered(f), <String>['توريد فقط', 'توريد وتركيب', 'أخرى'], reason: type);
        for (final String old in <String>['تأجير', 'تأجير بدون مشغل', 'تأجير مع مشغل']) {
          expect(f.options, contains(old), reason: '$type: «$old» stays a valid stored answer');
        }
      }
    });

    test('«المشغّل» of a wish to HIRE is a machine\'s alone, optional: «تأجير بدون مشغل», «تأجير مع مشغل», «أخرى»; the old «تأجير» is retired from the chips', () {
      for (final ListingTypeSpec t in _hired) {
        final bool machine = _isMachineByHand(t);
        expect(_asks(t.key, _wantRent, 'requestScope'), machine, reason: t.key);
        if (!machine) continue;
        final SpecField f = _field(t.key, _wantRent, 'requestScope');
        expect(f.label, 'المشغّل', reason: t.key);
        expect(f.required, isFalse, reason: t.key);
        expect(_offered(f), <String>['تأجير بدون مشغل', 'تأجير مع مشغل', 'أخرى'], reason: t.key);
        for (final String old in <String>['تأجير', 'توريد فقط', 'توريد وتركيب']) {
          expect(f.options, contains(old), reason: '${t.key}: «$old» stays valid in an old answer');
          expect(f.retired, contains(old), reason: '${t.key}: «$old» is not drawn');
        }
      }
    });

    test('«المدة المطلوبة» is a hire\'s alone; «مطلوب قبل تاريخ» is both; the site is «مطلوب التوصيل للموقع» of a purchase and «مطلوب نقلها للموقع» of a hire', () {
      for (final ListingTypeSpec t in _hired) {
        expect(_asks(t.key, _buy, 'neededDuration'), isFalse, reason: t.key);
        expect(_asks(t.key, _wantRent, 'neededDuration'), isTrue, reason: t.key);
        expect(_asks(t.key, _buy, 'neededByDate') && _asks(t.key, _wantRent, 'neededByDate'), isTrue, reason: t.key);
        expect(_field(t.key, _buy, 'deliveryToSite').label, 'مطلوب التوصيل للموقع', reason: t.key);
        expect(_field(t.key, _wantRent, 'deliveryToSite').label, 'مطلوب نقلها للموقع', reason: t.key);
        expect(_field(t.key, _wantRent, 'neededDuration').required, isFalse, reason: t.key);
      }
    });

    test('a wish to hire a scaffold asks nothing about an operator, and a wish for a tool or a part asks no machine block at all', () {
      expect(_asks('scaffoldFrame', _wantRent, 'requestScope'), isFalse);
      expect(_asks('powerTool', _wantRent, 'requestScope'), isFalse);
      expect(_asks('equipmentAttachment', _wantRent, 'requestScope'), isFalse);
      for (final String k in _machineBlockKeys) {
        expect(_asks('handTool', _buy, k), isFalse, reason: k);
        expect(_asks('engineParts', _buy, k), isFalse, reason: k);
      }
    });

    test('a wish asks no supply block, no hire block and none of the questions of the other kind of wish', () {
      for (final String t in _witnesses) {
        final ListingTypeSpec spec = _t(t);
        for (final ListingOfferType o in <ListingOfferType>[_buy, _wantRent]) {
          if (!spec.offerTypes.contains(o)) continue;
          for (final String k in <String>[..._supplyKeys, 'minRentalPeriod', 'withOperator', 'shiftHours', 'fuelResponsibility', 'maintenanceResponsibility', 'insuranceCover', 'transportIncluded', 'rentDeposit']) {
            expect(_asks(t, o, k), isFalse, reason: '$t under ${o.name}: «$k»');
          }
        }
      }
    });
  });

  group('the form\'s header line is never false (§3.2)', () {
    test('a SALE and a HIRE: «المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك»', () {
      for (final ListingMode m in <ListingMode>[ListingMode.sale, ListingMode.rent]) {
        expect(listingStepTwoLine(m, 'حفار / بوكلين', anyRequired: true), 'أسئلة عن حفار / بوكلين. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك');
      }
    });

    test('a WISH that asks nothing required says so: «كلها اختيارية، وتساعد البائعين على فهم ما تحتاجه»', () {
      expect(listingStepTwoLine(ListingMode.wantedRent, 'حفار / بوكلين', anyRequired: false), 'أسئلة عن حفار / بوكلين. كلها اختيارية، وتساعد البائعين على فهم ما تحتاجه');
      // The step 2 of a wish to hire a machine has nothing required; of a purchase, «نطاق الطلب» is, and of an «أخرى» type «حدد الصنف» is.
      expect(askedInStepTwo(_t('excavator'), _wantRent).any((SpecField f) => f.required), isFalse);
      expect(askedInStepTwo(_t('excavator'), _buy).any((SpecField f) => f.required), isTrue);
      expect(askedInStepTwo(_t('otherMiscEquipment'), _wantRent).any((SpecField f) => f.required), isTrue);
    });

    test('a WISH that asks something required says which are marked, and that the rest are optional', () {
      expect(listingStepTwoLine(ListingMode.wantedBuy, 'أسمنت', anyRequired: true), 'أسئلة عن أسمنت. المعلَّم بـ * مطلوب، والباقي اختياري ويساعد البائعين على فهم ما تحتاجه');
    });
  });

  group('«سنة الصنع» goes up to next year (the declaration keeps 2100 for the server)', () {
    test('every machine, in every mode that asks it, takes next year at most; the catalogue still says 2100', () {
      final DateTime now = DateTime.utc(2026, 11, 27);
      expect(listingMaxManufactureYear(now), 2027);
      for (final String type in <String>['excavator', 'towerCrane', 'scaffoldFrame', 'otherMiscEquipment']) {
        for (final ListingOfferType o in _modes) {
          final SpecField f = askedFor(_t(type), o, now: now).singleWhere((SpecField d) => d.key == 'manufactureYear');
          expect(f.max, 2027, reason: '$type under ${o.name}');
          expect(f.min, 1950, reason: '$type under ${o.name}');
          expect(validateListingSpecs(_t(type), o, <String, dynamic>{'manufactureYear': 2027}, asked: <SpecField>[f]), isNull);
          expect(validateListingSpecs(_t(type), o, <String, dynamic>{'manufactureYear': 2028}, asked: <SpecField>[f]), isNotNull, reason: '$type under ${o.name}: 2028 is refused');
        }
      }
      expect(kMachineFields.singleWhere((SpecField f) => f.key == 'manufactureYear').max, 2100);
    });
  });

  group('what is SENT: a question a mode drops is never sent, whatever a draft or an edit held (§5.2)', () {
    final Map<String, dynamic> everything = <String, dynamic>{
      'condition': 'جديد',
      'availability': 'متوفر الآن',
      'deliveryScope': 'داخل المدينة',
      'leadTimeDays': 5,
      'offloading': 'على المشتري',
      'warrantyMonths': 12,
      'serialNumber': 'ABC123',
      'hercRegistered': true,
      'ownershipDoc': 'فاتورة شراء',
      'manufactureYear': 2020,
      'operatingHours': 1000,
      'withOperator': 'مع مشغل',
      'shiftHours': 8,
      'fuelResponsibility': 'المستأجر',
      'minRentalPeriod': 'يوم',
      'requestScope': 'توريد فقط',
      'installDismantle': 'مشمول',
      'installationIncluded': true,
      'batchDate': '2026-01-01',
      'excavatorClass': 'متوسط',
    };

    test('A HIRE of an excavator sends its hire answers and drops the warranty, the lead time, the unloading and the wish\'s «نطاق الطلب» (S22)', () {
      final Map<String, dynamic> sent = specsToSend(_t('excavator'), _rent, '', everything);
      for (final String kept in <String>['condition', 'availability', 'deliveryScope', 'serialNumber', 'hercRegistered', 'ownershipDoc', 'manufactureYear', 'operatingHours', 'withOperator', 'shiftHours', 'fuelResponsibility', 'minRentalPeriod', 'excavatorClass']) {
        expect(sent, contains(kept), reason: kept);
      }
      for (final String dropped in <String>['leadTimeDays', 'offloading', 'warrantyMonths', 'requestScope', 'installDismantle', 'installationIncluded', 'batchDate']) {
        expect(sent, isNot(contains(dropped)), reason: dropped);
      }
    });

    test('A HIRE of scaffolding drops the operator, the shift and the fuel it was once asked, and the yes-or-no that «التركيب والفك» replaces, and keeps «التركيب والفك» (S21)', () {
      final Map<String, dynamic> sent = specsToSend(_t('scaffoldFrame'), _rent, '', everything);
      expect(sent['installDismantle'], 'مشمول');
      for (final String dropped in <String>['withOperator', 'shiftHours', 'fuelResponsibility', 'installationIncluded', 'warrantyMonths', 'leadTimeDays', 'offloading']) {
        expect(sent, isNot(contains(dropped)), reason: dropped);
      }
    });

    test('A WISH to buy a machine drops the serial number, the ownership proof, HERC, the hours, the supply block and the hire\'s questions, and keeps what a wish asks (S23)', () {
      final Map<String, dynamic> sent = specsToSend(_t('excavator'), _buy, 'وحدة', everything);
      expect(_keys2(sent), <String>{'condition', 'manufactureYear', 'requestScope', 'excavatorClass'});
    });

    test('A WISH to buy cement drops the batch date, the shelf life and «السعر شامل التركيب»', () {
      final Map<String, dynamic> sent = specsToSend(_t('cement'), _buy, 'كيس', <String, dynamic>{'batchDate': '2026-01-01', 'shelfLifeMonths': 6, 'installationIncluded': true, 'strengthClass': '42.5', 'condition': 'جديد'});
      expect(_keys2(sent), <String>{'strengthClass', 'condition', 'packaging'});
    });

    test('A SALE sends all it was asked: the same answers a sale has always sent', () {
      final Map<String, dynamic> sent = specsToSend(_t('excavator'), _sale, 'وحدة', everything);
      for (final String kept in <String>['condition', 'availability', 'deliveryScope', 'leadTimeDays', 'offloading', 'warrantyMonths', 'serialNumber', 'manufactureYear', 'excavatorClass']) {
        expect(sent, contains(kept), reason: kept);
      }
      for (final String dropped in <String>['withOperator', 'shiftHours', 'fuelResponsibility', 'minRentalPeriod', 'requestScope', 'installDismantle']) {
        expect(sent, isNot(contains(dropped)), reason: '$dropped is another mode\'s');
      }
    });

    test('an answer nobody asks is not sent either, and an empty one never is', () {
      final Map<String, dynamic> sent = specsToSend(_t('cement'), _sale, 'طن', <String, dynamic>{'nobodyAsks': 1, 'condition': 'جديد', 'origin': null});
      expect(_keys2(sent), <String>{'condition'});
    });
  });
}

Set<String> _keys2(Map<String, dynamic> m) => m.keys.toSet();
