// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A HINT UNDER EVERY QUESTION OF A MATERIALS, EQUIPMENT, TOOLS OR SPARE-PARTS TYPE (goods plan §9, G6, batches B8a, B8b and B8c; owner GO 25 Nov 2026, and on the form's Arabic, 26 Nov: «approve all of them but review and make sure
// they are descriptive»). Form copy only: never stored, never sent, no validation reads it. The hint is declared inline on the question in `listing_schema.dart`, as the property catalogue does.
//
// WHAT IS PINNED HERE. (1) COVERAGE: every question a materials, equipment, tools or spare-parts type is asked in every mode it is offered in (`askedFor`) has a hint, except the questions a type takes from one of the five shared blocks that are
// still B8d's (by origin: a type's own `powerSource` is walked) and the «أخرى» types (batch B8d). The sixth block, the machine block, is the equipment family's own and is walked. (2) THE RULES a hint keeps: it is not the label, ends
// in no full stop, is short, holds no digit but a Latin one, promises nothing, says nothing of «المعروض» or of «الآن» (a wish reads it too), and holds none of the characters the catalogue generator's reader of this file is not told about.
// (3) THE WORDS: every word the catalogue declares for a materials question, as (type, mode, question) -> exact hint, written out by hand here and never read from the catalogue, across every group, so a changed word is a red test and not a
// silent edit (the equipment family's are in `goods_hints_equipment_pins.dart`, held by `goods_hints_equipment_test.dart`, and the tools and spare-parts families' in `goods_hints_tools_pins.dart`, held by `goods_hints_tools_test.dart`). (4) THE WORDING OF A MODE keeps a hint: `_worded` hands it on in every mode, and step 3's unit-bound questions
// carry it under the label they are reworded to. (5) THE SHARED CONSTS: one declaration, one hint, for every type that uses it, the types of other families included.
//
// B8c (tools and spare parts) ADDED its two families to [kHintedFamilies]; B8d («أخرى» and the five shared blocks) also DELETES [kSharedBlockKeys] and the «أخرى» skip.
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_form_plan.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/marketplace/listing_words.dart';

import 'goods_hints_equipment_pins.dart';
import 'goods_hints_tools_pins.dart';

/// The families whose questions have their hints (written out, not derived).
const Set<ListingFamily> kHintedFamilies = <ListingFamily>{ListingFamily.materials, ListingFamily.equipment, ListingFamily.tools, ListingFamily.spareParts};

/// The keys of the five shared blocks that are still B8d's (`kCommonFields`, `kUnitFields`, `kSupplyFields`, `kRentFields`, `kWantedFields`), written out. Their hints are batch B8d's, so a question a type takes from the
/// block under one of these keys is not required to have one yet (a type that declares the key itself is, see `_fromSharedBlock`); a test below holds this list to the blocks, so a key added to a block cannot slip under the exemption unseen.
/// The machine block (`kMachineFields`: «سنة الصنع», «ساعات التشغيل», «مصدر الطاقة», the serial number, the registration, the inspection, the maintenance, the proof of ownership) is NOT here since B8b: it is asked of the equipment family alone
/// (and its «مصدر الطاقة» by types of the materials and tools families that declare it themselves), so its hints are that family's. The spare-part block (`_partFields`) is a type's own, not one of the five, and is walked since B8c.
const Set<String> kSharedBlockKeys = <String>{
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

typedef _Question = ({ListingTypeSpec spec, ListingOfferType offer, SpecField field});

/// Whether [f] is a question of one of the five shared blocks that [spec] takes from the block (batch B8d words it), and not one the type declares itself: the exemption is by ORIGIN and not by key alone, so a
/// type's own `powerSource` (a water pump's, a solar system's) has to carry its hint, and a type's own declaration of a block key with no hint is a red test.
bool _fromSharedBlock(ListingTypeSpec spec, SpecField f) => kSharedBlockKeys.contains(f.key) && !spec.fields.any((SpecField d) => d.key == f.key);

/// Every question a hinted type is asked in every mode it is offered in, less the five shared blocks' keys and the «أخرى» types.
Iterable<_Question> _hintedQuestions() sync* {
  for (final ListingTypeSpec spec in kListingTypes.values) {
    if (!kHintedFamilies.contains(spec.group.family) || spec.label == 'أخرى') continue;
    for (final ListingOfferType offer in spec.offerTypes) {
      for (final SpecField f in askedFor(spec, offer)) {
        if (_fromSharedBlock(spec, f)) continue;
        yield (spec: spec, offer: offer, field: f);
      }
    }
  }
}

String _where(_Question q) => '${q.spec.key} / ${q.offer.name} / ${q.field.key}';

/// (type, mode, question) -> the exact hint. Written by hand.
const List<({String type, ListingOfferType offer, String key, String hint})> _pins = <({String type, ListingOfferType offer, String key, String hint})>[
  (type: 'cement', offer: ListingOfferType.sale, key: 'strengthClass', hint: 'مكتوبة على الكيس، مثل 42.5N'),
  (type: 'cement', offer: ListingOfferType.wantedBuy, key: 'strengthClass', hint: 'مكتوبة على الكيس، مثل 42.5N'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'cementType', hint: 'كما هو مكتوب على الكيس أو في بيانات المصنع'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'packaging', hint: 'كيف يُسلَّم الطن — سائبًا في صهريج أو معبّأً في أكياس'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'palletCount', hint: 'كما تصل من المصنع، مثل 40 كيسًا'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'storageCondition', hint: 'مكان حفظ الأكياس قبل التسليم، فالرطوبة تُفسد ما فيها'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'batchDate', hint: 'التاريخ المطبوع على العبوة أو الكيس كتاريخ إنتاج'),
  (type: 'cement', offer: ListingOfferType.sale, key: 'shelfLifeMonths', hint: 'كم شهرًا بقي قبل انتهاء الصلاحية المطبوعة عليه، مثل 6'),
  (type: 'cement', offer: ListingOfferType.wantedBuy, key: 'sasoCertified', hint: 'نعم إن كانت له شهادة من هيئة المواصفات السعودية'),
  (type: 'readyMixConcrete', offer: ListingOfferType.wantedBuy, key: 'concreteStrength', hint: 'الرقم المحدد في مواصفة الخلطة أو مخطط المشروع'),
  (type: 'readyMixConcrete', offer: ListingOfferType.sale, key: 'minPourM3', hint: 'أقل كمية تُورَّد في الصبة الواحدة، مثل 3'),
  (type: 'sand', offer: ListingOfferType.sale, key: 'truckLoadM3', hint: 'حمولة الشاحنة الواحدة بالمتر المكعب، مثل 20'),
  (type: 'gravel', offer: ListingOfferType.wantedBuy, key: 'aggregateKind', hint: 'الاسم المتداول في السوق بحسب اللون أو المقاس'),
  (type: 'fillSoil', offer: ListingOfferType.sale, key: 'sulfateTested', hint: 'نعم إذا فُحص محتوى الأملاح والكبريتات بمختبر'),
  (type: 'asphaltMix', offer: ListingOfferType.sale, key: 'nominalSizeMm', hint: 'أكبر حجم لحبّات الحصى في الخلطة، مثل 19'),
  (type: 'asphaltMix', offer: ListingOfferType.sale, key: 'minLoadTon', hint: 'أقل حمولة تُقبل في الطلب الواحد، مثل 20'),
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم'),
  (type: 'redBrick', offer: ListingOfferType.wantedBuy, key: 'dimensions', hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم'),
  (type: 'precastConcrete', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم'),
  (type: 'interlockPavers', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم'),
  (type: 'ceramicPorcelain', offer: ListingOfferType.sale, key: 'dimensions', hint: 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م'),
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'blockSize', hint: 'سماكة الجدار الذي يبنيه، مثل 20 للبلوك 40×20×20'),
  (type: 'redBrick', offer: ListingOfferType.sale, key: 'compressiveStrength', hint: 'كما في تقرير فحص القطعة بالمختبر، مثل 70'),
  (type: 'interlockPavers', offer: ListingOfferType.wantedBuy, key: 'solidHollow', hint: 'عدد الفتحات الداخلية في القطعة، والمصمت بلا فتحات'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'rebarGrade', hint: 'مختومة على السيخ نفسه وفي شهادة المصنع'),
  (type: 'rebar', offer: ListingOfferType.wantedBuy, key: 'cutAndBendService', hint: 'نعم إذا كان الحديد يُقصّ ويُثنى حسب مخطط المشتري'),
  (type: 'rebar', offer: ListingOfferType.wantedBuy, key: 'millCertificate', hint: 'نعم إذا توفرت شهادة المصنع بتحليل المعدن وخواصه'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'gradeText', hint: 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة'),
  (type: 'steelStructure', offer: ListingOfferType.sale, key: 'spanM', hint: 'المسافة بين الركيزتين الرئيسيتين على جانبي الهيكل، مثل 24'),
  (type: 'waterproofing', offer: ListingOfferType.sale, key: 'thicknessMm', hint: 'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4'),
  (type: 'fireproofing', offer: ListingOfferType.wantedBuy, key: 'thicknessMm', hint: 'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4'),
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
  (type: 'paint', offer: ListingOfferType.wantedBuy, key: 'coveragePerUnit', hint: 'المساحة التي يغطيها بطبقة واحدة، من بيانات العبوة'),
  (type: 'paint', offer: ListingOfferType.sale, key: 'packageVolumeL', hint: 'مكتوب على العبوة باللتر، مثل 18'),
  (type: 'waterTank', offer: ListingOfferType.sale, key: 'tankCapacityL', hint: 'حجم الماء الذي يتسع له الخزان، مثل 1000'),
  (type: 'waterHeater', offer: ListingOfferType.sale, key: 'tankCapacityL', hint: 'حجم الخزان من الداخل كما في بيانات المصنع'),
  (type: 'cablesWires', offer: ListingOfferType.sale, key: 'conductorSize', hint: 'مقطع العرق الواحد بالمليمتر المربع، مثل 16 لكابل 4×16'),
  (type: 'airConditioner', offer: ListingOfferType.sale, key: 'capacityBtu', hint: 'الرقم المكتوب على الجهاز بوحدة BTU، مثل 18000'),
  (type: 'generatorSet', offer: ListingOfferType.rent, key: 'powerKva', hint: 'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100'),
  (type: 'generatorSet', offer: ListingOfferType.wantedRent, key: 'soundProof', hint: 'نعم إذا كان المولد داخل غطاء عازل للصوت'),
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
  (type: 'thermalInsulation', offer: ListingOfferType.wantedBuy, key: 'density', hint: 'وزن المتر المكعب من المادة في بيانات المنتج، مثل 30'),
  (type: 'fireSystem', offer: ListingOfferType.sale, key: 'approvalBody', hint: 'الجهة التي اعتمدت المنتج، وتجدها على الشهادة أو العلبة'),
  (type: 'securitySystem', offer: ListingOfferType.sale, key: 'cameraResolution', hint: 'دقة صورة الكاميرا بالميجابكسل، تظهر على علبتها'),
  // The rest of the words, one pin for each declaration not pinned above (a sale: every materials type is sold).
  (type: 'cement', offer: ListingOfferType.sale, key: 'saberCert', hint: 'الرقم المكتوب على شهادة المنتج الصادرة عبر منصة سابر'),
  (type: 'interlockPavers', offer: ListingOfferType.sale, key: 'thicknessMm', hint: 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12'),
  (type: 'rebar', offer: ListingOfferType.sale, key: 'diameterMm', hint: 'القياس الاسمي المكتوب على المنتج، مثل 25'),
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
  (type: 'concreteBlock', offer: ListingOfferType.sale, key: 'blockKind', hint: 'يميّز البلوك بحسب خامته وطريقة تصنيعه'),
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
  (type: 'cablesWires', offer: ListingOfferType.sale, key: 'coresCount', hint: 'الموصلات المعزولة داخل الغلاف، مثل 4 لكابل 4×16'),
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
  group('COVERAGE: a hint under every question of a materials, an equipment, a tools or a spare-parts type', () {
    test('the set walked is the 60 materials types, the 41 equipment types, the 10 tools types and the 8 spare-parts types (the 14, 7, 3 and 2 «أخرى» left to B8d), each in the modes it is offered in', () {
      final Set<String> types = <String>{for (final _Question q in _hintedQuestions()) q.spec.key};
      expect(types.length, 119);
      expect(types, containsAll(kToolsTypes), reason: 'every tools type, written out in the pins file');
      expect(types, containsAll(kSparePartsTypes), reason: 'every spare-parts type, written out in the pins file');
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.group.family == ListingFamily.tools) q.spec.key}.length, 10);
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.group.family == ListingFamily.spareParts) q.spec.key}.length, 8);
      // A tool or a part is sold and wanted to buy; the five that are hired are hired and wanted to hire as well (power tools, hammers, traffic safety, fall protection, attachments).
      for (final String t in <String>[...kToolsTypes, ...kSparePartsTypes]) {
        final Set<String> modes = <String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == t) q.offer.name};
        expect(modes, const <String>{'powerTool', 'demolitionHammer', 'trafficSafety', 'fallProtection', 'equipmentAttachment'}.contains(t) ? <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'} : <String>{'sale', 'wantedBuy'}, reason: t);
      }
      expect(types, containsAll(<String>['cement', 'rebar', 'paint', 'generatorSet', 'elevator', 'fireSystem']));
      expect(types, containsAll(kEquipmentTypes), reason: 'every equipment type, written out in the pins file');
      expect(kEquipmentTypes.length, 41);
      expect(types.where((String t) => kListingTypes[t]!.label == 'أخرى'), isEmpty);
      // The generator set is the one materials type that is hired: four modes; every other is sold and wanted to buy.
      final Set<String> modes = <String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'generatorSet') q.offer.name};
      expect(modes, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'});
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'cement') q.offer.name}, <String>{'sale', 'wantedBuy'});
      // Every equipment type is sold, hired and wanted to buy or to hire.
      for (final String t in kEquipmentTypes) {
        expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == t) q.offer.name}, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'}, reason: t);
      }
      expect(_hintedQuestions().length, greaterThan(2100), reason: 'the walk is not vacuous');
      expect(_hintedQuestions().where((_Question q) => q.spec.group.family == ListingFamily.tools || q.spec.group.family == ListingFamily.spareParts).length, 162, reason: 'the tools and spare-parts questions walked are the 162 pinned in `kToolsPins`');
      // The exemption is by origin: a shared-block key a type DECLARES ITSELF is walked (a water pump's, a solar system's and a generator set's own «مصدر الطاقة»), one it takes from the block is not.
      // The machine block is not exempt at all since B8b: its «مصدر الطاقة» is walked under every equipment type with an engine, and under none without one.
      final Set<String> powerSource = <String>{for (final _Question q in _hintedQuestions()) if (q.field.key == 'powerSource') q.spec.key};
      expect(powerSource, containsAll(<String>['waterPump', 'solarSystem', 'generatorSet', 'excavator', 'mobileCrane', 'dumpTruck', 'lowbedTrailer', 'batchPlant', 'lightingTower']));
      expect(powerSource.intersection(<String>{'portableCabin', 'surveyEquipment', 'scaffoldFrame', 'steelFormwork', 'propJack', 'timberFormwork', 'trenchShoring'}), isEmpty);
      // The five blocks still B8d's are not walked under their own keys.
      expect(_hintedQuestions().where((_Question q) => q.field.key == 'condition' || q.field.key == 'paymentTerms'), isEmpty);
      // The machine block's other questions are walked: the year in every mode (a wish asks only that), the serial number only of a sale and a hire.
      for (final String key in <String>['manufactureYear', 'operatingHours', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc']) {
        expect(_hintedQuestions().where((_Question q) => q.field.key == key && q.spec.key == 'excavator'), isNotEmpty, reason: key);
      }
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'excavator' && q.field.key == 'manufactureYear') q.offer.name}, <String>{'sale', 'rent', 'wantedBuy', 'wantedRent'});
      expect(<String>{for (final _Question q in _hintedQuestions()) if (q.spec.key == 'excavator' && q.field.key == 'serialNumber') q.offer.name}, <String>{'sale', 'rent'});
    });

    test('EVERY question has a hint, in every mode', () {
      final List<String> bare = <String>[for (final _Question q in _hintedQuestions()) if ((q.field.hint ?? '').trim().isEmpty) _where(q)];
      expect(bare, isEmpty, reason: 'questions without a hint');
    });

    test('the keys exempt as the shared blocks\' are exactly the five blocks\' keys that are still B8d\'s (a key added to a block must be decided, not slip under the exemption); the machine block is not one of them', () {
      final Set<String> blocks = <String>{
        for (final List<SpecField> block in <List<SpecField>>[kCommonFields, kUnitFields, kSupplyFields, kRentFields, kWantedFields])
          for (final SpecField f in block) f.key,
      };
      expect(kSharedBlockKeys, blocks);
      expect(kSharedBlockKeys.length, 24);
      expect(kSharedBlockKeys.intersection(<String>{for (final SpecField f in kMachineFields) f.key}), isEmpty, reason: 'the machine block is walked (B8b)');
      expect(<String>{for (final SpecField f in kMachineFields) f.key}, <String>{'manufactureYear', 'operatingHours', 'powerSource', 'serialNumber', 'hercRegistered', 'inspectionValidTo', 'maintenanceStatus', 'ownershipDoc'});
    });

    test('the «أخرى» types are the 14 of the materials groups, the 7 of the equipment groups, the 3 of the tools groups and the 2 of the spare-parts groups, and none of them is in the walk', () {
      final List<String> others = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.materials && s.label == 'أخرى') s.key];
      expect(others.length, 14);
      final List<String> equipmentOthers = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.equipment && s.label == 'أخرى') s.key];
      expect(equipmentOthers.length, 7);
      final List<String> toolsOthers = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.tools && s.label == 'أخرى') s.key];
      expect(toolsOthers.toSet(), <String>{'otherTools', 'otherSafety', 'otherMiscTools'});
      final List<String> partsOthers = <String>[for (final ListingTypeSpec s in kListingTypes.values) if (s.group.family == ListingFamily.spareParts && s.label == 'أخرى') s.key];
      expect(partsOthers.toSet(), <String>{'otherSpareParts', 'otherMiscSpareParts'});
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
      // A duty or a promise («إلزامي» …), and the words that read right to a seller only: «المعروض» and «المعروضة» (a wish is not offered anything), «الآن» (a wish and a hire say nothing of the stock).
      const List<String> never = <String>['إلزامي', 'مطابق', 'مضمون', 'يجب', 'ملزم', 'يلزم', 'ممنوع', 'قانون', 'المعروض', 'المعروضة', 'الآن'];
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
        if (!kHintedFamilies.contains(spec.group.family) || spec.label == 'أخرى') continue;
        for (final ListingOfferType offer in spec.offerTypes) {
          final List<String> hints = <String>[for (final SpecField f in askedFor(spec, offer)) if (!_fromSharedBlock(spec, f) && f.hint != null) f.hint!];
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
      // The materials' words here, the equipment's in the pins file (`kEquipmentPins`), the tools' and the spare parts' in theirs (`kToolsPins`): one set, so a hint of any family that no pin holds is a red test.
      final Set<String> pinned = <String>{for (final p in _pins) '${p.key}|${p.hint}', for (final p in kEquipmentPins) '${p.key}|${p.hint}', for (final p in kToolsPins) '${p.key}|${p.hint}'};
      final List<String> loose = <String>[for (final _Question q in _hintedQuestions()) if (q.field.hint != null && !pinned.contains('${q.field.key}|${q.field.hint}')) '${_where(q)}: ${q.field.hint}'];
      expect(loose, isEmpty);
    });

    test('a wish, a hire and a sale of one type read the same words (the hints describe the thing, they do not address a seller, a hirer or a buyer), except a wish\'s «سنة الصنع (من)», which names the oldest year the buyer accepts', () {
      for (final ListingTypeSpec spec in kListingTypes.values) {
        if (!kHintedFamilies.contains(spec.group.family) || spec.label == 'أخرى') continue;
        final Map<String, String?> sale = <String, String?>{for (final SpecField f in askedFor(spec, ListingOfferType.sale)) f.key: f.hint};
        for (final ListingOfferType other in spec.offerTypes) {
          if (other == ListingOfferType.sale) continue;
          for (final SpecField f in askedFor(spec, other)) {
            // The ONE exemption, by name: «سنة الصنع (من)» of a WISH says «أقدم سنة صنع تقبلها، مثل 2018» (the oldest model it accepts), because a buyer or a hirer has no plate to read; the sale's words
            // send a seller to the maker's plate. It is pinned by its own test below (and by the equipment pins), a hire still says the sale's words, and every other question reads the same in every mode.
            if (f.key == 'manufactureYear' && listingModeOf(other).isWanted) continue;
            if (sale.containsKey(f.key) && !_fromSharedBlock(spec, f)) expect(f.hint, sale[f.key], reason: '${spec.key} / ${other.name} / ${f.key}');
          }
        }
      }
    });

    test('no question was made to say a word per mode but one: the questions of a hinted type whose label is reworded by a mode are «سنة الصنع» (the machine block, whose WISH says its own words) and «الحالة» (a shared block, which B8d words)', () {
      // For every hinted question, the label of a wish is the label of the sale (a mode rewords «الحالة» and «سنة الصنع» only). «سنة الصنع» is the one that is walked: «سنة الصنع (من)» in a wish, with the wish's own hint.
      for (final ListingTypeSpec spec in kListingTypes.values) {
        if (!kHintedFamilies.contains(spec.group.family) || spec.label == 'أخرى') continue;
        final Map<String, SpecField> sale = <String, SpecField>{for (final SpecField f in askedFor(spec, ListingOfferType.sale)) f.key: f};
        for (final ListingOfferType wish in <ListingOfferType>[ListingOfferType.wantedBuy, ListingOfferType.wantedRent]) {
          if (!spec.offerTypes.contains(wish)) continue;
          for (final SpecField f in askedFor(spec, wish)) {
            if (_fromSharedBlock(spec, f) || !sale.containsKey(f.key)) continue;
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
        // The type's own declaration, or the machine block's (the equipment family asks it of every type, and a type declares none of it).
        final SpecField declared = <SpecField>[...q.spec.fields, ...kMachineFields].firstWhere((SpecField f) => f.key == q.field.key, orElse: () => throw StateError(_where(q)));
        // The one question a mode gives words of its own: «سنة الصنع (من)» of a WISH (the oldest model it accepts, not where a seller reads the year). Every other keeps the declaration's.
        if (q.field.key == 'manufactureYear' && listingModeOf(q.offer).isWanted) {
          expect(q.field.hint, 'أقدم سنة صنع تقبلها، مثل 2018', reason: _where(q));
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
      expect(liter['coveragePerUnit']!.hint, 'المساحة التي يغطيها بطبقة واحدة، من بيانات العبوة');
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

    test('every unit-bound question a materials type declares has a hint under every unit that asks it', () {
      for (final ListingTypeSpec spec in kListingTypes.values) {
        if (!kHintedFamilies.contains(spec.group.family) || spec.label == 'أخرى') continue;
        for (final ListingOfferType offer in spec.offerTypes) {
          for (final String unit in kListingUnits) {
            for (final SpecField f in unitBoundFieldsFor(spec, offer, unit)) {
              if (_fromSharedBlock(spec, f)) continue;
              expect((f.hint ?? '').trim(), isNotEmpty, reason: '${spec.key} / ${offer.name} / $unit / ${f.key}');
            }
          }
        }
      }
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
      expect(hintOf('rebar', 'diameterMm'), 'القياس الاسمي المكتوب على المنتج، مثل 25');
      expect(hintOf('rebar', 'gradeText'), 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة');
    });

    test('«المقاس» of a unit of masonry (a block, a brick, a precast piece, an interlock) is three-dimensional and has its own hint; the one shared with a tile, a cabin and a door is not, and the two are told apart', () {
      const String masonry = 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم';
      const String shared = 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م';
      for (final String t in <String>['concreteBlock', 'redBrick', 'precastConcrete', 'interlockPavers']) {
        expect(hintOf(t, 'dimensions'), masonry, reason: t);
      }
      for (final String t in <String>['ceramicPorcelain', 'timber', 'doorWood', 'hvacDuct']) {
        expect(hintOf(t, 'dimensions'), shared, reason: t);
      }
      // The same key, label and kind under both: only the hint differs, so the catalogue the server reads is unchanged.
      final SpecField a = kListingTypes['concreteBlock']!.fields.firstWhere((SpecField f) => f.key == 'dimensions');
      final SpecField b = kListingTypes['ceramicPorcelain']!.fields.firstWhere((SpecField f) => f.key == 'dimensions');
      expect((a.label, a.kind, a.unit, a.options, a.required), (b.label, b.kind, b.unit, b.options, b.required));
    });

    test('a key that means another thing in one type has its own declaration: «السماكة» of a layer, of a pipe\'s wall, of a piece; «السعة» of a water tank, of a tank in general; «التركيب» of a door and of the rest', () {
      final Set<String> thickness = <String>{
        hintOf('waterproofing', 'thicknessMm'),
        hintOf('fireproofing', 'thicknessMm'),
        hintOf('pipesFittings', 'thicknessMm'),
        hintOf('timber', 'thicknessMm'),
      };
      expect(thickness, <String>{
        'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4',
        'سُمك جدار الماسورة بالمليمتر، من بيانات المصنع، مثل 3.2',
        'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12',
      });
      expect(hintOf('waterTank', 'tankCapacityL'), isNot(hintOf('waterHeater', 'tankCapacityL')));
      // The same key under three labels or three meanings is three declarations, three hints.
      expect(<String>{hintOf('ceramicPorcelain', 'application'), hintOf('pipesFittings', 'application'), hintOf('waterproofing', 'application')}.length, 3);
      expect(hintOf('asphaltMix', 'nominalSizeMm'), isNot(hintOf('sand', 'nominalSizeMm')));
      expect(hintOf('thermalInsulation', 'density'), hintOf('acousticInsulation', 'density'));
    });
  });
}
