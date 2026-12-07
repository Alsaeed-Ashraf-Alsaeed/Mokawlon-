// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS CATALOGUE C5b, «ELEVEN CHIPS WITH AN ENGLISH WORD ARE ARABIC»: in eight questions of eight types the chip that carried an English word in parentheses (or was the English word alone) is given its Arabic trade term, the trade's loanword in Arabic letters
// («ذراع طويل (Long Reach)» -> «ذراع طويل (لونج ريتش)», «MIG» -> «لحام سلك (ميج)»). The new chip takes the old chip's place; the old chip stays an option AND is retired (a stored answer stays valid, an old app is never refused), just before «أخرى». The seed's eight rows change
// their options and nothing else, and the shared server is deployed BEFORE any app that holds the new chips (the server drops a choice that is not among its options: backend/api/test/listing-catalogue-batch.db.test.ts holds that half).
//
// WHAT IS PINNED HERE, every expectation written out below and never read from the code under test. (1) THE DECLARATIONS of the eight questions as a literal: key, label, kind, the options in order, the retired chips, required, hint; the old chips are options and retired, the new chips
// options and live, the first option of a required one is live, «أخرى» is last. (2) WHAT THE FORM OFFERS per type and mode (26 type-modes): the options less the retired ones, with no Latin letter in any but the elevator's «MRL» acronym, which stays. (3) THE LATIN GUARD: a walk of every type, every mode, step 2, step 3 and the words of
// steps 4 and 5; the Latin-bearing strings among the OFFERED chips, labels, hints and step words equal a literal, each kept for a reason (a standard's name, an acronym printed on the product, a model or size code), and the retired Latin chips
// equal the old chips of `kRenamedChips` (81 = 66 offered + 15 retired since B16; C5b's was 79 = 68 + 11, the four «Grade» chips then deferred). A new English word in a chip fails here until someone decides. (4) THE FORM DRAWN: a new form draws each of the eight questions with the offered chips and nothing selected, and picking a new chip sends exactly
// its text. (5) BOTH DOORS OF THE FORM, each of the old chips (15 since B16), through the real form: an edit and a draft draw the literal's chips, select the new chip alone, draw no old chip, and send the new text on the good and on the wire body (a door that took the raw answers after `openListingInForm` passes every plain-function test of the fold and only these see it). The fold's guards, as plain functions, are in goods_renamed_chips_test.dart, the C5f file whose tombstones C5b flipped.
// GOODS B16 makes it NINE questions and 15 chips: a rebar's «درجة الحديد» said the English «Grade» in four chips («Grade 40», «Grade 60 (ASTM A615)», «Grade 75», «مقاوم للزلازل (Grade 60S)»), deferred until now (R41b). They say «درجة» and keep what the mill
// stamps on the bar: the standard's code «ASTM A615» and the «S» of «60S», which join the kept standards. The four «Grade» chips are retired, so the Latin guard's numbers are 66 offered (37 standards + 29 acronyms) and 15 retired, 81 in all.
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

/// The ONE offered chip of C5b's eight questions that keeps a Latin acronym: the elevator's «بدون غرفة ماكينة (MRL)» (machine-room-less), a device class the trade writes in Latin and the plan keeps («another fact»: it is not one of the 11).
const String _mrl = 'بدون غرفة ماكينة (MRL)';

/// The offered chips of the nine questions that keep a Latin letter, per type, each kept for its reason: the elevator's «MRL», and the three of a rebar's grade that carry what the mill stamps (a standard's code, a grade's mark, B16).
const Map<String, Set<String>> _keptLatinOffered = <String, Set<String>>{
  'elevator': <String>{_mrl},
  'rebar': <String>{'درجة 60 (ASTM A615)', 'B500B', 'مقاوم للزلازل (درجة 60S)'},
};

ListingTypeSpec _t(String key) => kListingTypes[key]!;

final RegExp _latin = RegExp('[A-Za-z]');

// ---------------------------------------------------------------------------------------------------------------- the literal

/// One of the nine questions, written out: where it lives, its words, its chips in order, which of them are retired, and whether it is required.
typedef _Q = ({String type, String key, String label, List<String> options, List<String> retired, bool required, String hint, List<String> offered});

/// THE NINE QUESTIONS AS THE CATALOGUE DECLARES THEM (PLAN-C5 v2 §B15 b.1, and B16's rebar grade), by hand. `offered` is what the form draws: the options less the retired ones, written out as well, so a retired chip put back among the offered ones is a red test and not an edit of both lists.
const List<_Q> _questions = <_Q>[
  (
    type: 'excavator',
    key: 'excavatorClass',
    label: 'فئة الحفار',
    options: <String>['ميني (أقل من 6 طن)', 'صغير (6-15 طن)', 'متوسط (15-30 طن)', 'كبير (30-50 طن)', 'ثقيل (أكثر من 50 طن)', 'ذراع طويل (لونج ريتش)', 'هدم عالي (هاي ريتش)', 'عجل', 'ذراع طويل (Long Reach)', 'هدم عالي (High Reach)', 'أخرى'],
    retired: <String>['ذراع طويل (Long Reach)', 'هدم عالي (High Reach)'],
    required: true,
    hint: 'أقرب فئة لوزن التشغيل، أو نوع خاص كالعجل والذراع الطويل',
    offered: <String>['ميني (أقل من 6 طن)', 'صغير (6-15 طن)', 'متوسط (15-30 طن)', 'كبير (30-50 طن)', 'ثقيل (أكثر من 50 طن)', 'ذراع طويل (لونج ريتش)', 'هدم عالي (هاي ريتش)', 'عجل', 'أخرى'],
  ),
  (
    type: 'towerCrane',
    key: 'craneKind',
    label: 'النوع',
    options: <String>['أفقي الذراع (هامرهيد)', 'مائل الذراع (لافينج)', 'ذاتي التركيب', 'داخلي التسلق', 'أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)', 'أخرى'],
    retired: <String>['أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)'],
    required: true,
    hint: 'بحسب شكل الذراع وطريقة تركيب البرج',
    offered: <String>['أفقي الذراع (هامرهيد)', 'مائل الذراع (لافينج)', 'ذاتي التركيب', 'داخلي التسلق', 'أخرى'],
  ),
  (
    type: 'demolitionHammer',
    key: 'hammerKind',
    label: 'النوع',
    options: <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)', 'أخرى'],
    retired: <String>['هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)'],
    required: true,
    hint: 'بحسب حجم الأداة وقوة ضربتها',
    offered: <String>['دريل دقاق', 'مطرقة هدم (شيبينج)', 'مطرقة كبيرة (بريكر)', 'أخرى'],
  ),
  (
    type: 'scaffoldFrame',
    key: 'systemType',
    label: 'النظام',
    options: <String>['فريم', 'كابلوك', 'رينجلوك', 'أنبوب وكلبس', 'ألمنيوم', 'كابلوك (Cuplock)', 'أخرى'],
    retired: <String>['كابلوك (Cuplock)'],
    required: true,
    hint: 'بحسب طريقة ربط الأعمدة والعوارض ببعضها',
    offered: <String>['فريم', 'كابلوك', 'رينجلوك', 'أنبوب وكلبس', 'ألمنيوم', 'أخرى'],
  ),
  (
    type: 'tyresWheels',
    key: 'tyreKind',
    label: 'النوع',
    options: <String>['هوائي', 'مصمت (سوليد)', 'شبه مصمت', 'جنزير', 'جنط فقط', 'مصمت (Solid)', 'أخرى'],
    retired: <String>['مصمت (Solid)'],
    required: true,
    hint: 'إطار يُنفخ أو مصمت لا يُنفخ، أو الجنط وحده، أو جنزير',
    offered: <String>['هوائي', 'مصمت (سوليد)', 'شبه مصمت', 'جنزير', 'جنط فقط', 'أخرى'],
  ),
  (
    type: 'curtainWall',
    key: 'facadeSystem',
    label: 'النظام',
    options: <String>['ستيك', 'يونيتايزد', 'سبايدر', 'شبه يونيتايزد', 'ألمنيوم كومبوزيت', 'ستيك (Stick)', 'أخرى'],
    retired: <String>['ستيك (Stick)'],
    required: true,
    hint: 'طريقة تركيب الواجهة الزجاجية على المبنى',
    offered: <String>['ستيك', 'يونيتايزد', 'سبايدر', 'شبه يونيتايزد', 'ألمنيوم كومبوزيت', 'أخرى'],
  ),
  (
    type: 'elevator',
    key: 'driveSystem',
    label: 'نظام الحركة',
    options: <String>['جر بالحبال (تراكشن)', 'هيدروليكي', 'بدون غرفة ماكينة (MRL)', 'جر بتروس (Traction)', 'أخرى'],
    retired: <String>['جر بتروس (Traction)'],
    required: false,
    hint: 'طريقة تشغيل المصعد وموضع ماكينته',
    offered: <String>['جر بالحبال (تراكشن)', 'هيدروليكي', 'بدون غرفة ماكينة (MRL)', 'أخرى'],
  ),
  (
    type: 'weldingMachine',
    key: 'weldingMachineKind',
    label: 'النوع',
    options: <String>['ماكينة قوس كهربائي (آرك)', 'لحام سلك (ميج)', 'لحام أرجون (تيج)', 'لحام نقطي', 'لحام أنابيب', 'قطع بلازما', 'قطع أكسي أسيتيلين', 'ماكينة لحام بمولد', 'MIG', 'TIG', 'أخرى'],
    retired: <String>['MIG', 'TIG'],
    required: false,
    hint: 'بحسب طريقة اللحام أو القطع التي تعمل بها الماكينة',
    offered: <String>['ماكينة قوس كهربائي (آرك)', 'لحام سلك (ميج)', 'لحام أرجون (تيج)', 'لحام نقطي', 'لحام أنابيب', 'قطع بلازما', 'قطع أكسي أسيتيلين', 'ماكينة لحام بمولد', 'أخرى'],
  ),
  (
    type: 'rebar',
    key: 'rebarGrade',
    label: 'درجة الحديد',
    options: <String>['درجة 40', 'درجة 60 (ASTM A615)', 'درجة 75', 'B500B', 'مقاوم للزلازل (درجة 60S)', 'Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)', 'أخرى'],
    retired: <String>['Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)'],
    required: true,
    hint: 'مختومة على السيخ نفسه وفي شهادة المصنع',
    offered: <String>['درجة 40', 'درجة 60 (ASTM A615)', 'درجة 75', 'B500B', 'مقاوم للزلازل (درجة 60S)', 'أخرى'],
  ),
];

/// The old chip each new chip replaced, written out (15 pairs: C5b's 11, B16's 4): the chip a stored answer or an old app still holds -> the chip the form offers now.
const List<({String type, String key, String old, String neu})> _pairs = <({String type, String key, String old, String neu})>[
  (type: 'excavator', key: 'excavatorClass', old: 'ذراع طويل (Long Reach)', neu: 'ذراع طويل (لونج ريتش)'),
  (type: 'excavator', key: 'excavatorClass', old: 'هدم عالي (High Reach)', neu: 'هدم عالي (هاي ريتش)'),
  (type: 'towerCrane', key: 'craneKind', old: 'أفقي الذراع (Hammerhead)', neu: 'أفقي الذراع (هامرهيد)'),
  (type: 'towerCrane', key: 'craneKind', old: 'مائل الذراع (Luffing)', neu: 'مائل الذراع (لافينج)'),
  (type: 'demolitionHammer', key: 'hammerKind', old: 'مطرقة كبيرة (Breaker)', neu: 'مطرقة كبيرة (بريكر)'),
  (type: 'scaffoldFrame', key: 'systemType', old: 'كابلوك (Cuplock)', neu: 'كابلوك'),
  (type: 'tyresWheels', key: 'tyreKind', old: 'مصمت (Solid)', neu: 'مصمت (سوليد)'),
  (type: 'curtainWall', key: 'facadeSystem', old: 'ستيك (Stick)', neu: 'ستيك'),
  (type: 'elevator', key: 'driveSystem', old: 'جر بتروس (Traction)', neu: 'جر بالحبال (تراكشن)'),
  (type: 'weldingMachine', key: 'weldingMachineKind', old: 'MIG', neu: 'لحام سلك (ميج)'),
  (type: 'weldingMachine', key: 'weldingMachineKind', old: 'TIG', neu: 'لحام أرجون (تيج)'),
  (type: 'rebar', key: 'rebarGrade', old: 'Grade 40', neu: 'درجة 40'),
  (type: 'rebar', key: 'rebarGrade', old: 'Grade 60 (ASTM A615)', neu: 'درجة 60 (ASTM A615)'),
  (type: 'rebar', key: 'rebarGrade', old: 'Grade 75', neu: 'درجة 75'),
  (type: 'rebar', key: 'rebarGrade', old: 'مقاوم للزلازل (Grade 60S)', neu: 'مقاوم للزلازل (درجة 60S)'),
];

/// The four types that are only sold (a sale and a wish to buy); the other five are hired and wished for hire as well.
const Set<String> _soldOnly = <String>{'tyresWheels', 'curtainWall', 'elevator', 'rebar'};

List<ListingOfferType> _modesOf(String type) => _soldOnly.contains(type) ? _buyModes : _fourModes;

_Q _q(String type) => _questions.firstWhere((_Q q) => q.type == type);

SpecField _declared(String type, String key) => _t(type).fields.firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type does not declare $key'));

SpecField? _asked(String type, ListingOfferType offer, String key) {
  for (final SpecField f in askedFor(_t(type), offer)) {
    if (f.key == key) return f;
  }
  return null;
}

/// The chips a question OFFERS, the form's rule: its options less the retired ones.
List<String> _offered(SpecField f) => <String>[for (final String o in f.options) if (!f.retired.contains(o)) o];

// ---------------------------------------------------------------------------------------------------------------- the Latin guard's literal

/// KEPT, each with its reason. A standard's or a class's own name, which the paperwork prints in Latin (37).
const List<String> _keptStandards = <String>[
  'IP20', 'IP44', 'IP54', 'IP65', 'IP66', 'IP67', // protection classes, with the hint «رمز IP على القطعة»
  'PN6', 'PN10', 'PN12.5', 'PN16', 'PN20', 'PN25', // pipe pressure ratings, with the hint «الرقم بعد PN»
  'PEI 1', 'PEI 2', 'PEI 3', 'PEI 4', 'PEI 5', // tile abrasion classes
  'B500B', // a rebar standard's name
  'درجة 60 (ASTM A615)', 'مقاوم للزلازل (درجة 60S)', // a rebar's grade in Arabic with what the mill stamps: the standard's code, a grade's mark (B16)
  '32.5N', '32.5R', '42.5N', '42.5R', '52.5N', // cement classes
  'بورتلاندي عادي (OPC)', 'مقاوم للأملاح (SRC)', // cement types by their standard acronym
  'PG 64-16', 'PG 70-10', // bitumen grades
  'EN 361', 'EN 354', 'ANSI Z359', 'OSHA', 'EN', 'FM', 'UL', // approval bodies and standards
  'نظام غازي (FM200)', // the gas's trade name
];

/// KEPT: an acronym of a device or a material that the trade writes in Latin (29), the weld wire's spool name included (R51: the Arabic words «سلك لحام» are already in the chip; «MIG» and «TIG» name the process printed on the spool, and the machine's chips say «ميج» and «تيج»).
const List<String> _keptAcronyms = <String>[
  'قاطع مصغّر (MCB)', 'قاطع تسريب (RCD)', 'قاطع مقولب (MCCB)', 'قاطع هوائي (ACB)', // breakers
  'أجهزة تسجيل (DVR / NVR)', 'بدون غرفة ماكينة (MRL)', 'صناديق VAV', 'كمبيوتر (ECU)', 'جهاز GPS مساحي', '8 ميجابكسل (4K)', 'مواسير حديد (IMC / GRC)', 'عوارض خشبية (H20)',
  'PVC', 'UPVC', 'PPR', 'PEX', 'HDPE', 'MDF', 'HDF', // plastics and boards
  'قماش PVC', 'مواسير PVC', 'ألواح WPC', 'ألواح جدارية PVC', 'خشب بلاستيكي (WPC)', 'باركيه HDF', 'فينيل SPC', 'فينيل LVT',
  'سلك لحام MIG', 'سلك لحام TIG', // R51: the spool's printed name (weldConsumableKind), kept beside the machine's «ميج» and «تيج»
];

/// The 15 retired chips that carry an English word: the old chips, written out. Each is still an option (a stored answer is valid) and none is offered. The four «Grade» chips, deferred by R41b until C1's rebar fold could run first, are renamed by B16.
const List<String> _retiredLatin = <String>[
  'ذراع طويل (Long Reach)', 'هدم عالي (High Reach)', 'أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)', 'مطرقة كبيرة (Breaker)', 'كابلوك (Cuplock)', 'مصمت (Solid)', 'ستيك (Stick)', 'جر بتروس (Traction)', 'MIG', 'TIG',
  'Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75', 'مقاوم للزلازل (Grade 60S)',
];

/// KEPT labels (4): the name of the Saudi mark, an acoustic rating, a flooring class, and «Mill Cert» (borderline, kept by the reviewer and the lead).
const List<String> _keptLabels = <String>['شهادة مصنع (Mill Cert)', 'مطابق للمواصفة السعودية (SASO)', 'معامل امتصاص الصوت (NRC)', 'مقاومة الاحتكاك (PEI)'];

/// KEPT hints (9): a code or a unit symbol the seller copies from the plate or the packaging.
const List<String> _keptHints = <String>[
  'الرقم المكتوب على الجهاز بوحدة BTU، مثل 18000',
  'الرقم بعد PN على الماسورة، وهو ضغطها الاسمي بالبار',
  'المكتوب على الإطار أو الجنط، مثل 17.5R25 أو 315/80R22.5',
  'الموصلات المعزولة داخل الغلاف، مثل 4 لكابل 4x16',
  'رمز IP على القطعة، يبيّن حمايتها من الغبار والماء',
  'مقطع العرق الواحد بالمليمتر المربع، مثل 16 لكابل 4x16',
  'مكتوبة على العلبة أو الأسطوانة، مثل E7018',
  'مكتوبة على الكيس، مثل 42.5N',
  'موديل المعدة كما في لوحتها أو كتالوجها، مثل PC200',
];

/// KEPT wish hints (7, goods D2): the same codes, under the questions a WISH words for itself (it says what it needs, not where to read it), each the wish's twin of a kept hint above.
const List<String> _keptWishHints = <String>[
  'الرتبة التي تحتاجها، مثل 42.5N',
  'ما تحتاجه بوحدة BTU بحسب مساحة المكان، مثل 18000',
  'الضغط الاسمي الذي تحتاجه بالبار، وهو الرقم بعد PN',
  'المكتوب على إطارك الحالي، مثل 17.5R25 أو 315/80R22.5',
  'رمز IP الذي تحتاجه، ويبيّن الحماية من الغبار والماء',
  'الرتبة التي تحتاجها، مثل E7018',
  'موديل معدتك كما تجده على لوحتها، مثل PC200',
];

/// KEPT step words (5): the examples of step 5, model codes and a make and model («320D», «TE 70», «P550777»).
const List<String> _keptStepWords = <String>['320D', 'TE 70', 'P550777', 'بوكلين كاتربيلر 320D موديل 2018', 'مطرقة هيلتي TE 70 بحالة ممتازة'];

/// What a walk of a catalogue met that holds a Latin letter, by kind, with how much it reached (a walk of nothing is green too).
typedef _Met = ({
  Set<String> offered,
  Set<String> retired,
  Set<String> labels,
  Set<String> hints,
  Set<String> units,
  Set<String> typeLabels,
  Set<String> stepWords,
  Set<String> stepThree,
  int typeModes,
  int stepTwoQuestions,
  int stepThreeQuestions,
});

/// Walks every type of [types] under every mode it is offered in: step 2 (`askedFor`), step 3 (`unitBoundFieldsFor` for every unit, `priceTermFieldsFor` with and without a delivery), and the words of steps 4 and 5. The Latin-bearing strings it meets, by kind.
_Met _walk(Map<String, ListingTypeSpec> types) {
  final Set<String> offered = <String>{}, retired = <String>{}, labels = <String>{}, hints = <String>{}, units = <String>{}, typeLabels = <String>{}, stepWords = <String>{}, stepThree = <String>{};
  int typeModes = 0, stepTwo = 0, stepThreeQuestions = 0;

  void scan(SpecField f, Set<String>? into) {
    void note(String text, Set<String> set) {
      set.add(text);
      into?.add(text);
    }

    if (_latin.hasMatch(f.label)) note(f.label, labels);
    final String? hint = f.hint;
    if (hint != null && _latin.hasMatch(hint)) note(hint, hints);
    final String? unit = f.unit;
    if (unit != null && _latin.hasMatch(unit)) note(unit, units);
    for (final String o in f.options) {
      if (!_latin.hasMatch(o)) continue;
      note(o, f.retired.contains(o) ? retired : offered);
    }
  }

  void word(String? text) {
    if (text != null && _latin.hasMatch(text)) stepWords.add(text);
  }

  for (final ListingTypeSpec spec in types.values) {
    if (_latin.hasMatch(spec.label)) typeLabels.add(spec.label);
    for (final String unit in spec.units) {
      if (_latin.hasMatch(unit)) units.add(unit);
    }
    for (final ListingOfferType offer in spec.offerTypes) {
      typeModes++;
      final ListingMode mode = listingModeOf(offer);
      for (final SpecField f in askedFor(spec, offer)) {
        stepTwo++;
        scan(f, null);
      }
      for (final String unit in spec.units) {
        for (final SpecField f in unitBoundFieldsFor(spec, offer, unit)) {
          stepThreeQuestions++;
          scan(f, stepThree);
        }
      }
      for (final Map<String, dynamic> specs in <Map<String, dynamic>>[<String, dynamic>{}, <String, dynamic>{'deliveryScope': 'الرياض'}]) {
        for (final SpecField f in priceTermFieldsFor(spec, offer, specs)) {
          stepThreeQuestions++;
          scan(f, stepThree);
        }
      }
      for (final ListingFieldWords w in <ListingFieldWords>[listingPlaceWords(mode), listingBrandWords(mode), listingModelWords(mode, spec), listingPhotosWords(mode)]) {
        word(w.label);
        word(w.hint);
      }
      word(listingTitleExample(spec.group.family, mode, type: spec));
    }
    word(listingModelExample(spec));
  }
  word(kListingTitleHint);
  for (final ListingFamily family in ListingFamily.values) {
    for (final ListingMode? mode in <ListingMode?>[null, ...ListingMode.values]) {
      word(listingTitleExample(family, mode));
      word(listingTitleLabel(mode));
      word(listingDescriptionHint(mode));
    }
  }
  return (
    offered: offered,
    retired: retired,
    labels: labels,
    hints: hints,
    units: units,
    typeLabels: typeLabels,
    stepWords: stepWords,
    stepThree: stepThree,
    typeModes: typeModes,
    stepTwoQuestions: stepTwo,
    stepThreeQuestions: stepThreeQuestions,
  );
}

/// [kListingTypes] with the excavator's «فئة الحفار» offering [planted] as one more chip, as a seller of a new catalogue might add it: the control that the walk SEES a Latin chip that is offered.
Map<String, ListingTypeSpec> _withPlanted(String planted, {bool retiredToo = false}) {
  final ListingTypeSpec real = _t('excavator');
  final SpecField q = _declared('excavator', 'excavatorClass');
  final SpecField changed = SpecField(
    key: q.key,
    label: q.label,
    kind: q.kind,
    options: <String>[...q.options.take(q.options.length - 1), planted, _other],
    required: q.required,
    hint: q.hint,
    retired: <String>[...q.retired, if (retiredToo) planted],
  );
  return <String, ListingTypeSpec>{
    ...kListingTypes,
    'excavator': ListingTypeSpec(key: real.key, label: real.label, group: real.group, units: real.units, offerTypes: real.offerTypes, fields: <SpecField>[for (final SpecField f in real.fields) f.key == q.key ? changed : f]),
  };
}

/// A good saved earlier as a sale (or a hire, priced by the day), holding [specs] over the answers its type requires: what «عروضي» hands the form to edit.
Listing _saved(String type, ListingOfferType offer, Map<String, dynamic> specs) {
  final ListingTypeSpec spec = _t(type);
  final bool timed = listingModeOf(offer).isTimed;
  return savedListing(
    type: type,
    offer: offer,
    priceUnit: timed ? ListingPriceUnit.perDay : ListingPriceUnit.perUnit,
    unit: timed ? '' : spec.units.first,
    quantity: timed ? 0 : 10,
    price: 100,
    specs: <String, dynamic>{...filledSpecs(spec, offer), ...specs},
  );
}

/// The chips of a question that are SELECTED, in the order they are drawn.
List<String> _selectedOf(WidgetTester tester, Finder scope) => <String>[
      for (final ChoiceChip c in tester.widgetList<ChoiceChip>(inside(scope, find.byType(ChoiceChip))))
        if (c.selected) ((c.label as Text).data ?? ''),
    ];

bool _picked(WidgetTester tester, Finder scope, String word) => tester.widget<ChoiceChip>(inside(scope, find.widgetWithText(ChoiceChip, word))).selected;

void main() {
  final GoodsFormSession session = GoodsFormSession();
  setUpAll(() {
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(session.restore);

  // ------------------------------------------------------------------------------------------------------------------------------ 1. the declarations
  group('1. THE DECLARATIONS: the nine questions as the catalogue declares them, field by field, written out', () {
    test('each question is the literal: the key, the label, the kind, the options in order, the retired chips, required, the hint; no unit, no range, offered in every mode the type is', () {
      expect(_questions.length, 9);
      expect(<String>{for (final _Q q in _questions) q.type}.length, 9, reason: '9 questions of 9 different types');
      for (final _Q q in _questions) {
        final SpecField f = _declared(q.type, q.key);
        expect(<Object?>[f.key, f.label, f.kind, f.options, f.retired, f.required, f.hint, f.unit, f.min, f.max, f.offers], <Object?>[q.key, q.label, SpecKind.choice, q.options, q.retired, q.required, q.hint, null, null, null, null], reason: '${q.type} / ${q.key}');
        expect(_offered(f), q.offered, reason: '${q.type} / ${q.key}: the offered chips are the literal\'s');
      }
    });

    test('the old chips are options AND retired, the new chips options and LIVE: 15 pairs, the new chip in the old chip\'s place, the old chips just before «أخرى» after every live chip', () {
      expect(_pairs.length, 15);
      for (final p in _pairs) {
        final SpecField f = _declared(p.type, p.key);
        expect(f.options, contains(p.old), reason: '${p.key}: «${p.old}» stays an option, so a stored answer is valid and an old app is never refused');
        expect(f.retired, contains(p.old), reason: '${p.key}: «${p.old}» is retired, never offered');
        expect(f.options, contains(p.neu), reason: '${p.key}: «${p.neu}» is an option');
        expect(f.retired, isNot(contains(p.neu)), reason: '${p.key}: «${p.neu}» is live');
        expect(_latin.hasMatch(p.old), isTrue, reason: '«${p.old}» is the English one');
        expect(_latin.hasMatch(p.neu), _keptStandards.contains(p.neu), reason: '«${p.neu}» is Arabic, but for a code the mill stamps, kept on its list');
        expect(p.neu.contains('Grade'), isFalse, reason: '«${p.neu}»: no English word');
      }
      for (final _Q q in _questions) {
        final SpecField f = _declared(q.type, q.key);
        final int retired = f.retired.length;
        expect(f.options.last, _other, reason: '${q.key}: «أخرى» last');
        expect(f.options.sublist(f.options.length - 1 - retired, f.options.length - 1).toSet(), f.retired.toSet(), reason: '${q.key}: the retired chips sit just before «أخرى»');
        expect(f.options.toSet().length, f.options.length, reason: '${q.key}: no chip twice');
      }
    });

    test('the first option of every REQUIRED question is live (the harness and a seller who taps the first chip answer with it): seven required, two optional', () {
      final List<_Q> required = <_Q>[for (final _Q q in _questions) if (q.required) q];
      expect(<String>[for (final _Q q in required) q.key], <String>['excavatorClass', 'craneKind', 'hammerKind', 'systemType', 'tyreKind', 'facadeSystem', 'rebarGrade']);
      for (final _Q q in required) {
        final SpecField f = _declared(q.type, q.key);
        expect(f.required, isTrue, reason: q.key);
        expect(f.retired, isNot(contains(f.options.first)), reason: '${q.key}: «${f.options.first}» is first and must be live');
      }
      expect(<String>[for (final _Q q in _questions) if (!q.required) q.key], <String>['driveSystem', 'weldingMachineKind']);
    });

    test('the table the form folds by (`kRenamedChips`) is these 15 pairs, and every new chip it folds into is a live option of the declaration: the fold and the catalogue agree', () {
      final Map<String, Map<String, Map<String, String>>> fold = <String, Map<String, Map<String, String>>>{};
      for (final p in _pairs) {
        fold.putIfAbsent(p.type, () => <String, Map<String, String>>{}).putIfAbsent(p.key, () => <String, String>{})[p.old] = p.neu;
      }
      expect(kRenamedChips, fold);
      for (final MapEntry<String, Map<String, Map<String, String>>> t in kRenamedChips.entries) {
        for (final MapEntry<String, Map<String, String>> q in t.value.entries) {
          final SpecField f = _declared(t.key, q.key);
          for (final MapEntry<String, String> p in q.value.entries) {
            expect(f.options.contains(p.value) && !f.retired.contains(p.value), isTrue, reason: '${q.key}: «${p.value}» is offered');
            expect(f.retired.contains(p.key), isTrue, reason: '${q.key}: «${p.key}» is retired');
          }
        }
      }
    });

    test('the other questions of the nine types are untouched: C4\'s hammer drive, the welding machine and the elevator\'s other questions, and the rebar\'s «القطر», keep their chips', () {
      expect(_declared('demolitionHammer', 'hammerDrive').options, <String>['كهرباء (سلك)', 'بطارية (شحن)', 'بنزين', 'هوائي (كمبروسر)', 'هيدروليك', 'أخرى']);
      expect(_declared('demolitionHammer', 'hammerDrive').retired, isEmpty);
      expect(_declared('towerCrane', 'craneKind').hint, 'بحسب شكل الذراع وطريقة تركيب البرج');
      expect(_declared('elevator', 'driveSystem').options.contains('بدون غرفة ماكينة (MRL)'), isTrue, reason: '«MRL» is a device acronym (kept)');
      expect(_declared('rebar', 'rebarDiameter').options, <String>['8 مم', '10 مم', '12 مم', '14 مم', '16 مم', '18 مم', '20 مم', '22 مم', '25 مم', '28 مم', '32 مم', '40 مم', 'أخرى']);
      expect(_declared('rebar', 'rebarDiameter').retired, isEmpty);
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 2. offered
  group('2. WHAT THE FORM OFFERS, per type and mode (28 type-modes): the options less the retired ones, no Latin letter in any but the kept ones', () {
    test('each of the nine questions is asked in every mode its type is offered in, and draws the literal offered chips: 28 type-modes; no offered chip holds a Latin letter but the elevator\'s «MRL» (a device acronym) and the rebar\'s three mill codes, kept', () {
      int typeModes = 0;
      final Set<String> latinOffered = <String>{};
      for (final _Q q in _questions) {
        expect(_t(q.type).offerTypes, unorderedEquals(_modesOf(q.type)), reason: '${q.type}: CONTROL, the modes written out here are the real ones');
        for (final ListingOfferType mode in _modesOf(q.type)) {
          final SpecField? asked = _asked(q.type, mode, q.key);
          expect(asked, isNotNull, reason: '${q.type} / ${mode.name}: asked');
          expect(_offered(asked!), q.offered, reason: '${q.type} / ${mode.name}');
          for (final String chip in _offered(asked)) {
            expect(_latin.hasMatch(chip), _keptLatinOffered[q.type]?.contains(chip) ?? false, reason: '${q.type} / ${mode.name}: «$chip» is offered and holds a Latin letter (only a kept one may)');
            if (_latin.hasMatch(chip)) latinOffered.add(chip);
          }
          typeModes++;
        }
      }
      expect(typeModes, 28);
      expect(latinOffered, <String>{_mrl, 'درجة 60 (ASTM A615)', 'B500B', 'مقاوم للزلازل (درجة 60S)'}, reason: 'CONTROL: every kept one was met, so the check above had something to refuse');
    });

    test('the retired chips are never offered, in any mode, and are still options of what is asked: the 15 old chips', () {
      int seen = 0;
      for (final p in _pairs) {
        for (final ListingOfferType mode in _modesOf(p.type)) {
          final SpecField asked = _asked(p.type, mode, p.key)!;
          expect(_offered(asked), isNot(contains(p.old)), reason: '${p.type} / ${mode.name}: «${p.old}» is not offered');
          expect(asked.options, contains(p.old), reason: '${p.type} / ${mode.name}: «${p.old}» is still an option');
          expect(_offered(asked), contains(p.neu), reason: '${p.type} / ${mode.name}: «${p.neu}» is offered');
          seen++;
        }
      }
      expect(seen, 46, reason: '15 old chips over their types\' modes: 8 chips of the 5 hired types x 4 modes (32), 7 chips of the 4 sold-only types x 2 modes (14)');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 3. the Latin guard
  group('3. THE LATIN GUARD: every Latin letter the walk meets in an OFFERED chip, a label, a hint or a step word is on a written list, each with its reason; the retired Latin chips are the 15 old ones', () {
    test('the literal lists are what they say: 37 + 29 offered chips (66), 15 retired (81 in all), 4 labels, 9 hints, 7 wish hints, 5 step words, no chip on two lists and none repeated', () {
      expect(<int>[_keptStandards.length, _keptAcronyms.length], <int>[37, 29]);
      final List<String> offered = <String>[..._keptStandards, ..._keptAcronyms];
      expect(offered.length, 66);
      expect(offered.toSet().length, 66, reason: 'no chip on two lists');
      expect(_retiredLatin.length, 15);
      expect(<String>{...offered, ..._retiredLatin}.length, 81, reason: '81 distinct Latin chips: 66 offered and 15 retired');
      expect(offered.where((String c) => c.contains('Grade')), isEmpty, reason: 'no offered chip says the English «Grade» (B16)');
      expect(<int>[_keptLabels.length, _keptHints.length, _keptWishHints.length, _keptStepWords.length], <int>[4, 9, 7, 5]);
      for (final String s in <String>[...offered, ..._retiredLatin, ..._keptLabels, ..._keptHints, ..._keptWishHints, ..._keptStepWords]) {
        expect(_latin.hasMatch(s), isTrue, reason: '«$s» is on a list of Latin strings and holds none');
      }
    });

    test('THE WALK of the real catalogue: the offered Latin chips are the 66 written out, each kept for a reason; the labels, hints and step words are the written ones; no unit and no type label holds a Latin letter', () {
      final _Met met = _walk(kListingTypes);
      expect(met.offered.toList()..sort(), <String>[..._keptStandards, ..._keptAcronyms]..sort(), reason: 'A NEW ENGLISH WORD IN AN OFFERED CHIP fails here until someone decides it');
      expect(met.labels.toList()..sort(), <String>[..._keptLabels]..sort());
      expect(met.hints.toList()..sort(), <String>[..._keptHints, ..._keptWishHints]..sort());
      expect(met.stepWords.toList()..sort(), <String>[..._keptStepWords]..sort());
      expect(met.units, isEmpty);
      expect(met.typeLabels, isEmpty);
    });

    test('the retired Latin chips the walk meets are the 15 old chips, and they are the keys of `kRenamedChips` (two independent sources: the literal above and the table the form folds by)', () {
      final _Met met = _walk(kListingTypes);
      expect(met.retired.toList()..sort(), <String>[..._retiredLatin]..sort());
      final Set<String> folded = <String>{
        for (final Map<String, Map<String, String>> t in kRenamedChips.values)
          for (final Map<String, String> q in t.values) ...q.keys,
      };
      expect(folded, _retiredLatin.toSet());
      // The old chip is the one that holds the English; a retired chip without Latin letters (C1's, C2's and C4's) is not in this set.
      for (final String o in _retiredLatin) {
        expect(_latin.hasMatch(o), isTrue, reason: o);
      }
    });

    test('step 3 (the unit-bound questions and the price terms) contributes no Latin string, and the walk REACHED it: every type, every mode, step 2 and step 3 questions met, and the words of steps 4 and 5', () {
      final _Met met = _walk(kListingTypes);
      expect(met.stepThree, isEmpty);
      // CONTROLS: a walk of nothing is green too.
      expect(met.typeModes, greaterThan(300), reason: 'every type under every mode it is offered in');
      expect(met.stepTwoQuestions, greaterThan(5000));
      expect(met.stepThreeQuestions, greaterThan(300));
      // ignore: avoid_print
      print('C5b latin walk: ${met.typeModes} type-modes, ${met.stepTwoQuestions} step-2 questions, ${met.stepThreeQuestions} step-3 questions; ${met.offered.length} offered + ${met.retired.length} retired Latin chips, ${met.labels.length} labels, ${met.hints.length} hints, ${met.stepWords.length} step words');
    });

    test('THE GUARD FIRES: a Latin chip offered in an eighth-question list is found by the walk (and not equal to the literal); the same chip retired is a retired Latin chip and is not offered', () {
      final _Met planted = _walk(_withPlanted('ذراع طويل (Long Reach 2)'));
      expect(planted.offered.contains('ذراع طويل (Long Reach 2)'), isTrue, reason: 'the offered planted chip is met');
      expect(planted.offered.toList()..sort(), isNot(<String>[..._keptStandards, ..._keptAcronyms]..sort()), reason: 'and the literal no longer matches: the guard is red');
      final _Met retired = _walk(_withPlanted('ذراع طويل (Long Reach 2)', retiredToo: true));
      expect(retired.offered.contains('ذراع طويل (Long Reach 2)'), isFalse, reason: 'retired, it is not offered');
      expect(retired.retired.contains('ذراع طويل (Long Reach 2)'), isTrue);
      expect(retired.retired.toList()..sort(), isNot(<String>[..._retiredLatin]..sort()), reason: 'and an unlisted retired Latin chip is red too');
    });
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 4. the form drawn
  group('4. THE FORM DRAWN: a new form draws each of the nine questions with its offered chips and nothing picked; picking a new chip sends exactly its text', () {
    for (final _Q q in _questions) {
      testWidgets('a new ${q.type} (sale) draws «${q.label}» with ${q.offered.length} chips, in order, «أخرى» last, no Latin word (but the kept codes) and none selected', (WidgetTester tester) async {
        // The draft answers nothing of step 2, so what is drawn is the question as a seller meets it.
        await openStepTwo(tester, stepTwoDraft(q.type, _sale, extra: <String, dynamic>{'specs': <String, dynamic>{}}));
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(q.type, _sale, q.key);
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), q.offered);
        for (final String chip in q.offered) {
          expect(_picked(tester, scope, chip), isFalse, reason: '«$chip» is not selected on a new form');
          expect(_latin.hasMatch(chip), _keptLatinOffered[q.type]?.contains(chip) ?? false, reason: '«$chip»: Arabic, but for a kept code');
        }
        for (final String old in q.retired) {
          if (!_latin.hasMatch(old)) continue;
          expect(inside(scope, find.widgetWithText(ChoiceChip, old)), findsNothing, reason: 'the old chip «$old» is not drawn');
        }
      });
    }

    testWidgets('a HIRE of an excavator draws the same chips (the machine is hired as well as sold)', (WidgetTester tester) async {
      await openStepTwo(tester, stepTwoDraft('excavator', _rent, extra: <String, dynamic>{'specs': <String, dynamic>{}}));
      expect(chipsOf(tester, scopeOf('excavator', _rent, 'excavatorClass')), _q('excavator').offered);
    });

    for (final p in _pairs) {
      testWidgets('a new ${p.type} picks «${p.neu}» and the send holds exactly that text', (WidgetTester tester) async {
        final ListingTypeSpec spec = _t(p.type);
        final Map<String, dynamic> draft = stepTwoDraft(p.type, _sale, extra: <String, dynamic>{'unit': spec.units.first, 'quantity': '5'});
        final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(p.type, _sale, p.key);
        final Finder target = inside(scope, find.widgetWithText(ChoiceChip, p.neu));
        expect(target, findsOneWidget, reason: '«${p.neu}» is drawn once');
        await bringIntoView(tester, target);
        await tester.tap(target);
        await tester.pump();
        expect(_picked(tester, scope, p.neu), isTrue, reason: '«${p.neu}» is selected');
        await nextStep(tester, 3);
        await sendForm(tester);
        expect(sentOne(api).specs[p.key], p.neu, reason: 'what is sent is the Arabic chip');
      });
    }
  });

  // ------------------------------------------------------------------------------------------------------------------------------ 5. both doors
  // THE FORM'S TWO DOORS, each of the 15 old chips (C5f review, the two departures). `openListingInForm` is called by the edit door (`_specs.addAll(opened.specs)`) and by the draft door (`_specs.addAll(opening.specs)`) of
  // listing_form_page.dart; a door that called it and then took the RAW answers instead would pass every plain-function test of the fold, and only a test through the real form can see it. So each old chip is held through the
  // edit door and through the draft door: the question draws the offered chips of the literal above and nothing else, the NEW chip is the one selected (and the only one), the old chip is not drawn, and the save sends the new text,
  // on the good the form hands the API and on the wire body it makes of it.
  group('5. BOTH DOORS OF THE FORM, each of the 15 old chips: the new chip is drawn selected, once, the old chip is not drawn, and the new chip is sent', () {
    for (final p in _pairs) {
      final _Q q = _q(p.type);
      final ListingTypeSpec spec = _t(p.type);
      testWidgets('EDIT DOOR: a saved ${p.type} holding «${p.old}» draws ${q.offered.length} chips, selects «${p.neu}» alone, draws no «${p.old}», and the save sends «${p.neu}»', (WidgetTester tester) async {
        final ApiWrites api = await openGoodsForm(tester, existing: _saved(p.type, _sale, <String, dynamic>{p.key: p.old}), screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(p.type, _sale, p.key);
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), q.offered, reason: 'the chips of the literal, in order, «أخرى» last');
        expect(_selectedOf(tester, scope), <String>[p.neu], reason: 'one chip is selected and it is the new one');
        expect(inside(scope, find.widgetWithText(ChoiceChip, p.old)), findsNothing, reason: 'the old chip is not drawn');
        await nextStep(tester, 3);
        await sendForm(tester, edit: true);
        final Listing sent = sentOne(api, edit: true);
        expect(sent.specs[p.key], p.neu, reason: 'the good the form sent');
        expect((wireBodyOf(sent, edit: true)['specs'] as Map<String, dynamic>)[p.key], p.neu, reason: 'the body the API is given');
      });

      testWidgets('DRAFT DOOR: a draft of ${p.type} holding «${p.old}» draws ${q.offered.length} chips, selects «${p.neu}» alone, draws no «${p.old}», and the save sends «${p.neu}»', (WidgetTester tester) async {
        final Map<String, dynamic> draft = stepTwoDraft(p.type, _sale, specs: <String, dynamic>{p.key: p.old}, extra: <String, dynamic>{'unit': spec.units.first, 'quantity': '5'});
        final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
        expect(stepTwoTitle, findsOneWidget);
        final Finder scope = scopeOf(p.type, _sale, p.key);
        expect(scope, findsOneWidget);
        expect(chipsOf(tester, scope), q.offered, reason: 'the chips of the literal, in order, «أخرى» last');
        expect(_selectedOf(tester, scope), <String>[p.neu], reason: 'one chip is selected and it is the new one');
        expect(inside(scope, find.widgetWithText(ChoiceChip, p.old)), findsNothing, reason: 'the old chip is not drawn');
        await nextStep(tester, 3);
        await sendForm(tester);
        final Listing sent = sentOne(api);
        expect(sent.specs[p.key], p.neu, reason: 'the good the form sent');
        expect((wireBodyOf(sent)['specs'] as Map<String, dynamic>)[p.key], p.neu, reason: 'the body the API is given');
      });
    }

    testWidgets('a HIRE, edit door: a saved excavator hire holding «هدم عالي (High Reach)» draws the literal chips, selects «هدم عالي (هاي ريتش)» alone, and the save sends it', (WidgetTester tester) async {
      final ApiWrites api = await openGoodsForm(tester, existing: _saved('excavator', _rent, <String, dynamic>{'excavatorClass': 'هدم عالي (High Reach)'}), screen: kTallStep, openOnStep: 1);
      final Finder scope = scopeOf('excavator', _rent, 'excavatorClass');
      expect(chipsOf(tester, scope), _q('excavator').offered);
      expect(_selectedOf(tester, scope), <String>['هدم عالي (هاي ريتش)']);
      await nextStep(tester, 3);
      await sendForm(tester, edit: true);
      expect(sentOne(api, edit: true).specs['excavatorClass'], 'هدم عالي (هاي ريتش)');
    });

    testWidgets('a HIRE, draft door: a draft of an excavator hire holding «ذراع طويل (Long Reach)» draws the literal chips, selects «ذراع طويل (لونج ريتش)» alone, and the save sends it', (WidgetTester tester) async {
      final Map<String, dynamic> draft = stepTwoDraft('excavator', _rent, specs: <String, dynamic>{'excavatorClass': 'ذراع طويل (Long Reach)'}, extra: <String, dynamic>{'price': '500'});
      final ApiWrites api = await openGoodsForm(tester, draft: draft, screen: kTallStep, openOnStep: 1);
      final Finder scope = scopeOf('excavator', _rent, 'excavatorClass');
      expect(chipsOf(tester, scope), _q('excavator').offered);
      expect(_selectedOf(tester, scope), <String>['ذراع طويل (لونج ريتش)']);
      await nextStep(tester, 3);
      await sendForm(tester);
      expect(sentOne(api).specs['excavatorClass'], 'ذراع طويل (لونج ريتش)');
    });
  });
}
