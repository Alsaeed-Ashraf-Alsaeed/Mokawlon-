// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// STEP 5 OF THE PUBLISH FORM FOLLOWS THE MODE (goods plan B6; PLAN.md §3.5, §10, §11, pathwalk finding 32): the title's example, the description's line, «الماركة» and «الموديل» (asked only of what has models), and
// the photographs (a sale and a hire, never a wish). Every sentence is written out here from the plan, never read from the code under test. `hitTestWarningShouldBeFatal` is on, so a tap that misses fails the test.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart' show ListingMode;
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/ui/widgets/request/site_photos.dart' show SitePhotoPicker;
import 'package:shared_preferences/shared_preferences.dart';

import 'goods_form_harness.dart';
import 'goods_step_two_harness.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// THE SPARE-PARTS FAMILY, written out: the eight types of «قطع غيار» that declare a part number, then the «أخرى» of «قطع غيار» and the «أخرى» of «قطع غيار أخرى».
const List<String> _spareTypes = <String>[
  'equipmentAttachment', 'tyresWheels', 'filtersOils', 'engineParts', 'hydraulicParts', 'undercarriage', 'electricalParts', 'transmissionParts', 'otherSpareParts', 'otherMiscSpareParts',
];

/// The four sentences of the description's line (each says the box is optional), the two of the brand's, and the six examples, written out from §3.5 and the lead's words of the fix round.
const String _descSale = 'اختياري — اشرح حالة المعروض ومصدره وما يميّزه';
const String _descRent = 'اختياري — اذكر حالة المعدة وشروط التأجير وما يشمله السعر';
const String _descWant = 'اختياري — اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم';
const String _descWantRent = 'اختياري — اشرح ما تحتاجه بالتفصيل: المواصفات ومدة الاستئجار وموعد البدء';
const String _brandSale = 'اختياري — المشترون يبحثون بها';
const String _brandRent = 'اختياري — المستأجرون يبحثون بها';
const String _egMaterials = 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض';
const String _egEquipment = 'بوكلين كاتربيلر 320D موديل 2018';
const String _egTools = 'مطرقة هيلتي TE 70 بحالة ممتازة';
const String _egRent = 'بوبكات للإيجار بالساعة مع مشغّل';
const String _egScaffold = 'سقالات معدنية للإيجار شهريًا';
const String _egBuy = 'مطلوب 50 طن حديد تسليح 16 مم';
const String _egBuyMachine = 'مطلوب بوكلين 20 طن موديل 2015 أو أحدث';
const String _egWantRent = 'مطلوب كرين 50 طن للإيجار شهرًا';
const String _photosHint = 'صورة واحدة على الأقل وحتى 10، صور واضحة تسرّع اعتماد العرض';
const String _wishPhotosLabel = 'صور الطلب', _wishPhotosHint = 'اختياري — وحتى 10 صور';
const String _dropsPhotos = 'إعلان «مطلوب» لا يحمل صورًا، وستُزال صور هذا الإعلان. متابعة؟';

/// What step 5 said before the mode decided it: none of it may be on the screen.
const List<String> _oldWords = <String>[
  'اختياري — لكنه ما يقنع المشتري بمراسلتك',
  'اشرح حالة المعروض، مصدره، وما يميّزه…',
  // The B6 lines before the fix round: the same sentences without «اختياري — », and the wish to rent's with the quantity and the delivery day.
  'اشرح حالة المعروض ومصدره وما يميّزه',
  'اذكر حالة المعدة وشروط التأجير وما يشمله السعر',
  'اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم',
  'اختياري — لكن المشترين يبحثون بها',
  'مثال: أسمنت مقاوم — أسمنت اليمامة، توصيل للرياض',
  'صورة واحدة على الأقل وحتى 10 — صور واضحة تسرّع اعتماد العرض',
];

final Finder _header = find.text('الخطوة 5 من 5 — العنوان والصور');

/// The header of a wish, which has no photographs.
final Finder _headerWish = find.text('الخطوة 5 من 5 — العنوان والوصف');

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
  for (final String other in <String>[_descSale, _descRent, _descWant, _descWantRent]) {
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
  for (final String other in <String>[_egMaterials, _egEquipment, _egTools, _egRent, _egScaffold, _egBuy, _egBuyMachine, _egWantRent]) {
    expect(find.text('مثال: $other', skipOffstage: false), other == example ? findsOneWidget : findsNothing, reason: other);
  }
}

/// The label over the title box: «عنوان الطلب» of a wish, «عنوان العرض» of a sale and a hire, never both.
void _expectTitleLabel(String label) {
  expect(find.text(label), findsOneWidget, reason: 'the title\'s label «$label»');
  for (final String other in <String>['عنوان العرض', 'عنوان الطلب']) {
    if (other != label) expect(find.text(other, skipOffstage: false), findsNothing, reason: 'not «$other»');
  }
}

/// The example in the «الموديل» box, «مثال: …», when it is empty: the one [example] says, and no other of the four, or none at all for null.
void _expectModelHint(String? example) {
  for (final String other in <String>['320D', 'TE 70', 'P550777', 'رقم القطعة المكتوب عليها', 'الرقم المكتوب على لوحة الجهاز']) {
    expect(find.text('مثال: $other', skipOffstage: false), other == example ? findsOneWidget : findsNothing, reason: 'the model example «$other»');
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

    test('listingTitleLabel: «عنوان الطلب» for a wish (both ways of wanting), «عنوان العرض» for a sale, a hire and no offer yet', () {
      expect(listingTitleLabel(ListingMode.wantedBuy), 'عنوان الطلب');
      expect(listingTitleLabel(ListingMode.wantedRent), 'عنوان الطلب');
      expect(listingTitleLabel(ListingMode.sale), 'عنوان العرض');
      expect(listingTitleLabel(ListingMode.rent), 'عنوان العرض');
      expect(listingTitleLabel(null), 'عنوان العرض');
    });

    test('listingTitleTooShort: «للطلب» for a wish (both ways of wanting), «للعرض» for a sale, a hire and no offer yet; the number is the one given', () {
      expect(listingTitleTooShort(ListingMode.wantedBuy, 5), 'اكتب عنوانًا واضحًا للطلب — 5 أحرف على الأقل');
      expect(listingTitleTooShort(ListingMode.wantedRent, 5), 'اكتب عنوانًا واضحًا للطلب — 5 أحرف على الأقل');
      expect(listingTitleTooShort(ListingMode.sale, 5), 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل');
      expect(listingTitleTooShort(ListingMode.rent, 5), 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل');
      expect(listingTitleTooShort(null, 5), 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل');
      expect(listingTitleTooShort(ListingMode.wantedBuy, 7), 'اكتب عنوانًا واضحًا للطلب — 7 أحرف على الأقل');
    });

    test('listingPageTitle: a wish is «أضف طلبًا للسوق» and «تعديل الطلب», a sale, a hire and no choice yet are «أضف عرضًا للسوق» and «تعديل العرض»', () {
      expect(listingPageTitle(editing: false, wanted: true), 'أضف طلبًا للسوق');
      expect(listingPageTitle(editing: false, wanted: false), 'أضف عرضًا للسوق');
      expect(listingPageTitle(editing: true, wanted: true), 'تعديل الطلب');
      expect(listingPageTitle(editing: true, wanted: false), 'تعديل العرض');
    });

    test('listingPageTitle with NO choice (null): a new form says «أضف عرضًا للسوق»; an edit keeps the mode it opened with, a wish «تعديل الطلب», a sale or a hire «تعديل العرض»', () {
      expect(listingPageTitle(editing: false, wanted: null), 'أضف عرضًا للسوق');
      expect(listingPageTitle(editing: false, wanted: null, openedWanted: true), 'أضف عرضًا للسوق', reason: 'a new form was not opened over anything');
      expect(listingPageTitle(editing: true, wanted: null, openedWanted: true), 'تعديل الطلب');
      expect(listingPageTitle(editing: true, wanted: null, openedWanted: false), 'تعديل العرض');
      expect(listingPageTitle(editing: true, wanted: null), 'تعديل العرض');
      // A choice always wins over the mode the edit opened with.
      expect(listingPageTitle(editing: true, wanted: false, openedWanted: true), 'تعديل العرض');
      expect(listingPageTitle(editing: true, wanted: true, openedWanted: false), 'تعديل الطلب');
    });

    test('listingStepFiveTitle: «العنوان والصور» where the step draws photographs, «العنوان والوصف» where it does not', () {
      expect(listingStepFiveTitle(photos: true), 'العنوان والصور');
      expect(listingStepFiveTitle(photos: false), 'العنوان والوصف');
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

    test('listingTitleExample: a hire with no type yet is shown the machine\'s, whatever the family', () {
      for (final ListingFamily family in ListingFamily.values) {
        expect(listingTitleExample(family, ListingMode.rent), 'بوبكات للإيجار بالساعة مع مشغّل', reason: family.name);
      }
    });

    test('listingTitleExample: a HIRE of a type WITH an engine keeps the bobcat\'s, of a type with NO engine it is scaffolding by the month', () {
      // Written by hand from the catalogue: the types with an engine (the equipment family less scaffolding, formwork and shoring and the two without one, and the generator),
      // and those without (shoring, a cabin, a survey instrument, a tool, a spare part, materials, the «أخرى» of the materials and of the general family).
      for (final String key in <String>['excavator', 'mobileCrane', 'generatorSet', 'otherPlantEquipment']) {
        final ListingTypeSpec t = kListingTypes[key]!;
        expect(listingTitleExample(t.group.family, ListingMode.rent, type: t), 'بوبكات للإيجار بالساعة مع مشغّل', reason: key);
      }
      for (final String key in <String>['scaffoldFrame', 'steelFormwork', 'propJack', 'portableCabin', 'surveyEquipment', 'powerTool', 'tyresWheels', 'sand', 'otherMiscGeneral']) {
        final ListingTypeSpec t = kListingTypes[key]!;
        expect(listingTitleExample(t.group.family, ListingMode.rent, type: t), 'سقالات معدنية للإيجار شهريًا', reason: key);
      }
    });

    test('listingTitleExample: a SALE of a type with an engine is the machine\'s, a generator of the electrical group included; the types without one keep their family\'s', () {
      final ListingTypeSpec generator = kListingTypes['generatorSet']!;
      expect(generator.group.family, ListingFamily.materials, reason: 'the one engine type outside the equipment family');
      expect(listingTitleExample(generator.group.family, ListingMode.sale, type: generator), 'بوكلين كاتربيلر 320D موديل 2018');
      expect(listingTitleExample(generator.group.family, null, type: generator), 'بوكلين كاتربيلر 320D موديل 2018');
      final ListingTypeSpec excavator = kListingTypes['excavator']!;
      expect(listingTitleExample(excavator.group.family, ListingMode.sale, type: excavator), 'بوكلين كاتربيلر 320D موديل 2018');
      final ListingTypeSpec scaffold = kListingTypes['scaffoldFrame']!;
      expect(listingTitleExample(scaffold.group.family, ListingMode.sale, type: scaffold), 'بوكلين كاتربيلر 320D موديل 2018', reason: 'no engine, but of the equipment family');
      final ListingTypeSpec cement = kListingTypes['cement']!;
      expect(listingTitleExample(cement.group.family, ListingMode.sale, type: cement), 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض');
      final ListingTypeSpec hammer = kListingTypes['powerTool']!;
      expect(listingTitleExample(hammer.group.family, ListingMode.sale, type: hammer), 'مطرقة هيلتي TE 70 بحالة ممتازة');
    });

    test('listingTitleExample: a WISH TO BUY of the equipment family asks for a machine, any other family keeps the rebar\'s', () {
      expect(listingTitleExample(ListingFamily.equipment, ListingMode.wantedBuy), 'مطلوب بوكلين 20 طن موديل 2015 أو أحدث');
      for (final ListingFamily family in <ListingFamily>[ListingFamily.materials, ListingFamily.tools, ListingFamily.spareParts, ListingFamily.other]) {
        expect(listingTitleExample(family, ListingMode.wantedBuy), 'مطلوب 50 طن حديد تسليح 16 مم', reason: family.name);
      }
    });

    test('listingTitleExample: a wish to rent has its own, whatever the family and the type', () {
      for (final ListingFamily family in ListingFamily.values) {
        expect(listingTitleExample(family, ListingMode.wantedRent), 'مطلوب كرين 50 طن للإيجار شهرًا', reason: family.name);
      }
      final ListingTypeSpec scaffold = kListingTypes['scaffoldFrame']!;
      expect(listingTitleExample(scaffold.group.family, ListingMode.wantedRent, type: scaffold), 'مطلوب كرين 50 طن للإيجار شهرًا');
    });

    test('listingTitleExample: with no offer picked yet it is the sale\'s of the family', () {
      expect(listingTitleExample(ListingFamily.materials, null), 'أسمنت مقاوم للأملاح — 200 كيس، توصيل للرياض');
      expect(listingTitleExample(ListingFamily.equipment, null), 'بوكلين كاتربيلر 320D موديل 2018');
    });

    test('listingDescriptionHint: four sentences, each starting «اختياري — », one per kind of offer (the wish to rent says how long and when it starts), and not the old «يقنع المشتري»', () {
      expect(listingDescriptionHint(ListingMode.sale), 'اختياري — اشرح حالة المعروض ومصدره وما يميّزه');
      expect(listingDescriptionHint(ListingMode.rent), 'اختياري — اذكر حالة المعدة وشروط التأجير وما يشمله السعر');
      expect(listingDescriptionHint(ListingMode.wantedBuy), 'اختياري — اشرح ما تحتاجه بالتفصيل: المواصفات والكمية وموعد التسليم');
      expect(listingDescriptionHint(ListingMode.wantedRent), 'اختياري — اشرح ما تحتاجه بالتفصيل: المواصفات ومدة الاستئجار وموعد البدء');
      expect(listingDescriptionHint(null), 'اختياري — اشرح حالة المعروض ومصدره وما يميّزه');
      for (final ListingMode m in ListingMode.values) {
        expect(listingDescriptionHint(m), isNot(contains('يقنع')), reason: m.name);
        expect(listingDescriptionHint(m), startsWith('اختياري — '), reason: m.name);
      }
    });

    test('listingBrandWords: the buyers look for it in a sale, the hirers in a hire, and a wish says «المطلوبة (اختياري)» in its label with no line', () {
      expect(listingBrandWords(ListingMode.sale), (label: 'الماركة', hint: 'اختياري — المشترون يبحثون بها'));
      expect(listingBrandWords(ListingMode.rent), (label: 'الماركة', hint: 'اختياري — المستأجرون يبحثون بها'));
      expect(listingBrandWords(ListingMode.wantedBuy), (label: 'الماركة المطلوبة (اختياري)', hint: null));
      expect(listingBrandWords(ListingMode.wantedRent), (label: 'الماركة المطلوبة (اختياري)', hint: null));
      expect(listingBrandWords(null), (label: 'الماركة', hint: 'اختياري — المشترون يبحثون بها'));
    });

    test('listingModelWords of everything but a spare part: «الموديل», and «الموديل المطلوب (اختياري)» for a wish (an excavator, a tool, a generator, no type yet)', () {
      for (final ListingTypeSpec? spec in <ListingTypeSpec?>[kListingTypes['excavator'], kListingTypes['powerTool'], kListingTypes['generatorSet'], kListingTypes['lighting'], null]) {
        final String of = spec?.key ?? 'no type';
        expect(listingModelWords(ListingMode.sale, spec), (label: 'الموديل', hint: 'اختياري'), reason: of);
        expect(listingModelWords(ListingMode.rent, spec), (label: 'الموديل', hint: 'اختياري'), reason: of);
        expect(listingModelWords(ListingMode.wantedBuy, spec), (label: 'الموديل المطلوب (اختياري)', hint: null), reason: of);
        expect(listingModelWords(ListingMode.wantedRent, spec), (label: 'الموديل المطلوب (اختياري)', hint: null), reason: of);
        expect(listingModelWords(null, spec), (label: 'الموديل', hint: 'اختياري'), reason: of);
      }
    });

    test('listingModelWords of a SPARE PART (the eight part types and the two «أخرى» ones of the family): «الموديل أو رقم القطعة» with where it is written in a sale and a hire, «(اختياري)» in the label and no line in a wish', () {
      for (final String key in _spareTypes) {
        final ListingTypeSpec spec = kListingTypes[key]!;
        expect(listingModelWords(ListingMode.sale, spec), (label: 'الموديل أو رقم القطعة', hint: 'اختياري — مكتوب على القطعة أو علبتها'), reason: key);
        expect(listingModelWords(ListingMode.rent, spec), (label: 'الموديل أو رقم القطعة', hint: 'اختياري — مكتوب على القطعة أو علبتها'), reason: key);
        expect(listingModelWords(ListingMode.wantedBuy, spec), (label: 'الموديل أو رقم القطعة (اختياري)', hint: null), reason: key);
        expect(listingModelWords(ListingMode.wantedRent, spec), (label: 'الموديل أو رقم القطعة (اختياري)', hint: null), reason: key);
        expect(listingModelWords(null, spec), (label: 'الموديل أو رقم القطعة', hint: 'اختياري — مكتوب على القطعة أو علبتها'), reason: '$key: with no offer yet the sale\'s');
      }
    });

    test('THE SPARE-PARTS FAMILY is these ten types and no other (written out): the eight that declare a part number, and the «أخرى» of its two groups; every other type keeps «الموديل»', () {
      expect(<String>{for (final ListingTypeSpec t in kListingTypes.values) if (t.group.family == ListingFamily.spareParts) t.key}, _spareTypes.toSet());
      expect(<String>{for (final ListingTypeSpec t in kListingTypes.values) if (listingModelTakesPartNumber(t)) t.key}, _spareTypes.toSet());
      expect(kListingTypes['otherSpareParts']!.label, 'أخرى');
      expect(kListingTypes['otherMiscSpareParts']!.label, 'أخرى');
      expect(kListingTypes['otherMiscSpareParts']!.group, ListingGroup.miscSpareParts, reason: 'the «أخرى» of the group «قطع غيار أخرى» is of the family too');
      for (final ListingTypeSpec t in kListingTypes.values) {
        if (_spareTypes.contains(t.key)) continue;
        expect(listingModelWords(ListingMode.sale, t).label, 'الموديل', reason: t.key);
        expect(listingModelWords(ListingMode.wantedBuy, t).label, 'الموديل المطلوب (اختياري)', reason: t.key);
      }
    });

    test('the new words are short and plain: the hint is at most 60 characters, ends with no full stop, has Latin digits only and opens with no order; no label says its own hint', () {
      for (final String hint in <String>['اختياري — مكتوب على القطعة أو علبتها']) {
        expect(hint.length, lessThanOrEqualTo(60));
        expect(hint.endsWith('.'), isFalse);
        expect(RegExp('[٠-٩۰-۹]').hasMatch(hint), isFalse);
        expect(RegExp(r"""[,()'"$\\\[\]{}]""").hasMatch(hint), isFalse);
        for (final String order in <String>['اختر ', 'أدخل ', 'اكتب ']) {
          expect(hint.startsWith(order), isFalse);
        }
        for (final String never in <String>['إلزامي', 'مطابق', 'مضمون', 'يجب', 'ملزم', 'يلزم', 'ممنوع', 'قانون', 'المعروض', 'المعروضة', 'الآن', 'في السوق']) {
          expect(hint.contains(never), isFalse, reason: never);
        }
      }
      expect(listingModelWords(ListingMode.sale, kListingTypes['tyresWheels']).hint, isNot(listingModelWords(ListingMode.sale, kListingTypes['tyresWheels']).label));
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

    test('listingPhotosWords: «صور المعروض» with the least and the most for a sale and a hire; «صور الطلب» and «اختياري — وحتى 10 صور» for a wish', () {
      expect(listingPhotosWords(ListingMode.sale), (label: 'صور المعروض', hint: 'صورة واحدة على الأقل وحتى 10، صور واضحة تسرّع اعتماد العرض'));
      expect(listingPhotosWords(ListingMode.rent), (label: 'صور المعروض', hint: 'صورة واحدة على الأقل وحتى 10، صور واضحة تسرّع اعتماد العرض'));
      expect(listingPhotosWords(null), (label: 'صور المعروض', hint: 'صورة واحدة على الأقل وحتى 10، صور واضحة تسرّع اعتماد العرض'));
      expect(listingPhotosWords(ListingMode.wantedBuy), (label: 'صور الطلب', hint: 'اختياري — وحتى 10 صور'));
      expect(listingPhotosWords(ListingMode.wantedRent), (label: 'صور الطلب', hint: 'اختياري — وحتى 10 صور'));
    });

    test('listingShowsPhotos: asked of a sale and a hire; of a wish only when the wish being edited holds some', () {
      for (final ListingMode? m in <ListingMode?>[null, ListingMode.sale, ListingMode.rent]) {
        expect(listingShowsPhotos(m, held: false), isTrue, reason: '$m');
        expect(listingShowsPhotos(m, held: true), isTrue, reason: '$m');
      }
      for (final ListingMode m in <ListingMode>[ListingMode.wantedBuy, ListingMode.wantedRent]) {
        expect(listingShowsPhotos(m, held: false), isFalse, reason: '${m.name}: a new wish, or a wish with none, has no section');
        expect(listingShowsPhotos(m, held: true), isTrue, reason: '${m.name}: an old wish that holds some');
        expect(listingAsksPhotos(m), isFalse, reason: '${m.name}: and none is required of it');
      }
    });

    test('listingModelExample: a machine\'s, a tool\'s, a part\'s, and the plate of what is installed; none where no model is asked', () {
      String? of(String key) => listingModelExample(kListingTypes[key]!);
      expect(of('excavator'), '320D');
      expect(of('scaffoldFrame'), '320D', reason: 'the whole equipment family');
      expect(of('powerTool'), 'TE 70');
      expect(of('tyresWheels'), 'P550777');
      for (final String key in _spareTypes) {
        expect(of(key), 'P550777', reason: '$key: the whole spare-parts family, the «أخرى» types too');
      }
      expect(of('generatorSet'), 'الرقم المكتوب على لوحة الجهاز', reason: 'electrical');
      for (final ListingGroup g in <ListingGroup>[ListingGroup.electrical, ListingGroup.sanitary, ListingGroup.buildingSystems]) {
        for (final ListingTypeSpec t in kListingTypes.values.where((ListingTypeSpec t) => t.group == g)) {
          expect(listingModelExample(t), 'الرقم المكتوب على لوحة الجهاز', reason: '${t.key} (${g.name})');
        }
      }
      for (final String key in <String>['sand', 'cement', 'rebar', 'otherMiscGeneral']) {
        expect(of(key), isNull, reason: key);
      }
    });

    test('listingModelExample is words exactly where listingAsksModel says yes: every type of the catalogue', () {
      for (final ListingTypeSpec t in kListingTypes.values) {
        expect(listingModelExample(t) != null, listingAsksModel(t), reason: t.key);
      }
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

  group('THE STEP, drawn for each case through a draft (§3.5, §10.2)', () {
    testWidgets('a SALE OF CEMENT: the materials\' example, the sale\'s lines, «الماركة» and NO «الموديل», the photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('cement', _sale), openOnStep: 4);
      expect(_header, findsOneWidget);
      _expectTitleLabel('عنوان العرض');
      expect(find.text('سطر واحد يظهر على البطاقة'), findsOneWidget);
      _expectExample(_egMaterials);
      _expectDescription(_descSale);
      _expectBrand('الماركة', _brandSale);
      expect(find.text('الموديل', skipOffstage: false), findsNothing, reason: 'cement has no model');
      expect(find.text('الموديل المطلوب (اختياري)', skipOffstage: false), findsNothing);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing);
      _expectModelHint(null);
      _expectPhotos(true);
      _expectNoOldWords();
    });

    testWidgets('a HIRE OF AN EXCAVATOR: the bobcat\'s example (it has an engine), the hire\'s lines, «الماركة» for the hirers, «الموديل» with «مثال: 320D», the photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', _rent), openOnStep: 4);
      expect(_header, findsOneWidget);
      _expectTitleLabel('عنوان العرض');
      expect(find.text('سطر واحد يظهر على البطاقة'), findsOneWidget);
      _expectExample(_egRent);
      _expectDescription(_descRent);
      _expectBrand('الماركة', _brandRent);
      expect(find.text('الموديل'), findsOneWidget);
      expect(find.text('اختياري'), findsOneWidget, reason: 'the line under «الموديل»');
      _expectModelHint('320D');
      _expectPhotos(true);
      _expectNoOldWords();
    });

    testWidgets('a HIRE OF SCAFFOLDING (no engine): the scaffolding\'s example by the month, not the bobcat\'s; the hire\'s lines and photographs', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('scaffoldFrame', _rent), openOnStep: 4);
      expect(_header, findsOneWidget);
      _expectTitleLabel('عنوان العرض');
      _expectExample(_egScaffold);
      _expectDescription(_descRent);
      _expectBrand('الماركة', _brandRent);
      _expectModelHint('320D');
      _expectPhotos(true);
      _expectNoOldWords();
    });

    testWidgets('a WISH TO BUY REBAR: «عنوان الطلب», the wish\'s example, «الماركة المطلوبة (اختياري)» with no line, no «الموديل» (steel has none), NO photographs, «العنوان والوصف»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('rebar', _buy), openOnStep: 4);
      expect(_headerWish, findsOneWidget);
      expect(_header, findsNothing);
      _expectTitleLabel('عنوان الطلب');
      expect(find.text('سطر واحد يظهر على البطاقة'), findsOneWidget);
      _expectExample(_egBuy);
      _expectDescription(_descWant);
      _expectBrand('الماركة المطلوبة (اختياري)', null);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      expect(find.text('الموديل المطلوب (اختياري)', skipOffstage: false), findsNothing, reason: 'rebar has no model, even asked as a wish');
      _expectModelHint(null);
      _expectPhotos(false);
      _expectNoOldWords();
    });

    testWidgets('a WISH TO BUY AN EXCAVATOR (equipment): the machine\'s wish example, not the rebar\'s', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('excavator', _buy), openOnStep: 4);
      expect(_headerWish, findsOneWidget);
      _expectTitleLabel('عنوان الطلب');
      _expectExample(_egBuyMachine);
      _expectDescription(_descWant);
      _expectModelHint('320D');
      _expectPhotos(false);
    });

    testWidgets('a WISH TO RENT A CRANE: «عنوان الطلب», the other wish\'s example, the description that says how long and when it starts, «الموديل المطلوب (اختياري)» with no line, no photographs, «العنوان والوصف»', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('mobileCrane', _wantRent), openOnStep: 4);
      expect(_headerWish, findsOneWidget);
      expect(_header, findsNothing);
      _expectTitleLabel('عنوان الطلب');
      _expectExample(_egWantRent);
      _expectDescription(_descWantRent);
      _expectBrand('الماركة المطلوبة (اختياري)', null);
      expect(find.text('الموديل المطلوب (اختياري)'), findsOneWidget);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      expect(find.text('اختياري', skipOffstage: false), findsNothing, reason: 'a wish says it in its labels and draws no line under them');
      _expectModelHint('320D');
      _expectPhotos(false);
      _expectNoOldWords();
    });

    testWidgets('a SALE OF A GENERATOR (electrical, with an engine): «الموديل» IS asked with the plate\'s example, and the title\'s example is the machine\'s', (WidgetTester tester) async {
      await openGoodsForm(tester, draft: _draft('generatorSet', _sale), openOnStep: 4);
      expect(_header, findsOneWidget);
      _expectExample(_egEquipment);
      _expectDescription(_descSale);
      _expectBrand('الماركة', _brandSale);
      expect(find.text('الموديل'), findsOneWidget);
      _expectModelHint('الرقم المكتوب على لوحة الجهاز');
      _expectPhotos(true);
      _expectNoOldWords();
    });

    testWidgets('a SALE OF «أخرى» OF THE GENERAL FAMILY: the tool\'s example, NO «الموديل» box at all, and none sent', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('otherMiscGeneral', _sale, title: 'عنوان واضح للعرض', extra: <String, dynamic>{'model': ''}), openOnStep: 4);
      expect(find.byKey(const ValueKey<String>('goods-model')), findsNothing);
      expect(find.text('الموديل', skipOffstage: false), findsNothing);
      _expectModelHint(null);
      await sendForm(tester);
      expect(sentOne(api).model, '');
      expect(wireBodyOf(sentOne(api))['model'], '');
    });

    for (final (String type, String example, String modelHint, String what) in <(String, String, String, String)>[
      ('excavator', _egEquipment, '320D', 'equipment'),
      ('powerTool', _egTools, 'TE 70', 'a tool'),
      ('tyresWheels', _egTools, 'P550777', 'a spare part'),
      ('lighting', _egMaterials, 'الرقم المكتوب على لوحة الجهاز', 'electrical goods'),
    ]) {
      testWidgets('a SALE of $what: the example of its family, and «مثال: $modelHint» in the «الموديل» box', (WidgetTester tester) async {
        await openGoodsForm(tester, draft: _draft(type, _sale), openOnStep: 4);
        _expectExample(example);
        // A spare part's box is «الموديل أو رقم القطعة» (and «الموديل» is not drawn beside it); every other box is «الموديل».
        final bool part = type == 'tyresWheels';
        expect(find.text(part ? 'الموديل أو رقم القطعة' : 'الموديل'), findsOneWidget, reason: 'equipment, tools, spare parts and electrical goods are asked their model');
        expect(find.text(part ? 'الموديل' : 'الموديل أو رقم القطعة', skipOffstage: false), findsNothing);
        _expectModelHint(modelHint);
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

    for (final (String type, ListingOfferType offer, String what) in <(String, ListingOfferType, String)>[
      ('rebar', _buy, 'a wish to buy'),
      ('mobileCrane', _wantRent, 'a wish to rent'),
    ]) {
      testWidgets('A WISH WITHOUT PHOTOGRAPHS IS SENT (nothing is required of it): $what', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, draft: _draft(type, offer, title: 'مطلوب حديد للمشروع', photo: false), openOnStep: 4);
        await sendForm(tester);
        expect(api.published, hasLength(1), reason: 'sent, not refused on the photographs');
        expect(sentOne(api).images, isEmpty);
        expect(sentOne(api).uploadIds, isEmpty);
      });
    }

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
      _expectModelHint(null); // sand has no example of a model: the emptied box is not told «320D»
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
      expect(_headerWish, findsOneWidget);
      _expectTitleLabel('عنوان الطلب');
      await typeInto(tester, 'goods-title', '');
      _expectExample(_egBuyMachine);
      _expectDescription(_descWant);
      _expectBrand('الماركة المطلوبة (اختياري)', null);
      expect(find.text('الموديل المطلوب (اختياري)'), findsOneWidget);
      _expectPhotos(false);

      await prevStep(tester, 4);
      await tapKey(tester, 'wanted-kind-wantedRent');
      await nextStep(tester, 2);
      await tapChip(tester, 'بالشهر');
      await nextStep(tester, 2);
      expect(_headerWish, findsOneWidget);
      _expectTitleLabel('عنوان الطلب');
      await typeInto(tester, 'goods-title', '');
      _expectExample(_egWantRent);
      _expectDescription(_descWantRent);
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

    testWidgets('AN EDIT of a wish that holds NO photograph draws none and sends none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: const <String>[]), openOnStep: 4);
      _expectPhotos(false);
      expect(find.text(_wishPhotosLabel, skipOffstage: false), findsNothing);
      expect(_headerWish, findsOneWidget);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).images, isEmpty);
      expect(sentOne(api, edit: true).uploadIds, isEmpty);
    });
  });

  group('AN EDIT OF AN OLD WISH THAT HOLDS PHOTOGRAPHS shows them, optional, and sends what it holds (the held rule of the model, for the photographs; plan §10)', () {
    const List<String> two = <String>['https://files.test/one.webp', 'https://files.test/two.webp'];
    Finder removeButtons() => find.descendant(of: find.byType(SitePhotoPicker), matching: find.byIcon(Icons.close), skipOffstage: false);

    for (final (String type, ListingOfferType offer, String what) in <(String, ListingOfferType, String)>[
      ('rebar', _buy, 'a wish to buy'),
      ('mobileCrane', _wantRent, 'a wish to rent'),
    ]) {
      testWidgets('$what with 2 photographs: the section is drawn as «صور الطلب», optional, with both, and the send carries both', (WidgetTester tester) async {
        final Listing held = offer == _buy
            ? savedListing(type: type, offer: offer, unit: 'طن', quantity: 5, images: two)
            : savedListing(type: type, offer: offer, priceUnit: ListingPriceUnit.perMonth, price: 30000, images: two);
        final ApiWrites api = await openGoodsForm(tester, existing: held, openOnStep: 4);
        expect(_header, findsOneWidget, reason: 'the step draws photographs, so its header says so');
        expect(_headerWish, findsNothing);
        expect(find.text(_wishPhotosLabel), findsOneWidget);
        expect(find.text(_wishPhotosHint), findsOneWidget);
        expect(find.text('صور المعروض', skipOffstage: false), findsNothing, reason: 'a wish asks for something, it does not put it on offer');
        expect(find.text(_photosHint, skipOffstage: false), findsNothing, reason: 'and none is required of it');
        expect(removeButtons(), findsNWidgets(2), reason: 'the two photographs it holds, each with its remove button');
        expect(tester.widget<SitePhotoPicker>(find.byType(SitePhotoPicker)).maxImages, 10, reason: 'the seller may add up to ten');
        await sendForm(tester, edit: true);
        final Listing sent = sentOne(api, edit: true);
        expect(sent.offerType, offer);
        expect(sent.images, two);
        expect(sent.uploadIds, hasLength(2));
        expect(wireBodyOf(sent, edit: true)['photos'], <Map<String, String>>[
          <String, String>{'uploadId': '01a0c1d2-0000-7000-8000-000000000001'},
          <String, String>{'uploadId': '01a0c1d2-0000-7000-8000-000000000002'},
        ]);
      });
    }

    testWidgets('removing one of the two sends the other', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: two), openOnStep: 4);
      await bringIntoView(tester, removeButtons().first);
      await tester.tap(removeButtons().first);
      await tester.pump();
      expect(removeButtons(), findsNWidgets(1));
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.images, hasLength(1));
      expect(sent.uploadIds, hasLength(1));
      expect(two, contains(sent.images.single));
    });

    testWidgets('removing both: the section stays under the seller\'s hand, nothing is required, and the wish is sent with none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: two), openOnStep: 4);
      for (int i = 0; i < 2; i++) {
        await bringIntoView(tester, removeButtons().first);
        await tester.tap(removeButtons().first);
        await tester.pump();
      }
      expect(removeButtons(), findsNothing);
      expect(find.text(_wishPhotosLabel, skipOffstage: false), findsOneWidget, reason: 'an emptied section does not vanish under the hand that emptied it');
      await sendForm(tester, edit: true);
      expect(api.updated, hasLength(1), reason: 'sent, not refused on the photographs');
      expect(sentOne(api, edit: true).images, isEmpty);
      expect(sentOne(api, edit: true).uploadIds, isEmpty);
    });

    testWidgets('a refusal of the server that names the photographs is marked on the section the wish now draws (it sends them, so the server may refuse them)', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: two),
          openOnStep: 4,
          refuse: const ApiException(422, 'duplicate_photo', extra: <String, dynamic>{'field': 'photos'}));
      await sendForm(tester, edit: true);
      for (int i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      expect(api.updated, isEmpty);
      expectMarked(tester, 'photos', 'الصورة نفسها أُضيفت مرتين — أزل إحداهما');
      expect(_header, findsOneWidget);
    });

    testWidgets('A NEW WISH draws none and sends none, even with photographs in its draft', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, draft: _draft('rebar', _buy, title: 'مطلوب حديد للمشروع'), openOnStep: 4);
      _expectPhotos(false);
      expect(find.text(_wishPhotosLabel, skipOffstage: false), findsNothing);
      expect(find.byType(SitePhotoPicker, skipOffstage: false), findsNothing);
      expect(_headerWish, findsOneWidget);
      await sendForm(tester);
      expect(sentOne(api).images, isEmpty);
    });

    testWidgets('picking another offer ends the hold: back to «مطلوب» asks first, takes the photographs off, and step 5 has no section', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: two));
      await tapKey(tester, 'offer-choice-sale');
      await tapKey(tester, 'offer-choice-wanted');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('إعلان «مطلوب» لا يحمل صورًا، وستُزال صور هذا الإعلان. متابعة؟'), findsOneWidget);
      await tester.tap(find.text('متابعة'));
      await tester.pumpAndSettle();
      await nextStep(tester);
      await answerStepTwo(tester, 'rebar', _buy);
      await nextStep(tester);
      await tapKey(tester, 'unit-طن');
      await typeInto(tester, 'goods-quantity', '5');
      await nextStep(tester, 2);
      expect(_headerWish, findsOneWidget, reason: 'no photographs held any more, no section, «العنوان والوصف»');
      expect(find.text(_wishPhotosLabel, skipOffstage: false), findsNothing);
      expect(find.byType(SitePhotoPicker, skipOffstage: false), findsNothing);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).images, isEmpty);
    });

    // W1 of the second fix round: changing the way of wanting is not picking another offer, so the hold is not ended and nothing is asked.
    testWidgets('a held wish to BUY an excavator, its way of wanting changed to «للإيجار» in step 1: no question, step 5 still draws «صور الطلب» with both, and the send carries both', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: _buy, unit: kListingTypes['excavator']!.units.first, quantity: 1, images: two));
      await tapKey(tester, 'wanted-kind-wantedRent');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(AlertDialog), findsNothing);
      expect(find.text(_dropsPhotos), findsNothing);
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _wantRent);
      await nextStep(tester);
      await tapChip(tester, 'بالشهر');
      await nextStep(tester, 2);
      expect(_header, findsOneWidget, reason: 'the step draws photographs, so its header says so');
      expect(find.text(_wishPhotosLabel), findsOneWidget, reason: 'under «صور الطلب»');
      expect(find.text(_wishPhotosHint), findsOneWidget);
      expect(removeButtons(), findsNWidgets(2), reason: 'both photographs are on the screen');
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.offerType, _wantRent);
      expect(sent.images, two);
      expect(wireBodyOf(sent, edit: true)['photos'], <Map<String, String>>[
        <String, String>{'uploadId': '01a0c1d2-0000-7000-8000-000000000001'},
        <String, String>{'uploadId': '01a0c1d2-0000-7000-8000-000000000002'},
      ]);
    });

    // W2: a change of the family or the group clears the choice; «مطلوب» again is the same wish, and it still holds its photographs.
    for (final (String what, String type, ListingOfferType offer) in <(String, String, ListingOfferType)>[
      ('the FAMILY changed (materials to equipment), then «مطلوب» and the way of buying', 'excavator', _buy),
      ('the GROUP changed (metals to binders), then «مطلوب»', 'cement', _buy),
    ]) {
      testWidgets('a held wish, $what: no question, the hold stays, step 5 draws «صور الطلب» with both and the send carries both', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: two));
        final ListingTypeSpec to = kListingTypes[type]!;
        if (to.group.family != ListingFamily.materials) await tapChip(tester, to.group.family.label);
        await tapChip(tester, to.group.label);
        await tapChip(tester, to.label);
        await tapKey(tester, 'offer-choice-wanted');
        await tester.pump(const Duration(milliseconds: 300));
        expect(find.byType(AlertDialog), findsNothing, reason: 'it is still a wish, with its photographs on screen');
        expect(find.text(_dropsPhotos), findsNothing);
        if (type == 'excavator') await tapKey(tester, 'wanted-kind-wantedBuy');
        await nextStep(tester);
        await answerStepTwo(tester, type, offer);
        await nextStep(tester);
        if (type == 'cement') {
          await tapKey(tester, 'unit-طن');
          await typeInto(tester, 'goods-quantity', '5');
        }
        await nextStep(tester, 2);
        expect(_header, findsOneWidget);
        expect(find.text(_wishPhotosLabel), findsOneWidget);
        expect(removeButtons(), findsNWidgets(2));
        await sendForm(tester, edit: true);
        final Listing sent = sentOne(api, edit: true);
        expect(<Object>[sent.category, sent.offerType, sent.images], <Object>[type, offer, two]);
        expect(wireBodyOf(sent, edit: true)['photos'], hasLength(2));
      });
    }

    testWidgets('a held wish, the family changed, then «للبيع» and back to «مطلوب»: the hold ended at the sale, so it asks, and «متابعة» takes the photographs off', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: two));
      await tapChip(tester, ListingFamily.equipment.label);
      await tapChip(tester, kListingTypes['excavator']!.group.label);
      await tapChip(tester, kListingTypes['excavator']!.label);
      await tapKey(tester, 'offer-choice-sale');
      await tapKey(tester, 'offer-choice-wanted');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text(_dropsPhotos), findsOneWidget);
      await tester.tap(find.text('متابعة'));
      await tester.pumpAndSettle();
      await tapKey(tester, 'wanted-kind-wantedBuy');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _buy);
      await nextStep(tester, 3);
      expect(_headerWish, findsOneWidget);
      expect(find.text(_wishPhotosLabel, skipOffstage: false), findsNothing);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).images, isEmpty);
    });

    // Y1 of the review of B6: «للإيجار» ends the hold as «للبيع» does. A hire asks its own photographs, so coming back to «مطلوب» asks first, as it does after a sale.
    testWidgets('a held wish to BUY an excavator, «للإيجار» and then «مطلوب» again: the hold ended at the hire, so it asks ONCE, and «متابعة» takes the photographs off: step 5 has no section and the send carries none', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester,
          existing: savedListing(type: 'excavator', offer: _buy, unit: kListingTypes['excavator']!.units.first, quantity: 1, images: two));
      await tapKey(tester, 'offer-choice-rent');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(AlertDialog), findsNothing, reason: 'a hire is not «مطلوب»: nothing to ask on the way there');
      await tapKey(tester, 'offer-choice-wanted');
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byType(AlertDialog), findsOneWidget, reason: 'asked once');
      expect(find.text(_dropsPhotos), findsOneWidget);
      await tester.tap(find.text('متابعة'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsNothing, reason: 'and not twice');
      await tapKey(tester, 'wanted-kind-wantedBuy');
      await nextStep(tester);
      await answerStepTwo(tester, 'excavator', _buy);
      await nextStep(tester, 3);
      expect(find.byType(AlertDialog), findsNothing);
      expect(_headerWish, findsOneWidget, reason: 'no photographs held any more: «العنوان والوصف»');
      expect(find.text(_wishPhotosLabel, skipOffstage: false), findsNothing, reason: 'step 5 has no photographs section');
      expect(find.byType(SitePhotoPicker, skipOffstage: false), findsNothing);
      await sendForm(tester, edit: true);
      final Listing sent = sentOne(api, edit: true);
      expect(sent.offerType, _buy);
      expect(sent.images, isEmpty, reason: 'the send carries no photographs');
      expect(sent.uploadIds, isEmpty);
    });

    // What does not change: an edit of a SALE or a HIRE going to «مطلوب» after the family changed is asked, as it always was.
    for (final (String what, ListingOfferType offer) in <(String, ListingOfferType)>[('a sale', _sale), ('a hire', _rent)]) {
      testWidgets('an edit of $what that holds photographs, the family changed, then «مطلوب»: it asks, and «متابعة» takes them off', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester,
            existing: offer == _sale
                ? savedListing(type: 'cement', offer: offer, priceUnit: ListingPriceUnit.perUnit, unit: 'طن', quantity: 50, price: 900, images: two)
                : savedListing(type: 'excavator', offer: offer, priceUnit: ListingPriceUnit.perDay, price: 450, images: two));
        await tapChip(tester, ListingFamily.tools.label);
        await tapChip(tester, kListingTypes['powerTool']!.group.label);
        await tapChip(tester, kListingTypes['powerTool']!.label);
        await tapKey(tester, 'offer-choice-wanted');
        await tester.pump(const Duration(milliseconds: 300));
        expect(find.text(_dropsPhotos), findsOneWidget);
        await tester.tap(find.text('متابعة'));
        await tester.pumpAndSettle();
        await tapKey(tester, 'wanted-kind-wantedBuy');
        await nextStep(tester);
        await answerStepTwo(tester, 'powerTool', _buy);
        await nextStep(tester);
        await tapKey(tester, 'unit-${kListingTypes['powerTool']!.units.first}');
        await typeInto(tester, 'goods-quantity', '1');
        await nextStep(tester, 2);
        expect(_headerWish, findsOneWidget, reason: 'no hold, no photographs: «العنوان والوصف»');
        expect(find.text(_wishPhotosLabel, skipOffstage: false), findsNothing);
        await sendForm(tester, edit: true);
        expect(<Object>[sentOne(api, edit: true).offerType, sentOne(api, edit: true).images], <Object>[_buy, <String>[]]);
      });
    }
  });

  group('THE WORDS A WISH IS TOLD: its title is refused «للطلب» and the page is «طلب», where a sale and a hire say «عرض» (the second fix round)', () {
    Finder title(String t) => find.text(t);
    void expectPageTitle(String t) {
      for (final String other in <String>['أضف عرضًا للسوق', 'أضف طلبًا للسوق', 'تعديل العرض', 'تعديل الطلب']) {
        expect(title(other), other == t ? findsOneWidget : findsNothing, reason: other);
      }
    }

    for (final (ListingOfferType offer, String type, String refusal) in <(ListingOfferType, String, String)>[
      (_buy, 'rebar', 'اكتب عنوانًا واضحًا للطلب — 5 أحرف على الأقل'),
      (_wantRent, 'mobileCrane', 'اكتب عنوانًا واضحًا للطلب — 5 أحرف على الأقل'),
      (_sale, 'rebar', 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل'),
      (_rent, 'mobileCrane', 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل'),
    ]) {
      testWidgets('a ${offer.name} with a title of two letters is told «${refusal.contains('للطلب') ? 'للطلب' : 'للعرض'}», in the mark and in the banner', (WidgetTester tester) async {
        await openGoodsForm(tester, draft: _draft(type, offer, title: 'ab', photo: !offer.name.startsWith('wanted')), openOnStep: 4);
        await tester.tap(find.text('إرسال للمراجعة'));
        for (int i = 0; i < 12; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expectMarked(tester, 'title', refusal, banner: false);
        expect(bannerText(tester), refusal);
        expect(find.text(refusal.contains('للطلب') ? 'اكتب عنوانًا واضحًا للعرض — 5 أحرف على الأقل' : 'اكتب عنوانًا واضحًا للطلب — 5 أحرف على الأقل', skipOffstage: false), findsNothing);
      });
    }

    for (final (String what, Listing Function() existing, String page) in <(String, Listing Function(), String)>[
      ('an edit of a wish to buy', () => savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5), 'تعديل الطلب'),
      ('an edit of a wish to rent', () => savedListing(type: 'mobileCrane', offer: _wantRent, priceUnit: ListingPriceUnit.perMonth, price: 30000), 'تعديل الطلب'),
      ('an edit of a sale', () => savedListing(type: 'rebar', offer: _sale, unit: 'طن', quantity: 5), 'تعديل العرض'),
      ('an edit of a hire', () => savedListing(type: 'mobileCrane', offer: _rent, priceUnit: ListingPriceUnit.perDay, price: 450), 'تعديل العرض'),
    ]) {
      testWidgets('$what is titled «$page»', (WidgetTester tester) async {
        await openGoodsForm(tester, existing: existing());
        expectPageTitle(page);
      });
    }

    // V3 of the review of B8a: a wish its type no longer offers is folded to another offer when an edit opens, and the title reads the STORED offer, not the folded one.
    for (final (String what, Listing Function() existing, String page) in <(String, Listing Function(), String)>[
      ('an edit of a stored cement wish to RENT (a mode cement is no longer offered)', () => savedListing(type: 'cement', offer: _wantRent, priceUnit: ListingPriceUnit.perMonth, price: 30000), 'تعديل الطلب'),
      ('an edit of a stored cement hire (a mode cement is no longer offered)', () => savedListing(type: 'cement', offer: _rent, priceUnit: ListingPriceUnit.perDay, price: 450), 'تعديل العرض'),
    ]) {
      testWidgets('$what is titled «$page»', (WidgetTester tester) async {
        expect(kListingTypes['cement']!.offerTypes, isNot(contains(ListingOfferType.wantedRent)), reason: 'the premise: cement is not offered a wish to rent');
        expect(kListingTypes['cement']!.offerTypes, isNot(contains(ListingOfferType.rent)), reason: 'the premise: cement is not offered a hire');
        await openGoodsForm(tester, existing: existing());
        expectPageTitle(page);
      });
    }

    testWidgets('a NEW form says «أضف عرضًا للسوق» before any choice and for a sale and a hire, «أضف طلبًا للسوق» once «مطلوب» is chosen, and follows each change of offer in step 1', (WidgetTester tester) async {
      await openGoodsForm(tester);
      expectPageTitle('أضف عرضًا للسوق');
      final ListingTypeSpec excavator = kListingTypes['excavator']!;
      await tapChip(tester, excavator.group.family.label);
      await tapChip(tester, excavator.group.label);
      await tapChip(tester, excavator.label);
      expectPageTitle('أضف عرضًا للسوق');
      await tapKey(tester, 'offer-choice-wanted');
      expectPageTitle('أضف طلبًا للسوق');
      await tapKey(tester, 'wanted-kind-wantedBuy');
      expectPageTitle('أضف طلبًا للسوق');
      await tapKey(tester, 'wanted-kind-wantedRent');
      expectPageTitle('أضف طلبًا للسوق');
      await tapKey(tester, 'offer-choice-sale');
      expectPageTitle('أضف عرضًا للسوق');
      await tapKey(tester, 'offer-choice-rent');
      expectPageTitle('أضف عرضًا للسوق');
      await tapKey(tester, 'offer-choice-wanted');
      expectPageTitle('أضف طلبًا للسوق');
    });

    // Y2 of the review of B6: a change of the family or the group clears the choice, and the title keeps the mode the edit opened with until the seller picks again.
    testWidgets('an edit opened over a WISH stays «تعديل الطلب» when the family and the group are changed (the choice is cleared), until «للبيع» or «للإيجار» is picked', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: const <String>[]));
      expectPageTitle('تعديل الطلب');
      final ListingTypeSpec excavator = kListingTypes['excavator']!;
      await tapChip(tester, excavator.group.family.label);
      expect(find.byKey(const ValueKey<String>('offer-choice-wanted'), skipOffstage: false), findsNothing, reason: 'the choice is cleared: step 1 asks for the type again');
      expectPageTitle('تعديل الطلب');
      await tapChip(tester, excavator.group.label);
      await tapChip(tester, excavator.label);
      expectPageTitle('تعديل الطلب');
      await tapKey(tester, 'offer-choice-rent');
      expectPageTitle('تعديل العرض');
      await tapKey(tester, 'offer-choice-wanted');
      expectPageTitle('تعديل الطلب');
    });

    testWidgets('an edit opened over a SALE stays «تعديل العرض» when the family and the group are changed (the choice is cleared), until «مطلوب» is picked', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _sale, unit: 'طن', quantity: 5, images: const <String>[]));
      expectPageTitle('تعديل العرض');
      final ListingTypeSpec excavator = kListingTypes['excavator']!;
      await tapChip(tester, excavator.group.family.label);
      expect(find.byKey(const ValueKey<String>('offer-choice-wanted'), skipOffstage: false), findsNothing, reason: 'the choice is cleared');
      expectPageTitle('تعديل العرض');
      await tapChip(tester, excavator.group.label);
      await tapChip(tester, excavator.label);
      expectPageTitle('تعديل العرض');
      await tapKey(tester, 'offer-choice-wanted');
      expectPageTitle('تعديل الطلب');
      await tapKey(tester, 'offer-choice-sale');
      expectPageTitle('تعديل العرض');
    });

    testWidgets('an edit opened over a HIRE stays «تعديل العرض» when the family and the group are changed, until «مطلوب» is picked', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'mobileCrane', offer: _rent, priceUnit: ListingPriceUnit.perDay, price: 450, images: const <String>[]));
      expectPageTitle('تعديل العرض');
      final ListingTypeSpec tool = kListingTypes['powerTool']!;
      await tapChip(tester, tool.group.family.label);
      expect(find.byKey(const ValueKey<String>('offer-choice-wanted'), skipOffstage: false), findsNothing, reason: 'the choice is cleared');
      expectPageTitle('تعديل العرض');
      await tapChip(tester, tool.group.label);
      await tapChip(tester, tool.label);
      expectPageTitle('تعديل العرض');
      await tapKey(tester, 'offer-choice-wanted');
      expectPageTitle('تعديل الطلب');
    });

    testWidgets('an EDIT follows the choice too: a wish taken to a sale is «تعديل العرض», and back to «مطلوب» «تعديل الطلب»', (WidgetTester tester) async {
      await openGoodsForm(tester, existing: savedListing(type: 'rebar', offer: _buy, unit: 'طن', quantity: 5, images: const <String>[]));
      expectPageTitle('تعديل الطلب');
      await tapKey(tester, 'offer-choice-sale');
      expectPageTitle('تعديل العرض');
      await tapKey(tester, 'offer-choice-wanted');
      expectPageTitle('تعديل الطلب');
    });
  });
}
