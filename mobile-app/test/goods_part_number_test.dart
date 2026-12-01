// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C3, «THE NUMBER OF A PART»: a spare part is asked its number ONCE, in the model box of step 5, worded «الموديل أو رقم القطعة»; the eight types that declare «رقم القطعة» are never asked it in step 2.
//
// WHAT IS PINNED HERE, every expectation written out below and never read from the code under test. (1) THE TABLE ROWS of the eight part types, and that no ninth type declares the question. (2) THE FOLD on open, as plain functions asserting the
// WHOLE opened thing (the model, the answers, what is held): only into an EMPTY model, only for those eight types, only for 1 to 40 CODE POINTS (an emoji is one, a letter with its mark is two), through the timed door of the opening too (a hire of
// an attachment). (3) R7, NO NUMBER IS LOST: a number that cannot fold is still ASKED of that row in step 2, drawn, checked and sent back (`held`), and a new part, a folded part and a part whose model already says the number never see it.
// (4) THE FORM, an edit and a draft, both doors: the fold in the model box, the held question in step 2, the hold ended by a different type or offer. (5) R8, THE BOX COUNTS CODE POINTS: the model box and the brand box stop at 40 of them.
// (6) THE WORDS drawn: a spare part's sale, hire and wish; an excavator's control.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// THE EIGHT TYPES that declare «رقم القطعة» (`_partFields`), written out. An attachment is also hired and wanted for hire; the seven others are sold and wanted to buy.
const List<String> _partTypes = <String>[
  'equipmentAttachment', 'tyresWheels', 'filtersOils', 'engineParts', 'hydraulicParts', 'undercarriage', 'electricalParts', 'transmissionParts',
];

const String _number = 'TR-4455';

/// 40 and 41 CODE POINTS of what a reader counts differently: an emoji is one code point and two UTF-16 units; «é» as `e` and a combining acute is two code points and one letter.
final String _astral40 = '😀' * 40, _astral41 = '😀' * 41;
final String _marks20 = 'é' * 20, _marks21 = 'é' * 21;
/// 39 plain letters and one letter with its mark: 40 letters as a reader counts them, 41 code points.
final String _marks41 = '${'a' * 39}é';
/// Arabic letters with a shadda typed on each (what the tashkeel does to a count): 20 of them are 40 code points.
final String _shadda20 = 'بّ' * 20, _shadda21 = 'بّ' * 21;

ListingTypeSpec _t(String key) => kListingTypes[key]!;

bool _asked(ListingTypeSpec spec, ListingOfferType offer, {Set<String> held = const <String>{}}) => askedFor(spec, offer, held: held).any((SpecField f) => f.key == 'partNumber');

ListingOpening _open(String type, ListingOfferType stored, Map<String, dynamic> specs, {String model = ''}) {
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
    model: model,
  );
}

/// The WHOLE of what an opening says of the part number: the model, what is held, and the answers (the source key stays in them, to be dropped on a save).
void _expectOpened(ListingOpening o, {required String model, required Set<String> held, required Map<String, dynamic> specs, String reason = 'opened'}) {
  expect(o.model, model, reason: '$reason: the model');
  expect(o.held, held, reason: '$reason: what is held');
  expect(o.specs, specs, reason: '$reason: the answers');
}

Map<String, dynamic> _draftOf(String type, ListingOfferType offer, {Map<String, dynamic> specs = const <String, dynamic>{}, Map<String, dynamic> extra = const <String, dynamic>{}}) => stepTwoDraft(
      type,
      offer,
      specs: specs,
      extra: <String, dynamic>{
        ...placeAndTitleDraft(title: 'عنوان واضح للعرض'),
        if (offer == _sale || offer == _buy) ...<String, dynamic>{'unit': _t(type).units.first, 'quantity': '5'},
        ...extra,
      },
    );

/// An old tyre sale as «عروضي» hands it to an edit: its number in step 2's answers, its model as given.
Listing _oldTyres({Object? number = _number, String model = ''}) => savedListing(
      type: 'tyresWheels',
      offer: _sale,
      priceUnit: ListingPriceUnit.perUnit,
      unit: 'قطعة',
      quantity: 4,
      price: 900,
      model: model,
      specs: <String, dynamic>{...filledSpecs(_t('tyresWheels'), _sale), if (number != null) 'partNumber': number},
    );

/// The text a text question holds, under the key of its frame.
String _questionText(WidgetTester tester, String key) => tester.widget<TextField>(find.descendant(of: find.byKey(ValueKey<String>(key), skipOffstage: false), matching: find.byType(TextField), skipOffstage: false)).controller!.text;

Finder _frame(String type, ListingOfferType offer, String key) => find.byKey(ValueKey<String>('$type|${offer.name}|$key'), skipOffstage: false);

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ the table rows
  group('THE TABLE ROWS: the eight part types are never asked «رقم القطعة», in any mode they are offered in', () {
    test('each of the eight declares it (optional), is never asked it, and keeps the catalogue\'s declaration; its other part questions are still asked', () {
      for (final String type in _partTypes) {
        final ListingTypeSpec spec = _t(type);
        expect(kNeverAskedOfType[type], contains('partNumber'), reason: type);
        expect(kNeverAskedOfType[type]!['partNumber'], isNull, reason: '$type: null is every mode');
        final Iterable<SpecField> declared = spec.fields.where((SpecField f) => f.key == 'partNumber');
        expect(declared, hasLength(1), reason: type);
        expect(declared.single.required, isFalse, reason: '$type: a required question that is never asked would let a good through the form that the server refuses');
        expect(declared.single.label, 'رقم القطعة', reason: type);
        for (final ListingOfferType offer in spec.offerTypes) {
          expect(_asked(spec, offer), isFalse, reason: '$type / ${offer.name}');
          expect(<String>{for (final SpecField f in fieldsFor(spec, offer)) f.key}, contains('partNumber'), reason: '$type / ${offer.name}: the catalogue keeps the declaration');
          expect(<String>{for (final SpecField f in askedFor(spec, offer)) f.key}, containsAll(<String>['fitsBrand', 'fitsModel', 'partGrade']), reason: '$type / ${offer.name}: CONTROL, the questions beside it are asked');
        }
      }
    });

    test('the eight types are the ONLY types that declare «رقم القطعة»: a ninth would be asked it twice', () {
      expect(<String>{for (final ListingTypeSpec spec in kListingTypes.values) if (spec.fields.any((SpecField f) => f.key == 'partNumber')) spec.key}, _partTypes.toSet());
    });

    test('an attachment is hired and wanted for hire (4 modes), the seven others are sold and wanted to buy (2 modes): 18 type-modes never ask it', () {
      int pairs = 0;
      for (final String type in _partTypes) {
        expect(_t(type).offerTypes.toSet(), type == 'equipmentAttachment' ? <ListingOfferType>{_sale, _rent, _buy, _wantRent} : <ListingOfferType>{_sale, _buy}, reason: type);
        pairs += _t(type).offerTypes.length;
      }
      expect(pairs, 18);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the fold, as functions
  group('THE FOLD on open, as plain functions: the WHOLE opening, the model and what is held', () {
    test('AN OLD PART\'S NUMBER IS ITS MODEL when the model is empty: all eight types, in every mode each is offered in (a hire and a wish to hire of an attachment included); the source answer stays', () {
      for (final String type in _partTypes) {
        for (final ListingOfferType offer in _t(type).offerTypes) {
          _expectOpened(_open(type, offer, <String, dynamic>{'partNumber': _number, 'fitsBrand': 'كوماتسو'}),
              model: _number, held: const <String>{}, specs: <String, dynamic>{'partNumber': _number, 'fitsBrand': 'كوماتسو'}, reason: '$type / ${offer.name}');
        }
      }
    });

    test('THE NUMBER IS TRIMMED, and an empty model is empty after the trim', () {
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': '  $_number  '}), model: _number, held: const <String>{}, specs: <String, dynamic>{'partNumber': '  $_number  '});
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _number}, model: '   '), model: _number, held: const <String>{}, specs: <String, dynamic>{'partNumber': _number}, reason: 'a model of spaces is empty');
    });

    test('A MODEL THAT HOLDS SOMETHING ELSE IS NOT WRITTEN OVER: the number stays an answer and is HELD (asked of the row), in all eight types', () {
      for (final String type in _partTypes) {
        _expectOpened(_open(type, _sale, <String, dynamic>{'partNumber': _number}, model: 'PC200'), model: 'PC200', held: const <String>{'partNumber'}, specs: <String, dynamic>{'partNumber': _number}, reason: type);
      }
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _number}, model: 'TR-4456'), model: 'TR-4456', held: const <String>{'partNumber'}, specs: <String, dynamic>{'partNumber': _number}, reason: 'another last digit is another number (the same number in another case is Q2\'s, below)');
      _expectOpened(_open('equipmentAttachment', _rent, <String, dynamic>{'partNumber': _number}, model: 'PC200'), model: 'PC200', held: const <String>{'partNumber'}, specs: <String, dynamic>{'partNumber': _number}, reason: 'a hire (the timed door)');
    });

    test('A MODEL THAT ALREADY SAYS THE NUMBER has nothing to fold and loses nothing: it stays as it is and nothing is held (the trim is on both)', () {
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _number}, model: _number), model: _number, held: const <String>{}, specs: <String, dynamic>{'partNumber': _number});
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _number}, model: '  $_number '), model: '  $_number ', held: const <String>{}, specs: <String, dynamic>{'partNumber': _number});
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': ' $_number'}, model: _number), model: _number, held: const <String>{}, specs: <String, dynamic>{'partNumber': ' $_number'});
    });

    test('Q2, A MODEL THAT READS LIKE THE NUMBER holds nothing: another case, other spacing, a non-breaking space; the model keeps what the seller typed; another number is still held', () {
      for (final String typed in <String>['p550777', 'P 550777', 'P550777  ', ' p 55 0777 ', 'P\u00A0550777', 'p\t550777']) {
        _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': 'P550777'}, model: typed), model: typed, held: const <String>{}, specs: <String, dynamic>{'partNumber': 'P550777'}, reason: 'model «$typed»');
      }
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': 'P 550 777'}, model: 'p550777'), model: 'p550777', held: const <String>{}, specs: <String, dynamic>{'partNumber': 'P 550 777'}, reason: 'spaces in the number');
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': ' p550777 '}, model: 'P550777'), model: 'P550777', held: const <String>{}, specs: <String, dynamic>{'partNumber': ' p550777 '}, reason: 'the case of the number');
      for (final String other in <String>['P550778', 'P55077', '550777', 'PP550777', 'P-550777', 'PC200']) {
        _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': 'P550777'}, model: other), model: other, held: const <String>{'partNumber'}, specs: <String, dynamic>{'partNumber': 'P550777'}, reason: 'CONTROL, another text «$other» is held');
      }
    });

    test('THE BOUND IS 40 CODE POINTS, not 40 UTF-16 units and not 40 letters as a reader counts them: 40 fold and 41 are held (ASCII, emoji, letters with a mark, Arabic with a shadda)', () {
      expect(kListingModelMaxLength, 40);
      for (final (String fits, String over, String what) in <(String, String, String)>[
        ('A' * 40, 'A' * 41, 'ASCII'),
        (_astral40, _astral41, 'emoji: 40 of them are 80 UTF-16 units and 40 code points'),
        (_marks20, _marks21, 'e with an acute: 20 of them are 40 code points, 21 are 42 (and 21 letters)'),
        (_shadda20, _shadda21, 'Arabic letters with a shadda: 20 of them are 40 code points, 21 are 42'),
      ]) {
        expect(fits.runes.length, 40, reason: '$what: the fixture');
        expect(over.runes.length, greaterThan(40), reason: '$what: the fixture');
        _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': fits}), model: fits, held: const <String>{}, specs: <String, dynamic>{'partNumber': fits}, reason: '$what: 40 fold');
        _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': over}), model: '', held: const <String>{'partNumber'}, specs: <String, dynamic>{'partNumber': over}, reason: '$what: past 40 is held, the model stays empty');
      }
      // 40 letters as a reader counts them, 41 code points: a grapheme count would fold it, the server would refuse it.
      expect(_marks41.runes.length, 41);
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _marks41}), model: '', held: const <String>{'partNumber'}, specs: <String, dynamic>{'partNumber': _marks41}, reason: '40 letters, 41 code points');
      // The bound is of the TRIMMED number: 40 and spaces around them fold.
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': '  ${'A' * 40}  '}), model: 'A' * 40, held: const <String>{}, specs: <String, dynamic>{'partNumber': '  ${'A' * 40}  '}, reason: 'trimmed first');
    });

    test('NOTHING TO FOLD is nothing: spaces only, empty, null, absent, and an answer that is not a text; the model stays whatever it held', () {
      for (final Object? nothing in <Object?>['    ', '', null, 12345, true, <String>['a']]) {
        _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': nothing}), model: '', held: const <String>{}, specs: <String, dynamic>{'partNumber': nothing}, reason: '$nothing');
        _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': nothing}, model: 'PC200'), model: 'PC200', held: const <String>{}, specs: <String, dynamic>{'partNumber': nothing}, reason: '$nothing, a model held');
      }
      _expectOpened(_open('tyresWheels', _sale, <String, dynamic>{'fitsBrand': 'كوماتسو'}), model: '', held: const <String>{}, specs: <String, dynamic>{'fitsBrand': 'كوماتسو'}, reason: 'no number at all');
    });

    test('ONLY THE EIGHT: an excavator, a tool, a sand and the two «أخرى» spare types holding a «partNumber» fold nothing and hold nothing', () {
      for (final String type in <String>['excavator', 'powerTool', 'sand', 'otherSpareParts', 'otherMiscSpareParts', 'generatorSet']) {
        _expectOpened(_open(type, _sale, <String, dynamic>{'partNumber': _number}), model: '', held: const <String>{}, specs: <String, dynamic>{'partNumber': _number}, reason: type);
        _expectOpened(_open(type, _sale, <String, dynamic>{'partNumber': _number}, model: 'PC200'), model: 'PC200', held: const <String>{}, specs: <String, dynamic>{'partNumber': _number}, reason: '$type, a model held');
      }
    });

    test('AN OFFER THE TYPE DOES NOT MAKE folds nothing: an old hire of tyres opens with no offer, the model it held and the answers as they were', () {
      final ListingOpening o = _open('tyresWheels', _rent, <String, dynamic>{'partNumber': _number});
      expect(o.offer, isNull, reason: 'CONTROL: tyres are not hired, so the opening has no offer');
      _expectOpened(o, model: '', held: const <String>{}, specs: <String, dynamic>{'partNumber': _number});
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ R7, held
  group('R7, NO NUMBER IS LOST: a number that cannot fold is still ASKED of that row: drawn, checked and sent back, through the same door the table is', () {
    test('askedFor: the number is asked exactly when it is held, in the place it is declared (right before «تناسب ماركة»), for all eight types in every mode', () {
      for (final String type in _partTypes) {
        for (final ListingOfferType offer in _t(type).offerTypes) {
          final List<String> held = <String>[for (final SpecField f in askedFor(_t(type), offer, held: const <String>{'partNumber'})) f.key];
          final List<String> none = <String>[for (final SpecField f in askedFor(_t(type), offer)) f.key];
          expect(none, isNot(contains('partNumber')), reason: '$type / ${offer.name}');
          expect(held, contains('partNumber'), reason: '$type / ${offer.name}');
          expect(held.indexOf('partNumber'), held.indexOf('fitsBrand') - 1, reason: '$type / ${offer.name}: in its place');
          expect(<String>[...held]..remove('partNumber'), none, reason: '$type / ${offer.name}: and nothing else changes');
        }
      }
    });

    test('step 2 draws it, counts it and checks it: askedInStepTwo, the problems of the step, and what is sent', () {
      final ListingTypeSpec tyres = _t('tyresWheels');
      expect(askedInStepTwo(tyres, _sale).any((SpecField f) => f.key == 'partNumber'), isFalse);
      expect(askedInStepTwo(tyres, _sale, held: const <String>{'partNumber'}).any((SpecField f) => f.key == 'partNumber'), isTrue);
      final DateTime today = DateTime.utc(2026, 11, 30);
      final Map<String, dynamic> specs = <String, dynamic>{...filledSpecs(tyres, _sale), 'partNumber': 'fuck'};
      List<ListingProblem> problems({Set<String> held = const <String>{}}) => listingStepTwoProblems(spec: tyres, offer: _sale, specs: specs, today: today, held: held);
      expect(problems().where((ListingProblem p) => p.field == 'spec:partNumber'), isEmpty, reason: 'not asked, not read');
      expect(problems(held: const <String>{'partNumber'}).where((ListingProblem p) => p.field == 'spec:partNumber').map((ListingProblem p) => p.message), <String>['رقم القطعة: فيه كلمات غير لائقة، عدّل الصياغة']);
      specs['partNumber'] = 'x' * 501;
      expect(problems(held: const <String>{'partNumber'}).where((ListingProblem p) => p.field == 'spec:partNumber').map((ListingProblem p) => p.message), <String>['رقم القطعة: نص أطول من المسموح']);
      expect(problems(), isEmpty, reason: 'CONTROL: the same answers are fine to a form that does not hold the number');
    });

    test('specsToSend: a held number is sent back, a number that is not held is dropped (F4), and the answers beside it are sent either way', () {
      final Map<String, dynamic> specs = <String, dynamic>{...filledSpecs(_t('tyresWheels'), _sale), 'partNumber': _number, 'fitsBrand': 'كوماتسو'};
      final Map<String, dynamic> held = specsToSend(_t('tyresWheels'), _sale, 'قطعة', specs, held: const <String>{'partNumber'});
      final Map<String, dynamic> none = specsToSend(_t('tyresWheels'), _sale, 'قطعة', specs);
      expect(held['partNumber'], _number);
      expect(none, isNot(contains('partNumber')));
      expect(held['fitsBrand'], 'كوماتسو');
      expect(none['fitsBrand'], 'كوماتسو');
      expect(<String>{...held.keys}..remove('partNumber'), none.keys.toSet(), reason: 'the number is the only difference');
    });

    test('Q1, WHAT A DRAFT KEEPS of the answers: every answer but the part number, which is kept only while it is held', () {
      const Map<String, dynamic> answers = <String, dynamic>{'tyreSize': '315/80R22.5', 'partNumber': 'TR-4455', 'fitsBrand': 'كوماتسو'};
      expect(specsKeptInDraft(answers, const <String>{}), <String, dynamic>{'tyreSize': '315/80R22.5', 'fitsBrand': 'كوماتسو'});
      expect(specsKeptInDraft(answers, const <String>{'partNumber'}), answers);
      expect(specsKeptInDraft(<String, dynamic>{'tyreSize': 'x'}, const <String>{'partNumber'}), <String, dynamic>{'tyreSize': 'x'}, reason: 'holding a number the answers do not have adds none');
    });

    test('a new part, a folded part and a part whose model says the number hold nothing', () {
      expect(_open('tyresWheels', _sale, <String, dynamic>{}).held, isEmpty, reason: 'a new part has no number');
      expect(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _number}).held, isEmpty, reason: 'a folded part');
      expect(_open('tyresWheels', _sale, <String, dynamic>{'partNumber': _number}, model: _number).held, isEmpty, reason: 'a model that says it');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the form
  group('THE FORM, an edit: the number is the model, or it is held in step 2', () {
    testWidgets('A FOLDED NUMBER: the model box holds it, step 2 does not ask it, and the save sends it as the model and the answer to nothing', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(), screen: kTallStep, openOnStep: 1);
      expect(stepTwoTitle, findsOneWidget);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsNothing, reason: 'the number is not asked in step 2');
      expect(_frame('tyresWheels', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL: the question beside it is drawn, so the absence is a finder that can see');
      await nextStep(tester, 3);
      expect(find.text('الموديل أو رقم القطعة'), findsOneWidget);
      expect(textOf(tester, 'goods-model'), _number);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.model, _number, reason: 'an untouched save of an old part now changes the model the board searches');
      expect(sent.specs, isNot(contains('partNumber')), reason: 'the source answer is dropped on a save');
      expect(wireBodyOf(sent, edit: true)['model'], _number);
    });

    testWidgets('A HELD NUMBER (the model holds another): step 2 draws it filled, step 5 keeps the model, and the save sends BOTH', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(model: 'PC200'), screen: kTallStep, openOnStep: 1);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsOneWidget, reason: 'the number is asked of this row');
      expect(find.descendant(of: _frame('tyresWheels', _sale, 'partNumber'), matching: find.text('رقم القطعة'), skipOffstage: false), findsOneWidget);
      expect(_questionText(tester, 'tyresWheels|sale|partNumber'), _number);
      await nextStep(tester, 3);
      expect(textOf(tester, 'goods-model'), 'PC200', reason: 'the model is not written over');
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.model, 'PC200');
      expect(sent.specs['partNumber'], _number, reason: 'sent back: nothing is lost');
    });

    testWidgets('A HELD NUMBER may be changed or cleared in step 2: the save sends what is there, and none when it is emptied', (WidgetTester tester) async {
      ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(model: 'PC200'), screen: kTallStep, openOnStep: 1);
      await tester.enterText(find.descendant(of: _frame('tyresWheels', _sale, 'partNumber'), matching: find.byType(TextField)), 'TR-9');
      await tester.pump();
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsOneWidget, reason: 'the question does not vanish under the cursor');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['partNumber'], 'TR-9');

      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      api = await openGoodsForm(tester, existing: _oldTyres(model: 'PC200'), screen: kTallStep, openOnStep: 1);
      await tester.enterText(find.descendant(of: _frame('tyresWheels', _sale, 'partNumber'), matching: find.byType(TextField)), '');
      await tester.pump();
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsOneWidget, reason: 'an emptied question stays drawn');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['partNumber'], anyOf(isNull, ''), reason: 'an emptied number is none');
    });

    testWidgets('A HELD NUMBER IS CHECKED: a listed word in it is marked on «رقم القطعة» in step 2 and the step does not pass', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(number: 'fuck', model: 'PC200'), screen: kTallStep, openOnStep: 1);
      await nextStep(tester);
      expect(api.updated, isEmpty);
      expect(markUnder(tester, 'spec:partNumber'), 'رقم القطعة: فيه كلمات غير لائقة، عدّل الصياغة', reason: 'the held question is checked like every other');
      expect(stepTwoTitle, findsOneWidget, reason: 'the seller is kept on step 2');
    });

    testWidgets('A MODEL THAT ALREADY SAYS THE NUMBER holds nothing: step 2 does not ask it, and the save sends the model and no number', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(model: _number), screen: kTallStep, openOnStep: 1);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsNothing);
      expect(_frame('tyresWheels', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL');
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, _number);
      expect(sentOne(api, edit: true).specs, isNot(contains('partNumber')));
    });

    testWidgets('A NUMBER OF 41 CODE POINTS IS HELD, not cut: step 2 asks it whole and the save sends it whole, the model stays empty', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(number: _astral41), screen: kTallStep, openOnStep: 1);
      expect(_questionText(tester, 'tyresWheels|sale|partNumber'), _astral41);
      await nextStep(tester, 3);
      expect(textOf(tester, 'goods-model'), '');
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, '');
      expect(sentOne(api, edit: true).specs['partNumber'], _astral41);
    });

    testWidgets('AN ATTACHMENT HIRED: the number folds through a hire too (the timed door of the opening), in the hire\'s step 5', (WidgetTester tester) async {
      final Listing old = savedListing(type: 'equipmentAttachment', offer: _rent, priceUnit: ListingPriceUnit.perDay, price: 300, specs: <String, dynamic>{...filledSpecs(_t('equipmentAttachment'), _rent), 'partNumber': 'BR-77'});
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      expect(_frame('equipmentAttachment', _rent, 'partNumber'), findsNothing);
      await nextStep(tester, 3);
      expect(find.text('الموديل أو رقم القطعة'), findsOneWidget);
      expect(textOf(tester, 'goods-model'), 'BR-77');
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, 'BR-77');
    });

    testWidgets('A DIFFERENT TYPE ENDS THE HOLD: the held number is not asked of engine parts, nor sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _oldTyres(model: 'PC200'), openOnStep: 0);
      await pickOffer(tester, 'engineParts', 'للبيع');
      await nextStep(tester);
      expect(_frame('engineParts', _sale, 'partNumber'), findsNothing);
      expect(_frame('engineParts', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL');
      await answerStepTwo(tester, 'engineParts', _sale);
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).category, 'engineParts', reason: 'CONTROL: the send is the engine parts\'');
      expect(sentOne(api, edit: true).specs, isNot(contains('partNumber')));
    });

    testWidgets('A DIFFERENT OFFER ENDS THE HOLD: a wish to buy the same part asks no number in step 2, and the answers of the sale are gone', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: _oldTyres(model: 'PC200'), openOnStep: 0);
      await tapKey(tester, 'offer-choice-wanted');
      // An edit taken to «مطلوب» says its photographs go, and asks first.
      await tester.tap(find.text('متابعة'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await nextStep(tester);
      expect(_frame('tyresWheels', _buy, 'partNumber'), findsNothing);
      expect(_frame('tyresWheels', _buy, 'fitsBrand'), findsOneWidget, reason: 'CONTROL');
    });
  });

  group('THE FORM, a draft: the same opening, the same two doors', () {
    testWidgets('A DRAFT HOLDING THE NUMBER AND NO MODEL: the box is the number, not the draft\'s empty one, and the send carries it (the draft\'s model is not read after the opening)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale, specs: <String, dynamic>{'partNumber': _number}, extra: <String, dynamic>{'model': ''}), openOnStep: 4);
      expect(find.text('الموديل أو رقم القطعة'), findsOneWidget);
      expect(textOf(tester, 'goods-model'), _number);
      await sendForm(tester);
      expect(sentOne(api).model, _number);
      expect(sentOne(api).specs, isNot(contains('partNumber')));
    });

    testWidgets('A DRAFT WHOSE MODEL IS ANOTHER HOLDS THE NUMBER: step 2 asks it, the model stays, the send carries both', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale, specs: <String, dynamic>{'partNumber': _number}, extra: <String, dynamic>{'model': 'PC200'}), screen: kTallStep, openOnStep: 1);
      expect(_questionText(tester, 'tyresWheels|sale|partNumber'), _number);
      await nextStep(tester, 3);
      expect(textOf(tester, 'goods-model'), 'PC200');
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(sent.model, 'PC200');
      expect(sent.specs['partNumber'], _number);
    });

    testWidgets('A DRAFT OF A HIRE OF AN ATTACHMENT folds too (the timed door)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('equipmentAttachment', _rent, specs: <String, dynamic>{'partNumber': 'BR-77'}, extra: <String, dynamic>{'model': ''}), openOnStep: 4);
      expect(textOf(tester, 'goods-model'), 'BR-77');
    });

    testWidgets('A NEW PART never sees the number: no question in step 2, none sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale, extra: <String, dynamic>{'model': 'PC200'}), screen: kTallStep, openOnStep: 1);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsNothing);
      expect(_frame('tyresWheels', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL');
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs, isNot(contains('partNumber')));
      expect(sentOne(api).model, 'PC200');
    });

    testWidgets('THE DRAFT IS SAVED AS IT IS READ: the folded model is in the draft the form saves on leaving', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale, specs: <String, dynamic>{'partNumber': _number}, extra: <String, dynamic>{'model': ''}), openOnStep: 4);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final String saved = (await _savedDraft())!;
      expect(saved, contains('"model":"$_number"'));
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ Q1, the draft round trip
  group('Q1, A DRAFT SAVED AND RESTORED: the number of a part is the model\'s once it folded, and the draft does not keep it', () {
    /// The form taken off the screen, as it is when the seller leaves: it saves its draft, which is read back as the next restore reads it.
    Future<Map<String, dynamic>> leave(WidgetTester tester) async {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      return jsonDecode((await _savedDraft())!) as Map<String, dynamic>;
    }

    /// The draft a build before C3 saved: the number among the answers, the model empty.
    Map<String, dynamic> preC3({String model = ''}) => _draftOf('tyresWheels', _sale, specs: <String, dynamic>{'partNumber': _number}, extra: <String, dynamic>{'model': model});

    testWidgets('(a) THE SELLER TYPES ANOTHER MODEL: the draft has the model «D6R» and no number, and the next restore asks no number and sends «D6R» with none', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: preC3(), openOnStep: 4);
      expect(textOf(tester, 'goods-model'), _number, reason: 'the number folded into the empty model');
      await typeInto(tester, 'goods-model', 'D6R');
      final Map<String, dynamic> saved = await leave(tester);
      expect(saved['model'], 'D6R');
      expect(saved['specs'], isA<Map<String, dynamic>>());
      expect((saved['specs'] as Map<String, dynamic>).keys, contains('tyreSize'), reason: 'CONTROL: the other answers are kept');
      expect((saved['specs'] as Map<String, dynamic>).keys, isNot(contains('partNumber')), reason: 'the number is the model\'s, and the model is «D6R» now');
      final ApiWrites api = await openGoodsForm(tester, draft: saved, screen: kTallStep, openOnStep: 1);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsNothing, reason: 'a new part never sees the number');
      expect(_frame('tyresWheels', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL: the question beside it is drawn');
      await nextStep(tester, 3);
      expect(textOf(tester, 'goods-model'), 'D6R');
      await sendForm(tester);
      expect(sentOne(api).model, 'D6R');
      expect(sentOne(api).specs, isNot(contains('partNumber')));
      expect(wireBodyOf(sentOne(api))['model'], 'D6R');
    });

    testWidgets('(b) THE SELLER CLEARS THE FOLDED MODEL: the draft has an empty model and no number, and the next restore does not fold it back', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: preC3(), openOnStep: 4);
      expect(textOf(tester, 'goods-model'), _number);
      await typeInto(tester, 'goods-model', '');
      final Map<String, dynamic> saved = await leave(tester);
      expect(saved['model'], '');
      expect((saved['specs'] as Map<String, dynamic>).keys, isNot(contains('partNumber')));
      final ApiWrites api = await openGoodsForm(tester, draft: saved, openOnStep: 4);
      expect(textOf(tester, 'goods-model'), '', reason: 'the number the seller emptied does not come back');
      await sendForm(tester);
      expect(sentOne(api).model, '');
      expect(sentOne(api).specs, isNot(contains('partNumber')));
    });

    testWidgets('(c) A HELD NUMBER SURVIVES THE ROUND TRIP: the draft keeps it, the next restore holds it again, asks it in step 2 and sends it with the model', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: preC3(model: 'PC200'), screen: kTallStep, openOnStep: 1);
      expect(_questionText(tester, 'tyresWheels|sale|partNumber'), _number, reason: 'held on the first restore');
      final Map<String, dynamic> saved = await leave(tester);
      expect((saved['specs'] as Map<String, dynamic>)['partNumber'], _number, reason: 'a held number is kept');
      expect(saved['model'], 'PC200');
      final ApiWrites api = await openGoodsForm(tester, draft: saved, screen: kTallStep, openOnStep: 1);
      expect(_questionText(tester, 'tyresWheels|sale|partNumber'), _number, reason: 'held again on the next one');
      await nextStep(tester, 3);
      expect(textOf(tester, 'goods-model'), 'PC200');
      await sendForm(tester);
      expect(sentOne(api).model, 'PC200');
      expect(sentOne(api).specs['partNumber'], _number);
    });

    testWidgets('(d) A HELD NUMBER THE SELLER CLEARS is kept by no draft: the next restore asks none', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: preC3(model: 'PC200'), screen: kTallStep, openOnStep: 1);
      await tester.enterText(find.descendant(of: _frame('tyresWheels', _sale, 'partNumber'), matching: find.byType(TextField)), '');
      await tester.pump();
      final Map<String, dynamic> saved = await leave(tester);
      expect((saved['specs'] as Map<String, dynamic>)['partNumber'], anyOf(isNull, isEmpty), reason: 'nothing of the number is kept');
      await openGoodsForm(tester, draft: saved, screen: kTallStep, openOnStep: 1);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsNothing);
      expect(_frame('tyresWheels', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL');
    });

    testWidgets('Q2, A DRAFT WHOSE MODEL READS LIKE THE NUMBER («p550777» for «P550777») holds nothing: step 2 asks no number and the send carries the model as typed', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale, specs: <String, dynamic>{'partNumber': 'P550777'}, extra: <String, dynamic>{'model': 'p550777'}), screen: kTallStep, openOnStep: 1);
      expect(_frame('tyresWheels', _sale, 'partNumber'), findsNothing);
      expect(_frame('tyresWheels', _sale, 'fitsBrand'), findsOneWidget, reason: 'CONTROL');
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).model, 'p550777');
      expect(sentOne(api).specs, isNot(contains('partNumber')));
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ R8
  group('R8, THE BOX COUNTS CODE POINTS, the unit the server counts', () {
    testWidgets('THE MODEL BOX takes 40 and refuses the 41st: ASCII, emoji (40 are 80 UTF-16 units), letters with a mark and Arabic with a shadda; forty LETTERS with their marks are 80 code points and are cut to 20', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale), openOnStep: 4);
      for (final (String typed, String kept, String what) in <(String, String, String)>[
        ('A' * 40, 'A' * 40, '40 ASCII'),
        ('A' * 41, 'A' * 40, '41 ASCII: the 41st is refused'),
        (_astral40, _astral40, '40 emoji: all taken (80 UTF-16 units, 40 code points)'),
        (_astral41, _astral40, '41 emoji: the 41st is refused'),
        (_marks20, _marks20, '20 letters with an acute: 40 code points, all taken'),
        (_marks21, _marks20, '21 letters with an acute: 42 code points, the 21st letter is left out whole'),
        ('é' * 40, _marks20, '40 letters with an acute (what a text field\'s own maxLength admits) are 80 code points: cut to 20'),
        (_shadda21, _shadda20, '21 Arabic letters with a shadda'),
        (_marks41, 'a' * 39, '40 letters, 41 code points: the last letter, which would be the 41st code point, is left out whole'),
      ]) {
        await typeInto(tester, 'goods-model', typed);
        expect(textOf(tester, 'goods-model'), kept, reason: what);
        expect(textOf(tester, 'goods-model').runes.length, lessThanOrEqualTo(kListingModelMaxLength), reason: '$what: never past 40 code points');
      }
    });

    testWidgets('THE BRAND BOX is bound the same way (the server\'s brand is 40 code points too)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale), openOnStep: 4);
      for (final (String typed, String kept, String what) in <(String, String, String)>[
        ('B' * 41, 'B' * 40, '41 ASCII'),
        (_astral41, _astral40, '41 emoji'),
        ('é' * 40, _marks20, '40 letters with an acute are 80 code points'),
      ]) {
        await typeInto(tester, 'goods-brand', typed);
        expect(textOf(tester, 'goods-brand'), kept, reason: what);
      }
    });

    testWidgets('WHAT THE BOX TAKES THE SERVER TAKES: a model of 40 emoji is sent as is, 40 code points on the wire', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale), openOnStep: 4);
      await typeInto(tester, 'goods-model', _astral40);
      await sendForm(tester);
      final String model = wireBodyOf(sentOne(api))['model'] as String;
      expect(model, _astral40);
      expect(model.runes.length, 40);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ the words, drawn
  group('THE WORDS, drawn in step 5: a spare part\'s box is «الموديل أو رقم القطعة» in every mode, and an excavator\'s stays «الموديل»', () {
    testWidgets('A SALE of tyres: the label, the line under it and the example', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('tyresWheels', _sale, extra: <String, dynamic>{'title': ''}), openOnStep: 4);
      expect(find.text('الموديل أو رقم القطعة'), findsOneWidget);
      expect(find.text('اختياري — مكتوب على القطعة أو علبتها'), findsOneWidget);
      expect(find.text('مثال: P550777', skipOffstage: false), findsOneWidget);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      expect(find.text('الموديل المطلوب (اختياري)', skipOffstage: false), findsNothing);
    });

    testWidgets('A HIRE of an attachment says the same', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('equipmentAttachment', _rent), openOnStep: 4);
      expect(find.text('الموديل أو رقم القطعة'), findsOneWidget);
      expect(find.text('اختياري — مكتوب على القطعة أو علبتها'), findsOneWidget);
      expect(find.text('مثال: P550777', skipOffstage: false), findsOneWidget);
    });

    testWidgets('A WISH TO BUY a part: «(اختياري)» in the label, no line, the same example', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('tyresWheels', _buy), openOnStep: 4);
      expect(find.text('الموديل أو رقم القطعة (اختياري)'), findsOneWidget);
      expect(find.text('الموديل أو رقم القطعة', skipOffstage: false), findsNothing);
      expect(find.text('اختياري — مكتوب على القطعة أو علبتها', skipOffstage: false), findsNothing, reason: 'a wish draws no line under the labels');
      expect(find.text('مثال: P550777', skipOffstage: false), findsOneWidget);
    });

    testWidgets('A WISH TO HIRE an attachment: the same wish words', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('equipmentAttachment', _wantRent), openOnStep: 4);
      expect(find.text('الموديل أو رقم القطعة (اختياري)'), findsOneWidget);
      expect(find.text('اختياري — مكتوب على القطعة أو علبتها', skipOffstage: false), findsNothing);
    });

    testWidgets('THE «أخرى» TYPES OF THE FAMILY say it too: a sale of «أخرى» of the spare parts and of «قطع غيار أخرى»', (WidgetTester tester) async {
      for (final String type in <String>['otherSpareParts', 'otherMiscSpareParts']) {
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        await openGoodsForm(tester, draft: _draftOf(type, _sale), openOnStep: 4);
        expect(find.text('الموديل أو رقم القطعة'), findsOneWidget, reason: type);
        expect(find.text('الموديل', skipOffstage: false), findsNothing, reason: type);
      }
    });

    testWidgets('CONTROL: an excavator\'s hire keeps «الموديل» with «اختياري» and «مثال: 320D», and none of the part words', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draftOf('excavator', _rent), openOnStep: 4);
      expect(find.text('الموديل'), findsOneWidget);
      expect(find.text('اختياري'), findsOneWidget);
      expect(find.text('مثال: 320D', skipOffstage: false), findsOneWidget);
      expect(find.text('الموديل أو رقم القطعة', skipOffstage: false), findsNothing);
      expect(find.text('مثال: P550777', skipOffstage: false), findsNothing);
    });
  });
}

Future<String?> _savedDraft() async {
  final SharedPreferences prefs = await SharedPreferences.getInstance();
  return prefs.getString('listingDraft|$kSeller');
}
