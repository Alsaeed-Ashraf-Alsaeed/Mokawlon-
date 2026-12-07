// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C5a, «A MACHINE IS OFFERED ONLY THE POWER SOURCES IT IS SOLD WITH»: «مصدر الطاقة» of the machine block offered every engine type the same six chips, «يدوي» (by hand) included, so an excavator was offered a hand drive and a
// bulldozer a mains plug. `kRetiredChipsOfType` (type -> question -> the chips never offered again, and the words the question then says) is read once, in `askedFor`, and retires «يدوي» from 24 types and «يدوي» and «كهرباء» from 7 (diesel-only classes,
// which then say a diesel-class hint, a lowbed trailer its own). The catalogue, the seed and the server keep every chip: a stored answer is still valid, is drawn selected on an edit and a draft, and is sent back.
//
// WHAT IS PINNED HERE. (1) THE TABLE, written out below as a LITERAL (31 rows, 38 chips) and asserted equal to the one the form reads: a row deleted, added, over-retired or given other words is a red test, and no expectation below reads `kRetiredChipsOfType`
// (an expectation computed from the table under test moves with it and kills nothing). (2) COMPLETENESS, literal both ways: every type that asks «مصدر الطاقة» in any mode is a row or is in the keeps-all list written out here, so a new engine type fails until
// somebody decides what it is sold with. (3) PER TYPE AND MODE, the walk of the 90 type-modes that ask it: the chips offered and the hint said are computed from THE LITERAL over the six chips written out here, and the counts are literal. (4) WHAT KEEPS ITS
// CHIPS: the types that are sold with a hand drive or a plug. (5) THE CATALOGUE KEEPS EVERYTHING: the machine block's question has six options, no `retired` and the shared hint; `fieldsFor` is not touched. (6) OLD ANSWERS, as plain functions and through the form (an edit, a draft).
// (7) THE FORM DRAWN. (8) GOODS B18: the question has NINE chips («غاز», «بطارية (شحن)», «طاقة شمسية» added), offered only where sold (gas: a forklift and the generator set; a battery: a power tool;
// the sun: a lighting tower and a water pump; all three: the six «أخرى» types); every C5a row hides the three as well, and five types that had no row (a forklift, a hoist, a gantry crane, a rebar machine, a
// water pump) have one now. The trade facts behind each row (which energy a machine is sold with) are the plan's (PLAN-C5 v2; the goods lead's R37/R38; goods/catalogue/b18/PLAN.md), and are not verified on the market.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/catalogue/spec_field.dart' show kOtherOption;
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

ListingTypeSpec _t(String key) => kListingTypes[key]!;

/// The nine chips of the question as the catalogue declares them, in order, written out (goods B18 added «غاز», «بطارية (شحن)» and «طاقة شمسية» to C5a's six).
const List<String> _nine = <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'بطارية (شحن)', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى'];

/// B18's three chips, written out.
const String _gas = 'غاز', _battery = 'بطارية (شحن)', _solar = 'طاقة شمسية';

/// What a generator set offers (C2: its declaration retires «كهرباء» and «يدوي», B18 «بطارية (شحن)» and «طاقة شمسية»; no row of the table touches it): the fuels, gas among them.
const List<String> _generatorFive = <String>['ديزل', 'بنزين', 'غاز', 'هجين', 'أخرى'];

/// What the generator set's own declaration retires, written out.
const List<String> _generatorRetired = <String>['كهرباء', 'بطارية (شحن)', 'طاقة شمسية', 'يدوي'];

// The three sentences under the question, written out. The machine block's (and a water pump's and a power tool's) names the electricity; the seven rows that lose «كهرباء» must not name a chip no longer offered.
const String _machineHint = 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع';
const String _dieselHint = 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع';
const String _lowbedHint = 'وقود محرك الرأس القاطر، واتركه فارغًا للمقطورة وحدها';
const String _generatorHint = 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته';
/// What a WISH reads under the machine block's words and the generator set's (goods D2): the power it wants, not the maker's data or a plate it does not have. The diesel-class and
/// lowbed sentences are a machine's, never asked of a wish (a wish asks the year alone of the machine block).
const String _machineWishHint = 'الوقود أو الكهرباء التي تريد أن يعمل بها';
const String _generatorWishHint = 'الوقود الذي تريد أن يعمل به محرك المولد';

typedef _Row = ({List<String> chips, String? hint});

/// THE TABLE, type -> question -> the chips never offered again and the hint the question then says (`null`: the declaration's). Written out by hand, row by row; never read from `kRetiredChipsOfType`.
/// C5a: 24 rows retire «يدوي»; 7 retire «يدوي» and «كهرباء» and say a diesel-class hint (the lowbed trailer's is its own: a trailer sold alone has no engine, and the hint says to leave the question empty).
/// B18: every one of those 31 hides B18's three chips as well, but the power tool (offered «بطارية (شحن)») and the lighting tower (offered «طاقة شمسية»); five types that had no row hide the ones they are not sold with.
const List<String> _noB18 = <String>['غاز', 'بطارية (شحن)', 'طاقة شمسية'];
const Map<String, Map<String, _Row>> _table = <String, Map<String, _Row>>{
  'excavator': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'wheelLoader': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'backhoeLoader': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'skidSteer': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'roller': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'pilingRig': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'crusherScreen': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'batchPlant': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'asphaltPlant': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'mobileCrane': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'towerCrane': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'manLift': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'scissorLift': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'telehandler': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'airCompressor': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'concreteMixer': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'weldingMachine': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'lightingTower': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'غاز', 'بطارية (شحن)'], hint: null)},
  'dewateringPump': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'dumpTruck': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'mixerTruck': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'concretePumpTruck': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'vacuumTruck': <String, _Row>{'powerSource': (chips: <String>['يدوي', ..._noB18], hint: null)},
  'powerTool': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'غاز', 'طاقة شمسية'], hint: null)},
  'bulldozer': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _dieselHint)},
  'grader': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _dieselHint)},
  'asphaltPaver': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _dieselHint)},
  'waterTanker': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _dieselHint)},
  'lowbedTrailer': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _lowbedHint)},
  'flatbedTruck': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _dieselHint)},
  'fuelTanker': <String, _Row>{'powerSource': (chips: <String>['يدوي', 'كهرباء', ..._noB18], hint: _dieselHint)},
  // B18's five new rows: the types that keep «يدوي».
  'forklift': <String, _Row>{'powerSource': (chips: <String>['بطارية (شحن)', 'طاقة شمسية'], hint: null)},
  'hoistWinch': <String, _Row>{'powerSource': (chips: <String>[..._noB18], hint: null)},
  'gantryCrane': <String, _Row>{'powerSource': (chips: <String>[..._noB18], hint: null)},
  'rebarMachine': <String, _Row>{'powerSource': (chips: <String>[..._noB18], hint: null)},
  'waterPump': <String, _Row>{'powerSource': (chips: <String>['غاز', 'بطارية (شحن)'], hint: null)},
};

/// The seven types that ask «مصدر الطاقة» and are in no row, written out: the six «أخرى» types of the equipment groups that are asked it (an unknown machine is not told what it is sold with: all nine chips), and the
/// generator set, whose declaration already retires its four (a row would retire them twice).
const List<String> _keepsAll = <String>[
  'otherHeavyEquipment', 'otherPlantEquipment', 'otherLiftingEquipment', 'otherSiteEquipment', 'otherTransport', 'otherMiscEquipment',
  'generatorSet',
];

/// The five types that are also worked by hand and keep «يدوي» (a hand stacker, a hand winch, a hand chain block, a hand bar bender, a hand pump); rows since B18, for its three chips only.
const List<String> _keepsHand = <String>['forklift', 'hoistWinch', 'gantryCrane', 'rebarMachine', 'waterPump'];

/// The modes a type is asked the question in, written out: the machine block's engine questions in a sale and a hire only (a wish asks the year alone), and the three types that declare it themselves in the modes they are offered in.
Set<ListingOfferType> _modesAsked(String type) => switch (type) {
      'powerTool' || 'generatorSet' => <ListingOfferType>{_sale, _rent, _buy, _wantRent},
      'waterPump' => <ListingOfferType>{_sale, _buy},
      _ => <ListingOfferType>{_sale, _rent},
    };

/// What the table says a type is offered, computed from THE LITERAL over the nine chips written out here (never from `kRetiredChipsOfType`).
List<String> _expectedOffered(String type) {
  if (type == 'generatorSet') return _generatorFive;
  final List<String> gone = _table[type]?['powerSource']?.chips ?? const <String>[];
  return <String>[for (final String c in _nine) if (!gone.contains(c)) c];
}

/// The words the question says under a type: the literal's own where it has one, else the declaration's (the generator set's own, or the machine block's).
String _expectedHint(String type, ListingOfferType offer) {
  final bool wish = offer == _buy || offer == _wantRent;
  if (type == 'generatorSet') return wish ? _generatorWishHint : _generatorHint;
  return _table[type]?['powerSource']?.hint ?? (wish ? _machineWishHint : _machineHint);
}

/// The «مصدر الطاقة» rows of the table the form reads. The table holds «نوع الجر» rows too (goods B17, pinned in goods_drive_type_test.dart), which this file does not speak of:
/// every check here reads this slice, so a «نوع الجر» row is neither a row of «مصدر الطاقة» nor a type that asks it.
final Map<String, Map<String, _Row>> _powerRows = <String, Map<String, _Row>>{
  for (final MapEntry<String, Map<String, _Row>> t in kRetiredChipsOfType.entries)
    if (t.value.containsKey('powerSource')) t.key: <String, _Row>{'powerSource': t.value['powerSource']!},
};

typedef _Ask = ({ListingTypeSpec spec, ListingOfferType offer, SpecField field});

/// Every (type, mode) that is asked «مصدر الطاقة», with the question as the form asks it.
List<_Ask> _asks() => <_Ask>[
      for (final ListingTypeSpec spec in kListingTypes.values)
        for (final ListingOfferType offer in spec.offerTypes)
          for (final SpecField f in askedFor(spec, offer))
            if (f.key == 'powerSource') (spec: spec, offer: offer, field: f),
    ];

SpecField? _asked(String type, ListingOfferType offer) {
  for (final SpecField f in askedFor(_t(type), offer)) {
    if (f.key == 'powerSource') return f;
  }
  return null;
}

/// What a question OFFERS: its options less the retired ones, in the order the catalogue declares them.
List<String> _offered(SpecField f) => <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];

String _where(_Ask a) => '${a.spec.key} / ${a.offer.name}';

/// The table as plain lists, so that a map of records holding lists is compared by value: type -> question -> [chips, hint].
Map<String, Map<String, List<Object?>>> _flat(Map<String, Map<String, _Row>> table) => <String, Map<String, List<Object?>>>{
      for (final MapEntry<String, Map<String, _Row>> t in table.entries)
        t.key: <String, List<Object?>>{for (final MapEntry<String, _Row> q in t.value.entries) q.key: <Object?>[q.value.chips, q.value.hint]},
    };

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

/// An old answer a row may hold that the form no longer OFFERS, and what its question then DRAWS.
typedef _Held = ({String name, String type, ListingOfferType offer, String chip, List<String> drawn});

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ 1. the table
  group('1. THE TABLE: the 36 rows the form reads are the 36 written out here, and each is sound', () {
    test('the «مصدر الطاقة» rows of `kRetiredChipsOfType` equal the literal: 36 types (C5a\'s 31 retire «يدوي», 7 of them «كهرباء» too; B18\'s 5 keep «يدوي»), 142 chips', () {
      expect(_flat(_powerRows), _flat(_table));
      expect(_table.length, 36);
      final List<_Row> rows = <_Row>[for (final Map<String, _Row> r in _table.values) r['powerSource']!];
      expect(<String>{for (final Map<String, _Row> r in _table.values) ...r.keys}, <String>{'powerSource'}, reason: 'the one question the table speaks of');
      final Map<int, int> bySize = <int, int>{};
      for (final _Row r in rows) {
        bySize[r.chips.length] = (bySize[r.chips.length] ?? 0) + 1;
      }
      expect(bySize, <int, int>{4: 22, 5: 7, 3: 5, 2: 2});
      expect(rows.fold<int>(0, (int n, _Row r) => n + r.chips.length), 142);
      expect(<String>{for (final _Row r in rows) ...r.chips}, <String>{'يدوي', 'كهرباء', _gas, _battery, _solar});
      expect(<String>{for (final MapEntry<String, Map<String, _Row>> t in _table.entries) if (!t.value['powerSource']!.chips.contains('يدوي')) t.key}, _keepsHand.toSet(), reason: 'the five that keep «يدوي» are the rows that do not hide it');
      expect(<String>{for (final MapEntry<String, Map<String, _Row>> t in _table.entries) if (t.value['powerSource']!.chips.contains('كهرباء')) t.key}.length, 7);
    });

    test('every row names a type of the catalogue and a question that type is asked in at least one mode, and every chip it retires is one of that question\'s options (so the stored answer stays valid)', () {
      for (final MapEntry<String, Map<String, _Row>> t in _powerRows.entries) {
        expect(kListingTypes, contains(t.key), reason: 'a row for a type that does not exist: ${t.key}');
        for (final MapEntry<String, _Row> q in t.value.entries) {
          final List<SpecField> asked = <SpecField>[
            for (final ListingOfferType offer in _t(t.key).offerTypes)
              for (final SpecField f in askedFor(_t(t.key), offer))
                if (f.key == q.key) f,
          ];
          expect(asked, isNotEmpty, reason: '${t.key} is never asked ${q.key}: a row that retires nothing');
          for (final SpecField f in asked) {
            expect(f.options, containsAll(q.value.chips), reason: '${t.key} / ${q.key}: a retired chip is one of the options');
          }
        }
      }
    });

    test('no row retires «أخرى» (the reserved chip) or the FIRST option of its question (a form that fills the first answer would fill a retired one)', () {
      for (final MapEntry<String, Map<String, _Row>> t in _powerRows.entries) {
        for (final MapEntry<String, _Row> q in t.value.entries) {
          expect(q.value.chips, isNot(contains(kOtherOption)), reason: t.key);
          final SpecField declared = _t(t.key).fields.followedBy(kMachineFields).firstWhere((SpecField f) => f.key == q.key);
          expect(q.value.chips, isNot(contains(declared.options.first)), reason: t.key);
        }
      }
    });

    test('no row for a type whose own declaration already retires the question (the generator set\'s: a row would retire the same two chips twice), and the machine block\'s declaration retires nothing', () {
      for (final MapEntry<String, Map<String, _Row>> t in _powerRows.entries) {
        for (final String key in t.value.keys) {
          for (final SpecField own in _t(t.key).fields.where((SpecField f) => f.key == key)) {
            expect(own.retired, isEmpty, reason: '${t.key} / $key declares its own retirement, so a row doubles it');
          }
        }
      }
      expect(_powerRows, isNot(contains('generatorSet')));
      expect(_t('generatorSet').fields.firstWhere((SpecField f) => f.key == 'powerSource').retired, _generatorRetired, reason: 'CONTROL: the generator set does retire its chips itself (C2, B18)');
    });

    test('every row that retires «كهرباء» says words of its own (the declaration\'s names the electricity), and the seven are the diesel-class ones, the lowbed trailer\'s hint apart; the other rows say the declaration\'s', () {
      for (final MapEntry<String, Map<String, _Row>> t in _powerRows.entries) {
        final _Row row = t.value['powerSource']!;
        if (row.chips.contains('كهرباء')) {
          expect(row.hint, isNotNull, reason: '${t.key}: a null hint falls back to the declaration\'s, which names «الكهرباء»');
          expect(row.hint, isNot(contains('كهرباء')), reason: t.key);
        } else {
          expect(row.hint, isNull, reason: '${t.key}: a row that keeps «كهرباء» keeps the declaration\'s words, which still name every chip it offers');
        }
      }
      expect(<String>{for (final MapEntry<String, Map<String, _Row>> t in _table.entries) if (t.value['powerSource']!.hint == _dieselHint) t.key}, <String>{'bulldozer', 'grader', 'asphaltPaver', 'waterTanker', 'flatbedTruck', 'fuelTanker'});
      expect(_table['lowbedTrailer']!['powerSource']!.hint, _lowbedHint);
      expect(<String>{_machineHint, _dieselHint, _lowbedHint, _generatorHint}.length, 4, reason: 'the four sentences are four');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 2. completeness
  group('2. COMPLETENESS: every type that asks «مصدر الطاقة» is a row of the table or in the keeps-all list, and a type new to the question fails here', () {
    test('the types that ask it in any mode are the 36 rows and the 7 of the keeps-all list, and nothing else (43 types); no type is both', () {
      final Set<String> asking = <String>{for (final _Ask a in _asks()) a.spec.key};
      expect(asking.length, 43);
      expect(asking, <String>{..._table.keys, ..._keepsAll}, reason: 'a type that asks the question and is in neither list: decide what it is sold with, then add it to one');
      // The same, against the table the form reads (the types asking come from `askedFor`, the keeps-all list is the literal above): a type the form asks that has no row, and a row the form reads for a type that does not ask, both fail here.
      expect(asking, <String>{..._powerRows.keys, ..._keepsAll}, reason: 'a type that asks the question has no row in the table the form reads and is not in the keeps-all list');
      expect(_keepsAll.length, 7);
      expect(_table.keys.toSet().intersection(_keepsAll.toSet()), isEmpty);
      expect(_keepsHand.length, 5);
      expect(_table.keys, containsAll(_keepsHand), reason: 'B18: the five that keep «يدوي» are rows now');
      // CONTROL: the types that declare it and are never asked it (a solar system; a hammer asks «طريقة التشغيل» instead) are in neither list.
      for (final String t in <String>['solarSystem', 'demolitionHammer', 'portableCabin', 'surveyEquipment', 'scaffoldFrame']) {
        expect(asking, isNot(contains(t)), reason: t);
        expect(_table, isNot(contains(t)), reason: t);
      }
    });

    test('the modes each type is asked it in are the ones written out here: 40 types in a sale and a hire, a water pump in a sale and a wish to buy, a power tool and a generator set in all four (90 type-modes)', () {
      final List<_Ask> asks = _asks();
      expect(asks.length, 90);
      for (final String type in <String>{for (final _Ask a in asks) a.spec.key}) {
        expect(<ListingOfferType>{for (final _Ask a in asks) if (a.spec.key == type) a.offer}, _modesAsked(type), reason: type);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 3. per type and mode
  group('3. PER TYPE AND MODE: the chips offered and the words said, for each of the 90 type-modes, computed from the literal', () {
    test('the chips offered: five in 44 type-modes, four in 14 (diesel-class), six in 12, seven in 4, all nine in 12 (the «أخرى» types), the generator set\'s five in 4', () {
      final List<_Ask> asks = _asks();
      expect(asks.length, 90);
      final Map<int, int> bySize = <int, int>{};
      int generator = 0;
      for (final _Ask a in asks) {
        final List<String> offered = _offered(a.field);
        expect(offered, _expectedOffered(a.spec.key), reason: _where(a));
        if (a.spec.key == 'generatorSet') {
          generator++;
          continue;
        }
        bySize[offered.length] = (bySize[offered.length] ?? 0) + 1;
      }
      expect(bySize, <int, int>{5: 44, 4: 14, 6: 12, 7: 4, 9: 12});
      expect(generator, 4);
    });

    test('the words said under it: the diesel-class hint in the 12 type-modes of the six, the lowbed trailer\'s own in 2, the generator set\'s own in its sale and hire (2) and the wish\'s twin in its 2 wishes, the machine block\'s everywhere else (69) and its wish twin in the 3 wishes that ask it (goods D2)', () {
      final Map<String, int> bySentence = <String, int>{};
      for (final _Ask a in _asks()) {
        expect(a.field.hint, _expectedHint(a.spec.key, a.offer), reason: _where(a));
        bySentence[a.field.hint!] = (bySentence[a.field.hint!] ?? 0) + 1;
      }
      expect(bySentence, <String, int>{_machineHint: 69, _machineWishHint: 3, _dieselHint: 12, _lowbedHint: 2, _generatorHint: 2, _generatorWishHint: 2});
    });

    test('a hint never names a chip the question no longer offers (the declaration\'s «الكهرباء» is not said under a type that has lost «كهرباء»), and «أخرى» is never retired', () {
      for (final _Ask a in _asks()) {
        for (final String chip in a.field.retired) {
          expect(a.field.hint, isNot(contains(chip)), reason: '${_where(a)}: the hint names «$chip», which is not offered');
        }
        expect(a.field.retired, isNot(contains(kOtherOption)), reason: _where(a));
        expect(_offered(a.field).last, kOtherOption, reason: '${_where(a)}: «أخرى» stays the last chip offered');
        expect(a.field.required, isFalse, reason: '${_where(a)}: the question is optional, so no seller is made to pick a chip');
      }
    });

    test('the retired chips are still OPTIONS of what is asked, in the order the catalogue declares them (so the answer a seller stored is valid, and the seed\'s order is the drawn order)', () {
      for (final _Ask a in _asks()) {
        expect(a.field.options, _nine, reason: _where(a));
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 4. what keeps
  group('4. WHAT KEEPS ITS CHIPS: the machines that are sold with a hand drive or a plug', () {
    test('an excavator keeps «كهرباء» and «هجين»; a tower crane, a forklift, a scissor lift, a power tool, a dump truck, a mixer truck and a vacuum truck keep «كهرباء» (battery and mains models exist)', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent]) {
        expect(_offered(_asked('excavator', offer)!), containsAll(<String>['كهرباء', 'هجين']), reason: offer.name);
        for (final String t in <String>['towerCrane', 'forklift', 'scissorLift', 'dumpTruck', 'mixerTruck', 'vacuumTruck']) {
          expect(_offered(_asked(t, offer)!), contains('كهرباء'), reason: '$t / ${offer.name}');
        }
      }
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        expect(_offered(_asked('powerTool', offer)!), contains('كهرباء'), reason: offer.name);
      }
    });

    test('the five that are also worked by hand keep «يدوي» and C5a\'s six, each with B18\'s chip it is sold with (a gas forklift, a solar pump); the six «أخرى» equipment types offer all nine', () {
      const Map<String, List<String>> keepers = <String, List<String>>{
        'forklift': <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
        'hoistWinch': <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
        'gantryCrane': <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
        'rebarMachine': <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
        'waterPump': <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى'],
      };
      expect(keepers.keys.toSet(), _keepsHand.toSet());
      for (final String t in _keepsHand) {
        for (final ListingOfferType offer in _modesAsked(t)) {
          expect(_offered(_asked(t, offer)!), keepers[t], reason: '$t / ${offer.name}');
        }
      }
      for (final String t in _keepsAll.where((String t) => t.startsWith('other'))) {
        for (final ListingOfferType offer in _modesAsked(t)) {
          expect(_offered(_asked(t, offer)!), _nine, reason: '$t / ${offer.name}');
        }
      }
    });

    test('the other machines do not offer «يدوي», and the seven diesel-class ones do not offer «كهرباء» either; the generator set\'s five are the same five in every mode (C2 stays, «غاز» added)', () {
      for (final MapEntry<String, Map<String, _Row>> t in _table.entries) {
        if (_keepsHand.contains(t.key)) continue;
        for (final ListingOfferType offer in _modesAsked(t.key)) {
          final List<String> offered = _offered(_asked(t.key, offer)!);
          expect(offered, isNot(contains('يدوي')), reason: '${t.key} / ${offer.name}');
          expect(offered.contains('كهرباء'), !t.value['powerSource']!.chips.contains('كهرباء'), reason: '${t.key} / ${offer.name}');
          expect(offered, containsAll(<String>['ديزل', 'بنزين', 'هجين', 'أخرى']), reason: '${t.key} / ${offer.name}: the fuels and the escape hatch stay');
        }
      }
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _buy, _wantRent]) {
        expect(_offered(_asked('generatorSet', offer)!), _generatorFive, reason: offer.name);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 5. the catalogue keeps everything
  group('5. THE CATALOGUE KEEPS EVERYTHING: the table reaches `askedFor` and nothing else', () {
    test('the machine block\'s «مصدر الطاقة» has nine options, no retirement and the shared hint; `fieldsFor` keeps it, whole, under every type that asks it in every mode it is offered in', () {
      final SpecField block = kMachineFields.firstWhere((SpecField f) => f.key == 'powerSource');
      expect(block.options, _nine);
      expect(block.retired, isEmpty);
      expect(block.hint, _machineHint);
      for (final String type in <String>{for (final _Ask a in _asks()) a.spec.key}) {
        for (final ListingOfferType offer in _t(type).offerTypes) {
          final List<SpecField> declared = <SpecField>[for (final SpecField f in fieldsFor(_t(type), offer)) if (f.key == 'powerSource') f];
          expect(declared, isNotEmpty, reason: '$type / ${offer.name}: the catalogue keeps the question');
          for (final SpecField f in declared) {
            expect(f.options, _nine, reason: '$type / ${offer.name}');
            expect(f.hint, type == 'generatorSet' ? _generatorHint : _machineHint, reason: '$type / ${offer.name}: the declaration, not the table\'s words');
            expect(f.retired, type == 'generatorSet' ? _generatorRetired : isEmpty, reason: '$type / ${offer.name}');
          }
        }
      }
    });

    test('every declaration of the question in the catalogue (the generator set\'s, a water pump\'s, a power tool\'s, a solar system\'s, a hammer\'s) keeps the same nine options in the same order', () {
      int declarations = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
        for (final SpecField f in spec.fields.where((SpecField f) => f.key == 'powerSource')) {
          expect(f.options, _nine, reason: spec.key);
          declarations++;
        }
      }
      expect(declarations, 5, reason: 'CONTROL: the five types that declare it themselves were met');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 6. old answers
  // The answers an old row may hold that the form no longer OFFERS, and what each question then DRAWS: the stored chip in its place among the live ones, and no other retired chip. A keeper (a forklift) holds one and nothing changes.
  const List<_Held> held = <_Held>[
    (name: 'an excavator sale holding «يدوي»', type: 'excavator', offer: _sale, chip: 'يدوي', drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى']),
    (name: 'a bulldozer hire holding «كهرباء»', type: 'bulldozer', offer: _rent, chip: 'كهرباء', drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى']),
    (name: 'a bulldozer sale holding «يدوي»', type: 'bulldozer', offer: _sale, chip: 'يدوي', drawn: <String>['ديزل', 'بنزين', 'هجين', 'يدوي', 'أخرى']),
    (name: 'a lowbed trailer sale holding «كهرباء»', type: 'lowbedTrailer', offer: _sale, chip: 'كهرباء', drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى']),
    (name: 'a vacuum truck hire holding «يدوي»', type: 'vacuumTruck', offer: _rent, chip: 'يدوي', drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى']),
    (name: 'a power tool wish to hire holding «يدوي»', type: 'powerTool', offer: _wantRent, chip: 'يدوي', drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'بطارية (شحن)', 'هجين', 'يدوي', 'أخرى']),
    (name: 'a forklift hire holding «يدوي» (a keeper of the hand chip)', type: 'forklift', offer: _rent, chip: 'يدوي', drawn: <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'يدوي', 'أخرى']),
    (name: 'a scissor lift sale holding «كهرباء» (B18 adds no battery chip beside it)', type: 'scissorLift', offer: _sale, chip: 'كهرباء', drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى']),
    (name: 'a forklift sale holding «غاز» (B18)', type: 'forklift', offer: _sale, chip: _gas, drawn: <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'يدوي', 'أخرى']),
    (name: 'a power tool hire holding «بطارية (شحن)» (B18)', type: 'powerTool', offer: _rent, chip: _battery, drawn: <String>['ديزل', 'بنزين', 'كهرباء', 'بطارية (شحن)', 'هجين', 'أخرى']),
  ];

  group('6. OLD ANSWERS, as plain functions: a stored «يدوي» or «كهرباء» checks, opens unchanged, is sent back', () {
    for (final _Held c in held) {
      test(c.name, () {
        final ListingTypeSpec spec = _t(c.type);
        final SpecField asked = _asked(c.type, c.offer)!;
        final bool retiredNow = _table.containsKey(c.type) && _table[c.type]!['powerSource']!.chips.contains(c.chip);
        expect(asked.retired.contains(c.chip), retiredNow, reason: 'CONTROL: the chip is retired in this type and mode exactly where the literal says');
        expect(asked.options, contains(c.chip), reason: 'and is still an option, so a stored answer is valid');
        final Map<String, dynamic> specs = <String, dynamic>{...filledSpecs(spec, c.offer), 'powerSource': c.chip};
        expect(listingAnswerProblem(asked, c.chip), isNull);
        expect(listingStepTwoProblems(spec: spec, offer: c.offer, specs: specs, today: DateTime.now()), isEmpty, reason: 'step 2 finds no problem with it');
        final String unit = listingModeOf(c.offer).isTimed ? '' : spec.units.first;
        final ListingOpening opened = openListingInForm(spec: spec, stored: c.offer, storedPriceUnit: ListingPriceUnit.perUnit, unit: unit, quantity: '10', minOrder: '', price: '100', specs: specs, model: '');
        expect(opened.specs, specs, reason: 'opened with the whole map unchanged: no fold touches it');
        expect(specsToSend(spec, c.offer, unit, opened.specs)['powerSource'], c.chip, reason: 'sent back unchanged');
      });
    }
  });

  group('6. OLD ANSWERS, through the form: an edit and a draft draw the stored chip SELECTED in its place, and send it back', () {
    for (final _Held c in held) {
      testWidgets('an edit of ${c.name}', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: _old(c.type, c.offer, <String, dynamic>{'powerSource': c.chip}), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(c.type, c.offer, 'powerSource');
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), c.drawn);
        expect(_picked(tester, scope, c.chip), isTrue, reason: '«${c.chip}» is selected');
        for (final String other in c.drawn) {
          if (other != c.chip) expect(_picked(tester, scope, other), isFalse, reason: '«$other»');
        }
        await nextStep(tester, 3);
        await sendForm(tester, edit: true);
        expect(sentOne(api, edit: true).specs['powerSource'], c.chip, reason: 'sent back unchanged, so the form checked it');
      });

      testWidgets('a draft of ${c.name}', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft(c.type, c.offer, specs: <String, dynamic>{'powerSource': c.chip}), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(c.type, c.offer, 'powerSource');
        expect(chipsOf(tester, scope), c.drawn);
        expect(_picked(tester, scope, c.chip), isTrue, reason: '«${c.chip}» is selected');
        await nextStep(tester, 3);
        await sendForm(tester);
        expect(sentOne(api).specs['powerSource'], c.chip, reason: 'sent unchanged');
      });
    }

    testWidgets('a NEW excavator sale draws five chips and no «يدوي» (CONTROL: «كهرباء» and «هجين» are drawn beside it), and a seller who picks «هجين» sends it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft('excavator', _sale), screen: kTallStep, openOnStep: 1);
      final Finder scope = scopeOf('excavator', _sale, 'powerSource');
      expect(chipsOf(tester, scope), <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى']);
      expect(inside(scope, find.widgetWithText(ChoiceChip, 'يدوي')), findsNothing);
      expect(inside(scope, find.widgetWithText(ChoiceChip, 'هجين')), findsOneWidget);
      await tester.tap(inside(scope, find.widgetWithText(ChoiceChip, 'هجين')));
      await tester.pump();
      expect(_picked(tester, scope, 'هجين'), isTrue);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['powerSource'], 'هجين');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 7. the form drawn
  group('7. THE FORM DRAWN: step 2 draws the chips and the words of the table', () {
    // type, mode, the chips drawn, the sentence under the question.
    const List<({String type, ListingOfferType offer, List<String> chips, String hint})> drawn = <({String type, ListingOfferType offer, List<String> chips, String hint})>[
      (type: 'excavator', offer: _rent, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى'], hint: _machineHint),
      (type: 'bulldozer', offer: _sale, chips: <String>['ديزل', 'بنزين', 'هجين', 'أخرى'], hint: _dieselHint),
      (type: 'waterTanker', offer: _rent, chips: <String>['ديزل', 'بنزين', 'هجين', 'أخرى'], hint: _dieselHint),
      (type: 'lowbedTrailer', offer: _sale, chips: <String>['ديزل', 'بنزين', 'هجين', 'أخرى'], hint: _lowbedHint),
      (type: 'powerTool', offer: _wantRent, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'بطارية (شحن)', 'هجين', 'أخرى'], hint: _machineWishHint),
      (type: 'forklift', offer: _sale, chips: <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'يدوي', 'أخرى'], hint: _machineHint),
      (type: 'waterPump', offer: _sale, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى'], hint: _machineHint),
      (type: 'generatorSet', offer: _rent, chips: _generatorFive, hint: _generatorHint),
      (type: 'lightingTower', offer: _rent, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'أخرى'], hint: _machineHint),
      (type: 'hoistWinch', offer: _sale, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'], hint: _machineHint),
      (type: 'otherHeavyEquipment', offer: _sale, chips: _nine, hint: _machineHint),
    ];
    for (final c in drawn) {
      testWidgets('${c.type} / ${c.offer.name}: ${c.chips.length} chips under «${c.hint}»', (WidgetTester tester) async {
        await openStepTwo(tester, stepTwoDraft(c.type, c.offer));
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(c.type, c.offer, 'powerSource');
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), c.chips);
        expect(inside(scope, find.text(c.hint)), findsOneWidget);
        for (final String other in <String>{_machineHint, _dieselHint, _lowbedHint, _generatorHint, _machineWishHint, _generatorWishHint}.difference(<String>{c.hint})) {
          expect(inside(scope, find.text(other)), findsNothing, reason: 'one sentence under the question, not two: «$other»');
        }
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 8. goods B18
  group('8. GOODS B18: «غاز», «بطارية (شحن)» and «طاقة شمسية» are offered only where they are sold, and a seller who picks one sends it', () {
    // Where each chip is offered, written out a second time, by chip and not by row: a row that hides one chip too few or too many moves this set and not the other.
    const Map<String, Set<String>> offeredTo = <String, Set<String>>{
      _gas: <String>{'forklift', 'generatorSet', 'otherHeavyEquipment', 'otherPlantEquipment', 'otherLiftingEquipment', 'otherSiteEquipment', 'otherTransport', 'otherMiscEquipment'},
      _battery: <String>{'powerTool', 'otherHeavyEquipment', 'otherPlantEquipment', 'otherLiftingEquipment', 'otherSiteEquipment', 'otherTransport', 'otherMiscEquipment'},
      _solar: <String>{'lightingTower', 'waterPump', 'otherHeavyEquipment', 'otherPlantEquipment', 'otherLiftingEquipment', 'otherSiteEquipment', 'otherTransport', 'otherMiscEquipment'},
    };

    test('each new chip is offered to exactly its types, in every mode they ask the question in, and to no other of the 43 (CONTROL: 43 types met, each chip met in a sale)', () {
      final Map<String, Set<String>> seen = <String, Set<String>>{_gas: <String>{}, _battery: <String>{}, _solar: <String>{}};
      final Set<String> types = <String>{};
      for (final _Ask a in _asks()) {
        types.add(a.spec.key);
        final List<String> offered = _offered(a.field);
        for (final String chip in offeredTo.keys) {
          expect(offered.contains(chip), offeredTo[chip]!.contains(a.spec.key), reason: '«$chip» on ${_where(a)}');
          if (offered.contains(chip)) seen[chip]!.add(a.spec.key);
        }
      }
      expect(types.length, 43);
      expect(seen, offeredTo);
    });

    test('a scissor lift, a man lift and a forklift are not offered «بطارية (شحن)»: «كهرباء» is the trade\'s word for their battery machine, and is offered', () {
      for (final String t in <String>['scissorLift', 'manLift', 'forklift']) {
        for (final ListingOfferType offer in _modesAsked(t)) {
          final List<String> offered = _offered(_asked(t, offer)!);
          expect(offered, isNot(contains(_battery)), reason: '$t / ${offer.name}');
          expect(offered, contains('كهرباء'), reason: '$t / ${offer.name}');
        }
      }
    });

    test('nothing is folded: an old answer opens as it was stored, and the three are new options, not renamed ones', () {
      for (final String chip in offeredTo.keys) {
        for (final Map<String, Map<String, String>> byType in kRenamedChips.values) {
          for (final Map<String, String> pairs in byType.values) {
            expect(pairs.values, isNot(contains(chip)), reason: '«$chip» is no rename\'s new chip');
          }
        }
      }
      expect(kRenamedChips.values.where((Map<String, Map<String, String>> q) => q.containsKey('powerSource')), isEmpty, reason: 'no rename on «مصدر الطاقة»');
    });

    const List<({String type, ListingOfferType offer, String chip, List<String> chips})> picks = <({String type, ListingOfferType offer, String chip, List<String> chips})>[
      (type: 'forklift', offer: _sale, chip: _gas, chips: <String>['ديزل', 'بنزين', 'غاز', 'كهرباء', 'هجين', 'يدوي', 'أخرى']),
      (type: 'generatorSet', offer: _rent, chip: _gas, chips: _generatorFive),
      (type: 'powerTool', offer: _sale, chip: _battery, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'بطارية (شحن)', 'هجين', 'أخرى']),
      (type: 'lightingTower', offer: _rent, chip: _solar, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'أخرى']),
      (type: 'waterPump', offer: _sale, chip: _solar, chips: <String>['ديزل', 'بنزين', 'كهرباء', 'طاقة شمسية', 'هجين', 'يدوي', 'أخرى']),
      (type: 'otherSiteEquipment', offer: _rent, chip: _battery, chips: _nine),
    ];
    for (final c in picks) {
      testWidgets('a new ${c.type} / ${c.offer.name}: «${c.chip}» is drawn, picked and sent', (WidgetTester tester) async {
        // The draft's sale unit is the type's own (a power tool is sold by «قطعة», not the draft's «وحدة», which step 3 would refuse).
        final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft(c.type, c.offer, extra: <String, dynamic>{if (c.offer == _sale) 'unit': _t(c.type).units.first}), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(c.type, c.offer, 'powerSource');
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), c.chips);
        await tester.tap(inside(scope, find.widgetWithText(ChoiceChip, c.chip)));
        await tester.pump();
        expect(_picked(tester, scope, c.chip), isTrue);
        await nextStep(tester, 3);
        await sendForm(tester);
        expect(sentOne(api).specs['powerSource'], c.chip);
      });
    }

    testWidgets('a new excavator sale draws none of the three (CONTROL: its five are drawn)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _sale));
      final Finder scope = scopeOf('excavator', _sale, 'powerSource');
      expect(chipsOf(tester, scope), <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'أخرى']);
      for (final String chip in <String>[_gas, _battery, _solar]) {
        expect(inside(scope, find.widgetWithText(ChoiceChip, chip)), findsNothing, reason: chip);
      }
    });
  });
}
