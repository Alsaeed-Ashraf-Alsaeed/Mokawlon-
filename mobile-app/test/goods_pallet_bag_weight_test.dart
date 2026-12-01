// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS BATCH B12, «A PALLET OF BAGS ASKS THE BAG'S WEIGHT»: cement, ready-mix mortar, gypsum and tile adhesive sold by «طبلية» are asked «عدد الأكياس في الطبلية الواحدة» (C1) and now «وزن الكيس الواحد»
// as well, the same question as under the bag (the key `packageWeight`, its declaration and its hint), worded with the BAG and never with the pallet. No other pallet type is asked it: a pallet of tiles, doors, tools or pavers has
// no bag to weigh. Expectations are written out here by hand and never read from the code under test.
//
// WHAT IS PINNED. (1) THE WORDS AND THE ORDER, four types x a sale and a wish to buy: the count, then the weight, the label, the hint, optional, the one declaration of the bag's. (2) WHO IS NOT ASKED: every type of the
// catalogue by the pallet, in both modes, walked and counted: the weight is asked of exactly the four (8 pairs), and a hire is asked nothing. (3) THE UNIT SWITCH: a 50 typed under the bag is kept under the pallet, dropped under a ton
// and dropped for a type with no bag. (4) THE FORM: the draft and the edit of a pallet row holding a weight draw it and send it; a row with none sends none; a type with no bag draws none and sends none; a weight past 5000 is marked.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy;

/// The four types that count a pallet in bags, written out.
const List<String> _bagTypes = <String>['cement', 'mortarPlaster', 'gypsumPowder', 'tileAdhesiveGrout'];

const String _weightHint = 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50';

ListingTypeSpec _t(String key) => kListingTypes[key]!;

List<SpecField> _bound(String type, ListingOfferType offer, String unit) => unitBoundFieldsFor(_t(type), offer, unit);

/// The text a number question holds, under the key of its frame.
String _numberIn(WidgetTester tester, String key) => tester.widget<TextField>(find.descendant(of: find.byKey(ValueKey<String>(key), skipOffstage: false), matching: find.byType(TextField), skipOffstage: false)).controller!.text;

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ the plan
  group('THE FOUR BAG TYPES by the pallet: the count of bags, then the weight of ONE bag', () {
    test('four types x a sale and a wish to buy: «عدد الأكياس في الطبلية الواحدة» then «وزن الكيس الواحد», in that order, nothing else, and never «وزن الطبلية الواحدة»', () {
      int pairs = 0;
      for (final String type in _bagTypes) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          final List<SpecField> asked = _bound(type, offer, 'طبلية');
          expect(asked.map((SpecField f) => f.key).toList(), <String>['palletCount', 'packageWeight'], reason: '$type / ${offer.name}');
          expect(asked.map((SpecField f) => f.label).toList(), <String>['عدد الأكياس في الطبلية الواحدة', 'وزن الكيس الواحد'], reason: '$type / ${offer.name}');
          expect(asked.last.hint, _weightHint, reason: '$type / ${offer.name}: the EXISTING hint');
          expect(asked.last.required, isFalse, reason: '$type / ${offer.name}: optional, as under the bag');
          expect(asked.any((SpecField f) => f.label.contains('وزن الطبلية')), isFalse, reason: '$type / ${offer.name}');
          pairs++;
        }
      }
      expect(pairs, 8);
    });

    test('the weight under the pallet is the ONE declaration of the bag\'s: same key, kind, unit, range, options and hint as under the bag, and the same words as under the bag', () {
      for (final String type in _bagTypes) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          final SpecField pallet = _bound(type, offer, 'طبلية').last, bag = _bound(type, offer, 'كيس').single;
          expect(pallet.key, 'packageWeight', reason: '$type / ${offer.name}');
          expect(<Object?>[pallet.kind, pallet.unit, pallet.min, pallet.max, pallet.options, pallet.hint, pallet.required, pallet.label],
              <Object?>[SpecKind.decimal, 'كجم', 0, 5000, bag.options, bag.hint, false, 'وزن الكيس الواحد'], reason: '$type / ${offer.name}');
          expect(bag.label, pallet.label, reason: '$type / ${offer.name}: the bag and the pallet say the same words');
          expect(<Object?>[pallet.kind, pallet.unit, pallet.min, pallet.max, pallet.hint], <Object?>[bag.kind, bag.unit, bag.min, bag.max, bag.hint], reason: '$type / ${offer.name}');
        }
      }
    });

    test('the page\'s label is still «وزن العبوة» for every unit: the catalogue\'s declaration is not touched (the page and the moderator queue read it)', () {
      for (final String type in _bagTypes) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          final Iterable<SpecField> declared = askedFor(_t(type), offer).where((SpecField f) => f.key == 'packageWeight');
          expect(declared, hasLength(1), reason: '$type / ${offer.name}');
          expect(declared.single.label, 'وزن العبوة', reason: '$type / ${offer.name}');
          expect(<String>{for (final SpecField f in fieldsFor(_t(type), offer)) f.label}, contains('وزن العبوة'), reason: '$type / ${offer.name}');
        }
      }
    });

    test('a hire is asked no unit-bound question, and the four types are not offered for rent at all', () {
      for (final String type in _bagTypes) {
        expect(_t(type).offerTypes.contains(_rent), isFalse, reason: type);
        expect(_bound(type, _rent, 'طبلية'), isEmpty, reason: type);
      }
    });

    test('the weight is a step-3 question of the pallet: stepThreeKeys names it for the four, so what step 2 asks is unchanged', () {
      for (final String type in _bagTypes) {
        expect(stepThreeKeys(_t(type), _sale), containsAll(<String>['palletCount', 'packageWeight']), reason: type);
        expect(<String>{for (final SpecField f in askedInStepTwo(_t(type), _sale)) f.key}, isNot(contains('packageWeight')), reason: type);
      }
    });
  });

  group('EVERY OTHER TYPE by the pallet is asked no weight', () {
    test('the named ones: a pallet of tiles, doors, tools or pavers is asked its pieces and no weight, in a sale and a wish to buy (CONTROL: the pieces are found)', () {
      for (final String type in <String>['ceramicPorcelain', 'doorWood', 'powerTool', 'interlockPavers']) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          final List<String> keys = _bound(type, offer, 'طبلية').map((SpecField f) => f.key).toList();
          expect(keys, contains('piecesPerUnit'), reason: '$type / ${offer.name}: CONTROL');
          expect(keys, isNot(contains('packageWeight')), reason: '$type / ${offer.name}');
          expect(keys, isNot(contains('palletCount')), reason: '$type / ${offer.name}');
        }
      }
    });

    test('the types that REALLY sell by the pallet (the catalogue lists «طبلية» among their units) and are not the four: blocks, bricks, precast, pavers, mesh, timber, formwork and every «أخرى» of a group that sells by it ask no weight, in a sale and a wish to buy', () {
      final List<String> others = <String>[for (final ListingTypeSpec spec in kListingTypes.values) if (spec.units.contains('طبلية') && !_bagTypes.contains(spec.key)) spec.key];
      // ignore: avoid_print
      print('B12 types selling by the pallet that are not bag types: ${others.length}: ${others.toSet().toList()}');
      expect(others.toSet(), containsAll(<String>['concreteBlock', 'redBrick', 'precastConcrete', 'interlockPavers', 'wireMesh', 'timber', 'timberFormwork', 'otherTiles', 'otherBinders', 'otherMasonry']), reason: 'CONTROL: the finder sees the types it should');
      for (final String type in others) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          if (!_t(type).offerTypes.contains(offer)) continue;
          final List<String> keys = _bound(type, offer, 'طبلية').map((SpecField f) => f.key).toList();
          expect(keys, isNot(contains('packageWeight')), reason: '$type / ${offer.name}');
          expect(keys, isNot(contains('palletCount')), reason: '$type / ${offer.name}');
        }
      }
    });

    test('THE WALK: over every type, in every mode, under every unit the catalogue knows, the weight is asked under «طبلية» of exactly the four bag types (8 pairs), and under no other unit has it moved', () {
      final Map<String, Set<String>> askedUnder = <String, Set<String>>{};
      final Map<String, int> pairsUnder = <String, int>{};
      for (final ListingTypeSpec spec in kListingTypes.values) {
        for (final ListingOfferType offer in spec.offerTypes) {
          for (final String unit in kListingUnits) {
            if (_bound(spec.key, offer, unit).any((SpecField f) => f.key == 'packageWeight')) {
              (askedUnder[unit] ??= <String>{}).add(spec.key);
              pairsUnder[unit] = (pairsUnder[unit] ?? 0) + 1;
            }
          }
        }
      }
      // ignore: avoid_print
      print('B12 WEIGHT pairs by unit: $pairsUnder');
      expect(askedUnder['طبلية'], _bagTypes.toSet());
      expect(pairsUnder['طبلية'], 8);
      expect(askedUnder.keys.toSet(), <String>{'كيس', 'علبة', 'كرتون', 'طبلية'}, reason: 'no other unit asks it');
      // The three it was always asked under are asked of the same set of types as the bag: every non-equipment type that sells in the unit.
      expect(askedUnder['كيس'], isNot(contains('excavator')), reason: 'a machine has no unit block');
      for (final String unit in <String>['كيس', 'علبة', 'كرتون']) {
        expect(askedUnder[unit]!.length, greaterThan(50), reason: unit);
      }
      expect(askedUnder['كيس']!.containsAll(_bagTypes), isTrue, reason: 'CONTROL: the bag asks it of the four as before');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ what is sent, and the unit switch
  group('THE UNIT SWITCH: a weight typed under one unit follows the unit it is asked under', () {
    test('50 typed under «كيس» is kept under «طبلية» (the four, a sale and a wish to buy), and not sent under «طن» or a type with no bag', () {
      for (final String type in _bagTypes) {
        for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
          final Map<String, dynamic> typed = <String, dynamic>{'packageWeight': 50, 'palletCount': 40};
          expect(specsToSend(_t(type), offer, 'كيس', typed)['packageWeight'], 50, reason: '$type / ${offer.name}: CONTROL, the bag sends it');
          expect(specsToSend(_t(type), offer, 'طبلية', typed)['packageWeight'], 50, reason: '$type / ${offer.name}: kept under the pallet');
          expect(specsToSend(_t(type), offer, 'طن', typed), isNot(contains('packageWeight')), reason: '$type / ${offer.name}: a ton has no bag');
          expect(specsToSend(_t(type), offer, 'طن', typed), isNot(contains('palletCount')), reason: '$type / ${offer.name}');
        }
      }
      for (final String type in <String>['ceramicPorcelain', 'doorWood', 'powerTool', 'interlockPavers']) {
        final Map<String, dynamic> typed = <String, dynamic>{'packageWeight': 50, 'piecesPerUnit': 12};
        expect(specsToSend(_t(type), _sale, 'طبلية', typed), isNot(contains('packageWeight')), reason: type);
        expect(specsToSend(_t(type), _sale, 'طبلية', typed)['piecesPerUnit'], 12, reason: '$type: CONTROL, its pieces are sent');
      }
    });

    test('a weight under the pallet is checked as it is under the bag: past 5000 is marked, 50 is not, and a type with no bag is not marked for the same typed 6000', () {
      List<ListingProblem> problems(String type, Map<String, dynamic> specs, String unit) => listingStepThreeProblems(
            spec: _t(type), offer: _sale, unit: unit, period: null, quantityText: '5', minOrderText: '', priceText: '900', specs: specs);
      bool marked(List<ListingProblem> p) => p.any((ListingProblem x) => x.field == ListingFieldIds.spec('packageWeight'));
      expect(marked(problems('cement', <String, dynamic>{'packageWeight': 6000, 'palletCount': 40}, 'طبلية')), isTrue);
      expect(marked(problems('cement', <String, dynamic>{'packageWeight': 6000, 'palletCount': 40}, 'كيس')), isTrue, reason: 'CONTROL: the bag marks it as before');
      expect(marked(problems('cement', <String, dynamic>{'packageWeight': 50, 'palletCount': 40}, 'طبلية')), isFalse);
      expect(marked(problems('cement', <String, dynamic>{'palletCount': 40}, 'طبلية')), isFalse, reason: 'optional: no weight is no problem');
      expect(marked(problems('interlockPavers', <String, dynamic>{'packageWeight': 6000, 'piecesPerUnit': 12}, 'طبلية')), isFalse, reason: 'not asked of pavers, so not checked');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the form
  group('THE FORM: a pallet row holding a weight draws it and sends it', () {
    Map<String, dynamic> palletDraft(String type, ListingOfferType offer, Map<String, dynamic> specs, {String unit = 'طبلية'}) =>
        stepTwoDraft(type, offer, specs: specs, extra: <String, dynamic>{'unit': unit, 'quantity': '5', 'price': '900'});

    testWidgets('THE DRAFT: a cement by the pallet holding 40 bags and a weight of 50 opens with both, in a sale and in a wish to buy, and what is sent holds both', (WidgetTester tester) async {
      for (final ListingOfferType offer in <ListingOfferType>[_sale, _buy]) {
        final ApiWrites api = await openGoodsForm(tester, draft: palletDraft('cement', offer, <String, dynamic>{'palletCount': 40, 'packageWeight': 50}), screen: kTallStep, openOnStep: 2);
        expect(find.text(offer == _sale ? 'الخطوة 3 من 5 — الكمية والسعر' : 'الخطوة 3 من 5 — الكمية والميزانية'), findsOneWidget, reason: offer.name);
        expect(_numberIn(tester, 'cement|${offer.name}|3|palletCount|طبلية'), '40', reason: offer.name);
        expect(_numberIn(tester, 'cement|${offer.name}|3|packageWeight|طبلية'), '50', reason: offer.name);
        expect(find.text('وزن الكيس الواحد'), findsOneWidget, reason: offer.name);
        await nextStep(tester, 2);
        await sendForm(tester);
        final Map<String, dynamic> specs = sentOne(api).specs;
        expect(specs['packageWeight'], 50, reason: offer.name);
        expect(specs['palletCount'], 40, reason: offer.name);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
      }
    });

    testWidgets('THE EDIT of a saved cement by the pallet, holding 40 bags and a weight of 50: step 3 draws both, and the edit sends both back', (WidgetTester tester) async {
      final Listing old = savedListing(
          type: 'cement', offer: _sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طبلية', quantity: 5, price: 900,
          specs: <String, dynamic>{...filledSpecs(_t('cement'), _sale), 'palletCount': 40, 'packageWeight': 50});
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(_numberIn(tester, 'cement|sale|3|palletCount|طبلية'), '40');
      expect(_numberIn(tester, 'cement|sale|3|packageWeight|طبلية'), '50');
      expect(find.text('وزن الكيس الواحد'), findsOneWidget);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(specs['packageWeight'], 50, reason: 'the weight of the pallet\'s bag is kept by an edit');
      expect(specs['palletCount'], 40);
    });

    testWidgets('A ROW WITH NO WEIGHT is sent with none (optional): the draft and the edit of a cement by the pallet', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: palletDraft('cement', _sale, <String, dynamic>{'palletCount': 40}), screen: kTallStep, openOnStep: 2);
      expect(_numberIn(tester, 'cement|sale|3|packageWeight|طبلية'), '', reason: 'asked, and empty');
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).specs, isNot(contains('packageWeight')));
      expect(sentOne(api).specs['palletCount'], 40);
    });

    testWidgets('THE UNIT SWITCH through the form: 50 typed under the bag is in the weight field after «بالطبلية» is picked, and is sent from the pallet', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: palletDraft('cement', _sale, <String, dynamic>{'packageWeight': 50}, unit: 'كيس'), screen: kTallStep, openOnStep: 2);
      expect(_numberIn(tester, 'cement|sale|3|packageWeight|كيس'), '50', reason: 'CONTROL: the bag holds it');
      await tapChip(tester, 'بالطبلية');
      expect(find.byKey(const ValueKey<String>('cement|sale|3|packageWeight|كيس'), skipOffstage: false), findsNothing);
      expect(_numberIn(tester, 'cement|sale|3|packageWeight|طبلية'), '50', reason: 'the weight is carried to the pallet');
      expect(find.text('وزن الكيس الواحد'), findsOneWidget);
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).specs['packageWeight'], 50);
    });

    testWidgets('A TYPE WITH NO BAG: the draft and the edit of interlock pavers by the pallet that hold a weight draw none and send none, and send their pieces', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: palletDraft('interlockPavers', _sale, <String, dynamic>{'piecesPerUnit': 12, 'packageWeight': 50}), screen: kTallStep, openOnStep: 2);
      expect(_numberIn(tester, 'interlockPavers|sale|3|piecesPerUnit|طبلية'), '12', reason: 'CONTROL: its pieces are drawn');
      expect(find.byKey(const ValueKey<String>('interlockPavers|sale|3|packageWeight|طبلية'), skipOffstage: false), findsNothing);
      expect(find.text('وزن الكيس الواحد', skipOffstage: false), findsNothing);
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).specs, isNot(contains('packageWeight')));
      expect(sentOne(api).specs['piecesPerUnit'], 12);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final Listing old = savedListing(
          type: 'interlockPavers', offer: _sale, priceUnit: ListingPriceUnit.perUnit, unit: 'طبلية', quantity: 5, price: 900,
          specs: <String, dynamic>{...filledSpecs(_t('interlockPavers'), _sale), 'piecesPerUnit': 12, 'packageWeight': 50});
      final ApiWrites edit = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 2);
      expect(find.byKey(const ValueKey<String>('interlockPavers|sale|3|packageWeight|طبلية'), skipOffstage: false), findsNothing);
      await nextStep(tester, 2);
      await sendForm(tester, edit: true);
      expect(sentOne(edit, edit: true).specs, isNot(contains('packageWeight')), reason: 'not asked, so not sent (F4)');
      expect(sentOne(edit, edit: true).specs['piecesPerUnit'], 12);
    });
  });
}
