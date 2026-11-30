// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS B5 FIXES F2, F3, F5, F6, F9 AND F13, in the plain functions that decide them and through the form a seller walks.
//
// F2.  A hire of scaffolding, formwork or shoring published as «التركيب والفك مشمول: نعم» opens, on an edit or from a draft, with «التركيب والفك» = «مشمول» picked: the seller sees it and
//      may change it, and the published «مشمول» is not lost when the save replaces the answers. Nothing else of the old row is carried.
// F3.  The content filter covers what step 2 and step 3 send: a text answer, the text of a written «أخرى: …» and each written item of a multi-choice. Each refusal is marked on ITS field with the
//      filter's own sentence, and nothing is sent.
// F5.  One predicate decides what an ENGINE is, and drives both blocks: the engine questions of the machine block and the hire's operator, shift and fuel (the lists of types are in
//      listing_form_step_two_test.dart, by hand, by group). What is sent follows what is asked.
// F6.  A day is checked against the range its picker offers when the step is checked and when the good is sent; an old free text is kept and sent as written.
// F9.  An «أخرى» type is not called «أخرى» in step 2: «مواصفات صنفك», «أسئلة عن صنفك من {القسم}».
// F13. A price term about delivery is not asked when the delivery scope says there is none; an answer to it is not sent; the question comes back when the scope changes.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt). No `\u` escape is typed in this file: a tool that writes it turns one into the character.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show listingModeOf, listingStepTwoLine;
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/moderation/content_filter.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart' show quoteNow;

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// The filter's own sentence (content_filter.dart): what it says on the title, the description, the brand and the model of step 4, in the other forms and in a publish error. Steps 2 and 3 of the
/// goods form do NOT say it (the re-review's Arabic 2): they say [_says] under the question.
const String _filterSays = 'تعذر النشر: النص يحتوي على كلمات غير لائقة. برجاء تعديل الصياغة والمحاولة مرة أخرى.';

/// What step 2 or step 3 says under a question whose written answer the filter refuses, the label written by hand: «{label}: فيه كلمات غير لائقة، عدّل الصياغة».
String _says(String label) => '$label: فيه كلمات غير لائقة، عدّل الصياغة';
const String _listed = 'fuck';

ListingTypeSpec _t(String key) => kListingTypes[key]!;

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

Future<void> _frames(WidgetTester tester, [int n = 20]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A draft opened on the last step, whole, so the send meets only what the test put wrong.
Future<ApiWrites> _toTheSend(WidgetTester tester, String type, ListingOfferType offer, Map<String, dynamic> specs, {Map<String, dynamic> extra = const <String, dynamic>{}}) async {
  quoteNow = () => DateTime.utc(2026, 11, 27, 9);
  return openGoodsForm(tester, draft: stepTwoDraft(type, offer, specs: specs, extra: extra), screen: kTallStep, openOnStep: 4);
}

Future<void> _send(WidgetTester tester) async {
  await tester.tap(find.text('إرسال للمراجعة'));
  await _frames(tester);
}

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    session.restore();
    quoteNow = DateTime.now;
  });

  // ------------------------------------------------------------------------------------------------------------------------------ F2
  group('F2: an old «التركيب والفك مشمول: نعم» of a hire opens as «مشمول»', () {
    const List<String> shoring = <String>['scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring', 'otherShoring'];

    ListingOpening open(String type, ListingOfferType stored, Map<String, dynamic> specs) => openListingInForm(
          spec: _t(type), stored: stored, storedPriceUnit: ListingPriceUnit.perDay, unit: '', quantity: '', minOrder: '', price: '100', specs: specs, model: '');

    test('ON ALL SIX SHORING TYPES: a hire that held installationIncluded == true opens with installDismantle = «مشمول», and nothing else of the old row is carried', () {
      for (final String type in shoring) {
        final ListingOpening o = open(type, _rent, <String, dynamic>{'installationIncluded': true, 'systemType': 'فريم'});
        expect(o.specs['installDismantle'], 'مشمول', reason: type);
        expect(o.specs, <String, dynamic>{'installationIncluded': true, 'systemType': 'فريم', 'installDismantle': 'مشمول'}, reason: '$type: only the one answer is added; the rest is as it was');
      }
    });

    test('NOT WHEN IT DOES NOT APPLY: a «no», no answer, an answer already given, a sale, a wish, another group, and an old row\'s «التأجير مع مشغل» of a type with no such question', () {
      expect(open('scaffoldFrame', _rent, <String, dynamic>{'installationIncluded': false}).specs, isNot(contains('installDismantle')), reason: 'a «no» says nothing');
      expect(open('scaffoldFrame', _rent, <String, dynamic>{}).specs, isNot(contains('installDismantle')));
      expect(open('scaffoldFrame', _rent, <String, dynamic>{'installationIncluded': true, 'installDismantle': 'على المستأجر'}).specs['installDismantle'], 'على المستأجر', reason: 'the new answer wins');
      expect(open('scaffoldFrame', _rent, <String, dynamic>{'installationIncluded': true, 'installDismantle': ''}).specs['installDismantle'], 'مشمول', reason: 'an empty answer is none');
      expect(open('scaffoldFrame', _sale, <String, dynamic>{'installationIncluded': true}).specs, isNot(contains('installDismantle')), reason: 'a sale prices the installation in step 3 and asks no such question');
      expect(open('scaffoldFrame', ListingOfferType.wantedRent, <String, dynamic>{'installationIncluded': true}).specs, isNot(contains('installDismantle')), reason: 'a wish asks neither');
      expect(open('doorWood', ListingOfferType.sale, <String, dynamic>{'installationIncluded': true}).specs, isNot(contains('installDismantle')), reason: 'another group');
      for (final ListingOfferType old in <ListingOfferType>[ListingOfferType.dailyRent, ListingOfferType.weeklyRent, ListingOfferType.monthlyRent, ListingOfferType.withOperator]) {
        expect(open('scaffoldFrame', old, <String, dynamic>{'installationIncluded': true}).specs['installDismantle'], 'مشمول', reason: '${old.name} is a hire too');
      }
    });

    testWidgets('THE EDIT: «مشمول» is picked, the seller can change it, and what is sent holds the new answer and not the old yes-or-no', (WidgetTester tester) async {
      final Listing old = savedListing(
          type: 'scaffoldFrame', offer: _rent, priceUnit: ListingPriceUnit.perMonth, price: 900,
          specs: <String, dynamic>{...filledSpecs(_t('scaffoldFrame'), _rent), 'installationIncluded': true});
      final ApiWrites api = await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      final Finder scope = scopeOf('scaffoldFrame', _rent, 'installDismantle');
      expect(scope, findsOneWidget);
      expect(_picked(tester, scope, 'مشمول'), isTrue, reason: 'the published «مشمول» is silently lost');
      expect(_picked(tester, scope, 'على المستأجر'), isFalse);
      await tester.tap(inside(scope, find.widgetWithText(ChoiceChip, 'برسوم إضافية')));
      await tester.pump();
      expect(_picked(tester, scope, 'برسوم إضافية'), isTrue);
      expect(_picked(tester, scope, 'مشمول'), isFalse, reason: 'it is the seller\'s to change');
      await tester.tap(inside(scope, find.widgetWithText(ChoiceChip, 'مشمول')));
      await tester.pump();
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      final Map<String, dynamic> specs = sentOne(api, edit: true).specs;
      expect(specs['installDismantle'], 'مشمول');
      expect(specs, isNot(contains('installationIncluded')), reason: 'the old yes-or-no is not asked beside the new question, so it is not sent');
    });

    testWidgets('THE DRAFT: a draft of the same hire reopens with «مشمول» picked, too', (WidgetTester tester) async {
      await openGoodsForm(tester,
          draft: stepTwoDraft('steelFormwork', _rent, specs: <String, dynamic>{'installationIncluded': true}), screen: kTallStep, openOnStep: 1);
      expect(_picked(tester, scopeOf('steelFormwork', _rent, 'installDismantle'), 'مشمول'), isTrue);
    });

    testWidgets('A HIRE THAT SAID NOTHING has none picked', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('scaffoldFrame', _rent), screen: kTallStep, openOnStep: 1);
      expect(_picked(tester, scopeOf('scaffoldFrame', _rent, 'installDismantle'), 'مشمول'), isFalse);
    });

    testWidgets('A SALE of the same scaffolding is not given the question (its old yes-or-no is priced in step 3)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('scaffoldFrame', _sale, specs: <String, dynamic>{'installationIncluded': true}), screen: kTallStep, openOnStep: 1);
      expect(find.text('التركيب والفك', skipOffstage: false), findsNothing);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ F3
  group('F3: the content filter covers the answers step 2 and step 3 send', () {
    test('THE PLAIN FUNCTION: a text answer, the text of a written «أخرى: …» and a written item of a multi-choice are read; a declared option, a number and a boolean are not', () {
      const SpecField choice = SpecField(key: 'c', label: 'س', kind: SpecKind.choice, options: <String>['أ', 'أخرى']);
      const SpecField many = SpecField(key: 'm', label: 'س', kind: SpecKind.multiChoice, options: <String>['أ', 'ب']);
      const SpecField text = SpecField(key: 't', label: 'س', kind: SpecKind.text);
      expect(listingContentProblem(choice, 'أخرى: $_listed'), 'س: فيه كلمات غير لائقة، عدّل الصياغة');
      expect(listingContentProblem(choice, 'أخرى: ${_listed}s and more'), isNull, reason: 'whole words only, as the filter has always read: it is the filter\'s judgment, not this function\'s');
      expect(listingContentProblem(many, <String>['أ', 'أخرى: $_listed']), _says('س'));
      expect(listingContentProblem(text, _listed), _says('س'));
      expect(listingContentProblem(text, 'SN-12345'), isNull);
      expect(listingContentProblem(choice, 'أ'), isNull);
      expect(listingContentProblem(choice, 'أخرى'), isNull, reason: 'a declared plain «أخرى» is an option');
      expect(listingContentProblem(many, <String>['أ', 'ب']), isNull);
      expect(listingContentProblem(text, 12), isNull);
      expect(listingContentProblem(text, true), isNull);
      expect(listingContentProblem(text, null), isNull);
    });

    testWidgets('A WRITTEN «أخرى: …» ON A CHOICE: marked on ITS question with the filter\'s sentence, the send takes the seller back to step 2, and nothing is sent', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'sellerKind': 'أخرى: $_listed'});
      await _send(tester);
      expect(stepTwoTitle, findsOneWidget, reason: 'taken back to the step');
      expectMarked(tester, 'spec:sellerKind', _says('صفة المعلن'), banner: false);
      expect(bannerText(tester), 'الخطوة 2: ${_says('صفة المعلن')}');
      expect(api.published, isEmpty, reason: 'the good was sent');
    });

    testWidgets('THE SAME WORD AS A TEXT ANSWER: «الرقم التسلسلي (الشاصي)»', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'serialNumber': _listed});
      await _send(tester);
      expectMarked(tester, 'spec:serialNumber', _says('الرقم التسلسلي (الشاصي)'), banner: false);
      expect(bannerText(tester), 'الخطوة 2: ${_says('الرقم التسلسلي (الشاصي)')}');
      expect(api.published, isEmpty);
    });

    testWidgets('THE SAME WORD INSIDE A MULTI-CHOICE ITEM: «ملحقات»', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'attachmentsIncluded': <String>['كسارة', 'أخرى: $_listed']});
      await _send(tester);
      expectMarked(tester, 'spec:attachmentsIncluded', _says('الملحقات المرفقة'), banner: false);
      expect(api.published, isEmpty);
    });

    testWidgets('EACH MARKS ITS OWN FIELD, ALL AT ONCE, and the banner says the first; fixing one leaves the other marked', (WidgetTester tester) async {
      await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'sellerKind': 'أخرى: $_listed', 'serialNumber': _listed, 'attachmentsIncluded': <String>['أخرى: $_listed']});
      await _send(tester);
      for (final (String key, String label) in <(String, String)>[('sellerKind', 'صفة المعلن'), ('serialNumber', 'الرقم التسلسلي (الشاصي)'), ('attachmentsIncluded', 'الملحقات المرفقة')]) {
        expect(markUnder(tester, 'spec:$key'), _says(label), reason: key);
      }
      expect(markUnder(tester, 'spec:condition'), isNull, reason: 'an answer that is not text is not marked');
      await tester.enterText(find.descendant(of: scopeOf('excavator', _sale, 'serialNumber'), matching: find.byType(TextField)), 'SN-1');
      await tester.pump();
      expect(markUnder(tester, 'spec:serialNumber'), isNull, reason: 'the mark goes when its field changes');
      expect(markUnder(tester, 'spec:sellerKind'), _says('صفة المعلن'), reason: 'the others stay');
    });

    test('THE SENTENCE UNDER A QUESTION OF STEP 2 OR 3 is «{label}: فيه كلمات غير لائقة، عدّل الصياغة», and the filter\'s own sentence is unchanged where it is said (the re-review\'s Arabic 2)', () {
      const SpecField text = SpecField(key: 't', label: 'الرقم التسلسلي (الشاصي)', kind: SpecKind.text);
      expect(listingContentProblem(text, _listed), 'الرقم التسلسلي (الشاصي): فيه كلمات غير لائقة، عدّل الصياغة');
      expect(listingContentProblem(text, _listed), isNot(_filterSays), reason: 'the filter\'s «تعذر النشر» is not what a question of step 2 or 3 says');
      expect(ContentFilter.rejectionReason(_listed), _filterSays, reason: 'the filter\'s own sentence: the title and the description of step 4, the other forms, a publish error');
      expect(ContentFilter.rejectionReasonForAll(<String?>['ordinary', _listed]), _filterSays);
    });

    testWidgets('STEP 4 KEEPS THE FILTER\'S OWN SENTENCE: a listed word in «الماركة» is marked with «تعذر النشر: …», not with the sentence of steps 2 and 3', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{}, extra: <String, dynamic>{'brand': _listed});
      await _send(tester);
      expectMarked(tester, 'brand', _filterSays);
      expect(api.published, isEmpty, reason: 'the good was sent');
    });

    testWidgets('CONTROL: the same answers with ordinary words are sent', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'sellerKind': 'أخرى: مالك الموقع', 'serialNumber': 'SN-12345', 'attachmentsIncluded': <String>['كسارة', 'أخرى: مكنسة']});
      await tester.tap(find.text('إرسال للمراجعة'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(seconds: 5));
      expect(sentOne(api).specs['sellerKind'], 'أخرى: مالك الموقع');
    });

    testWidgets('STEP 3: a written «أخرى» on «طريقة السداد» is marked in step 3, and the send says «الخطوة 3»', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'paymentTerms': 'أخرى: $_listed'});
      await _send(tester);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expectMarked(tester, 'spec:paymentTerms', _says('طريقة السداد'), banner: false);
      expect(bannerText(tester), 'الخطوة 3: ${_says('طريقة السداد')}');
      expect(api.published, isEmpty);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ F5
  group('F5: what is sent follows what is asked of an engine', () {
    const Map<String, dynamic> engineAnswers = <String, dynamic>{'operatingHours': 1200, 'powerSource': 'ديزل', 'serialNumber': 'SN-1', 'hercRegistered': true};
    const Map<String, dynamic> restOfBlock = <String, dynamic>{'maintenanceStatus': 'غير معروف', 'ownershipDoc': 'فاتورة شراء', 'manufactureYear': 2020};

    test('A SALE OF SCAFFOLDING, A CARAVAN AND A SURVEY INSTRUMENT sends the four questions that are not an engine\'s and none of the four that are, whatever a draft held', () {
      for (final String type in <String>['scaffoldFrame', 'portableCabin', 'surveyEquipment', 'otherShoring']) {
        final Map<String, dynamic> sent = specsToSend(_t(type), _sale, 'وحدة', <String, dynamic>{...engineAnswers, ...restOfBlock});
        for (final String k in engineAnswers.keys) {
          expect(sent, isNot(contains(k)), reason: '$type: «$k» describes an engine');
        }
        for (final String k in restOfBlock.keys) {
          expect(sent, contains(k), reason: '$type: «$k» is asked of the whole family');
        }
      }
    });

    test('AN EXCAVATOR sends all of it, and a hire of a caravan sends no operator, shift or fuel', () {
      expect(specsToSend(_t('excavator'), _sale, 'وحدة', <String, dynamic>{...engineAnswers, ...restOfBlock}).keys.toSet(), <String>{...engineAnswers.keys, ...restOfBlock.keys});
      final Map<String, dynamic> hire = specsToSend(_t('portableCabin'), _rent, '', <String, dynamic>{'withOperator': 'مع مشغل', 'shiftHours': 8, 'fuelResponsibility': 'المؤجر', 'minRentalPeriod': 'شهر'});
      expect(hire.keys.toSet(), <String>{'minRentalPeriod'});
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ F6
  group('F6: a day answer is checked against the range its picker offers', () {
    final DateTime today = DateTime.utc(2026, 11, 27);
    List<SpecField> asked(String type, ListingOfferType offer) => askedInStepTwo(_t(type), offer);

    List<String> problems(String type, ListingOfferType offer, Map<String, dynamic> specs) => <String>[for (final ListingProblem p in listingDayProblems(asked(type, offer), specs, today)) '${p.field}|${p.message}'];

    test('THE SENTENCE: «{label}: اختر يومًا بين {from} و{to}، أو امسح اليوم», the two ends in the app\'s day words with their years', () {
      expect(problems('excavator', _buy, <String, dynamic>{'neededByDate': '2026-10-01'}),
          <String>['spec:neededByDate|مطلوب قبل تاريخ: اختر يومًا بين 27 نوفمبر 2026 و27 نوفمبر 2028، أو امسح اليوم']);
      expect(problems('excavator', _sale, <String, dynamic>{'inspectionValidTo': '2046-01-01'}),
          <String>['spec:inspectionValidTo|صلاحية شهادة الفحص الدوري: اختر يومًا بين 27 نوفمبر 2024 و27 نوفمبر 2036، أو امسح اليوم']);
      expect(problems('cement', _sale, <String, dynamic>{'batchDate': '2026-11-28'}),
          <String>['spec:batchDate|تاريخ الإنتاج أو التشغيلة: اختر يومًا بين 27 نوفمبر 2011 و27 نوفمبر 2026، أو امسح اليوم']);
    });

    test('BOTH ENDS ARE IN, ONE DAY OUTSIDE EACH IS OUT (written by hand, for each of the three days)', () {
      const List<(String, ListingOfferType, String, String, String)> edges = <(String, ListingOfferType, String, String, String)>[
        ('cement', ListingOfferType.sale, 'batchDate', '2011-11-27', '2026-11-27'),
        ('excavator', ListingOfferType.sale, 'inspectionValidTo', '2024-11-27', '2036-11-27'),
        ('excavator', ListingOfferType.wantedBuy, 'neededByDate', '2026-11-27', '2028-11-27'),
      ];
      const List<String> before = <String>['2011-11-26', '2024-11-26', '2026-11-26'];
      const List<String> after = <String>['2026-11-28', '2036-11-28', '2028-11-28'];
      for (int i = 0; i < edges.length; i++) {
        final (String type, ListingOfferType offer, String key, String first, String last) = edges[i];
        expect(problems(type, offer, <String, dynamic>{key: first}), isEmpty, reason: '$key $first is the first day');
        expect(problems(type, offer, <String, dynamic>{key: last}), isEmpty, reason: '$key $last is the last day');
        expect(problems(type, offer, <String, dynamic>{key: before[i]}), hasLength(1), reason: '$key ${before[i]}');
        expect(problems(type, offer, <String, dynamic>{key: after[i]}), hasLength(1), reason: '$key ${after[i]}');
      }
    });

    test('AN OLD FREE TEXT (not YYYY-MM-DD), an empty answer, no answer and a wrong shape are never marked: they are kept and sent as written', () {
      for (final Object? text in <Object?>['دفعة يناير الماضي', 'ينتهي بعد سنتين', '٢٠٤٦-٠١-٠١', '2046-13-45', '2046/01/01', '', '   ', null, 5, true]) {
        expect(problems('excavator', _sale, <String, dynamic>{'inspectionValidTo': text}), isEmpty, reason: '$text');
      }
      expect(specsToSend(_t('excavator'), _sale, 'وحدة', <String, dynamic>{'inspectionValidTo': 'ينتهي بعد سنتين'})['inspectionValidTo'], 'ينتهي بعد سنتين');
    });

    test('A DAY THE MODE DOES NOT ASK is not checked (a draft that became a sale holds a wish\'s needed-by day)', () {
      expect(problems('excavator', _sale, <String, dynamic>{'neededByDate': '2020-01-01'}), isEmpty);
    });

    testWidgets('A DRAFT\'S PAST «مطلوب قبل تاريخ»: marked on its field with the sentence, the send takes the seller back to step 2, and nothing is sent', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _buy, <String, dynamic>{'neededByDate': '2026-10-01'});
      await _send(tester);
      expect(stepTwoTitle, findsOneWidget);
      expectMarked(tester, 'spec:neededByDate', 'مطلوب قبل تاريخ: اختر يومًا بين 27 نوفمبر 2026 و27 نوفمبر 2028، أو امسح اليوم', banner: false);
      expect(bannerText(tester), 'الخطوة 2: مطلوب قبل تاريخ: اختر يومًا بين 27 نوفمبر 2026 و27 نوفمبر 2028، أو امسح اليوم');
      expect(api.published, isEmpty);
    });

    testWidgets('AN INSPECTION DATE PAST THE UPPER END: marked; the clear button takes it away, the mark goes, and the good is sent without it', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'inspectionValidTo': '2046-01-01'});
      await _send(tester);
      expectMarked(tester, 'spec:inspectionValidTo', 'صلاحية شهادة الفحص الدوري: اختر يومًا بين 27 نوفمبر 2024 و27 نوفمبر 2036، أو امسح اليوم', banner: false);
      await tester.tap(find.byKey(const ValueKey<String>('goods-date-clear-inspectionValidTo')));
      await tester.pump();
      expect(markUnder(tester, 'spec:inspectionValidTo'), isNull, reason: 'the mark goes when its field changes');
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs, isNot(contains('inspectionValidTo')));
    });

    testWidgets('AN EDIT THAT LOADED A DAY OUTSIDE THE RANGE marks it when the step is checked, too, and a day inside is not marked', (WidgetTester tester) async {
      quoteNow = () => DateTime.utc(2026, 11, 27, 9);
      final Listing old = savedListing(
          type: 'excavator', offer: _sale, priceUnit: ListingPriceUnit.total, unit: 'وحدة', quantity: 1, price: 250000,
          specs: <String, dynamic>{...filledSpecs(_t('excavator'), _sale), 'inspectionValidTo': '2046-01-01'});
      await openGoodsForm(tester, existing: old, screen: kTallStep, openOnStep: 1);
      await nextStep(tester);
      expectMarked(tester, 'spec:inspectionValidTo', 'صلاحية شهادة الفحص الدوري: اختر يومًا بين 27 نوفمبر 2024 و27 نوفمبر 2036، أو امسح اليوم');
      expect(stepTwoTitle, findsOneWidget, reason: 'the step does not move on');
    });

    testWidgets('AN OLD FREE-TEXT DATE IS NOT MARKED, and is sent as written; a day inside the range is sent as it is', (WidgetTester tester) async {
      final ApiWrites api = await _toTheSend(tester, 'excavator', _sale, <String, dynamic>{'inspectionValidTo': 'ينتهي بعد سنتين'});
      await tester.tap(find.text('إرسال للمراجعة'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.pump(const Duration(seconds: 5));
      expect(sentOne(api).specs['inspectionValidTo'], 'ينتهي بعد سنتين');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ F9
  group('F9: an «أخرى» type is not called «أخرى» in step 2', () {
    // The 27 «أخرى» types and the label of the group each is in, written out by hand (the catalogue's own words).
    const Map<String, String> groupOfOther = <String, String>{
      'otherBinders': 'الأسمنت والروابط',
      'otherMetals': 'الحديد والمعادن',
      'otherMasonry': 'الطوب والبلوك والخرسانة',
      'otherAggregates': 'الرمل والحصى والردم',
      'otherInsulation': 'العزل والتكسية',
      'otherTiles': 'البلاط والسيراميك والرخام',
      'otherSanitary': 'الأدوات الصحية والسباكة',
      'otherElectrical': 'الكهرباء والإنارة',
      'otherPipes': 'الأنابيب وشبكات المياه',
      'otherOpenings': 'الأبواب والنوافذ والزجاج',
      'otherFinishes': 'الدهانات والتشطيبات',
      'otherWood': 'الأخشاب والألواح',
      'otherHeavyEquipment': 'المعدات الثقيلة',
      'otherLiftingEquipment': 'الرافعات والمنصات',
      'otherSiteEquipment': 'معدات الموقع',
      'otherTransport': 'معدات النقل',
      'otherShoring': 'السقالات والشدات',
      'otherTools': 'العدد والأدوات',
      'otherSafety': 'السلامة والحماية',
      'otherSpareParts': 'قطع الغيار والملحقات',
      'otherMiscMaterials': 'مواد أخرى',
      'otherMiscEquipment': 'معدات أخرى',
      'otherMiscTools': 'عدد وأدوات أخرى',
      'otherMiscSpareParts': 'قطع غيار أخرى',
      'otherBuildingSystems': 'أنظمة المباني',
      'otherPlantEquipment': 'معدات الإنتاج والرصف',
      'otherMiscGeneral': 'غير مصنّف',
    };

    test('ALL 27: the title is «مواصفات صنفك» and the line speaks of «صنفك من {القسم}», the group the type is in; no other type changes', () {
      expect(groupOfOther.length, 27);
      expect(<String>{for (final ListingTypeSpec t in kListingTypes.values) if (t.label == 'أخرى') t.key}, groupOfOther.keys.toSet());
      for (final MapEntry<String, String> e in groupOfOther.entries) {
        expect(_t(e.key).group.label, e.value, reason: '${e.key}: the group\'s label moved');
        expect(listingStepTwoTitle(_t(e.key)), 'مواصفات صنفك', reason: e.key);
        // «غير مصنّف» names no section: its «أخرى» type speaks of «صنفك» alone (the lead, 27 Nov).
        expect(listingStepTwoSubject(_t(e.key)), e.key == 'otherMiscGeneral' ? 'صنفك' : 'صنفك من ${e.value}', reason: e.key);
      }
      for (final ListingTypeSpec t in kListingTypes.values) {
        if (groupOfOther.containsKey(t.key)) continue;
        expect(listingStepTwoTitle(t), 'مواصفات ${t.label}', reason: t.key);
        expect(listingStepTwoSubject(t), t.label, reason: t.key);
      }
    });

    test('A GROUP THAT IS ITSELF «أخرى», OR STARTS WITH IT, is not said: «أسئلة عن صنفك»', () {
      expect(listingOtherTypeSubject('أخرى'), 'صنفك');
      expect(listingOtherTypeSubject('أخرى (مواد)'), 'صنفك');
      expect(listingOtherTypeSubject('  أخرى '), 'صنفك');
      expect(listingOtherTypeSubject(''), 'صنفك');
      expect(listingOtherTypeSubject('مواد أخرى'), 'صنفك من مواد أخرى', reason: 'a group that only ends with it is a name like any other');
      expect(listingOtherTypeSubject('غير مصنّف'), 'صنفك', reason: '«من غير مصنّف» tells the seller nothing');
      expect(listingOtherTypeSubject(' غير مصنّف '), 'صنفك');
      expect(listingOtherTypeSubject('غير مصنّفة'), 'صنفك من غير مصنّفة', reason: 'only that one label, not a prefix');
    });

    test('THE REST OF THE HEADER LINE IS UNCHANGED, in all three wordings', () {
      const String s = 'صنفك من السقالات والشدات';
      expect(listingStepTwoLine(listingModeOf(_sale), s, anyRequired: true), 'أسئلة عن $s. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك');
      expect(listingStepTwoLine(listingModeOf(_buy), s, anyRequired: false), 'أسئلة عن $s. كلها اختيارية، وتساعد البائعين على فهم ما تحتاجه');
      expect(listingStepTwoLine(listingModeOf(_buy), s, anyRequired: true), 'أسئلة عن $s. المعلَّم بـ * مطلوب، والباقي اختياري ويساعد البائعين على فهم ما تحتاجه');
    });

    testWidgets('IN THE FORM, a HIRE: the title and the line', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherShoring', _rent));
      expect(find.text('مواصفات صنفك'), findsOneWidget);
      expect(find.text('أسئلة عن صنفك من السقالات والشدات. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك'), findsOneWidget);
      expect(find.text('مواصفات أخرى'), findsNothing);
    });

    testWidgets('IN THE FORM, a SALE: the line', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherShoring', _sale));
      expect(find.text('مواصفات صنفك'), findsOneWidget);
      expect(find.text('أسئلة عن صنفك من السقالات والشدات. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك'), findsOneWidget);
    });

    testWidgets('IN THE FORM, a WISH: the line (the «حدد الصنف» question is required of it)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('otherShoring', _wantRent));
      expect(find.text('أسئلة عن صنفك من السقالات والشدات. المعلَّم بـ * مطلوب، والباقي اختياري ويساعد البائعين على فهم ما تحتاجه'), findsOneWidget);
    });

    testWidgets('A TYPE THAT IS NOT «أخرى» is worded as it was: «مواصفات الأسمنت…» (cement), «أسئلة عن …»', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('scaffoldFrame', _rent));
      expect(find.text('مواصفات سقالات معدنية'), findsOneWidget);
      expect(find.text('أسئلة عن سقالات معدنية. المعلَّم بـ * مطلوب، والباقي يزيد وضوح إعلانك'), findsOneWidget);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ F13
  group('F13: a price term about delivery is not asked when the scope says there is none', () {
    Map<String, dynamic> specs(String scope, {Map<String, dynamic> more = const <String, dynamic>{}}) => <String, dynamic>{'deliveryScope': scope, ...more};
    List<String> terms(String type, ListingOfferType offer, Map<String, dynamic> s) => <String>[for (final SpecField f in priceTermFieldsFor(_t(type), offer, s)) f.key];

    test('THE PLAIN FUNCTION: a hire with «بدون توصيل» is not asked «النقل إلى الموقع مشمول»; a sale with it is not asked «السعر شامل التوصيل»; each comes back with another scope', () {
      expect(terms('excavator', _rent, specs('بدون توصيل')), <String>['rentDeposit', 'paymentTerms']);
      expect(terms('excavator', _rent, specs('داخل المدينة')), <String>['transportIncluded', 'rentDeposit', 'paymentTerms']);
      expect(terms('excavator', _rent, <String, dynamic>{}), <String>['transportIncluded', 'rentDeposit', 'paymentTerms'], reason: 'no scope said yet: it is not «none»');
      expect(terms('cement', _sale, specs('بدون توصيل')), <String>['paymentTerms']);
      expect(terms('cement', _sale, specs('داخل المنطقة')), <String>['deliveryIncluded', 'paymentTerms']);
      expect(deliveryIsNone(specs('بدون توصيل')), isTrue);
      expect(deliveryIsNone(specs(' بدون توصيل ')), isTrue);
      expect(deliveryIsNone(specs('داخل المدينة')), isFalse);
      expect(deliveryIsNone(<String, dynamic>{}), isFalse);
      expect(deliveryIsNone(<String, dynamic>{'deliveryScope': 5}), isFalse);
    });

    test('AN ANSWER TO THE HIDDEN TERM IS NOT SENT, whatever a draft held, and is sent once the scope offers delivery', () {
      expect(specsToSend(_t('excavator'), _rent, '', specs('بدون توصيل', more: <String, dynamic>{'transportIncluded': true, 'rentDeposit': 500})), <String, dynamic>{'deliveryScope': 'بدون توصيل', 'rentDeposit': 500});
      expect(specsToSend(_t('excavator'), _rent, '', specs('داخل المدينة', more: <String, dynamic>{'transportIncluded': true})), <String, dynamic>{'deliveryScope': 'داخل المدينة', 'transportIncluded': true});
      // Cement sold by the bag always sends its packaging («كيس»), which is none of this.
      expect(specsToSend(_t('cement'), _sale, 'كيس', specs('بدون توصيل', more: <String, dynamic>{'deliveryIncluded': true})), <String, dynamic>{'deliveryScope': 'بدون توصيل', 'packaging': 'كيس'});
      expect(specsToSend(_t('cement'), _sale, 'كيس', specs('داخل المدينة', more: <String, dynamic>{'deliveryIncluded': true})), <String, dynamic>{'deliveryScope': 'داخل المدينة', 'deliveryIncluded': true, 'packaging': 'كيس'});
    });

    testWidgets('A HIRE IN THE FORM: «نطاق الخدمة» = «بدون توصيل» leaves step 3 without «السعر شامل النقل إلى الموقع»; another scope brings the question back', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('excavator', _rent, specs: specs('بدون توصيل')), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — مدة الإيجار والسعر'), findsOneWidget);
      expect(find.text('السعر شامل النقل إلى الموقع'), findsNothing);
      expect(find.text('مبلغ التأمين (الضمان)'), findsOneWidget, reason: 'CONTROL: the other terms of the hire are asked');
      await prevStep(tester);
      await tester.tap(inside(scopeOf('excavator', _rent, 'deliveryScope'), find.widgetWithText(ChoiceChip, 'داخل المدينة')));
      await tester.pump();
      await nextStep(tester);
      expect(find.text('السعر شامل النقل إلى الموقع'), findsOneWidget, reason: 'the question comes back when the scope changes');
    });

    testWidgets('A SALE IN THE FORM: «نطاق التوصيل» = «بدون توصيل» leaves step 3 without «السعر شامل التوصيل»; another scope brings the question back', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: stepTwoDraft('cement', _sale, specs: specs('بدون توصيل'), extra: <String, dynamic>{'unit': 'كيس', 'quantity': '10'}), screen: kTallStep, openOnStep: 2);
      expect(find.text('الخطوة 3 من 5 — الكمية والسعر'), findsOneWidget);
      expect(find.text('طريقة السداد'), findsOneWidget, reason: 'CONTROL: step 3 drew its price terms');
      expect(find.text('السعر شامل التوصيل'), findsNothing);
      await prevStep(tester);
      await tester.tap(inside(scopeOf('cement', _sale, 'deliveryScope'), find.widgetWithText(ChoiceChip, 'داخل المدينة')));
      await tester.pump();
      await nextStep(tester);
      expect(find.text('السعر شامل التوصيل'), findsOneWidget);
    });

    testWidgets('WHAT IS SENT FROM THE FORM: a hire that held a «yes» to the transport and then said «بدون توصيل» sends no transport term', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          draft: stepTwoDraft('excavator', _rent, specs: specs('بدون توصيل', more: <String, dynamic>{'transportIncluded': true})), screen: kTallStep, openOnStep: 4);
      await sendForm(tester);
      expect(sentOne(api).specs, isNot(contains('transportIncluded')));
      expect(sentOne(api).specs['deliveryScope'], 'بدون توصيل');
    });
  });
}
