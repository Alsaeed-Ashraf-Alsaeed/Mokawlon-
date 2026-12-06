// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «نوع الجر» OFFERS A MACHINE ONLY WHAT IT IS SOLD WITH (goods B17). One declaration, «عجل»، «جنزير»، «ثابت»، «مقطورة»، «أخرى», is asked of 17 machines, so a
// forklift was offered a trailer, a grader tracks, a tower crane wheels and a hoist tracks. Rows of `kRetiredChipsOfType` (C5a's mechanism) hide, per type, what
// no machine of the type is sold with, and say words that name no hidden chip. The catalogue, the seed and the server keep all five: a stored answer stays valid,
// is drawn selected on an edit and a draft, and is sent back.
//
// Every expectation is a LITERAL written here: the 17 types, what each is offered, the words under the question. The trade facts are the goods lead's
// (goods/catalogue/b17/PLAN.md), not verified on the market.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent;

/// The five chips the catalogue declares, in order.
const List<String> _five = <String>['عجل', 'جنزير', 'ثابت', 'مقطورة', 'أخرى'];

// The sentences under the question, written out.
const String _declared = 'ما تسير عليه المعدة بنفسها، وثابت أو مقطورة إن كانت لا تسير';
const String _self = 'ما تسير عليه المعدة بنفسها';
const String _towed = 'ما تسير عليه المعدة بنفسها، أو مقطورة إن كانت تُجر';
const String _stands = 'ثابت إن كانت تُركّب في مكانها، أو مقطورة إن كانت تُجر';
const String _fixed = 'ثابت إن كانت تُركّب في مكانها';

typedef _Drawn = ({List<String> offered, String hint});

/// THE TABLE, per type: the chips it is offered, in the catalogue's order, and the sentence under the question. Written out by hand.
const Map<String, _Drawn> _drawn = <String, _Drawn>{
  'excavator': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'wheelLoader': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'backhoeLoader': (offered: <String>['عجل', 'أخرى'], hint: _self),
  'skidSteer': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'bulldozer': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'grader': (offered: <String>['عجل', 'أخرى'], hint: _self),
  'roller': (offered: <String>['عجل', 'مقطورة', 'أخرى'], hint: _towed),
  'crusherScreen': (offered: _five, hint: _declared),
  'mobileCrane': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'towerCrane': (offered: <String>['ثابت', 'مقطورة', 'أخرى'], hint: _stands),
  'forklift': (offered: <String>['عجل', 'أخرى'], hint: _self),
  'manLift': (offered: <String>['عجل', 'جنزير', 'مقطورة', 'أخرى'], hint: _towed),
  'scissorLift': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'telehandler': (offered: <String>['عجل', 'أخرى'], hint: _self),
  'hoistWinch': (offered: <String>['ثابت', 'أخرى'], hint: _fixed),
  'pilingRig': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
  'asphaltPaver': (offered: <String>['عجل', 'جنزير', 'أخرى'], hint: _self),
};

ListingTypeSpec _t(String key) => kListingTypes[key]!;

typedef _Ask = ({ListingTypeSpec spec, ListingOfferType offer, SpecField field});

/// Every (type, mode) the form asks «نوع الجر», with the question as it is asked.
List<_Ask> _asks() => <_Ask>[
      for (final ListingTypeSpec spec in kListingTypes.values)
        for (final ListingOfferType offer in spec.offerTypes)
          for (final SpecField f in askedFor(spec, offer))
            if (f.key == 'driveType') (spec: spec, offer: offer, field: f),
    ];

/// What a question OFFERS: its options less the hidden ones, in the catalogue's order.
List<String> _offered(SpecField f) => <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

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

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('THE TABLE, as the form asks it', () {
    test('the table the form reads speaks of two questions, «مصدر الطاقة» (C5a) and «نوع الجر», and holds a «نوع الجر» row for 16 of the 17 (a crusher hides nothing)', () {
      expect(<String>{for (final Map<String, RetiredChipsRow> r in kRetiredChipsOfType.values) ...r.keys}, <String>{'powerSource', 'driveType'});
      expect(<String>{for (final MapEntry<String, Map<String, RetiredChipsRow>> t in kRetiredChipsOfType.entries) if (t.value.containsKey('driveType')) t.key},
          _drawn.keys.toSet().difference(<String>{'crusherScreen'}));
    });

    test('the types asked «نوع الجر» in any mode are the 17 written here, no more, no fewer (a type new to the question fails here until somebody decides what it is sold with)', () {
      expect(<String>{for (final _Ask a in _asks()) a.spec.key}, _drawn.keys.toSet());
      expect(_drawn.length, 17);
    });

    test('every type-mode that asks it offers the chips and says the words written here; the catalogue still declares all five, optional', () {
      final List<_Ask> asks = _asks();
      expect(asks, isNotEmpty);
      for (final _Ask a in asks) {
        final String where = '${a.spec.key} / ${a.offer.name}';
        expect(_offered(a.field), _drawn[a.spec.key]!.offered, reason: '$where: the chips offered');
        expect(a.field.hint, _drawn[a.spec.key]!.hint, reason: '$where: the words under the question');
        expect(a.field.options, _five, reason: '$where: CONTROL: the catalogue keeps every chip, so a stored answer stays valid');
        expect(a.field.required, isFalse, reason: '$where: optional, so nothing fills its first chip (a tower crane and a hoist hide «عجل»)');
      }
    });

    test('no sentence names a chip its type hides, and no type hides «أخرى»', () {
      for (final MapEntry<String, _Drawn> t in _drawn.entries) {
        expect(t.value.offered, contains('أخرى'), reason: t.key);
        for (final String hidden in _five.where((String c) => !t.value.offered.contains(c))) {
          expect(t.value.hint, isNot(contains(hidden)), reason: '${t.key}: its words name «$hidden», which it is not offered');
        }
      }
      expect(_declared, contains('ثابت'), reason: 'CONTROL: the declaration\'s words name «ثابت» and «مقطورة», so a type that hides them needs words of its own');
      expect(_declared, contains('مقطورة'));
    });

    test('what each type keeps, in words: only a crusher is offered all four; five keep one real chip; a tower crane and a hoist never drive', () {
      List<String> real(String type) => _drawn[type]!.offered.where((String c) => c != 'أخرى').toList();
      expect(<String>[for (final String t in _drawn.keys) if (real(t).length == 4) t], <String>['crusherScreen']);
      expect(<String>{for (final String t in _drawn.keys) if (real(t).length == 1) t}, <String>{'backhoeLoader', 'grader', 'forklift', 'telehandler', 'hoistWinch'});
      for (final String t in <String>['towerCrane', 'hoistWinch']) {
        expect(real(t), isNot(contains('عجل')), reason: t);
        expect(real(t), isNot(contains('جنزير')), reason: t);
      }
      for (final String t in _drawn.keys.where((String t) => !<String>{'crusherScreen', 'towerCrane', 'hoistWinch'}.contains(t))) {
        expect(real(t), isNot(contains('ثابت')), reason: '$t moves under its own power');
      }
    });
  });

  group('THE FORM DRAWN: step 2', () {
    const List<({String type, ListingOfferType offer})> shown = <({String type, ListingOfferType offer})>[
      (type: 'forklift', offer: _sale),
      (type: 'grader', offer: _rent),
      (type: 'towerCrane', offer: _rent),
      (type: 'hoistWinch', offer: _sale),
      (type: 'roller', offer: _sale),
      (type: 'manLift', offer: _rent),
      (type: 'excavator', offer: _sale),
      (type: 'crusherScreen', offer: _sale),
    ];
    for (final ({String type, ListingOfferType offer}) c in shown) {
      testWidgets('${c.type} / ${c.offer.name}: «${_drawn[c.type]!.offered.join('، ')}» under «${_drawn[c.type]!.hint}»', (WidgetTester tester) async {
        await openStepTwo(tester, stepTwoDraft(c.type, c.offer));
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(c.type, c.offer, 'driveType');
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), _drawn[c.type]!.offered);
        expect(inside(scope, find.text(_drawn[c.type]!.hint)), findsOneWidget);
        for (final String other in <String>{_declared, _self, _towed, _stands, _fixed}.difference(<String>{_drawn[c.type]!.hint})) {
          expect(inside(scope, find.text(other)), findsNothing, reason: 'one sentence under the question: «$other»');
        }
      });
    }
  });

  group('OLD ANSWERS: an edit and a draft draw a stored hidden chip SELECTED in its place, and send it back', () {
    const List<({String type, ListingOfferType offer, String chip, List<String> drawn})> held = <({String type, ListingOfferType offer, String chip, List<String> drawn})>[
      (type: 'forklift', offer: _sale, chip: 'مقطورة', drawn: <String>['عجل', 'مقطورة', 'أخرى']),
      (type: 'towerCrane', offer: _rent, chip: 'عجل', drawn: <String>['عجل', 'ثابت', 'مقطورة', 'أخرى']),
    ];
    for (final ({String type, ListingOfferType offer, String chip, List<String> drawn}) c in held) {
      testWidgets('an edit of a ${c.type} holding «${c.chip}»', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: _old(c.type, c.offer, <String, dynamic>{'driveType': c.chip}), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(c.type, c.offer, 'driveType');
        expect(chipsOf(tester, scope), c.drawn);
        expect(_picked(tester, scope, c.chip), isTrue, reason: '«${c.chip}» is selected');
        await nextStep(tester, 3);
        await sendForm(tester, edit: true);
        expect(sentOne(api, edit: true).specs['driveType'], c.chip, reason: 'sent back unchanged');
      });

      testWidgets('a draft of a ${c.type} holding «${c.chip}»', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: stepTwoDraft(c.type, c.offer, specs: <String, dynamic>{'driveType': c.chip}), screen: kTallStep, openOnStep: 1);
        final Finder scope = scopeOf(c.type, c.offer, 'driveType');
        expect(chipsOf(tester, scope), c.drawn);
        expect(_picked(tester, scope, c.chip), isTrue);
        await nextStep(tester, 3);
        await sendForm(tester);
        expect(sentOne(api).specs['driveType'], c.chip, reason: 'sent unchanged');
      });
    }
  });
}
