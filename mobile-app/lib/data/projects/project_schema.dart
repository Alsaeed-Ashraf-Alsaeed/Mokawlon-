// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// The project catalogue: every kind of work a customer can ask for, and every
/// question each kind asks before a contractor can price it.
///
/// This is the third catalogue in this repo, after `properties/property_schema
/// .dart` and `marketplace/listing_schema.dart`, and it works exactly as they
/// do: the publish form is *generated* from it — pick a type, get that type's
/// questions — and `webapp/src/lib/generated/projectSchema.ts` is a mirror
/// produced by `backend/tools/generate_project_schema.mjs` and pinned by a drift test
/// on the web side. Change a key here and re-run the generator in the same
/// session.
///
/// ## Why this exists
///
/// A request stored one free-text paragraph. `serviceDetails` was the only
/// descriptive field on the document: no property type, no area, no site
/// access, no timeline, no quantities. A contractor cannot price that, so they
/// phoned the customer, and what came back was a guess. Comparing two guesses
/// is not comparing quotes, and «السعر بعد المعاينة» became the honest answer
/// to a question that had not been asked properly.
///
/// ## Why the leaf is the project and not the trade
///
/// There are eighty-odd trade labels in `jobs`, and the obvious move — a
/// question set per trade — is wrong. The trades are *who does the work*, not
/// *what the work is*: كهربائي، سباك، مبلط and دهان all turn up on one bathroom
/// renovation, and every one of them prices from the same facts — how many
/// bathrooms, is the building occupied, is there a lift, when can they start.
/// A per-trade catalogue would be eighty near-copies of one form, which is the
/// forty-near-copies failure the property catalogue's header already names.
///
/// So the leaf is the **project**, and the trades stay what they already are:
/// the routing key `onAskedServiceCreated` fans out on. What is new is that a
/// project type now *seeds* them — see [ProjectTypeSpec.trades] — which fixes a
/// live defect, because that function returns early on an empty `services` and
/// the app's old sheet made the trade picker optional.
///
/// ## Two axes, not one
///
/// [ProjectType] says what is being built; [ProjectScope] says what the
/// contract covers. That second axis is not decoration — it is how this market
/// actually prices, and the proof is in the trade vocabulary itself: عظم بالمواد
/// and مصنعي are two separate labels for the same physical work under two
/// different contracts. A تشطيب under `supplyAndInstall` and the same تشطيب
/// under `labourOnly` need different questions and produce incomparable
/// numbers, and until now nothing on the document recorded which one was meant.
///
/// ## What is stored where
///
/// Two new top-level scalars, `projectType` and `contractScope`, because both
/// front ends must know *which questions were asked* before they can render the
/// stored answers — reading that out of the map would make the composition rule
/// depend on data inside the thing it composes. Everything else lands in the
/// document's `specs` map, bounded to [kMaxProjectSpecEntries] by the API
/// (`maxProperties`, request-routes.ts).
///
/// The map is **flat**. `maxProperties` counts top-level entries only, so
/// a nested sub-map would be an unbounded payload hiding behind a passing size
/// check.
///
/// ## Two things here are append-only, forever
///
/// [SpecField.key] and the keys of [kProjectTypes] are never renamed. Documents
/// in production store them, and renaming one orphans every answer filed under
/// it — the `AllCities` rule again. Labels may be reworded freely, and new
/// fields and types may be added freely. [SpecField.options] are stored
/// verbatim in Arabic, so they are append-only too.
library;

import '../catalogue/spec_field.dart';

// Shared with the property and marketplace catalogues: the three ask entirely
// different questions, but a question has one shape, and `SpecFieldInput`
// renders any of them.
export '../catalogue/spec_field.dart'
    show SpecField, SpecKind, specAnswerMissing, validateSpecField;

// -------------------------------------------------------------- ceilings

/// KEEP IN SYNC with the API's cap on the map (`specs`' `maxProperties`,
/// request-routes.ts).
///
/// Fifty. The worst case here is an execution-scope build type, which composes
/// the type's own questions with [kProjectCommonFields], [kSiteFields],
/// [kTimelineFields] and [kExecutionFields] and lands in the mid-thirties.
/// Fifty leaves room for a block to grow without refusing a form *after* the
/// customer filled it, which is the worst place to find out. `project_schema_
/// test.dart` asserts the true worst case so this number cannot quietly start
/// truncating.
const int kMaxProjectSpecEntries = 50;

/// Answers the form no longer offers and a reader never sees: the app asks and shows no tax (the owner, 18 Nov
/// 2026). A project stored before keeps the value in its record; the page leaves it out.
const Set<String> kRetiredProjectAnswers = <String>{'شهادة زكاة'};

/// One stored answer as a reader sees it, or `''` when it was never given. A retired answer
/// ([kRetiredProjectAnswers]) is left out of a list.
String projectAnswerText(Object? value, String? unit) {
  if (value == null) return '';
  if (value is bool) return value ? 'نعم' : 'لا';
  if (value is List) {
    final List<String> parts =
        value.whereType<String>().where((String v) => !kRetiredProjectAnswers.contains(v)).toList();
    return parts.isEmpty ? '' : parts.join('، ');
  }
  final String text = value.toString().trim();
  if (text.isEmpty) return '';
  return unit == null ? text : '$text $unit';
}

// -------------------------------------------------------------- families

/// The first screen: a few tiles, not every type.
///
/// Never stored — [ProjectTypeSpec.family] is recoverable from the type, so
/// putting it on the document would be a second copy of a fact that can only
/// disagree. It exists to keep the first step readable, exactly as
/// `ListingFamily` does, and unlike that one it drives no question block:
/// composition here is `type × scope`, which keeps the generator and the drift
/// test structurally identical to the marketplace pair.
enum ProjectFamily { build, improve, service, civil }

extension ProjectFamilyLabel on ProjectFamily {
  String get label {
    switch (this) {
      case ProjectFamily.build:
        return 'بناء وإنشاء';
      case ProjectFamily.improve:
        return 'تشطيب وتطوير';
      case ProjectFamily.service:
        return 'خدمات وصيانة';
      case ProjectFamily.civil:
        return 'بنية تحتية وأعمال مدنية';
    }
  }
}

// ---------------------------------------------------------------- scope

/// Which shared block of contract questions applies.
///
/// Three, because the paperwork genuinely differs: execution work argues about
/// materials, permits and warranty; a supply-only order argues about delivery
/// and offloading; a professional appointment argues about deliverables and
/// authority approval. Persisted by `.name`, never by index.
enum ProjectScopeGroup { execution, supply, professional }

/// What the contract covers — the axis this market actually prices on.
///
/// Persisted by `.name`. An unknown value read back from a document written by
/// a newer build degrades through [projectScopeFrom] rather than crashing.
enum ProjectScope {
  supplyAndInstall,
  labourOnly,
  maintenanceContract,
  supplyOnly,
  designOnly,
  supervision,
}

extension ProjectScopeInfo on ProjectScope {
  ProjectScopeGroup get group {
    switch (this) {
      case ProjectScope.supplyAndInstall:
      case ProjectScope.labourOnly:
      case ProjectScope.maintenanceContract:
        return ProjectScopeGroup.execution;
      case ProjectScope.supplyOnly:
        return ProjectScopeGroup.supply;
      case ProjectScope.designOnly:
      case ProjectScope.supervision:
        return ProjectScopeGroup.professional;
    }
  }

  String get label {
    switch (this) {
      case ProjectScope.supplyAndInstall:
        return 'توريد وتنفيذ';
      case ProjectScope.labourOnly:
        return 'مصنعية فقط';
      case ProjectScope.maintenanceContract:
        return 'عقد صيانة دورية';
      case ProjectScope.supplyOnly:
        return 'توريد فقط';
      case ProjectScope.designOnly:
        return 'تصميم ومخططات';
      case ProjectScope.supervision:
        return 'إشراف ومتابعة';
    }
  }

  /// The one line under the label, so the customer picks the contract they
  /// mean rather than the words they recognise.
  String get hint {
    switch (this) {
      case ProjectScope.supplyAndInstall:
        return 'المواد والتنفيذ على المقاول';
      case ProjectScope.labourOnly:
        return 'التنفيذ على المقاول والمواد على المالك';
      case ProjectScope.maintenanceContract:
        return 'زيارات دورية بعقد ممتد';
      case ProjectScope.supplyOnly:
        return 'توريد المواد فقط بدون تنفيذ';
      case ProjectScope.designOnly:
        return 'مخططات وتصاميم بدون تنفيذ';
      case ProjectScope.supervision:
        return 'متابعة التنفيذ والاعتماد الفني';
    }
  }
}

/// Reads a stored scope, degrading to [ProjectScope.supplyAndInstall].
///
/// The default is the commonest contract, and — more to the point — the one
/// whose question block is the superset, so an unknown value never hides
/// questions that were actually asked.
ProjectScope projectScopeFrom(Object? value) {
  final String raw = value is String ? value.trim() : '';
  for (final ProjectScope scope in ProjectScope.values) {
    if (scope.name == raw) return scope;
  }
  return ProjectScope.supplyAndInstall;
}

// ------------------------------------------------------- shared blocks

/// Asked of every project, whatever the type and whatever the contract.
///
/// Deliberately short, like the marketplace's `kCommonFields`: a question asked
/// where it does not apply is the noise this catalogue exists to remove, and a
/// *required* question asked where it does not apply is a form nobody can
/// submit.
///
/// Nothing here duplicates a top-level document field. `location`, `budgetMin`,
/// `budgetMax`, `services`, `images`, `inspirationImages`, `isUrgent`,
/// `locationUrl` and `serviceDetails` all live on the document itself and have
/// their own controls in the form — asking them twice is how the marketplace's
/// brand filter came to silently match nothing, and `project_schema_test.dart`
/// pins it.
const List<SpecField> kProjectCommonFields = <SpecField>[
  SpecField(
      key: 'propertyKind',
      label: 'نوع العقار',
      kind: SpecKind.choice,
      required: true,
      options: <String>[
        'فيلا',
        'شقة',
        'دور في فيلا',
        'عمارة سكنية',
        'محل تجاري',
        'مكتب',
        'مستودع',
        'أرض فضاء',
        'استراحة',
        'مسجد',
        'منشأة أخرى',
      ]),
  SpecField(
      key: 'propertyStatus',
      label: 'حالة العقار',
      kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تحت الإنشاء',
        'جديد غير مسكون',
        'مسكون حالياً',
        'مغلق',
        'قديم يحتاج ترميم',
      ]),
  SpecField(
      key: 'builtArea',
      label: 'المساحة المشمولة بالعمل',
      kind: SpecKind.decimal,
      unit: 'م²',
      min: 0,
      max: 100000),
  SpecField(
      key: 'floors',
      label: 'عدد الأدوار المشمولة',
      kind: SpecKind.integer,
      min: 0,
      max: 60),
  SpecField(
      key: 'hasDrawings',
      label: 'المخططات',
      kind: SpecKind.choice,
      options: <String>[
        'مخططات معتمدة جاهزة',
        'مخططات مبدئية',
        'لا توجد مخططات',
      ]),
  SpecField(
      key: 'decisionMaker',
      label: 'صاحب القرار',
      kind: SpecKind.choice,
      options: <String>['المالك', 'وكيل المالك', 'إدارة الشركة', 'اتحاد ملاك']),
];

/// Getting to the work, and what is waiting when you arrive.
///
/// This is the block that turns «السعر بعد المعاينة» into a number. A quote is
/// wrecked far more often by what the drawings do not show — a lane a mixer
/// cannot enter, no power on site, a fourth floor with no lift, a family still
/// living in the flat — than by the specification itself. None of it was
/// asked before.
const List<SpecField> kSiteFields = <SpecField>[
  SpecField(
      key: 'accessRoad',
      label: 'الوصول للموقع',
      kind: SpecKind.choice,
      required: true,
      options: <String>['شارع رئيسي', 'شارع فرعي', 'ممر ضيق', 'طريق ترابي']),
  SpecField(
      key: 'truckAccess',
      label: 'يمكن دخول شاحنة أو مضخة',
      kind: SpecKind.boolean),
  SpecField(
      key: 'parking',
      label: 'موقف قريب للمعدات',
      kind: SpecKind.choice,
      options: <String>['متوفر', 'محدود', 'غير متوفر']),
  SpecField(
      key: 'floorLevel',
      label: 'الدور',
      kind: SpecKind.integer,
      min: 0,
      max: 60),
  SpecField(key: 'hasElevator', label: 'يوجد مصعد', kind: SpecKind.boolean),
  SpecField(
      key: 'utilitiesOnSite',
      label: 'المتوفر بالموقع',
      kind: SpecKind.multiChoice,
      options: <String>['كهرباء', 'ماء', 'صرف صحي', 'لا شيء']),
  SpecField(
      key: 'siteStorage',
      label: 'يوجد مكان لتخزين المواد',
      kind: SpecKind.boolean),
  SpecField(
      key: 'workingHours',
      label: 'أوقات العمل المسموحة',
      kind: SpecKind.choice,
      options: <String>[
        'طوال اليوم',
        'نهاراً فقط',
        'ليلاً فقط',
        'عطلة نهاية الأسبوع فقط',
      ]),
  SpecField(
      key: 'accessNotes', label: 'ملاحظات على الوصول', kind: SpecKind.text),
];

/// When, and how tightly.
///
/// `isUrgent` is a top-level field and is deliberately not repeated here.
const List<SpecField> kTimelineFields = <SpecField>[
  SpecField(
      key: 'startWindow',
      label: 'موعد البدء',
      kind: SpecKind.choice,
      required: true,
      options: <String>[
        'فوراً',
        'خلال أسبوع',
        'خلال شهر',
        'خلال ٣ أشهر',
        'غير محدد',
      ]),
  SpecField(
      key: 'durationExpectation',
      label: 'المدة المتوقعة',
      kind: SpecKind.choice,
      options: <String>[
        'أيام',
        'أسبوعان',
        'شهر',
        '٣ أشهر',
        '٦ أشهر',
        'أكثر من سنة',
        'حسب رأي المقاول',
      ]),
  SpecField(
      key: 'hardDeadline',
      label: 'موعد نهائي ملزم (إن وجد)',
      kind: SpecKind.text),
  SpecField(
      key: 'siteVisitWelcome',
      label: 'أرحّب بزيارة الموقع قبل التسعير',
      kind: SpecKind.boolean),
];

/// The contract, when somebody is executing work on site.
const List<SpecField> kExecutionFields = <SpecField>[
  SpecField(
      key: 'materialsBy',
      label: 'توريد المواد',
      kind: SpecKind.choice,
      required: true,
      options: <String>[
        'على المقاول بالكامل',
        'على المالك بالكامل',
        'مشترك',
      ]),
  SpecField(
      key: 'materialGrade',
      label: 'مستوى المواد المطلوب',
      kind: SpecKind.choice,
      options: <String>[
        'اقتصادي',
        'متوسط',
        'ممتاز',
        'حسب توصية المقاول',
      ]),
  SpecField(
      key: 'permitStatus',
      label: 'التصاريح',
      kind: SpecKind.choice,
      options: <String>[
        'صادرة',
        'قيد الإصدار',
        'مطلوبة من المقاول',
        'غير مطلوبة',
      ]),
  SpecField(
      key: 'debrisRemoval',
      label: 'إزالة المخلفات على المقاول',
      kind: SpecKind.boolean),
  SpecField(
      key: 'warrantyExpected',
      label: 'الضمان المطلوب',
      kind: SpecKind.choice,
      options: <String>['بدون', '٦ أشهر', 'سنة', 'سنتان', '٥ سنوات']),
  SpecField(
      key: 'paymentPreference',
      label: 'طريقة الدفع المفضلة',
      kind: SpecKind.choice,
      options: <String>[
        'دفعات حسب المراحل',
        '٥٠٪ مقدم',
        'عند الإنجاز',
        'حسب الاتفاق',
      ]),
  SpecField(
      key: 'contractorRequirements',
      label: 'متطلبات المقاول',
      kind: SpecKind.multiChoice,
      options: <String>[
        'سجل تجاري',
        'تأمينات اجتماعية',
        'شهادة سعودة',
        'تأمين ضد الأخطار',
        'لا يوجد',
      ]),
];

/// The contract, when nothing is being installed — materials only.
const List<SpecField> kSupplyScopeFields = <SpecField>[
  SpecField(
      key: 'deliveryToSite',
      label: 'مطلوب التوصيل للموقع',
      kind: SpecKind.boolean,
      required: true),
  SpecField(
      key: 'offloadingBy',
      label: 'التنزيل والتفريغ على',
      kind: SpecKind.choice,
      options: <String>['المورّد', 'المالك']),
  SpecField(
      key: 'quantitiesKnown',
      label: 'الكميات',
      kind: SpecKind.choice,
      required: true,
      options: <String>[
        'محددة بجدول كميات',
        'تقديرية',
        'يحددها المورّد بعد المعاينة',
      ]),
];

/// The contract, when the deliverable is paper and judgement rather than work.
const List<SpecField> kProfessionalFields = <SpecField>[
  SpecField(
      key: 'deliverables',
      label: 'المطلوب تسليمه',
      kind: SpecKind.multiChoice,
      required: true,
      options: <String>[
        'مخطط معماري',
        'مخطط إنشائي',
        'مخطط كهرباء وسباكة',
        'تصميم داخلي',
        'إظهار ثلاثي الأبعاد',
        'جدول كميات',
        'تقرير فني',
        'إشراف دوري',
      ]),
  SpecField(
      key: 'authorityApproval',
      label: 'مطلوب اعتماد من الأمانة أو البلدية',
      kind: SpecKind.boolean),
  SpecField(
      key: 'visitsPerMonth',
      label: 'عدد الزيارات الشهرية المطلوبة',
      kind: SpecKind.integer,
      min: 0,
      max: 60),
];

// -------------------------------------------------- per-type questions

// Shared singletons first, so a question asked by two types is one declaration
// and cannot drift into two spellings of the same key.

const SpecField _landArea = SpecField(
    key: 'landArea', label: 'مساحة الأرض', kind: SpecKind.decimal,
    unit: 'م²', min: 0, max: 1000000);
const SpecField _structureSystem = SpecField(
    key: 'structureSystem', label: 'نظام الإنشاء', kind: SpecKind.choice,
    options: <String>[
      'خرسانة مسلحة',
      'هيكل حديد',
      'بلوك حامل',
      'سابق الصب',
    ]);
const SpecField _basement = SpecField(
    key: 'basement', label: 'يوجد قبو', kind: SpecKind.boolean);
const SpecField _soilReport = SpecField(
    key: 'soilReportAvailable', label: 'يوجد تقرير فحص تربة',
    kind: SpecKind.boolean);
const SpecField _roomsCount = SpecField(
    key: 'roomsCount', label: 'عدد الغرف', kind: SpecKind.integer,
    min: 0, max: 200);
const SpecField _bathroomCount = SpecField(
    key: 'bathroomCount', label: 'عدد دورات المياه', kind: SpecKind.integer,
    min: 0, max: 100);
const SpecField _heightM = SpecField(
    key: 'heightM', label: 'الارتفاع', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 200);
const SpecField _scaffoldNeeded = SpecField(
    key: 'scaffoldNeeded', label: 'يحتاج سقالات', kind: SpecKind.boolean);
const SpecField _finishLevel = SpecField(
    key: 'finishLevel', label: 'مستوى التشطيب', kind: SpecKind.choice,
    options: <String>['اقتصادي', 'عادي', 'فاخر', 'فندقي']);

/// The building's form and use (B6 D1: `structure` and `turnkey`; `designSupervision` in D3). Optional on these
/// types: each already asks `propertyKind`, which this refines but does not replace.
const SpecField _buildingSubType = SpecField(
    key: 'buildingSubType', label: 'نوع المبنى', kind: SpecKind.choice,
    options: <String>[
      'فيلا أو قصر مستقل',
      'دوبلكس أو تاون هاوس',
      'عمارة شقق سكنية',
      'عمارة سكنية تجارية',
      'استراحة أو شاليه أو مزرعة',
      'مبنى تجاري أو مكاتب',
      'مصنع أو مستودع أو ورشة',
      'مجمع سكني (كمباوند)',
      'مدرسة أو حضانة أو معهد',
      'مستوصف أو مستشفى',
      'فندق أو شقق مخدومة',
      'قاعة أو مطعم أو منشأة ترفيهية',
    ]);

// --- build family ---------------------------------------------------

const List<SpecField> _structureFields = <SpecField>[
  _buildingSubType,
  _landArea,
  _structureSystem,
  _basement,
  _soilReport,
  SpecField(
      key: 'slabsCount', label: 'عدد الأسقف', kind: SpecKind.integer,
      min: 0, max: 60),
  SpecField(
      key: 'roofType', label: 'نوع السقف', kind: SpecKind.choice,
      options: <String>['مصمت', 'هوردي', 'مفرغ', 'حديد ومظلة']),
];

const List<SpecField> _turnkeyFields = <SpecField>[
  _buildingSubType,
  _landArea,
  _structureSystem,
  _basement,
  _finishLevel,
  SpecField(
      key: 'unitsCount', label: 'عدد الوحدات', kind: SpecKind.integer,
      min: 0, max: 500),
  SpecField(
      key: 'annexes', label: 'ملحقات مطلوبة', kind: SpecKind.multiChoice,
      options: <String>[
        'ملحق خارجي',
        'مسبح',
        'مصعد',
        'سور خارجي',
        'مظلة سيارات',
        'غرفة حارس',
        'لا يوجد',
      ]),
];

const List<SpecField> _extensionFields = <SpecField>[
  SpecField(
      key: 'extensionSubType', label: 'الغرض من الإضافة', kind: SpecKind.choice,
      options: <String>[
        'مجلس رجال',
        'غرفة نوم أو جناح',
        'مطبخ إضافي أو خارجي',
        'صالة أو غرفة معيشة',
        'شقق للتأجير (دور استثماري)',
        'غرفة سائق أو خادمة',
        'محل أو مكتب',
        'مخزن أو غرفة خدمات',
        'مصلى',
        'مصعد أو درج',
      ]),
  _structureSystem,
  SpecField(
      key: 'extensionKind', label: 'نوع التوسعة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'دور إضافي',
        'ملحق أرضي',
        'ملحق سطح',
        'توسعة غرفة',
        'مظلة أو سور',
      ]),
  SpecField(
      key: 'existingStructureChecked',
      label: 'تم فحص قدرة المبنى القائم على التحميل',
      kind: SpecKind.boolean),
  _basement,
];

const List<SpecField> _siteworkFields = <SpecField>[
  _landArea,
  SpecField(
      key: 'siteworkKind', label: 'نوع العمل', kind: SpecKind.multiChoice,
      required: true,
      options: <String>[
        'حفر',
        'ردم',
        'تسوية',
        'أساسات',
        'هدم مبنى قائم',
        'إزالة مخلفات',
        'رصف',
        // B6 D1: appended, never inserted (an option is stored verbatim)
        'دك وتحسين التربة',
        'تنظيف وتجريف الأرض',
        'فحص تربة وحفر اختباري',
        'تدعيم جوانب الحفر (شورنج)',
        'حفر خنادق للخدمات',
        'كسر ونسف الصخور',
        'نزح المياه الجوفية',
        'خوازيق وأساسات عميقة',
      ]),
  SpecField(
      key: 'excavationDepthM', label: 'عمق الحفر التقريبي',
      kind: SpecKind.decimal, unit: 'م', min: 0, max: 100),
  _soilReport,
  SpecField(
      key: 'rockExpected', label: 'يتوقع وجود صخور', kind: SpecKind.boolean),
];

const List<SpecField> _steelStructureFields = <SpecField>[
  SpecField(
      key: 'steelStructureSubType', label: 'نوع المنشأة', kind: SpecKind.choice,
      options: <String>[
        'مظلة سيارات',
        'هنجر أو مستودع',
        'مظلة جلسات أو حوش',
        'ساتر معدني (سطح أو مكيفات)',
        'مظلة ساحة أو ممشى',
        'غرف جاهزة (ساندوتش بانل)',
        'كرفان أو كابينة جاهزة',
        'خيمة أو بيت شعر',
        'ميزانين حديد',
        'مظلة محطة وقود',
        'برج أو سارية (اتصالات)',
        'سلالم وممرات حديد',
      ]),
  SpecField(
      key: 'spanM', label: 'البحر (المسافة بين الأعمدة)',
      kind: SpecKind.decimal, unit: 'م', min: 0, max: 200),
  _heightM,
  SpecField(
      key: 'coverageType', label: 'نوع التغطية', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'ساندوتش بانل',
        'صاج',
        'قماش (PVC)',
        'بولي كربونيت',
        'خرسانة',
      ]),
  SpecField(
      key: 'foundationsIncluded', label: 'الأساسات ضمن العمل',
      kind: SpecKind.boolean),
];

// --- improve family -------------------------------------------------

const List<SpecField> _finishingFields = <SpecField>[
  SpecField(
      key: 'finishingSubType', label: 'نشاط المكان', kind: SpecKind.choice,
      options: <String>[
        'سكني (شقة أو فيلا)',
        'مكتب أو مقر إداري',
        'محل أو معرض',
        'مطعم أو كافيه',
        'عيادة أو مركز طبي',
        'صالون أو سبا',
        'فندق أو شقق مخدومة',
        'مدرسة أو حضانة أو معهد',
        'قاعة مناسبات أو استراحة',
        'نادٍ أو صالة رياضية',
        'مسجد أو مصلى',
        'ورشة أو مستودع أو مصنع',
      ]),
  _finishLevel,
  _roomsCount,
  _bathroomCount,
  SpecField(
      key: 'finishingWorks', label: 'الأعمال المطلوبة',
      kind: SpecKind.multiChoice, required: true,
      options: <String>[
        'لياسة ومحارة',
        'دهانات',
        'بلاط وأرضيات',
        'جبس بورد',
        'أبواب',
        'نوافذ وألمنيوم',
        'كهرباء',
        'سباكة',
        'تكييف',
        'ورق جدران',
      ]),
  SpecField(
      key: 'currentState', label: 'الحالة الحالية', kind: SpecKind.choice,
      options: <String>['عظم', 'تشطيب قديم', 'مشطب جزئياً']),
];

const List<SpecField> _renovationFields = <SpecField>[
  SpecField(
      key: 'renovationSubType', label: 'نوع الترميم', kind: SpecKind.choice,
      options: <String>[
        'تجديد شامل (منزل أو شقة)',
        'تجديد جزئي (غرف محددة)',
        'إصلاح أضرار (حريق أو سيول)',
        'ترميم بيت قديم (شعبي)',
        'معالجة ملاحظات الاستلام',
        'تجهيز للبيع أو التأجير',
        'تغيير نشاط المبنى',
        'تهيئة لذوي الإعاقة',
        'ترميم مبنى تراثي أو تاريخي',
      ]),
  _roomsCount,
  _bathroomCount,
  SpecField(
      key: 'renovationScope', label: 'نطاق الترميم',
      kind: SpecKind.multiChoice, required: true,
      options: <String>[
        'ترميم إنشائي',
        'معالجة تشققات',
        'معالجة رطوبة وتسربات',
        'إعادة تشطيب',
        'تغيير سباكة',
        'تغيير كهرباء',
        'واجهة خارجية',
      ]),
  SpecField(
      key: 'buildingAge', label: 'عمر المبنى', kind: SpecKind.integer,
      unit: 'سنة', min: 0, max: 200),
  SpecField(
      key: 'structuralReport', label: 'يوجد تقرير فني سابق',
      kind: SpecKind.boolean),
];

const List<SpecField> _bathroomFields = <SpecField>[
  SpecField(
      key: 'bathroomSubType', label: 'نوع الحمام', kind: SpecKind.choice,
      options: <String>[
        'حمام رئيسي (ماستر)',
        'حمام مجلس أو ضيوف',
        'حمام عائلي مشترك',
        'حمام خادمة أو سائق',
        'دورات مياه محل أو مكتب',
        'دورات مياه ووضوء عامة',
        'حمام لذوي الإعاقة',
        'حمام مغربي أو سبا',
      ]),
  SpecField(
      key: 'bathroomCount', label: 'عدد دورات المياه', kind: SpecKind.integer,
      required: true, min: 1, max: 100),
  SpecField(
      key: 'stripToSlab', label: 'تكسير حتى الميدة', kind: SpecKind.boolean),
  SpecField(
      key: 'replumb', label: 'تغيير السباكة بالكامل', kind: SpecKind.boolean),
  SpecField(
      key: 'waterproofingRequired', label: 'مطلوب عزل مائي',
      kind: SpecKind.boolean),
  SpecField(
      key: 'fixturesBy', label: 'الأطقم والخلاطات على', kind: SpecKind.choice,
      options: <String>['المقاول', 'المالك']),
  SpecField(
      key: 'showerType', label: 'نوع الحمام', kind: SpecKind.choice,
      options: <String>['دش', 'بانيو', 'الاثنان']),
];

const List<SpecField> _kitchenClosetFields = <SpecField>[
  SpecField(
      key: 'kitchenClosetSubType', label: 'نوع الوحدة بالتفصيل', kind: SpecKind.choice,
      options: <String>[
        'مطبخ رئيسي',
        'خزانة غرفة نوم (دولاب)',
        'مطبخ تحضير',
        'غرفة ملابس (دريسنج روم)',
        'مطبخ مفتوح (أمريكي)',
        'وحدة حمام (فانتي)',
        'وحدة تلفزيون أو مكتبة',
        'مطبخ خارجي (شواء)',
        'خزائن مدخل وأحذية',
        'مطبخ تجاري (مطعم أو كافيه)',
        'كاونتر ورفوف محلات',
      ]),
  SpecField(
      key: 'unitKind', label: 'المطلوب', kind: SpecKind.choice, required: true,
      options: <String>['مطبخ', 'خزانة ملابس', 'الاثنان', 'وحدات أخرى']),
  SpecField(
      key: 'runLengthM', label: 'الطول الإجمالي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 200),
  SpecField(
      key: 'bodyMaterial', label: 'مادة الهيكل', kind: SpecKind.choice,
      options: <String>[
        'خشب MDF',
        'خشب طبيعي',
        'ألمنيوم',
        'أكريليك',
        'بولي لاك',
        'استانلس',
      ]),
  SpecField(
      key: 'counterMaterial', label: 'مادة السطح', kind: SpecKind.choice,
      options: <String>['كوريان', 'جرانيت', 'رخام', 'كوارتز', 'خشب', 'لا يوجد']),
  SpecField(
      key: 'appliancesIncluded', label: 'أجهزة ضمن العرض',
      kind: SpecKind.multiChoice,
      options: <String>['فرن', 'شفاط', 'مسطح', 'غسالة صحون', 'ثلاجة', 'لا يوجد']),
];

const List<SpecField> _facadeFields = <SpecField>[
  SpecField(
      key: 'facadeSubType', label: 'نوع عمل الواجهة', kind: SpecKind.choice,
      options: <String>[
        'تكسية واجهة مبنى جديد',
        'تجديد واجهة قائمة',
        'واجهة محل أو معرض (مع لوحة)',
        'واجهة زجاجية (كيرتن وول)',
        'ترميم وتنظيف الواجهة',
        'تكسية سور ومدخل',
        'إضاءة الواجهات',
      ]),
  SpecField(
      key: 'facadeAreaM2', label: 'مساحة الواجهة', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100000),
  SpecField(
      key: 'facadeMaterial', label: 'مادة الواجهة',
      kind: SpecKind.multiChoice, required: true,
      options: <String>[
        'كلادينج',
        'حجر طبيعي',
        'حجر صناعي',
        'زجاج سيكوريت',
        'ألمنيوم',
        'GRC',
        'دهان خارجي',
      ]),
  _heightM,
  _scaffoldNeeded,
];

const List<SpecField> _landscapeFields = <SpecField>[
  SpecField(
      key: 'landscapeSubType', label: 'نوع المشروع', kind: SpecKind.choice,
      options: <String>[
        'حديقة منزل (فيلا)',
        'حديقة استراحة أو مزرعة',
        'مسبح خرساني',
        'مسبح جاهز (فايبر)',
        'جلسة خارجية وفناء',
        'تنسيق مدخل وواجهة خارجية',
        'حديقة سطح (روف جاردن)',
        'حديقة داخلية أو فناء',
        'نوافير وبرك زينة',
        'حدائق مجمع أو فندق أو مدرسة',
        'ممشى وحدائق عامة',
      ]),
  SpecField(
      key: 'gardenAreaM2', label: 'مساحة الحديقة', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100000),
  SpecField(
      key: 'landscapeElements', label: 'العناصر المطلوبة',
      kind: SpecKind.multiChoice, required: true,
      options: <String>[
        'عشب طبيعي',
        'عشب صناعي',
        'شلال',
        'مسبح',
        'جلسة خارجية',
        'إنارة',
        'نظام ري',
        'مظلة',
        'أشجار ونباتات',
      ]),
  SpecField(
      key: 'poolSize', label: 'مقاس المسبح (إن وجد)', kind: SpecKind.text),
  SpecField(
      key: 'soilPrepNeeded', label: 'يحتاج تجهيز تربة',
      kind: SpecKind.boolean),
];

// --- service family -------------------------------------------------

const List<SpecField> _systemsFields = <SpecField>[
  SpecField(
      key: 'systemKind', label: 'نوع النظام', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'طاقة شمسية',
        'كاميرات مراقبة',
        'إنذار وإطفاء حريق',
        'مصعد',
        'أبواب أوتوماتيكية',
        'شبكة بيانات',
        'أنظمة صوت',
        'تكييف مركزي',
        // B6 D3 (owner, 11 Nov): the proposal's 4.12, APPENDED: an answer is stored verbatim, so nothing old moves.
        'تمديدات كهرباء وإنارة',
        'تركيب مكيفات سبليت',
        'تمديدات سباكة (مياه وصرف)',
        'لوحات توزيع وتأريض',
        'مولد كهرباء احتياطي',
        'منزل ذكي وتحكم آلي',
        'بصمة ودخول وانتركم',
        'تمديد غاز',
        'غرف تبريد وتجميد',
        'تهوية وشفط (مطابخ ومواقف)',
        'شاحن سيارات كهربائية',
      ]),
  SpecField(
      key: 'pointsCount', label: 'عدد النقاط أو الوحدات',
      kind: SpecKind.integer, min: 0, max: 5000),
  SpecField(
      key: 'loadKw', label: 'الحمل التقريبي', kind: SpecKind.decimal,
      unit: 'كيلوواط', min: 0, max: 10000),
  SpecField(
      key: 'existingSystem', label: 'يوجد نظام قائم يحتاج ربط',
      kind: SpecKind.boolean),
  SpecField(
      key: 'amcWanted', label: 'مطلوب عقد صيانة بعد التركيب',
      kind: SpecKind.boolean),
];

const List<SpecField> _maintenanceFields = <SpecField>[
  SpecField(
      key: 'faultKind', label: 'نوع العطل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'سباكة',
        'كهرباء',
        'تكييف',
        'تسربات مياه',
        'مجاري',
        'أبواب ونوافذ',
        'دهانات',
        'أخرى',
        // B6 D3 (owner, 11 Nov): the proposal's 4.13, APPENDED after the old literal «أخرى». That literal is never drawn (the
        // form skips an option equal to kOtherOption and adds its own «أخرى» chip, spec_field_input.dart), so the new rows show
        // before the form's «أخرى» all the same, and an old answer «أخرى» still matches an option.
        'صيانة عامة متنوعة',
        'بلاط وأرضيات',
        'جبس وأسقف معلقة',
        'نجارة وأقفال',
        'ترميمات بسيطة (جدران وتشققات)',
        'مضخات وخزانات مياه',
        'مسبح ومضخاته',
        'شبكة ري وحديقة',
      ]),
  SpecField(
      key: 'faultUrgency', label: 'مدى الاستعجال', kind: SpecKind.choice,
      options: <String>[
        'طارئ - يوقف الاستخدام',
        'مزعج لكن يمكن الانتظار',
        'صيانة وقائية',
      ]),
  SpecField(
      key: 'previouslyAttempted', label: 'سبق محاولة إصلاحه',
      kind: SpecKind.boolean),
  SpecField(
      key: 'unitsAffected', label: 'عدد الوحدات المتأثرة',
      kind: SpecKind.integer, min: 0, max: 1000),
];

const List<SpecField> _movingFields = <SpecField>[
  // B6 D3 (owner, 11 Nov): the proposal's 4.14, asked first; optional, as on every existing type (rule 8).
  SpecField(
      key: 'movingSubType', label: 'نوع النقل', kind: SpecKind.choice,
      options: <String>[
        'نقل منزل داخل المدينة',
        'نقل منزل بين المدن',
        'نقل شقة صغيرة أو غرفة',
        'نقل قطع أثاث فقط',
        'نقل مكتب أو شركة',
        'نقل محل أو معرض',
        'نقل أجهزة ومعدات ثقيلة',
        'نقل إلى خارج المملكة',
      ]),
  SpecField(key: 'fromCity', label: 'النقل من', kind: SpecKind.text),
  SpecField(key: 'toCity', label: 'النقل إلى', kind: SpecKind.text),
  SpecField(
      key: 'roomsCount', label: 'عدد الغرف', kind: SpecKind.integer,
      required: true, min: 0, max: 200),
  SpecField(
      key: 'elevatorAtDestination', label: 'يوجد مصعد في الوجهة',
      kind: SpecKind.boolean),
  SpecField(
      key: 'applianceDisassembly', label: 'مطلوب فك وتركيب الأجهزة',
      kind: SpecKind.boolean),
  SpecField(
      key: 'needPacking', label: 'مطلوب تغليف', kind: SpecKind.boolean),
  SpecField(
      key: 'needStorage', label: 'مطلوب تخزين مؤقت', kind: SpecKind.boolean),
  SpecField(
      key: 'fragileItems', label: 'قطع تحتاج عناية',
      kind: SpecKind.multiChoice,
      options: <String>[
        'زجاج ومرايا',
        'بيانو',
        'خزنة',
        'تحف وأنتيك',
        'أجهزة كبيرة',
        'لا يوجد',
      ]),
];

const List<SpecField> _designSupervisionFields = <SpecField>[
  // B6 D3 (owner, 11 Nov): the proposal's 4.15, the building list D1 gave بناء عظم and تسليم مفتاح, asked first and optional.
  // The free text `buildingType` below stays: old projects answered it, and removing a question is its own decision.
  _buildingSubType,
  _landArea,
  SpecField(
      key: 'designStage', label: 'المرحلة الحالية', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'فكرة مبدئية',
        'مخطط أرض جاهز',
        'مخططات تحتاج تعديل',
        'تنفيذ جارٍ',
      ]),
  SpecField(
      key: 'buildingType', label: 'نوع المبنى المطلوب تصميمه',
      kind: SpecKind.text),
];

const List<SpecField> _externalWorksFields = <SpecField>[
  SpecField(
      key: 'externalWorksSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'سور بلك أو خرسانة',
        'سور حديد وشبك',
        'بوابات مداخل',
        'رصف إنترلوك',
        'سفلتة مداخل وساحات',
        'جدران استنادية',
      ]),
];

const List<SpecField> _sportsFacilitiesFields = <SpecField>[
  SpecField(
      key: 'sportsFacilitiesSubType', label: 'نوع الملعب أو المنشأة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'ملعب بادل',
        'ملعب كرة قدم (عشب صناعي)',
        'ملعب كرة سلة أو طائرة أو تنس',
        'صالة رياضية مغطاة',
        'مضمار جري وأرضيات رياضية',
        'ملعب ألعاب أطفال',
        'مسبح عام أو رياضي',
        'ميدان رماية',
      ]),
];

const List<SpecField> _agriWorksFields = <SpecField>[
  SpecField(
      key: 'agriWorksSubType', label: 'نوع المشروع', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'بيوت محمية',
        'عنبر دواجن',
        'حظيرة أغنام أو أبقار أو إبل',
        'ري زراعي (محوري أو تنقيط)',
        'مصنع أو مبرد تمور',
        'مزرعة أسماك وأحواض',
        'مشتل أو منحل',
      ]),
];

const List<SpecField> _waterproofingFields = <SpecField>[
  SpecField(
      key: 'waterproofingSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'عزل مائي للسطح',
        'عزل حراري للسطح',
        'عزل خزان مياه',
        'عزل القبو والأساسات',
        'عزل حمامات ومطابخ',
        'معالجة رطوبة الجدران',
        'تغطية سطح (قرميد أو ألواح)',
        'عزل صوتي',
      ]),
];

const List<SpecField> _openingsFields = <SpecField>[
  SpecField(
      key: 'openingsSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'نوافذ ألمنيوم',
        'نوافذ UPVC',
        'أبواب داخلية',
        'أبواب مداخل وأمان',
        'زجاج سيكوريت وقواطع',
        'شتر ورول',
        'حمايات وناموسيات',
        'سقف زجاجي (سكاي لايت)',
      ]),
];

const List<SpecField> _materialsSupplyFields = <SpecField>[
  SpecField(
      key: 'materialsSupplySubType', label: 'نوع المواد', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'خرسانة جاهزة وإسمنت',
        'حديد تسليح وصلب',
        'بلك وطوب',
        'رمل وسن وردم',
        'بلاط وسيراميك ورخام وحجر',
        'عزل ودهانات ومواد كيميائية',
        'مواسير وأدوات صحية وكهرباء',
        'أخشاب وجبس وألواح',
      ]),
];

const List<SpecField> _equipmentRentalFields = <SpecField>[
  SpecField(
      key: 'equipmentRentalSubType', label: 'نوع المعدة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'حفار أو شيول أو بوبكات',
        'رافعة أو ونش',
        'قلاب (رمل ومخلفات)',
        'وايت مياه (صهريج)',
        'سطحة أو شاحنة نقل',
        'مدحلة أو ممهد (جريدر)',
        'سقالات ومنصات رفع',
        'كرفانات وحاويات للإيجار',
      ]),
];

const List<SpecField> _cleaningPestFields = <SpecField>[
  SpecField(
      key: 'cleaningPestSubType', label: 'نوع الخدمة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تنظيف وتعقيم خزانات المياه',
        'مكافحة حشرات وقوارض',
        'شفط بيارات وتسليك مجاري',
        'تنظيف بعد البناء',
        'تنظيف واجهات وزجاج',
        'تنظيف مسابح ومعالجة مياهها',
        'تنظيف مكيفات ومجاري الهواء',
        'صيانة وتقليم الحدائق',
      ]),
];

const List<SpecField> _roadsFields = <SpecField>[
  SpecField(
      key: 'roadsSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'طرق داخلية وأسفلت',
        'أرصفة وجزر وبردورات',
        'ساحات مواقف سيارات',
        'طرق ترابية وزراعية',
        'علامات وإشارات وحواجز',
        'عبّارات وجسور صغيرة',
        'أنفاق',
        'سكك حديد ومدارج',
      ]),
];

const List<SpecField> _utilitiesFields = <SpecField>[
  SpecField(
      key: 'utilitiesSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'شبكة مياه وخطوط رئيسية',
        'شبكة صرف صحي ومناهل',
        'تصريف أمطار وسيول',
        'شبكة كهرباء جهد منخفض ومتوسط',
        'غرفة أو محطة محولات',
        'إنارة طرق وساحات',
        'شبكة اتصالات وألياف ضوئية',
        'شبكة غاز',
      ]),
];

const List<SpecField> _waterWorksFields = <SpecField>[
  SpecField(
      key: 'waterWorksSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'حفر بئر مياه',
        'تعميق أو تنظيف بئر',
        'ردم بئر',
        'مضخات ورفع مياه',
        'خزان مياه أرضي أو علوي',
        'بيارة صرف (خزان صرف)',
        'محطة تحلية أو معالجة مياه',
        'سد أو حاجز مياه صغير',
      ]),
];

const List<SpecField> _marineFields = <SpecField>[
  SpecField(
      key: 'marineSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'رصيف بحري ومرسى',
        'مرسى قوارب (مارينا)',
        'كاسر أمواج وجدار بحري',
        'تكريك وردم بحري',
        'مأخذ ومخرج مياه البحر',
        'أعمال تحت الماء (غوص)',
      ]),
];

const List<SpecField> _industrialWorksFields = <SpecField>[
  SpecField(
      key: 'industrialWorksSubType', label: 'نوع العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب خطوط إنتاج وماكينات',
        'خزانات تخزين (حديد أو خرسانة)',
        'خطوط أنابيب صناعية',
        'سيور ومناولة ورافعات',
        'أفران ومداخن صناعية',
        'معالجة انبعاثات ونفايات',
        'منشآت نفط وغاز وبتروكيماويات',
        'محطة توليد كهرباء',
      ]),
];

/// What the last type of every family asks, and the only thing it asks of its own: a line saying what the
/// work is.
///
/// The owner, 10 Nov 2026: "add other with every select". Every choice question ends with «أخرى» (see
/// [kOtherOption]), but the type step is not a question: its chips are [ProjectTypeSpec]s, so «أخرى» reaches
/// it as a type of its own, the last of its family: `otherBuild`, `otherImprove`, `otherService` and `otherCivil`.
/// A family added later ends with one too, and `project_schema_test.dart` fails until it does. What the customer writes
/// is stored as typed, with no «أخرى: » in front: the type key already says that this is the catch-all.
/// Required, because a project that names neither a type nor a line cannot be priced by anyone.
const List<SpecField> _otherTypeFields = <SpecField>[
  SpecField(
      key: 'projectTypeOther', label: 'نوع المشروع', kind: SpecKind.text,
      required: true),
];

// ----------------------------------------------------------- the types

/// One kind of project, and the questions only it asks.
class ProjectTypeSpec {
  const ProjectTypeSpec({
    required this.key,
    required this.label,
    required this.family,
    required this.fields,
    required this.trades,
    this.scopes = ProjectScope.values,
  });

  /// The stored `projectType`. Latin, stable, never renamed.
  final String key;
  final String label;
  final ProjectFamily family;

  /// The questions only this type asks. Composed in front of the shared blocks
  /// by [fieldsFor], because they are what the customer came to answer.
  final List<SpecField> fields;

  /// The trade labels this type files itself under, seeding the picker.
  ///
  /// These are the routing key `onAskedServiceCreated` fans out on: it queries
  /// contractors by `services array-contains` and returns early when the list
  /// is empty, so a request with no trades is published to nobody. Seeding
  /// them from the type means the customer confirms a suggestion instead of
  /// guessing at a list of eighty.
  ///
  /// **Every entry must exist verbatim in `jobs`** (`lib/data.dart`), stored
  /// **trimmed** — that list has at least one entry with a leading space
  /// (`' نقل عفش'`) and every match in this codebase is by trimmed equality.
  /// `project_schema_test.dart` pins both halves; a typo here is a request that
  /// fans out to nobody and says nothing about it.
  final List<String> trades;

  /// Narrowed where the real world narrows it: nobody hires a designer to move
  /// furniture, and نقل عفش is never a supply-only order.
  final List<ProjectScope> scopes;
}

// Scope lists, declared once so a narrowing is one edit rather than one per type.

const List<ProjectScope> _executionOnly = <ProjectScope>[
  ProjectScope.supplyAndInstall,
  ProjectScope.labourOnly,
];

const List<ProjectScope> _executionOrSupply = <ProjectScope>[
  ProjectScope.supplyAndInstall,
  ProjectScope.labourOnly,
  ProjectScope.supplyOnly,
];

const List<ProjectScope> _professionalOnly = <ProjectScope>[
  ProjectScope.designOnly,
  ProjectScope.supervision,
];

const List<ProjectScope> _serviceScopes = <ProjectScope>[
  ProjectScope.supplyAndInstall,
  ProjectScope.labourOnly,
  ProjectScope.maintenanceContract,
];

const List<ProjectScope> _labourOnlyScope = <ProjectScope>[
  ProjectScope.labourOnly,
];

const List<ProjectScope> _supplyOnlyScope = <ProjectScope>[
  ProjectScope.supplyOnly,
];

/// Every kind of project this platform knows, keyed by its stored value.
///
/// A new type is justified only when it asks different questions. Otherwise it
/// is an option on an existing type's `*Kind` field — which is why there is one
/// `sitework` with a seven-way kind rather than seven digging types.
const Map<String, ProjectTypeSpec> kProjectTypes = <String, ProjectTypeSpec>{
  'structure': ProjectTypeSpec(
    key: 'structure',
    label: 'بناء عظم',
    family: ProjectFamily.build,
    fields: _structureFields,
    trades: <String>[
      'مقاول عام',
      'عظم بالمواد',
      'نجار مسلح',
      'حداد مسلح',
      'صب خرسانة و مضخات',
    ],
    scopes: _executionOnly,
  ),
  'turnkey': ProjectTypeSpec(
    key: 'turnkey',
    label: 'مبنى تسليم مفتاح',
    family: ProjectFamily.build,
    fields: _turnkeyFields,
    trades: <String>['تسليم مفتاح', 'مقاول عام'],
    scopes: _executionOnly,
  ),
  'extension': ProjectTypeSpec(
    key: 'extension',
    label: 'توسعة أو ملحق أو دور إضافي',
    family: ProjectFamily.build,
    fields: _extensionFields,
    trades: <String>['مقاول عام', 'بناء'],
    scopes: _executionOnly,
  ),
  'sitework': ProjectTypeSpec(
    key: 'sitework',
    label: 'حفر وأساسات وأعمال موقع',
    family: ProjectFamily.build,
    fields: _siteworkFields,
    trades: <String>[
      'حفر و أساسات',
      'هدم و إزالة',
      'أسفلت و رصف',
      'نقل مخلفات بناء',
      'فحص تربة و مختبرات',
    ],
    scopes: _executionOnly,
  ),
  'steelStructure': ProjectTypeSpec(
    key: 'steelStructure',
    label: 'هناجر ومظلات وسواتر',
    family: ProjectFamily.build,
    fields: _steelStructureFields,
    trades: <String>[
      'هناجر و مستودعات',
      'مظلات و سواتر',
      'ساندوتش بانل',
      'حدادة',
      'بيوت شعر و خيام',
    ],
    scopes: _executionOrSupply,
  ),
  'externalWorks': ProjectTypeSpec(
    key: 'externalWorks',
    label: 'أسوار وأعمال خارجية',
    family: ProjectFamily.build,
    fields: _externalWorksFields,
    trades: <String>['بناء', 'حدادة', 'حديد مشغول و ستانلس', 'أسفلت و رصف', 'مقاول عام'],
    scopes: _executionOnly,
  ),
  'sportsFacilities': ProjectTypeSpec(
    key: 'sportsFacilities',
    label: 'ملاعب ومنشآت رياضية',
    family: ProjectFamily.build,
    fields: _sportsFacilitiesFields,
    trades: <String>['ملاعب رياضية', 'تنسيق حدائق و عشب صناعي', 'مظلات و سواتر', 'إيبوكسي و أرضيات', 'مقاول عام'],
    scopes: _executionOnly,
  ),
  'agriWorks': ProjectTypeSpec(
    key: 'agriWorks',
    label: 'مشاريع زراعية وحيوانية',
    family: ProjectFamily.build,
    fields: _agriWorksFields,
    trades: <String>['هناجر و مستودعات', 'ساندوتش بانل', 'شبكات ري', 'طاقة شمسية', 'مقاول عام'],
    scopes: _executionOnly,
  ),

  // The last of each family is its catch-all, never a type in the middle: a type added to a family goes
  // BEFORE it, so «أخرى» stays the last chip. `project_schema_test.dart` pins which key ends each family.
  'otherBuild': ProjectTypeSpec(
    key: 'otherBuild',
    label: 'أعمال بناء أخرى',
    family: ProjectFamily.build,
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),
  'finishing': ProjectTypeSpec(
    key: 'finishing',
    label: 'تشطيب داخلي',
    family: ProjectFamily.improve,
    fields: _finishingFields,
    trades: <String>['تشطيب', 'مليس', 'دهان', 'مبلط', 'معلم جبس'],
    scopes: _executionOnly,
  ),
  'renovation': ProjectTypeSpec(
    key: 'renovation',
    label: 'ترميم وتجديد',
    family: ProjectFamily.improve,
    fields: _renovationFields,
    trades: <String>['ترميمات عامة', 'تشطيب', 'عزل مائي و حراري'],
    scopes: _executionOnly,
  ),
  'bathroom': ProjectTypeSpec(
    key: 'bathroom',
    label: 'تجديد حمامات',
    family: ProjectFamily.improve,
    fields: _bathroomFields,
    trades: <String>['سباك', 'مبلط', 'عزل مائي و حراري'],
    scopes: _executionOnly,
  ),
  'kitchenCloset': ProjectTypeSpec(
    key: 'kitchenCloset',
    label: 'مطابخ وخزائن',
    family: ProjectFamily.improve,
    fields: _kitchenClosetFields,
    trades: <String>['مطابخ', 'خزائن و غرف ملابس', 'نجار موبليا'],
    scopes: _executionOrSupply,
  ),
  'facade': ProjectTypeSpec(
    key: 'facade',
    label: 'واجهات وكلادينج',
    family: ProjectFamily.improve,
    fields: _facadeFields,
    trades: <String>[
      'كلادينج و واجهات',
      'ألمينيوم',
      'أعمال زجاج و سيكوريت',
      'معلم حجر و رخام',
      'كهربائي',
    ],
    scopes: _executionOnly,
  ),
  'landscape': ProjectTypeSpec(
    key: 'landscape',
    label: 'تنسيق حدائق ومسابح',
    family: ProjectFamily.improve,
    fields: _landscapeFields,
    trades: <String>[
      'تنسيق حدائق و عشب صناعي',
      'شبكات ري',
      'مسابح و نوافير',
    ],
    scopes: _executionOnly,
  ),
  'waterproofing': ProjectTypeSpec(
    key: 'waterproofing',
    label: 'عزل مائي وحراري وأسطح',
    family: ProjectFamily.improve,
    fields: _waterproofingFields,
    trades: <String>['عزل مائي و حراري', 'عزل خزانات', 'ترميمات عامة'],
    scopes: _executionOnly,
  ),
  'openings': ProjectTypeSpec(
    key: 'openings',
    label: 'أبواب ونوافذ وزجاج',
    family: ProjectFamily.improve,
    fields: _openingsFields,
    trades: <String>['ألمينيوم', 'نجار باب و شباك', 'أعمال زجاج و سيكوريت', 'أبواب أوتوماتيكية و رول', 'حدادة'],
    scopes: _executionOrSupply,
  ),

  'otherImprove': ProjectTypeSpec(
    key: 'otherImprove',
    label: 'تشطيب أو تطوير آخر',
    family: ProjectFamily.improve,
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),
  'systems': ProjectTypeSpec(
    key: 'systems',
    label: 'أنظمة وتمديدات',
    family: ProjectFamily.service,
    fields: _systemsFields,
    trades: <String>[
      'كهربائي',
      'طاقة شمسية',
      'كاميرات مراقبة و أنظمة أمنية',
      'أنظمة إنذار و إطفاء حريق',
      'مصاعد',
    ],
    scopes: _serviceScopes,
  ),
  'maintenance': ProjectTypeSpec(
    key: 'maintenance',
    label: 'صيانة وإصلاح',
    family: ProjectFamily.service,
    fields: _maintenanceFields,
    trades: <String>[
      'صيانة و تشغيل',
      'سباك',
      'كهربائي',
      'فني تكييف',
      'كشف تسربات المياه',
    ],
    scopes: _serviceScopes,
  ),
  'moving': ProjectTypeSpec(
    key: 'moving',
    label: 'نقل عفش',
    family: ProjectFamily.service,
    fields: _movingFields,
    trades: <String>['نقل عفش'],
    scopes: _labourOnlyScope,
  ),
  'designSupervision': ProjectTypeSpec(
    key: 'designSupervision',
    label: 'تصميم وإشراف هندسي',
    family: ProjectFamily.service,
    fields: _designSupervisionFields,
    trades: <String>[
      'مكاتب هندسية',
      'إشراف هندسي',
      'تصميم',
      'أعمال مساحة',
    ],
    scopes: _professionalOnly,
  ),
  'materialsSupply': ProjectTypeSpec(
    key: 'materialsSupply',
    label: 'توريد مواد بناء',
    family: ProjectFamily.service,
    fields: _materialsSupplyFields,
    trades: <String>['مورد مواد بناء', 'توريد خرسانة جاهزة', 'تصنيع و توريد'],
    scopes: _supplyOnlyScope,
  ),
  'equipmentRental': ProjectTypeSpec(
    key: 'equipmentRental',
    label: 'تأجير معدات مع سائق',
    family: ProjectFamily.service,
    fields: _equipmentRentalFields,
    trades: <String>['تأجير معدّات ثقيلة', 'سائق معدة', 'سقالات و شدات معدنية', 'نقل مخلفات بناء'],
    scopes: _labourOnlyScope,
  ),
  'cleaningPest': ProjectTypeSpec(
    key: 'cleaningPest',
    label: 'نظافة ومكافحة حشرات',
    family: ProjectFamily.service,
    fields: _cleaningPestFields,
    trades: <String>['مكافحة حشرات', 'صيانة و نظافة', 'تسليك مجاري', 'فني تكييف'],
    scopes: _serviceScopes,
  ),
  'otherService': ProjectTypeSpec(
    key: 'otherService',
    label: 'خدمة أو صيانة أخرى',
    family: ProjectFamily.service,
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),
  'roads': ProjectTypeSpec(
    key: 'roads',
    label: 'طرق وأسفلت وجسور',
    family: ProjectFamily.civil,
    fields: _roadsFields,
    trades: <String>['مقاول بنية تحتية', 'أسفلت و رصف', 'حفر و أساسات'],
    scopes: _executionOnly,
  ),
  'utilities': ProjectTypeSpec(
    key: 'utilities',
    label: 'شبكات مياه وصرف وكهرباء',
    family: ProjectFamily.civil,
    fields: _utilitiesFields,
    trades: <String>['مقاول بنية تحتية', 'سباك', 'كهربائي', 'حفر و أساسات', 'تمديد غاز'],
    scopes: _executionOnly,
  ),
  'waterWorks': ProjectTypeSpec(
    key: 'waterWorks',
    label: 'آبار وخزانات وبيارات',
    family: ProjectFamily.civil,
    fields: _waterWorksFields,
    trades: <String>['حفر آبار', 'حفر و أساسات', 'سباك', 'عزل خزانات', 'مقاول بنية تحتية'],
    scopes: _executionOnly,
  ),
  'marine': ProjectTypeSpec(
    key: 'marine',
    label: 'أعمال بحرية وساحلية',
    family: ProjectFamily.civil,
    fields: _marineFields,
    trades: <String>['أعمال بحرية', 'مقاول بنية تحتية', 'مقاول عام', 'لحام'],
    scopes: _executionOnly,
  ),
  'industrialWorks': ProjectTypeSpec(
    key: 'industrialWorks',
    label: 'منشآت ومعدات صناعية',
    family: ProjectFamily.civil,
    fields: _industrialWorksFields,
    trades: <String>['تصنيع و توريد', 'لحام', 'ميكانيكي', 'حدادة', 'مقاول عام'],
    scopes: _executionOnly,
  ),
  'otherCivil': ProjectTypeSpec(
    key: 'otherCivil',
    label: 'أعمال مدنية أخرى',
    family: ProjectFamily.civil,
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),
};

/// The types filed under one family, in catalogue order.
List<ProjectTypeSpec> typesInFamily(ProjectFamily family) =>
    kProjectTypes.values
        .where((ProjectTypeSpec t) => t.family == family)
        .toList(growable: false);

/// One type by its stored key, or null when a document names a type this build
/// does not know — a request written by a newer build must not crash an older
/// board, and a legacy request stores `''` here.
ProjectTypeSpec? projectTypeSpec(Object? key) =>
    key is String ? kProjectTypes[key] : null;

// ------------------------------------------------------------ composition

/// One step of the form, and one heading on the request page.
///
/// The marketplace catalogue does not need this: its worst case is a single
/// scrollable list. This one's worst case is in the mid-thirties, which no
/// mid-range Android survives as one scroll, so the questions arrive grouped —
/// and both front ends render the same groups in the same order, so the phone
/// and the browser ask the same things in the same shape.
class SpecSection {
  const SpecSection({required this.title, required this.fields});

  final String title;
  final List<SpecField> fields;
}

/// Every question this project must answer, grouped.
///
/// The order is deliberate: what the customer came to describe first, the
/// paperwork last.
List<SpecSection> sectionsFor(ProjectTypeSpec spec, ProjectScope scope) {
  return <SpecSection>[
    SpecSection(
        title: 'تفاصيل العمل',
        fields: <SpecField>[...spec.fields, ...kProjectCommonFields]),
    const SpecSection(title: 'الموقع والوصول', fields: kSiteFields),
    const SpecSection(title: 'التوقيت', fields: kTimelineFields),
    SpecSection(title: 'التعاقد', fields: _contractFieldsFor(scope)),
  ];
}

/// Which contract block applies. One switch, so a new scope cannot be added
/// without deciding this.
List<SpecField> _contractFieldsFor(ProjectScope scope) {
  switch (scope.group) {
    case ProjectScopeGroup.execution:
      return kExecutionFields;
    case ProjectScopeGroup.supply:
      return kSupplyScopeFields;
    case ProjectScopeGroup.professional:
      return kProfessionalFields;
  }
}

/// Every question, flat.
///
/// Defined as [sectionsFor] flattened rather than as a second concatenation, so
/// the two can never disagree about which questions a form asks — the drift
/// that a hand-maintained pair would eventually produce is impossible by
/// construction.
List<SpecField> fieldsFor(ProjectTypeSpec spec, ProjectScope scope) => <SpecField>[
      for (final SpecSection section in sectionsFor(spec, scope))
        ...section.fields,
    ];

// -------------------------------------------------------------- validation

/// The one problem with these answers, or null when they are fine.
///
/// The only check of the `specs` map that says what is wrong. The API filters
/// the map on write against the same catalogue (`filterRequestSpecs`,
/// backend/core) and drops a key it does not declare without a word — so
/// this, and the contractor reading the request, are the whole of what a
/// customer is told. The same split the other two catalogues make.
String? validateProjectSpecs(
  ProjectTypeSpec spec,
  ProjectScope scope,
  Map<String, dynamic> specs,
) {
  if (specs.length > kMaxProjectSpecEntries) {
    return 'عدد المواصفات أكبر من المسموح';
  }
  for (final SpecField field in fieldsFor(spec, scope)) {
    final String? problem = validateSpecField(field, specs[field.key], allowOther: true);
    if (problem != null) return problem;
  }

  // Checked after the loop so a field-level problem is still reported first —
  // it is the one the customer is looking at.
  return projectDeadlineProblem(specs);
}

/// The one rule no single field can see: a binding deadline on a job with no
/// start date is a promise nobody can price. Its own function so the form can
/// put it on the deadline's question rather than on the form as a whole.
String? projectDeadlineProblem(Map<String, dynamic> specs) {
  final Object? deadline = specs['hardDeadline'];
  final Object? start = specs['startWindow'];
  if (!specAnswerMissing(deadline) && start == 'غير محدد') {
    return 'حدد موعد البدء قبل تحديد موعد نهائي';
  }
  return null;
}

/// The one problem with the answers on **one section**, or null.
///
/// The stepper gates a step at a time, and reporting a problem on a step the
/// customer has not reached yet is how a form comes to refuse a submission for
/// a reason nobody can see. Implemented over [sectionsFor] rather than as a
/// second copy of the loop, so the two cannot drift.
String? validateProjectSpecsSection(
  ProjectTypeSpec spec,
  ProjectScope scope,
  Map<String, dynamic> specs,
  int sectionIndex,
) {
  final List<SpecSection> sections = sectionsFor(spec, scope);
  if (sectionIndex < 0 || sectionIndex >= sections.length) return null;
  for (final SpecField field in sections[sectionIndex].fields) {
    final String? problem = validateSpecField(field, specs[field.key], allowOther: true);
    if (problem != null) return problem;
  }
  return null;
}
