// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE WORDS OF THE FIVE SHARED BLOCKS' HINTS AND OF THE «أخرى» TYPES' (goods plan §9, batch B8d): `kCommonFields`, `kUnitFields`, `kSupplyFields`, `kRentFields` and `kWantedFields`, which every goods type of every family is asked, and `_otherKind`, which every
// «أخرى» type asks. As (question, mode) -> the label the person SEES in that mode and the exact hint. WRITTEN OUT AS LITERALS, never read from the catalogue under test: a hint changed in `listing_schema.dart` or in the form's plan is a red test here,
// not a silent edit. A block is declared once, so one pin holds for every type that is asked the question (`goods_hints_shared_test.dart` reads each pin against ALL 146 types). Data only, read by `goods_hints_materials_test.dart` (every hint a
// question carries is a pinned one, of any family) and by `goods_hints_shared_test.dart`.
import 'package:real_state/data/marketplace/listing_schema.dart';

const ListingOfferType _sale = ListingOfferType.sale, _rent = ListingOfferType.rent, _buy = ListingOfferType.wantedBuy, _wantRent = ListingOfferType.wantedRent;

/// (question, mode) -> the label as drawn, and the exact hint. 43 pins: every question of the five blocks, in each mode it is asked in. The questions a mode words for itself have a pin per wording («الحالة» of a sale, of a hire and of a wish, «صفة المعلن» of a wish, «التوفر» and «نطاق الخدمة» of a
/// hire, «نطاق الطلب» and «مطلوب التوصيل للموقع» of a wish to rent); the rest say the same words in every mode they are asked in.
const List<({String key, ListingOfferType offer, String label, String hint})> kSharedPins = <({String key, ListingOfferType offer, String label, String hint})>[
  // kCommonFields: asked of every type in every mode.
  (key: 'condition', offer: _sale, label: 'الحالة', hint: 'فائض مشروع: جديد زاد عن مشروع، ومجدّد: مستعمل أُعيد تأهيله'),
  (key: 'condition', offer: _rent, label: 'الحالة', hint: 'جديد لم يُستعمل أبدًا، ومجدّد أُعيد تأهيله بعد الاستعمال'),
  (key: 'condition', offer: _buy, label: 'الحالة المقبولة', hint: 'الحالة التي تقبلها، واختر «أي حالة» إن كانت لا تهمك'),
  (key: 'condition', offer: _wantRent, label: 'الحالة المقبولة', hint: 'الحالة التي تقبلها، واختر «أي حالة» إن كانت لا تهمك'),
  (key: 'origin', offer: _sale, label: 'بلد المنشأ', hint: 'بلد الصنع أو الاستخراج لا الاستيراد، مثل تركيا أو اليابان'),
  (key: 'origin', offer: _rent, label: 'بلد المنشأ', hint: 'بلد الصنع أو الاستخراج لا الاستيراد، مثل تركيا أو اليابان'),
  (key: 'origin', offer: _buy, label: 'بلد المنشأ', hint: 'بلد الصنع أو الاستخراج لا الاستيراد، مثل تركيا أو اليابان'),
  (key: 'origin', offer: _wantRent, label: 'بلد المنشأ', hint: 'بلد الصنع أو الاستخراج لا الاستيراد، مثل تركيا أو اليابان'),
  (key: 'sellerKind', offer: _sale, label: 'صفة المعلن', hint: 'صفتك أنت كصاحب الإعلان، لا صفة الشركة المصنّعة'),
  (key: 'sellerKind', offer: _rent, label: 'صفة المعلن', hint: 'صفتك أنت كصاحب الإعلان، لا صفة الشركة المصنّعة'),
  (key: 'sellerKind', offer: _buy, label: 'صفة المعلن', hint: 'صفتك أنت كصاحب الطلب، مثل مقاول أو مصنع أو فرد'),
  (key: 'sellerKind', offer: _wantRent, label: 'صفة المعلن', hint: 'صفتك أنت كصاحب الطلب، مثل مقاول أو مصنع أو فرد'),
  (key: 'paymentTerms', offer: _sale, label: 'طريقة السداد', hint: 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم'),
  (key: 'paymentTerms', offer: _rent, label: 'طريقة السداد', hint: 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم'),
  (key: 'paymentTerms', offer: _buy, label: 'طريقة السداد', hint: 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم'),
  (key: 'paymentTerms', offer: _wantRent, label: 'طريقة السداد', hint: 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم'),
  // kUnitFields: a thing counted in units; asked by a sale and a wish to buy, in step 3 under the unit (the label there is «عدد القطع في الكرتون الواحد» and the like).
  (key: 'piecesPerUnit', offer: _sale, label: 'عدد القطع في الوحدة', hint: 'القطع لا العبوات، مثل 12، واتركه فارغًا لما لا يُعدّ بالقطعة'),
  (key: 'piecesPerUnit', offer: _buy, label: 'عدد القطع في الوحدة', hint: 'القطع لا العبوات، مثل 12، واتركه فارغًا لما لا يُعدّ بالقطعة'),
  (key: 'packageWeight', offer: _sale, label: 'وزن العبوة', hint: 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50'),
  (key: 'packageWeight', offer: _buy, label: 'وزن العبوة', hint: 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50'),
  // kSupplyFields: what a sale and a hire offer; a wish asks none of it.
  (key: 'availability', offer: _sale, label: 'التوفر', hint: 'جاهزة عندك للتسليم، أو تجهّزها بعد الطلب، أو في دفعة قادمة'),
  (key: 'availability', offer: _rent, label: 'التوفر', hint: 'جاهزة عندك للتأجير، أو تجهّزها للمستأجر بعد الطلب'),
  (key: 'leadTimeDays', offer: _sale, label: 'مدة التوريد', hint: 'من تأكيد الطلب حتى تسليمه للمشتري، مثل 3'),
  (key: 'deliveryScope', offer: _sale, label: 'نطاق التوصيل', hint: 'أبعد مكان توصّل إليه، وبدون توصيل إن كان الاستلام من عندك'),
  (key: 'deliveryScope', offer: _rent, label: 'نطاق الخدمة', hint: 'إلى أين تنقل المعدة للمستأجر'),
  (key: 'deliveryIncluded', offer: _sale, label: 'السعر شامل التوصيل', hint: 'نعم إذا لم يدفع المشتري أجرة إضافية للتوصيل إلى موقعه'),
  (key: 'offloading', offer: _sale, label: 'التنزيل والتفريغ', hint: 'من ينزّل البضاعة عند وصولها للمشتري، وهل في ذلك رسوم'),
  (key: 'warrantyMonths', offer: _sale, label: 'مدة الضمان', hint: 'ضمان العيوب منك أو من الوكيل، واتركها فارغة إن لم يكن ضمان'),
  // kRentFields: what a hire adds; the first, the third and the fifth are asked of a machine alone.
  (key: 'withOperator', offer: _rent, label: 'التأجير مع مشغّل', hint: 'هل يرافقها مشغّل من عندك، أم يشغّلها المستأجر بنفسه'),
  (key: 'minRentalPeriod', offer: _rent, label: 'أقل مدة إيجار', hint: 'أقصر مدة تقبل التأجير بها، ومدة المشروع: حتى ينتهي العمل'),
  (key: 'shiftHours', offer: _rent, label: 'ساعات الوردية', hint: 'ساعات العمل في اليوم التي يغطيها السعر، مثل 8 أو 10'),
  (key: 'transportIncluded', offer: _rent, label: 'النقل إلى الموقع مشمول', hint: 'نعم إذا لم يدفع المستأجر أجرة نقل المعدة إلى موقعه'),
  (key: 'fuelResponsibility', offer: _rent, label: 'الوقود على', hint: 'من يتحمل ثمن الوقود، ومشمول يعني أنه داخل سعر الإيجار'),
  (key: 'maintenanceResponsibility', offer: _rent, label: 'الصيانة والأعطال على', hint: 'على من تقع الصيانة الدورية وإصلاح الأعطال أثناء الإيجار'),
  (key: 'insuranceCover', offer: _rent, label: 'التأمين', hint: 'وثيقة تأمين على المعدة لدى شركة تأمين، لا مبلغ الضمان'),
  (key: 'rentDeposit', offer: _rent, label: 'مبلغ التأمين (الضمان)', hint: 'مبلغ تأخذه من المستأجر ضمانًا لسلامة المعدة وإعادتها'),
  // kWantedFields: what a wish adds. «نطاق الطلب» of a wish to rent is «المشغّل» (a machine alone), and «مطلوب التوصيل للموقع» of it is «مطلوب نقلها للموقع».
  (key: 'requestScope', offer: _buy, label: 'نطاق الطلب', hint: 'هل تريد التوريد وحده، أم معه التركيب في موقعك'),
  (key: 'requestScope', offer: _wantRent, label: 'المشغّل', hint: 'هل تريدها مع مشغّل من المؤجّر، أم تشغّلها بنفسك'),
  (key: 'neededByDate', offer: _buy, label: 'مطلوب قبل تاريخ', hint: 'آخر يوم تقبل أن تستلم فيه ما تطلبه'),
  (key: 'neededByDate', offer: _wantRent, label: 'مطلوب قبل تاريخ', hint: 'آخر يوم تقبل أن تستلم فيه ما تطلبه'),
  (key: 'neededDuration', offer: _wantRent, label: 'المدة المطلوبة', hint: 'كم تحتاج المعدة في الموقع، مثل 10 أيام أو 3 أشهر'),
  (key: 'deliveryToSite', offer: _buy, label: 'مطلوب التوصيل للموقع', hint: 'نعم إذا كنت لا تريد استلام الطلب بنفسك من المورّد'),
  (key: 'deliveryToSite', offer: _wantRent, label: 'مطلوب نقلها للموقع', hint: 'نعم إذا كنت لا تريد نقل المعدة بنفسك إلى موقعك'),
];

/// The 27 «أخرى» types, one per group, written out: the 14 of the materials groups, the 7 of the equipment groups, the 3 of the tools groups, the 2 of the spare-parts groups and the one of the general group.
const List<String> kOtherTypes = <String>[
  'otherBinders', 'otherMetals', 'otherMasonry', 'otherAggregates', 'otherInsulation', 'otherTiles', 'otherSanitary', 'otherElectrical', 'otherPipes', 'otherOpenings', 'otherFinishes', 'otherWood', 'otherBuildingSystems', 'otherMiscMaterials',
  'otherHeavyEquipment', 'otherLiftingEquipment', 'otherSiteEquipment', 'otherTransport', 'otherShoring', 'otherMiscEquipment', 'otherPlantEquipment',
  'otherTools', 'otherSafety', 'otherMiscTools',
  'otherSpareParts', 'otherMiscSpareParts',
  'otherMiscGeneral',
];

/// «حدد الصنف», the one question of its own that every «أخرى» type asks, in every mode: how to name ANY thing of the group, not one example of it.
const String kOtherKindHint = 'اسمه الشائع عند التجار، مع نوعه أو مقاسه أو موديله';
