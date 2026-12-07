// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C1, «NEVER ASKED»: the questions a type declares and the form does not ask it (`kNeverAskedOfType`, and the piecesPerUnit rule of the four bag types), and the old answers that FOLD on open where their meaning is exact.
//
// WHAT IS PINNED HERE. (1) THE TABLE, written out below as a LITERAL and asserted equal to the one the form reads: a row deleted, added, or given another mode is a red test, which no test that reads a hint from the catalogue could be (a hint
// is read from a DECLARATION, and the declarations are all kept). (2) PER ROW AND PER MODE: `askedFor` omits the key where the row says so, `fieldsFor` keeps it (the catalogue, the seed and the page of an old row read it), and `specsToSend` drops an
// answer to it. (3) WHAT KEEPS ASKING: the types next to each row that do have the thing (an excavator has a bucket, an engine part is tested on a machine, a tower crane has a cab, a hire of a tower crane is installed). (4) THE WALK:
// every (type, mode, question) the form asks is 6665, from 6748 before C1: the 101 of the table (75 of C1, the 4 of a tower crane's «صالحة للاستخدام الداخلي», C2, the 18 «رقم القطعة» of the eight spare-part types, C3, and the 4 «مصدر الطاقة» of a demolition hammer, C4), the 8 of the bag types' pieces, less the 26 questions C4 adds
// (a generator set's year in four modes and its hours in two, the hammer's «طريقة التشغيل» in four, a crusher's kind and output and a batch plant's output and mobility, each in four). (5) THE FOLDS on open, as plain functions asserting the WHOLE opened map, and through the form (an edit and a
// draft): a rebar's «القطر» in millimetres is its chip, its grade is its grade chip, a bag type's pieces under a pallet are its bags. (6) THE FORM DRAWN: step 2 and step 3 of the types the batch touches, each absence beside a control that is found.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingMode _b = ListingMode.wantedBuy;
const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// THE TABLE, type -> question -> the modes it is never asked in (`null`: every mode the type is offered in). Written out by hand; never read from `kNeverAskedOfType`.
const Map<String, Map<String, Set<ListingMode>?>> _table = <String, Map<String, Set<ListingMode>?>>{
  'rebar': <String, Set<ListingMode>?>{'gradeText': null, 'diameterMm': null, 'thicknessMm': null},
  'wireMesh': <String, Set<ListingMode>?>{'thicknessMm': null},
  'solarSystem': <String, Set<ListingMode>?>{'powerSource': null},
  'bulldozer': <String, Set<ListingMode>?>{'bucketCapacityM3': null},
  'grader': <String, Set<ListingMode>?>{'bucketCapacityM3': null},
  'roller': <String, Set<ListingMode>?>{'bucketCapacityM3': null, 'attachmentsIncluded': null},
  'crusherScreen': <String, Set<ListingMode>?>{'bucketCapacityM3': null, 'attachmentsIncluded': null, 'cabinAc': null},
  // C3: the eight spare-part types are not asked «رقم القطعة» (step 5's «الموديل أو رقم القطعة» takes it); the three of them that are not tested on a machine lose «مفحوصة وتعمل» too.
  'equipmentAttachment': <String, Set<ListingMode>?>{'partNumber': null},
  'engineParts': <String, Set<ListingMode>?>{'partNumber': null},
  'hydraulicParts': <String, Set<ListingMode>?>{'partNumber': null},
  'electricalParts': <String, Set<ListingMode>?>{'partNumber': null},
  'transmissionParts': <String, Set<ListingMode>?>{'partNumber': null},
  'filtersOils': <String, Set<ListingMode>?>{'testedWorking': null, 'partNumber': null},
  'tyresWheels': <String, Set<ListingMode>?>{'testedWorking': null, 'partNumber': null},
  'undercarriage': <String, Set<ListingMode>?>{'testedWorking': null, 'partNumber': null},
  'concreteBlock': <String, Set<ListingMode>?>{'dimensions': null},
  'interlockPavers': <String, Set<ListingMode>?>{'solidHollow': null, 'insulated': null},
  'towerCrane': <String, Set<ListingMode>?>{'outriggers': null, 'reachMeters': null, 'indoorUse': null, 'erectionIncluded': <ListingMode>{ListingMode.wantedBuy}},
  'hoistWinch': <String, Set<ListingMode>?>{'outriggers': null, 'cabinAc': null},
  'scissorLift': <String, Set<ListingMode>?>{'cabinAc': null},
  'manLift': <String, Set<ListingMode>?>{'cabinAc': null},
  // C4: a demolition hammer is asked «طريقة التشغيل» (`hammerDrive`), not «مصدر الطاقة».
  'demolitionHammer': <String, Set<ListingMode>?>{'powerSource': null},
};

/// The four types that count a pallet in bags («عدد الأكياس في الطبلية»), and so are not asked «عدد القطع» as well.
const List<String> _bagTypes = <String>['cement', 'mortarPlaster', 'gypsumPowder', 'tileAdhesiveGrout'];

ListingTypeSpec _t(String key) => kListingTypes[key]!;

Set<String> _keys(ListingTypeSpec spec, ListingOfferType offer) => <String>{for (final SpecField f in askedFor(spec, offer)) f.key};

/// The unit a sale is sent with (a hire has none).
String _unitFor(ListingTypeSpec spec, ListingOfferType offer) => listingModeOf(offer).isTimed ? '' : spec.units.first;

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

/// The text a number question holds: its `TextField`'s, under the key of its frame (`textOf` of the harness reads a `TextFormField`, which a number question is not).
String _numberIn(WidgetTester tester, String key) => tester.widget<TextField>(find.descendant(of: find.byKey(ValueKey<String>(key), skipOffstage: false), matching: find.byType(TextField), skipOffstage: false)).controller!.text;

/// The form opened over a DIFFERENT draft after another one was open in the same test: the old page is taken off the screen first (a page of the same kind put in its place would keep its state and its first draft).
Future<void> _another(WidgetTester tester, Map<String, dynamic> draft, {int openOnStep = 1}) async {
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pump();
  await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: openOnStep);
}

ListingOpening _open(String type, ListingOfferType stored, Map<String, dynamic> specs, {String unit = ''}) => openListingInForm(
      spec: _t(type), stored: stored, storedPriceUnit: ListingPriceUnit.perUnit, unit: unit, quantity: '10', minOrder: '', price: '100', specs: specs, model: '');

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ the table
  group('THE TABLE: the form reads the rows written out here, and nothing else', () {
    test('kNeverAskedOfType equals the literal: 22 types, 35 (type, question) rows, and a tower crane\'s erectionIncluded only in a wish to buy', () {
      expect(kNeverAskedOfType, _table);
      expect(_table.length, 22);
      expect(<int>[for (final Map<String, Set<ListingMode>?> row in _table.values) row.length].reduce((int a, int b) => a + b), 35);
      expect(_table['towerCrane']!['erectionIncluded'], <ListingMode>{_b});
    });

    test('every row names a question the type declares itself, optional (a required one hidden would let a listing through the form that the server refuses), and each type is a type of the catalogue', () {
      for (final MapEntry<String, Map<String, Set<ListingMode>?>> type in _table.entries) {
        expect(kListingTypes, contains(type.key));
        for (final String key in type.value.keys) {
          final Iterable<SpecField> declared = _t(type.key).fields.where((SpecField f) => f.key == key);
          expect(declared, isNotEmpty, reason: '${type.key} / $key is declared by the type');
          expect(declared.every((SpecField f) => !f.required), isTrue, reason: '${type.key} / $key is optional');
        }
      }
    });

    test('PER ROW AND PER MODE: askedFor omits the key where the row says so and asks it elsewhere; fieldsFor keeps it everywhere; specsToSend drops an answer to it where it is not asked and sends it where it is', () {
      int omitted = 0, kept = 0;
      for (final MapEntry<String, Map<String, Set<ListingMode>?>> type in _table.entries) {
        final ListingTypeSpec spec = _t(type.key);
        for (final MapEntry<String, Set<ListingMode>?> row in type.value.entries) {
          for (final ListingOfferType offer in spec.offerTypes) {
            final ListingMode mode = listingModeOf(offer);
            final bool never = row.value == null || row.value!.contains(mode);
            final String where = '${type.key} / ${offer.name} / ${row.key}';
            expect(<String>{for (final SpecField f in fieldsFor(spec, offer)) f.key}, contains(row.key), reason: '$where: the catalogue keeps the declaration');
            expect(_keys(spec, offer).contains(row.key), !never, reason: where);
            final Map<String, dynamic> sent = specsToSend(spec, offer, _unitFor(spec, offer), <String, dynamic>{row.key: true, 'paymentTerms': 'x'});
            expect(sent.containsKey(row.key), !never, reason: '$where: what is sent is what is asked');
            if (never) {
              omitted++;
            } else {
              kept++;
            }
          }
        }
      }
      // 101 (type, mode, question) pairs are omitted: C1's 75, C2's 4 (the 4 modes of a tower crane's «صالحة للاستخدام الداخلي»), C3's 18 («رقم القطعة»: an attachment in its 4 modes, the seven other part types in a sale and a wish to buy) and C4's 4 (a demolition hammer's «مصدر الطاقة» in its 4 modes);
      // the only pairs the rows keep are a tower crane's erectionIncluded in a sale, a hire and a wish to hire.
      expect(omitted, 101);
      expect(kept, 3);
    });

    test('A WISH TO HIRE A TOWER CRANE KEEPS «التركيب والفك مشمول» (it is installed on the site), and so does a sale and a hire; a wish to BUY does not (its «نطاق الطلب» says «توريد وتركيب»)', () {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _rent, _wantRent]) {
        expect(_keys(_t('towerCrane'), offer), contains('erectionIncluded'), reason: offer.name);
      }
      expect(_keys(_t('towerCrane'), _buy), isNot(contains('erectionIncluded')));
      // CONTROL: the other question of the wish that says it, «نطاق الطلب», is asked of a wish to buy.
      expect(_keys(_t('towerCrane'), _buy), contains('requestScope'));
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ what keeps asking
  group('WHAT KEEPS ASKING: the types next to each row that have the thing', () {
    // question -> the types that are asked it in EVERY mode they are offered in, written out.
    const Map<String, List<String>> keeps = <String, List<String>>{
      'bucketCapacityM3': <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer'],
      'attachmentsIncluded': <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer', 'bulldozer', 'grader'],
      'cabinAc': <String>['excavator', 'wheelLoader', 'backhoeLoader', 'skidSteer', 'bulldozer', 'grader', 'roller', 'towerCrane', 'forklift', 'telehandler', 'mobileCrane'],
      'testedWorking': <String>['equipmentAttachment', 'engineParts', 'hydraulicParts', 'electricalParts', 'transmissionParts'],
      'outriggers': <String>['mobileCrane', 'forklift', 'telehandler', 'scissorLift', 'manLift'],
      'indoorUse': <String>['mobileCrane', 'forklift', 'telehandler', 'scissorLift', 'manLift', 'hoistWinch'],
      'reachMeters': <String>['mobileCrane', 'forklift', 'telehandler', 'scissorLift', 'manLift', 'hoistWinch', 'gantryCrane'],
      'dimensions': <String>['redBrick', 'precastConcrete', 'interlockPavers', 'ceramicPorcelain'],
      'solidHollow': <String>['concreteBlock', 'redBrick', 'precastConcrete'],
      'insulated': <String>['concreteBlock', 'redBrick', 'precastConcrete'],
      'thicknessMm': <String>['interlockPavers', 'timberFormwork', 'waterproofing'],
      'gradeText': <String>['wireMesh'],
      'diameterMm': <String>['wireMesh'],
      'powerSource': <String>['generatorSet', 'waterPump', 'powerTool'],
      'blockSize': <String>['concreteBlock'],
      'rebarGrade': <String>['rebar'],
      'rebarDiameter': <String>['rebar'],
    };

    test('each is asked in every mode the type is offered in', () {
      for (final MapEntry<String, List<String>> e in keeps.entries) {
        for (final String type in e.value) {
          for (final ListingOfferType offer in _t(type).offerTypes) {
            expect(_keys(_t(type), offer), contains(e.key), reason: '$type / ${offer.name} / ${e.key}');
          }
        }
      }
    });

    test('a tower crane keeps its cab («كابينة مكيفة») and its jib and mast; the types that lose one are the table\'s and no other', () {
      for (final ListingOfferType offer in _t('towerCrane').offerTypes) {
        expect(_keys(_t('towerCrane'), offer), containsAll(<String>['cabinAc', 'jibLengthM', 'freeStandingHeightM', 'capacityTons', 'driveType']), reason: offer.name);
      }
    });

    test('«عدد القطع» (piecesPerUnit) is still asked of every non-equipment type but the four bag types, in a sale and a wish to buy: 94 of the 98; «عدد الأكياس في الطبلية» and «وزن العبوة» are still asked of the four', () {
      expect(<String>{for (final ListingTypeSpec spec in kListingTypes.values) if (spec.fields.any((SpecField f) => f.key == 'palletCount')) spec.key}, _bagTypes.toSet(), reason: 'the rule is keyed on the declaration of palletCount, held by these four');
      int asked = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
        if (spec.group.family == ListingFamily.equipment) continue;
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          if (!spec.offerTypes.contains(offer)) continue;
          final Set<String> keys = _keys(spec, offer);
          expect(keys.contains('piecesPerUnit'), !_bagTypes.contains(spec.key), reason: '${spec.key} / ${offer.name}');
          expect(keys, contains('packageWeight'), reason: '${spec.key} / ${offer.name}: CONTROL, the question beside it in the same loop is asked');
          if (keys.contains('piecesPerUnit')) asked++;
        }
      }
      expect(asked, 188, reason: '94 types in a sale and 94 in a wish to buy');
      for (final String type in _bagTypes) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          expect(_keys(_t(type), offer), containsAll(<String>['palletCount', 'packageWeight']), reason: '$type / ${offer.name}');
        }
      }
      for (final String type in <String>['doorWood', 'powerTool', 'paint', 'ceramicPorcelain', 'otherBinders', 'interlockPavers']) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          expect(_keys(_t(type), offer), contains('piecesPerUnit'), reason: '$type / ${offer.name}');
        }
      }
    });

    test('THE WALK: every (type, mode, question) the form asks is 6665 pairs, 6748 before C1 less the 101 of the table and the 8 of the bag types\' pieces, plus the 26 C4 adds (the floor of goods_hints_materials_test.dart is below it)', () {
      int pairs = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
        for (final ListingOfferType offer in spec.offerTypes) {
          pairs += askedFor(spec, offer).length;
        }
      }
      // ignore: avoid_print
      print('WALK pairs after C4: $pairs (6748 before C1, 6665 after C1, 6661 after C2, 6643 after C3, 6665 after C4)');
      expect(pairs, greaterThan(6600));
      expect(pairs, 6665);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ folds, as functions
  group('THE FOLDS on open, as plain functions: the WHOLE opened map, the one key added and nothing else', () {
    test('REBAR «القطر»: 16 and 16.0 are the chip «16 مم» (the source stays), in a sale and in a wish to buy; 16.5 and a size with no chip are none, and a text is none', () {
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': '16 مم'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16.0}).specs, <String, dynamic>{'diameterMm': 16.0, 'rebarDiameter': '16 مم'});
      expect(_open('rebar', _buy, <String, dynamic>{'diameterMm': 16}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': '16 مم'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 8}).specs, <String, dynamic>{'diameterMm': 8, 'rebarDiameter': '8 مم'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 40.0}).specs, <String, dynamic>{'diameterMm': 40.0, 'rebarDiameter': '40 مم'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16.5}).specs, <String, dynamic>{'diameterMm': 16.5}, reason: 'a half is not 16');
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 17}).specs, <String, dynamic>{'diameterMm': 17}, reason: 'no chip says 17: never «أخرى»');
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 0}).specs, <String, dynamic>{'diameterMm': 0});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': '16'}).specs, <String, dynamic>{'diameterMm': '16'}, reason: 'a text is not a number');
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': double.infinity}).specs, <String, dynamic>{'diameterMm': double.infinity});
    });

    test('REBAR «القطر»: an «أخرى» already stored, a chip already stored, a blank, and an answer given are left as they are', () {
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': 'أخرى'}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': 'أخرى'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': 'أخرى: 13'}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': 'أخرى: 13'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': '20 مم'}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': '20 مم'});
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': ''}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': '16 مم'}, reason: 'a blank answer is none');
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': null}).specs, <String, dynamic>{'diameterMm': 16, 'rebarDiameter': '16 مم'}, reason: 'a null answer is none');
    });

    // The grade text is copied as the option it is (a retired «Grade …» too), and the rename that runs after it (goods B16, goods_renamed_chips_test.dart) opens a retired one as its «درجة …»: the opening holds the new chip.
    test('REBAR «درجة الحديد»: the grade text, trimmed, is the chip when it is exactly one of the options but «أخرى» (an old «Grade …» opens as its «درجة …», B16); a near miss, another case, «أخرى», a blank and an answer given are none', () {
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'Grade 60 (ASTM A615)'}).specs, <String, dynamic>{'gradeText': 'Grade 60 (ASTM A615)', 'rebarGrade': 'درجة 60 (ASTM A615)'});
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': '  Grade 75 '}).specs, <String, dynamic>{'gradeText': '  Grade 75 ', 'rebarGrade': 'درجة 75'});
      expect(_open('rebar', _buy, <String, dynamic>{'gradeText': 'B500B'}).specs, <String, dynamic>{'gradeText': 'B500B', 'rebarGrade': 'B500B'});
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'مقاوم للزلازل (Grade 60S)'}).specs, <String, dynamic>{'gradeText': 'مقاوم للزلازل (Grade 60S)', 'rebarGrade': 'مقاوم للزلازل (درجة 60S)'});
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'درجة 40'}).specs, <String, dynamic>{'gradeText': 'درجة 40', 'rebarGrade': 'درجة 40'}, reason: 'the new chip, written');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'Grade 60'}).specs, <String, dynamic>{'gradeText': 'Grade 60'}, reason: 'a near miss');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'درجة 60'}).specs, <String, dynamic>{'gradeText': 'درجة 60'}, reason: 'a near miss of the new chip');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'grade 40'}).specs, <String, dynamic>{'gradeText': 'grade 40'}, reason: 'another case');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'أخرى'}).specs, <String, dynamic>{'gradeText': 'أخرى'}, reason: 'never «أخرى»');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': '   '}).specs, <String, dynamic>{'gradeText': '   '});
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'Grade 40', 'rebarGrade': 'Grade 60 (ASTM A615)'}).specs, <String, dynamic>{'gradeText': 'Grade 40', 'rebarGrade': 'درجة 60 (ASTM A615)'}, reason: 'the answer given wins (and opens as its new chip)');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 'Grade 40', 'rebarGrade': 'B500B'}).specs, <String, dynamic>{'gradeText': 'Grade 40', 'rebarGrade': 'B500B'}, reason: 'the answer given wins');
      expect(_open('rebar', _sale, <String, dynamic>{'gradeText': 40}).specs, <String, dynamic>{'gradeText': 40}, reason: 'a number is not a grade text');
    });

    test('REBAR, both at once, and ONLY a rebar: a wire mesh holding the same two keys is opened as it was, and a rebar a hire does not offer opens with no offer and no fold', () {
      expect(_open('rebar', _sale, <String, dynamic>{'diameterMm': 12, 'gradeText': 'Grade 40', 'thicknessMm': 3, 'coating': 'أسود'}).specs, <String, dynamic>{'diameterMm': 12, 'gradeText': 'Grade 40', 'thicknessMm': 3, 'coating': 'أسود', 'rebarDiameter': '12 مم', 'rebarGrade': 'درجة 40'});
      expect(_open('wireMesh', _sale, <String, dynamic>{'diameterMm': 16, 'gradeText': 'Grade 40'}).specs, <String, dynamic>{'diameterMm': 16, 'gradeText': 'Grade 40'});
      expect(_open('weldingConsumables', _sale, <String, dynamic>{'diameterMm': 16, 'gradeText': 'Grade 40'}).specs, <String, dynamic>{'diameterMm': 16, 'gradeText': 'Grade 40'});
      final ListingOpening hire = _open('rebar', ListingOfferType.dailyRent, <String, dynamic>{'diameterMm': 16});
      expect(hire.offer, isNull, reason: 'a rebar is not hired');
      expect(hire.specs, <String, dynamic>{'diameterMm': 16});
    });

    test('A BAG TYPE\'S «عدد القطع» is its pallet\'s bags: under «طبلية» it is «عدد الأكياس في الطبلية» when it is a whole number from 1 to 500 and the bags have no answer, in all four bag types, in a sale and a wish to buy', () {
      for (final String type in _bagTypes) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          expect(_open(type, offer, <String, dynamic>{'piecesPerUnit': 40}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 40, 'palletCount': 40}, reason: '$type / ${offer.name}');
        }
      }
      final ListingOpening whole = _open('cement', _sale, <String, dynamic>{'piecesPerUnit': 40.0}, unit: 'طبلية');
      expect(whole.specs, <String, dynamic>{'piecesPerUnit': 40.0, 'palletCount': 40});
      expect(whole.specs['palletCount'], isA<int>(), reason: 'the bags are counted in whole numbers');
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 1}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 1, 'palletCount': 1}, reason: 'the first of the range');
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 500}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 500, 'palletCount': 500}, reason: 'the last of the range');
    });

    test('A BAG TYPE\'S «عدد القطع» is not folded: under a bag, a ton, a carton or no unit; out of range, not whole, not a number; into an answer given; and under a type that does not count bags', () {
      for (final String unit in <String>['كيس', 'طن', '', 'كرتون', 'متر']) {
        expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 40}, unit: unit).specs, <String, dynamic>{'piecesPerUnit': 40}, reason: 'unit «$unit»');
      }
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 0}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 0});
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 501}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 501}, reason: 'a pallet of 501 bags is past the range');
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 40.5}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 40.5});
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': '40'}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': '40'});
      expect(_open('cement', _sale, <String, dynamic>{'piecesPerUnit': 40, 'palletCount': 30}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 40, 'palletCount': 30}, reason: 'the answer given wins');
      expect(_open('cement', _sale, <String, dynamic>{'palletCount': 30}, unit: 'طبلية').specs, <String, dynamic>{'palletCount': 30});
      expect(_open('powerTool', _sale, <String, dynamic>{'piecesPerUnit': 12}, unit: 'طقم').specs, <String, dynamic>{'piecesPerUnit': 12});
      expect(_open('interlockPavers', _sale, <String, dynamic>{'piecesPerUnit': 40}, unit: 'طبلية').specs, <String, dynamic>{'piecesPerUnit': 40}, reason: 'a pallet of pavers counts pieces, which are still asked');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ folds, through the form
  group('THE FOLDS through the form: an edit and a draft open with the chip picked, and the save sends the asked question and not the old one', () {
    Map<String, dynamic> rebarSpecs() => <String, dynamic>{...filledSpecs(_t('rebar'), _sale)..remove('rebarDiameter'), 'diameterMm': 16, 'gradeText': 'Grade 75', 'thicknessMm': 3};

    testWidgets('THE EDIT of a rebar: «16 مم» is picked, and what is sent holds rebarDiameter and neither diameterMm, gradeText nor thicknessMm', (WidgetTester tester) async {
      final Listing old = savedListing(type: 'rebar', offer: _sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 10, price: 3000, specs: <String, dynamic>{...rebarSpecs()..remove('rebarGrade'), 'rebarForm': 'أسياخ 12 م'});
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      expect(_picked(tester, scopeOf('rebar', _sale, 'rebarDiameter'), '16 مم'), isTrue, reason: 'the old number is the chip');
      expect(_picked(tester, scopeOf('rebar', _sale, 'rebarDiameter'), '8 مم'), isFalse);
      expect(_picked(tester, scopeOf('rebar', _sale, 'rebarGrade'), 'درجة 75'), isTrue, reason: 'the old grade text is the chip, as its new name (B16)');
      expect(inside(scopeOf('rebar', _sale, 'rebarGrade'), find.widgetWithText(ChoiceChip, 'Grade 75')), findsNothing, reason: 'the old chip is not drawn');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(specs['rebarDiameter'], '16 مم');
      expect(specs['rebarGrade'], 'درجة 75');
      for (final String old in <String>['diameterMm', 'gradeText', 'thicknessMm']) {
        expect(specs, isNot(contains(old)), reason: '$old is not asked, so it is not sent (F4)');
      }
    });

    testWidgets('THE DRAFT of a rebar wish to buy: the same two chips are picked, and the two old keys are not sent', (WidgetTester tester) async {
      final Map<String, dynamic> draft = stepTwoDraft('rebar', _buy, extra: <String, dynamic>{'unit': 'طن', 'quantity': '5'});
      draft['specs'] = <String, dynamic>{...filledSpecs(_t('rebar'), _buy)..remove('rebarDiameter')..remove('rebarGrade'), 'diameterMm': 25.0, 'gradeText': 'B500B'};
      final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      expect(_picked(tester, scopeOf('rebar', _buy, 'rebarDiameter'), '25 مم'), isTrue);
      expect(_picked(tester, scopeOf('rebar', _buy, 'rebarGrade'), 'B500B'), isTrue);
      await nextStep(tester, 3);
      await sendForm(tester);
      final Map<String, dynamic> specs = sentOne(api).specs;
      expect(<Object?>[specs['rebarDiameter'], specs['rebarGrade']], <Object?>['25 مم', 'B500B']);
      expect(specs, isNot(contains('diameterMm')));
      expect(specs, isNot(contains('gradeText')));
    });

    testWidgets('A NEAR MISS IS NOT FOLDED: an edit holding 16.5 and «Grade 60» opens with no chip picked, and the form asks the seller (CONTROL: the chips are drawn)', (WidgetTester tester) async {
      final Listing old = savedListing(type: 'rebar', offer: _sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 10, price: 3000, specs: <String, dynamic>{...filledSpecs(_t('rebar'), _sale)..remove('rebarDiameter')..remove('rebarGrade'), 'diameterMm': 16.5, 'gradeText': 'Grade 60'});
      await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      final Finder diameter = scopeOf('rebar', _sale, 'rebarDiameter'), grade = scopeOf('rebar', _sale, 'rebarGrade');
      expect(inside(diameter, find.widgetWithText(ChoiceChip, '16 مم')), findsOneWidget, reason: 'CONTROL: the chip exists, so «not picked» is a real answer');
      for (final String word in <String>['8 مم', '16 مم', '40 مم', 'أخرى']) {
        expect(_picked(tester, diameter, word), isFalse, reason: word);
      }
      expect(inside(grade, find.widgetWithText(ChoiceChip, 'درجة 60 (ASTM A615)')), findsOneWidget, reason: 'CONTROL: the grade chips are drawn');
      for (final String word in <String>['درجة 40', 'درجة 60 (ASTM A615)', 'B500B', 'أخرى']) {
        expect(_picked(tester, grade, word), isFalse, reason: word);
      }
    });

    testWidgets('THE EDIT of a cement by the pallet: «عدد الأكياس في الطبلية الواحدة» opens with 40, and what is sent holds palletCount 40 and no piecesPerUnit', (WidgetTester tester) async {
      final Listing old = savedListing(type: 'cement', offer: _sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طبلية', quantity: 5, price: 900, specs: <String, dynamic>{...filledSpecs(_t('cement'), _sale), 'piecesPerUnit': 40});
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(_numberIn(tester, 'cement|sale|3|palletCount|طبلية'), '40');
      expect(scopeOf('cement', _sale, '3|piecesPerUnit|طبلية'), findsNothing);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(specs['palletCount'], 40);
      expect(specs, isNot(contains('piecesPerUnit')), reason: 'not asked, so not sent (F4)');
    });

    testWidgets('THE DRAFT of a cement by the pallet opens with the bags 40 as well; by the BAG nothing is folded and the pieces are dropped, not carried', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', _sale, specs: <String, dynamic>{'piecesPerUnit': 40}, extra: <String, dynamic>{'unit': 'طبلية', 'quantity': '5'}), screen: kTallStep, openOnStep: 2);
      expect(_numberIn(tester, 'cement|sale|3|palletCount|طبلية'), '40');
      await _another(tester, stepTwoDraft('cement', _sale, specs: <String, dynamic>{'piecesPerUnit': 40}, extra: <String, dynamic>{'unit': 'كيس', 'quantity': '5'}), openOnStep: 2);
      expect(find.text('وزن الكيس الواحد'), findsOneWidget, reason: 'CONTROL: step 3 by the bag is drawn');
      expect(find.byKey(const ValueKey<String>('cement|sale|3|palletCount|كيس'), skipOffstage: false), findsNothing);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the form drawn
  group('THE FORM DRAWN: step 2 and step 3 of the types the batch touches, each absence beside a control that is found', () {
    Finder labelIn(String type, ListingOfferType offer, String key, String label) => inside(scopeOf(type, offer, key), find.text(label));

    for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
      testWidgets('a rebar ${offer.name}: ONE «القطر» (the chips), and neither «الدرجة أو الرتبة» nor «السماكة»; CONTROL: «درجة الحديد», «الشكل» and «المعالجة السطحية» are drawn', (WidgetTester tester) async {
        await openStepTwo(tester, stepTwoDraft('rebar', offer));
        expect(stepTwoTitle, findsOneWidget);
        expect(find.text('القطر', skipOffstage: false), findsOneWidget, reason: 'the number and the chips were two questions of one name');
        expect(labelIn('rebar', offer, 'rebarDiameter', 'القطر'), findsOneWidget);
        expect(scopeOf('rebar', offer, 'diameterMm'), findsNothing);
        expect(find.text('الدرجة أو الرتبة', skipOffstage: false), findsNothing);
        expect(scopeOf('rebar', offer, 'gradeText'), findsNothing);
        expect(find.text('السماكة', skipOffstage: false), findsNothing);
        expect(scopeOf('rebar', offer, 'thicknessMm'), findsNothing);
        for (final String key in <String>['rebarGrade', 'rebarForm', 'coating']) {
          expect(scopeOf('rebar', offer, key), findsOneWidget, reason: key);
        }
      });
    }

    testWidgets('CONTROL of the rebar: a sale of wire mesh is still asked «الدرجة أو الرتبة» and «القطر» (the number), and not «السماكة»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('wireMesh', _sale));
      expect(scopeOf('wireMesh', _sale, 'gradeText'), findsOneWidget);
      expect(scopeOf('wireMesh', _sale, 'diameterMm'), findsOneWidget);
      expect(scopeOf('wireMesh', _sale, 'thicknessMm'), findsNothing);
    });

    testWidgets('a sale of a bulldozer has no bucket: no «سعة البكت»; CONTROL: its engine and its weight are drawn, and a wheel loader draws the bucket', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('bulldozer', _sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(find.text('سعة البكت', skipOffstage: false), findsNothing);
      expect(scopeOf('bulldozer', _sale, 'bucketCapacityM3'), findsNothing);
      for (final String key in <String>['enginePowerHp', 'operatingWeightTon', 'cabinAc', 'attachmentsIncluded']) {
        expect(scopeOf('bulldozer', _sale, key), findsOneWidget, reason: key);
      }
      await _another(tester, stepTwoDraft('wheelLoader', _sale));
      expect(scopeOf('wheelLoader', _sale, 'bucketCapacityM3'), findsOneWidget);
      expect(find.text('سعة البكت', skipOffstage: false), findsOneWidget);
    });

    testWidgets('a hire of a crusher plant has no bucket, no attachments and no cab; CONTROL: its kind (C4, first), its engine, its weight, its drive and its output (C4, last) are drawn, and a hire of an excavator draws all three', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('crusherScreen', _rent));
      expect(stepTwoTitle, findsOneWidget);
      for (final String key in <String>['bucketCapacityM3', 'attachmentsIncluded', 'cabinAc']) {
        expect(scopeOf('crusherScreen', _rent, key), findsNothing, reason: key);
      }
      for (final String label in <String>['سعة البكت', 'الملحقات المرفقة', 'كابينة مكيفة']) {
        expect(find.text(label, skipOffstage: false), findsNothing, reason: label);
      }
      for (final String key in <String>['crusherKind', 'enginePowerHp', 'operatingWeightTon', 'driveType', 'plantOutputTph']) {
        expect(scopeOf('crusherScreen', _rent, key), findsOneWidget, reason: key);
      }
      expect(find.text('النوع', skipOffstage: false), findsOneWidget, reason: 'the crusher\'s kind, C4');
      expect(find.text('الإنتاجية', skipOffstage: false), findsOneWidget, reason: 'the crusher\'s output, C4');
      await _another(tester, stepTwoDraft('excavator', _rent));
      for (final String label in <String>['سعة البكت', 'الملحقات المرفقة', 'كابينة مكيفة']) {
        expect(find.text(label, skipOffstage: false), findsOneWidget, reason: label);
      }
    });

    testWidgets('a wish to BUY a tower crane is not asked «التركيب والفك مشمول» («نطاق الطلب» says it); a wish to HIRE one is, and so is a sale; CONTROL: «نطاق الطلب» is drawn in the first', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('towerCrane', _buy));
      expect(stepTwoTitle, findsOneWidget);
      expect(scopeOf('towerCrane', _buy, 'requestScope'), findsOneWidget);
      expect(scopeOf('towerCrane', _buy, 'erectionIncluded'), findsNothing);
      expect(find.text('التركيب والفك مشمول', skipOffstage: false), findsNothing);
      for (final String key in <String>['outriggers', 'reachMeters', 'indoorUse']) {
        expect(scopeOf('towerCrane', _buy, key), findsNothing, reason: key);
      }
      expect(scopeOf('towerCrane', _buy, 'cabinAc'), findsOneWidget, reason: 'a tower crane has a cab');
      await _another(tester, stepTwoDraft('towerCrane', _wantRent));
      expect(scopeOf('towerCrane', _wantRent, 'erectionIncluded'), findsOneWidget);
      expect(find.text('التركيب والفك مشمول', skipOffstage: false), findsOneWidget);
      expect(scopeOf('towerCrane', _wantRent, 'indoorUse'), findsNothing, reason: 'a wish to hire is not asked it either');
      await _another(tester, stepTwoDraft('towerCrane', _sale));
      expect(scopeOf('towerCrane', _sale, 'erectionIncluded'), findsOneWidget);
      expect(scopeOf('towerCrane', _sale, 'indoorUse'), findsNothing);
      expect(find.text('صالحة للاستخدام الداخلي', skipOffstage: false), findsNothing);
      await _another(tester, stepTwoDraft('towerCrane', _rent));
      expect(scopeOf('towerCrane', _rent, 'cabinAc'), findsOneWidget, reason: 'CONTROL: a hire of a tower crane is asked its cab');
      expect(scopeOf('towerCrane', _rent, 'indoorUse'), findsNothing);
    });

    testWidgets('a sale of concrete blocks asks «المقاس» once: the wall it builds; CONTROL: a red brick asks the piece\'s, and the block still asks its kind, its strength and its solid or hollow', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('concreteBlock', _sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(find.text('المقاس', skipOffstage: false), findsOneWidget);
      expect(labelIn('concreteBlock', _sale, 'blockSize', 'المقاس'), findsOneWidget);
      expect(scopeOf('concreteBlock', _sale, 'dimensions'), findsNothing);
      for (final String key in <String>['blockKind', 'compressiveStrength', 'solidHollow', 'insulated']) {
        expect(scopeOf('concreteBlock', _sale, key), findsOneWidget, reason: key);
      }
      await _another(tester, stepTwoDraft('redBrick', _sale));
      expect(labelIn('redBrick', _sale, 'dimensions', 'المقاس'), findsOneWidget);
    });

    testWidgets('interlock pavers are not asked «مصمت / مفرغ» nor «عازل»; CONTROL: they are asked their size and their thickness, and a concrete block draws both', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('interlockPavers', _sale));
      expect(stepTwoTitle, findsOneWidget);
      for (final String key in <String>['solidHollow', 'insulated']) {
        expect(scopeOf('interlockPavers', _sale, key), findsNothing, reason: key);
      }
      for (final String key in <String>['dimensions', 'thicknessMm']) {
        expect(scopeOf('interlockPavers', _sale, key), findsOneWidget, reason: key);
      }
      await _another(tester, stepTwoDraft('concreteBlock', _sale));
      for (final String key in <String>['solidHollow', 'insulated']) {
        expect(scopeOf('concreteBlock', _sale, key), findsOneWidget, reason: key);
      }
    });

    testWidgets('a solar system is not asked «مصدر الطاقة»; CONTROL: it is asked its kind, and a water pump draws «مصدر الطاقة»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('solarSystem', _sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(scopeOf('solarSystem', _sale, 'solarKind'), findsOneWidget);
      expect(scopeOf('solarSystem', _sale, 'powerSource'), findsNothing);
      expect(find.text('مصدر الطاقة', skipOffstage: false), findsNothing);
      await _another(tester, stepTwoDraft('waterPump', _sale));
      expect(scopeOf('waterPump', _sale, 'powerSource'), findsOneWidget);
    });

    testWidgets('tyres, filters and the undercarriage are not asked «مفحوصة وتعمل»; CONTROL: engine parts are', (WidgetTester tester) async {
      for (final String type in <String>['tyresWheels', 'filtersOils', 'undercarriage']) {
        await _another(tester, stepTwoDraft(type, _sale));
        expect(stepTwoTitle, findsOneWidget, reason: type);
        expect(scopeOf(type, _sale, 'partGrade'), findsOneWidget, reason: '$type: the question beside it is asked');
        expect(scopeOf(type, _sale, 'testedWorking'), findsNothing, reason: type);
        expect(find.text('مفحوصة وتعمل', skipOffstage: false), findsNothing, reason: type);
      }
      await _another(tester, stepTwoDraft('engineParts', _sale));
      expect(scopeOf('engineParts', _sale, 'testedWorking'), findsOneWidget);
    });

    testWidgets('a hoist winch is not asked its outriggers or its cab, a scissor lift and a man lift not their cab; CONTROL: a mobile crane is asked all of them, and the winch its reach', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('hoistWinch', _sale));
      expect(stepTwoTitle, findsOneWidget);
      expect(scopeOf('hoistWinch', _sale, 'reachMeters'), findsOneWidget);
      for (final String key in <String>['outriggers', 'cabinAc']) {
        expect(scopeOf('hoistWinch', _sale, key), findsNothing, reason: key);
      }
      for (final String type in <String>['scissorLift', 'manLift']) {
        await _another(tester, stepTwoDraft(type, _sale));
        expect(scopeOf(type, _sale, 'outriggers'), findsOneWidget, reason: '$type keeps its outriggers');
        expect(scopeOf(type, _sale, 'cabinAc'), findsNothing, reason: type);
      }
      await _another(tester, stepTwoDraft('mobileCrane', _sale));
      for (final String key in <String>['outriggers', 'cabinAc', 'reachMeters', 'indoorUse']) {
        expect(scopeOf('mobileCrane', _sale, key), findsOneWidget, reason: key);
      }
    });

    testWidgets('step 3 of a cement sale by «طبلية» asks «عدد الأكياس في الطبلية الواحدة» and no «عدد القطع»; CONTROL: pavers by the pallet ask the pieces and no bags', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', _sale, extra: <String, dynamic>{'unit': 'طبلية', 'quantity': '5'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('cement|sale|3|palletCount|طبلية'), skipOffstage: false), findsOneWidget);
      expect(find.text('عدد الأكياس في الطبلية الواحدة'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('cement|sale|3|piecesPerUnit|طبلية'), skipOffstage: false), findsNothing);
      expect(find.text('عدد القطع في الطبلية الواحدة', skipOffstage: false), findsNothing);
      // B12: the weight of ONE bag is asked under the same pallet, beside the count.
      expect(find.byKey(const ValueKey<String>('cement|sale|3|packageWeight|طبلية'), skipOffstage: false), findsOneWidget);
      expect(find.text('وزن الكيس الواحد'), findsOneWidget);
      await _another(tester, stepTwoDraft('interlockPavers', _sale, extra: <String, dynamic>{'unit': 'طبلية', 'quantity': '5'}), openOnStep: 2);
      expect(find.byKey(const ValueKey<String>('interlockPavers|sale|3|piecesPerUnit|طبلية'), skipOffstage: false), findsOneWidget);
      expect(find.text('عدد القطع في الطبلية الواحدة'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('interlockPavers|sale|3|palletCount|طبلية'), skipOffstage: false), findsNothing);
      expect(find.byKey(const ValueKey<String>('interlockPavers|sale|3|packageWeight|طبلية'), skipOffstage: false), findsNothing, reason: 'B12: pavers by the pallet have no bag to weigh');
      expect(find.text('وزن الكيس الواحد', skipOffstage: false), findsNothing);
    });
  });
}
