// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C4, «THE GENERATOR, THE HAMMER AND THE PLANTS»: the seven questions C4 adds to the catalogue (and the seed, which is deployed BEFORE any app that carries them), and the one fold it makes on open.
//
// WHAT IS PINNED HERE, every expectation written out below and never read from the code under test (K7). (1) THE DECLARATIONS, as literals: a generator set's year and hours, a demolition hammer's kind and «طريقة التشغيل», a crusher plant's
// kind and output, a batch plant's output and mobility, the order each type declares them in (which IS the seed's ordinal), and the asphalt plant's own two, unchanged. (2) WHAT THE FORM ASKS, per mode: the generator's hours are a sale's and
// a hire's and NEVER a wish's (`offers`), its year is asked in every mode and capped at next year, a hammer is not asked «مصدر الطاقة», and every question C4 adds is optional. (3) THE RULE (R10): the non-equipment types that ask the year or the hours
// are the non-equipment types with an engine, and that is the generator set alone. (4) THE RANGES the form checks. (5) THE HAMMER FOLD on open (PLAN §6c, as the lead decided it after the review, C1), as plain functions asserting the WHOLE opened map, and through the form (an edit and a draft): the kind folds only while the power source says nothing more, «بنزين» only beside a kind that names no drive, «كهرباء» never.
// (6) THE FORM DRAWN: the order of the questions, the line under each, the chips, and an old crusher saved without answering the new kind.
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
const List<ListingOfferType> _fourModes = <ListingOfferType>[_sale, _rent, _buy, _wantRent];

ListingTypeSpec _t(String key) => kListingTypes[key]!;

SpecField _declared(String type, String key) => _t(type).fields.firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type does not declare $key'));

SpecField? _asked(String type, ListingOfferType offer, String key) {
  for (final SpecField f in askedFor(_t(type), offer)) {
    if (f.key == key) return f;
  }
  return null;
}

List<String> _askedKeys(String type, ListingOfferType offer) => <String>[for (final SpecField f in askedFor(_t(type), offer)) f.key];

/// The whole of a declaration, field by field: key, label, kind, options, unit, min, max, required, hint, offers, retired.
List<Object?> _shape(SpecField f) => <Object?>[f.key, f.label, f.kind, f.options, f.unit, f.min, f.max, f.required, f.hint, f.offers, f.retired];

/// The chips a question OFFERS: its options less the retired ones.
List<String> _offered(SpecField f) => <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];

String _unitOf(ListingTypeSpec spec, ListingOfferType offer) => listingModeOf(offer).isTimed ? '' : spec.units.first;

// ---------------------------------------------------------------------------------------------------------------- the words, written out

/// «سنة الصنع» as the machine block says it, and the wish's own.
const String _yearHint = 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018';
const String _wishYearHint = 'أقدم سنة صنع تقبلها، مثل 2018';
const String _generatorHoursHint = 'من عداد ساعات المولد، مثل 4500 ساعة';
const String _machineHoursHint = 'من عداد الساعات في المعدة لا الكيلومترات، مثل 4500 ساعة';

const List<String> _hammerKindOptions = <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)', 'أخرى'];
const List<String> _hammerDriveOptions = <String>['كهرباء (سلك)', 'بطارية (شحن)', 'بنزين', 'هوائي (كمبروسر)', 'هيدروليك', 'أخرى'];
const String _hammerDriveHint = 'ما تعمل به الأداة، كما في لوحتها أو كتالوجها';
/// What a WISH reads under it instead (goods D2): the power it wants, not a plate it does not have.
const String _hammerDriveWishHint = 'ما تريد أن تعمل به الأداة';
const String _hammerKindHint = 'بحسب حجم الأداة وقوة ضربتها';

const List<String> _crusherKindOptions = <String>['كسارة فكية (جو)', 'كسارة مخروطية (كون)', 'كسارة صدمية (إمباكت)', 'غربال اهتزازي (سكرين)', 'محطة كسارة كاملة', 'أخرى'];
const String _crusherKindHint = 'بحسب طريقة التكسير، والغربال يفرز المقاسات، والمحطة خط كامل';
const String _crusherOutputHint = 'أقصى كمية ركام تنتجها المعدة في الساعة بالطن، مثل 150';
const String _batchOutputHint = 'أقصى كمية خرسانة تنتجها المحطة في الساعة، مثل 60';
const List<String> _mobilityOptions = <String>['ثابتة', 'متنقلة', 'شبه متنقلة', 'أخرى'];
const String _mobilityHint = 'ثابتة تبقى في موضعها، ومتنقلة تُنقل بين المواقع';

// ---------------------------------------------------------------------------------------------------------------- opening

ListingOpening _open(String type, ListingOfferType stored, Map<String, dynamic> specs) {
  final bool timed = listingModeOf(stored).isTimed;
  return openListingInForm(
    spec: _t(type),
    stored: stored,
    storedPriceUnit: timed ? ListingPriceUnit.perDay : ListingPriceUnit.perUnit,
    unit: timed ? '' : _t(type).units.first,
    quantity: '10',
    minOrder: '',
    price: '100',
    specs: specs,
    model: '',
  );
}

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

/// The line drawn under the question [key], or null while none is.
String? _hintDrawn(String key) {
  final Finder found = find.byKey(ValueKey<String>('spec-hint-$key'), skipOffstage: false);
  if (found.evaluate().isEmpty) return null;
  return (found.evaluate().single.widget as Text).data;
}

double _top(WidgetTester tester, String type, ListingOfferType offer, String key) => tester.getTopLeft(scopeOf(type, offer, key)).dy;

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

  // ------------------------------------------------------------------------------------------------------------------------------ the declarations
  group('THE DECLARATIONS, written out: the seven questions C4 adds, the order each type declares them in (the seed\'s ordinal), and the asphalt plant\'s own two unchanged', () {
    test('GENERATOR SET: five questions, the year and the hours LAST (seed ordinals 4 and 5); the year is the machine block\'s own declaration, the hours its copy with the generator\'s hint and `offers`', () {
      expect(<String>[for (final SpecField f in _t('generatorSet').fields) f.key], <String>['powerKva', 'powerSource', 'soundProof', 'manufactureYear', 'operatingHours']);
      expect(_shape(_declared('generatorSet', 'manufactureYear')), <Object?>['manufactureYear', 'سنة الصنع', SpecKind.integer, <String>[], null, 1950, 2100, false, _yearHint, null, <String>[]]);
      expect(_shape(_declared('generatorSet', 'operatingHours')), <Object?>['operatingHours', 'ساعات التشغيل', SpecKind.integer, <String>[], 'ساعة', 0, 200000, false, _generatorHoursHint, <String>['sale', 'rent'], <String>[]]);
      // F7 without a database: the machine block declares the same two keys, and the server compares kind, range and options of every key declared under a type AND a block. The hours differ in the hint and `offers` alone, which reach no server file.
      for (final String key in <String>['manufactureYear', 'operatingHours']) {
        final SpecField own = _declared('generatorSet', key), block = kMachineFields.firstWhere((SpecField f) => f.key == key);
        expect(<Object?>[own.label, own.kind, own.options, own.unit, own.min, own.max, own.required], <Object?>[block.label, block.kind, block.options, block.unit, block.min, block.max, block.required], reason: key);
      }
      expect(_declared('generatorSet', 'operatingHours').hint, isNot(kMachineFields.firstWhere((SpecField f) => f.key == 'operatingHours').hint), reason: 'the machine block says «لا الكيلومترات», a vehicle\'s');
      expect(kMachineFields.firstWhere((SpecField f) => f.key == 'operatingHours').hint, _machineHoursHint);
    });

    test('DEMOLITION HAMMER: the kind (seven chips, three of them retired: the two that named a drive and, since C5b, the old English «مطرقة كبيرة (Breaker)»), «مصدر الطاقة» (declared, kept), and «طريقة التشغيل» THIRD (seed ordinal 3), optional, six chips in this order', () {
      expect(<String>[for (final SpecField f in _t('demolitionHammer').fields) f.key], <String>['hammerKind', 'powerSource', 'hammerDrive']);
      expect(_shape(_declared('demolitionHammer', 'hammerKind')), <Object?>['hammerKind', 'النوع', SpecKind.choice, _hammerKindOptions, null, null, null, true, _hammerKindHint, null, <String>['هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)']]);
      expect(_shape(_declared('demolitionHammer', 'hammerDrive')), <Object?>['hammerDrive', 'طريقة التشغيل', SpecKind.choice, _hammerDriveOptions, null, null, null, false, _hammerDriveHint, null, <String>[]]);
      // «مصدر الطاقة» is still DECLARED, word for word: an old row's answer shows on its page and an old app still sends it (D2).
      expect(_declared('demolitionHammer', 'powerSource').options, <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'بطارية (شحن)', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى'], reason: 'goods B18: the nine of every declaration (F7)');
      expect(_declared('demolitionHammer', 'powerSource').hint, 'الكهرباء أو الوقود، واختر أخرى للهوائية والهيدروليكية');
    });

    test('CRUSHER PLANT: the kind FIRST (seed ordinal 1), the six it had after it unchanged in their order, the output LAST (ordinal 8)', () {
      expect(<String>[for (final SpecField f in _t('crusherScreen').fields) f.key], <String>['crusherKind', 'enginePowerHp', 'operatingWeightTon', 'bucketCapacityM3', 'driveType', 'cabinAc', 'attachmentsIncluded', 'plantOutputTph']);
      expect(_shape(_declared('crusherScreen', 'crusherKind')), <Object?>['crusherKind', 'النوع', SpecKind.choice, _crusherKindOptions, null, null, null, false, _crusherKindHint, null, <String>[]]);
      expect(_shape(_declared('crusherScreen', 'plantOutputTph')), <Object?>['plantOutputTph', 'الإنتاجية', SpecKind.decimal, <String>[], 'طن/ساعة', 0, 2000, false, _crusherOutputHint, null, <String>[]]);
      // The key is the asphalt plant\'s: the SAME label, kind, unit and range (the server reads one row per owner, but a key must mean one thing), and a hint of its own.
      final SpecField asphalt = _declared('asphaltPlant', 'plantOutputTph'), crusher = _declared('crusherScreen', 'plantOutputTph');
      expect(<Object?>[crusher.label, crusher.kind, crusher.unit, crusher.min, crusher.max], <Object?>[asphalt.label, asphalt.kind, asphalt.unit, asphalt.min, asphalt.max]);
      expect(crusher.hint, isNot(asphalt.hint));
    });

    test('BATCH PLANT: engine power, the output (seed ordinal 2) and the mobility (ordinal 3), in this order; the asphalt plant\'s own order and words are unchanged and its mobility is the SAME declaration', () {
      expect(<String>[for (final SpecField f in _t('batchPlant').fields) f.key], <String>['enginePowerHp', 'plantOutputM3PerHour', 'plantMobility']);
      expect(_shape(_declared('batchPlant', 'plantOutputM3PerHour')), <Object?>['plantOutputM3PerHour', 'الإنتاجية', SpecKind.decimal, <String>[], 'م³/ساعة', 0, 500, false, _batchOutputHint, null, <String>[]]);
      expect(_shape(_declared('batchPlant', 'plantMobility')), <Object?>['plantMobility', 'قابلية النقل', SpecKind.choice, _mobilityOptions, null, null, null, false, _mobilityHint, null, <String>[]]);
      expect(<String>[for (final SpecField f in _t('asphaltPlant').fields) f.key], <String>['plantOutputTph', 'plantMobility', 'enginePowerHp']);
      expect(_shape(_declared('asphaltPlant', 'plantMobility')), _shape(_declared('batchPlant', 'plantMobility')));
      expect(_declared('asphaltPlant', 'plantMobility').options, _mobilityOptions);
      expect(_declared('asphaltPlant', 'plantOutputTph').hint, 'كمية الأسفلت التي تنتجها المحطة في الساعة، مثل 120');
      // The pump\'s «معدل الضخ» is another key: a concrete plant\'s output is not a pump\'s rate.
      expect(_t('batchPlant').fields.any((SpecField f) => f.key == 'outputM3PerHour'), isFalse);
    });

    test('EVERY QUESTION C4 ADDS is optional (a required one would block an old row on edit; the server enforces `required` nowhere), and every hint keeps the walk\'s rules', () {
      const List<(String, String)> added = <(String, String)>[
        ('generatorSet', 'manufactureYear'), ('generatorSet', 'operatingHours'), ('demolitionHammer', 'hammerDrive'), ('crusherScreen', 'crusherKind'),
        ('crusherScreen', 'plantOutputTph'), ('batchPlant', 'plantOutputM3PerHour'), ('batchPlant', 'plantMobility'),
      ];
      expect(added.length, 7, reason: 'the seven seed rows of C4');
      for (final (String, String) p in added) {
        final SpecField f = _declared(p.$1, p.$2);
        expect(f.required, isFalse, reason: '${p.$1} / ${p.$2}');
        final String hint = f.hint!;
        expect(hint.length, lessThanOrEqualTo(60), reason: '${p.$1} / ${p.$2}');
        expect(hint.endsWith('.') || hint.endsWith('،'), isFalse, reason: '${p.$1} / ${p.$2}');
        expect(hint.startsWith('اختر ') || hint.startsWith('أدخل ') || hint.startsWith('اكتب '), isFalse, reason: '${p.$1} / ${p.$2}');
        expect(RegExp(r"""[,()'"$\\\[\]{}]""").hasMatch(hint), isFalse, reason: '${p.$1} / ${p.$2}: a character the catalogue generator cannot read in a hint');
        expect(hint, isNot(f.label), reason: '${p.$1} / ${p.$2}');
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ what the form asks
  group('WHAT THE FORM ASKS, per mode', () {
    test('GENERATOR SET: the year in all four modes (a wish says «سنة الصنع (من)» and requires none, a sale and a hire say the machine words) and the hours in a sale and a hire ONLY: a wish to buy or to hire is not asked an hour count', () {
      for (final ListingOfferType offer in _fourModes) {
        final bool wish = listingModeOf(offer).isWanted;
        final SpecField year = _asked('generatorSet', offer, 'manufactureYear')!;
        expect(<Object?>[year.label, year.hint, year.required], <Object?>[wish ? 'سنة الصنع (من)' : 'سنة الصنع', wish ? _wishYearHint : _yearHint, false], reason: '${offer.name}: the year');
        expect(_asked('generatorSet', offer, 'operatingHours') != null, !wish, reason: '${offer.name}: the hours are a sale\'s and a hire\'s');
        if (!wish) expect(_asked('generatorSet', offer, 'operatingHours')!.hint, _generatorHoursHint, reason: offer.name);
      }
    });

    test('GENERATOR SET: the own questions come first and in the order declared, the year and the hours after «صامت (كاتم)»; the five questions of the machine block that are not its own are still not asked', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent]) {
        expect(_askedKeys('generatorSet', offer).take(5).toList(), <String>['powerKva', 'powerSource', 'soundProof', 'manufactureYear', 'operatingHours'], reason: offer.name);
        for (final String key in <String>['serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc']) {
          expect(_asked('generatorSet', offer, key), isNull, reason: '${offer.name} / $key');
        }
      }
      for (final ListingOfferType offer in <ListingOfferType>[_buy, _wantRent]) {
        expect(_askedKeys('generatorSet', offer).take(4).toList(), <String>['powerKva', 'powerSource', 'soundProof', 'manufactureYear'], reason: offer.name);
      }
    });

    test('GENERATOR SET: the year is capped at NEXT year in every mode (the catalogue keeps its 2100 for the server), and a sale and a hire send both answers, a wish the year alone', () {
      for (final ListingOfferType offer in _fourModes) {
        // The cap is next year, whatever year it is: the clock the form is given is computed from the real one here, so no literal year can fall due.
        final int thisYear = DateTime.now().year;
        expect(askedFor(_t('generatorSet'), offer, now: DateTime(thisYear, 6, 1)).firstWhere((SpecField f) => f.key == 'manufactureYear').max, thisYear + 1, reason: offer.name);
        expect(askedFor(_t('generatorSet'), offer, now: DateTime(thisYear + 4, 1, 15)).firstWhere((SpecField f) => f.key == 'manufactureYear').max, thisYear + 5, reason: offer.name);
        final Map<String, dynamic> sent = specsToSend(_t('generatorSet'), offer, _unitOf(_t('generatorSet'), offer), <String, dynamic>{'powerKva': 100, 'manufactureYear': 2018, 'operatingHours': 4500});
        expect(sent['manufactureYear'], 2018, reason: offer.name);
        expect(sent.containsKey('operatingHours'), !listingModeOf(offer).isWanted, reason: '${offer.name}: hours are sent where they are asked, and dropped in a wish (kills `offers` removed)');
      }
      expect(listingAnswerProblem(_asked('generatorSet', _sale, 'manufactureYear')!, 2018), isNull);
    });

    test('R10, THE RULE PINNED BY A WALK: the non-equipment types that ask the year or the hours in any mode are the non-equipment types with an engine, and that is the generator set alone', () {
      final Set<String> asking = <String>{
        for (final ListingTypeSpec spec in kListingTypes.values)
          if (spec.group.family != ListingFamily.equipment)
            for (final ListingOfferType offer in spec.offerTypes)
              if (askedFor(spec, offer).any((SpecField f) => f.key == 'manufactureYear' || f.key == 'operatingHours')) spec.key,
      };
      final Set<String> withEngine = <String>{for (final ListingTypeSpec spec in kListingTypes.values) if (spec.group.family != ListingFamily.equipment && typeHasEngine(spec)) spec.key};
      expect(withEngine, <String>{'generatorSet'});
      expect(asking, withEngine);
    });

    test('DEMOLITION HAMMER: «النوع» (required in a sale and a hire, optional in a wish) offers four chips and not the three retired; «طريقة التشغيل» (optional) offers six; «مصدر الطاقة» is not asked in any mode', () {
      for (final ListingOfferType offer in _fourModes) {
        final bool wish = listingModeOf(offer).isWanted;
        expect(_askedKeys('demolitionHammer', offer).take(3).toList(), <String>['hammerKind', 'hammerDrive', 'condition'], reason: offer.name);
        expect(_asked('demolitionHammer', offer, 'powerSource'), isNull, reason: offer.name);
        final SpecField kind = _asked('demolitionHammer', offer, 'hammerKind')!, drive = _asked('demolitionHammer', offer, 'hammerDrive')!;
        expect(kind.required, !wish, reason: offer.name);
        expect(_offered(kind), <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'أخرى'], reason: offer.name);
        expect(<Object?>[drive.required, _offered(drive), drive.hint, drive.label], <Object?>[false, _hammerDriveOptions, wish ? _hammerDriveWishHint : _hammerDriveHint, 'طريقة التشغيل'], reason: offer.name);
        final Map<String, dynamic> sent = specsToSend(_t('demolitionHammer'), offer, _unitOf(_t('demolitionHammer'), offer), <String, dynamic>{'hammerKind': 'دريل دقاق', 'hammerDrive': 'بطارية (شحن)', 'powerSource': 'كهرباء'});
        expect(<Object?>[sent['hammerKind'], sent['hammerDrive'], sent.containsKey('powerSource')], <Object?>['دريل دقاق', 'بطارية (شحن)', false], reason: offer.name);
      }
      // CONTROL: the power tool, which declares the same «مصدر الطاقة», is still asked it.
      expect(_asked('powerTool', _sale, 'powerSource'), isNotNull);
    });

    test('CRUSHER PLANT: asked the kind, its engine, weight and drive, then the output, in all four modes; never its bucket, attachments or cab (C1); every one optional', () {
      for (final ListingOfferType offer in _fourModes) {
        expect(_askedKeys('crusherScreen', offer).take(5).toList(), <String>['crusherKind', 'enginePowerHp', 'operatingWeightTon', 'driveType', 'plantOutputTph'], reason: offer.name);
        for (final String key in <String>['bucketCapacityM3', 'attachmentsIncluded', 'cabinAc']) {
          expect(_asked('crusherScreen', offer, key), isNull, reason: '${offer.name} / $key');
        }
        final SpecField kind = _asked('crusherScreen', offer, 'crusherKind')!, output = _asked('crusherScreen', offer, 'plantOutputTph')!;
        expect(<Object?>[kind.required, _offered(kind), kind.hint, kind.label], <Object?>[false, _crusherKindOptions, _crusherKindHint, 'النوع'], reason: offer.name);
        expect(<Object?>[output.required, output.hint, output.label, output.unit], <Object?>[false, _crusherOutputHint, 'الإنتاجية', 'طن/ساعة'], reason: offer.name);
        final Map<String, dynamic> sent = specsToSend(_t('crusherScreen'), offer, _unitOf(_t('crusherScreen'), offer), <String, dynamic>{'crusherKind': 'كسارة فكية (جو)', 'plantOutputTph': 150, 'enginePowerHp': 300});
        expect(<Object?>[sent['crusherKind'], sent['plantOutputTph'], sent['enginePowerHp']], <Object?>['كسارة فكية (جو)', 150, 300], reason: offer.name);
      }
    });

    test('BATCH PLANT: asked its engine, then the output, then the mobility, in all four modes, every one optional; the asphalt plant is asked its output, mobility and engine in that order, as before', () {
      for (final ListingOfferType offer in _fourModes) {
        expect(_askedKeys('batchPlant', offer).take(3).toList(), <String>['enginePowerHp', 'plantOutputM3PerHour', 'plantMobility'], reason: offer.name);
        expect(_askedKeys('asphaltPlant', offer).take(3).toList(), <String>['plantOutputTph', 'plantMobility', 'enginePowerHp'], reason: offer.name);
        for (final String key in <String>['plantOutputM3PerHour', 'plantMobility']) {
          expect(_asked('batchPlant', offer, key)!.required, isFalse, reason: '${offer.name} / $key');
        }
        expect(_asked('batchPlant', offer, 'plantMobility')!.hint, _asked('asphaltPlant', offer, 'plantMobility')!.hint, reason: offer.name);
        final Map<String, dynamic> sent = specsToSend(_t('batchPlant'), offer, _unitOf(_t('batchPlant'), offer), <String, dynamic>{'plantOutputM3PerHour': 60, 'plantMobility': 'متنقلة', 'enginePowerHp': 100});
        expect(<Object?>[sent['plantOutputM3PerHour'], sent['plantMobility'], sent['enginePowerHp']], <Object?>[60, 'متنقلة', 100], reason: offer.name);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the ranges
  group('THE RANGES the form checks (the server keeps the same ones, and DROPS a value outside them)', () {
    test('a crusher\'s output is 0 to 2000 (150 and the two ends pass; 2001 and -1 do not), a batch plant\'s 0 to 500 (60 and the ends pass; 501 does not), a generator\'s hours 0 to 200000, and the year to next year', () {
      final SpecField crusher = _declared('crusherScreen', 'plantOutputTph'), batch = _declared('batchPlant', 'plantOutputM3PerHour'), hours = _declared('generatorSet', 'operatingHours');
      for (final num ok in <num>[0, 150, 2000]) {
        expect(listingAnswerProblem(crusher, ok), isNull, reason: 'crusher $ok');
      }
      for (final num bad in <num>[2001, -1]) {
        expect(listingAnswerProblem(crusher, bad), isNotNull, reason: 'crusher $bad');
      }
      for (final num ok in <num>[0, 60, 500]) {
        expect(listingAnswerProblem(batch, ok), isNull, reason: 'batch $ok');
      }
      expect(listingAnswerProblem(batch, 501), isNotNull);
      expect(listingAnswerProblem(hours, 4500), isNull);
      expect(listingAnswerProblem(hours, 200000), isNull);
      expect(listingAnswerProblem(hours, 200001), isNotNull);
      final int thisYear = DateTime.now().year;
      final SpecField year = askedFor(_t('generatorSet'), _sale, now: DateTime(thisYear, 6, 1)).firstWhere((SpecField f) => f.key == 'manufactureYear');
      expect(<Object?>[listingAnswerProblem(year, 1949) != null, listingAnswerProblem(year, 1950) == null, listingAnswerProblem(year, thisYear + 1) == null, listingAnswerProblem(year, thisYear + 2) != null], <Object?>[true, true, true, true]);
    });

    test('a hammer\'s drive, a crusher\'s kind and a plant\'s mobility take their chips, «أخرى: …» written, and nothing else', () {
      for (final (String, String, String) p in <(String, String, String)>[('demolitionHammer', 'hammerDrive', 'بطارية (شحن)'), ('crusherScreen', 'crusherKind', 'كسارة مخروطية (كون)'), ('batchPlant', 'plantMobility', 'متنقلة')]) {
        final SpecField f = _declared(p.$1, p.$2);
        expect(listingAnswerProblem(f, p.$3), isNull, reason: p.$2);
        expect(listingAnswerProblem(f, 'أخرى: ${p.$3}'), isNull, reason: '${p.$2}: written «أخرى»');
        expect(listingAnswerProblem(f, 'كسارة وهمية'), isNotNull, reason: '${p.$2}: a word that is no chip');
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the hammer fold
  group('THE HAMMER FOLD on open (PLAN §6c), as plain functions: the WHOLE opened map, the one key added and nothing else', () {
    Map<String, dynamic> kindOnly(String kind) => <String, dynamic>{'hammerKind': kind};

    test('«هوائية» opens as «هوائي (كمبروسر)» and «هيدروليكية» as «هيدروليك», in a sale, a wish to buy, a hire (the old key too) and a wish to hire; the kind stays selected and nothing else changes', () {
      for (final ListingOfferType stored in <ListingOfferType>[_sale, _buy, _rent, ListingOfferType.dailyRent, _wantRent]) {
        expect(_open('demolitionHammer', stored, kindOnly('هوائية')).specs, <String, dynamic>{'hammerKind': 'هوائية', 'hammerDrive': 'هوائي (كمبروسر)'}, reason: '${stored.name}: pneumatic');
        expect(_open('demolitionHammer', stored, kindOnly('هيدروليكية')).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'hammerDrive': 'هيدروليك'}, reason: '${stored.name}: hydraulic');
      }
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'condition': 'جديد', 'brand': 'x'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'condition': 'جديد', 'brand': 'x', 'hammerDrive': 'هوائي (كمبروسر)'});
    });

    test('«بنزين» of «مصدر الطاقة» opens as «بنزين», alone or beside a kind that names no drive; «كهرباء», «ديزل», «هجين», «يدوي» and «أخرى» fold NOTHING (a cord and a battery are two chips now)', () {
      for (final ListingOfferType stored in <ListingOfferType>[_sale, _buy, _rent, _wantRent]) {
        expect(_open('demolitionHammer', stored, <String, dynamic>{'powerSource': 'بنزين'}).specs, <String, dynamic>{'powerSource': 'بنزين', 'hammerDrive': 'بنزين'}, reason: stored.name);
      }
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'دريل دقاق', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'دريل دقاق', 'powerSource': 'بنزين', 'hammerDrive': 'بنزين'});
      for (final String power in <String>['كهرباء', 'ديزل', 'هجين', 'يدوي', 'أخرى', 'أخرى: غاز']) {
        expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'دريل دقاق', 'powerSource': power}).specs, <String, dynamic>{'hammerKind': 'دريل دقاق', 'powerSource': power}, reason: power);
      }
    });

    test('«أخرى: …» never folds, from the kind or from the power source: the kind alone is left as it was, and a power source «بنزين» beside it still folds on its own', () {
      expect(_open('demolitionHammer', _sale, kindOnly('أخرى: مطرقة هوائية')).specs, kindOnly('أخرى: مطرقة هوائية'));
      expect(_open('demolitionHammer', _sale, kindOnly('أخرى')).specs, kindOnly('أخرى'));
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'powerSource': 'أخرى: بنزين'}).specs, <String, dynamic>{'powerSource': 'أخرى: بنزين'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'أخرى: مطرقة هوائية', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'أخرى: مطرقة هوائية', 'powerSource': 'بنزين', 'hammerDrive': 'بنزين'});
    });

    test('THE KIND FOLDS ONLY WHILE THE POWER SOURCE SAYS NOTHING MORE: empty, a blank, a null, «أخرى» and a written «أخرى: …» (what the old hint told the seller of a pneumatic or a hydraulic hammer to pick) all fold, in a sale, a hire, a wish to buy and a wish to hire', () {
      for (final ListingOfferType stored in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        for (final (String, String) kind in <(String, String)>[('هوائية', 'هوائي (كمبروسر)'), ('هيدروليكية', 'هيدروليك')]) {
          for (final Object? power in <Object?>['أخرى', 'أخرى: كمبروسر خارجي', 'أخرى: مضخة', '', '   ', null]) {
            expect(_open('demolitionHammer', stored, <String, dynamic>{'hammerKind': kind.$1, 'powerSource': power}).specs, <String, dynamic>{'hammerKind': kind.$1, 'powerSource': power, 'hammerDrive': kind.$2}, reason: '${stored.name} / ${kind.$1} / $power');
          }
        }
      }
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'أخرى: كمبروسر'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'أخرى: كمبروسر', 'hammerDrive': 'هوائي (كمبروسر)'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'أخرى'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'أخرى', 'hammerDrive': 'هوائي (كمبروسر)'});
    });

    test('EVERY DISAGREEING PAIR FOLDS NOTHING: a pneumatic or a hydraulic kind beside any power source that is a word of its own («كهرباء», «ديزل», «يدوي», «هجين», «بنزين») is two answers about one thing, and the seller is asked (written out, the whole map each time)', () {
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'كهرباء'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'كهرباء'}, reason: 'an electro-pneumatic hammer is not compressor-driven');
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'ديزل'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'ديزل'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'يدوي'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'يدوي'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'هجين'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'هجين'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'}, reason: 'two chips that differ');
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'كهرباء'}).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'كهرباء'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'ديزل'}).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'ديزل'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'يدوي'}).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'يدوي'});
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'هجين'}).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'هجين'});
      expect(_open('demolitionHammer', _rent, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'بنزين'}, reason: 'a hire too');
      // The same pairs in a wish to hire and a wish to buy.
      for (final ListingOfferType stored in <ListingOfferType>[_buy, _wantRent]) {
        expect(_open('demolitionHammer', stored, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'كهرباء'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'كهرباء'}, reason: stored.name);
      }
    });

    test('«بنزين» FOLDS ONLY BESIDE A KIND THAT NAMES NO DRIVE: alone, beside a size kind, beside «أخرى: …»; never beside «هوائية» or «هيدروليكية»', () {
      for (final String kind in <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'أخرى', 'أخرى: هلتي']) {
        expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': kind, 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': kind, 'powerSource': 'بنزين', 'hammerDrive': 'بنزين'}, reason: kind);
      }
      // C5b: the old English chip is one more kind that names no drive, and it opens as its Arabic chip beside the folded «بنزين» drive (both folds in one opened map; the table of C5f's group 3 holds the rest).
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'مطرقة كبيرة (Breaker)', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'مطرقة كبيرة (بريكر)', 'powerSource': 'بنزين', 'hammerDrive': 'بنزين'}, reason: 'the old chip');
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'powerSource': 'بنزين'}).specs, <String, dynamic>{'powerSource': 'بنزين', 'hammerDrive': 'بنزين'}, reason: 'alone');
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'}, reason: 'beside a pneumatic kind');
      expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'بنزين'}).specs, <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'بنزين'}, reason: 'beside a hydraulic kind');
    });

    test('ONLY INTO AN EMPTY ANSWER: a chip, «أخرى» or a written «أخرى: …» already there is kept, and a blank, a white space and a null are empty', () {
      for (final String given in <String>['بطارية (شحن)', 'أخرى', 'أخرى: غاز', 'كهرباء (سلك)']) {
        expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'hammerDrive': given}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'hammerDrive': given}, reason: given);
      }
      for (final Object? empty in <Object?>['', '   ', null]) {
        expect(_open('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'hammerDrive': empty}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'hammerDrive': 'هوائي (كمبروسر)'}, reason: '$empty');
      }
    });

    test('ONLY A HAMMER: another type holding the same keys opens as it was, the model is not touched and nothing is held', () {
      for (final String type in <String>['powerTool', 'handTool', 'excavator', 'generatorSet']) {
        final Map<String, dynamic> specs = <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'};
        expect(_open(type, _sale, specs).specs, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'}, reason: type);
      }
      final ListingOpening opened = _open('demolitionHammer', _sale, kindOnly('هوائية'));
      expect(<Object?>[opened.model, opened.held, opened.offer, opened.unit], <Object?>['', <String>{}, _sale, 'قطعة']);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the hammer fold, through the form
  group('THE HAMMER FOLD through the form: an edit and a draft open with the chip picked, and the save sends the asked question and not the old one', () {
    testWidgets('THE EDIT of a sold pneumatic hammer whose power source is «أخرى: كمبروسر»: «هوائي (كمبروسر)» is picked, the retired kind stays picked and drawn, «مصدر الطاقة» is not asked, and the save sends the drive and no power source', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _old('demolitionHammer', _sale, <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'أخرى: كمبروسر'}), screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      final Finder drive = scopeOf('demolitionHammer', _sale, 'hammerDrive'), kind = scopeOf('demolitionHammer', _sale, 'hammerKind');
      expect(drive, findsOneWidget);
      for (final String word in _hammerDriveOptions) {
        expect(_picked(tester, drive, word), word == 'هوائي (كمبروسر)', reason: word);
      }
      expect(_picked(tester, kind, 'هوائية'), isTrue, reason: 'the retired chip is drawn and selected while it is the stored answer');
      expect(inside(kind, find.widgetWithText(ChoiceChip, 'هيدروليكية')), findsNothing, reason: 'the other retired chip is not offered');
      expect(scopeOf('demolitionHammer', _sale, 'powerSource'), findsNothing, reason: 'not asked');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(<Object?>[specs['hammerKind'], specs['hammerDrive'], specs.containsKey('powerSource')], <Object?>['هوائية', 'هوائي (كمبروسر)', false], reason: 'F4: an answer to a question no longer asked is dropped on a save');
    });

    testWidgets('THE EDIT of a hired hydraulic hammer folds too (the timed door of the opening): «هيدروليك» is picked and sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _old('demolitionHammer', _rent, <String, dynamic>{'hammerKind': 'هيدروليكية'}), screen: kTallStep, openOnStep: 1);
      final Finder drive = scopeOf('demolitionHammer', _rent, 'hammerDrive');
      for (final String word in _hammerDriveOptions) {
        expect(_picked(tester, drive, word), word == 'هيدروليك', reason: word);
      }
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['hammerDrive'], 'هيدروليك');
    });

    testWidgets('THE DRAFT of a hammer sale whose power source is «بنزين»: «بنزين» is picked, the save sends it as the drive and sends no power source', (WidgetTester tester) async {
      final Map<String, dynamic> draft = stepTwoDraft('demolitionHammer', _sale, specs: <String, dynamic>{'powerSource': 'بنزين'}, extra: <String, dynamic>{'unit': 'قطعة', 'quantity': '5'});
      final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      final Finder drive = scopeOf('demolitionHammer', _sale, 'hammerDrive');
      for (final String word in _hammerDriveOptions) {
        expect(_picked(tester, drive, word), word == 'بنزين', reason: word);
      }
      await nextStep(tester, 3);
      await sendForm(tester);
      final Map<String, dynamic> specs = sentOne(api).specs;
      expect(<Object?>[specs['hammerDrive'], specs.containsKey('powerSource')], <Object?>['بنزين', false]);
    });

    testWidgets('A DRAFT of a wish to hire a pneumatic hammer folds as well', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft('demolitionHammer', _wantRent, specs: <String, dynamic>{'hammerKind': 'هوائية'}), screen: kTallStep, openOnStep: 1);
      final Finder drive = scopeOf('demolitionHammer', _wantRent, 'hammerDrive');
      expect(_picked(tester, drive, 'هوائي (كمبروسر)'), isTrue);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['hammerDrive'], 'هوائي (كمبروسر)');
    });

    testWidgets('TWO SOURCES THAT DISAGREE («هوائية» with «بنزين», «كهرباء»; «هيدروليكية» with «ديزل»), OR «كهرباء» ALONE: no chip is picked (CONTROL: the six are drawn), the retired kind is still selected, and the save sends no drive and no power source', (WidgetTester tester) async {
      for (final Map<String, dynamic> held in <Map<String, dynamic>>[
        <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'بنزين'},
        <String, dynamic>{'hammerKind': 'هوائية', 'powerSource': 'كهرباء'},
        <String, dynamic>{'hammerKind': 'هيدروليكية', 'powerSource': 'ديزل'},
        <String, dynamic>{'hammerKind': 'دريل دقاق', 'powerSource': 'كهرباء'},
      ]) {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        final ApiWrites api = await openGoodsForm(tester, existing: _old('demolitionHammer', _sale, held), screen: kTallStep, openOnStep: 1);
        final Finder drive = scopeOf('demolitionHammer', _sale, 'hammerDrive');
        expect(chipsOf(tester, drive), _hammerDriveOptions, reason: 'CONTROL: the question is drawn with its six chips');
        for (final String word in _hammerDriveOptions) {
          expect(_picked(tester, drive, word), isFalse, reason: '$held / $word');
        }
        expect(_picked(tester, scopeOf('demolitionHammer', _sale, 'hammerKind'), held['hammerKind'] as String), isTrue, reason: 'the kind stays as it was stored');
        await nextStep(tester, 3);
        await sendForm(tester, edit: true);
        final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
        expect(<bool>[specs.containsKey('hammerDrive'), specs.containsKey('powerSource')], <bool>[false, false], reason: '$held');
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the form drawn
  group('THE FORM DRAWN: the order of the questions, the line under each, the chips', () {
    testWidgets('a SALE of a generator set draws «سنة الصنع» and «ساعات التشغيل» last, in this order after «صامت (كاتم)», each with its line; a WISH to buy draws the year («سنة الصنع (من)») and NO hours', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('generatorSet', _sale));
      expect(stepTwoTitle, findsOneWidget);
      final List<double> tops = <double>[for (final String key in <String>['powerKva', 'powerSource', 'soundProof', 'manufactureYear', 'operatingHours']) _top(tester, 'generatorSet', _sale, key)];
      for (int i = 1; i < tops.length; i++) {
        expect(tops[i], greaterThan(tops[i - 1]), reason: 'question $i is below question ${i - 1}');
      }
      expect(_hintDrawn('manufactureYear'), _yearHint);
      expect(_hintDrawn('operatingHours'), _generatorHoursHint);
      expect(find.text('ساعات التشغيل', skipOffstage: false), findsOneWidget);
      await _another(tester, stepTwoDraft('generatorSet', _buy));
      expect(scopeOf('generatorSet', _buy, 'manufactureYear'), findsOneWidget);
      expect(find.text('سنة الصنع (من)', skipOffstage: false), findsOneWidget);
      expect(_hintDrawn('manufactureYear'), _wishYearHint);
      expect(scopeOf('generatorSet', _buy, 'operatingHours'), findsNothing, reason: 'a wish is not asked an hour count');
      expect(find.text('ساعات التشغيل', skipOffstage: false), findsNothing);
      await _another(tester, stepTwoDraft('generatorSet', _wantRent));
      expect(scopeOf('generatorSet', _wantRent, 'manufactureYear'), findsOneWidget);
      expect(scopeOf('generatorSet', _wantRent, 'operatingHours'), findsNothing);
      expect(scopeOf('generatorSet', _wantRent, 'powerKva'), findsOneWidget, reason: 'CONTROL: the generator\'s own question is drawn');
    });

    testWidgets('a HIRE of a crusher plant draws its kind FIRST (six chips, «أخرى» last, nothing picked) and its output LAST, each with its line; the bucket, the attachments and the cab are not drawn', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('crusherScreen', _rent));
      expect(stepTwoTitle, findsOneWidget);
      final List<double> tops = <double>[for (final String key in <String>['crusherKind', 'enginePowerHp', 'operatingWeightTon', 'driveType', 'plantOutputTph']) _top(tester, 'crusherScreen', _rent, key)];
      for (int i = 1; i < tops.length; i++) {
        expect(tops[i], greaterThan(tops[i - 1]), reason: 'question $i is below question ${i - 1}');
      }
      final Finder kind = scopeOf('crusherScreen', _rent, 'crusherKind');
      expect(chipsOf(tester, kind), _crusherKindOptions);
      for (final String word in _crusherKindOptions) {
        expect(_picked(tester, kind, word), isFalse, reason: word);
      }
      expect(_hintDrawn('crusherKind'), _crusherKindHint);
      expect(_hintDrawn('plantOutputTph'), _crusherOutputHint);
      expect(inside(kind, find.text('النوع')), findsOneWidget);
      expect(inside(scopeOf('crusherScreen', _rent, 'plantOutputTph'), find.text('الإنتاجية')), findsOneWidget);
      expect(inside(scopeOf('crusherScreen', _rent, 'plantOutputTph'), find.text('(طن/ساعة)')), findsOneWidget);
      expect(scopeOf('crusherScreen', _rent, 'bucketCapacityM3'), findsNothing);
    });

    testWidgets('a WISH TO BUY a crusher is asked the kind and the output as well (a wish says the kind it wants), both optional', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('crusherScreen', _buy));
      expect(stepTwoTitle, findsOneWidget);
      expect(scopeOf('crusherScreen', _buy, 'crusherKind'), findsOneWidget);
      expect(scopeOf('crusherScreen', _buy, 'plantOutputTph'), findsOneWidget);
      expect(_hintDrawn('crusherKind'), _crusherKindHint);
      expect(_hintDrawn('plantOutputTph'), _crusherOutputHint);
      expect(find.text(' *', skipOffstage: false).evaluate().where((Element e) => find.descendant(of: scopeOf('crusherScreen', _buy, 'crusherKind'), matching: find.byWidget(e.widget), skipOffstage: false).evaluate().isNotEmpty), isEmpty, reason: 'no star on the kind');
    });

    testWidgets('a SALE of a batch plant draws its engine, its output and its mobility in this order, each with its line, the mobility with its four chips; the asphalt plant draws the same mobility second', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('batchPlant', _sale));
      expect(stepTwoTitle, findsOneWidget);
      final double engine = _top(tester, 'batchPlant', _sale, 'enginePowerHp'), output = _top(tester, 'batchPlant', _sale, 'plantOutputM3PerHour'), mobility = _top(tester, 'batchPlant', _sale, 'plantMobility');
      expect(engine, lessThan(output));
      expect(output, lessThan(mobility));
      expect(_hintDrawn('plantOutputM3PerHour'), _batchOutputHint);
      expect(_hintDrawn('plantMobility'), _mobilityHint);
      expect(chipsOf(tester, scopeOf('batchPlant', _sale, 'plantMobility')), _mobilityOptions);
      expect(inside(scopeOf('batchPlant', _sale, 'plantOutputM3PerHour'), find.text('(م³/ساعة)')), findsOneWidget);
      await _another(tester, stepTwoDraft('asphaltPlant', _sale));
      expect(_top(tester, 'asphaltPlant', _sale, 'plantOutputTph'), lessThan(_top(tester, 'asphaltPlant', _sale, 'plantMobility')));
      expect(_top(tester, 'asphaltPlant', _sale, 'plantMobility'), lessThan(_top(tester, 'asphaltPlant', _sale, 'enginePowerHp')));
      expect(chipsOf(tester, scopeOf('asphaltPlant', _sale, 'plantMobility')), _mobilityOptions);
    });

    testWidgets('a SALE of a hammer draws «النوع» then «طريقة التشغيل» and no «مصدر الطاقة»; an OLD CRUSHER saved with no kind opens with the kind empty and is saved again without answering it', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('demolitionHammer', _sale));
      expect(_top(tester, 'demolitionHammer', _sale, 'hammerKind'), lessThan(_top(tester, 'demolitionHammer', _sale, 'hammerDrive')));
      expect(scopeOf('demolitionHammer', _sale, 'powerSource'), findsNothing);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final ApiWrites api = await openGoodsForm(tester, existing: _old('crusherScreen', _sale, <String, dynamic>{'enginePowerHp': 250}), screen: kTallStep, openOnStep: 1);
      final Finder kind = scopeOf('crusherScreen', _sale, 'crusherKind');
      expect(kind, findsOneWidget);
      for (final String word in _crusherKindOptions) {
        expect(_picked(tester, kind, word), isFalse, reason: word);
      }
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(<Object?>[specs['enginePowerHp'], specs.containsKey('crusherKind'), specs.containsKey('plantOutputTph')], <Object?>[250, false, false], reason: 'an answer not given is not sent, and the form let the save through (the kind is not required)');
    });
  });
}
