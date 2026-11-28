// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// STEP 5 OF THE PUBLISH FORM FOLLOWS THE MODE (goods plan B6; PLAN.md §3.5, §10, §11, pathwalk finding 32): the title's example, the description's line, «الماركة» and «الموديل» (asked only of what has models), and
// the photographs (a sale and a hire, never a wish). Every sentence is written out here from the plan, never read from the code under test. `hitTestWarningShouldBeFatal` is on, so a tap that misses fails the test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show ListingMode;
import 'package:real_state/data/models/listing_model.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// The three sentences of the description's line, the two of the brand's, and the four examples, written out from §3.5.
const String _descSale = 'اشرح حالة المعروض ومصدره وما يميّزه';
const String _descRent = 'اذكر حالة المعدة وشروط التأجير وما يشمله السعر';
const String _descWant = 'اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم';
const String _brandSale = 'اختياري — المشترون يبحثون بها';
const String _brandRent = 'اختياري — المستأجرون يبحثون بها';
const String _egMaterials = 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض';
const String _egEquipment = 'بوكلين كاتربيلر 320D موديل 2018';
const String _egTools = 'مطرقة هيلتي TE 70 بحالة ممتازة';
const String _egRent = 'بوبكات للإيجار بالساعة مع مشغّل';
const String _egBuy = 'مطلوب 50 طن حديد تسليح 16 مم';
const String _egWantRent = 'مطلوب كرين 50 طن للإيجار شهرًا';
const String _photosHint = 'صورة واحدة على الأقل وحتى 10، صور واضحة تسرّع اعتماد العرض';

/// What step 5 said before the mode decided it: none of it may be on the screen.
const List<String> _oldWords = <String>[
  'اختياري — لكنه ما يقنع المشتري بمراسلتك',
  'اشرح حالة المعروض، مصدره، وما يميّزه…',
  'اختياري — لكن المشترين يبحثون بها',
  'مثال: أسمنت مقاوم — أسمنت اليمامة، توصيل للرياض',
  'صورة واحدة على الأقل وحتى 10 — صور واضحة تسرّع اعتماد العرض',
];

final Finder _header = find.text('الخطوة 5 من 5 — العنوان والصور');

Future<String?> _savedDraft() async => (await SharedPreferences.getInstance()).getString('listingDraft|$kSeller');

/// A draft of [type] under [offer] with a valid step 3, an EMPTY title (so the example the box shows is on screen), and [photo] or none.
Map<String, dynamic> _draft(String type, ListingOfferType offer, {String title = '', bool photo = true, Map<String, dynamic> extra = const <String, dynamic>{}}) => stepTwoDraft(
      type,
      offer,
      extra: <String, dynamic>{
        ...placeAndTitleDraft(title: title, photo: photo),
        if (!photo) 'images': <Map<String, String>>[],
        if (offer == _sale || offer == _buy) ...<String, dynamic>{'unit': kListingTypes[type]!.units.first, 'quantity': '5'},
        ...extra,
      },
    );

void _expectDescription(String line) {
  expect(find.text('الوصف'), findsOneWidget);
  for (final String other in <String>[_descSale, _descRent, _descWant]) {
    expect(find.text(other, skipOffstage: false), other == line ? findsOneWidget : findsNothing, reason: other);
  }
}

void _expectBrand(String label, String? hint) {
  expect(find.text(label), findsOneWidget, reason: 'the label «$label»');
  for (final String other in <String>['الماركة', 'الماركة المطلوبة (اختياري)']) {
    if (other != label) expect(find.text(other, skipOffstage: false), findsNothing, reason: other);
  }
  for (final String other in <String>[_brandSale, _brandRent]) {
    expect(find.text(other, skipOffstage: false), other == hint ? findsOneWidget : findsNothing, reason: other);
  }
}

void _expectExample(String example) {
  for (final String other in <String>[_egMaterials, _egEquipment, _egTools, _egRent, _egBuy, _egWantRent]) {
    expect(find.text('مثال: $other', skipOffstage: false), other == example ? findsOneWidget : findsNothing, reason: other);
  }
}

void _expectPhotos(bool drawn) {
  expect(find.text('صور المعروض', skipOffstage: false), drawn ? findsOneWidget : findsNothing);
  expect(find.text(_photosHint, skipOffstage: false), drawn ? findsOneWidget : findsNothing);
}

void _expectNoOldWords() {
  for (final String old in _oldWords) {
    expect(find.text(old, skipOffstage: false), findsNothing, reason: old);
  }
}

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  group('THE WORDS, one function per thing (§3.5)', () {
    test('the title\'s line is one sentence for every mode', () {
      expect(kListingTitleHint, 'سطر واحد يظهر على البطاقة');
    });

    test('listingTitleExample: a sale gives the example of its family, in the plan\'s words', () {
      expect(listingTitleExample(ListingFamily.materials, ListingMode.sale), 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض');
      expect(listingTitleExample(ListingFamily.equipment, ListingMode.sale), 'بوكلين كاتربيلر 320D موديل 2018');
      expect(listingTitleExample(ListingFamily.tools, ListingMode.sale), 'مطرقة هيلتي TE 70 بحالة ممتازة');
      expect(listingTitleExample(ListingFamily.spareParts, ListingMode.sale), 'مطرقة هيلتي TE 70 بحالة ممتازة');
    });

    test('listingTitleExample: the «أخرى» family, which is none of the three kinds, is shown the tool\'s example, not the cement', () {
      expect(listingTitleExample(ListingFamily.other, ListingMode.sale), 'مطرقة هيلتي TE 70 بحالة ممتازة');
    });

    test('listingTitleExample: a hire has one example whatever the family', () {
      for (final ListingFamily family in ListingFamily.values) {
        expect(listingTitleExample(family, ListingMode.rent), 'بوبكات للإيجار بالساعة مع مشغّل', reason: family.name);
      }
    });

    test('listingTitleExample: a wish to buy and a wish to rent each have theirs, whatever the family', () {
      for (final ListingFamily family in ListingFamily.values) {
        expect(listingTitleExample(family, ListingMode.wantedBuy), 'مطلوب 50 طن حديد تسليح 16 مم', reason: family.name);
        expect(listingTitleExample(family, ListingMode.wantedRent), 'مطلوب كرين 50 طن للإيجار شهرًا', reason: family.name);
      }
    });

    test('listingTitleExample: with no offer picked yet it is the sale\'s of the family', () {
      expect(listingTitleExample(ListingFamily.materials, null), 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض');
      expect(listingTitleExample(ListingFamily.equipment, null), 'بوكلين كاتربيلر 320D موديل 2018');
    });

    test('listingDescriptionHint: three sentences, one per kind of offer, and not the old «يقنع المشتري»', () {
      expect(listingDescriptionHint(ListingMode.sale), 'اشرح حالة المعروض ومصدره وما يميّزه');
      expect(listingDescriptionHint(ListingMode.rent), 'اذكر حالة المعدة وشروط التأجير وما يشمله السعر');
      expect(listingDescriptionHint(ListingMode.wantedBuy), 'اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم');
      expect(listingDescriptionHint(ListingMode.wantedRent), 'اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم');
      expect(listingDescriptionHint(null), 'اشرح حالة المعروض ومصدره وما يميّزه');
      for (final ListingMode m in ListingMode.values) {
        expect(listingDescriptionHint(m), isNot(contains('يقنع')), reason: m.name);
      }
    });

    test('listingBrandWords: the buyers look for it in a sale, the hirers in a hire, and a wish says «المطلوبة (اختياري)» in its label with no line', () {
      expect(listingBrandWords(ListingMode.sale), (label: 'الماركة', hint: 'اختياري — المشترون يبحثون بها'));
      expect(listingBrandWords(ListingMode.rent), (label: 'الماركة', hint: 'اختياري — المستأجرون يبحثون بها'));
      expect(listingBrandWords(ListingMode.wantedBuy), (label: 'الماركة المطلوبة (اختياري)', hint: null));
      expect(listingBrandWords(ListingMode.wantedRent), (label: 'الماركة المطلوبة (اختياري)', hint: null));
      expect(listingBrandWords(null), (label: 'الماركة', hint: 'اختياري — المشترون يبحثون بها'));
    });

    test('listingModelWords: «الموديل», and «الموديل المطلوب (اختياري)» for a wish', () {
      expect(listingModelWords(ListingMode.sale), (label: 'الموديل', hint: 'اختياري'));
      expect(listingModelWords(ListingMode.rent), (label: 'الموديل', hint: 'اختياري'));
      expect(listingModelWords(ListingMode.wantedBuy), (label: 'الموديل المطلوب (اختياري)', hint: null));
      expect(listingModelWords(ListingMode.wantedRent), (label: 'الموديل المطلوب (اختياري)', hint: null));
      expect(listingModelWords(null), (label: 'الموديل', hint: 'اختياري'));
    });

    test('listingAsksPhotos: a sale and a hire, never a wish', () {
      expect(listingAsksPhotos(ListingMode.sale), isTrue);
      expect(listingAsksPhotos(ListingMode.rent), isTrue);
      expect(listingAsksPhotos(ListingMode.wantedBuy), isFalse);
      expect(listingAsksPhotos(ListingMode.wantedRent), isFalse);
      expect(listingAsksPhotos(null), isTrue, reason: 'with no offer yet the form asks what a sale asks');
    });

    test('listingPhotosHint: one at least and ten at most, in the plan\'s sentence (a comma, not a dash)', () {
      expect(kMinListingImages, 1);
      expect(kMaxListingImages, 10);
      expect(listingPhotosHint(), 'صورة واحدة على الأقل وحتى 10، صور واضحة تسرّع اعتماد العرض');
    });
  });

  group('«الموديل»: which types are asked it (§3.5, F32)', () {
    /// Every type of each group, by hand: the three groups of the materials that are asked it, and what of the materials is not.
    List<String> typesOf(ListingGroup g) => <String>[for (final ListingTypeSpec t in kListingTypes.values) if (t.group == g) t.key];

    test('equipment, tools and spare parts: every type of every group of those families is asked', () {
      int asked = 0;
      for (final ListingTypeSpec t in kListingTypes.values) {
        const Set<ListingFamily> askedFamilies = <ListingFamily>{ListingFamily.equipment, ListingFamily.tools, ListingFamily.spareParts};
        if (!askedFamilies.contains(t.group.family)) continue;
        expect(listingAsksModel(t), isTrue, reason: '${t.key} (${t.group.name})');
        asked++;
      }
      expect(asked, 71, reason: 'counted from the catalogue by hand: 48 of equipment, 13 of tools, 10 of spare parts');
    });

    test('electrical, sanitary and building-systems goods: every type of those three groups is asked', () {
      for (final (ListingGroup g, int count) in <(ListingGroup, int)>[(ListingGroup.electrical, 8), (ListingGroup.sanitary, 6), (ListingGroup.buildingSystems, 5)]) {
        expect(typesOf(g), hasLength(count), reason: g.name);
        for (final String key in typesOf(g)) {
          expect(listingAsksModel(kListingTypes[key]!), isTrue, reason: '$key (${g.name})');
        }
      }
      expect(listingAsksModel(kListingTypes['generatorSet']!), isTrue, reason: 'a generator is electrical');
    });

    test('NEVER of sand, cement and the rest of the materials: every type of every other group of the family says no', () {
      const Set<ListingGroup> asked = <ListingGroup>{ListingGroup.electrical, ListingGroup.sanitary, ListingGroup.buildingSystems};
      int refused = 0;
      for (final ListingTypeSpec t in kListingTypes.values) {
        if (t.group.family != ListingFamily.materials || asked.contains(t.group)) continue;
        expect(listingAsksModel(t), isFalse, reason: '${t.key} (${t.group.name})');
        refused++;
      }
      expect(refused, 55, reason: 'counted from the catalogue by hand: the other 11 groups of the materials');
      for (final String key in <String>['cement', 'rebar', 'readyMixConcrete']) {
        expect(listingAsksModel(kListingTypes[key]!), isFalse, reason: key);
      }
    });

    test('the groups that are not asked, by name: sand, cement, steel, blocks, tiles, pipes, doors, paint, wood, insulation', () {
      for (final ListingGroup g in <ListingGroup>[
        ListingGroup.aggregates, ListingGroup.binders, ListingGroup.metals, ListingGroup.masonry, ListingGroup.tiles,
        ListingGroup.pipes, ListingGroup.openings, ListingGroup.finishes, ListingGroup.wood, ListingGroup.insulation, ListingGroup.miscMaterials,
      ]) {
        expect(typesOf(g), isNotEmpty, reason: g.name);
        for (final String key in typesOf(g)) {
          expect(listingAsksModel(kListingTypes[key]!), isFalse, reason: '$key (${g.name})');
        }
      }
    });

    test('the «أخرى» family, which names no kind, is not asked', () {
      expect(typesOf(ListingGroup.miscGeneral), isNotEmpty);
      for (final String key in typesOf(ListingGroup.miscGeneral)) {
        expect(listingAsksModel(kListingTypes[key]!), isFalse, reason: key);
      }
    });

    test('the three groups of the materials, by name', () {
      expect(kModelAskedMaterialGroups, <ListingGroup>{ListingGroup.electrical, ListingGroup.sanitary, ListingGroup.buildingSystems});
    });
  });

  group('«الموديل» that a good already holds is shown, and sent, so that it is not lost where nobody sees it (§10)', () {
    final ListingTypeSpec sand = kListingTypes['sand']!;
    final ListingTypeSpec generator = kListingTypes['generatorSet']!;

    test('a type that asks it shows it, held or not', () {
      expect(listingShowsModel(generator, held: false), isTrue);
      expect(listingShowsModel(generator, held: true), isTrue);
    });

    test('a type that does not ask it shows it only when the good holds one', () {
      expect(listingShowsModel(sand, held: false), isFalse);
      expect(listingShowsModel(sand, held: true), isTrue);
    });

    test('what is sent: the box\'s trimmed text when the box is drawn, nothing when it is not (whatever was typed)', () {
      expect(listingModelSent(generator, '  SR-440  ', held: false), 'SR-440');
      expect(listingModelSent(sand, 'SR-440', held: false), '', reason: 'a good that does not ask it sends none');
      expect(listingModelSent(sand, '  SR-440 ', held: true), 'SR-440', reason: 'a model the good holds is kept until the seller clears it');
      expect(listingModelSent(sand, '', held: true), '', reason: 'and cleared, none');
    });
  });

  group('THE STEP, drawn for each of the five cases through a draft (§3.5, §10.2)', () {
    testWidgets('a SALE OF CEMENT: the materials\' example, the sale\'s lines, «الماركة» and NO «الموديل», the photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('cement', _sale), openOnStep: 4);
      expect(_header, findsOneWidget);
      expect(find.text('عنوان العرض'), findsOneWidget);
      expect(find.text('سطر واحد يظهر على البطاقة'), findsOneWidget);
      _expectExample(_egMaterials);
      _expectDescription(_descSale);
      _expectBrand('الماركة', _brandSale);
      expect(find.text('الموديل', skipOffstage: false), findsNothing, reason: 'cement has no model');
      expect(find.text('الموديل المطلوب (اختياري)', skipOffstage: false), findsNothing);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing);
      _expectPhotos(true);
      _expectNoOldWords();
    });

    testWidgets('a HIRE OF AN EXCAVATOR: the hire\'s example, the hire\'s lines, «الماركة» for the hirers, «الموديل», the photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', _rent), openOnStep: 4);
      expect(_header, findsOneWidget);
      expect(find.text('سطر واحد يظهر على البطاقة'), findsOneWidget);
      _expectExample(_egRent);
      _expectDescription(_descRent);
      _expectBrand('الماركة', _brandRent);
      expect(find.text('الموديل'), findsOneWidget);
      expect(find.text('اختياري'), findsOneWidget, reason: 'the line under «الموديل»');
      _expectPhotos(true);
      _expectNoOldWords();
    });

    testWidgets('a WISH TO BUY REBAR: the wish\'s example, «الماركة المطلوبة (اختياري)» with no line, no «الموديل» (steel has none), NO photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('rebar', _buy), openOnStep: 4);
      expect(_header, findsOneWidget);
      expect(find.text('سطر واحد يظهر على البطاقة'), findsOneWidget);
      _expectExample(_egBuy);
      _expectDescription(_descWant);
      _expectBrand('الماركة المطلوبة (اختياري)', null);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      expect(find.text('الموديل المطلوب (اختياري)', skipOffstage: false), findsNothing, reason: 'rebar has no model, even asked as a wish');
      _expectPhotos(false);
      _expectNoOldWords();
    });

    testWidgets('a WISH TO RENT A CRANE: the other wish\'s example, «الموديل المطلوب (اختياري)» with no line, no photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('mobileCrane', _wantRent), openOnStep: 4);
      expect(_header, findsOneWidget);
      _expectExample(_egWantRent);
      _expectDescription(_descWant);
      _expectBrand('الماركة المطلوبة (اختياري)', null);
      expect(find.text('الموديل المطلوب (اختياري)'), findsOneWidget);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      expect(find.text('اختياري', skipOffstage: false), findsNothing, reason: 'a wish says it in its labels and draws no line under them');
      _expectPhotos(false);
      _expectNoOldWords();
    });

    testWidgets('a SALE OF A GENERATOR (electrical): «الموديل» IS asked, and the example is its family\'s (materials), as the plan gives them by family', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('generatorSet', _sale), openOnStep: 4);
      expect(_header, findsOneWidget);
      // A generator of the electrical group is of the materials family: the materials\' example, and «الموديل» because electrical goods have models.
      _expectExample(_egMaterials);
      _expectDescription(_descSale);
      _expectBrand('الماركة', _brandSale);
      expect(find.text('الموديل'), findsOneWidget);
      _expectPhotos(true);
      _expectNoOldWords();
    });

    for (final (String type, String example, String what) in <(String, String, String)>[
      ('excavator', _egEquipment, 'equipment'),
      ('powerTool', _egTools, 'a tool'),
      ('tyresWheels', _egTools, 'a spare part'),
    ]) {
      testWidgets('a SALE of $what: the example of its family', (WidgetTester tester) async {
        await openGoodsForm(tester, draft: _draft(type, _sale), openOnStep: 4);
        _expectExample(example);
        expect(find.text('الموديل'), findsOneWidget, reason: 'equipment, tools and spare parts are asked their model');
      });
    }
  });

  group('WHAT IS SENT follows what step 5 asked (§3.5, §10)', () {
    for (final (String type, ListingOfferType offer, bool model, bool photos, String what) in <(String, ListingOfferType, bool, bool, String)>[
      ('cement', _sale, false, true, 'a sale of cement'),
      ('excavator', _rent, true, true, 'a hire of an excavator'),
      ('rebar', _buy, false, false, 'a wish to buy rebar'),
      ('mobileCrane', _wantRent, true, false, 'a wish to rent a crane'),
      ('generatorSet', _sale, true, true, 'a sale of a generator'),
    ]) {
      testWidgets('$what: the make is sent, the model only where it is asked, the photographs only where they are carried', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: _draft(type, offer, title: 'عنوان واضح للعرض'), openOnStep: 4);
        await typeInto(tester, 'goods-brand', 'ماركة الاختبار');
        if (model) await typeInto(tester, 'goods-model', 'م-440');
        await sendForm(tester);
        final Listing sent = sentOne(api);
        expect(sent.brand, 'ماركة الاختبار');
        expect(sent.model, model ? 'م-440' : '');
        expect(sent.images, photos ? hasLength(1) : isEmpty);
        expect(sent.title, 'عنوان واضح للعرض');
        // And the body the API is given says the same.
        final Map<String, dynamic> body = wireBodyOf(sent);
        expect(body['brand'], 'ماركة الاختبار');
        expect(body['model'], model ? 'م-440' : '');
      });
    }

    testWidgets('A WISH WITH PHOTOGRAPHS IN ITS DRAFT sends none, as it did (a wish carries none); the section is not drawn', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('rebar', _buy, title: 'مطلوب حديد للمشروع'), openOnStep: 4);
      expect(find.text('صور المعروض', skipOffstage: false), findsNothing);
      await sendForm(tester);
      expect(sentOne(api).images, isEmpty);
      expect(sentOne(api).uploadIds, isEmpty);
    });

    testWidgets('A WISH WITHOUT PHOTOGRAPHS IS SENT (nothing is required of it)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('rebar', _buy, title: 'مطلوب حديد للمشروع', photo: false), openOnStep: 4);
      await sendForm(tester);
      expect(sentOne(api).images, isEmpty);
    });

    for (final (String type, ListingOfferType offer, String what) in <(String, ListingOfferType, String)>[
      ('cement', _sale, 'a sale'),
      ('excavator', _rent, 'a hire'),
    ]) {
      testWidgets('$what WITHOUT A PHOTOGRAPH is refused on the photographs, with the sentence it always had', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: _draft(type, offer, title: 'عنوان واضح للعرض', photo: false), openOnStep: 4);
        await sendForm(tester);
        expect(api.published, isEmpty);
        expectMarked(tester, 'photos', 'أضف صورة واحدة على الأقل توضح المعروض');
      });
    }

    testWidgets('a MODEL WITH A LISTED WORD is refused on «الموديل», with the filter\'s own sentence, and nothing is sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('excavator', _sale, title: 'عنوان واضح للعرض'), openOnStep: 4);
      await typeInto(tester, 'goods-model', 'fuck');
      await sendForm(tester);
      expect(api.published, isEmpty);
      expect(markUnder(tester, 'model'), isNotNull, reason: 'the filter marks the model it was asked to read');
    });
  });

  group('A TYPE CHANGED AFTER A MODEL WAS TYPED: the model of a type that does not ask it is neither drawn nor sent', () {
    testWidgets('a generator\'s model, typed, then the good becomes SAND: step 5 draws no «الموديل» and the send carries none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'generatorSet', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'generatorSet', _sale);
      await nextStep(tester, 3); // step 3 (the machine\'s one unit is picked), step 4, step 5
      expect(_header, findsOneWidget);
      await typeInto(tester, 'goods-brand', 'ماركة الاختبار');
      await typeInto(tester, 'goods-model', 'م-440');
      await prevStep(tester, 4); // step 1
      await pickOffer(tester, 'sand', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'sand', _sale);
      await nextStep(tester);
      await tapChip(tester, 'بالمتر المكعب');
      await typeInto(tester, 'goods-quantity', '10');
      await nextStep(tester, 2);
      expect(_header, findsOneWidget);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      expect(textOf(tester, 'goods-brand'), 'ماركة الاختبار', reason: 'the make is asked of sand, and stays');
      await sendForm(tester);
      final Listing sent = sentOne(api);
      expect(sent.category, 'sand');
      expect(sent.brand, 'ماركة الاختبار');
      expect(sent.model, '', reason: 'sand is not asked its model, so none is sent whatever was typed for the generator');
    });

    testWidgets('a model with a listed word typed for a generator is NOT read once the good is sand: the box is gone and nothing of it is sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'generatorSet', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'generatorSet', _sale);
      await nextStep(tester, 3);
      await typeInto(tester, 'goods-model', 'fuck');
      await prevStep(tester, 4);
      await pickOffer(tester, 'sand', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'sand', _sale);
      await nextStep(tester);
      await tapChip(tester, 'بالمتر المكعب');
      await typeInto(tester, 'goods-quantity', '10');
      await nextStep(tester, 2);
      await sendForm(tester);
      expect(sentOne(api).model, '');
    });

    testWidgets('and back to a type that asks it, the box is drawn again with what was typed', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'generatorSet', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'generatorSet', _sale);
      await nextStep(tester, 3);
      await typeInto(tester, 'goods-model', 'م-440');
      await prevStep(tester, 4);
      await pickOffer(tester, 'sand', 'للبيع');
      await prevStep(tester, 0);
      await pickOffer(tester, 'generatorSet', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'generatorSet', _sale);
      await nextStep(tester, 3);
      expect(textOf(tester, 'goods-model'), 'م-440');
    });
  });

  group('AN EDIT, AND A DRAFT OF AN EARLIER VERSION, keep the model the good holds on a type that does not ask it: shown, so it is seen and not lost (§10; B5\'s way for an answer a form no longer asks)', () {
    Listing sandWith({String model = 'خلاطة-5'}) => savedListing(type: 'sand', offer: _sale, unit: 'متر مكعب', quantity: 10, price: 80, priceUnit: ListingPriceUnit.perUnit, brand: 'ماركة قديمة', model: model);

    testWidgets('an old sand row that holds a model opens with «الموديل» drawn and filled, and sends it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: sandWith(), openOnStep: 4);
      expect(find.text('الموديل'), findsOneWidget);
      expect(textOf(tester, 'goods-model'), 'خلاطة-5');
      expect(textOf(tester, 'goods-brand'), 'ماركة قديمة');
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, 'خلاطة-5');
    });

    testWidgets('the seller may clear it: it is then sent as none, and the box stays while they type', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: sandWith(), openOnStep: 4);
      await typeInto(tester, 'goods-model', '');
      expect(find.byKey(const ValueKey<String>('goods-model')), findsOneWidget, reason: 'an emptied box does not vanish under the cursor');
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, '');
    });

    testWidgets('an old sand row that holds NO model opens without the box and sends none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: sandWith(model: ''), openOnStep: 4);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, '');
    });

    testWidgets('an edit that CHANGES THE TYPE away from the one that held it no longer shows it (the model was of the old good)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: sandWith(), openOnStep: 0);
      await pickOffer(tester, 'gravel', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'gravel', _sale);
      await nextStep(tester);
      await tapChip(tester, 'بالمتر المكعب');
      await typeInto(tester, 'goods-quantity', '10');
      await nextStep(tester, 2);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).model, '');
    });

    testWidgets('a draft saved by an earlier version that holds a model on cement shows it', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('cement', _sale, title: 'عنوان واضح', extra: <String, dynamic>{'model': 'موديل قديم'}), openOnStep: 4);
      expect(textOf(tester, 'goods-model'), 'موديل قديم');
    });

    testWidgets('«ابدأ من جديد» forgets the model a draft held: cement picked again draws no «الموديل»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('cement', _sale, title: 'عنوان واضح', extra: <String, dynamic>{'model': 'موديل قديم'}));
      await tester.tap(find.text('ابدأ من جديد'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      await pickOffer(tester, 'cement', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'cement', _sale);
      await nextStep(tester);
      await tapChip(tester, 'بالكيس');
      await typeInto(tester, 'goods-quantity', '10');
      await nextStep(tester, 2);
      expect(_header, findsOneWidget);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing, reason: 'cement asks no model, and the new form holds none');
    });

    testWidgets('the model typed for a type that asks it is saved in the draft', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('generatorSet', _sale, title: 'عنوان واضح'), openOnStep: 4);
      await typeInto(tester, 'goods-model', 'م-440');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      expect(await _savedDraft(), contains('م-440'), reason: 'a generator is asked its model, so the draft keeps it');
    });

    testWidgets('the model typed for a type that does not ask it is NOT saved in the draft (it would come back on screen)', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'generatorSet', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'generatorSet', _sale);
      await nextStep(tester, 3);
      await typeInto(tester, 'goods-model', 'م-440');
      await prevStep(tester, 4);
      await pickOffer(tester, 'sand', 'للبيع');
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump();
      final String saved = (await _savedDraft())!;
      expect(saved, contains('"typeKey":"sand"'));
      expect(saved, isNot(contains('م-440')));
      expect(saved, contains('"model":""'));
    });
  });

  group('A CHANGE OF OFFER in step 1 changes what step 5 says, and an edit opens with the mode\'s words (§10, §11)', () {
    testWidgets('an excavator for sale, then for hire, then a wish to buy, then a wish to rent: the example, the lines and the photographs follow each time', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: placeAndTitleDraft());
      await pickOffer(tester, 'excavator', 'للبيع');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _sale);
      await nextStep(tester, 3);
      expect(_header, findsOneWidget);
      await typeInto(tester, 'goods-title', '');
      _expectExample(_egEquipment);
      _expectDescription(_descSale);
      _expectBrand('الماركة', _brandSale);
      expect(find.text('الموديل'), findsOneWidget);
      _expectPhotos(true);

      await prevStep(tester, 4);
      await tapKey(tester, 'offer-choice-rent');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _rent);
      await nextStep(tester);
      await tapChip(tester, 'باليوم');
      await nextStep(tester, 2);
      expect(_header, findsOneWidget);
      await typeInto(tester, 'goods-title', '');
      _expectExample(_egRent);
      _expectDescription(_descRent);
      _expectBrand('الماركة', _brandRent);
      expect(find.text('الموديل'), findsOneWidget);
      _expectPhotos(true);

      await prevStep(tester, 4);
      await tapKey(tester, 'offer-choice-wanted');
      await tapKey(tester, 'wanted-kind-wantedBuy');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _buy);
      await nextStep(tester, 3);
      expect(_header, findsOneWidget);
      await typeInto(tester, 'goods-title', '');
      _expectExample(_egBuy);
      _expectDescription(_descWant);
      _expectBrand('الماركة المطلوبة (اختياري)', null);
      expect(find.text('الموديل المطلوب (اختياري)'), findsOneWidget);
      _expectPhotos(false);

      await prevStep(tester, 4);
      await tapKey(tester, 'wanted-kind-wantedRent');
      await nextStep(tester, 2);
      await tapChip(tester, 'بالشهر');
      await nextStep(tester, 2);
      expect(_header, findsOneWidget);
      await typeInto(tester, 'goods-title', '');
      _expectExample(_egWantRent);
      _expectDescription(_descWant);
      _expectPhotos(false);

      // Back to a sale: the photographs the seller added before are still there to be sent.
      await prevStep(tester, 4);
      await tapKey(tester, 'offer-choice-sale');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _sale);
      await nextStep(tester, 3);
      _expectPhotos(true);
    });

    for (final (ListingOfferType old, String example, String desc, String brandHint, String what) in <(ListingOfferType, String, String, String, String)>[
      (ListingOfferType.dailyRent, _egRent, _descRent, _brandRent, 'an old daily rent opens as a hire'),
      (ListingOfferType.withOperator, _egRent, _descRent, _brandRent, 'an old rent with an operator opens as a hire'),
      (ListingOfferType.exchange, _egEquipment, _descSale, _brandSale, 'an old exchange opens as a sale'),
      (ListingOfferType.clearance, _egEquipment, _descSale, _brandSale, 'an old clearance opens as a sale'),
    ]) {
      testWidgets('AN EDIT: $what', (WidgetTester tester) async {
        await openGoodsForm(tester, existing: savedListing(type: 'excavator', offer: old, specs: const <String, dynamic>{}), openOnStep: 4);
        expect(_header, findsOneWidget);
        await typeInto(tester, 'goods-title', '');
        _expectExample(example);
        _expectDescription(desc);
        _expectBrand('الماركة', brandHint);
        _expectPhotos(true);
        _expectNoOldWords();
      });
    }

    testWidgets('AN EDIT of a wish (saved with the photograph every saved row of the harness has) draws none and sends none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5), openOnStep: 4);
      _expectPhotos(false);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).images, isEmpty);
    });
  });
}
