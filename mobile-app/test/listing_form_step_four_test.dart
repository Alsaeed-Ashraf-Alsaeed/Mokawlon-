// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// STEP 4 OF THE PUBLISH FORM FOLLOWS THE MODE (goods plan B6; PLAN.md §3.4, §10, §11, pathwalk finding 32): the step is called «الموقع» (nothing about contact is asked), and its one field says what the
// place is the place OF: the goods of a sale, the machine of a hire, where a wish wants it. Every sentence is written out here from the plan, never read from the code under test. `hitTestWarningShouldBeFatal`
// is on, so a tap that misses fails the test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show ListingMode;
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// What step 4 says under each mode, written out from §3.4.
const String _saleLabel = 'موقع البضاعة', _saleHint = 'المنطقة ثم المدينة ثم الحي حيث توجد البضاعة';
const String _rentLabel = 'موقع المعدة', _rentHint = 'المنطقة ثم المدينة ثم الحي حيث توجد، أو حيث تبدأ خدمتك';
const String _wantLabel = 'أين تحتاجه؟', _wantHint = 'المنطقة ثم المدينة ثم الحي حيث تريد التسليم';
const List<String> _allLabels = <String>[_saleLabel, _rentLabel, _wantLabel];
const List<String> _allHints = <String>[_saleHint, _rentHint, _wantHint];

/// The header the form draws over step 4.
final Finder _header = find.text('الخطوة 4 من 5 — الموقع');

/// A draft of [type] under [offer] with a valid step 3 (the type's first unit and 5 of it, or a day), opened on step 4.
Map<String, dynamic> _draft(String type, ListingOfferType offer) => stepTwoDraft(
      type,
      offer,
      extra: <String, dynamic>{
        if (offer == _sale || offer == _buy) ...<String, dynamic>{'unit': kListingTypes[type]!.units.first, 'quantity': '5'},
      },
    );

void _expectWords(String label, String hint) {
  expect(find.text(label), findsOneWidget, reason: 'the label «$label»');
  expect(find.text(hint), findsOneWidget, reason: 'the line under it «$hint»');
  for (final String other in _allLabels) {
    if (other != label) expect(find.text(other, skipOffstage: false), findsNothing, reason: 'not the label of another mode: «$other»');
  }
  for (final String other in _allHints) {
    if (other != hint) expect(find.text(other, skipOffstage: false), findsNothing, reason: 'not the line of another mode: «$other»');
  }
  // What the step said before the mode decided it.
  expect(find.text('الموقع', skipOffstage: false), findsNothing, reason: 'the old label «الموقع»');
  expect(find.text('الموقع والتواصل', skipOffstage: false), findsNothing);
  expect(find.textContaining('الموقع والتواصل', skipOffstage: false), findsNothing);
}

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('THE WORDS, one function per thing (§3.4)', () {
    test('listingPlaceWords: a sale says goods, a hire says the machine, a wish says where it is needed (both ways of wanting alike)', () {
      expect(listingPlaceWords(ListingMode.sale), (label: _saleLabel, hint: _saleHint));
      expect(listingPlaceWords(ListingMode.rent), (label: _rentLabel, hint: _rentHint));
      expect(listingPlaceWords(ListingMode.wantedBuy), (label: _wantLabel, hint: _wantHint));
      expect(listingPlaceWords(ListingMode.wantedRent), (label: _wantLabel, hint: _wantHint));
    });

    test('with no offer picked yet it is the sale\'s, as the title of step 3 is', () {
      expect(listingPlaceWords(null), (label: _saleLabel, hint: _saleHint));
    });

    test('the four modes are three different sentences, and none is the step\'s old «الموقع»', () {
      final Set<String> labels = <String>{for (final ListingMode m in ListingMode.values) listingPlaceWords(m).label};
      final Set<String> hints = <String>{for (final ListingMode m in ListingMode.values) listingPlaceWords(m).hint!};
      expect(labels, <String>{_saleLabel, _rentLabel, _wantLabel});
      expect(hints, <String>{_saleHint, _rentHint, _wantHint});
      expect(labels, isNot(contains('الموقع')));
    });
  });

  group('THE STEP, drawn for each mode through a draft (§3.4, §10.2)', () {
    for (final (String type, ListingOfferType offer, String label, String hint, String what) in <(String, ListingOfferType, String, String, String)>[
      ('cement', _sale, _saleLabel, _saleHint, 'a sale of cement'),
      ('excavator', _rent, _rentLabel, _rentHint, 'a hire of an excavator'),
      ('rebar', _buy, _wantLabel, _wantHint, 'a wish to buy rebar'),
      ('mobileCrane', _wantRent, _wantLabel, _wantHint, 'a wish to rent a crane'),
      ('generatorSet', _sale, _saleLabel, _saleHint, 'a sale of a generator'),
    ]) {
      testWidgets('$what: «الموقع» in the header, «$label» over the field, «$hint» under it', (WidgetTester tester) async {
        await openGoodsForm(tester, draft: _draft(type, offer), openOnStep: 3);
        expect(_header, findsOneWidget);
        _expectWords(label, hint);
        // The field itself is the one it always was: the place picker, with the city the form holds.
        expect(find.text('الرياض'), findsOneWidget);
      });
    }

    testWidgets('a form with NO city says «اختر الموقع» in the empty field, and the line above it already says the order (region, city, district)', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: _rent, city: ''), openOnStep: 3);
      expect(find.text('اختر الموقع'), findsOneWidget);
      expect(find.text('اختر المنطقة ثم المدينة ثم الحي', skipOffstage: false), findsNothing, reason: 'the order is said once, in the line over the field');
      expect(find.text('اختر المنطقة والمدينة', skipOffstage: false), findsNothing, reason: 'and not the picker\'s own default either');
      _expectWords(_rentLabel, _rentHint);
    });

    testWidgets('a form WITH a city shows the city and not the prompt', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('cement', _sale), openOnStep: 3);
      expect(find.text('الرياض'), findsOneWidget);
      expect(find.text('اختر الموقع', skipOffstage: false), findsNothing);
    });
  });

  group('AN EDIT opens step 4 with the words of the mode the old key reads as (§2.3, §10.3)', () {
    for (final (ListingOfferType old, String label, String hint) in <(ListingOfferType, String, String)>[
      (ListingOfferType.dailyRent, _rentLabel, _rentHint),
      (ListingOfferType.weeklyRent, _rentLabel, _rentHint),
      (ListingOfferType.monthlyRent, _rentLabel, _rentHint),
      (ListingOfferType.withOperator, _rentLabel, _rentHint),
      (ListingOfferType.clearance, _saleLabel, _saleHint),
      (ListingOfferType.exchange, _saleLabel, _saleHint),
      (ListingOfferType.sale, _saleLabel, _saleHint),
      (ListingOfferType.wantedBuy, _wantLabel, _wantHint),
      (ListingOfferType.wantedRent, _wantLabel, _wantHint),
    ]) {
      testWidgets('an old «${old.name}» row', (WidgetTester tester) async {
        await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: old, specs: const <String, dynamic>{}), openOnStep: 3);
        expect(_header, findsOneWidget);
        _expectWords(label, hint);
      });
    }
  });

  group('THE SEND does not change what the place says (the sentences of `place` stay as they were)', () {
    testWidgets('no city: «اختر المدينة من القائمة», on the field, in the banner, whatever the mode', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: _rent, city: '', price: 450, priceUnit: ListingPriceUnit.perDay), openOnStep: 3);
      await nextStep(tester);
      expectMarked(tester, 'place', 'اختر المدينة من القائمة');
      expect(_header, findsOneWidget, reason: 'the seller stays on step 4');
    });

    testWidgets('a حي the city does not hold: «اختر حياً من أحياء الرياض», on a wish as on a sale', (WidgetTester tester) async {
      for (final (String type, ListingOfferType offer) in <(String, ListingOfferType)>[('cement', _sale), ('rebar', _buy)]) {
        await openGoodsForm(tester, draft: <String, dynamic>{..._draft(type, offer), 'district': 'حي لا وجود له'}, openOnStep: 3);
        await nextStep(tester);
        expectMarked(tester, 'place', 'اختر حياً من أحياء الرياض');
        await tester.pumpWidget(const SizedBox());
      }
    });
  });

  group('A CHANGE OF OFFER in step 1 changes what step 4 says (§11, the loop closed)', () {
    testWidgets('an excavator for sale, then for hire, then a wish to buy, then a wish to rent: the label and the line follow each time', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'excavator', 'للبيع');
      await nextStep(tester); // step 2
      await answerStepTwo(tester, 'excavator', _sale);
      await nextStep(tester, 2); // step 3 (a machine is sold by the unit, picked for the seller, quantity 1), then step 4
      expect(_header, findsOneWidget);
      _expectWords(_saleLabel, _saleHint);

      await prevStep(tester, 3); // step 1
      await tapKey(tester, 'offer-choice-rent');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _rent);
      await nextStep(tester); // step 3
      await tapChip(tester, 'باليوم');
      await nextStep(tester);
      expect(_header, findsOneWidget);
      _expectWords(_rentLabel, _rentHint);

      await prevStep(tester, 3);
      await tapKey(tester, 'offer-choice-wanted');
      await tapKey(tester, 'wanted-kind-wantedBuy');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _buy);
      await nextStep(tester, 2);
      expect(_header, findsOneWidget);
      _expectWords(_wantLabel, _wantHint);

      await prevStep(tester, 3);
      await tapKey(tester, 'wanted-kind-wantedRent');
      await nextStep(tester, 2); // «مطلوب · استئجار» of a machine asks nothing that is required
      await tapChip(tester, 'بالشهر');
      await nextStep(tester);
      expect(_header, findsOneWidget);
      _expectWords(_wantLabel, _wantHint);
    });
  });
}
