// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C5f AND C5b, «AN OLD ENGLISH CHIP OPENS AS ITS NEW ARABIC CHIP»: `kRenamedChips` (type -> question -> old chip -> new chip) is read once, in `openListingInForm`, by `_foldRenamedChipsOnOpen`. An answer EXACTLY equal to an old chip («ذراع طويل (Long Reach)»)
// opens as the new chip («ذراع طويل (لونج ريتش)»), in the edit and in the draft, in every mode, only under the named type and question, and only when the type's declaration lists the new chip. C5f shipped it INERT (no declaration listed a new chip); C5b renamed the catalogue and the seed,
// so the fold is LIVE on the real catalogue: groups 1b and 2 below are the two tombstones C5f left, flipped by C5b (the literal of 1b is now EQUAL to the real catalogue; group 2 is the fold working on it). App only here; the seed's half is in goods_arabic_chips_test.dart and the db test.
//
// WHAT IS PINNED HERE, every expectation written out below and never read from the code under test. (1) THE TABLE, a literal of the 11 pairs, asserted equal to the one the form reads, and each pair sound against the real catalogue (the type declares the question, the old chip is one of
// its options, nothing chains). (1b) THE LITERAL `_c5b`, the eight questions with their options in order and their retired chips, equal to what the catalogue declares. (2) THE FOLD IS LIVE ON THE REAL CATALOGUE: every old chip, in every mode its type is offered in, opens as its new chip
// (a probe prints the count), and the form (an edit and a draft) draws ONE chip for the meaning, the new one, selected, and sends it. (3) THE FOLD on a spec the test builds: the real type with its one question declared as `_c5b` declares it, so the guards (the exact match, the type, the
// question, «the new chip is a declared option») are each tested alone; a plain function over the WHOLE opened map. (4) THE ORDER GUARD (R43): the first option of a required choice is never retired, in the literal and in the whole real catalogue.
// GOODS B16 adds a ninth question, a rebar's «درجة الحديد»: four chips said the English «Grade» and now say «درجة» («Grade 40» -> «درجة 40»), keeping what the mill stamps (the standard's code «ASTM A615», the «S» of «60S»); 15 pairs in all. Its fold runs after C1's rebar
// fold, which copies an old «الدرجة أو الرتبة» into «درجة الحديد» (a retired chip too), so that answer opens as the new chip (group 2b).
// The Arabic words are the word check's (review-c5-words), not verified on the market. Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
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
const List<ListingOfferType> _buyModes = <ListingOfferType>[_sale, _buy];

/// «أخرى», the reserved chip, written out.
const String _other = 'أخرى';

ListingTypeSpec _t(String key) => kListingTypes[key]!;

// ---------------------------------------------------------------------------------------------------------------- the literals

/// THE FIFTEEN PAIRS (C5b's eleven and B16's four), written out by hand: type -> question -> old chip -> new chip. Never read from `kRenamedChips`.
const Map<String, Map<String, Map<String, String>>> _pairs = <String, Map<String, Map<String, String>>>{
  'excavator': <String, Map<String, String>>{
    'excavatorClass': <String, String>{'ذراع طويل (Long Reach)': 'ذراع طويل (لونج ريتش)', 'هدم عالي (High Reach)': 'هدم عالي (هاي ريتش)'},
  },
  'towerCrane': <String, Map<String, String>>{
    'craneKind': <String, String>{'أفقي الذراع (Hammerhead)': 'أفقي الذراع (هامرهيد)', 'مائل الذراع (Luffing)': 'مائل الذراع (لافينج)'},
  },
  'demolitionHammer': <String, Map<String, String>>{
    'hammerKind': <String, String>{'مطرقة كبيرة (Breaker)': 'مطرقة كبيرة (بريكر)'},
  },
  'scaffoldFrame': <String, Map<String, String>>{
    'systemType': <String, String>{'كابلوك (Cuplock)': 'كابلوك'},
  },
  'tyresWheels': <String, Map<String, String>>{
    'tyreKind': <String, String>{'مصمت (Solid)': 'مصمت (سوليد)'},
  },
  'curtainWall': <String, Map<String, String>>{
    'facadeSystem': <String, String>{'ستيك (Stick)': 'ستيك'},
  },
  'elevator': <String, Map<String, String>>{
    'driveSystem': <String, String>{'جر بتروس (Traction)': 'جر بالحبال (تراكشن)'},
  },
  'weldingMachine': <String, Map<String, String>>{
    'weldingMachineKind': <String, String>{'MIG': 'لحام سلك (ميج)', 'TIG': 'لحام أرجون (تيج)'},
  },
  'rebar': <String, Map<String, String>>{
    'rebarGrade': <String, String>{'Grade 40': 'درجة 40', 'Grade 60 (ASTM A615)': 'درجة 60 (ASTM A615)', 'Grade 75': 'درجة 75', 'مقاوم للزلازل (Grade 60S)': 'مقاوم للزلازل (درجة 60S)'},
  },
};

/// The Latin a NEW chip keeps, each the code the mill stamps on the bar (goods B16): a standard's code and a grade's mark. No other new chip holds a Latin letter.
const Map<String, String> _keptCode = <String, String>{'درجة 60 (ASTM A615)': 'ASTM A615', 'مقاوم للزلازل (درجة 60S)': '60S'};

/// One question as C5b declares it: its options in order (the new chip in the old chip's place, the old chips just before «أخرى»), its retired chips and whether it is required.
typedef _Decl = ({String type, String key, List<String> options, List<String> retired, bool required});

/// THE NINE QUESTIONS AS C5b (PLAN-C5 v2 §B15 b.1) AND B16 DECLARE THEM, written out. Group 1b holds them equal to the real catalogue; the fold's guards (group 3) are tested over a spec built from them, so each guard is taken away alone.
const List<_Decl> _c5b = <_Decl>[
  (
    type: 'excavator',
    key: 'excavatorClass',
    options: <String>['ميني (أقل من 6 طن)', 'صغير (6-15 طن)', 'متوسط (15-30 طن)', 'كبير (30-50 طن)', 'ثقيل (أكثر من 50 طن)', 'ذراع طويل (لونج ريتش)', 'هدم عالي (هاي ريتش)', 'عجل', 'ذراع طويل (Long Reach)', 'هدم عالي (High Reach)', 'أخرى'],
    retired: <String>['ذراع طويل (Long Reach)', 'هدم عالي (High Reach)'],
    required: true,
  ),
  (
    type: 'towerCrane',
    key: 'craneKind',
    options: <String>['أفقي الذراع (هامرهيد)', 'مائل الذراع (لافينج)', 'ذاتي التركيب', 'داخلي التسلق', 'أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)', 'أخرى'],
    retired: <String>['أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)'],
    required: true,
  ),
  (
    type: 'demolitionHammer',
    key: 'hammerKind',
    options: <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)', 'أخرى'],
    retired: <String>['هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)'],
    required: true,
  ),
  (
    type: 'scaffoldFrame',
    key: 'systemType',
    options: <String>['فريم', 'كابلوك', 'رينجلوك', 'أنبوب وكلبس', 'ألمنيوم', 'كابلوك (Cuplock)', 'أخرى'],
    retired: <String>['كابلوك (Cuplock)'],
    required: true,
  ),
  (
    type: 'tyresWheels',
    key: 'tyreKind',
    options: <String>['هوائي', 'مصمت (سوليد)', 'شبه مصمت', 'جنزير', 'جنط فقط', 'مصمت (Solid)', 'أخرى'],
    retired: <String>['مصمت (Solid)'],
    required: true,
  ),
  (
    type: 'curtainWall',
    key: 'facadeSystem',
    options: <String>['ستيك', 'يونيتايزد', 'سبايدر', 'شبه يونيتايزد', 'ألمنيوم كومبوزيت', 'ستيك (Stick)', 'أخرى'],
    retired: <String>['ستيك (Stick)'],
    required: true,
  ),
  (
    type: 'elevator',
    key: 'driveSystem',
    options: <String>['جر بالحبال (تراكشن)', 'هيدروليكي', 'بدون غرفة ماكينة (MRL)', 'جر بتروس (Traction)', 'أخرى'],
    retired: <String>['جر بتروس (Traction)'],
    required: false,
  ),
  (
    type: 'weldingMachine',
    key: 'weldingMachineKind',
    options: <String>['ماكينة قوس كهربائي (آرك)', 'لحام سلك (ميج)', 'لحام أرجون (تيج)', 'لحام نقطي', 'لحام أنابيب', 'قطع بلازما', 'قطع أكسي أسيتيلين', 'ماكينة لحام بمولد', 'MIG', 'TIG', 'أخرى'],
    retired: <String>['MIG', 'TIG'],
    required: false,
  ),
  (
    type: 'rebar',
    key: 'rebarGrade',
    options: <String>['درجة 40', 'درجة 60 (ASTM A615)', 'درجة 75', 'B500B', 'مقاوم للزلازل (درجة 60S)', 'Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)', 'أخرى'],
    retired: <String>['Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)'],
    required: true,
  ),
];

/// The modes each type is offered in, written out: five types are rentable (all four), four are only sold (a sale and a wish to buy).
const Set<String> _soldOnly = <String>{'tyresWheels', 'curtainWall', 'elevator', 'rebar'};

List<ListingOfferType> _modesOf(String type) => _soldOnly.contains(type) ? _buyModes : _fourModes;

/// Every (type, question, old chip, new chip) of the literal.
List<({String type, String key, String old, String neu})> _allPairs() => <({String type, String key, String old, String neu})>[
      for (final MapEntry<String, Map<String, Map<String, String>>> t in _pairs.entries)
        for (final MapEntry<String, Map<String, String>> q in t.value.entries)
          for (final MapEntry<String, String> p in q.value.entries) (type: t.key, key: q.key, old: p.key, neu: p.value),
    ];

_Decl _declOf(String type) => _c5b.firstWhere((_Decl d) => d.type == type);

SpecField _field(ListingTypeSpec spec, String key) => spec.fields.firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('${spec.key} does not declare $key'));

/// [spec] with the question [d] declared as C5b declares it: appended when the type has no such question, replaced where it has. [options] narrows what it lists.
ListingTypeSpec _withQuestion(ListingTypeSpec spec, _Decl d, {List<String>? options}) {
  final bool has = spec.fields.any((SpecField f) => f.key == d.key);
  final SpecField base = has ? _field(spec, d.key) : _field(_t(d.type), d.key);
  final SpecField question = SpecField(key: d.key, label: base.label, kind: SpecKind.choice, options: options ?? d.options, required: d.required, hint: base.hint, retired: d.retired);
  return ListingTypeSpec(
    key: spec.key,
    label: spec.label,
    group: spec.group,
    units: spec.units,
    offerTypes: spec.offerTypes,
    fields: <SpecField>[
      for (final SpecField f in spec.fields)
        if (f.key != d.key) f,
      if (!has) question,
    ],
  );
}

/// The real type of [d] with its one question declared as C5b declares it: in the place the real one holds.
ListingTypeSpec _asC5b(_Decl d, {List<String>? options}) {
  final ListingTypeSpec real = _t(d.type);
  final SpecField base = _field(real, d.key);
  final SpecField question = SpecField(key: d.key, label: base.label, kind: SpecKind.choice, options: options ?? d.options, required: d.required, hint: base.hint, retired: d.retired);
  return ListingTypeSpec(
    key: real.key,
    label: real.label,
    group: real.group,
    units: real.units,
    offerTypes: real.offerTypes,
    fields: <SpecField>[for (final SpecField f in real.fields) f.key == d.key ? question : f],
  );
}

ListingOpening _openWith(ListingTypeSpec spec, ListingOfferType stored, Map<String, dynamic> specs, {String model = ''}) {
  final bool timed = listingModeOf(stored).isTimed;
  return openListingInForm(
    spec: spec,
    stored: stored,
    storedPriceUnit: timed ? ListingPriceUnit.perDay : ListingPriceUnit.perUnit,
    unit: timed ? '' : spec.units.first,
    quantity: '10',
    minOrder: '',
    price: '100',
    specs: specs,
    model: model,
  );
}

/// A good saved earlier, holding [specs] over the answers the type requires.
Listing _old(String type, ListingOfferType offer, Map<String, dynamic> specs) {
  final ListingTypeSpec spec = _t(type);
  return savedListing(
    type: type,
    offer: offer,
    priceUnit: ListingPriceUnit.perUnit,
    unit: spec.units.first,
    quantity: 10,
    price: 100,
    specs: <String, dynamic>{...filledSpecs(spec, offer), ...specs},
  );
}

/// R43: a REQUIRED choice whose first option is retired. The test harness (and a seller who taps the first chip) answers a required choice with `options.first`, so a retired chip there is an answer the form would no longer offer.
bool _firstIsRetired(SpecField f) => f.required && (f.kind == SpecKind.choice || f.kind == SpecKind.multiChoice) && f.options.isNotEmpty && f.retired.contains(f.options.first);

/// Every question the catalogue can put in a form, with where it came from: the five shared blocks, each type's own declaration, `fieldsFor` and `askedFor` of every type under every mode it is offered in.
List<({String where, SpecField f})> _everyQuestion() {
  final List<({String where, SpecField f})> all = <({String where, SpecField f})>[];
  const Map<String, List<SpecField>> blocks = <String, List<SpecField>>{
    'kCommonFields': kCommonFields,
    'kUnitFields': kUnitFields,
    'kMachineFields': kMachineFields,
    'kSupplyFields': kSupplyFields,
    'kRentFields': kRentFields,
    'kWantedFields': kWantedFields,
  };
  for (final MapEntry<String, List<SpecField>> b in blocks.entries) {
    for (final SpecField f in b.value) {
      all.add((where: 'block ${b.key} / ${f.key}', f: f));
    }
  }
  for (final ListingTypeSpec spec in kListingTypes.values) {
    for (final SpecField f in spec.fields) {
      all.add((where: 'declaration ${spec.key} / ${f.key}', f: f));
    }
    for (final ListingOfferType offer in spec.offerTypes) {
      for (final SpecField f in fieldsFor(spec, offer)) {
        all.add((where: 'fieldsFor ${spec.key} / ${offer.name} / ${f.key}', f: f));
      }
      for (final SpecField f in askedFor(spec, offer)) {
        all.add((where: 'askedFor ${spec.key} / ${offer.name} / ${f.key}', f: f));
      }
    }
  }
  return all;
}

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ 1. the table
  group('1. THE TABLE: the 15 pairs the form reads are the 15 written out here, and each is sound against the real catalogue', () {
    test('`kRenamedChips` equals the literal: 9 types, one question each, 15 chips (a pair deleted, added, crossed or reworded is a red test)', () {
      expect(kRenamedChips, _pairs);
      expect(kRenamedChips.length, 9);
      expect(<int>[for (final Map<String, Map<String, String>> t in kRenamedChips.values) t.length], <int>[1, 1, 1, 1, 1, 1, 1, 1, 1]);
      expect(<int>[for (final Map<String, Map<String, String>> t in kRenamedChips.values) for (final Map<String, String> q in t.values) q.length].fold(0, (int a, int b) => a + b), 15);
      expect(_allPairs().length, 15, reason: 'CONTROL: the literal itself holds 15');
      expect(kRenamedChips['rebar'], <String, Map<String, String>>{
        'rebarGrade': <String, String>{'Grade 40': 'درجة 40', 'Grade 60 (ASTM A615)': 'درجة 60 (ASTM A615)', 'Grade 75': 'درجة 75', 'مقاوم للزلازل (Grade 60S)': 'مقاوم للزلازل (درجة 60S)'},
      }, reason: 'B16: the rebar row, alone');
    });

    test('every type is a type of the catalogue and declares the question ITSELF, as a choice, and the old chip is one of its options (so a stored answer is valid)', () {
      for (final p in _allPairs()) {
        expect(kListingTypes.containsKey(p.type), isTrue, reason: p.type);
        final SpecField q = _field(_t(p.type), p.key);
        expect(q.kind, SpecKind.choice, reason: '${p.type} / ${p.key}');
        expect(q.options, contains(p.old), reason: '${p.type} / ${p.key}: «${p.old}» is an option (kept, and retired)');
      }
    });

    test('each question is declared by ONE type of the catalogue (the table is scoped by type and by question, and no other type holds the key)', () {
      for (final MapEntry<String, Map<String, Map<String, String>>> t in _pairs.entries) {
        for (final String key in t.value.keys) {
          final List<String> declaring = <String>[
            for (final ListingTypeSpec s in kListingTypes.values)
              if (s.fields.any((SpecField f) => f.key == key)) s.key,
          ];
          expect(declaring, <String>[t.key], reason: key);
        }
      }
    });

    test('no pair chains or says nothing: the new chip is not an old chip, differs from its own, is not «أخرى» or a written «أخرى: …», is not blank, holds no Latin letter but the mill\'s code it keeps, and two old chips never share a new one', () {
      final RegExp latin = RegExp('[A-Za-z]');
      for (final MapEntry<String, Map<String, Map<String, String>>> t in _pairs.entries) {
        for (final MapEntry<String, Map<String, String>> q in t.value.entries) {
          final Set<String> olds = q.value.keys.toSet();
          expect(q.value.values.toSet().length, q.value.length, reason: '${t.key} / ${q.key}: two old chips fold into one new chip');
          for (final MapEntry<String, String> p in q.value.entries) {
            expect(olds.contains(p.value), isFalse, reason: '${p.value}: a chain (a new chip that is an old chip)');
            expect(p.value, isNot(p.key), reason: p.key);
            expect(p.value.trim(), isNotEmpty, reason: p.key);
            expect(p.value == _other || p.value.startsWith('$_other:'), isFalse, reason: p.value);
            final String? code = _keptCode[p.value];
            if (code != null) expect(p.value.contains(code), isTrue, reason: '«${p.value}» keeps «$code»');
            expect(latin.hasMatch(code == null ? p.value : p.value.replaceFirst(code, '')), isFalse, reason: '«${p.value}» still holds a Latin letter');
            expect(p.value.contains('Grade'), isFalse, reason: '«${p.value}»: the English word is gone');
            expect(latin.hasMatch(p.key), isTrue, reason: '«${p.key}» is an old chip with an English word');
          }
        }
      }
    });

    test('the modes written out here are the ones the real types offer (CONTROL for the live fold below: five types rentable, four sold only)', () {
      expect(_keptCode.keys.toSet().difference(<String>{for (final p in _allPairs()) p.neu}), isEmpty, reason: 'CONTROL: every kept code is a new chip\'s');
      for (final p in _allPairs()) {
        expect(_t(p.type).offerTypes, unorderedEquals(_modesOf(p.type)), reason: p.type);
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 1b. the literal of C5b against the real catalogue
  group('1b. THE LITERAL C5b AND B16 DECLARE is the real catalogue, question by question (C5f\'s tombstone, flipped: it was «today\'s catalogue plus the 11 new chips»)', () {
    test('per question: the kind, the options in order, the retired chips and the required flag of the literal are the real catalogue\'s; each new chip sits where its old chip was and the old chips are retired', () {
      expect(_c5b.length, 9);
      for (final _Decl d in _c5b) {
        final SpecField real = _field(_t(d.type), d.key);
        expect(<Object?>[real.kind, real.options, real.retired, real.required], <Object?>[SpecKind.choice, d.options, d.retired, d.required], reason: '${d.type} / ${d.key}: the literal is what the catalogue declares');
        for (final MapEntry<String, String> p in _pairs[d.type]![d.key]!.entries) {
          expect(real.options, contains(p.value), reason: '${d.key}: the new chip «${p.value}» is an option');
          expect(real.retired, isNot(contains(p.value)), reason: '${d.key}: the new chip «${p.value}» is live');
          expect(real.retired, contains(p.key), reason: '${d.key}: the old chip «${p.key}» is retired');
          expect(real.options, contains(p.key), reason: '${d.key}: the old chip «${p.key}» is still an option (a stored answer and an old app stay valid)');
        }
      }
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 2. the fold is live
  group('2. THE FOLD IS LIVE ON THE REAL CATALOGUE (C5f\'s inert tombstone, flipped): the real declarations list the new chips, so an old chip opens as its new chip', () {
    test('every question of the real catalogue lists its new chips, live, and still lists the old ones, retired: the guard of the fold is met by the declarations themselves', () {
      for (final p in _allPairs()) {
        final SpecField q = _field(_t(p.type), p.key);
        expect(q.options, contains(p.neu), reason: '${p.type} / ${p.key}: «${p.neu}»');
        expect(q.retired, isNot(contains(p.neu)), reason: '${p.type} / ${p.key}: «${p.neu}» is not retired');
        expect(q.options, contains(p.old), reason: '${p.type} / ${p.key}: «${p.old}» is still an option');
        expect(q.retired, contains(p.old), reason: '${p.type} / ${p.key}: «${p.old}» is retired');
      }
    });

    test('THE PROBE: every old chip of the 15, in every mode its type is offered in, opens as its new chip with the rest of the WHOLE map unchanged: 46 openings, 46 fold', () {
      int openings = 0, folded = 0;
      for (final p in _allPairs()) {
        for (final ListingOfferType mode in _modesOf(p.type)) {
          final Map<String, dynamic> specs = <String, dynamic>{p.key: p.old, 'condition': 'جديد', 'brand': 'x'};
          final Map<String, dynamic> opened = _openWith(_t(p.type), mode, specs).specs;
          openings++;
          if (opened[p.key] == p.neu) folded++;
          expect(opened, <String, dynamic>{p.key: p.neu, 'condition': 'جديد', 'brand': 'x'}, reason: '${p.type} / ${mode.name} / ${p.old}');
          expect(specs[p.key], p.old, reason: 'the stored map is read, never written');
        }
      }
      // ignore: avoid_print
      print('C5b probe: $openings openings of an old chip on the real catalogue, $folded fold');
      expect(<int>[openings, folded], <int>[46, 46]);
    });

    // The form (an edit and a draft): the old chip folds into the new one, which is drawn SELECTED, once; the old chip is not drawn; the save sends the NEW text, which the server keeps once the seed is deployed.
    for (final p in _allPairs()) {
      final _Decl d = _declOf(p.type);
      // What the question draws: the literal's options less its retired ones (the new chip in the old chip's place, «أخرى» last), written out in `_c5b`, never read from the declaration under test.
      final List<String> drawn = <String>[for (final String o in d.options) if (!d.retired.contains(o)) o];
      testWidgets('an edit of ${p.type} holding «${p.old}» draws ONE chip for it, «${p.neu}», selected; the old chip is not drawn; the save sends the new text', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: _old(p.type, _sale, <String, dynamic>{p.key: p.old}), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(p.type, _sale, p.key);
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), drawn, reason: 'the question is drawn as its literal offers it: the new chips, the live ones, «أخرى» last');
        expect(_picked(tester, scope, p.neu), isTrue, reason: '«${p.neu}» is selected');
        expect(inside(scope, find.widgetWithText(ChoiceChip, p.old)), findsNothing, reason: 'the old chip is not drawn: one chip for one meaning');
        await nextStep(tester, 3);
        await sendForm(tester, edit: true);
        expect(sentOne(api, edit: true).specs[p.key], p.neu, reason: 'the save sends the new text');
      });

      testWidgets('a draft of ${p.type} holding «${p.old}» draws ONE chip for it, «${p.neu}», selected; the old chip is not drawn; the save sends the new text', (WidgetTester tester) async {
        final ListingTypeSpec spec = _t(p.type);
        final Map<String, dynamic> draft = stepTwoDraft(p.type, _sale, specs: <String, dynamic>{p.key: p.old}, extra: <String, dynamic>{'unit': spec.units.first, 'quantity': '5'});
        final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(p.type, _sale, p.key);
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), drawn, reason: 'the question is drawn as its literal offers it');
        expect(_picked(tester, scope, p.neu), isTrue, reason: '«${p.neu}» is selected');
        expect(inside(scope, find.widgetWithText(ChoiceChip, p.old)), findsNothing, reason: 'the old chip is not drawn');
        await nextStep(tester, 3);
        await sendForm(tester);
        expect(sentOne(api).specs[p.key], p.neu, reason: 'sent as the new chip');
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 2b. two folds, in order
  // A rebar published before C1 wrote its grade in «الدرجة أو الرتبة» (`gradeText`, no longer asked). C1's fold copies it into «درجة الحديد» when it is one of the options, a retired one too, and THEN the rename opens a retired
  // «Grade …» as its «درجة …» (goods B16). Swapped, the rename would see no answer yet and the copied old chip would stay: drawn selected, and sent, as the English chip the form no longer offers.
  group('2b. TWO FOLDS IN ORDER (B16): an old rebar\'s «الدرجة أو الرتبة» lands in «درجة الحديد» as the NEW chip, on the real catalogue', () {
    test('each of the four old grades written in `gradeText` (and trimmed) opens as its new chip, in a sale and a wish to buy; the WHOLE map, the source kept', () {
      const Map<String, String> written = <String, String>{
        'Grade 40': 'درجة 40',
        'Grade 60 (ASTM A615)': 'درجة 60 (ASTM A615)',
        '  Grade 75 ': 'درجة 75',
        'مقاوم للزلازل (Grade 60S)': 'مقاوم للزلازل (درجة 60S)',
      };
      for (final ListingOfferType mode in _buyModes) {
        for (final MapEntry<String, String> w in written.entries) {
          expect(_openWith(_t('rebar'), mode, <String, dynamic>{'gradeText': w.key}).specs, <String, dynamic>{'gradeText': w.key, 'rebarGrade': w.value}, reason: '${mode.name}: «${w.key}»');
        }
      }
    });

    test('a grade written as the NEW chip, or as the chip never renamed, opens as itself; an answer given wins over the written one and is renamed too; a near miss folds nothing', () {
      expect(_openWith(_t('rebar'), _sale, <String, dynamic>{'gradeText': 'درجة 60 (ASTM A615)'}).specs, <String, dynamic>{'gradeText': 'درجة 60 (ASTM A615)', 'rebarGrade': 'درجة 60 (ASTM A615)'});
      expect(_openWith(_t('rebar'), _sale, <String, dynamic>{'gradeText': 'B500B'}).specs, <String, dynamic>{'gradeText': 'B500B', 'rebarGrade': 'B500B'});
      expect(_openWith(_t('rebar'), _sale, <String, dynamic>{'gradeText': 'Grade 40', 'rebarGrade': 'Grade 75'}).specs, <String, dynamic>{'gradeText': 'Grade 40', 'rebarGrade': 'درجة 75'}, reason: 'the answer given is kept, as its new chip');
      for (final String near in <String>['درجة 60', 'Grade 60', 'grade 40', 'درجة40']) {
        expect(_openWith(_t('rebar'), _sale, <String, dynamic>{'gradeText': near}).specs, <String, dynamic>{'gradeText': near}, reason: '«$near» is no chip');
      }
    });

    testWidgets('THE EDIT DOOR: a saved rebar holding only the written «Grade 60 (ASTM A615)» draws «درجة 60 (ASTM A615)» selected alone, no «Grade» chip, and the save sends the new chip and no `gradeText`', (WidgetTester tester) async {
      final ListingTypeSpec spec = _t('rebar');
      final Listing old = savedListing(
        type: 'rebar',
        offer: _sale,
        priceUnit: ListingPriceUnit.perUnit,
        unit: spec.units.first,
        quantity: 10,
        price: 100,
        specs: <String, dynamic>{...filledSpecs(spec, _sale)..remove('rebarGrade'), 'gradeText': 'Grade 60 (ASTM A615)'},
      );
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      final Finder scope = scopeOf('rebar', _sale, 'rebarGrade');
      expect(chipsOf(tester, scope), <String>['درجة 40', 'درجة 60 (ASTM A615)', 'درجة 75', 'B500B', 'مقاوم للزلازل (درجة 60S)', 'أخرى']);
      expect(<String>[
        for (final ChoiceChip c in tester.widgetList<ChoiceChip>(inside(scope, find.byType(ChoiceChip))))
          if (c.selected) ((c.label as Text).data ?? ''),
      ], <String>['درجة 60 (ASTM A615)']);
      expect(inside(scope, find.textContaining('Grade')), findsNothing, reason: 'no old chip is drawn');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> sent = sentOne(api, edit: true).specs;
      expect(sent['rebarGrade'], 'درجة 60 (ASTM A615)');
      expect(sent, isNot(contains('gradeText')), reason: 'not asked, so not sent');
    });

    testWidgets('THE DRAFT DOOR: a draft of a rebar wish holding only the written «مقاوم للزلازل (Grade 60S)» draws «مقاوم للزلازل (درجة 60S)» selected, and the save sends it', (WidgetTester tester) async {
      final Map<String, dynamic> draft = stepTwoDraft('rebar', _buy, extra: <String, dynamic>{'unit': 'طن', 'quantity': '5'});
      draft['specs'] = <String, dynamic>{...filledSpecs(_t('rebar'), _buy)..remove('rebarGrade'), 'gradeText': 'مقاوم للزلازل (Grade 60S)'};
      final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      final Finder scope = scopeOf('rebar', _buy, 'rebarGrade');
      expect(_picked(tester, scope, 'مقاوم للزلازل (درجة 60S)'), isTrue);
      expect(inside(scope, find.textContaining('Grade')), findsNothing);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['rebarGrade'], 'مقاوم للزلازل (درجة 60S)');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 3. live
  group('3. THE FOLD\'S GUARDS, on the real type with its question declared as `_c5b` declares it: the WHOLE opened map', () {
    test('each of the 15 old chips opens as its new chip, in every mode its type is offered in, a hire and a wish to hire included; nothing else of the map changes and the map it was given is not touched', () {
      int opened = 0;
      for (final p in _allPairs()) {
        final ListingTypeSpec spec = _asC5b(_declOf(p.type));
        for (final ListingOfferType mode in _modesOf(p.type)) {
          final Map<String, dynamic> given = <String, dynamic>{p.key: p.old, 'condition': 'جديد', 'brand': 'x'};
          expect(_openWith(spec, mode, given).specs, <String, dynamic>{p.key: p.neu, 'condition': 'جديد', 'brand': 'x'}, reason: '${p.type} / ${mode.name} / «${p.old}»');
          expect(given, <String, dynamic>{p.key: p.old, 'condition': 'جديد', 'brand': 'x'}, reason: 'the stored map is read, never written');
          opened++;
        }
      }
      expect(opened, 46);
    });

    test('the old keys of a rent and of a sale open as their mode and fold too (the edit of a row published before the modes)', () {
      final ListingTypeSpec spec = _asC5b(_declOf('excavator'));
      for (final ListingOfferType stored in <ListingOfferType>[ListingOfferType.dailyRent, ListingOfferType.weeklyRent, ListingOfferType.monthlyRent, ListingOfferType.clearance, ListingOfferType.exchange]) {
        expect(_openWith(spec, stored, <String, dynamic>{'excavatorClass': 'هدم عالي (High Reach)'}).specs, <String, dynamic>{'excavatorClass': 'هدم عالي (هاي ريتش)'}, reason: stored.name);
      }
    });

    test('THE TWO CHIPS OF A QUESTION FOLD EACH INTO ITS OWN (never crosswise): excavator, tower crane, welding machine, and the four of a rebar', () {
      expect(_openWith(_asC5b(_declOf('excavator')), _sale, <String, dynamic>{'excavatorClass': 'ذراع طويل (Long Reach)'}).specs['excavatorClass'], 'ذراع طويل (لونج ريتش)');
      expect(_openWith(_asC5b(_declOf('excavator')), _sale, <String, dynamic>{'excavatorClass': 'هدم عالي (High Reach)'}).specs['excavatorClass'], 'هدم عالي (هاي ريتش)');
      expect(_openWith(_asC5b(_declOf('towerCrane')), _sale, <String, dynamic>{'craneKind': 'أفقي الذراع (Hammerhead)'}).specs['craneKind'], 'أفقي الذراع (هامرهيد)');
      expect(_openWith(_asC5b(_declOf('towerCrane')), _sale, <String, dynamic>{'craneKind': 'مائل الذراع (Luffing)'}).specs['craneKind'], 'مائل الذراع (لافينج)');
      expect(_openWith(_asC5b(_declOf('weldingMachine')), _sale, <String, dynamic>{'weldingMachineKind': 'MIG'}).specs['weldingMachineKind'], 'لحام سلك (ميج)');
      expect(_openWith(_asC5b(_declOf('weldingMachine')), _sale, <String, dynamic>{'weldingMachineKind': 'TIG'}).specs['weldingMachineKind'], 'لحام أرجون (تيج)');
      expect(_openWith(_asC5b(_declOf('rebar')), _sale, <String, dynamic>{'rebarGrade': 'Grade 40'}).specs['rebarGrade'], 'درجة 40');
      expect(_openWith(_asC5b(_declOf('rebar')), _sale, <String, dynamic>{'rebarGrade': 'Grade 60 (ASTM A615)'}).specs['rebarGrade'], 'درجة 60 (ASTM A615)');
      expect(_openWith(_asC5b(_declOf('rebar')), _sale, <String, dynamic>{'rebarGrade': 'Grade 75'}).specs['rebarGrade'], 'درجة 75');
      expect(_openWith(_asC5b(_declOf('rebar')), _buy, <String, dynamic>{'rebarGrade': 'مقاوم للزلازل (Grade 60S)'}).specs['rebarGrade'], 'مقاوم للزلازل (درجة 60S)');
      expect(_openWith(_asC5b(_declOf('rebar')), _sale, <String, dynamic>{'rebarGrade': 'B500B'}).specs['rebarGrade'], 'B500B', reason: 'the chip that was never renamed');
    });

    test('a NEW chip, a live chip and a chip of the question that was never renamed stay as they are', () {
      for (final p in _allPairs()) {
        final _Decl d = _declOf(p.type);
        final ListingTypeSpec spec = _asC5b(d);
        expect(_openWith(spec, _sale, <String, dynamic>{p.key: p.neu}).specs, <String, dynamic>{p.key: p.neu}, reason: 'the new chip «${p.neu}»');
        for (final String live in d.options) {
          if (_pairs[p.type]![p.key]!.containsKey(live)) continue;
          if (p.key == 'hammerKind' && (live == 'هوائية' || live == 'هيدروليكية')) continue; // C4's own fold opens a drive from these two (pinned in the C4 test and below)
          expect(_openWith(spec, _sale, <String, dynamic>{p.key: live}).specs, <String, dynamic>{p.key: live}, reason: '${p.key}: «$live» is not an old chip');
        }
      }
    });

    test('«أخرى» and a written «أخرى: …» fold NOTHING, even when the words after it are an old chip', () {
      for (final p in _allPairs()) {
        final ListingTypeSpec spec = _asC5b(_declOf(p.type));
        for (final String answer in <String>[_other, '$_other:', '$_other: ${p.old}', '$_other: ${p.neu}', '$_other: شيء آخر']) {
          expect(_openWith(spec, _sale, <String, dynamic>{p.key: answer}).specs, <String, dynamic>{p.key: answer}, reason: '${p.type}: «$answer»');
        }
      }
    });

    test('EXACT MATCH ONLY: the old chip with a space before or after it, another case, a word added, a part of it or the English alone is NOT an old chip', () {
      for (final p in _allPairs()) {
        final ListingTypeSpec spec = _asC5b(_declOf(p.type));
        final String english = RegExp(r'[A-Za-z]+(?: [A-Za-z]+)*').firstMatch(p.old)!.group(0)!;
        final List<String> near = <String>[
          ' ${p.old}',
          '${p.old} ',
          '${p.old}\n',
          ' ${p.old}',
          p.old.toLowerCase() == p.old ? p.old.toUpperCase() : p.old.toLowerCase(),
          '${p.old} ٢',
          'ثقيل ${p.old}',
          p.old.substring(0, p.old.length - 1),
          english,
          p.old.replaceAll(' ', '  '),
        ];
        for (final String answer in near) {
          if (_pairs[p.type]![p.key]!.containsKey(answer)) continue;
          expect(_openWith(spec, _sale, <String, dynamic>{p.key: answer}).specs, <String, dynamic>{p.key: answer}, reason: '${p.type}: «$answer»');
        }
      }
    });

    test('NOTHING IS INVENTED: an absent answer stays absent (no key is added), and a blank, a null and an answer that is not a text are left as they are', () {
      for (final p in _allPairs()) {
        final ListingTypeSpec spec = _asC5b(_declOf(p.type));
        expect(_openWith(spec, _sale, <String, dynamic>{}).specs, <String, dynamic>{}, reason: '${p.type}: absent');
        expect(_openWith(spec, _sale, <String, dynamic>{'brand': 'x'}).specs, <String, dynamic>{'brand': 'x'}, reason: '${p.type}: another answer only');
        for (final Object? answer in <Object?>['', '   ', null, 5, 5.5, true, false, <String>[p.old], <String, dynamic>{'v': p.old}]) {
          final Map<String, dynamic> given = <String, dynamic>{p.key: answer};
          expect(_openWith(spec, _sale, given).specs, <String, dynamic>{p.key: answer}, reason: '${p.type}: $answer');
        }
      }
    });

    test('ONLY THE NAMED TYPE: the same old text under another type that declares the same question is left alone, whichever type it is', () {
      final List<String> others = <String>['bulldozer', 'wheelLoader', ..._pairs.keys];
      for (final p in _allPairs()) {
        final _Decl d = _declOf(p.type);
        for (final String other in others) {
          if (other == p.type) continue;
          final ListingTypeSpec spec = _withQuestion(_t(other), d);
          expect(spec.fields.any((SpecField f) => f.key == p.key && f.options.contains(p.neu)), isTrue, reason: 'CONTROL: $other declares «${p.key}» with the new chip, so only the type can stop the fold');
          expect(_openWith(spec, _sale, <String, dynamic>{p.key: p.old}).specs, <String, dynamic>{p.key: p.old}, reason: '$other holding «${p.old}» of ${p.type}');
        }
      }
    });

    test('ONLY THE NAMED QUESTION: the same old text under another key of the same type, a choice that lists both chips, is left alone', () {
      for (final p in _allPairs()) {
        final ListingTypeSpec base = _asC5b(_declOf(p.type));
        final ListingTypeSpec spec = ListingTypeSpec(
          key: base.key,
          label: base.label,
          group: base.group,
          units: base.units,
          offerTypes: base.offerTypes,
          fields: <SpecField>[
            ...base.fields,
            SpecField(key: 'sisterQuestion', label: 'سؤال آخر', kind: SpecKind.choice, options: <String>[p.old, p.neu, _other]),
          ],
        );
        expect(_openWith(spec, _sale, <String, dynamic>{'sisterQuestion': p.old}).specs, <String, dynamic>{'sisterQuestion': p.old}, reason: '${p.type}: another key');
        expect(_openWith(spec, _sale, <String, dynamic>{'sisterQuestion': p.old, p.key: p.old}).specs, <String, dynamic>{'sisterQuestion': p.old, p.key: p.neu}, reason: '${p.type}: the named key folds beside it');
      }
    });

    test('THE GUARD, per chip: an old chip folds only when the declaration lists ITS new chip (a spec that lists the other one alone folds the other and not this one), and a type that does not declare the question folds nothing', () {
      for (final p in _allPairs()) {
        final _Decl d = _declOf(p.type);
        final Map<String, String> pairs = _pairs[p.type]![p.key]!;
        final ListingTypeSpec without = _asC5b(d, options: <String>[for (final String o in d.options) if (o != p.neu) o]);
        for (final MapEntry<String, String> other in pairs.entries) {
          final String expected = other.value == p.neu ? other.key : other.value;
          expect(_openWith(without, _sale, <String, dynamic>{p.key: other.key}).specs, <String, dynamic>{p.key: expected}, reason: '${p.type}: «${other.key}» with «${p.neu}» undeclared');
        }
        final ListingTypeSpec absent = ListingTypeSpec(
          key: _t(p.type).key,
          label: _t(p.type).label,
          group: _t(p.type).group,
          units: _t(p.type).units,
          offerTypes: _t(p.type).offerTypes,
          fields: <SpecField>[for (final SpecField f in _t(p.type).fields) if (f.key != p.key) f],
        );
        expect(_openWith(absent, _sale, <String, dynamic>{p.key: p.old}).specs, <String, dynamic>{p.key: p.old}, reason: '${p.type}: the question is not declared at all');
      }
    });

    test('A MODE THE TYPE DOES NOT OFFER: a tyre, a curtain wall, a lift and a rebar are not hired, so a row holding a hire opens with NO offer and no fold (as every fold: nothing is folded into a form that cannot draw the question)', () {
      for (final p in _allPairs().where((p) => _soldOnly.contains(p.type))) {
        for (final ListingOfferType stored in <ListingOfferType>[_rent, _wantRent]) {
          final ListingOpening opened = _openWith(_asC5b(_declOf(p.type)), stored, <String, dynamic>{p.key: p.old});
          expect(opened.offer, isNull, reason: '${p.type} / ${stored.name}: CONTROL, the type is not offered in this mode');
          expect(opened.specs, <String, dynamic>{p.key: p.old}, reason: '${p.type} / ${stored.name}');
        }
        expect(_openWith(_asC5b(_declOf(p.type)), _sale, <String, dynamic>{p.key: p.old}).specs, <String, dynamic>{p.key: p.neu}, reason: '${p.type}: CONTROL, the same row held as a sale folds');
      }
    });

    test('the rest of the opening is not touched: the offer, the unit, the quantity, the price, the model and what is held are what they were with no fold', () {
      for (final p in _allPairs()) {
        final _Decl d = _declOf(p.type);
        final ListingTypeSpec live = _asC5b(d);
        // The same type with its new chips NOT declared: the fold cannot fire, so this is the opening "with no fold".
        final Set<String> news = _pairs[p.type]![p.key]!.values.toSet();
        final ListingTypeSpec noFold = _asC5b(d, options: <String>[for (final String o in d.options) if (!news.contains(o)) o]);
        for (final ListingOfferType mode in _modesOf(p.type)) {
          final ListingOpening a = _openWith(live, mode, <String, dynamic>{p.key: p.old}, model: 'P550777');
          final ListingOpening b = _openWith(noFold, mode, <String, dynamic>{p.key: p.old}, model: 'P550777');
          expect(<Object?>[a.specs[p.key], b.specs[p.key]], <Object?>[p.neu, p.old], reason: '${p.type} / ${mode.name}: CONTROL, the fold fired in one and not in the other');
          expect(<Object?>[a.offer, a.period, a.unit, a.quantity, a.minOrder, a.price, a.emptiedTotal, a.model, a.held], <Object?>[b.offer, b.period, b.unit, b.quantity, b.minOrder, b.price, b.emptiedTotal, b.model, b.held], reason: '${p.type} / ${mode.name}');
        }
      }
    });

    test('THE C4 HAMMER FOLD STILL WORKS BESIDE IT: a pneumatic kind opens its drive and keeps its kind; the renamed kind with «بنزين» opens as «مطرقة كبيرة (بريكر)» AND as the «بنزين» drive, in one opened map', () {
      final ListingTypeSpec spec = _asC5b(_declOf('demolitionHammer'));
      for (final ListingOfferType mode in _fourModes) {
        expect(_openWith(spec, mode, <String, dynamic>{'hammerKind': 'هوائية'}).specs, <String, dynamic>{'hammerKind': 'هوائية', 'hammerDrive': 'هوائي (كمبروسر)'}, reason: '${mode.name}: the C4 fold, the kind is not renamed');
        expect(
          _openWith(spec, mode, <String, dynamic>{'hammerKind': 'مطرقة كبيرة (Breaker)', 'powerSource': 'بنزين'}).specs,
          <String, dynamic>{'hammerKind': 'مطرقة كبيرة (بريكر)', 'powerSource': 'بنزين', 'hammerDrive': 'بنزين'},
          reason: '${mode.name}: both folds in one map',
        );
      }
      expect(_openWith(spec, _sale, <String, dynamic>{'hammerKind': 'مطرقة كبيرة (Breaker)'}).specs, <String, dynamic>{'hammerKind': 'مطرقة كبيرة (بريكر)'}, reason: 'the renamed kind alone: no drive is invented');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 4. the order guard
  group('4. THE ORDER GUARD (R43): the first option of a required choice is never retired, in the literal C5b declares and in the whole real catalogue', () {
    test('THE PREDICATE: a required choice or multi-choice whose first option is retired is flagged; an optional one, a required one whose first is live, a required text and an empty list are not', () {
      const List<String> two = <String>['أ', 'ب', 'أخرى'];
      expect(_firstIsRetired(const SpecField(key: 'k', label: 'ل', kind: SpecKind.choice, options: two, required: true, retired: <String>['أ'])), isTrue);
      expect(_firstIsRetired(const SpecField(key: 'k', label: 'ل', kind: SpecKind.multiChoice, options: two, required: true, retired: <String>['أ'])), isTrue);
      expect(_firstIsRetired(const SpecField(key: 'k', label: 'ل', kind: SpecKind.choice, options: two, required: false, retired: <String>['أ'])), isFalse, reason: 'optional: nothing fills it');
      expect(_firstIsRetired(const SpecField(key: 'k', label: 'ل', kind: SpecKind.choice, options: two, required: true, retired: <String>['ب'])), isFalse, reason: 'the second one retired');
      expect(_firstIsRetired(const SpecField(key: 'k', label: 'ل', kind: SpecKind.choice, options: two, required: true)), isFalse);
      expect(_firstIsRetired(const SpecField(key: 'k', label: 'ل', kind: SpecKind.text, required: true, retired: <String>['أ'])), isFalse);
    });

    test('THE LITERAL C5b WILL DECLARE: «أخرى» is last, no option repeats, every retired chip is an option, the old chips are retired and never first, the new chips are options and live, and the retired chips sit just before «أخرى»', () {
      for (final _Decl d in _c5b) {
        final Map<String, String> pairs = _pairs[d.type]![d.key]!;
        expect(d.options.last, _other, reason: '${d.key}: «أخرى» last');
        expect(d.options.toSet().length, d.options.length, reason: '${d.key}: an option twice');
        for (final String r in d.retired) {
          expect(d.options, contains(r), reason: '${d.key}: «$r» is retired and so must stay an option (a stored answer is valid)');
        }
        for (final MapEntry<String, String> p in pairs.entries) {
          expect(d.retired, contains(p.key), reason: '${d.key}: the old chip «${p.key}» is retired');
          expect(d.options.indexOf(p.key), greaterThan(0), reason: '${d.key}: the old chip «${p.key}» is not first');
          expect(d.options, contains(p.value), reason: '${d.key}: the new chip «${p.value}» is an option');
          expect(d.retired, isNot(contains(p.value)), reason: '${d.key}: the new chip «${p.value}» is live');
        }
        final List<String> beforeOther = d.options.sublist(d.options.length - 1 - d.retired.length, d.options.length - 1);
        expect(beforeOther.toSet(), d.retired.toSet(), reason: '${d.key}: the retired chips sit just before «أخرى», after every live chip, so the drawn order of the live ones is the one before the rename');
        expect(_firstIsRetired(SpecField(key: d.key, label: 'ل', kind: SpecKind.choice, options: d.options, required: true, retired: d.retired)), isFalse, reason: '${d.key}: the first option is live');
        expect(d.retired.contains(d.options.first), isFalse, reason: '${d.key}: the first option is live (written out)');
      }
    });

    test('THE REAL CATALOGUE: no required choice has a retired first option, in any shared block, any type\'s declaration, `fieldsFor` or `askedFor` of any type under any mode (the harness fills `options.first`)', () {
      final List<({String where, SpecField f})> all = _everyQuestion();
      final List<String> offenders = <String>[for (final q in all) if (_firstIsRetired(q.f)) q.where];
      expect(offenders, isEmpty);
      // CONTROL: the walk reached what it claims to (a walk of nothing is green too): the seven required choices whose chips C5b and B16 renamed, asked in a sale, and a lower bound on the required choices met.
      for (final String key in <String>['excavatorClass', 'craneKind', 'systemType', 'hammerKind', 'tyreKind', 'facadeSystem', 'rebarGrade']) {
        final Iterable<({String where, SpecField f})> met = all.where((q) => q.where.startsWith('askedFor') && q.where.endsWith('/ sale / $key'));
        expect(met.length, 1, reason: key);
        expect(met.single.f.required && met.single.f.kind == SpecKind.choice, isTrue, reason: '$key is a required choice');
      }
      final int requiredChoices = all.where((q) => q.f.required && q.f.kind == SpecKind.choice).length;
      // ignore: avoid_print
      print('C5f order guard: ${all.length} questions walked, $requiredChoices required choices, ${offenders.length} with a retired first option');
      expect(requiredChoices, greaterThan(400));
    });
  });
}
