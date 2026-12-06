// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A HINT UNDER EVERY QUESTION OF EVERY GOODS TYPE (goods plan §9, G6, batches B8a, B8b, B8c and B8d; owner GO 25 Nov 2026, and on the form's Arabic, 26 Nov: «approve all of them but review and make sure
// they are descriptive»). Form copy only: never stored, never sent, no validation reads it. The hint is declared inline on the question in `listing_schema.dart`, as the property catalogue does.
//
// WHAT IS PINNED HERE. (1) COVERAGE: every question every goods type (the «أخرى» types included, in every family) is asked in every mode it is offered in (`askedFor`) has a hint. Nothing is exempt: B8d deleted the key set that excused the
// five shared blocks (`kSharedBlockKeys`) and the skip of the «أخرى» types, so a question of any block, under any type and mode, that has no hint is a red test. (2) THE RULES a hint keeps: it is not the label, ends
// in no full stop, is short, holds no digit but a Latin one, promises nothing, says nothing of «المعروض», of «الآن» (a wish reads it too) or of «في السوق», and holds none of the characters the catalogue generator's reader of this file is not told about.
// (3) THE WORDS: every word the catalogue declares for a materials question, as (type, mode, question) -> exact hint, written out by hand here and never read from the catalogue, across every group, so a changed word is a red test and not a
// silent edit (the equipment family's are in `goods_hints_equipment_pins.dart`, held by `goods_hints_equipment_test.dart`, the tools and spare-parts families' in `goods_hints_tools_pins.dart`, held by `goods_hints_tools_test.dart`, and the five shared blocks'
// and the «أخرى» types' in `goods_hints_shared_pins.dart`, held by `goods_hints_shared_test.dart`). (4) THE WORDING OF A MODE keeps a hint: `_worded` hands it on in every mode (the few a mode words for itself are named below and pinned in the shared pins), and
// step 3's unit-bound questions carry it under the label they are reworded to. (5) THE SHARED CONSTS: one declaration, one hint, for every type that uses it, the types of other families included.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';

import 'goods_hints_equipment_pins.dart';
import 'goods_hints_shared_pins.dart';
import 'goods_hints_tools_pins.dart';
import 'goods_hints_wish_pins.dart';

/// The five families of the catalogue, all of which are walked (written out, not derived): B8d removed the set that listed the families a hint was owed in, so a type of a family nobody listed (the one «أخرى» type of the general group was
/// outside the walk until now) cannot be outside it again. A family added to the enum is a red test until it is written here.
const Set<ListingFamily> kWalkedFamilies = <ListingFamily>{ListingFamily.materials, ListingFamily.equipment, ListingFamily.tools, ListingFamily.spareParts, ListingFamily.other};

typedef _Question = ({ListingTypeSpec spec, ListingOfferType offer, SpecField field});

/// (question key | the sale's sentence) -> what a WISH reads instead (goods D2): the 61 questions whose sale sentence tells the person where to read the answer, from the hand-written `kWishPins`.
final Map<String, String> _wishWordsOf = <String, String>{for (final p in kWishPins) '${p.key}|${p.sale}': p.wish};

/// The (question key | mode) pairs whose hint a MODE words for itself, written out (B8d): «الحالة» of a hire (the catalogue's is a sale's, which explains «فائض مشروع»), «صفة المعلن» of a wish (a request, not an ad), «التوفر» of a hire (no shipment
/// on its way), «نطاق الخدمة» of a hire (B5's), «المشغّل» and «مطلوب نقلها للموقع» of a wish to hire. The wish's «سنة الصنع (من)» (B8b) and «الحالة المقبولة» (B8d) are told apart by the key and the wish alone. Everything else a hint says is
/// the catalogue's, in every mode.
const Set<String> _wordedByMode = <String>{'condition|rent', 'sellerKind|wantedBuy', 'sellerKind|wantedRent', 'availability|rent', 'deliveryScope|rent', 'requestScope|wantedRent', 'deliveryToSite|wantedRent'};

/// The (type | question) pairs whose hint a TYPE words for itself, in every mode, and the words (goods catalogue C5a, `kRetiredChipsOfType`): the seven machines that are not offered «كهرباء» do not say the machine block's «الوقود أو الكهرباء…»
/// (it would name a chip that is not there) but the fuel of the engine, and a lowbed trailer says its own. Written out, never read from the table; the same words are pinned per type in `goods_hints_equipment_pins.dart`.
const Map<String, String> _wordedByType = <String, String>{
  'bulldozer|powerSource': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'grader|powerSource': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'asphaltPaver|powerSource': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'waterTanker|powerSource': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'lowbedTrailer|powerSource': 'وقود محرك الرأس القاطر، واتركه فارغًا للمقطورة وحدها',
  'flatbedTruck|powerSource': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  'fuelTanker|powerSource': 'الوقود الذي يشغّل المحرك، كما في بيانات الصانع',
  // «نوع الجر» (goods B17): 16 machines hide chips they are not sold with, and their words name none of them (a crusher keeps the catalogue's).
  'excavator|driveType': 'ما تسير عليه المعدة بنفسها',
  'wheelLoader|driveType': 'ما تسير عليه المعدة بنفسها',
  'backhoeLoader|driveType': 'ما تسير عليه المعدة بنفسها',
  'skidSteer|driveType': 'ما تسير عليه المعدة بنفسها',
  'bulldozer|driveType': 'ما تسير عليه المعدة بنفسها',
  'grader|driveType': 'ما تسير عليه المعدة بنفسها',
  'roller|driveType': 'ما تسير عليه المعدة بنفسها، أو مقطورة إن كانت تُجر',
  'mobileCrane|driveType': 'ما تسير عليه المعدة بنفسها',
  'towerCrane|driveType': 'ثابت إن كانت تُركّب في مكانها، أو مقطورة إن كانت تُجر',
  'forklift|driveType': 'ما تسير عليه المعدة بنفسها',
  'manLift|driveType': 'ما تسير عليه المعدة بنفسها، أو مقطورة إن كانت تُجر',
  'scissorLift|driveType': 'ما تسير عليه المعدة بنفسها',
  'telehandler|driveType': 'ما تسير عليه المعدة بنفسها',
  'hoistWinch|driveType': 'ثابت إن كانت تُركّب في مكانها',
  'pilingRig|driveType': 'ما تسير عليه المعدة بنفسها',
  'asphaltPaver|driveType': 'ما تسير عليه المعدة بنفسها',
};

/// Every question every goods type is asked in every mode it is offered in: no key is exempt, no type is skipped.
Iterable<_Question> _hintedQuestions() sync* {
  for (final ListingTypeSpec spec in kListingTypes.values) {
    for (final ListingOfferType offer in spec.offerTypes) {
      for (final SpecField f in askedFor(spec, offer)) {
        yield (spec: spec, offer: offer, field: f);
      }
    }
  }
}

String _where(_Question q) => '${q.spec.key} / ${q.offer.name} / ${q.field.key}';

/// (type, mode, question) -> the exact hint. Written by hand.
const List<({String type, ListingOfferType offer, String key, String hint})> _pins = <({String type, ListingOfferType offer, String key, String hint})>[
  (type: 'cement', offer: ListingOfferType.sale, key: 'strengthClass', hint: 'مكتوبة على الكيس، مثل 42.5N'),
  (type: 'cement', offer: ListingOfferType.wantedBuy, key: 'strengthClass', hint: 'الرتبة التي تحتاجها، مثل 42.5N'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'cementType', hint: 'كما هو مكتوب على الكيس أو في بيانات المصنع'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'packaging', hint: 'كيف يُسلَّم الطن — سائبًا في صهريج أو معبّأً في أكياس'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'palletCount', hint: 'كما تصل من المصنع، مثل 40 كيسًا'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'storageCondition', hint: 'مكان حفظ الأكياس قبل التسليم، فالرطوبة تُفسد ما فيها'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'batchDate', hint: 'التاريخ المطبوع على العبوة أو الكيس كتاريخ إنتاج'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'shelfLifeMonths', hint: 'كم شهرًا بقي قبل انتهاء الصلاحية المطبوعة عليه، مثل 6'),
  (type: 'cement', offer: ListingOfferType.wantedBuy, key: 'sasoCertified', hint: 'نعم إن طلبته بشهادة من هيئة المواصفات السعودية'),
  (type: 'readyMixConcrete', offer: ListingOfferType.wantedBuy, key: 'concreteStrength', hint: 'الرقم المحدد في مواصفة الخلطة أو مخطط المشروع'),
  (type: 'readyMixConcrete', offer: ListingOfferType.sale, key: 'minPourM3', hint: 'أقل كمية تُورَّد في الصبة الواحدة، مثل 3'),
  (type: 'sand', offer: ListingOfferType.sale, key: 'truckLoadM3', hint: 'حمولة الشاحنة الواحدة بالمتر المكعب، مثل 20'),
  (type: 'gravel', offer: ListingOfferType.wantedBuy, key: 'aggregateKind', hint: 'اسمها المتداول عند المقاولين، باللون أو المقاس أو الاستعمال'),
  (type: 'fillSoil', offer: ListingOfferType.sale, key: 'sulfateTested', hint: 'نعم إذا فُحص محتوى الأملاح والكبريتات بمختبر'),
  (type: 'asphaltMix', offer: ListingOfferType.sale, key: 'nominalSizeMm', hint: 'أكبر حجم لحبّات الحصى في الخلطة، مثل 19'),
  (type: 'asphaltMix', offer: ListingOfferType.sale, key: 'minLoadTon', hint: 'أقل حمولة تُقبل في الطلب الواحد، مثل 20'),
  (type: 'redBrick', offer: ListingOfferType.wantedBuy, key: 'dimensions', hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم'),
  (type: 'precastConcrete', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم'),
  (type: 'interlockPavers', offer: ListingOfferType.sale, key: 'dimensions', hint: 'طول القطعة وعرضها، مثل 20×10 سم'),
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م'),
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'blockSize', hint: 'سماكة الجدار الذي يبنيه، مثل 20 للبلوك 40×20×20'),
  (type: 'redBrick', offer: ListingOfferType.sale, key: 'compressiveStrength', hint: 'كما في تقرير فحص القطعة بالمختبر، مثل 70'),
  (type: 'precastConcrete', offer: ListingOfferType.wantedBuy, key: 'solidHollow', hint: 'عدد الفتحات الداخلية في القطعة، والمصمت بلا فتحات'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'rebarGrade', hint: 'مختومة على السيخ نفسه وفي شهادة المصنع'),
  (type: 'rebar', offer: ListingOfferType.wantedBuy, key: 'cutAndBendService', hint: 'نعم إذا كان الحديد يُقصّ ويُثنى حسب مخطط المشتري'),
  (type: 'rebar', offer: ListingOfferType.wantedBuy, key: 'millCertificate', hint: 'نعم إن كنت تطلب معه شهادة المصنع بتحليل المعدن وخواصه'),
  (type: 'wireMesh', offer: ListingOfferType.sale, key: 'gradeText', hint: 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة'),
  (type: 'steelStructure', offer: ListingOfferType.sale, key: 'spanM', hint: 'المسافة بين الركيزتين الرئيسيتين على جانبي الهيكل، مثل 24'),
  (type: 'waterproofing', offer: ListingOfferType.sale, key: 'thicknessMm', hint: 'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4'),
  (type: 'fireproofing', offer: ListingOfferType.wantedBuy, key: 'thicknessMm', hint: 'سُمك الطبقة الذي تحتاجه بالمليمتر، مثل 4'),
  (type: 'pipesFittings', offer: ListingOfferType.sale, key: 'thicknessMm', hint: 'سُمك جدار الماسورة بالمليمتر، من بيانات المصنع، مثل 3.2'),
  (type: 'pipesFittings', offer: ListingOfferType.sale, key: 'pressureRating', hint: 'الرقم بعد PN على الماسورة، وهو ضغطها الاسمي بالبار'),
  (type: 'pipesFittings', offer: ListingOfferType.sale, key: 'application', hint: 'الأنظمة التي تناسبها المواسير بحسب بيانات المصنع'),
  (type: 'waterproofing', offer: ListingOfferType.sale, key: 'application', hint: 'الأماكن التي يصلح لها العزل بحسب بيانات المنتج'),
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'application', hint: 'الأماكن التي تصلح لها القطعة بحسب بيانات المنتج'),
  (type: 'thermalInsulation', offer: ListingOfferType.sale, key: 'thermalConductivity', hint: 'من بيانات المنتج، وكلما قلّ الرقم زاد العزل، مثل 0.035'),
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'peiRating', hint: 'تحمّل السطح للتآكل من 1 إلى 5 والأعلى أقوى، لا الانزلاق'),
  (type: 'marbleGranite', offer: ListingOfferType.sale, key: 'areaPerBox', hint: 'مكتوبة على الكرتون أو الصندوق، مثل 1.44'),
  (type: 'gypsumBoard', offer: ListingOfferType.sale, key: 'moistureResistant', hint: 'نعم إذا كان اللوح مخصصًا للأماكن الرطبة كالحمامات'),
  (type: 'gypsumBoard', offer: ListingOfferType.sale, key: 'fireRating', hint: 'المدة التي يصمد فيها أمام الحريق، كما في شهادة الاختبار'),
  (type: 'paint', offer: ListingOfferType.wantedBuy, key: 'coveragePerUnit', hint: 'أقل مساحة تقبل أن يغطيها بطبقة واحدة'),
  (type: 'paint', offer: ListingOfferType.sale, key: 'packageVolumeL', hint: 'مكتوب على العبوة باللتر، مثل 18'),
  (type: 'waterTank', offer: ListingOfferType.sale, key: 'tankCapacityL', hint: 'حجم الماء الذي يتسع له الخزان، مثل 1000'),
  (type: 'waterHeater', offer: ListingOfferType.sale, key: 'tankCapacityL', hint: 'حجم الخزان من الداخل كما في بيانات المصنع'),
  (type: 'cablesWires', offer: ListingOfferType.sale, key: 'conductorSize', hint: 'مقطع العرق الواحد بالمليمتر المربع، مثل 16 لكابل 4x16'),
  (type: 'airConditioner', offer: ListingOfferType.sale, key: 'capacityBtu', hint: 'الرقم المكتوب على الجهاز بوحدة BTU، مثل 18000'),
  (type: 'generatorSet', offer: ListingOfferType.rent, key: 'powerKva', hint: 'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100'),
  (type: 'generatorSet', offer: ListingOfferType.wantedRent, key: 'soundProof', hint: 'نعم إذا كان المولد داخل غطاء عازل للصوت'),
  // A generator set's «مصدر الطاقة» is its own (C2): the fuel of its engine, in every mode a generator is offered in.
  (type: 'generatorSet', offer: ListingOfferType.sale, key: 'powerSource', hint: 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته'),
  (type: 'generatorSet', offer: ListingOfferType.rent, key: 'powerSource', hint: 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته'),
  (type: 'generatorSet', offer: ListingOfferType.wantedBuy, key: 'powerSource', hint: 'الوقود الذي تريد أن يعمل به محرك المولد'),
  (type: 'generatorSet', offer: ListingOfferType.wantedRent, key: 'powerSource', hint: 'الوقود الذي تريد أن يعمل به محرك المولد'),
  // C4: a generator set asks the year in every mode (the machine block's words in a sale and a hire, a wish's in a wish) and its hours in a sale and a hire only, with the generator's own hint (the machine block's says «لا الكيلومترات», a vehicle's).
  (type: 'generatorSet', offer: ListingOfferType.sale, key: 'manufactureYear', hint: 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018'),
  (type: 'generatorSet', offer: ListingOfferType.rent, key: 'manufactureYear', hint: 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018'),
  (type: 'generatorSet', offer: ListingOfferType.wantedBuy, key: 'manufactureYear', hint: 'أقدم سنة صنع تقبلها، مثل 2018'),
  (type: 'generatorSet', offer: ListingOfferType.wantedRent, key: 'manufactureYear', hint: 'أقدم سنة صنع تقبلها، مثل 2018'),
  (type: 'generatorSet', offer: ListingOfferType.sale, key: 'operatingHours', hint: 'من عداد ساعات المولد، مثل 4500 ساعة'),
  (type: 'generatorSet', offer: ListingOfferType.rent, key: 'operatingHours', hint: 'من عداد ساعات المولد، مثل 4500 ساعة'),
  (type: 'waterPump', offer: ListingOfferType.sale, key: 'powerSource', hint: 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع'),
  (type: 'waterPump', offer: ListingOfferType.sale, key: 'enginePowerHp', hint: 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا'),
  (type: 'lighting', offer: ListingOfferType.sale, key: 'ipRating', hint: 'رمز IP على القطعة، يبيّن حمايتها من الغبار والماء'),
  (type: 'window', offer: ListingOfferType.sale, key: 'glazing', hint: 'طبقات الزجاج المركّب في الفتحة ومعالجته'),
  (type: 'doorWood', offer: ListingOfferType.sale, key: 'installationIncluded', hint: 'نعم إذا كان السعر يشمل تركيبه في الموقع'),
  (type: 'shadesCanopies', offer: ListingOfferType.sale, key: 'installationIncluded', hint: 'نعم إذا كان السعر يشمل تركيبه في الموقع'),
  (type: 'elevator', offer: ListingOfferType.sale, key: 'speedMps', hint: 'سرعة المصعد في بيانات المصنع، مثل 1'),
  (type: 'elevator', offer: ListingOfferType.sale, key: 'capacityTons', hint: 'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته'),
  (type: 'wallCovering', offer: ListingOfferType.sale, key: 'areaPerRoll', hint: 'مكتوبة على اللفة، مثل 5.3'),
  (type: 'hvacDuct', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م'),
  (type: 'paint', offer: ListingOfferType.sale, key: 'colour', hint: 'الغالب على المنتج، مع رقمه إن كان له رقم في كتالوج المصنّع'),
  (type: 'curtainWall', offer: ListingOfferType.sale, key: 'areaM2', hint: 'إجمالي ما يغطيه المنتج بالمتر المربع، مثل 500'),
  (type: 'acousticInsulation', offer: ListingOfferType.sale, key: 'density', hint: 'وزن المتر المكعب من المادة في بيانات المنتج، مثل 30'),
  (type: 'thermalInsulation', offer: ListingOfferType.wantedBuy, key: 'density', hint: 'وزن المتر المكعب من المادة الذي تحتاجه، مثل 30'),
  (type: 'fireSystem', offer: ListingOfferType.sale, key: 'approvalBody', hint: 'الجهة التي اعتمدت المنتج، وتجدها على الشهادة أو العلبة'),
  (type: 'securitySystem', offer: ListingOfferType.sale, key: 'cameraResolution', hint: 'دقة صورة الكاميرا بالميجابكسل، تظهر على علبتها'),
  // The rest of the words, one pin for each declaration not pinned above (a sale: every materials type is sold).
  (type: 'cement', offer: ListingOfferType.sale, key: 'saberCert', hint: 'الرقم المكتوب على شهادة المنتج الصادرة عبر منصة سابر'),
  (type: 'interlockPavers', offer: ListingOfferType.sale, key: 'thicknessMm', hint: 'سُمك البلاطة بالمليمتر، مثل 60 أو 80'),
  // The shared «السماكة» (a board's or a tile's: the pavers' was its only pin until C2 gave them their own words).
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'thicknessMm', hint: 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12'),
  (type: 'wireMesh', offer: ListingOfferType.sale, key: 'diameterMm', hint: 'القياس الاسمي المكتوب على المنتج، مثل 25'),
  (type: 'lighting', offer: ListingOfferType.sale, key: 'powerWatt', hint: 'مكتوبة بالواط على القطعة أو العبوة'),
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'waterAbsorption', hint: 'نسبة وزن الماء الذي تمتصه القطعة إلى وزنها، من تقرير الفحص'),
  (type: 'sand', offer: ListingOfferType.sale, key: 'nominalSizeMm', hint: 'أكبر حجم لحبّات المادة بالمليمتر، مثل 19 لبحص 3/4'),
  (type: 'sand', offer: ListingOfferType.sale, key: 'washed', hint: 'نعم إذا غُسلت المادة من الطين والأتربة قبل البيع'),
  (type: 'sand', offer: ListingOfferType.sale, key: 'sourceQuarry', hint: 'اسم الكسارة أو المنطقة التي جُلبت منها المادة'),
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'insulated', hint: 'نعم إذا كانت القطعة تحوي مادة عزل داخلها'),
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'surfaceFinish', hint: 'ملمس وجه القطعة ولمعانه'),
  (type: 'waterproofing', offer: ListingOfferType.sale, key: 'baseType', hint: 'المادة التي يقوم عليها المنتج، مكتوبة على العبوة'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'coating', hint: 'ما يغطي سطح المعدن لحمايته من الصدأ أو للتزيين'),
  (type: 'readyMixConcrete', offer: ListingOfferType.sale, key: 'slumpCm', hint: 'ليونة الخرسانة عند الصب بالسنتيمتر، مثل 10'),
  (type: 'readyMixConcrete', offer: ListingOfferType.sale, key: 'admixtures', hint: 'مواد تُضاف للخلطة لتحسين خصائصها، اختر كل ما ينطبق'),
  (type: 'readyMixConcrete', offer: ListingOfferType.sale, key: 'pumpIncluded', hint: 'نعم إذا كان السعر يشمل مضخة ترفع الخرسانة للصب'),
  (type: 'readyMixConcrete', offer: ListingOfferType.sale, key: 'cubeTestIncluded', hint: 'نعم إذا أخذ المورّد مكعبات من الصبة وفحصها بالمختبر'),
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'blockKind', hint: 'خامة البلوك وصنعه، والمصمت والعازل والهوردي تُسأل أدناه'),
  (type: 'precastConcrete', offer: ListingOfferType.sale, key: 'precastKind', hint: 'يحدد استخدام القطعة في الموقع'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'rebarDiameter', hint: 'مقاس السيخ الاسمي كما في شهادة المصنع'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'rebarForm', hint: 'كيف يُسلَّم الحديد — بطول السيخ أو لفة أو مقصوصًا جاهزًا'),
  (type: 'sandwichPanel', offer: ListingOfferType.sale, key: 'coreMaterial', hint: 'المادة العازلة بين وجهي اللوح المعدنيين'),
  (type: 'scrapMetal', offer: ListingOfferType.sale, key: 'scrapKind', hint: 'المعدن الغالب في الكمية كلها'),
  (type: 'steelStructure', offer: ListingOfferType.sale, key: 'structureKind', hint: 'ما يُستخدم فيه الهيكل أو شكله العام'),
  (type: 'steelStructure', offer: ListingOfferType.sale, key: 'eaveHeightM', hint: 'من الأرض إلى التقاء الجدار بالسقف، مثل 8'),
  (type: 'shadesCanopies', offer: ListingOfferType.sale, key: 'shadeKind', hint: 'بحسب مكان الاستخدام أو شكل المظلة'),
  (type: 'shadesCanopies', offer: ListingOfferType.sale, key: 'shadeMaterial', hint: 'المادة الأساسية للمظلة أو الساتر'),
  (type: 'waterproofing', offer: ListingOfferType.sale, key: 'waterproofKind', hint: 'شكل مادة العزل وطريقة تنفيذها'),
  (type: 'waterproofing', offer: ListingOfferType.sale, key: 'uvResistant', hint: 'نعم إذا كان العزل يتحمل التعرض المباشر للشمس'),
  (type: 'thermalInsulation', offer: ListingOfferType.sale, key: 'insulationKind', hint: 'المادة التي يُصنع منها العزل'),
  (type: 'acousticInsulation', offer: ListingOfferType.sale, key: 'acousticKind', hint: 'المنتج المستخدم لامتصاص الصوت أو عزله'),
  (type: 'acousticInsulation', offer: ListingOfferType.sale, key: 'nrcRating', hint: 'رقم بين 0 و1 من بيانات المنتج، والأعلى يمتص صوتًا أكثر'),
  (type: 'fireproofing', offer: ListingOfferType.sale, key: 'fireproofKind', hint: 'طريقة حماية العنصر من الحريق'),
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'tileBody', hint: 'مادة جسم البلاطة وطريقة تصنيعها'),
  (type: 'timber', offer: ListingOfferType.sale, key: 'timberKind', hint: 'الخشب الطبيعي بنوعه، أو الألواح المصنّعة'),
  (type: 'paint', offer: ListingOfferType.sale, key: 'paintKind', hint: 'بحسب مكان الاستخدام أو السطح الذي يُدهن'),
  (type: 'kitchenCabinet', offer: ListingOfferType.sale, key: 'cabinetKind', hint: 'بحسب خامة المطبخ أو نوع الوحدة'),
  (type: 'floorCovering', offer: ListingOfferType.sale, key: 'floorCoverKind', hint: 'مادة الأرضية التي تُفرش'),
  (type: 'sanitaryWare', offer: ListingOfferType.sale, key: 'sanitaryKind', hint: 'القطعة الصحية الرئيسية في الإعلان'),
  (type: 'mixersTaps', offer: ListingOfferType.sale, key: 'mixerKind', hint: 'مكان تركيب الخلاط، أو قطعة أخرى من أدوات الحمام والمطبخ'),
  (type: 'waterTank', offer: ListingOfferType.sale, key: 'tankMaterial', hint: 'المادة المصنوع منها جسم الخزان'),
  (type: 'waterHeater', offer: ListingOfferType.sale, key: 'heaterKind', hint: 'طريقة تسخين الماء في الجهاز'),
  (type: 'pipesFittings', offer: ListingOfferType.sale, key: 'pipeMaterial', hint: 'المادة المصنوعة منها الماسورة'),
  (type: 'valves', offer: ListingOfferType.sale, key: 'valveKind', hint: 'ما يؤديه المحبس في الشبكة'),
  (type: 'cablesWires', offer: ListingOfferType.sale, key: 'conductorMaterial', hint: 'المعدن الذي يمرّ به التيار داخل الكابل'),
  (type: 'cablesWires', offer: ListingOfferType.sale, key: 'coresCount', hint: 'الموصلات المعزولة داخل الغلاف، مثل 4 لكابل 4x16'),
  (type: 'cablesWires', offer: ListingOfferType.sale, key: 'voltageRating', hint: 'جهد الشبكة التي يُمدّ عليها الكابل، مثل 380 فولت'),
  (type: 'distributionBoard', offer: ListingOfferType.sale, key: 'boardKind', hint: 'اللوحة أو القاطع أو القطعة الكهربائية في الإعلان'),
  (type: 'lighting', offer: ListingOfferType.sale, key: 'lightingKind', hint: 'شكل الإنارة أو مكان استخدامها'),
  (type: 'airConditioner', offer: ListingOfferType.sale, key: 'acKind', hint: 'نوع المكيّف بحسب طريقة التركيب'),
  (type: 'solarSystem', offer: ListingOfferType.sale, key: 'solarKind', hint: 'القطعة أو النظام الشمسي في الإعلان'),
  (type: 'electricalConduit', offer: ListingOfferType.sale, key: 'conduitKind', hint: 'المنتج الأساسي في الإعلان من مستلزمات التمديد'),
  (type: 'window', offer: ListingOfferType.sale, key: 'frameMaterial', hint: 'مادة إطار النافذة، لا زجاجها'),
  (type: 'glass', offer: ListingOfferType.sale, key: 'glassKind', hint: 'معالجة الزجاج أو استخدامه'),
  (type: 'curtainWall', offer: ListingOfferType.sale, key: 'facadeSystem', hint: 'طريقة تركيب الواجهة الزجاجية على المبنى'),
  (type: 'automaticDoor', offer: ListingOfferType.sale, key: 'autoDoorKind', hint: 'شكل حركة الباب أو البوابة'),
  (type: 'automaticDoor', offer: ListingOfferType.sale, key: 'motorBrand', hint: 'الشركة المكتوب اسمها على موتور الفتح والإغلاق'),
  (type: 'wallCovering', offer: ListingOfferType.sale, key: 'wallCoverKind', hint: 'المادة التي يُكسى بها الجدار'),
  (type: 'wallCovering', offer: ListingOfferType.sale, key: 'rollWidthCm', hint: 'مكتوب على اللفة بالسنتيمتر، مثل 53'),
  (type: 'suspendedCeiling', offer: ListingOfferType.sale, key: 'ceilingKind', hint: 'مادة السقف المستعار وشكل ألواحه'),
  (type: 'suspendedCeiling', offer: ListingOfferType.sale, key: 'gridIncluded', hint: 'نعم إذا كان السعر يشمل هيكل التعليق الذي يحمل الألواح'),
  (type: 'elevator', offer: ListingOfferType.sale, key: 'elevatorKind', hint: 'بحسب ما ينقله المصعد أو السلم الكهربائي'),
  (type: 'elevator', offer: ListingOfferType.sale, key: 'personCapacity', hint: 'أقصى عدد ركاب مكتوب في لوحة المصعد، مثل 8'),
  (type: 'elevator', offer: ListingOfferType.sale, key: 'stopsCount', hint: 'عدد الأدوار التي يقف عندها المصعد، مثل 5'),
  (type: 'elevator', offer: ListingOfferType.sale, key: 'driveSystem', hint: 'طريقة تشغيل المصعد وموضع ماكينته'),
  (type: 'hvacDuct', offer: ListingOfferType.sale, key: 'ductKind', hint: 'خامة مجاري الهواء، أو ملحقاتها كالمخارج والدامبرات'),
  (type: 'hvacDuct', offer: ListingOfferType.sale, key: 'gaugeMm', hint: 'قياس الصفيحة المعدنية بالمليمتر، مثل 0.8'),
  (type: 'hvacDuct', offer: ListingOfferType.sale, key: 'ductInsulated', hint: 'نعم إذا كان الدكت مغطى بمادة عزل حراري'),
  (type: 'securitySystem', offer: ListingOfferType.sale, key: 'securityKind', hint: 'الجهاز أو النظام الأمني في الإعلان'),
  (type: 'fireSystem', offer: ListingOfferType.sale, key: 'fireSystemKind', hint: 'مكوّن نظام الإنذار أو الإطفاء في الإعلان'),
  (type: 'asphaltMix', offer: ListingOfferType.sale, key: 'asphaltLayer', hint: 'موضع الخلطة في طبقات الطريق'),
  (type: 'asphaltMix', offer: ListingOfferType.sale, key: 'bitumenGrade', hint: 'الدرجة المكتوبة في مواصفة الخلطة أو شهادة المصنع'),
  (type: 'constructionChemicals', offer: ListingOfferType.sale, key: 'chemicalKind', hint: 'وظيفة المادة داخل الخرسانة أو في الإصلاح'),
];

SpecField _asked(String type, ListingOfferType offer, String key) => askedFor(kListingTypes[type]!, offer).firstWhere((SpecField f) => f.key == key, orElse: () => throw StateError('$type / ${offer.name} does not ask $key'));

void main() {
  group('COVERAGE: a hint under every question of every goods type, under every offer, with no exemption', () {
    test('the set walked is the 60 materials types, the 41 equipment types, the 10 tools types, the 8 spare-parts types and the 27 «أخرى» types (one per group, 5 families), each in the modes it is offered in', () {
      final Set<String> types = <String>{for (final _Question q in _hintedQuestions()) q.spec.key};
      expect(types.length, 146);
      expect(types, containsAll(kToolsTypes), reason: 'every tools type, written out in the pins file');
      expect(types, containsAll(kSparePartsTypes), reason: 'every spare-parts type, written out in the pins file');
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.group.family == ListingFamily.tools && q.spec.label != 'أخرى') q.spec.key}.length, 10);
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.group.family == ListingFamily.spareParts && q.spec.label != 'أخرى') q.spec.key}.length, 8);
      // A tool or a part is sold and wanted to buy; the five that are hired are hired and wanted to hire as well (power tools, hammers, traffic safety, fall protection, attachments).
      for (final String t in <String>[...kToolsTypes, ...kSparePartsTypes]) {
        final Set<String> modes = <String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == t) q.offer.name};
        expect(modes, const <String>{'powerTool', 'demolitionHammer', 'trafficSafety', 'fallProtection', 'equipmentAttachment'}.contains(t) ? <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'} : <String>{'sale', 'wantedBuy'}, reason: t);
      }
      expect(types, containsAll(<String>['cement', 'rebar', 'paint', 'generatorSet', 'elevator', 'fireSystem']));
      expect(types, containsAll(kEquipmentTypes), reason: 'every equipment type, written out in the pins file');
      expect(kEquipmentTypes.length, 41);
      // The 27 «أخرى» types are walked (one per group; each is offered all four modes), written out: no type is skipped for being «أخرى» any longer.
      const List<String> others = <String>[
        'otherBinders', 'otherMetals', 'otherMasonry', 'otherAggregates', 'otherInsulation', 'otherTiles', 'otherSanitary', 'otherElectrical', 'otherPipes', 'otherOpenings', 'otherFinishes', 'otherWood', 'otherBuildingSystems', 'otherMiscMaterials',
        'otherHeavyEquipment', 'otherLiftingEquipment', 'otherSiteEquipment', 'otherTransport', 'otherShoring', 'otherMiscEquipment', 'otherPlantEquipment',
        'otherTools', 'otherSafety', 'otherMiscTools',
        'otherSpareParts', 'otherMiscSpareParts',
        'otherMiscGeneral',
      ];
      expect(others.length, 27);
      expect(types.where((String t) => kListingTypes[t]!.label == 'أخرى').toSet(), others.toSet());
      for (final String t in others) {
        expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == t) q.offer.name}, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'}, reason: t);
        expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == t && q.field.key == 'otherKind') q.offer.name}, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'}, reason: '$t asks «حدد الصنف» in every mode');
      }
      // The five families are all walked: the 27 are in 5 of them (the general group is the fifth).
      expect(<ListingFamily>{for (final String t in others) kListingTypes[t]!.group.family}, <ListingFamily>{ListingFamily.materials, ListingFamily.equipment, ListingFamily.tools, ListingFamily.spareParts, ListingFamily.other});
      // The generator set is the one materials type that is hired: four modes; every other is sold and wanted to buy.
      final Set<String> modes = <String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'generatorSet') q.offer.name};
      expect(modes, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'});
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'cement') q.offer.name}, <String>{'sale', 'wantedBuy'});
      // Every equipment type is sold, hired and wanted to buy or to hire.
      for (final String t in kEquipmentTypes) {
        expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == t) q.offer.name}, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'}, reason: t);
      }
      expect(_hintedQuestions().length, greaterThan(6600), reason: 'the walk is not vacuous: every question of every type under every offer, the blocks\' included');
      // The walk is 6665 pairs after C4 (6643 after C3, 6661 after C2, 6665 after C1, 6748 before C1: the 109 questions a type declares and is no longer asked, `kNeverAskedOfType` (the 101 of the table, the 18 of them the part number of the eight spare-part types and the 4 of them a hammer's «مصدر الطاقة») and the piecesPerUnit rule of the bag types, and the 26 C4 asks that were not asked); the floor above is literal and below it.
      // The tools and spare-parts types (not «أخرى») declare 138 questions of their own in the modes they are offered in, the 138 pinned in `kToolsPins` (the 162 less the six «مفحوصة وتعمل» of tyres, filters and oils, and the undercarriage, and the 18 «رقم القطعة»; a hammer's «مصدر الطاقة» (4) is swapped for its «طريقة التشغيل» (4), C4, so the count is the same).
      expect(_hintedQuestions().where((_Question q) => (q.spec.group.family == ListingFamily.tools || q.spec.group.family == ListingFamily.spareParts) && q.spec.label != 'أخرى' && q.spec.fields.any((SpecField d) => d.key == q.field.key)).length, 138, reason: 'the tools and spare-parts questions walked are the 138 pinned in `kToolsPins`');
      // The machine block's «مصدر الطاقة» is walked under every equipment type with an engine, a water pump's and a generator set's own beside it, and under none without one. A solar system declares it and is not asked it (C1).
      final Set<String> powerSource = <String>{for (final _Question q in _hintedQuestions()) if (q.field.key == 'powerSource') q.spec.key};
      expect(powerSource, containsAll(<String>['waterPump', 'generatorSet', 'excavator', 'mobileCrane', 'dumpTruck', 'lowbedTrailer', 'batchPlant', 'lightingTower']));
      expect(powerSource, isNot(contains('solarSystem')), reason: 'a solar system is not asked «مصدر الطاقة»: CONTROL, the set above holds the types that are');
      expect(powerSource.intersection(<String>{'portableCabin', 'surveyEquipment', 'scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring'}), isEmpty);
      // The five shared blocks are walked under their own keys, in every type and mode that asks them: «الحالة» and «طريقة السداد» are asked of EVERY type in EVERY mode it is offered in (what the exemption used to skip).
      final int typeModes = <int>[for (final ListingTypeSpec spec in kListingTypes.values) spec.offerTypes.length].reduce((int a, int b) => a + b);
      expect(typeModes, 440, reason: 'every one of the 146 types is sold and wanted to buy, and the 74 that are hired are hired and wanted to hire: 146 + 74 + 146 + 74');
      expect(_hintedQuestions().where((_Question q) => q.field.key == 'condition').length, typeModes);
      expect(_hintedQuestions().where((_Question q) => q.field.key == 'paymentTerms').length, typeModes);
      expect(_hintedQuestions().where((_Question q) => q.field.key == 'origin').length, typeModes);
      expect(_hintedQuestions().where((_Question q) => q.field.key == 'sellerKind').length, typeModes);
      // The machine block's other questions are walked: the year in every mode (a wish asks only that), the serial number only of a sale and a hire.
      for (final String key in <String>['manufactureYear', 'operatingHours', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc']) {
        expect(_hintedQuestions().where((_Question q) => q.field.key == key && q.spec.key == 'excavator'), isNotEmpty, reason: key);
      }
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'excavator' && q.field.key == 'manufactureYear') q.offer.name}, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'});
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'excavator' && q.field.key == 'serialNumber') q.offer.name}, <String>{'sale', 'rent'});
    });

    test('every family of the catalogue is walked: the walk takes every type, and the families are the five written out', () {
      expect(ListingFamily.values.toSet(), kWalkedFamilies);
      expect(<ListingFamily>{for (final ListingTypeSpec spec in kListingTypes.values) spec.group.family}, kWalkedFamilies);
      expect(<ListingFamily>{for (final _Question q in _hintedQuestions()) q.spec.group.family}, kWalkedFamilies);
      expect(<String>{for (final _Question q in _hintedQuestions()) q.spec.key}, kListingTypes.keys.toSet(), reason: 'no type is outside the walk');
    });

    test('EVERY question has a hint, in every mode', () {
      final List<String> bare = <String>[for (final _Question q in _hintedQuestions()) if ((q.field.hint ?? '').trim().isEmpty) _where(q)];
      expect(bare, isEmpty, reason: 'questions without a hint');
    });

    test('every question of the five shared blocks (24, written out) is walked under at least one type and mode, and the machine block is the sixth block, walked as well', () {
      const Set<String> blockKeys = <String>{
        // kCommonFields
        'condition', 'origin', 'sellerKind', 'paymentTerms',
        // kUnitFields
        'piecesPerUnit', 'packageWeight',
        // kSupplyFields
        'availability', 'leadTimeDays', 'deliveryScope', 'deliveryIncluded', 'offloading', 'warrantyMonths',
        // kRentFields
        'withOperator', 'minRentalPeriod', 'shiftHours', 'transportIncluded', 'fuelResponsibility', 'maintenanceResponsibility', 'insuranceCover', 'rentDeposit',
        // kWantedFields
        'requestScope', 'neededByDate', 'neededDuration', 'deliveryToSite',
      };
      expect(blockKeys.length, 24);
      // The blocks are these keys and no others: a key added to a block must be written here (and so pinned), not slip in.
      expect(<String>{for (final List<SpecField> block in <List<SpecField>>[kCommonFields, kUnitFields, kSupplyFields, kRentFields, kWantedFields]) for (final SpecField f in block) f.key}, blockKeys);
      final Set<String> walked = <String>{for (final _Question q in _hintedQuestions()) q.field.key};
      expect(walked, containsAll(blockKeys));
      expect(<String>{for (final SpecField f in kMachineFields) f.key}, <String>{'manufactureYear', 'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc'});
      expect(walked, containsAll(<String>{for (final SpecField f in kMachineFields) f.key}));
    });

    test('the «أخرى» types are the 14 of the materials groups, the 7 of the equipment groups, the 3 of the tools groups, the 2 of the spare-parts groups and the one of the general group, and every one of them is in the walk', () {
      final Set<String> walkedTypes = <String>{for (final _Question q in _hintedQuestions()) q.spec.key};
      for (final ListingFamily family in ListingFamily.values) {
        final List<String> others = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == family && s.label == 'أخرى') s.key];
        expect(others.length, const <ListingFamily, int>{ListingFamily.materials: 14, ListingFamily.equipment: 7, ListingFamily.tools: 3, ListingFamily.spareParts: 2, ListingFamily.other: 1}[family], reason: family.name);
        expect(walkedTypes, containsAll(others), reason: family.name);
      }
      expect(<String>{for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.tools && s.label == 'أخرى') s.key}, <String>{'otherTools', 'otherSafety', 'otherMiscTools'});
      expect(<String>{for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.spareParts && s.label == 'أخرى') s.key}, <String>{'otherSpareParts', 'otherMiscSpareParts'});
    });
  });

  group('THE RULES a hint keeps', () {
    // A question with no hint is the finding of the coverage test above, once: here it is skipped, so each rule fails for its own reason and not by a null.
    final List<_Question> all = <_Question>[for (final _Question q in _hintedQuestions()) if ((q.field.hint ?? '').isNotEmpty) q];

    test('it is not the label and does not start with it, ends in no full stop, has no stray space', () {
      for (final _Question q in all) {
        final String hint = q.field.hint!;
        expect(hint, isNot(q.field.label), reason: _where(q));
        expect(hint.startsWith(q.field.label), isFalse, reason: '${_where(q)}: starts with its label');
        expect(hint.endsWith('.'), isFalse, reason: _where(q));
        expect(hint.endsWith('،'), isFalse, reason: _where(q));
        expect(hint, hint.trim(), reason: _where(q));
        expect(hint.contains('  '), isFalse, reason: _where(q));
      }
    });

    test('it is short: 60 characters, one number and no exception (the SASO hint is 47)', () {
      for (final _Question q in all) {
        expect(q.field.hint!.length, lessThanOrEqualTo(60), reason: '${_where(q)}: ${q.field.hint!.length} characters');
      }
    });

    test('it is never an order alone, promises nothing and states no duty', () {
      // A duty or a promise («إلزامي» …), and the words that read right to a seller only: «المعروض» and «المعروضة» (a wish is not offered anything), «الآن» (a wish and a hire say nothing of the stock), and «في السوق» (the header of this file
      // says no hint does: a thing is called by what contractors call it, not by «the market», and the walk holds it itself, for every question of every type, not the shared pins alone).
      const List<String> never = <String>['إلزامي', 'مطابق', 'مضمون', 'يجب', 'ملزم', 'يلزم', 'ممنوع', 'قانون', 'المعروض', 'المعروضة', 'الآن', 'في السوق'];
      for (final _Question q in all) {
        final String hint = q.field.hint!;
        for (final String word in never) {
          expect(hint.contains(word), isFalse, reason: '${_where(q)}: «$word»');
        }
        // «اختر …» and «أدخل …» alone say nothing the chips and the box do not: a hint never opens with the order.
        expect(hint.startsWith('اختر ') || hint.startsWith('أدخل ') || hint.startsWith('اكتب '), isFalse, reason: '${_where(q)}: opens with an order');
      }
    });

    test('its digits are Latin, and it holds none of the characters the catalogue generator reads this file without a word for (an ASCII comma, brackets, a quote, a dollar, a backslash)', () {
      for (final _Question q in all) {
        final String hint = q.field.hint!;
        expect(RegExp('[٠-٩۰-۹]').hasMatch(hint), isFalse, reason: '${_where(q)}: an Arabic-Indic digit');
        expect(RegExp(r"""[,()'"$\\\[\]{}]""").hasMatch(hint), isFalse, reason: _where(q));
      }
    });

    test('a type says nothing twice: no two of its questions share a hint in one mode', () {
      for (final ListingTypeSpec spec in kListingTypes.values) {
            for (final ListingOfferType offer in spec.offerTypes) {
          final List<String> hints = <String>[for (final SpecField f in askedFor(spec, offer)) if (f.hint != null) f.hint!];
          expect(hints.toSet().length, hints.length, reason: '${spec.key} / ${offer.name}');
        }
      }
    });
  });

  group('THE WORDS: every pin, type · mode · question → the exact hint', () {
    test('there are pins across every group of the family, and every one is a question the type is asked in that mode', () {
      expect(_pins.length, greaterThan(120));
      final Set<ListingGroup> groups = <ListingGroup>{for (final p in _pins) kListingTypes[p.type]!.group};
      expect(groups.length, greaterThanOrEqualTo(8));
      expect(groups, containsAll(<ListingGroup>[ListingGroup.binders, ListingGroup.aggregates, ListingGroup.masonry, ListingGroup.metals, ListingGroup.insulation, ListingGroup.tiles, ListingGroup.sanitary, ListingGroup.pipes, ListingGroup.electrical, ListingGroup.openings, ListingGroup.finishes, ListingGroup.wood, ListingGroup.buildingSystems]));
    });

    test('each pin', () {
      for (final p in _pins) {
        expect(_asked(p.type, p.offer, p.key).hint, p.hint, reason: '${p.type} / ${p.offer.name} / ${p.key}');
      }
    });

    test('EVERY hint a hinted question carries is a pinned one: no word of the catalogue can change without a test changing', () {
      // The materials' words here, the equipment's in the pins file (`kEquipmentPins`), the tools' and the spare parts' in theirs (`kToolsPins`), the five shared blocks' and «حدد الصنف» of the «أخرى» types in `kSharedPins` and `kOtherKindHint`:
      // one set, so a hint of any family, any block or any «أخرى» type that no pin holds is a red test.
      final Set<String> pinned = <String>{for (final p in _pins) '${p.key}|${p.hint}', for (final p in kEquipmentPins) '${p.key}|${p.hint}', for (final p in kToolsPins) '${p.key}|${p.hint}', for (final p in kSharedPins) '${p.key}|${p.hint}', for (final p in kWishPins) ...<String>['${p.key}|${p.sale}', '${p.key}|${p.wish}'], 'otherKind|$kOtherKindHint'};
      final List<String> loose = <String>[for (final _Question q in _hintedQuestions()) if (q.field.hint != null && !pinned.contains('${q.field.key}|${q.field.hint}')) '${_where(q)}: ${q.field.hint}'];
      expect(loose, isEmpty);
    });

    test('a wish, a hire and a sale of one type read the same words (the hints describe the thing, they do not address a seller, a hirer or a buyer), except the questions a mode words for itself: «سنة الصنع (من)», «الحالة المقبولة» and «صفة المعلن» of a wish, the 61 a wish is not told where to read (D2), «الحالة», «التوفر» and «نطاق الخدمة» of a hire', () {
      for (final ListingTypeSpec spec in kListingTypes.values) {
            final Map<String, String?> sale = <String, String?>{for (final SpecField f in askedFor(spec, ListingOfferType.sale)) f.key: f.hint};
        for (final ListingOfferType other in spec.offerTypes) {
          if (other == ListingOfferType.sale) continue;
          for (final SpecField f in askedFor(spec, other)) {
            // The EXEMPTIONS, by name and mode, are the questions a mode words for itself: «سنة الصنع (من)» of a WISH says «أقدم سنة صنع تقبلها، مثل 2018» (a buyer has no plate to read), «الحالة المقبولة» of a wish says what it
            // accepts (not what a seller has), «صفة المعلن» of a wish is the kind of the person who asks (a request has no ad and no maker), «الحالة» of a HIRE is not the sale's (a hire is not offered «فائض مشروع»), «التوفر» of a HIRE has no
            // shipment on its way, and «نطاق الخدمة» of a hire is where the machine is taken to the hirer. Each is pinned by its own test below and in the pins files; a hire still says the sale's words for everything else, and every other
            // question reads the same in every mode.
            if (_wordedByMode.contains('${f.key}|${listingModeOf(other).name}')) continue;
            if (listingModeOf(other).isWanted && (f.key == 'manufactureYear' || f.key == 'condition')) continue;
            // A wish is not told where to READ what it does not have yet (goods D2): the 61 questions of `kWishPins` say what it wants or accepts, by name and by the sale's sentence.
            final String? wishWords = listingModeOf(other).isWanted ? _wishWordsOf['${f.key}|${sale[f.key]}'] : null;
            if (wishWords != null) {
              expect(f.hint, wishWords, reason: '${spec.key} / ${other.name} / ${f.key}: the wish\'s words');
              continue;
            }
            if (sale.containsKey(f.key)) expect(f.hint, sale[f.key], reason: '${spec.key} / ${other.name} / ${f.key}');
          }
        }
      }
    });

    test('the labels a mode rewords are «سنة الصنع» (the machine block) and «الحالة» of a wish, each with the wish\'s own words; every other question a wish asks of a sale has the sale\'s label', () {
      // For every hinted question, the label of a wish is the label of the sale (a mode rewords «الحالة» and «سنة الصنع» only). Both are walked: «سنة الصنع (من)» and «الحالة المقبولة» in a wish, each with the wish's own hint.
      for (final ListingTypeSpec spec in kListingTypes.values) {
            final Map<String, SpecField> sale = <String, SpecField>{for (final SpecField f in askedFor(spec, ListingOfferType.sale)) f.key: f};
        for (final ListingOfferType wish in <ListingOfferType>[ListingOfferType.wantedBuy, ListingOfferType.wantedRent]) {
          if (!spec.offerTypes.contains(wish)) continue;
          for (final SpecField f in askedFor(spec, wish)) {
            if (!sale.containsKey(f.key)) continue;
            if (f.key == 'condition') {
              expect(sale[f.key]!.label, 'الحالة', reason: spec.key);
              expect(f.label, 'الحالة المقبولة', reason: '${spec.key} / ${wish.name}');
              expect(f.hint, 'الحالة التي تقبلها، واختر «أي حالة» إن كانت لا تهمك', reason: '${spec.key} / ${wish.name}: the wish says what it accepts');
              expect(f.hint, isNot(sale[f.key]!.hint), reason: '${spec.key} / ${wish.name}: not the seller\'s words');
              continue;
            }
            if (f.key == 'manufactureYear') {
              expect(sale[f.key]!.label, 'سنة الصنع', reason: spec.key);
              expect(f.label, 'سنة الصنع (من)', reason: '${spec.key} / ${wish.name}');
              expect(f.hint, 'أقدم سنة صنع تقبلها، مثل 2018', reason: '${spec.key} / ${wish.name}: the wish says the oldest model it accepts');
              expect(f.hint, isNot(sale[f.key]!.hint), reason: '${spec.key} / ${wish.name}: not the seller\'s words');
              continue;
            }
            expect(f.label, sale[f.key]!.label, reason: '${spec.key} / ${wish.name} / ${f.key}');
          }
        }
      }
    });
  });

  group('THE WORDING OF A MODE keeps the hint', () {
    test('a question reworded by `_worded` (required off in a wish, the label of step 3) keeps the declaration\'s hint in every mode', () {
      for (final _Question q in _hintedQuestions()) {
        // The type's own declaration, or a shared block's (the equipment family asks the machine block of every type, every family asks the common block, and a type declares none of it).
        final SpecField declared = <SpecField>[...q.spec.fields, ...kMachineFields, ...kCommonFields, ...kUnitFields, ...kSupplyFields, ...kRentFields, ...kWantedFields].firstWhere((SpecField f) => f.key == q.field.key, orElse: () => throw StateError(_where(q)));
        // The questions a mode gives words of its own: «سنة الصنع (من)» of a WISH (the oldest model it accepts, not where a seller reads the year), «الحالة المقبولة» of a wish, «التوفر» and «نطاق الخدمة» of a hire, «المشغّل» and
        // «مطلوب نقلها للموقع» of a wish to hire. Their exact words are pinned in `goods_hints_shared_test.dart` and in the equipment pins; here each is shown to differ from the declaration it was made from. Every other keeps the declaration's.
        final bool wishWords = listingModeOf(q.offer).isWanted && (q.field.key == 'manufactureYear' || q.field.key == 'condition');
        final String? typeWords = _wordedByType['${q.spec.key}|${q.field.key}'];
        if (typeWords != null) {
          expect(q.field.hint, typeWords, reason: '${_where(q)}: the type words it for itself');
          expect(q.field.hint, isNot(declared.hint), reason: '${_where(q)}: not the declaration\'s');
          continue;
        }
        // The 61 a wish words for itself (goods D2): the declaration tells a seller where to read the answer.
        final String? wishOwn = listingModeOf(q.offer).isWanted ? _wishWordsOf['${q.field.key}|${declared.hint}'] : null;
        if (wishOwn != null) {
          expect(q.field.hint, wishOwn, reason: '${_where(q)}: the wish\'s words');
          continue;
        }
        if (wishWords || _wordedByMode.contains('${q.field.key}|${listingModeOf(q.offer).name}')) {
          expect(q.field.hint, isNot(declared.hint), reason: '${_where(q)}: the mode words it for itself');
          continue;
        }
        expect(q.field.hint, declared.hint, reason: _where(q));
      }
    });

    test('step 3: the unit-bound questions are asked under the label of the unit, with the hint of the question', () {
      final ListingTypeSpec cement = kListingTypes['cement']!;
      for (final ListingOfferType offer in <ListingOfferType>[ListingOfferType.sale, ListingOfferType.wantedBuy]) {
        final Map<String, ({String label, String? hint})> pallet = <String, ({String label, String? hint})>{
          for (final SpecField f in unitBoundFieldsFor(cement, offer, 'طبلية')) f.key: (label: f.label, hint: f.hint),
        };
        expect(pallet['palletCount']!.label, 'عدد الأكياس في الطبلية الواحدة', reason: offer.name);
        expect(pallet['palletCount']!.hint, 'كما تصل من المصنع، مثل 40 كيسًا', reason: offer.name);
        // B12: the weight of one bag, under the pallet, with the hint of the question (the bag shows the same).
        expect(pallet['packageWeight']!.label, 'وزن الكيس الواحد', reason: offer.name);
        expect(pallet['packageWeight']!.hint, 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50', reason: offer.name);
        expect(pallet.keys.toList(), <String>['palletCount', 'packageWeight'], reason: '${offer.name}: the count, then the weight');
        final Map<String, ({String label, String? hint})> ton = <String, ({String label, String? hint})>{
          for (final SpecField f in unitBoundFieldsFor(cement, offer, 'طن')) f.key: (label: f.label, hint: f.hint),
        };
        expect(ton['packaging']!.label, 'طريقة التعبئة', reason: offer.name);
        expect(ton['packaging']!.hint, 'كيف يُسلَّم الطن — سائبًا في صهريج أو معبّأً في أكياس', reason: offer.name);
      }
      final ListingTypeSpec paint = kListingTypes['paint']!;
      final Map<String, ({String label, String? hint})> liter = <String, ({String label, String? hint})>{
        for (final SpecField f in unitBoundFieldsFor(paint, ListingOfferType.wantedBuy, 'لتر')) f.key: (label: f.label, hint: f.hint),
      };
      expect(liter['coveragePerUnit']!.label, 'التغطية لكل لتر');
      // A wish says what it accepts (goods D2); a sale says where the number is read.
      expect(liter['coveragePerUnit']!.hint, 'أقل مساحة تقبل أن يغطيها بطبقة واحدة');
      final Map<String, ({String label, String? hint})> soldLiter = <String, ({String label, String? hint})>{
        for (final SpecField f in unitBoundFieldsFor(paint, ListingOfferType.sale, 'لتر')) f.key: (label: f.label, hint: f.hint),
      };
      expect(soldLiter['coveragePerUnit']!.label, 'التغطية لكل لتر');
      expect(soldLiter['coveragePerUnit']!.hint, 'المساحة التي يغطيها بطبقة واحدة، من بيانات العبوة');
      final Map<String, ({String label, String? hint})> wishedCarton = <String, ({String label, String? hint})>{
        for (final SpecField f in unitBoundFieldsFor(kListingTypes['ceramicPorcelain']!, ListingOfferType.wantedBuy, 'كرتون')) f.key: (label: f.label, hint: f.hint),
      };
      expect(wishedCarton['areaPerBox']!.label, 'المساحة في الكرتون الواحد');
      expect(wishedCarton['areaPerBox']!.hint, 'المساحة التي تريدها في العبوة الواحدة، مثل 1.44');
      final Map<String, ({String label, String? hint})> can = <String, ({String label, String? hint})>{
        for (final SpecField f in unitBoundFieldsFor(paint, ListingOfferType.sale, 'علبة')) f.key: (label: f.label, hint: f.hint),
      };
      expect(can['packageVolumeL']!.label, 'حجم العلبة الواحدة');
      expect(can['packageVolumeL']!.hint, 'مكتوب على العبوة باللتر، مثل 18');
      final Map<String, ({String label, String? hint})> carton = <String, ({String label, String? hint})>{
        for (final SpecField f in unitBoundFieldsFor(kListingTypes['ceramicPorcelain']!, ListingOfferType.sale, 'كرتون')) f.key: (label: f.label, hint: f.hint),
      };
      expect(carton['areaPerBox']!.label, 'المساحة في الكرتون الواحد');
      expect(carton['areaPerBox']!.hint, 'مكتوبة على الكرتون أو الصندوق، مثل 1.44');
    });

    test('every unit-bound question of every goods type has a hint under every unit that asks it (the shared «عدد القطع» and «وزن العبوة» included: nothing is exempt)', () {
      int drawn = 0;
      for (final ListingTypeSpec spec in kListingTypes.values) {
            for (final ListingOfferType offer in spec.offerTypes) {
          for (final String unit in kListingUnits) {
            for (final SpecField f in unitBoundFieldsFor(spec, offer, unit)) {
              drawn++;
              expect((f.hint ?? '').trim(), isNotEmpty, reason: '${spec.key} / ${offer.name} / $unit / ${f.key}');
            }
          }
        }
      }
      expect(drawn, greaterThan(1000), reason: 'the walk of step 3 is not vacuous');
    });

    test('every price term of every goods type has a hint in every mode (step 3: the delivery, the install, the transport, the deposit and the payment), once the delivery is offered', () {
      int drawn = 0;
      final Set<String> keys = <String>{};
      for (final ListingTypeSpec spec in kListingTypes.values) {
            for (final ListingOfferType offer in spec.offerTypes) {
          for (final String scope in <String>['داخل المدينة', 'بدون توصيل']) {
            for (final SpecField f in priceTermFieldsFor(spec, offer, <String, dynamic>{'deliveryScope': scope})) {
              drawn++;
              keys.add(f.key);
              expect((f.hint ?? '').trim(), isNotEmpty, reason: '${spec.key} / ${offer.name} / $scope / ${f.key}');
            }
          }
        }
      }
      expect(drawn, greaterThan(800));
      expect(keys, containsAll(<String>['deliveryIncluded', 'installationIncluded', 'paymentTerms', 'transportIncluded', 'rentDeposit']));
    });

    test('the price term of the sale that is a materials type\'s own («السعر شامل التركيب», step 3) has a hint too', () {
      for (final String t in <String>['doorWood', 'shadesCanopies', 'steelStructure', 'curtainWall', 'automaticDoor', 'elevator']) {
        final List<SpecField> terms = priceTermFieldsFor(kListingTypes[t]!, ListingOfferType.sale, <String, dynamic>{});
        final SpecField install = terms.firstWhere((SpecField f) => f.key == 'installationIncluded');
        expect(install.hint, 'نعم إذا كان السعر يشمل تركيبه في الموقع', reason: t);
      }
    });

    test('the two minimums step 3 retired are still hinted (not drawn: `askedFor` still returns them)', () {
      expect(_asked('readyMixConcrete', ListingOfferType.sale, 'minPourM3').hint, 'أقل كمية تُورَّد في الصبة الواحدة، مثل 3');
      expect(_asked('asphaltMix', ListingOfferType.sale, 'minLoadTon').hint, 'أقل حمولة تُقبل في الطلب الواحد، مثل 20');
      expect(kRetiredMinimumKeys, <String>{'minPourM3', 'minLoadTon'});
    });
  });

  group('THE SHARED CONSTS: one declaration, one hint, for every type that uses it (other families included)', () {
    String hintOf(String type, String key) => kListingTypes[type]!.fields.firstWhere((SpecField f) => f.key == key).hint ?? '(no hint)';

    test('«مطابق للمواصفة السعودية (SASO)»: the same words under a bag of cement and under a hard hat of the tools family', () {
      const String saso = 'نعم إن كانت له شهادة من هيئة المواصفات السعودية';
      for (final String t in <String>['cement', 'elevator', 'pipesFittings', 'fireSystem', 'ppe', 'fireExtinguisher', 'fallProtection']) {
        expect(hintOf(t, 'sasoCertified'), saso, reason: t);
      }
    });

    test('«المقاس», «اللون», «السماكة»: one wording for the materials and for the shoring and tools types that use them', () {
      for (final String t in <String>['timber', 'doorWood', 'portableCabin', 'steelFormwork', 'trenchShoring']) {
        expect(hintOf(t, 'dimensions'), 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م', reason: t);
      }
      // A traffic cone has no paint number: its «اللون» is its own (B8c), and the shared one stays the paint's and the rest of the materials'.
      expect(hintOf('trafficSafety', 'colour'), 'الغالب على القطعة، مثل برتقالي أو أحمر وأبيض');
      expect(hintOf('paint', 'colour'), 'الغالب على المنتج، مع رقمه إن كان له رقم في كتالوج المصنّع');
      expect(hintOf('timberFormwork', 'thicknessMm'), 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12');
      // A cutting disc is 1 to 3 mm thick: its «السماكة» is its own (B8c), where the shared example, 12, would be ten times too thick.
      expect(hintOf('abrasivesBits', 'thicknessMm'), 'المطبوعة على القرص أو الريشة بالمليمتر، مثل 1.6');
    });

    test('«قدرة المحرك», «الحمولة», «السعة», «البحر», «السعر شامل التركيب»: the equipment types that share a const with a materials type say what it says', () {
      expect(hintOf('batchPlant', 'enginePowerHp'), 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا');
      expect(hintOf('dumpTruck', 'capacityTons'), 'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته');
      expect(hintOf('fuelTanker', 'tankCapacityL'), 'حجم الخزان من الداخل كما في بيانات المصنع');
      expect(hintOf('gantryCrane', 'spanM'), 'المسافة بين الركيزتين الرئيسيتين على جانبي الهيكل، مثل 24');
      expect(hintOf('gantryCrane', 'installationIncluded'), 'نعم إذا كان السعر يشمل تركيبه في الموقع');
      expect(hintOf('powerTool', 'powerSource'), 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع');
      // A welding rod is 2.5 to 5 mm and its grade is a class on its box: «القطر» and «الدرجة أو الرتبة» are the type's own (B8c); the shared ones stay a bar's.
      expect(hintOf('weldingConsumables', 'diameterMm'), 'المكتوب على علبة الإلكترود أو لفة السلك، مثل 3.2 أو 1.2');
      expect(hintOf('weldingConsumables', 'gradeText'), 'مكتوبة على العلبة أو الأسطوانة، مثل E7018');
      expect(hintOf('wireMesh', 'diameterMm'), 'القياس الاسمي المكتوب على المنتج، مثل 25');
      expect(hintOf('wireMesh', 'gradeText'), 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة');
    });

    test('«المقاس» of a unit of masonry (a block, a brick, a precast piece, an interlock) is three-dimensional and has its own hint; the one shared with a tile, a cabin and a door is not, and the two are told apart', () {
      const String masonry = 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم';
      const String shared = 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م';
      // A concrete block is not asked «المقاس» of the piece any more (C1): its «المقاس» is `blockSize`, the wall it builds, and «مقاس خاص» and «أخرى» cover the rest.
      for (final String t in <String>['redBrick', 'precastConcrete']) {
        expect(hintOf(t, 'dimensions'), masonry, reason: t);
      }
      // An interlock paver is a flat piece, 20×10 cm: it says its length and its width (C2), not the three dimensions of a block.
      expect(hintOf('interlockPavers', 'dimensions'), 'طول القطعة وعرضها، مثل 20×10 سم');
      for (final String t in <String>['ceramicPorcelain', 'timber', 'doorWood', 'hvacDuct']) {
        expect(hintOf(t, 'dimensions'), shared, reason: t);
      }
      // The same key, label and kind under both: only the hint differs, so the catalogue the server reads is unchanged.
      final SpecField a = kListingTypes['redBrick']!.fields.firstWhere((SpecField f) => f.key == 'dimensions');
      final SpecField b = kListingTypes['ceramicPorcelain']!.fields.firstWhere((SpecField f) => f.key == 'dimensions');
      expect((a.label, a.kind, a.unit, a.options, a.required), (b.label, b.kind, b.unit, b.options, b.required));
    });

    test('a key that means another thing in one type has its own declaration: «السماكة» of a layer, of a pipe\'s wall, of a piece; «السعة» of a water tank, of a tank in general; «التركيب» of a door and of the rest', () {
      final Set<String> thickness = <String>{
        hintOf('waterproofing', 'thicknessMm'),
        hintOf('fireproofing', 'thicknessMm'),
        hintOf('pipesFittings', 'thicknessMm'),
        hintOf('timber', 'thicknessMm'),
        hintOf('interlockPavers', 'thicknessMm'),
      };
      expect(thickness, <String>{
        'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4',
        'سُمك جدار الماسورة بالمليمتر، من بيانات المصنع، مثل 3.2',
        'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12',
        // A paver's tile is 60 or 80 mm: its own (C2).
        'سُمك البلاطة بالمليمتر، مثل 60 أو 80',
      });
      expect(hintOf('waterTank', 'tankCapacityL'), isNot(hintOf('waterHeater', 'tankCapacityL')));
      // The same key under three labels or three meanings is three declarations, three hints.
      expect(<String>{hintOf('ceramicPorcelain', 'application'), hintOf('pipesFittings', 'application'), hintOf('waterproofing', 'application')}.length, 3);
      expect(hintOf('asphaltMix', 'nominalSizeMm'), isNot(hintOf('sand', 'nominalSizeMm')));
      expect(hintOf('thermalInsulation', 'density'), hintOf('acousticInsulation', 'density'));
    });
  });
}
