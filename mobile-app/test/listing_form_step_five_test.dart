// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// STEP 5 OF THE PUBLISH FORM FOLLOWS THE MODE (goods plan B6; PLAN.md §3.5, §10, §11, pathwalk finding 32): the title's example, the description's line, «الماركة» and «الموديل» (asked only of what has models), and
// the photographs (a sale and a hire, never a wish). Every sentence is written out here from the plan, never read from the code under test. `hitTestWarningShouldBeFatal` is on, so a tap that misses fails the test.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show ListingMode;

void main() {
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });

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
}
