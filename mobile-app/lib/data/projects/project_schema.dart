// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
///
/// Six since 20 Nov 2026 (owner: «every single service should be there»): «خدمات وصيانة» had become one long list
/// in which plumbing, electricity and air conditioning were not choices at all, so the systems and the professional
/// work moved to tiles of their own. The family is never stored, so this was free to change.
enum ProjectFamily { build, improve, service, technical, professional, civil }

extension ProjectFamilyLabel on ProjectFamily {
  String get label {
    switch (this) {
      case ProjectFamily.build:
        return 'بناء وإنشاء';
      case ProjectFamily.improve:
        return 'تشطيب وتطوير';
      case ProjectFamily.service:
        return 'خدمات وصيانة';
      case ProjectFamily.technical:
        return 'أنظمة وتقنيات';
      case ProjectFamily.professional:
        return 'هندسة وتوريد وتأجير';
      case ProjectFamily.civil:
        return 'بنية تحتية وأعمال مدنية';
    }
  }

  /// The line under the tile: what is inside, in the words a customer would use (owner, 20 Nov 2026: «below each
  /// section or selection … a hint to describe … what is that section of choice mean»). Form copy only.
  String get hint {
    switch (this) {
      case ProjectFamily.build:
        return 'مبنى جديد أو ملحق أو هيكل، من الحفر حتى التسليم';
      case ProjectFamily.improve:
        return 'تشطيب أو تجديد عقار قائم: دهان، بلاط، جبس، حمامات، مطابخ';
      case ProjectFamily.service:
        return 'سباكة، كهرباء، تكييف، تركيب وصيانة، نظافة، نقل عفش';
      case ProjectFamily.technical:
        return 'كاميرات، إنذار حريق، شبكات وانتركم، طاقة شمسية، مصاعد';
      case ProjectFamily.professional:
        return 'تصميم وإشراف ومساحة، توريد مواد، تأجير معدات وعمالة';
      case ProjectFamily.civil:
        return 'طرق، شبكات مياه وصرف، آبار، أعمال بحرية وصناعية';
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
///
/// `builtArea` reaches 10,000,000 m² (1,000 hectares) since 20 Nov 2026: it was 100,000 (10 hectares), which refused an
/// irrigated farm or a long road, the work the open-ground and civil types price by area. Still eight digits, so a
/// ten-digit mobile typed into it is refused here and dropped by the server as before.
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
      ],
      hint: 'المكان الذي سيُنفذ فيه العمل: فيلا أو شقة أو محل أو غيرها'),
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
      ],
      hint: 'المكان المسكون يحتاج حماية للأثاث وأوقات عمل مناسبة'),
  SpecField(
      key: 'builtArea',
      label: 'المساحة المشمولة بالعمل',
      kind: SpecKind.decimal,
      unit: 'م²',
      min: 0,
      max: 10000000,
      hint: 'مساحة الجزء الذي يشمله العمل بالمتر المربع — التقريب يكفي'),
  SpecField(
      key: 'floors',
      label: 'عدد الأدوار المشمولة',
      kind: SpecKind.integer,
      min: 0,
      max: 60,
      hint: 'كم دورًا يشمله العمل، مع الأرضي — مثال: 2'),
  SpecField(
      key: 'hasDrawings',
      label: 'المخططات',
      kind: SpecKind.choice,
      options: <String>[
        'مخططات معتمدة جاهزة',
        'مخططات مبدئية',
        'لا توجد مخططات',
      ],
      hint: 'المخططات المعتمدة تتيح للمقاول تسعيرًا أدق'),
  SpecField(
      key: 'decisionMaker',
      label: 'صاحب القرار',
      kind: SpecKind.choice,
      options: <String>['المالك', 'وكيل المالك', 'إدارة الشركة', 'اتحاد ملاك'],
      hint: 'من يعتمد العرض ويوقّع العقد'),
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
      options: <String>['شارع رئيسي', 'شارع فرعي', 'ممر ضيق', 'طريق ترابي'],
      hint: 'الطريق إلى باب الموقع — يحدد حجم السيارات والمعدات'),
  SpecField(
      key: 'truckAccess',
      label: 'يمكن دخول شاحنة أو مضخة',
      kind: SpecKind.boolean,
      hint: 'تصل شاحنة المواد أو مضخة الخرسانة إلى باب الموقع'),
  SpecField(
      key: 'parking',
      label: 'موقف قريب للمعدات',
      kind: SpecKind.choice,
      options: <String>['متوفر', 'محدود', 'غير متوفر'],
      hint: 'مكان قريب تقف فيه سيارة الفني أو المعدات'),
  SpecField(
      key: 'floorLevel',
      label: 'الدور',
      kind: SpecKind.integer,
      min: 0,
      max: 60,
      hint: 'الدور الذي فيه العمل — اكتب 0 للدور الأرضي'),
  SpecField(key: 'hasElevator', label: 'يوجد مصعد', kind: SpecKind.boolean,
      hint: 'مصعد يصل إلى دور العمل لنقل المواد والعدة'),
  SpecField(
      key: 'utilitiesOnSite',
      label: 'المتوفر بالموقع',
      kind: SpecKind.multiChoice,
      options: <String>['كهرباء', 'ماء', 'صرف صحي', 'لا شيء'],
      hint: 'ما يتوفر في الموقع الآن — اختر كل ما ينطبق'),
  SpecField(
      key: 'siteStorage',
      label: 'يوجد مكان لتخزين المواد',
      kind: SpecKind.boolean,
      hint: 'مكان آمن تبقى فيه المواد والعدة بين أيام العمل'),
  SpecField(
      key: 'workingHours',
      label: 'أوقات العمل المسموحة',
      kind: SpecKind.choice,
      options: <String>[
        'طوال اليوم',
        'نهاراً فقط',
        'ليلاً فقط',
        'عطلة نهاية الأسبوع فقط',
      ],
      hint: 'الأوقات التي يسمح فيها المبنى أو الحي بالعمل'),
  SpecField(
      key: 'accessNotes', label: 'ملاحظات على الوصول', kind: SpecKind.text,
      hint: 'ما يلزم معرفته للوصول — مثال: المدخل من الشارع الخلفي'),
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
        'خلال 3 أشهر',
        'غير محدد',
      ],
      hint: 'متى تريد أن يبدأ العمل — يرتب المقاول جدوله عليه'),
  SpecField(
      key: 'durationExpectation',
      label: 'المدة المتوقعة',
      kind: SpecKind.choice,
      options: <String>[
        'أيام',
        'أسبوعان',
        'شهر',
        '3 أشهر',
        '6 أشهر',
        'أكثر من سنة',
        'حسب رأي المقاول',
      ],
      hint: 'كم تتوقع أن يستغرق العمل — أو اترك تقديره للمقاول'),
  SpecField(
      key: 'hardDeadline',
      label: 'موعد نهائي ملزم (إن وجد)',
      kind: SpecKind.text,
      hint: 'تاريخ يجب أن ينتهي العمل قبله — مثال: قبل رمضان'),
  SpecField(
      key: 'siteVisitWelcome',
      label: 'أرحّب بزيارة الموقع قبل التسعير',
      kind: SpecKind.boolean,
      hint: 'الزيارة تجعل السعر أدق وتقلل المفاجآت أثناء العمل'),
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
      ],
      hint: 'من يشتري المواد ويوصلها: المقاول أو أنت أو كلاكما'),
  SpecField(
      key: 'materialGrade',
      label: 'مستوى المواد المطلوب',
      kind: SpecKind.choice,
      options: <String>[
        'اقتصادي',
        'متوسط',
        'ممتاز',
        'حسب توصية المقاول',
      ],
      hint: 'جودة المواد وسعرها — أو اترك الاختيار لتوصية المقاول'),
  SpecField(
      key: 'permitStatus',
      label: 'التصاريح',
      kind: SpecKind.choice,
      options: <String>[
        'صادرة',
        'قيد الإصدار',
        'مطلوبة من المقاول',
        'غير مطلوبة',
      ],
      hint: 'رخصة البلدية أو تصريح الجهة المختصة إن احتاجها العمل'),
  SpecField(
      key: 'debrisRemoval',
      label: 'إزالة المخلفات على المقاول',
      kind: SpecKind.boolean,
      hint: 'نقل المخلفات خارج الموقع ضمن السعر'),
  SpecField(
      key: 'warrantyExpected',
      label: 'الضمان المطلوب',
      kind: SpecKind.choice,
      options: <String>['بدون', '6 أشهر', 'سنة', 'سنتان', '5 سنوات'],
      hint: 'مدة ضمان المقاول على عمله بعد التسليم'),
  SpecField(
      key: 'paymentPreference',
      label: 'طريقة الدفع المفضلة',
      kind: SpecKind.choice,
      options: <String>[
        'دفعات حسب المراحل',
        'نصف المبلغ مقدمًا',
        'عند الإنجاز',
        'حسب الاتفاق',
      ],
      hint: 'كيف تفضّل الدفع — والاتفاق النهائي في العقد'),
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
      ],
      hint: 'الوثائق التي تطلبها من المقاول — اختر كل ما يلزم'),
];

/// The contract, when nothing is being installed — materials only.
const List<SpecField> kSupplyScopeFields = <SpecField>[
  SpecField(
      key: 'deliveryToSite',
      label: 'مطلوب التوصيل للموقع',
      kind: SpecKind.boolean,
      required: true,
      missingSentence: 'حدّد إن كان التوصيل للموقع مطلوبًا',
      hint: 'يوصل المورّد المواد إلى موقعك، أو تستلمها من عنده'),
  SpecField(
      key: 'offloadingBy',
      label: 'التنزيل والتفريغ على',
      kind: SpecKind.choice,
      options: <String>['المورّد', 'المالك'],
      hint: 'من ينزّل المواد من السيارة عند وصولها'),
  SpecField(
      key: 'quantitiesKnown',
      label: 'الكميات',
      kind: SpecKind.choice,
      required: true,
      options: <String>[
        'محددة بجدول كميات',
        'تقديرية',
        'يحددها المورّد بعد المعاينة',
      ],
      hint: 'هل الكميات محسوبة بجدول، أم تقريبية، أم يحسبها المورّد'),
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
      ],
      hint: 'ما تستلمه من المكتب في النهاية — اختر كل ما تحتاجه'),
  SpecField(
      key: 'authorityApproval',
      label: 'مطلوب اعتماد من الأمانة أو البلدية',
      kind: SpecKind.boolean,
      hint: 'يتولى المكتب اعتماد المخططات أو التقرير من الجهة الرسمية'),
  SpecField(
      key: 'visitsPerMonth',
      label: 'عدد الزيارات الشهرية المطلوبة',
      kind: SpecKind.integer,
      min: 0,
      max: 60,
      hint: 'كم مرة يزور المهندس الموقع في الشهر — مثال: 4'),
];

// -------------------------------------------------- per-type questions

// Shared singletons first, so a question asked by two types is one declaration
// and cannot drift into two spellings of the same key.

const SpecField _landArea = SpecField(
    key: 'landArea', label: 'مساحة الأرض', kind: SpecKind.decimal,
    unit: 'م²', min: 0, max: 1000000,
    hint: 'مساحة الأرض كاملة كما في الصك');
const SpecField _structureSystem = SpecField(
    key: 'structureSystem', label: 'نظام الإنشاء', kind: SpecKind.choice,
    options: <String>[
      'خرسانة مسلحة',
      'هيكل حديد',
      'بلوك حامل',
      'سابق الصب',
    ],
    hint: 'المادة التي يقوم عليها هيكل المبنى');
const SpecField _basement = SpecField(
    key: 'basement', label: 'يوجد قبو', kind: SpecKind.boolean,
    hint: 'دور تحت مستوى الأرض');
const SpecField _soilReport = SpecField(
    key: 'soilReportAvailable', label: 'يوجد تقرير فحص تربة',
    kind: SpecKind.boolean,
    hint: 'تقرير مختبر عن التربة يحدد نوع الأساسات المناسب');
const SpecField _roomsCount = SpecField(
    key: 'roomsCount', label: 'عدد الغرف', kind: SpecKind.integer,
    min: 0, max: 200,
    hint: 'الغرف المشمولة بالعمل، دون دورات المياه والمطبخ');
const SpecField _bathroomCount = SpecField(
    key: 'bathroomCount', label: 'عدد دورات المياه', kind: SpecKind.integer,
    min: 0, max: 100,
    hint: 'دورات المياه المشمولة بالعمل، الكاملة منها والصغيرة');
const SpecField _heightM = SpecField(
    key: 'heightM', label: 'الارتفاع', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 200,
    hint: 'أعلى نقطة يصل إليها العمل بالمتر — مثال: 6');
const SpecField _scaffoldNeeded = SpecField(
    key: 'scaffoldNeeded', label: 'يحتاج سقالات', kind: SpecKind.boolean,
    hint: 'للأعمال المرتفعة كالواجهات والأسقف العالية');
const SpecField _finishLevel = SpecField(
    key: 'finishLevel', label: 'مستوى التشطيب', kind: SpecKind.choice,
    options: <String>['اقتصادي', 'عادي', 'فاخر', 'فندقي'],
    hint: 'يحدد نوع المواد ودقة العمل، ومعهما السعر');

/// The building's form and use (B6 D1: `structure` and `turnkey`; `designSupervision` in D3; `siteSupervision` and
/// `soilTesting` since 20 Nov).
///
/// THE ONE BUILDING QUESTION OF THESE TYPES, AND REQUIRED (pathwalk F05, 22 Nov 2026; the owner: «fix it»). Until then
/// each also asked «نوع العقار» (`propertyKind`), and the walk of «بناء عظم» read the two as one question asked twice.
/// A type that asks this one does not ask that one (its `shared` list leaves it out), so this one is required as that
/// one was: a building nobody named cannot be priced. «أخرى» answers it like any choice.
const SpecField _buildingSubType = SpecField(
    key: 'buildingSubType', label: 'نوع المبنى', kind: SpecKind.choice,
    required: true,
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
    ],
    hint: 'المبنى الذي يشمله العمل واستخدامه — مثال: عمارة شقق سكنية');

// --- build family ---------------------------------------------------

const List<SpecField> _structureFields = <SpecField>[
  _buildingSubType,
  _landArea,
  _structureSystem,
  _basement,
  _soilReport,
  SpecField(
      key: 'slabsCount', label: 'عدد الأسقف', kind: SpecKind.integer,
      min: 0, max: 60,
      hint: 'سقف لكل دور، مع سقف الملحق — مثال: أرضي وأول وملحق = 3'),
  SpecField(
      key: 'roofType', label: 'نوع السقف', kind: SpecKind.choice,
      options: <String>['مصمت', 'هوردي', 'مفرغ', 'حديد ومظلة'],
      hint: 'هوردي: سقف خفيف ببلوك داخله · مصمت: خرسانة كاملة'),
];

const List<SpecField> _turnkeyFields = <SpecField>[
  _buildingSubType,
  _landArea,
  _structureSystem,
  _basement,
  _finishLevel,
  SpecField(
      key: 'unitsCount', label: 'عدد الوحدات', kind: SpecKind.integer,
      min: 0, max: 500,
      hint: 'الشقق أو الوحدات في المبنى — اكتب 1 لفيلا واحدة'),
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
      ],
      hint: 'ما يُبنى مع المبنى الأساسي — اختر كل ما تحتاجه'),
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
      ],
      hint: 'استخدام الإضافة — يحدد تشطيبها وتمديداتها'),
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
      ],
      hint: 'أين تكون الإضافة: فوق المبنى أو بجانبه أو داخله'),
  SpecField(
      key: 'existingStructureChecked',
      label: 'تم فحص قدرة المبنى القائم على التحميل',
      kind: SpecKind.boolean,
      hint: 'تقرير مهندس بأن الأساسات والأعمدة تتحمل الإضافة'),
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
      ],
      hint: 'أعمال الأرض المطلوبة — اختر كل ما ينطبق'),
  SpecField(
      key: 'excavationDepthM', label: 'عمق الحفر التقريبي',
      kind: SpecKind.decimal, unit: 'م', min: 0, max: 100,
      hint: 'من سطح الأرض إلى قاع الحفر بالمتر — مثال: 3'),
  _soilReport,
  SpecField(
      key: 'rockExpected', label: 'يتوقع وجود صخور', kind: SpecKind.boolean,
      hint: 'الصخر يحتاج كسارات ويرفع سعر الحفر كثيرًا'),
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
      ],
      hint: 'ما الذي يُبنى من الحديد — يحدد التصميم والسماكات'),
  SpecField(
      key: 'spanM', label: 'البحر (المسافة بين الأعمدة)',
      kind: SpecKind.decimal, unit: 'م', min: 0, max: 200,
      hint: 'أكبر مسافة بلا أعمدة بالمتر — مثال: 12'),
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
      ],
      hint: 'المادة التي تغطي السقف أو الجوانب'),
  SpecField(
      key: 'foundationsIncluded', label: 'الأساسات ضمن العمل',
      kind: SpecKind.boolean,
      hint: 'قواعد خرسانية تُثبت عليها الأعمدة ضمن السعر'),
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
      ],
      hint: 'استخدام المكان بعد التشطيب — لكل نشاط مواصفاته'),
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
      ],
      hint: 'اختر كل الأعمال التي يشملها التشطيب'),
  // Relabelled 22 Nov 2026 (pathwalk F05): «الحالة الحالية» beside the shared «حالة العقار» read as one question
  // asked twice. This one says how far the finishing is; that one whether the place is lived in.
  SpecField(
      key: 'currentState', label: 'وضع التشطيب الحالي', kind: SpecKind.choice,
      options: <String>['عظم', 'تشطيب قديم', 'مشطب جزئياً'],
      hint: 'عظم: هيكل بلا لياسة ولا تمديدات'),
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
      ],
      hint: 'سبب الترميم ونطاقه العام'),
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
      ],
      hint: 'الأعمال المطلوبة في الترميم — اختر كل ما ينطبق'),
  SpecField(
      key: 'buildingAge', label: 'عمر المبنى', kind: SpecKind.integer,
      unit: 'سنة', min: 0, max: 200,
      hint: 'كم سنة مضت على بنائه تقريبًا — مثال: 20'),
  SpecField(
      key: 'structuralReport', label: 'يوجد تقرير فني سابق',
      kind: SpecKind.boolean,
      hint: 'تقرير مهندس عن حالة المبنى أو أسباب تشققاته'),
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
      ],
      hint: 'أي حمام سيُجدد — يحدد مساحته ومستوى أطقمه'),
  SpecField(
      key: 'bathroomCount', label: 'عدد دورات المياه', kind: SpecKind.integer,
      required: true, min: 1, max: 100,
      hint: 'كم حمامًا سيُجدد — مثال: 2'),
  SpecField(
      key: 'stripToSlab', label: 'تكسير حتى الميدة', kind: SpecKind.boolean,
      hint: 'إزالة البلاط والتمديدات حتى الخرسانة والبدء من جديد'),
  SpecField(
      key: 'replumb', label: 'تغيير السباكة بالكامل', kind: SpecKind.boolean,
      hint: 'تمديدات مياه وصرف جديدة بدل القديمة'),
  SpecField(
      key: 'waterproofingRequired', label: 'مطلوب عزل مائي',
      kind: SpecKind.boolean,
      hint: 'طبقة تمنع تسرب الماء من الحمام إلى ما تحته'),
  SpecField(
      key: 'fixturesBy', label: 'الأطقم والخلاطات على', kind: SpecKind.choice,
      options: <String>['المقاول', 'المالك'],
      hint: 'من يشتري المغاسل والكراسي والخلاطات'),
  // Relabelled 22 Nov 2026 (pathwalk F05): «نوع الحمام» was this question's label AND `bathroomSubType`'s, two
  // questions with one name in one step. The key and the options are stored and stay.
  SpecField(
      key: 'showerType', label: 'طريقة الاستحمام', kind: SpecKind.choice,
      options: <String>['دش', 'بانيو', 'الاثنان'],
      hint: 'ما يُركب للاستحمام: دش أو بانيو أو كلاهما'),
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
      ],
      hint: 'أي مطبخ أو خزانة تحتاج تحديدًا'),
  SpecField(
      key: 'unitKind', label: 'المطلوب', kind: SpecKind.choice, required: true,
      options: <String>['مطبخ', 'خزانة ملابس', 'الاثنان', 'وحدات أخرى'],
      hint: 'الوحدة الأساسية في الطلب — تحدد التصميم والمواد'),
  SpecField(
      key: 'runLengthM', label: 'الطول الإجمالي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 200,
      hint: 'مجموع أطوال الجدران التي تُركب عليها الوحدات — مثال: 6'),
  SpecField(
      key: 'bodyMaterial', label: 'مادة الهيكل', kind: SpecKind.choice,
      options: <String>[
        'خشب MDF',
        'خشب طبيعي',
        'ألمنيوم',
        'أكريليك',
        'بولي لاك',
        'استانلس',
      ],
      hint: 'مادة الخزائن وأبوابها — تحدد التحمل والشكل والسعر'),
  SpecField(
      key: 'counterMaterial', label: 'مادة السطح', kind: SpecKind.choice,
      options: <String>['كوريان', 'جرانيت', 'رخام', 'كوارتز', 'خشب', 'لا يوجد'],
      hint: 'سطح العمل فوق خزائن المطبخ'),
  SpecField(
      key: 'appliancesIncluded', label: 'أجهزة ضمن العرض',
      kind: SpecKind.multiChoice,
      options: <String>['فرن', 'شفاط', 'مسطح', 'غسالة صحون', 'ثلاجة', 'لا يوجد'],
      hint: 'الأجهزة المدمجة التي يوردها المقاول مع المطبخ'),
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
      ],
      hint: 'واجهة جديدة أو تجديد أو ترميم — يحدد طريقة العمل'),
  SpecField(
      key: 'facadeAreaM2', label: 'مساحة الواجهة', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100000,
      hint: 'مجموع مساحة الواجهات المطلوبة بالمتر المربع — مثال: 150'),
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
      ],
      hint: 'اختر كل المواد التي تريدها في الواجهة'),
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
      ],
      hint: 'المكان المطلوب تنسيقه أو تنفيذه'),
  SpecField(
      key: 'gardenAreaM2', label: 'مساحة الحديقة', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100000,
      hint: 'المساحة المطلوب تنسيقها بالمتر المربع — مثال: 200'),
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
      ],
      hint: 'اختر كل ما تريده في الحديقة'),
  SpecField(
      key: 'poolSize', label: 'مقاس المسبح (إن وجد)', kind: SpecKind.text,
      hint: 'الطول والعرض والعمق بالمتر — مثال: 8 في 4 في 1.5'),
  SpecField(
      key: 'soilPrepNeeded', label: 'يحتاج تجهيز تربة',
      kind: SpecKind.boolean,
      hint: 'تبديل التربة أو تسويتها قبل الزراعة'),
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
      ],
      hint: 'النظام الأهم في الطلب — واذكر البقية في الوصف'),
  SpecField(
      key: 'pointsCount', label: 'عدد النقاط أو الوحدات',
      kind: SpecKind.integer, min: 0, max: 5000,
      hint: 'كم نقطة أو جهازًا يشمله العمل — مثال: 40'),
  SpecField(
      key: 'loadKw', label: 'الحمل التقريبي', kind: SpecKind.decimal,
      unit: 'كيلوواط', min: 0, max: 10000,
      hint: 'مجموع قدرة الأجهزة إن كان معروفًا — يحدد المقاسات'),
  SpecField(
      key: 'existingSystem', label: 'يوجد نظام قائم يحتاج ربط',
      kind: SpecKind.boolean,
      hint: 'النظام الجديد يُوصل بنظام موجود في المبنى'),
  SpecField(
      key: 'amcWanted', label: 'مطلوب عقد صيانة بعد التركيب',
      kind: SpecKind.boolean,
      hint: 'زيارات صيانة دورية بعقد بعد التسليم'),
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
      ],
      hint: 'العطل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'faultUrgency', label: 'مدى الاستعجال', kind: SpecKind.choice,
      options: <String>[
        'طارئ - يوقف الاستخدام',
        'مزعج لكن يمكن الانتظار',
        'صيانة وقائية',
      ],
      hint: 'العطل الذي يوقف الاستخدام يُعطى الأولوية'),
  SpecField(
      key: 'previouslyAttempted', label: 'سبق محاولة إصلاحه',
      kind: SpecKind.boolean,
      hint: 'أخبر الفني إن حاول أحد إصلاحه قبله'),
  SpecField(
      key: 'unitsAffected', label: 'عدد الوحدات المتأثرة',
      kind: SpecKind.integer, min: 0, max: 1000,
      hint: 'كم شقة أو غرفة أو جهازًا فيه العطل — مثال: 1'),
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
      ],
      hint: 'حجم النقل ومساره — يحدد السيارات والعمال'),
  SpecField(key: 'fromCity', label: 'النقل من', kind: SpecKind.text,
      hint: 'الحي أو المدينة التي يُنقل منها العفش'),
  SpecField(key: 'toCity', label: 'النقل إلى', kind: SpecKind.text,
      hint: 'الحي أو المدينة التي يُنقل إليها العفش'),
  SpecField(
      key: 'roomsCount', label: 'عدد الغرف', kind: SpecKind.integer,
      required: true, min: 0, max: 200,
      hint: 'كل الغرف التي فيها عفش، مع المجالس والصالات'),
  SpecField(
      key: 'elevatorAtDestination', label: 'يوجد مصعد في الوجهة',
      kind: SpecKind.boolean,
      hint: 'مصعد في المبنى الذي يُنقل إليه العفش'),
  SpecField(
      key: 'applianceDisassembly', label: 'مطلوب فك وتركيب الأجهزة',
      kind: SpecKind.boolean,
      hint: 'فك المكيفات والغسالات وتركيبها في المكان الجديد'),
  SpecField(
      key: 'needPacking', label: 'مطلوب تغليف', kind: SpecKind.boolean,
      hint: 'تغليف الأثاث والأغراض بالكرتون والنايلون'),
  SpecField(
      key: 'needStorage', label: 'مطلوب تخزين مؤقت', kind: SpecKind.boolean,
      hint: 'حفظ العفش في مستودع مدة قبل توصيله'),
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
      ],
      hint: 'القطع الثقيلة أو القابلة للكسر — اختر كل ما ينطبق'),
];

const List<SpecField> _designSupervisionFields = <SpecField>[
  // B6 D3 (owner, 11 Nov): the proposal's 4.15, the building list D1 gave بناء عظم and تسليم مفتاح, asked first.
  // The free text `buildingType` («نوع المبنى المطلوب تصميمه — مثال: فيلا دورين وملحق») is asked no more (pathwalk F05,
  // 22 Nov 2026; the owner: «fix it»): it was «نوع المبنى» a second time, and its example the floors «عدد الأدوار
  // المشمولة» asks. Its key is not reused; a project that answered it keeps the answer in its record.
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
      ],
      hint: 'أين وصل مشروعك الآن'),
];

/// The work, then what it is priced by (20 Nov 2026, batch 3; until then it asked only the work): a fence or a wall by
/// its length and height, the gates by their number. Paving and asphalt are priced by the area, which the shared
/// block asks right after these («المساحة المشمولة بالعمل»). All optional: none of them fits every kind of work here.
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
      ],
      hint: 'العمل المطلوب حول المبنى — يحدد المواد والمعدات'),
  SpecField(
      key: 'externalLengthM', label: 'طول السور أو الجدار', kind: SpecKind.decimal,
      unit: 'م', min: 1, max: 5000,
      hint: 'مجموع أطوال السور أو الجدار بالمتر — مثال: 120. الرصف والسفلتة تُسعَّر بالمساحة أدناه'),
  SpecField(
      key: 'externalHeightM', label: 'ارتفاع السور أو الجدار', kind: SpecKind.decimal,
      unit: 'م', min: 0.5, max: 10,
      hint: 'من الأرض إلى أعلى السور أو الجدار بالمتر — مثال: 3'),
  SpecField(
      key: 'externalGatesCount', label: 'عدد البوابات', kind: SpecKind.integer,
      min: 0, max: 50,
      hint: 'بوابات السيارات وأبواب المشاة المطلوب تصنيعها أو تركيبها — مثال: 2'),
];

/// The facility, then what it is priced by (20 Nov 2026, batch 3): how many, open or covered, and lit for the night.
/// The area is the shared block's, asked right after these. All optional.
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
      ],
      hint: 'لكل ملعب أرضيته ومقاساته وإنارته'),
  SpecField(
      key: 'sportsCourtsCount', label: 'عدد الملاعب', kind: SpecKind.integer,
      min: 1, max: 50,
      hint: 'كم ملعبًا من النوع المختار — مثال: 2. للصالة أو المسبح أو المضمار اكتب 1'),
  SpecField(
      key: 'sportsCover', label: 'التغطية', kind: SpecKind.choice,
      options: <String>['مكشوف', 'مظلل', 'صالة مغطاة'],
      hint: 'في الهواء الطلق، أو تحت مظلة، أو داخل مبنى مغلق — يغيّر الهيكل والتكلفة'),
  SpecField(
      key: 'sportsLighting', label: 'إنارة ليلية', kind: SpecKind.boolean,
      hint: 'كشافات على أعمدة للعب بعد المغرب'),
];

/// The project, then what it is priced by (20 Nov 2026, batch 3): how many houses, barns or pens, and where the water
/// comes from. An irrigation job is priced by its area, the shared block's, asked right after these. All optional.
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
      ],
      hint: 'المنشأة الزراعية أو الحيوانية المطلوب تنفيذها'),
  SpecField(
      key: 'agriUnitsCount', label: 'عدد البيوت أو العنابر أو الحظائر', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم بيتًا محميًا أو عنبرًا أو حظيرة أو حوضًا — مثال: 4. للري تكفي المساحة أدناه (الهكتار 10000 م²)'),
  SpecField(
      key: 'agriWaterSource', label: 'مصدر المياه', kind: SpecKind.choice,
      options: <String>['بئر', 'شبكة المياه', 'وايتات', 'لا يوجد بعد'],
      hint: 'من أين تأتي المياه للري أو للمنشأة — يحدد المضخات والخزانات'),
];

/// The work, then what changes its price (20 Nov 2026, batch 3): a leak there now, and an old layer to strip first.
/// The area is the shared block's. All optional.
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
      ],
      hint: 'المكان المطلوب عزله ونوع العزل'),
  SpecField(
      key: 'waterproofingLeakNow', label: 'يوجد تسريب الآن', kind: SpecKind.boolean,
      hint: 'ماء أو رطوبة تظهر الآن — يُكشف مصدرها قبل العزل'),
  SpecField(
      key: 'waterproofingOldLayer', label: 'عزل قديم يحتاج إزالة', kind: SpecKind.boolean,
      hint: 'طبقة عزل سابقة تُكشط قبل العزل الجديد — تزيد العمل والمخلفات'),
];

/// The work, then what it is priced by (20 Nov 2026, batch 3): how many openings, and whether their sizes are known.
/// All optional.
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
      ],
      hint: 'الأبواب أو النوافذ أو الزجاج المطلوب تركيبه'),
  SpecField(
      key: 'openingsCount', label: 'عدد الفتحات', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم بابًا أو نافذة أو قطعة زجاج — مثال: 12'),
  SpecField(
      key: 'openingsSizes', label: 'المقاسات', kind: SpecKind.choice,
      options: <String>['مقاسة بالمتر', 'تقريبية', 'يأخذها المقاول بالمعاينة'],
      hint: 'إن كانت مقاسة فاكتبها في الوصف أو أرفق صورة المخطط'),
];

/// The materials, then how they are delivered (20 Nov 2026, batch 3): all at once, or in loads as the work goes on.
/// Optional. Delivery to the site, the offloading and the quantities are the supply block's.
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
      ],
      hint: 'المادة الأساسية في الطلب — واذكر الكميات في الوصف'),
  SpecField(
      key: 'materialsDeliverySchedule', label: 'جدول التوريد', kind: SpecKind.choice,
      options: <String>['دفعة واحدة', 'على دفعات حسب التنفيذ'],
      hint: 'الكمية كلها مرة واحدة، أو على دفعات كلما تقدم العمل'),
];

/// The machine, then the terms a rental is priced by: how many, by the hour, day, week or month or for the whole job,
/// for how long, and who pays the fuel (added 20 Nov 2026; until then a rental said only which machine).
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
      ],
      hint: 'المعدة المطلوبة مع سائقها'),
  SpecField(
      key: 'equipmentRentalCount', label: 'عدد المعدات المطلوبة', kind: SpecKind.integer,
      min: 1, max: 50,
      hint: 'كم معدة من هذا النوع تعمل في الوقت نفسه — مثال: 2'),
  SpecField(
      key: 'equipmentRentalBasis', label: 'طريقة التأجير', kind: SpecKind.choice,
      required: true,
      options: <String>['بالساعة', 'باليوم', 'بالأسبوع', 'بالشهر', 'مقطوعية للعمل كله'],
      hint: 'ما يُحسب عليه السعر — المقطوعية سعر واحد للعمل كله مهما طال'),
  SpecField(
      key: 'equipmentRentalLength', label: 'مدة التأجير', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'بعدد الساعات أو الأيام أو الأسابيع أو الأشهر حسب طريقة التأجير — مثال: 8 ساعات'),
  SpecField(
      key: 'equipmentFuelBy', label: 'الوقود على', kind: SpecKind.choice,
      options: <String>['صاحب المعدة', 'صاحب العمل'],
      hint: 'من يدفع وقود المعدة طوال مدة العمل'),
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
      ],
      hint: 'الخدمة الأساسية في الطلب'),
];

/// The work, then its length (20 Nov 2026, batch 3). A yard is priced by its area, the shared block's, asked right
/// after. Optional.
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
      ],
      hint: 'أعمال الطرق المطلوبة — تحدد المعدات والمواد'),
  SpecField(
      key: 'roadsLengthM', label: 'الطول التقريبي', kind: SpecKind.decimal,
      unit: 'م', min: 1, max: 100000,
      hint: 'طول الطريق أو الرصيف أو السكة بالمتر — مثال: 1500. للساحات تكفي المساحة أدناه'),
];

/// The network, then what it is priced by (20 Nov 2026, batch 3): its length, and how many connections or manholes.
/// All optional.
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
      ],
      hint: 'الشبكة المطلوب تنفيذها أو صيانتها'),
  SpecField(
      key: 'utilitiesLengthM', label: 'طول الشبكة التقريبي', kind: SpecKind.decimal,
      unit: 'م', min: 1, max: 100000,
      hint: 'مجموع أطوال الخطوط أو الكابلات بالمتر — مثال: 800'),
  SpecField(
      key: 'utilitiesConnections', label: 'عدد التوصيلات أو المناهل', kind: SpecKind.integer,
      min: 0, max: 5000,
      hint: 'التوصيلات إلى المباني والمناهل وغرف التفتيش — مثال: 25'),
];

/// The work, then what it is priced by (20 Nov 2026, batch 3): a well or a septic pit by its depth, a tank or a pit by
/// its capacity. All optional: a pump or a desalination unit is neither.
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
      ],
      hint: 'البئر أو الخزان أو المنشأة المائية المطلوبة'),
  SpecField(
      key: 'waterWorksDepthM', label: 'العمق التقريبي', kind: SpecKind.decimal,
      unit: 'م', min: 1, max: 1500,
      hint: 'عمق البئر أو البيارة بالمتر — مثال: 250 للبئر و3 للبيارة'),
  SpecField(
      key: 'waterWorksCapacityM3', label: 'السعة التقريبية', kind: SpecKind.decimal,
      unit: 'م³', min: 1, max: 100000,
      hint: 'سعة الخزان أو البيارة بالمتر المكعب — مثال: 20'),
];

/// The work, then what it is priced by (20 Nov 2026, batch 3): its length along the shore, and the water's depth
/// there. All optional.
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
      ],
      hint: 'المنشأة البحرية أو العمل الساحلي المطلوب'),
  SpecField(
      key: 'marineLengthM', label: 'الطول التقريبي', kind: SpecKind.decimal,
      unit: 'م', min: 1, max: 20000,
      hint: 'طول الرصيف أو الجدار البحري أو كاسر الأمواج بالمتر — مثال: 150'),
  SpecField(
      key: 'marineWaterDepthM', label: 'عمق المياه في الموقع', kind: SpecKind.decimal,
      unit: 'م', min: 0.5, max: 50,
      hint: 'عمق الماء عند الموقع إن كان معروفًا — يحدد المعدات البحرية والغوص'),
];

/// The work, then whether the plant keeps running while it is done (20 Nov 2026, batch 3): safety permits, shutdown
/// windows and a longer job. Optional.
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
      ],
      hint: 'المنشأة أو المعدة الصناعية المطلوب تنفيذها'),
  SpecField(
      key: 'industrialRunningDuringWork', label: 'المنشأة تعمل أثناء التنفيذ', kind: SpecKind.boolean,
      hint: 'العمل في منشأة لا تتوقف يحتاج تصاريح سلامة وتنسيقًا ويطيل المدة'),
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
      required: true,
      hint: 'اكتب العمل باختصار — مثال: تركيب مصعد خارجي'),
];

// --- the services added 20 Nov 2026 (owner: «every single service should be there … the questions in the next
// steps should be accurately related only to the service picked»). Each asks what that trade prices by, first «ما
// المطلوب؟», then the counts, sizes and conditions a technician quotes from. Keys are new and therefore free; once
// stored they are append-only like every other key here.

// The first question of each is `<type>SubType`: required, one answer, six to twelve options, the form's own «أخرى»
// after them (project_schema_test.dart, project_services_test.dart). Everything after it is optional.

// --- build family

const List<SpecField> _demolitionFields = <SpecField>[
  SpecField(
      key: 'demolitionSubType', label: 'نوع الهدم المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'هدم مبنى كامل',
        'هدم دور أو ملحق',
        'هدم سور',
        'هدم جدران داخلية',
        'تكسير بلاط وأرضيات',
        'تكسير حمامات أو مطبخ',
        'إزالة جبس وتشطيبات',
        'تكسير خرسانة وقواعد',
        'فك مظلات وهناجر',
      ],
      hint: 'ما الذي يُهدم أو يُكسر — يحدد المعدات والعمالة'),
  _structureSystem,
  _basement,
  SpecField(
      key: 'demolitionAdjacent', label: 'المبنى ملاصق لمبانٍ أخرى',
      kind: SpecKind.boolean,
      hint: 'الهدم بجوار الجيران يحتاج حذرًا ومعدات أصغر'),
  SpecField(
      key: 'demolitionKeepParts', label: 'توجد أجزاء يجب الحفاظ عليها',
      kind: SpecKind.boolean,
      hint: 'مثل جدار مشترك مع الجار أو جزء من المبنى يبقى'),
  SpecField(
      key: 'demolitionSalvage', label: 'يأخذ المقاول الحديد والمواد القابلة للبيع',
      kind: SpecKind.boolean,
      hint: 'غالبًا ينخفض سعر الهدم إن احتسب المقاول قيمتها'),
];

// --- improve family: one finishing trade

const List<SpecField> _paintingFields = <SpecField>[
  SpecField(
      key: 'paintingSubType', label: 'نوع الدهان المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'دهان داخلي كامل',
        'دهان غرف محددة',
        'دهان واجهات خارجية',
        'دهان أسقف فقط',
        'دهان أبواب وخشب',
        'دهان حديد وأسوار',
        'دهانات ديكورية',
      ],
      hint: 'أين يكون الدهان وما نوعه — يحدد المساحة والمواد'),
  _roomsCount,
  SpecField(
      key: 'paintWallCondition', label: 'حالة الجدران', kind: SpecKind.choice,
      options: <String>[
        'جديدة لم تُدهن',
        'دهان قديم بحالة جيدة',
        'فيها تشققات أو تقشر',
        'فيها رطوبة',
      ],
      hint: 'الجدار المتشقق أو الرطب يحتاج معجونًا ومعالجة قبل الدهان'),
  SpecField(
      key: 'paintColorChange', label: 'تغيير اللون الحالي', kind: SpecKind.boolean,
      hint: 'اللون المختلف كثيرًا عن القديم يحتاج أوجه دهان أكثر'),
  SpecField(
      key: 'paintBrand', label: 'ماركة الدهان المفضلة', kind: SpecKind.choice,
      options: <String>['جوتن', 'الجزيرة', 'ناشيونال', 'حسب توصية المقاول'],
      hint: 'تختلف الماركات في السعر والجودة — اتركه إن لم تحدد'),
  _heightM,
  _scaffoldNeeded,
];

const List<SpecField> _tilingFields = <SpecField>[
  SpecField(
      key: 'tilingSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب بلاط جديد',
        'تكسير وتبديل بلاط قديم',
        'تركيب رخام أو جرانيت',
        'جلي وتلميع رخام',
        'ترميم بلاط مكسور',
        'تجديد ترويب البلاط',
        'تركيب درج ونعلات',
      ],
      hint: 'تركيب جديد أو تبديل أو جلي — لكل منها سعر للمتر'),
  SpecField(
      key: 'tilingAreas', label: 'أماكن العمل', kind: SpecKind.multiChoice,
      options: <String>[
        'أرضيات الغرف والصالات',
        'حمامات',
        'مطبخ',
        'درج',
        'حوش أو سطح',
        'واجهات وأسوار',
      ],
      hint: 'اختر كل الأماكن التي يشملها التبليط'),
  SpecField(
      key: 'tileMaterial', label: 'نوع البلاط', kind: SpecKind.choice,
      options: <String>['سيراميك', 'بورسلان', 'رخام', 'جرانيت', 'موزاييك', 'حجر طبيعي'],
      hint: 'الرخام والجرانيت أصعب تركيبًا من السيراميك وأعلى سعرًا'),
  SpecField(
      key: 'tileSize', label: 'مقاس البلاط', kind: SpecKind.choice,
      options: <String>['صغير حتى 30 سم', 'متوسط نحو 60 سم', 'كبير 120 سم فأكثر'],
      hint: 'البلاط الكبير يحتاج أرضية مستوية وتركيبًا أدق'),
];

const List<SpecField> _plasteringFields = <SpecField>[
  SpecField(
      key: 'plasteringSubType', label: 'نوع اللياسة المطلوبة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'لياسة داخلية',
        'لياسة خارجية',
        'داخلية وخارجية معًا',
        'لياسة أسقف',
        'لياسة أسوار',
        'ترميم لياسة متشققة',
        'لياسة جبسية',
      ],
      hint: 'مكان اللياسة ونوعها — الخارجية تحتاج سقالات غالبًا'),
  SpecField(
      key: 'plasterFinish', label: 'السطح النهائي', kind: SpecKind.choice,
      options: <String>['ناعم جاهز للدهان', 'خشن لتركيب البلاط', 'طرطشة للواجهات'],
      hint: 'ما الذي سيُركب فوق اللياسة بعدها'),
  SpecField(
      key: 'plasterWallMaterial', label: 'مادة الجدران', kind: SpecKind.choice,
      options: <String>['بلوك أسمنتي', 'بلوك حراري', 'طوب أحمر', 'خرسانة'],
      hint: 'الخرسانة الملساء تحتاج طرطشة قبل اللياسة لتتماسك'),
  _heightM,
  _scaffoldNeeded,
];

const List<SpecField> _gypsumFields = <SpecField>[
  SpecField(
      key: 'gypsumSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'أسقف جبس بورد',
        'أسقف جبس بلدي',
        'أسقف مستعارة للمكاتب',
        'كرانيش وزوايا',
        'ديكور جدار أو تلفزيون',
        'قواطع وجدران جبس بورد',
        'بيت ستارة',
        'صيانة جبس متضرر',
      ],
      hint: 'السقف المعلق أو الديكور المطلوب — لكل نوع سعر للمتر'),
  _roomsCount,
  SpecField(
      key: 'gypsumBoardType', label: 'نوع ألواح الجبس', kind: SpecKind.choice,
      options: <String>['عادي', 'مقاوم للرطوبة', 'مقاوم للحريق'],
      hint: 'المقاوم للرطوبة للحمامات والمطابخ'),
  SpecField(
      key: 'gypsumLighting', label: 'مع إضاءة مخفية أو سبوتات', kind: SpecKind.boolean,
      hint: 'فتحات الإنارة والإضاءة المخفية تُحسب مع عمل الجبس'),
  SpecField(
      key: 'gypsumRemoveOld', label: 'إزالة جبس قديم', kind: SpecKind.boolean,
      hint: 'فك السقف أو الديكور القديم قبل تركيب الجديد'),
  _heightM,
];

const List<SpecField> _flooringFields = <SpecField>[
  SpecField(
      key: 'flooringSubType', label: 'نوع الأرضية المطلوبة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'باركيه خشب طبيعي',
        'باركيه لامينيت',
        'أرضيات فينيل (SPC)',
        'إيبوكسي للمستودعات والمصانع',
        'إيبوكسي ديكوري للمنازل',
        'أرضيات مطاطية رياضية',
        'موكيت',
        'صنفرة وتلميع باركيه',
        'إصلاح أو تبديل باركيه',
      ],
      hint: 'نوع الأرضية أو العمل عليها — لكل نوع مواد وسعر'),
  _roomsCount,
  SpecField(
      key: 'flooringBaseCondition', label: 'الأرضية الحالية', kind: SpecKind.choice,
      options: <String>[
        'بلاط مستوٍ',
        'خرسانة مستوية',
        'غير مستوية تحتاج تسوية',
        'فيها رطوبة',
      ],
      hint: 'ما ستُركب فوقه الأرضية الجديدة — التسوية تضاف للسعر'),
  SpecField(
      key: 'flooringRemoveOld', label: 'إزالة أرضية قديمة', kind: SpecKind.boolean,
      hint: 'فك الموكيت أو الباركيه القديم قبل التركيب'),
];

const List<SpecField> _wallpaperFields = <SpecField>[
  SpecField(
      key: 'wallpaperSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'ورق جدران عادي',
        'ورق مطبوع حسب الطلب',
        'بديل الخشب',
        'بديل الرخام',
        'بديل الطوب والحجر',
        'ألواح فوم ثلاثية الأبعاد',
        'إزالة ورق جدران قديم',
      ],
      hint: 'ما يُركب على الجدار — لكل نوع سعر للمتر'),
  _roomsCount,
  SpecField(
      key: 'wallpaperWallsCount', label: 'عدد الجدران', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم جدارًا سيُغطى — مثال: 4'),
  SpecField(
      key: 'wallpaperWallCondition', label: 'حالة الجدران', kind: SpecKind.choice,
      options: <String>['مدهونة وملساء', 'عليها ورق قديم', 'فيها رطوبة أو تشققات'],
      hint: 'الجدار الأملس الجاف يُركب عليه مباشرة دون تجهيز'),
];

// --- service family: a technician's visit

const List<SpecField> _plumbingFields = <SpecField>[
  SpecField(
      key: 'plumbingSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'إصلاح تسريب مياه',
        'فتح انسداد',
        'تركيب أو تبديل خلاط',
        'إصلاح سيفون أو شطاف',
        'تركيب مغسلة أو كرسي حمام',
        'تركيب أطقم حمام كاملة',
        'تبديل مواسير',
        'تمديدات سباكة جديدة',
        'تركيب مضخة أو غطاس',
        'تركيب فلتر مياه',
        'تركيب سخان',
      ],
      hint: 'العمل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'plumbingItemsCount', label: 'عدد القطع أو النقاط', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم خلاطًا أو قطعة أو نقطة يشملها العمل — مثال: 3'),
  SpecField(
      key: 'plumbingLocations', label: 'أماكن العمل', kind: SpecKind.multiChoice,
      options: <String>['حمام', 'مطبخ', 'غرفة غسيل', 'السطح أو الخزان', 'الحوش أو الحديقة'],
      hint: 'اختر كل الأماكن التي يشملها العمل'),
  SpecField(
      key: 'plumbingPipeRoute', label: 'مكان المواسير', kind: SpecKind.choice,
      options: <String>['داخل الجدار أو الأرض', 'ظاهرة', 'لا أعرف'],
      hint: 'المواسير المدفونة قد تحتاج تكسيرًا ثم إعادة بلاط'),
  SpecField(
      key: 'plumbingBreakingAllowed', label: 'التكسير مسموح إن لزم', kind: SpecKind.boolean,
      hint: 'إن لم يُسمح فقد يلزم كشف بالأجهزة أولًا'),
];

const List<SpecField> _electricalFields = <SpecField>[
  SpecField(
      key: 'electricalSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'إصلاح عطل أو انقطاع',
        'القاطع يفصل باستمرار',
        'تركيب إنارة أو ثريات',
        'تبديل أفياش ومفاتيح',
        'سبوتات وإضاءة مخفية',
        'صيانة أو تبديل لوحة القواطع',
        'تمديد خط لمكيف أو فرن',
        'تمديدات كهرباء جديدة',
        'تركيب مراوح شفط أو سقف',
        'إنارة خارجية وحديقة',
      ],
      hint: 'العمل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'electricalPointsCount', label: 'عدد النقاط أو القطع', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'كم فيشًا أو مفتاحًا أو لمبة يشملها العمل — مثال: 6'),
  SpecField(
      key: 'electricalPowerState', label: 'الكهرباء الآن', kind: SpecKind.choice,
      options: <String>[
        'مقطوعة عن المكان كله',
        'مقطوعة عن جزء منه',
        'تعمل لكن فيها عطل',
        'تعمل بشكل طبيعي',
      ],
      hint: 'يساعد الفني على معرفة العطل وإحضار ما يلزم'),
  SpecField(
      key: 'electricalBurningSmell', label: 'توجد رائحة احتراق أو شرر', kind: SpecKind.boolean,
      hint: 'إن وجدت فافصل القاطع الرئيسي حتى يصل الفني'),
  SpecField(
      key: 'electricalCableRoute', label: 'طريقة تمديد الأسلاك', kind: SpecKind.choice,
      options: <String>['مخفية داخل الجدار', 'ظاهرة داخل قنوات', 'حسب رأي الفني'],
      hint: 'المخفية تحتاج تكسيرًا وترميمًا، والظاهرة أسرع وأرخص'),
];

const List<SpecField> _hvacFields = <SpecField>[
  SpecField(
      key: 'hvacSubType', label: 'نوع الخدمة المطلوبة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب مكيف جديد',
        'إصلاح عطل',
        'تنظيف وغسيل',
        'تعبئة فريون',
        'فك مكيف',
        'فك وتركيب في مكان آخر',
        'تمديد مواسير نحاس',
        'صيانة تكييف مركزي',
      ],
      hint: 'الخدمة الأساسية — واذكر غيرها في الوصف'),
  SpecField(
      key: 'acUnitType', label: 'نوع المكيف', kind: SpecKind.choice,
      options: <String>[
        'سبليت جداري',
        'شباك',
        'دولابي',
        'مخفي (كونسيلد)',
        'مركزي',
        'كاسيت سقفي',
        'صحراوي',
      ],
      hint: 'لكل نوع طريقة تركيب وتنظيف وسعر مختلف'),
  SpecField(
      key: 'acUnitsCount', label: 'عدد المكيفات', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم مكيفًا تشمله الخدمة — مثال: 3'),
  SpecField(
      key: 'acCapacity', label: 'قدرة المكيف', kind: SpecKind.choice,
      options: <String>['12 ألف وحدة أو أقل', '18 ألف وحدة', '24 ألف وحدة', '30 ألف وحدة فأكثر'],
      hint: 'تجدها على ملصق المكيف — تحدد حجمه وطريقة تركيبه'),
  SpecField(
      key: 'acWorksNow', label: 'المكيف يشتغل حاليًا', kind: SpecKind.boolean,
      hint: 'نعم إن كان يشتغل ولو لم يبرد، ولا إن كان لا يشتغل أبدًا'),
  SpecField(
      key: 'acOutdoorUnitPlace', label: 'مكان الوحدة الخارجية', kind: SpecKind.choice,
      options: <String>['السطح', 'جدار خارجي مرتفع', 'الحوش أو الأرض', 'البلكونة'],
      hint: 'الوحدة على جدار مرتفع تحتاج سلمًا أو حبالًا'),
];

const List<SpecField> _leakDetectionFields = <SpecField>[
  SpecField(
      key: 'leakDetectionSubType', label: 'مكان التسرب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'حمامات أو مطبخ',
        'خزان أرضي',
        'خزان علوي',
        'السطح عند المطر',
        'مسبح',
        'مواسير تحت البلاط',
        'رطوبة جدران أو أسقف',
        'لا أعرف المكان',
      ],
      hint: 'أين تظهر المشكلة — اختر «لا أعرف المكان» إن لم تتأكد'),
  SpecField(
      key: 'leakSigns', label: 'علامات التسرب', kind: SpecKind.multiChoice,
      options: <String>[
        'فاتورة مياه مرتفعة',
        'بقع رطوبة على الجدار',
        'تقشر الدهان',
        'ماء على الأرض',
        'العداد يدور والمحابس مغلقة',
        'الخزان يفرغ بسرعة',
      ],
      hint: 'اختر كل ما تلاحظه — يساعد الفني على اختيار الأجهزة'),
  SpecField(
      key: 'leakRepairWanted', label: 'مطلوب الإصلاح بعد الكشف', kind: SpecKind.boolean,
      hint: 'وإلا فالطلب كشف وتحديد لمكان التسرب فقط'),
  SpecField(
      key: 'leakReportWanted', label: 'مطلوب تقرير مكتوب بالكشف', kind: SpecKind.boolean,
      hint: 'يفيد عند الاعتراض على فاتورة المياه أو مع المالك'),
  _bathroomCount,
];

const List<SpecField> _drainageFields = <SpecField>[
  SpecField(
      key: 'drainageSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'انسداد مغسلة أو مجلى',
        'انسداد كرسي حمام',
        'انسداد بالوعة أرضية',
        'انسداد الخط الرئيسي',
        'شفط بيارة',
        'تنظيف غرف التفتيش',
        'روائح صرف كريهة',
        'تصوير المواسير بالكاميرا',
      ],
      hint: 'المشكلة الأساسية — واذكر غيرها في الوصف'),
  SpecField(
      key: 'drainagePointsCount', label: 'عدد النقاط المسدودة', kind: SpecKind.integer,
      min: 1, max: 100,
      hint: 'كم مغسلة أو كرسيًا أو بالوعة لا تصرف — مثال: 2'),
  SpecField(
      key: 'drainageConnectedTo', label: 'الصرف متصل بـ', kind: SpecKind.choice,
      options: <String>['شبكة الصرف العامة', 'بيارة (خزان صرف)', 'لا أعرف'],
      hint: 'البيارة الممتلئة تحتاج شفطًا بالوايت قبل التسليك'),
  SpecField(
      key: 'drainageOverflowing', label: 'المياه طافحة الآن', kind: SpecKind.boolean,
      hint: 'الطفح يحتاج شفطًا وتنظيفًا بعد التسليك'),
  SpecField(
      key: 'drainageRecurring', label: 'المشكلة تتكرر', kind: SpecKind.boolean,
      hint: 'التكرار قد يعني كسرًا أو ميلًا خاطئًا في الخط'),
];

const List<SpecField> _waterHeaterFields = <SpecField>[
  SpecField(
      key: 'waterHeaterSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب سخان جديد',
        'تبديل سخان قديم',
        'السخان لا يسخن',
        'تسريب من السخان',
        'تبديل مقاومة أو ثرموستات',
        'تنظيف السخان من الترسبات',
        'نقل سخان لمكان آخر',
      ],
      hint: 'العمل أو العطل الأساسي في السخان'),
  SpecField(
      key: 'waterHeaterKind', label: 'نوع السخان', kind: SpecKind.choice,
      options: <String>['كهربائي بخزان', 'فوري', 'مركزي', 'شمسي', 'غاز'],
      hint: 'لكل نوع قطع غيار وطريقة تركيب مختلفة'),
  SpecField(
      key: 'waterHeaterCapacity', label: 'سعة السخان', kind: SpecKind.choice,
      options: <String>['30 لترًا أو أقل', '50 لترًا', '80 لترًا', '100 لتر فأكثر'],
      hint: 'مكتوبة على ملصق السخان — تحدد حجمه ووزنه'),
  SpecField(
      key: 'waterHeatersCount', label: 'عدد السخانات', kind: SpecKind.integer,
      min: 1, max: 100,
      hint: 'كم سخانًا يشمله العمل — مثال: 2'),
  SpecField(
      key: 'waterHeaterPlace', label: 'مكان السخان', kind: SpecKind.choice,
      options: <String>['داخل الحمام', 'فوق السقف المستعار', 'على السطح', 'غرفة الغسيل'],
      hint: 'السخان فوق السقف المستعار يحتاج فتح الجبس للوصول إليه'),
];

const List<SpecField> _appliancesFields = <SpecField>[
  SpecField(
      key: 'appliancesSubType', label: 'نوع الجهاز', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'غسالة ملابس',
        'نشافة',
        'ثلاجة أو فريزر',
        'غسالة صحون',
        'فرن أو طباخ',
        'ميكرويف',
        'برادة ماء',
        'شفاط مطبخ',
      ],
      hint: 'الجهاز المطلوب إصلاحه أو تركيبه — لكل جهاز فنيه'),
  SpecField(
      key: 'applianceService', label: 'المطلوب للجهاز', kind: SpecKind.choice,
      options: <String>['إصلاح عطل', 'تركيب جهاز جديد', 'فك وتركيب', 'صيانة وتنظيف'],
      hint: 'ما يحتاجه الجهاز تحديدًا'),
  SpecField(
      key: 'applianceBrand', label: 'ماركة الجهاز', kind: SpecKind.choice,
      options: <String>[
        'سامسونج',
        'إل جي',
        'بوش',
        'ويرلبول',
        'توشيبا',
        'هيتاشي',
        'أريستون',
        'زانوسي',
      ],
      hint: 'يحضر الفني قطع الغيار المناسبة لماركتك'),
  SpecField(
      key: 'applianceAgeYears', label: 'عمر الجهاز', kind: SpecKind.integer,
      unit: 'سنة', min: 0, max: 50,
      hint: 'تقريبًا — قطع الأجهزة القديمة قد لا تتوفر'),
  SpecField(
      key: 'applianceWorksNow', label: 'الجهاز يشتغل حاليًا', kind: SpecKind.boolean,
      hint: 'نعم إن كان يشتغل ولو بعطل، ولا إن كان لا يشتغل أبدًا'),
];

const List<SpecField> _pumpsTanksFields = <SpecField>[
  SpecField(
      key: 'pumpsTanksSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب مضخة جديدة',
        'إصلاح مضخة لا تعمل',
        'تركيب أو إصلاح غطاس',
        'تركيب عوامة أو حساس',
        'تنظيف وتعقيم خزان',
        'عزل خزان',
        'إصلاح تسريب خزان',
        'تركيب خزان علوي',
        'تركيب مضخة ضغط',
      ],
      hint: 'العمل الأساسي على المضخة أو الخزان'),
  SpecField(
      key: 'tankKind', label: 'نوع الخزان', kind: SpecKind.choice,
      options: <String>['أرضي خرساني', 'علوي فايبر جلاس', 'علوي بلاستيك', 'حديد أو ستانلس'],
      hint: 'الخزان الأرضي يحتاج نزولًا ومعدات أكثر للتنظيف والعزل'),
  SpecField(
      key: 'tankCapacityM3', label: 'سعة الخزان', kind: SpecKind.decimal,
      unit: 'م³', min: 0, max: 100000,
      hint: 'المتر المكعب ألف لتر أو طن ماء تقريبًا — مثال: 20'),
  SpecField(
      key: 'pumpKind', label: 'نوع المضخة', kind: SpecKind.choice,
      options: <String>['دينمو سطحي', 'غطاس', 'مضخة ضغط'],
      hint: 'الغطاس داخل الخزان أو البئر، والسطحي خارجه'),
  SpecField(
      key: 'pumpPower', label: 'قدرة المضخة', kind: SpecKind.choice,
      options: <String>['نصف حصان', 'حصان واحد', 'حصانان فأكثر'],
      hint: 'مكتوبة على لوحة المضخة — تحدد حجم القطع والتمديد'),
  SpecField(
      key: 'tankLastCleaned', label: 'آخر تنظيف للخزان', kind: SpecKind.choice,
      options: <String>['أقل من سنة', 'من سنة إلى سنتين', 'أكثر من سنتين', 'لم يُنظف من قبل'],
      hint: 'الخزان المهمل طويلًا يحتاج وقتًا أطول لإزالة الرواسب'),
];

const List<SpecField> _carpentryFields = <SpecField>[
  SpecField(
      key: 'carpentrySubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب باب خشب',
        'إصلاح أو ضبط باب',
        'تبديل قفل أو كالون',
        'فتح باب مقفل',
        'تبديل مقابض أو مفصلات',
        'إصلاح دولاب أو خزانة',
        'تفصيل رفوف خشب',
        'إصلاح أثاث خشبي',
        'نسخ مفاتيح',
      ],
      hint: 'العمل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'carpentryItemsCount', label: 'عدد الأبواب أو القطع', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم بابًا أو قفلًا أو قطعة يشملها العمل — مثال: 3'),
  SpecField(
      key: 'carpentryDoorMaterial', label: 'مادة الباب', kind: SpecKind.choice,
      options: <String>['خشب طبيعي', 'خشب MDF', 'خشب WPC'],
      hint: 'أبواب WPC شائعة للحمامات لأنها لا تتأثر بالماء'),
  SpecField(
      key: 'carpentryDoorSize', label: 'مقاس الباب', kind: SpecKind.choice,
      options: <String>['مقاس قياسي جاهز', 'تفصيل حسب الفتحة'],
      hint: 'الباب المفصّل على المقاس أعلى سعرًا وأطول مدة'),
];

const List<SpecField> _metalworkFields = <SpecField>[
  SpecField(
      key: 'metalworkSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'باب حديد',
        'حماية نوافذ',
        'درابزين درج أو بلكونة',
        'بوابة خارجية',
        'سلم حديد',
        'شبك أو سياج سور',
        'هيكل أو رفوف حديد',
        'لحام وإصلاح',
      ],
      hint: 'القطعة المطلوب تفصيلها أو تركيبها أو إصلاحها'),
  SpecField(
      key: 'metalKind', label: 'نوع المعدن', kind: SpecKind.choice,
      options: <String>['حديد عادي', 'حديد مشغول بزخرفة', 'ستانلس ستيل'],
      hint: 'الستانلس لا يصدأ وأعلى سعرًا من الحديد'),
  SpecField(
      key: 'metalItemsCount', label: 'عدد القطع', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم بابًا أو نافذة أو قطعة — مثال: 4'),
  SpecField(
      key: 'metalLengthM', label: 'الطول التقريبي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 10000,
      hint: 'طول الدرابزين أو السياج أو عرض البوابة — مثال: 6'),
  SpecField(
      key: 'metalPaintWanted', label: 'مطلوب الدهان بعد التركيب', kind: SpecKind.boolean,
      hint: 'طبقة مانع صدأ ثم اللون النهائي'),
];

const List<SpecField> _aluminumGlassFields = <SpecField>[
  SpecField(
      key: 'aluminumGlassSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'نوافذ ألمنيوم جديدة',
        'إصلاح نافذة أو سحاب',
        'تبديل زجاج مكسور',
        'باب ألمنيوم',
        'كابينة شاور زجاج',
        'مرايا',
        'أبواب أو واجهات سيكوريت',
        'ناموسيات',
        'قواطع زجاج للمكاتب',
      ],
      hint: 'العمل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'glassItemsCount', label: 'عدد القطع', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'كم نافذة أو بابًا أو مرآة يشملها العمل — مثال: 5'),
  SpecField(
      key: 'glassAreaM2', label: 'المساحة التقريبية', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100000,
      hint: 'مجموع مساحات النوافذ أو الزجاج — الطول في العرض'),
  SpecField(
      key: 'aluminumKind', label: 'نوع الألمنيوم', kind: SpecKind.choice,
      options: <String>['قطاع عادي', 'قطاع ثقيل (جامبو)', 'معزول حراريًا'],
      hint: 'المعزول حراريًا يقلل الحرارة والغبار وفاتورة التكييف'),
  SpecField(
      key: 'glassKind', label: 'نوع الزجاج', kind: SpecKind.choice,
      options: <String>['عادي', 'سيكوريت مقسّى', 'دبل جلاس عازل', 'عاكس أو ملون'],
      hint: 'الدبل جلاس طبقتان تعزلان الحرارة والصوت'),
];

const List<SpecField> _furnitureAssemblyFields = <SpecField>[
  SpecField(
      key: 'furnitureAssemblySubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب أثاث جديد',
        'فك أثاث للنقل',
        'تركيب أثاث بعد النقل',
        'فك وإعادة تركيب',
        'تعليق رفوف أو لوحات',
        'تثبيت أثاث بالجدار',
      ],
      hint: 'تركيب أو فك أو تثبيت — يحدد الوقت والعدة'),
  SpecField(
      key: 'furnitureItems', label: 'القطع المطلوبة', kind: SpecKind.multiChoice,
      options: <String>[
        'غرفة نوم كاملة',
        'دولاب ملابس',
        'سرير',
        'طاولة طعام',
        'مكتب',
        'مكتبة أو رفوف',
        'غرفة أطفال',
        'أثاث مكتبي',
      ],
      hint: 'اختر كل أنواع القطع التي يشملها العمل'),
  SpecField(
      key: 'furniturePiecesCount', label: 'عدد القطع', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'كل دولاب أو سرير أو طاولة قطعة — مثال: 5'),
  SpecField(
      key: 'furnitureNewInBoxes', label: 'الأثاث جديد في كراتينه', kind: SpecKind.boolean,
      hint: 'القطع الجديدة مع دليل التركيب أسرع تركيبًا'),
];

const List<SpecField> _curtainsFields = <SpecField>[
  SpecField(
      key: 'curtainsSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تفصيل ستائر جديدة',
        'تركيب ستائر جاهزة',
        'تركيب سكك أو مجاري',
        'ستائر كهربائية بالريموت',
        'تبديل قماش قديم',
        'فك وتركيب بعد الغسيل',
        'إصلاح ستارة أو مجرى',
      ],
      hint: 'تفصيل أو تركيب أو إصلاح — يحدد القماش والعمل'),
  SpecField(
      key: 'curtainKinds', label: 'نوع الستائر', kind: SpecKind.multiChoice,
      options: <String>['قماش عادي', 'بلاك آوت', 'شيفون شفاف', 'رول', 'زيبرا', 'شتر'],
      hint: 'البلاك آوت يحجب الضوء كاملًا — اختر كل ما تريده'),
  SpecField(
      key: 'curtainWindowsCount', label: 'عدد النوافذ', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'كل نافذة أو فتحة تحتاج ستارة — مثال: 6'),
  SpecField(
      key: 'curtainTotalWidthM', label: 'مجموع عرض النوافذ', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 10000,
      hint: 'اجمع عرض كل النوافذ بالمتر — يُحسب القماش منه'),
  _heightM,
];

const List<SpecField> _satelliteTvFields = <SpecField>[
  SpecField(
      key: 'satelliteTvSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تعليق شاشة على الجدار',
        'تركيب دش جديد',
        'ضبط وتوجيه الدش',
        'برمجة رسيفر وقنوات',
        'تمديد كيابل وتوزيع',
        'دش مركزي لعمارة',
        'تركيب مسرح منزلي',
      ],
      hint: 'العمل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'satelliteDevicesCount', label: 'عدد الشاشات أو الأجهزة', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'كم شاشة أو رسيفرًا أو دشًا يشملها العمل — مثال: 2'),
  SpecField(
      key: 'tvScreenSize', label: 'مقاس الشاشة', kind: SpecKind.choice,
      options: <String>['أقل من 50 بوصة', 'من 50 إلى 65 بوصة', 'أكثر من 65 بوصة'],
      hint: 'الشاشة الكبيرة تحتاج حاملًا أقوى وشخصين للتعليق'),
  SpecField(
      key: 'tvWallKind', label: 'نوع الجدار', kind: SpecKind.choice,
      options: <String>['خرسانة أو بلوك', 'جبس بورد', 'رخام أو حجر'],
      hint: 'جدار الجبس بورد يحتاج تثبيتًا خاصًا يتحمل الوزن'),
  SpecField(
      key: 'tvHideCables', label: 'إخفاء الأسلاك داخل الجدار', kind: SpecKind.boolean,
      hint: 'يحتاج قصًّا وتمديدًا داخل الجدار ويضاف للسعر'),
];

// --- service family: priced by the area and the crew

const List<SpecField> _cleaningFields = <SpecField>[
  SpecField(
      key: 'cleaningSubType', label: 'نوع التنظيف المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تنظيف شامل لمنزل',
        'تنظيف بعد التشطيب',
        'تنظيف عند الإخلاء أو السكن',
        'تنظيف كنب ومجالس',
        'تنظيف سجاد وموكيت',
        'تنظيف ستائر',
        'تنظيف زجاج وواجهات',
        'تنظيف مكتب أو محل',
        'تنظيف وتعقيم خزان',
        'تنظيف مطبخ وإزالة دهون',
      ],
      hint: 'نوع التنظيف الأساسي — يحدد العمال والمعدات والمواد'),
  _roomsCount,
  _bathroomCount,
  SpecField(
      key: 'cleaningSofaSeats', label: 'عدد مقاعد الكنب', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'تنظيف الكنب يُسعّر بالمقعد — الكنبة الثلاثية 3 مقاعد'),
  SpecField(
      key: 'cleaningWorkersCount', label: 'عدد العمال المطلوب', kind: SpecKind.integer,
      min: 1, max: 100,
      hint: 'اتركه فارغًا ليحدده المقاول حسب المساحة'),
  SpecField(
      key: 'cleaningHours', label: 'عدد ساعات العمل', kind: SpecKind.integer,
      unit: 'ساعة', min: 1, max: 24,
      hint: 'للتنظيف بالساعة — مثال: 4'),
];

const List<SpecField> _pestControlFields = <SpecField>[
  SpecField(
      key: 'pestControlSubType', label: 'المطلوب مكافحته', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'صراصير',
        'بق الفراش',
        'نمل أبيض (أرضة)',
        'نمل عادي',
        'فئران وقوارض',
        'عقارب وثعابين',
        'ناموس وذباب',
        'رش وقائي عام',
      ],
      hint: 'الحشرة الأساسية — لكل حشرة مبيد وطريقة رش مختلفة'),
  SpecField(
      key: 'pestSpread', label: 'مدى الانتشار', kind: SpecKind.choice,
      options: <String>['قليل في بدايته', 'متوسط', 'منتشر بكثرة'],
      hint: 'الانتشار الكبير يحتاج أكثر من زيارة غالبًا'),
  SpecField(
      key: 'pestAreas', label: 'أماكن الرش', kind: SpecKind.multiChoice,
      options: <String>[
        'المطبخ',
        'دورات المياه',
        'غرف النوم',
        'الحوش أو الحديقة',
        'السطح',
        'المستودع',
      ],
      hint: 'اختر كل الأماكن التي تظهر فيها الحشرات'),
  _roomsCount,
  SpecField(
      key: 'pestKidsOrPets', label: 'يوجد أطفال أو حيوانات أليفة', kind: SpecKind.boolean,
      hint: 'ليُستخدم مبيد آمن ويُحدد وقت العودة إلى المكان'),
  SpecField(
      key: 'pestCanVacate', label: 'يمكن مغادرة المكان بعد الرش', kind: SpecKind.boolean,
      hint: 'بعض المبيدات تحتاج إخلاء المكان ساعات بعد الرش'),
];

const List<SpecField> _poolCareFields = <SpecField>[
  SpecField(
      key: 'poolCareSubType', label: 'نوع الخدمة المطلوبة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تنظيف وتعقيم',
        'معالجة ماء أخضر أو عكر',
        'صيانة المضخة أو الفلتر',
        'إصلاح تسريب',
        'تبديل رمل الفلتر',
        'ترميم بلاط أو موزاييك',
        'إصلاح الإنارة',
        'تفريغ وتعبئة المسبح',
      ],
      hint: 'الخدمة الأساسية — واذكر غيرها في الوصف'),
  SpecField(
      key: 'poolKind', label: 'نوع المسبح', kind: SpecKind.choice,
      options: <String>['خرساني مبلط', 'فايبر جلاس جاهز', 'فوق الأرض'],
      hint: 'لكل نوع مواد تنظيف وإصلاح مختلفة'),
  SpecField(
      key: 'poolAreaM2', label: 'مساحة المسبح', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 10000,
      hint: 'الطول في العرض بالمتر — مثال: 32'),
  SpecField(
      key: 'poolPumpWorks', label: 'المضخة تعمل حاليًا', kind: SpecKind.boolean,
      hint: 'يساعد الفني على معرفة ما يحتاجه قبل الزيارة'),
  SpecField(
      key: 'poolVisitsPerMonth', label: 'عدد الزيارات في الشهر', kind: SpecKind.integer,
      min: 1, max: 31,
      hint: 'لعقد الصيانة الدورية — مثال: 4 زيارات'),
];

const List<SpecField> _gardenCareFields = <SpecField>[
  SpecField(
      key: 'gardenCareSubType', label: 'نوع الخدمة المطلوبة', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'قص العشب وتنظيف الحديقة',
        'تقليم أشجار',
        'تكريب وتنظيف النخيل',
        'إصلاح شبكة الري',
        'تركيب مؤقت ري آلي',
        'تسميد ورش آفات',
        'زراعة نباتات وأشجار',
        'تركيب أو تبديل عشب',
      ],
      hint: 'الخدمة الأساسية — واذكر غيرها في الوصف'),
  SpecField(
      key: 'palmTreesCount', label: 'عدد النخيل', kind: SpecKind.integer,
      min: 0, max: 10000,
      hint: 'تكريب النخل يُسعّر غالبًا بالنخلة — مثال: 5'),
  SpecField(
      key: 'gardenTreesCount', label: 'عدد الأشجار', kind: SpecKind.integer,
      min: 0, max: 10000,
      hint: 'الأشجار المطلوب تقليمها أو العناية بها — مثال: 10'),
  SpecField(
      key: 'lawnKind', label: 'نوع العشب', kind: SpecKind.choice,
      options: <String>['عشب طبيعي', 'عشب صناعي', 'لا يوجد عشب'],
      hint: 'الطبيعي يحتاج قصًّا وتسميدًا، والصناعي تنظيفًا وتمشيطًا'),
  SpecField(
      key: 'irrigationKind', label: 'نظام الري الحالي', kind: SpecKind.choice,
      options: <String>['تنقيط', 'رشاشات', 'ري يدوي', 'لا يوجد'],
      hint: 'يحدد ما يحتاجه الفني لإصلاح الري أو تشغيله'),
  SpecField(
      key: 'gardenWasteRemoval', label: 'نقل المخلفات الزراعية', kind: SpecKind.boolean,
      hint: 'نقل الأغصان والعشب المقصوص خارج الموقع'),
];

// --- technical family: a system installed in a building

const List<SpecField> _cctvFields = <SpecField>[
  SpecField(
      key: 'cctvSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب نظام جديد',
        'إضافة كاميرات لنظام قائم',
        'إصلاح كاميرات أو تسجيل',
        'ربط المشاهدة بالجوال',
        'تبديل جهاز التسجيل',
        'إنذار ضد السرقة',
        'نقل كاميرات لمكان آخر',
      ],
      hint: 'تركيب جديد أو إضافة أو إصلاح لنظام موجود'),
  SpecField(
      key: 'cctvCamerasCount', label: 'عدد الكاميرات', kind: SpecKind.integer,
      min: 1, max: 2000,
      hint: 'الداخلية والخارجية معًا — مثال: 8'),
  SpecField(
      key: 'cctvPlacement', label: 'مكان الكاميرات', kind: SpecKind.choice,
      options: <String>['داخلية فقط', 'خارجية فقط', 'داخلية وخارجية'],
      hint: 'الخارجية تتحمل الشمس والغبار وأعلى سعرًا'),
  SpecField(
      key: 'cctvResolution', label: 'دقة الكاميرا', kind: SpecKind.choice,
      options: <String>['2 ميجا', '4 ميجا', '5 ميجا', '8 ميجا فأعلى'],
      hint: 'الدقة الأعلى أوضح للوجوه واللوحات وأغلى سعرًا'),
  SpecField(
      key: 'cctvRecordingKept', label: 'مدة حفظ التسجيلات', kind: SpecKind.choice,
      options: <String>['أسبوع', 'شهر', '3 أشهر', 'أكثر من 3 أشهر'],
      hint: 'تحدد سعة القرص في جهاز التسجيل'),
  SpecField(
      key: 'cctvMobileView', label: 'المشاهدة من الجوال', kind: SpecKind.boolean,
      hint: 'مشاهدة الكاميرات مباشرة من تطبيق على جوالك'),
];

const List<SpecField> _fireSafetyFields = <SpecField>[
  SpecField(
      key: 'fireSafetySubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'نظام إنذار حريق',
        'رشاشات إطفاء (سبرنكلر)',
        'طفايات حريق وتعبئتها',
        'صيانة نظام قائم',
        'تجهيز لشهادة الدفاع المدني',
        'إضاءة طوارئ ولوحات خروج',
        'إطفاء بالغاز (FM200)',
        'مضخات وشبكة حريق',
        'كواشف دخان منزلية',
      ],
      hint: 'النظام أو العمل الأساسي — واذكر غيره في الوصف'),
  SpecField(
      key: 'fireSystemNow', label: 'النظام الحالي', kind: SpecKind.choice,
      options: <String>['لا يوجد نظام', 'يوجد نظام يعمل', 'يوجد نظام معطل'],
      hint: 'يحدد إن كان العمل تركيبًا جديدًا أم صيانة'),
  SpecField(
      key: 'fireDevicesCount', label: 'عدد الكواشف أو الرشاشات', kind: SpecKind.integer,
      min: 1, max: 10000,
      hint: 'اتركه فارغًا إن لم تعرف ليحسبه الفني من المخطط'),
  SpecField(
      key: 'fireExtinguishersCount', label: 'عدد الطفايات', kind: SpecKind.integer,
      min: 1, max: 10000,
      hint: 'للتوريد أو التعبئة — مثال: 6'),
  SpecField(
      key: 'fireCivilDefenseApproval', label: 'مطلوب اعتماد الدفاع المدني', kind: SpecKind.boolean,
      hint: 'تنفيذ مطابق لاشتراطات الدفاع المدني ليُعتمد عند الفحص'),
];

const List<SpecField> _networksFields = <SpecField>[
  SpecField(
      key: 'networksSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تقوية الواي فاي',
        'تمديد نقاط شبكة',
        'تركيب راوتر أو مقويات',
        'تمديد ألياف داخل المبنى',
        'تركيب كبينة شبكة',
        'سنترال وهواتف',
        'إصلاح عطل في الشبكة',
        'ربط مبانٍ لاسلكيًا',
      ],
      hint: 'العمل الأساسي — واذكر بقية الأعمال في الوصف'),
  SpecField(
      key: 'networkPointsCount', label: 'عدد النقاط أو الأجهزة', kind: SpecKind.integer,
      min: 1, max: 5000,
      hint: 'نقاط الشبكة أو أجهزة الواي فاي المطلوبة — مثال: 10'),
  SpecField(
      key: 'networkCableRoute', label: 'طريقة التمديد', kind: SpecKind.choice,
      options: <String>['مخفي داخل الجدار أو السقف', 'ظاهر داخل قنوات', 'لاسلكي بلا تمديد'],
      hint: 'التمديد المخفي أنظف شكلًا لكنه يحتاج وقتًا أطول'),
  SpecField(
      key: 'networkInternetLine', label: 'خط الإنترنت الحالي', kind: SpecKind.choice,
      options: <String>['ألياف ضوئية', 'شريحة أو راوتر جوال', 'لا يوجد خط بعد'],
      hint: 'يحدد الأجهزة المناسبة لتوزيع الإنترنت'),
];

const List<SpecField> _intercomSmartFields = <SpecField>[
  SpecField(
      key: 'intercomSmartSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'انتركم صوت وصورة',
        'انتركم لعمارة',
        'جهاز بصمة أو حضور',
        'قفل ذكي للباب',
        'تحكم ذكي بالإنارة',
        'ستائر ذكية',
        'منزل ذكي متكامل',
        'إصلاح انتركم قائم',
      ],
      hint: 'النظام الأساسي المطلوب — واذكر غيره في الوصف'),
  SpecField(
      key: 'intercomSmartPointsCount', label: 'عدد الأجهزة أو النقاط', kind: SpecKind.integer,
      min: 1, max: 5000,
      hint: 'شاشات الانتركم أو المفاتيح الذكية أو الأقفال — مثال: 6'),
  SpecField(
      key: 'intercomEntrancesCount', label: 'عدد المداخل', kind: SpecKind.integer,
      min: 1, max: 100,
      hint: 'الأبواب التي يُركب عليها انتركم أو قفل أو بصمة'),
  SpecField(
      key: 'smartControlBy', label: 'طريقة التحكم', kind: SpecKind.multiChoice,
      options: <String>['تطبيق الجوال', 'الأوامر الصوتية', 'شاشة تحكم جدارية'],
      hint: 'اختر كل الطرق التي تريد التحكم بها'),
  SpecField(
      key: 'smartWiringReady', label: 'توجد تمديدات جاهزة', kind: SpecKind.boolean,
      hint: 'الأسلاك الممدودة مسبقًا تقلل التكسير والتكلفة'),
];

const List<SpecField> _solarFields = <SpecField>[
  SpecField(
      key: 'solarSubType', label: 'نوع النظام المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'نظام مربوط بالشبكة',
        'نظام مستقل ببطاريات',
        'نظام هجين',
        'سخان ماء شمسي',
        'إنارة شمسية خارجية',
        'مضخة ماء شمسية',
        'تنظيف وصيانة الألواح',
        'إضافة بطاريات لنظام قائم',
      ],
      hint: 'المربوط يخفض الفاتورة، والمستقل يعمل بلا كهرباء عامة'),
  SpecField(
      key: 'solarMonthlyBill', label: 'متوسط فاتورة الكهرباء الشهرية', kind: SpecKind.decimal,
      unit: 'ريال', min: 0, max: 10000000,
      hint: 'من فاتورتك — يحدد حجم النظام المناسب لاستهلاكك'),
  SpecField(
      key: 'solarCapacityKw', label: 'قدرة النظام المطلوبة', kind: SpecKind.decimal,
      unit: 'كيلوواط', min: 0, max: 100000,
      hint: 'اتركه فارغًا ليقترحه الفني من فاتورتك — مثال: 10'),
  SpecField(
      key: 'solarMountSurface', label: 'مكان تركيب الألواح', kind: SpecKind.choice,
      options: <String>['سطح خرساني', 'سقف هنجر أو مظلة', 'على الأرض', 'مظلة سيارات'],
      hint: 'يحدد نوع الحوامل وطريقة التثبيت'),
  SpecField(
      key: 'solarBatteries', label: 'مطلوب بطاريات تخزين', kind: SpecKind.boolean,
      hint: 'لتشغيل الأجهزة ليلًا أو عند انقطاع الكهرباء'),
  // Asked, and sent, only after a yes to the batteries ([SpecField.whenTrue]); optional.
  SpecField(
      key: 'solarBackupHours', label: 'ساعات التشغيل من البطاريات', kind: SpecKind.integer,
      unit: 'ساعة', min: 1, max: 72, whenTrue: 'solarBatteries',
      hint: 'كم ساعة تريد أن تعمل الأجهزة بلا شمس — مثال: 6'),
];

const List<SpecField> _elevatorsFields = <SpecField>[
  SpecField(
      key: 'elevatorsSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تركيب مصعد جديد',
        'إصلاح عطل',
        'تحديث مصعد قديم',
        'تجديد الكابينة والأبواب',
        'مصعد منزلي',
        'مصعد بضائع',
        'مصعد طعام',
        'سلم أو ممشى كهربائي',
      ],
      hint: 'تركيب جديد أو إصلاح أو تحديث — يحدد الفنيين والقطع'),
  SpecField(
      key: 'elevatorCapacity', label: 'حمولة المصعد', kind: SpecKind.choice,
      options: <String>['4 أشخاص', '6 أشخاص', '8 أشخاص', 'أكثر من 8 أشخاص'],
      hint: 'عدد الركاب في المرة الواحدة — يحدد مقاس الكابينة'),
  SpecField(
      key: 'elevatorShaft', label: 'بئر المصعد', kind: SpecKind.choice,
      options: <String>['مبني وجاهز', 'يحتاج بناء', 'مصعد خارجي بهيكل'],
      hint: 'الفتحة الرأسية التي يتحرك فيها المصعد'),
  SpecField(
      key: 'elevatorOrigin', label: 'منشأ المصعد المفضل', kind: SpecKind.choice,
      options: <String>['أوروبي', 'تركي', 'صيني', 'حسب توصية الشركة'],
      hint: 'يختلف السعر وتوفر قطع الغيار كثيرًا بحسب المنشأ'),
  SpecField(
      key: 'elevatorWorksNow', label: 'المصعد يعمل حاليًا', kind: SpecKind.boolean,
      hint: 'للإصلاح — يساعد الفني على تشخيص العطل قبل الزيارة'),
];

const List<SpecField> _generatorsFields = <SpecField>[
  SpecField(
      key: 'generatorsSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'توريد وتركيب مولد',
        'تأجير مولد مؤقت',
        'إصلاح عطل',
        'صيانة وتبديل زيت وفلاتر',
        'لوحة تحويل تلقائي (ATS)',
        'نقل مولد وإعادة تركيبه',
      ],
      hint: 'تركيب أو تأجير أو صيانة — يحدد المعدات والسعر'),
  SpecField(
      key: 'generatorKva', label: 'قدرة المولد', kind: SpecKind.decimal,
      unit: 'KVA', min: 0, max: 100000,
      hint: 'مكتوبة على لوحة المولد — مثال: 100'),
  SpecField(
      key: 'generatorFuel', label: 'نوع الوقود', kind: SpecKind.choice,
      options: <String>['ديزل', 'بنزين', 'غاز'],
      hint: 'الديزل للمولدات الكبيرة، والبنزين للصغيرة غالبًا'),
  SpecField(
      key: 'generatorUse', label: 'استخدام المولد', kind: SpecKind.choice,
      options: <String>['احتياطي عند الانقطاع', 'تشغيل دائم', 'موقع عمل مؤقت'],
      hint: 'التشغيل الدائم يحتاج مولدًا أكبر وصيانة أكثر'),
  SpecField(
      key: 'generatorSilent', label: 'مطلوب مولد صامت', kind: SpecKind.boolean,
      hint: 'بكاتم صوت للأحياء السكنية والمستشفيات'),
];

const List<SpecField> _gasFields = <SpecField>[
  SpecField(
      key: 'gasSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تمديد غاز مركزي',
        'تمديد خط لمطبخ',
        'تركيب خزان غاز',
        'كشف تسرب غاز',
        'تبديل منظم أو صمام',
        'غاز لمطعم أو مطبخ تجاري',
        'صيانة شبكة قائمة',
      ],
      hint: 'العمل الأساسي على تمديدات الغاز'),
  SpecField(
      key: 'gasSource', label: 'مصدر الغاز', kind: SpecKind.choice,
      options: <String>['أسطوانات', 'خزان أرضي', 'خزان علوي'],
      hint: 'من أين يصل الغاز إلى المطبخ أو المبنى'),
  SpecField(
      key: 'gasPointsCount', label: 'عدد نقاط الغاز', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'كل موقد أو فرن أو سخان غاز نقطة — مثال: 3'),
  SpecField(
      key: 'gasPipeLengthM', label: 'طول التمديد التقريبي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 10000,
      hint: 'المسافة من مصدر الغاز إلى المطبخ بالمتر — مثال: 15'),
  SpecField(
      key: 'gasSmellNow', label: 'توجد رائحة غاز الآن', kind: SpecKind.boolean,
      hint: 'إن وجدت فأغلق المحبس وافتح النوافذ ولا تشعل نارًا'),
];

const List<SpecField> _automaticDoorsFields = <SpecField>[
  SpecField(
      key: 'automaticDoorsSubType', label: 'نوع الباب أو العمل', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'باب كراج قلاب',
        'باب كراج سكشن',
        'رول شتر',
        'بوابة سحاب بمحرك',
        'بوابة مفصلية بمحرك',
        'باب زجاج أوتوماتيك',
        'حاجز مواقف (بارير)',
        'إصلاح محرك أو ريموت',
      ],
      hint: 'الباب المطلوب تركيبه أو إصلاحه — لكل نوع محركه'),
  SpecField(
      key: 'autoDoorsCount', label: 'عدد الأبواب', kind: SpecKind.integer,
      min: 1, max: 200,
      hint: 'كم بابًا أو بوابة يشملها العمل — مثال: 1'),
  SpecField(
      key: 'autoDoorWidthM', label: 'عرض الباب', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100,
      hint: 'عرض الفتحة بالمتر — مثال: 5'),
  _heightM,
  SpecField(
      key: 'autoDoorExisting', label: 'يوجد باب قائم يُركب عليه المحرك', kind: SpecKind.boolean,
      hint: 'تحويل الباب اليدوي إلى أوتوماتيكي أقل تكلفة غالبًا'),
];

const List<SpecField> _coldRoomsFields = <SpecField>[
  SpecField(
      key: 'coldRoomsSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'غرفة تبريد جديدة',
        'غرفة تجميد جديدة',
        'غرفة تبريد وتجميد',
        'إصلاح عطل',
        'تعبئة فريون وصيانة',
        'تبديل كمبروسر أو وحدة',
        'نقل غرفة قائمة',
        'ثلاجة عرض للمحل',
      ],
      hint: 'غرفة جديدة أو إصلاح أو صيانة لغرفة قائمة'),
  SpecField(
      key: 'coldRoomsCount', label: 'عدد غرف التبريد', kind: SpecKind.integer,
      min: 1, max: 100,
      hint: 'كم غرفة يشملها العمل — مثال: 1'),
  SpecField(
      key: 'coldRoomStores', label: 'ما يُحفظ في الغرفة', kind: SpecKind.multiChoice,
      options: <String>[
        'خضار وفواكه',
        'لحوم ودواجن',
        'أسماك',
        'ألبان وأجبان',
        'مجمدات وآيس كريم',
        'أدوية',
        'تمور',
      ],
      hint: 'يحدد درجة الحرارة وقوة الوحدة المطلوبة'),
  SpecField(
      key: 'coldRoomPlace', label: 'مكان الغرفة', kind: SpecKind.choice,
      options: <String>['داخل مبنى', 'خارج المبنى تحت مظلة', 'خارج المبنى مكشوفة'],
      hint: 'الغرفة المكشوفة للشمس تحتاج عزلًا وسقفًا إضافيًا'),
  SpecField(
      key: 'coldRoomWorksNow', label: 'الغرفة تعمل حاليًا', kind: SpecKind.boolean,
      hint: 'للإصلاح — يساعد الفني على معرفة العطل وإحضار القطع'),
];

// --- professional family: engineering, survey, rental and labour

const List<SpecField> _siteSupervisionFields = <SpecField>[
  SpecField(
      key: 'siteSupervisionSubType', label: 'نوع الإشراف المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'إشراف كامل حتى التسليم',
        'إشراف على العظم',
        'إشراف على التشطيب',
        'استلام مراحل محددة',
        'مكتب مشرف لرخصة البناء',
        'فحص مبنى قبل الشراء',
        'تقرير فني لمشكلة قائمة',
      ],
      hint: 'ما الذي يتابعه المهندس ومتى ينتهي دوره'),
  _buildingSubType,
  SpecField(
      key: 'supervisionStage', label: 'مرحلة المشروع الآن', kind: SpecKind.choice,
      options: <String>['لم يبدأ التنفيذ', 'الحفر والأساسات', 'العظم', 'التشطيب', 'شبه مكتمل'],
      hint: 'من أين يبدأ المشرف متابعة العمل'),
  SpecField(
      key: 'supervisionDisciplines', label: 'التخصصات المطلوبة', kind: SpecKind.multiChoice,
      options: <String>['مدني وإنشائي', 'معماري', 'كهرباء', 'ميكانيكا وتكييف', 'سباكة'],
      hint: 'اختر كل التخصصات التي يتابعها المكتب'),
  SpecField(
      key: 'supervisionContractorSigned', label: 'يوجد مقاول متعاقد معه', kind: SpecKind.boolean,
      hint: 'إن لم يوجد بعد يمكن للمشرف مراجعة العروض والعقد'),
  SpecField(
      key: 'supervisionReports', label: 'التقارير المطلوبة', kind: SpecKind.choice,
      options: <String>['بعد كل زيارة', 'أسبوعية', 'شهرية'],
      hint: 'كم مرة يرسل لك المشرف تقريرًا مكتوبًا عن سير العمل'),
];

const List<SpecField> _interiorDesignFields = <SpecField>[
  SpecField(
      key: 'interiorDesignSubType', label: 'المكان المطلوب تصميمه', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'فيلا كاملة',
        'شقة كاملة',
        'غرف محددة',
        'مجلس أو صالة',
        'مطبخ',
        'غرفة نوم',
        'محل أو معرض',
        'مكتب أو شركة',
        'مطعم أو كافيه',
        'عيادة أو صالون',
      ],
      hint: 'المساحة التي يصممها المصمم — تحدد عدد اللوحات والمدة'),
  SpecField(
      key: 'interiorStyle', label: 'الطراز المفضل', kind: SpecKind.choice,
      options: <String>[
        'مودرن',
        'كلاسيك',
        'نيو كلاسيك',
        'نجدي أو تراثي',
        'بسيط (مينيمال)',
        'حسب اقتراح المصمم',
      ],
      hint: 'الطابع العام للتصميم — ويمكنك إرفاق صور للإلهام'),
  _roomsCount,
  _finishLevel,
  SpecField(
      key: 'interiorFurnishing', label: 'مطلوب اختيار الأثاث والإكسسوارات', kind: SpecKind.boolean,
      hint: 'يحدد المصمم القطع وألوانها وأماكن شرائها'),
];

const List<SpecField> _surveyingFields = <SpecField>[
  SpecField(
      key: 'surveyingSubType', label: 'نوع العمل المساحي', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'رفع مساحي للأرض',
        'تحديد وتثبيت الحدود',
        'مناسيب وكنتور',
        'توقيع المبنى على الأرض',
        'كروكي موقع',
        'تقرير مساحي لتحديث الصك',
        'رفع مبنى قائم',
        'حساب كميات حفر وردم',
      ],
      hint: 'ما الذي يقيسه المساح ويسلمه لك'),
  _landArea,
  SpecField(
      key: 'surveyPlotsCount', label: 'عدد قطع الأرض', kind: SpecKind.integer,
      min: 1, max: 10000,
      hint: 'كم قطعة يشملها العمل — مثال: 1'),
  SpecField(
      key: 'surveyTerrain', label: 'طبيعة الأرض', kind: SpecKind.choice,
      options: <String>['مستوية', 'منحدرة', 'جبلية أو صخرية', 'فيها مبانٍ قائمة'],
      hint: 'الأرض الوعرة أو المبنية تحتاج وقتًا أطول للرفع'),
  SpecField(
      key: 'surveyDeedAvailable', label: 'يتوفر صك الأرض', kind: SpecKind.boolean,
      hint: 'يطابق المساح الحدود والأطوال على ما في الصك'),
];

const List<SpecField> _soilTestingFields = <SpecField>[
  SpecField(
      key: 'soilTestingSubType', label: 'نوع الفحص المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'جسات وتقرير تربة',
        'اختبار دك التربة',
        'اختبار مكعبات الخرسانة',
        'فحص خرسانة مبنى قائم',
        'اختبار حديد التسليح',
        'اختبار مواد البناء',
      ],
      hint: 'فحص قبل البناء أو أثناءه أو لمبنى قائم'),
  _buildingSubType,
  _landArea,
  SpecField(
      key: 'soilPlannedFloors', label: 'عدد أدوار المبنى المخطط', kind: SpecKind.integer,
      min: 1, max: 100,
      hint: 'يحدد عمق الجسات وعددها — مثال: 3'),
  SpecField(
      key: 'soilBoreholesCount', label: 'عدد الجسات المطلوبة', kind: SpecKind.integer,
      min: 1, max: 500,
      hint: 'اتركه فارغًا ليحدده المختبر حسب المساحة'),
  SpecField(
      key: 'labSamplesCount', label: 'عدد العينات', kind: SpecKind.integer,
      min: 1, max: 5000,
      hint: 'لاختبار المكعبات أو المواد — مثال: 6'),
];

const List<SpecField> _scaffoldingRentalFields = <SpecField>[
  SpecField(
      key: 'scaffoldingRentalSubType', label: 'المطلوب للإيجار', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'سقالات واجهات',
        'سقالة متحركة بعجلات',
        'شدات معدنية للأسقف',
        'جكات ودعامات',
        'سقالة معلقة (جندولة)',
        'سقالات كب لوك',
        'ألواح ومماشي سقالة',
      ],
      hint: 'السقالة أو الشدة المطلوبة — لكل نوع سعر إيجار'),
  _heightM,
  SpecField(
      key: 'scaffoldLengthM', label: 'طول الواجهة أو الجدار', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 10000,
      hint: 'الطول المطلوب تغطيته بالسقالات بالمتر — مثال: 20'),
  SpecField(
      key: 'scaffoldSlabAreaM2', label: 'مساحة السقف المطلوب شدّه', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 1000000,
      hint: 'للشدات والجكات: مساحة السقف بالمتر المربع'),
  SpecField(
      key: 'scaffoldSafetyNet', label: 'مطلوب شبك أمان', kind: SpecKind.boolean,
      hint: 'شبك حول السقالة يمنع سقوط المواد على المارة'),
];

const List<SpecField> _wasteRemovalFields = <SpecField>[
  SpecField(
      key: 'wasteRemovalSubType', label: 'نوع المخلفات', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'مخلفات بناء وتكسير',
        'أتربة وردم',
        'مخلفات تشطيب وكراتين',
        'أثاث وأغراض قديمة',
        'مخلفات زراعية وأشجار',
        'سكراب حديد وخردة',
        'تنظيف أرض فضاء',
      ],
      hint: 'المخلفات الأساسية — تحدد السيارة والمردم المسموح'),
  SpecField(
      key: 'wasteLoadsCount', label: 'عدد النقلات التقريبي', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'النقلة حمولة قلاب أو دينا واحدة — مثال: 3'),
  SpecField(
      key: 'wasteVehicle', label: 'السيارة المناسبة', kind: SpecKind.choice,
      options: <String>['دينا', 'قلاب', 'حاوية تُترك بالموقع', 'حسب الكمية'],
      hint: 'الحاوية تبقى في الموقع أيامًا وتُرفع ممتلئة'),
  SpecField(
      key: 'wasteGathered', label: 'حالة المخلفات', kind: SpecKind.choice,
      options: <String>['مجمعة في مكان واحد', 'في أكياس', 'متفرقة تحتاج تجميعًا'],
      hint: 'التجميع والتعبئة يضيفان عمالًا ووقتًا'),
  SpecField(
      key: 'wasteManualLoading', label: 'يحتاج تحميلًا يدويًا من داخل المبنى', kind: SpecKind.boolean,
      hint: 'حمل المخلفات من الأدوار أو الغرف إلى السيارة'),
];

const List<SpecField> _labourHireFields = <SpecField>[
  SpecField(
      key: 'labourHireSubType', label: 'نوع العمل المطلوب', kind: SpecKind.choice,
      required: true,
      options: <String>[
        'تحميل وتنزيل',
        'نظافة موقع',
        'مساعدة بنّاء أو فني',
        'حفر يدوي',
        'نقل مواد داخل الموقع',
        'تكسير يدوي',
        'أعمال زراعية',
      ],
      hint: 'العمل الذي سيقوم به العمال — يحدد عددهم وأجرتهم'),
  SpecField(
      key: 'labourWorkersCount', label: 'عدد العمال المطلوب', kind: SpecKind.integer,
      min: 1, max: 1000,
      hint: 'كم عاملًا تحتاج في اليوم — مثال: 4'),
  SpecField(
      key: 'labourHoursPerDay', label: 'ساعات العمل في اليوم', kind: SpecKind.integer,
      unit: 'ساعة', min: 1, max: 16,
      hint: 'يوم العمل المعتاد 8 ساعات'),
  SpecField(
      key: 'labourTransportBy', label: 'نقل العمال إلى الموقع على', kind: SpecKind.choice,
      options: <String>['المقاول', 'صاحب العمل'],
      hint: 'من يوصل العمال من سكنهم إلى الموقع ويعيدهم'),
  SpecField(
      key: 'labourToolsBy', label: 'العدة والأدوات على', kind: SpecKind.choice,
      options: <String>['المقاول', 'صاحب العمل'],
      hint: 'مثل المجارف والعربات وأدوات التكسير'),
];

// --- which shared questions a service asks ([ProjectTypeSpec.shared]) — keys of kProjectCommonFields, kSiteFields,
// kTimelineFields and the contract blocks. Every list asks at least one question of each of the four sections, for
// every scope its types offer (project_schema_test.dart).

/// A technician's visit to a home or a building: plumbing, electricity, air conditioning, appliances, carpentry…
/// Not asked: drawings, the decision maker, road and truck access, storage, permits, staged payments, the contractor's
/// papers, and the materials question the scope has already answered.
const List<String> _homeVisitShared = <String>[
  'propertyKind', 'propertyStatus',
  'floorLevel', 'hasElevator', 'workingHours', 'accessNotes',
  'startWindow', 'siteVisitWelcome',
  'materialGrade', 'warrantyExpected',
];

/// Cleaning, pest control, a pool or a garden: the visit above, priced by the area and the room to park.
const List<String> _outdoorShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea',
  'parking', 'floorLevel', 'hasElevator', 'workingHours', 'accessNotes',
  'startWindow', 'siteVisitWelcome',
  'materialGrade', 'warrantyExpected',
];

/// A pool's care: [_outdoorShared] without «المساحة المشمولة بالعمل», which its own «مساحة المسبح» is (22 Nov 2026,
/// pathwalk F05).
const List<String> _poolCareShared = <String>[
  'propertyKind', 'propertyStatus',
  'parking', 'floorLevel', 'hasElevator', 'workingHours', 'accessNotes',
  'startWindow', 'siteVisitWelcome',
  'materialGrade', 'warrantyExpected',
];

/// A truck coming to load at the site (moving house, carrying rubble away): how it gets in, from which floor, when,
/// for how long, and how it is paid. A machine and a crew have their own lists below.
const List<String> _transportShared = <String>[
  'propertyKind',
  'accessRoad', 'truckAccess', 'parking', 'floorLevel', 'hasElevator', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation',
  'paymentPreference',
];

/// Scaffolding put up by the supplier or delivered only: [_transportShared] and the delivery half of the supply block.
const List<String> _rentalShared = <String>[
  'propertyKind',
  'accessRoad', 'truckAccess', 'parking', 'floorLevel', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation',
  'paymentPreference', 'deliveryToSite', 'offloadingBy',
];

/// A materials order: where the truck unloads and the supply block whole.
const List<String> _supplyOrderShared = <String>[
  'propertyKind',
  'accessRoad', 'truckAccess', 'accessNotes',
  'startWindow',
  'deliveryToSite', 'offloadingBy', 'quantitiesKnown',
];

/// Design and supervision: the building's facts and the professional block whole; nobody drives a truck to it.
const List<String> _consultancyShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'floors', 'hasDrawings', 'decisionMaker',
  'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline',
  'deliverables', 'authorityApproval', 'visitsPerMonth',
];

/// Designing a building or supervising its work: [_consultancyShared] without «نوع العقار». Both ask «نوع المبنى»,
/// which is that question (22 Nov 2026, pathwalk F05). The interior designer, who asks no «نوع المبنى», keeps it.
const List<String> _buildingConsultancyShared = <String>[
  'propertyStatus', 'builtArea', 'floors', 'hasDrawings', 'decisionMaker',
  'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline',
  'deliverables', 'authorityApproval', 'visitsPerMonth',
];

/// A survey or a soil test: a crew with instruments on a plot, a report at the end. The design deliverables list does
/// not apply; each type asks its own.
const List<String> _fieldTestShared = <String>[
  'propertyKind', 'propertyStatus',
  'accessRoad', 'truckAccess', 'accessNotes',
  'startWindow', 'hardDeadline',
  'authorityApproval',
];

/// A soil or materials test: [_fieldTestShared] without «نوع العقار». It asks «نوع المبنى», which is that question
/// (22 Nov 2026, pathwalk F05).
const List<String> _soilTestShared = <String>[
  'propertyStatus',
  'accessRoad', 'truckAccess', 'accessNotes',
  'startWindow', 'hardDeadline',
  'authorityApproval',
];

/// A system installed in a building (cameras, fire alarm, networks, solar, a lift, a generator, gas).
const List<String> _systemInstallShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'floors',
  'floorLevel', 'hasElevator', 'utilitiesOnSite', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'warrantyExpected', 'paymentPreference',
];

/// A lift: [_systemInstallShared] without «الدور» and «يوجد مصعد» (22 Nov 2026, pathwalk F05). A lift runs through
/// every floor, which «عدد الأدوار المشمولة» counts, and «يوجد مصعد» asks about the very lift the work is on.
const List<String> _elevatorShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'floors',
  'utilitiesOnSite', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'warrantyExpected', 'paymentPreference',
];

/// One finishing trade in an existing place (paint, tiles, plaster, gypsum, floors, wallpaper). Its last three are the
/// supply block, asked only under «توريد فقط» (floors and wallpaper bought without the fitting). No comment inside the
/// list: the generator reads it as data.
const List<String> _smallFinishShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea',
  'floorLevel', 'hasElevator', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'deliveryToSite', 'offloadingBy', 'quantitiesKnown',
];

/// Demolition: the building, the way in for machines and trucks, the permit and where the rubble goes.
const List<String> _demolitionShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'floors',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'siteVisitWelcome',
  'permitStatus', 'debrisRemoval', 'paymentPreference', 'contractorRequirements',
];

// A new building, or the skin of a whole one (structure, turnkey, a façade): every shared question but «الدور» and
// «يوجد مصعد», which ask where in a standing building the work is and how its materials go up. The work here is
// every floor; «عدد الأدوار المشمولة» says how many (owner, 20 Nov 2026: «accurately related only to the service
// picked»). Since 22 Nov 2026 (pathwalk F05: the walk of «بناء عظم» met one fact asked twice and a question that
// cannot apply; the owner: «fix it») each of the three has its own list, below.

/// «بناء عظم»: the whole-building questions without «نوع العقار» (its «نوع المبنى» is that question), without «حالة
/// العقار» (nobody lives in a building not yet built: «مسكون حالياً» cannot apply), and without «عدد الأدوار
/// المشمولة» (its «عدد الأسقف» counts the same floors, a slab each).
const List<String> _structureShared = <String>[
  'builtArea', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// «مبنى تسليم مفتاح»: the whole-building questions without «نوع العقار» and «حالة العقار», as [_structureShared] and for
/// the same reasons, and without «مستوى المواد المطلوب», which its «مستوى التشطيب» answers (the two could disagree: a
/// «فاخر» finish in «اقتصادي» materials). «عدد الأدوار المشمولة» stays: this type counts no slabs.
const List<String> _turnkeyShared = <String>[
  'builtArea', 'floors', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// A façade: the whole-building questions without «المساحة المشمولة بالعمل», which its own «مساحة الواجهة» is. The
/// building stands and may be lived in, so «نوع العقار» and «حالة العقار» stay.
const List<String> _facadeShared = <String>[
  'propertyKind', 'propertyStatus', 'floors', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// «تشطيب داخلي»: every shared question but «مستوى المواد المطلوب», which its «مستوى التشطيب» answers (22 Nov 2026,
/// pathwalk F05). Until then it asked them all (`shared: null`).
const List<String> _finishingShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'floors', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'floorLevel', 'hasElevator', 'utilitiesOnSite', 'siteStorage',
  'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference', 'contractorRequirements',
];

/// Gardens and pools (landscape): every shared question but «عدد الأدوار المشمولة». None of its eleven kinds has floors
/// to count, a roof garden included (one floor, which «الدور» says). «الدور» and «يوجد مصعد» stay, for the roof garden
/// and the soil and plants carried up to it (20 Nov 2026, found by the check after batch 3). No «المساحة المشمولة بالعمل»
/// either since 22 Nov 2026 (pathwalk F05): its own «مساحة الحديقة» is that area.
const List<String> _landscapeShared = <String>[
  'propertyKind', 'propertyStatus', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'floorLevel', 'hasElevator', 'utilitiesOnSite', 'siteStorage',
  'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// Steel structures (hangars, shades, screens, tents, masts): every shared question but «يوجد مصعد». Steel sections,
/// panels and masts go up by crane or by hand, never in a lift. «الدور» stays for a screen or a room on a roof, and
/// «عدد الأدوار المشمولة» for a mezzanine or a stair over several floors; a supply-only order keeps its three
/// questions (20 Nov 2026, found by the check after batch 3).
const List<String> _steelStructureShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'floors', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'floorLevel', 'utilitiesOnSite', 'siteStorage', 'workingHours',
  'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
  'deliveryToSite', 'offloadingBy', 'quantitiesKnown',
];

/// Work on open ground (digging and foundations, fences and paving, sports grounds, farms, wells and tanks): the
/// whole-building list without «عدد الأدوار المشمولة» too. There is no floor to stand on, to reach or to count.
const List<String> _groundWorksShared = <String>[
  'propertyKind', 'propertyStatus', 'builtArea', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// Digging, levelling and foundations BEFORE a building: [_groundWorksShared] without «حالة العقار». Its choices
/// describe a building («مسكون حالياً»، «قديم يحتاج ترميم»), and this work is on a plot with none yet (22 Nov 2026,
/// pathwalk F05: «مسكون حالياً» asked of a new build).
const List<String> _siteworkShared = <String>[
  'propertyKind', 'builtArea', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// Roads, utility networks, marine and industrial works: [_groundWorksShared] without «حالة العقار», whose choices
/// describe a house («مسكون حالياً»، «قديم يحتاج ترميم»), not a road or a quay.
const List<String> _civilWorksShared = <String>[
  'propertyKind', 'builtArea', 'hasDrawings', 'decisionMaker',
  'accessRoad', 'truckAccess', 'parking', 'utilitiesOnSite', 'siteStorage', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation', 'hardDeadline', 'siteVisitWelcome',
  'materialsBy', 'materialGrade', 'permitStatus', 'debrisRemoval', 'warrantyExpected', 'paymentPreference',
  'contractorRequirements',
];

/// Workers by the day. They come by car, so the road, a truck and a parking bay for equipment do not apply; the floor
/// and the lift do, because carrying is most of what they are hired for.
const List<String> _labourHireShared = <String>[
  'propertyKind',
  'floorLevel', 'hasElevator', 'workingHours', 'accessNotes',
  'startWindow', 'durationExpectation',
  'paymentPreference',
];

/// A machine with its driver: the way in for it and where it stands, when, and how it is paid. A machine works from
/// the ground, so no floor and no lift; the rental's own length replaces «المدة المتوقعة».
const List<String> _equipmentShared = <String>[
  'propertyKind',
  'accessRoad', 'truckAccess', 'parking', 'workingHours', 'accessNotes',
  'startWindow',
  'paymentPreference',
];

/// Assembling furniture: [_homeVisitShared] without «مستوى المواد المطلوب». The customer's furniture is the material.
const List<String> _assemblyShared = <String>[
  'propertyKind', 'propertyStatus',
  'floorLevel', 'hasElevator', 'workingHours', 'accessNotes',
  'startWindow', 'siteVisitWelcome',
  'warrantyExpected',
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
    required this.hint,
    this.scopes = ProjectScope.values,
    this.shared,
    this.offered = true,
    this.keywords = const <String>[],
  });

  /// The stored `projectType`. Latin, stable, never renamed.
  final String key;
  final String label;
  final ProjectFamily family;

  /// The line under the choice: what this service covers, so a customer picks what they mean (owner, 20 Nov 2026).
  /// Form copy only — never stored, never sent.
  final String hint;

  /// The questions of the SHARED blocks this type asks ([kProjectCommonFields], [kSiteFields], [kTimelineFields] and
  /// the scope's contract block), by key; null asks every one of them, as a construction project does.
  ///
  /// An ALLOWLIST, so a question added to a shared block reaches no service until somebody decides it applies (owner,
  /// 20 Nov 2026: «the questions in the next steps should be accurately related only to the service picked»): a
  /// plumber is not asked for drawings, permits or a Saudisation certificate. The server keeps the whole block for
  /// every type (`compose`, backend/core/src/spec-filter.ts) and enforces no requiredness, so asking fewer is a form
  /// decision alone.
  final List<String>? shared;

  /// False for a type the form no longer offers. It stays in [kProjectTypes] because projects store its key: their
  /// pages still read, and the edit form keeps it while it is the project's own type.
  final bool offered;

  /// Other words a customer might search for this service by («سباك»، «مكيف»), beside its label, hint and trades.
  final List<String> keywords;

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
  ///
  /// The form seeds the first five (`kRequestMaxTrades`); a sixth only finds the
  /// type in search («مصنعي» on «بناء عظم» and «أسوار وأعمال خارجية»).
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

const List<ProjectScope> _supervisionOnly = <ProjectScope>[
  ProjectScope.supervision,
];

const List<ProjectScope> _designOnlyScope = <ProjectScope>[
  ProjectScope.designOnly,
];

/// Scaffolding: put up by the supplier, or delivered for the customer's own crew.
const List<ProjectScope> _rentalScopes = <ProjectScope>[
  ProjectScope.supplyAndInstall,
  ProjectScope.supplyOnly,
];

/// Every kind of project this platform knows, keyed by its stored value.
///
/// A new type is justified only when it asks different questions. Otherwise it
/// is an option on an existing type's `*Kind` field — which is why there is one
/// `sitework` with a seven-way kind rather than seven digging types.
const Map<String, ProjectTypeSpec> kProjectTypes = <String, ProjectTypeSpec>{
  // --- بناء وإنشاء
  // «مصنعي» since legal issue 19 (11 Dec 2026), when «توفير عمالة» left: a labour-only contractor builds the frame with the
  // materials of the owner (the «مصنعية فقط» scope), beside «عظم بالمواد», who brings them. The pump went sixth: it seeds no more
  // (the first five do), and it still finds the type in search.
  'structure': ProjectTypeSpec(
    key: 'structure',
    label: 'بناء عظم',
    family: ProjectFamily.build,
    hint: 'الهيكل الخرساني من الأساسات حتى السقف، بدون تشطيب',
    fields: _structureFields,
    trades: <String>['مقاول عام', 'عظم بالمواد', 'مصنعي', 'نجار مسلح', 'حداد مسلح', 'صب خرسانة و مضخات'],
    scopes: _executionOnly,
    shared: _structureShared,
    keywords: <String>['عظم', 'هيكل', 'خرسانة', 'مسلح', 'فلة', 'عمارة', 'بيت'],
  ),
  'turnkey': ProjectTypeSpec(
    key: 'turnkey',
    label: 'مبنى تسليم مفتاح',
    family: ProjectFamily.build,
    hint: 'مبنى كامل من الصفر حتى استلام المفتاح، بالتشطيب',
    fields: _turnkeyFields,
    trades: <String>['تسليم مفتاح', 'مقاول عام'],
    scopes: _executionOnly,
    shared: _turnkeyShared,
    keywords: <String>['فيلا', 'فلة', 'بناء بيت', 'عمارة', 'مقاول'],
  ),
  // «مصنعي» since legal issue 19 (11 Dec 2026), as on «بناء عظم».
  'extension': ProjectTypeSpec(
    key: 'extension',
    label: 'توسعة أو ملحق أو دور إضافي',
    family: ProjectFamily.build,
    hint: 'ملحق أو غرفة أو دور إضافي فوق مبنى قائم أو بجانبه',
    fields: _extensionFields,
    trades: <String>['مقاول عام', 'بناء', 'مصنعي'],
    scopes: _executionOnly,
    keywords: <String>['ملحق', 'غرفة', 'دور ثاني', 'توسعة'],
  ),
  'sitework': ProjectTypeSpec(
    key: 'sitework',
    label: 'حفر وأساسات وأعمال موقع',
    family: ProjectFamily.build,
    hint: 'حفر وردم ودك وأساسات وتسوية أرض قبل البناء',
    fields: _siteworkFields,
    trades: <String>['حفر و أساسات', 'هدم و إزالة', 'أسفلت و رصف', 'نقل مخلفات بناء', 'فحص تربة و مختبرات'],
    scopes: _executionOnly,
    shared: _siteworkShared,
    keywords: <String>['حفر', 'ردم', 'دك', 'أساسات', 'تسوية'],
  ),
  'steelStructure': ProjectTypeSpec(
    key: 'steelStructure',
    label: 'هناجر ومظلات وسواتر',
    family: ProjectFamily.build,
    hint: 'هناجر ومستودعات ومظلات سيارات وسواتر وبيوت شعر',
    fields: _steelStructureFields,
    trades: <String>['هناجر و مستودعات', 'مظلات و سواتر', 'ساندوتش بانل', 'حدادة', 'بيوت شعر و خيام'],
    scopes: _executionOrSupply,
    shared: _steelStructureShared,
    keywords: <String>['مظلة', 'مظلات', 'سواتر', 'هنجر', 'مستودع', 'خيمة', 'بيت شعر', 'برجولة', 'برقولة'],
  ),
  // «مصنعي» since legal issue 19 (11 Dec 2026), as on «بناء عظم»: a fence of blocks is a labour-only job as often as not.
  // Sixth: it finds the type in search, and seeds nothing.
  'externalWorks': ProjectTypeSpec(
    key: 'externalWorks',
    label: 'أسوار وأعمال خارجية',
    family: ProjectFamily.build,
    hint: 'أسوار وبوابات وأرصفة وممرات حول المبنى',
    fields: _externalWorksFields,
    trades: <String>['بناء', 'حدادة', 'حديد مشغول و ستانلس', 'أسفلت و رصف', 'مقاول عام', 'مصنعي'],
    scopes: _executionOnly,
    shared: _groundWorksShared,
    keywords: <String>['سور', 'أسوار', 'بوابة', 'رصيف', 'انترلوك', 'بردورات', 'بردورة'],
  ),
  'sportsFacilities': ProjectTypeSpec(
    key: 'sportsFacilities',
    label: 'ملاعب ومنشآت رياضية',
    family: ProjectFamily.build,
    hint: 'ملاعب كرة وتنس وبادل ومنشآت رياضية',
    fields: _sportsFacilitiesFields,
    trades: <String>['ملاعب رياضية', 'تنسيق حدائق و عشب صناعي', 'مظلات و سواتر', 'إيبوكسي و أرضيات', 'مقاول عام'],
    scopes: _executionOnly,
    shared: _groundWorksShared,
    keywords: <String>['ملعب', 'بادل', 'تنس', 'نجيل'],
  ),
  'agriWorks': ProjectTypeSpec(
    key: 'agriWorks',
    label: 'مشاريع زراعية وحيوانية',
    family: ProjectFamily.build,
    hint: 'حظائر وبيوت محمية ومزارع ومشاريع زراعية',
    fields: _agriWorksFields,
    trades: <String>['هناجر و مستودعات', 'ساندوتش بانل', 'شبكات ري', 'طاقة شمسية', 'مقاول عام'],
    scopes: _executionOnly,
    shared: _groundWorksShared,
    keywords: <String>['مزرعة', 'حظيرة', 'بيت محمي', 'دواجن'],
  ),
  'demolition': ProjectTypeSpec(
    key: 'demolition',
    label: 'هدم وإزالة',
    family: ProjectFamily.build,
    hint: 'هدم مبنى أو جزء منه وإزالة المخلفات من الموقع',
    fields: _demolitionFields,
    trades: <String>['هدم و إزالة', 'نقل مخلفات بناء', 'تأجير معدّات ثقيلة', 'مقاول عام'],
    scopes: _labourOnlyScope,
    shared: _demolitionShared,
    keywords: <String>['هدم', 'تكسير', 'إزالة'],
  ),

  // The last of each family is its catch-all, never a type in the middle: a type added to a family goes
  // BEFORE it, so «أخرى» stays the last chip. `project_schema_test.dart` pins which key ends each family.
  'otherBuild': ProjectTypeSpec(
    key: 'otherBuild',
    label: 'أعمال بناء أخرى',
    family: ProjectFamily.build,
    hint: 'عمل بناء لا تجده في القائمة — اشرحه في الوصف',
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),

  // --- تشطيب وتطوير
  'finishing': ProjectTypeSpec(
    key: 'finishing',
    label: 'تشطيب داخلي',
    family: ProjectFamily.improve,
    hint: 'تشطيب عقار كامل: لياسة وكهرباء وسباكة ودهان وأرضيات',
    fields: _finishingFields,
    trades: <String>['تشطيب', 'مليس', 'دهان', 'مبلط', 'معلم جبس'],
    scopes: _executionOnly,
    shared: _finishingShared,
    keywords: <String>['تشطيب', 'تشطيبات'],
  ),
  'renovation': ProjectTypeSpec(
    key: 'renovation',
    label: 'ترميم وتجديد',
    family: ProjectFamily.improve,
    hint: 'تجديد عقار قديم أو متضرر وإصلاح ما تلف فيه',
    fields: _renovationFields,
    trades: <String>['ترميمات عامة', 'تشطيب', 'عزل مائي و حراري'],
    scopes: _executionOnly,
    keywords: <String>['ترميم', 'تجديد', 'تشققات', 'شروخ'],
  ),
  'painting': ProjectTypeSpec(
    key: 'painting',
    label: 'دهانات',
    family: ProjectFamily.improve,
    hint: 'دهان جدران وأسقف وأبواب، داخلي أو خارجي',
    fields: _paintingFields,
    trades: <String>['دهان', 'بويجي'],
    scopes: _executionOnly,
    shared: _smallFinishShared,
    keywords: <String>['دهان', 'بوية', 'صبغ', 'صباغ', 'صباغة', 'بويات', 'جوتن'],
  ),
  'tiling': ProjectTypeSpec(
    key: 'tiling',
    label: 'بلاط وسيراميك ورخام',
    family: ProjectFamily.improve,
    hint: 'تركيب أو تبديل بلاط وسيراميك وبورسلان ورخام، وجلي الرخام',
    fields: _tilingFields,
    trades: <String>['مبلط', 'معلم حجر و رخام', 'جلي و تلميع رخام'],
    scopes: _executionOnly,
    shared: _smallFinishShared,
    keywords: <String>['بلاط', 'مبلط', 'تبليط', 'سيراميك', 'بورسلان', 'رخام', 'جلي'],
  ),
  'plastering': ProjectTypeSpec(
    key: 'plastering',
    label: 'لياسة',
    family: ProjectFamily.improve,
    hint: 'لياسة جدران داخلية أو خارجية قبل الدهان',
    fields: _plasteringFields,
    trades: <String>['مليس', 'بناء'],
    scopes: _executionOnly,
    shared: _smallFinishShared,
    keywords: <String>['لياسة', 'مليس', 'محارة', 'بياض'],
  ),
  'gypsum': ProjectTypeSpec(
    key: 'gypsum',
    label: 'جبس وأسقف وديكور',
    family: ProjectFamily.improve,
    hint: 'أسقف معلقة وجبس بورد وكرانيش وديكورات جدران',
    fields: _gypsumFields,
    trades: <String>['معلم جبس', 'ديكورات جبس بورد'],
    scopes: _executionOnly,
    shared: _smallFinishShared,
    keywords: <String>['جبس', 'جبسوم', 'سقف معلق', 'كرانيش', 'ديكور'],
  ),
  'flooring': ProjectTypeSpec(
    key: 'flooring',
    label: 'أرضيات باركيه وإيبوكسي',
    family: ProjectFamily.improve,
    hint: 'باركيه وفينيل وإيبوكسي وأرضيات خشبية أو صناعية',
    fields: _flooringFields,
    trades: <String>['باركيه و أرضيات خشبية', 'إيبوكسي و أرضيات'],
    scopes: _executionOrSupply,
    shared: _smallFinishShared,
    keywords: <String>['باركيه', 'فينيل', 'إيبوكسي', 'ايبوكسي', 'أرضيات'],
  ),
  'wallpaper': ProjectTypeSpec(
    key: 'wallpaper',
    label: 'ورق جدران',
    family: ProjectFamily.improve,
    hint: 'تركيب ورق جدران أو بديل خشب أو بديل رخام',
    fields: _wallpaperFields,
    trades: <String>['ورق جدران'],
    scopes: _executionOrSupply,
    shared: _smallFinishShared,
    keywords: <String>['ورق جدران', 'بديل خشب', 'بديل رخام', 'ورق حائط'],
  ),
  'bathroom': ProjectTypeSpec(
    key: 'bathroom',
    label: 'تجديد حمامات',
    family: ProjectFamily.improve,
    hint: 'تجديد حمام أو أكثر: أدوات صحية وبلاط وعزل',
    fields: _bathroomFields,
    trades: <String>['سباك', 'مبلط', 'عزل مائي و حراري'],
    scopes: _executionOnly,
    keywords: <String>['حمام', 'حمامات', 'دورة مياه'],
  ),
  'kitchenCloset': ProjectTypeSpec(
    key: 'kitchenCloset',
    label: 'مطابخ وخزائن',
    family: ProjectFamily.improve,
    hint: 'تفصيل وتركيب مطابخ وخزائن وغرف ملابس',
    fields: _kitchenClosetFields,
    trades: <String>['مطابخ', 'خزائن و غرف ملابس', 'نجار موبليا'],
    scopes: _executionOrSupply,
    keywords: <String>['مطبخ', 'مطابخ', 'خزانة', 'دولاب', 'غرفة ملابس'],
  ),
  'facade': ProjectTypeSpec(
    key: 'facade',
    label: 'واجهات وكلادينج',
    family: ProjectFamily.improve,
    hint: 'واجهات حجر أو كلادينج أو زجاج للمبنى',
    fields: _facadeFields,
    trades: <String>['كلادينج و واجهات', 'ألمينيوم', 'أعمال زجاج و سيكوريت', 'معلم حجر و رخام', 'كهربائي'],
    scopes: _executionOnly,
    shared: _facadeShared,
    keywords: <String>['واجهة', 'واجهات', 'كلادينج', 'حجر'],
  ),
  'landscape': ProjectTypeSpec(
    key: 'landscape',
    label: 'تنسيق حدائق ومسابح',
    family: ProjectFamily.improve,
    hint: 'تصميم وتنفيذ حدائق وعشب صناعي وشبكات ري ومسابح جديدة',
    fields: _landscapeFields,
    trades: <String>['تنسيق حدائق و عشب صناعي', 'شبكات ري', 'مسابح و نوافير'],
    scopes: _executionOnly,
    shared: _landscapeShared,
    keywords: <String>['حديقة', 'مسبح', 'عشب', 'نافورة', 'لاندسكيب'],
  ),
  'waterproofing': ProjectTypeSpec(
    key: 'waterproofing',
    label: 'عزل مائي وحراري وأسطح',
    family: ProjectFamily.improve,
    hint: 'عزل أسطح وحمامات وخزانات ضد الماء والحرارة',
    fields: _waterproofingFields,
    trades: <String>['عزل مائي و حراري', 'عزل خزانات', 'ترميمات عامة'],
    scopes: _executionOnly,
    keywords: <String>['عزل', 'سطح', 'فوم', 'تسريب سطح'],
  ),
  'openings': ProjectTypeSpec(
    key: 'openings',
    label: 'أبواب ونوافذ وزجاج',
    family: ProjectFamily.improve,
    hint: 'أبواب ونوافذ جديدة: خشب أو ألمنيوم أو حديد أو زجاج سيكوريت',
    fields: _openingsFields,
    trades: <String>['ألمينيوم', 'نجار باب و شباك', 'أعمال زجاج و سيكوريت', 'أبواب أوتوماتيكية و رول', 'حدادة'],
    scopes: _executionOrSupply,
    keywords: <String>['باب', 'أبواب', 'نافذة', 'شباك', 'شبابيك'],
  ),

  'otherImprove': ProjectTypeSpec(
    key: 'otherImprove',
    label: 'تشطيب أو تطوير آخر',
    family: ProjectFamily.improve,
    hint: 'عمل تشطيب أو تطوير لا تجده في القائمة — اشرحه في الوصف',
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),

  // --- خدمات وصيانة: every service a customer asks for by name (owner, 20 Nov 2026)
  'plumbing': ProjectTypeSpec(
    key: 'plumbing',
    label: 'سباكة',
    family: ProjectFamily.service,
    hint: 'إصلاح وتركيب أدوات صحية وخلاطات ومواسير مياه وصرف',
    fields: _plumbingFields,
    trades: <String>['سباك'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>[
      'سباك', 'مواسير', 'تمديد', 'خلاط', 'حنفية', 'مغسلة', 'كرسي حمام', 'افرنجي', 'مرحاض', 'شطاف', 'سيفون', 'تسريب',
      'تهريب', 'ماء',
    ],
  ),
  'electrical': ProjectTypeSpec(
    key: 'electrical',
    label: 'كهرباء منزلية',
    family: ProjectFamily.service,
    hint: 'أعطال الكهرباء، الإنارة والأفياش، اللوحات والقواطع، والتمديدات الجديدة',
    fields: _electricalFields,
    trades: <String>['كهربائي'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>[
      'كهربائي', 'كهربا', 'إنارة', 'لمبات', 'أفياش', 'فيش', 'مفاتيح', 'قاطع', 'قواطع', 'طبلون', 'فيوز', 'ثريا',
    ],
  ),
  'hvac': ProjectTypeSpec(
    key: 'hvac',
    label: 'تكييف وتبريد',
    family: ProjectFamily.service,
    hint: 'تركيب وصيانة وتنظيف المكيفات: سبليت وشباك ومركزي، وتعبئة الفريون',
    fields: _hvacFields,
    trades: <String>['فني تكييف', 'تكييف مركزي', 'ورشة تبريد'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['مكيف', 'مكيفات', 'سبليت', 'فريون', 'تبريد', 'دكت', 'غسيل مكيف'],
  ),
  'leakDetection': ProjectTypeSpec(
    key: 'leakDetection',
    label: 'كشف تسربات المياه',
    family: ProjectFamily.service,
    hint: 'تحديد مكان تسرب الماء بالأجهزة دون تكسير، ثم إصلاحه',
    fields: _leakDetectionFields,
    trades: <String>['كشف تسربات المياه', 'سباك', 'عزل مائي و حراري'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['تسرب', 'تسربات', 'تسريب', 'تهريب', 'رطوبة', 'فاتورة المياه', 'كشف'],
  ),
  'drainage': ProjectTypeSpec(
    key: 'drainage',
    label: 'تسليك مجاري وصرف',
    family: ProjectFamily.service,
    hint: 'فتح انسداد المغاسل والمراحيض والبيارات، وشفط الصرف',
    fields: _drainageFields,
    trades: <String>['تسليك مجاري', 'سباك'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['مجاري', 'انسداد', 'بيارة', 'شفط', 'صرف', 'بالوعة', 'تسليك'],
  ),
  'waterHeater': ProjectTypeSpec(
    key: 'waterHeater',
    label: 'سخانات مياه',
    family: ProjectFamily.service,
    hint: 'تركيب أو إصلاح أو تبديل سخان كهربائي أو فوري أو مركزي',
    fields: _waterHeaterFields,
    trades: <String>['سخانات مياه', 'سباك', 'كهربائي'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['سخان', 'سخانات', 'ماء حار', 'ماء ساخن'],
  ),
  'appliances': ProjectTypeSpec(
    key: 'appliances',
    label: 'صيانة أجهزة منزلية',
    family: ProjectFamily.service,
    hint: 'غسالات وثلاجات وأفران وغسالات صحون: إصلاح وتركيب',
    fields: _appliancesFields,
    trades: <String>['صيانة أجهزة منزلية'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['غسالة', 'ثلاجة', 'فرن', 'بوتاجاز', 'غسالة صحون', 'نشافة', 'فريزر', 'ميكرويف'],
  ),
  'pumpsTanks': ProjectTypeSpec(
    key: 'pumpsTanks',
    label: 'مضخات وخزانات مياه',
    family: ProjectFamily.service,
    hint: 'تركيب وإصلاح المضخات والغطاسات، وتنظيف الخزانات وعزلها',
    fields: _pumpsTanksFields,
    trades: <String>['مضخات مياه', 'تنظيف خزانات', 'عزل خزانات', 'سباك'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['مضخة', 'دينمو', 'غطاس', 'خزان', 'ماطور ماء'],
  ),
  'carpentry': ProjectTypeSpec(
    key: 'carpentry',
    label: 'نجارة وأقفال',
    family: ProjectFamily.service,
    hint: 'إصلاح وتركيب أبواب خشب وأقفال ومقابض، وتعديل الأثاث',
    fields: _carpentryFields,
    trades: <String>['نجار باب و شباك', 'نجار موبليا', 'أقفال و مفاتيح'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['نجار', 'نجارة', 'باب', 'قفل', 'كالون', 'فتح باب', 'مفتاح', 'مفصلات', 'خشب'],
  ),
  'metalwork': ProjectTypeSpec(
    key: 'metalwork',
    label: 'حدادة ولحام',
    family: ProjectFamily.service,
    hint: 'أبواب وشبابيك حديد، درابزين، حماية نوافذ، ولحام وإصلاح',
    fields: _metalworkFields,
    trades: <String>['حدادة', 'لحام', 'حديد مشغول و ستانلس'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['حداد', 'لحام', 'حديد', 'درابزين', 'حماية', 'ستانلس'],
  ),
  'aluminumGlass': ProjectTypeSpec(
    key: 'aluminumGlass',
    label: 'ألمنيوم وزجاج',
    family: ProjectFamily.service,
    hint: 'إصلاح وتركيب نوافذ ألمنيوم وزجاج ومرايا وأبواب سيكوريت وشاور',
    fields: _aluminumGlassFields,
    trades: <String>['ألمينيوم', 'أعمال زجاج و سيكوريت'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['ألمنيوم', 'المنيوم', 'زجاج', 'سيكوريت', 'مرايا', 'شاور', 'سحاب'],
  ),
  'furnitureAssembly': ProjectTypeSpec(
    key: 'furnitureAssembly',
    label: 'فك وتركيب أثاث',
    family: ProjectFamily.service,
    hint: 'تركيب أثاث جديد أو فكه وإعادة تركيبه: غرف نوم ودواليب ومكاتب',
    fields: _furnitureAssemblyFields,
    trades: <String>['فك و تركيب أثاث', 'نجار موبليا'],
    scopes: _serviceScopes,
    shared: _assemblyShared,
    keywords: <String>['ايكيا', 'أثاث', 'دولاب', 'سرير', 'غرفة نوم', 'غرف نوم', 'تركيب غرف', 'فك'],
  ),
  'curtains': ProjectTypeSpec(
    key: 'curtains',
    label: 'ستائر',
    family: ProjectFamily.service,
    hint: 'تفصيل وتركيب ستائر قماش وبلاك آوت ورول وشتر',
    fields: _curtainsFields,
    trades: <String>['ستائر'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['ستارة', 'ستائر', 'برادي', 'شتر', 'رول', 'بلاك اوت'],
  ),
  'satelliteTv': ProjectTypeSpec(
    key: 'satelliteTv',
    label: 'ستلايت وتعليق شاشات',
    family: ProjectFamily.service,
    hint: 'تركيب وضبط الستلايت والرسيفر، وتعليق الشاشات على الجدار',
    fields: _satelliteTvFields,
    trades: <String>['ستلايت و شاشات'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['دش', 'ستلايت', 'رسيفر', 'شاشة', 'تلفزيون', 'تعليق'],
  ),
  'cleaning': ProjectTypeSpec(
    key: 'cleaning',
    label: 'نظافة',
    family: ProjectFamily.service,
    hint: 'تنظيف منازل ومكاتب، كنب وسجاد، زجاج وواجهات، وبعد التشطيب',
    fields: _cleaningFields,
    trades: <String>['صيانة و نظافة', 'تنظيف كنب و سجاد', 'تنظيف خزانات'],
    scopes: _serviceScopes,
    shared: _outdoorShared,
    keywords: <String>['تنظيف', 'نظافة', 'غسيل', 'كنب', 'سجاد', 'موكيت', 'تعقيم', 'جلي'],
  ),
  'pestControl': ProjectTypeSpec(
    key: 'pestControl',
    label: 'مكافحة حشرات',
    family: ProjectFamily.service,
    hint: 'رش ومكافحة الصراصير والبق والنمل الأبيض والقوارض',
    fields: _pestControlFields,
    trades: <String>['مكافحة حشرات'],
    scopes: _serviceScopes,
    shared: _outdoorShared,
    keywords: <String>['رش', 'مبيد', 'مبيدات', 'صراصير', 'بق', 'نمل', 'فئران', 'عقارب', 'ناموس', 'حشرات', 'رمة'],
  ),
  'moving': ProjectTypeSpec(
    key: 'moving',
    label: 'نقل عفش',
    family: ProjectFamily.service,
    hint: 'نقل عفش منزل أو مكتب، مع الفك والتركيب والتغليف',
    fields: _movingFields,
    trades: <String>['نقل عفش'],
    scopes: _labourOnlyScope,
    shared: _transportShared,
    keywords: <String>['عفش', 'نقل', 'أثاث', 'تغليف'],
  ),
  'poolCare': ProjectTypeSpec(
    key: 'poolCare',
    label: 'صيانة المسابح',
    family: ProjectFamily.service,
    hint: 'تنظيف المسبح وصيانة مضخاته وفلاتره وإصلاح تسرباته',
    fields: _poolCareFields,
    trades: <String>['مسابح و نوافير'],
    scopes: _serviceScopes,
    shared: _poolCareShared,
    keywords: <String>['مسبح', 'مسابح', 'فلتر', 'كلور'],
  ),
  'gardenCare': ProjectTypeSpec(
    key: 'gardenCare',
    label: 'صيانة الحدائق والري',
    family: ProjectFamily.service,
    hint: 'قص وتقليم وتسميد، وإصلاح شبكات الري والعشب',
    fields: _gardenCareFields,
    trades: <String>['تنسيق حدائق و عشب صناعي', 'شبكات ري'],
    scopes: _serviceScopes,
    shared: _outdoorShared,
    keywords: <String>['حديقة', 'زراعة', 'ري', 'تقليم', 'عشب', 'نخل', 'مزارع'],
  ),
  'maintenance': ProjectTypeSpec(
    key: 'maintenance',
    label: 'صيانة عامة (أكثر من عمل)',
    family: ProjectFamily.service,
    hint: 'عدة أعمال صيانة صغيرة في مكان واحد، أو فني صيانة عام',
    fields: _maintenanceFields,
    trades: <String>['صيانة و تشغيل', 'سباك', 'كهربائي', 'فني تكييف', 'كشف تسربات المياه'],
    scopes: _serviceScopes,
    shared: _homeVisitShared,
    keywords: <String>['صيانة', 'فني', 'عامل صيانة', 'صيانة عامة'],
  ),
  // Split into «نظافة» and «مكافحة حشرات» (20 Nov 2026); kept because projects store the key.
  'cleaningPest': ProjectTypeSpec(
    key: 'cleaningPest',
    label: 'نظافة ومكافحة حشرات',
    family: ProjectFamily.service,
    hint: 'نظافة أو مكافحة حشرات',
    fields: _cleaningPestFields,
    trades: <String>['مكافحة حشرات', 'صيانة و نظافة', 'تسليك مجاري', 'فني تكييف'],
    scopes: _serviceScopes,
    shared: _outdoorShared,
    offered: false,
  ),
  'otherService': ProjectTypeSpec(
    key: 'otherService',
    label: 'خدمة أو صيانة أخرى',
    family: ProjectFamily.service,
    hint: 'خدمة أو صيانة لا تجدها في القائمة — اشرحها في الوصف',
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),

  // --- أنظمة وتقنيات
  'cctv': ProjectTypeSpec(
    key: 'cctv',
    label: 'كاميرات مراقبة وأنظمة أمنية',
    family: ProjectFamily.technical,
    hint: 'تركيب كاميرات وتسجيل ومشاهدة من الجوال، وأجهزة إنذار السرقة',
    fields: _cctvFields,
    trades: <String>['كاميرات مراقبة و أنظمة أمنية'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['كاميرا', 'كاميرات', 'مراقبة', 'إنذار سرقة'],
  ),
  'fireSafety': ProjectTypeSpec(
    key: 'fireSafety',
    label: 'إنذار وإطفاء حريق',
    family: ProjectFamily.technical,
    hint: 'أنظمة إنذار ورشاشات وطفايات، ومتطلبات الدفاع المدني',
    fields: _fireSafetyFields,
    trades: <String>['أنظمة إنذار و إطفاء حريق'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['حريق', 'إطفاء', 'طفاية', 'دفاع مدني', 'رشاشات', 'سلامة'],
  ),
  'networks': ProjectTypeSpec(
    key: 'networks',
    label: 'شبكات وإنترنت',
    family: ProjectFamily.technical,
    hint: 'تمديد شبكات وكابلات بيانات، وراوترات وتقوية الواي فاي',
    fields: _networksFields,
    trades: <String>['شبكات و إنترنت'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['واي فاي', 'انترنت', 'راوتر', 'شبكة', 'كابل', 'سنترال'],
  ),
  'intercomSmart': ProjectTypeSpec(
    key: 'intercomSmart',
    label: 'انتركم ومنزل ذكي',
    family: ProjectFamily.technical,
    hint: 'انتركم وبصمة دخول وأقفال ذكية، وتحكم ذكي بالإنارة والأجهزة',
    fields: _intercomSmartFields,
    trades: <String>['انتركم و منزل ذكي'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['انتركم', 'بصمة', 'منزل ذكي', 'قفل ذكي', 'سمارت'],
  ),
  'solar': ProjectTypeSpec(
    key: 'solar',
    label: 'طاقة شمسية',
    family: ProjectFamily.technical,
    hint: 'ألواح شمسية للكهرباء أو لتسخين الماء، مع البطاريات والربط',
    fields: _solarFields,
    trades: <String>['طاقة شمسية'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['ألواح', 'شمسية', 'بطاريات', 'انفرتر', 'سولار'],
  ),
  'elevators': ProjectTypeSpec(
    key: 'elevators',
    label: 'مصاعد',
    family: ProjectFamily.technical,
    hint: 'تركيب أو تحديث أو صيانة مصعد أو سلم كهربائي',
    fields: _elevatorsFields,
    trades: <String>['مصاعد'],
    scopes: _serviceScopes,
    shared: _elevatorShared,
    keywords: <String>['مصعد', 'اصنصير', 'سلم كهربائي'],
  ),
  'generators': ProjectTypeSpec(
    key: 'generators',
    label: 'مولدات كهرباء',
    family: ProjectFamily.technical,
    hint: 'توريد وتركيب وصيانة مولد كهرباء احتياطي أو للموقع',
    fields: _generatorsFields,
    trades: <String>['مولدات كهرباء', 'ميكانيكي', 'كهربائي'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['مولد', 'ماطور', 'جنريتر'],
  ),
  'gas': ProjectTypeSpec(
    key: 'gas',
    label: 'تمديدات غاز',
    family: ProjectFamily.technical,
    hint: 'تمديد غاز مركزي أو خط لمطبخ، وكشف التسربات وإصلاحها',
    fields: _gasFields,
    trades: <String>['تمديد غاز'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['غاز', 'أسطوانة', 'خزان غاز', 'غاز مركزي'],
  ),
  'automaticDoors': ProjectTypeSpec(
    key: 'automaticDoors',
    label: 'أبواب أوتوماتيكية وبوابات',
    family: ProjectFamily.technical,
    hint: 'أبواب كراج ورول شتر وبوابات بمحرك وريموت',
    fields: _automaticDoorsFields,
    trades: <String>['أبواب أوتوماتيكية و رول', 'حدادة'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['كراج', 'جراج', 'باب كراج', 'سحاب', 'رول', 'شتر', 'ريموت', 'بوابة', 'محرك'],
  ),
  'coldRooms': ProjectTypeSpec(
    key: 'coldRooms',
    label: 'غرف تبريد وتجميد',
    family: ProjectFamily.technical,
    hint: 'غرف تبريد وتجميد للمحلات والمطاعم والمستودعات',
    fields: _coldRoomsFields,
    trades: <String>['ورشة تبريد', 'تكييف مركزي'],
    scopes: _serviceScopes,
    shared: _systemInstallShared,
    keywords: <String>['غرفة تبريد', 'تجميد', 'ثلاجة محل', 'فريزر'],
  ),
  'systems': ProjectTypeSpec(
    key: 'systems',
    label: 'تمديدات متعددة لمبنى',
    family: ProjectFamily.technical,
    hint: 'أكثر من نظام لمبنى واحد: كهرباء وسباكة وتكييف وأنظمة تيار خفيف',
    fields: _systemsFields,
    trades: <String>['كهربائي', 'طاقة شمسية', 'كاميرات مراقبة و أنظمة أمنية', 'أنظمة إنذار و إطفاء حريق', 'مصاعد'],
    scopes: _serviceScopes,
    keywords: <String>['تمديدات', 'كهروميكانيك', 'أنظمة'],
  ),
  'otherTechnical': ProjectTypeSpec(
    key: 'otherTechnical',
    label: 'نظام أو تقنية أخرى',
    family: ProjectFamily.technical,
    hint: 'نظام أو جهاز لا تجده في القائمة — اشرحه في الوصف',
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),

  // --- هندسة وتوريد وتأجير
  'designSupervision': ProjectTypeSpec(
    key: 'designSupervision',
    label: 'تصميم وإشراف هندسي',
    family: ProjectFamily.professional,
    hint: 'مخططات معمارية وإنشائية وتصاميم، أو إشراف هندسي على التنفيذ',
    fields: _designSupervisionFields,
    trades: <String>['مكاتب هندسية', 'إشراف هندسي', 'تصميم', 'أعمال مساحة', 'مهندس تصميم'],
    scopes: _professionalOnly,
    shared: _buildingConsultancyShared,
    keywords: <String>['مهندس', 'مكتب هندسي', 'مخطط', 'مخططات', 'تصميم', 'رخصة بناء'],
  ),
  'siteSupervision': ProjectTypeSpec(
    key: 'siteSupervision',
    label: 'إشراف على التنفيذ',
    family: ProjectFamily.professional,
    hint: 'مهندس يتابع عمل المقاول في موقعك ويستلم كل مرحلة',
    fields: _siteSupervisionFields,
    trades: <String>['إشراف ومتابعة', 'مهندس موقع', 'مهندس إستشاري', 'مهندس مكتب فني', 'إشراف هندسي'],
    scopes: _supervisionOnly,
    shared: _buildingConsultancyShared,
    keywords: <String>['إشراف', 'مهندس موقع', 'متابعة', 'استلام'],
  ),
  'interiorDesign': ProjectTypeSpec(
    key: 'interiorDesign',
    label: 'تصميم داخلي',
    family: ProjectFamily.professional,
    hint: 'تصميم ديكور داخلي ومخططات توزيع وإظهار ثلاثي الأبعاد',
    fields: _interiorDesignFields,
    trades: <String>['مصمم ديكور داخلي', 'تصميم'],
    scopes: _professionalOnly,
    shared: _consultancyShared,
    keywords: <String>['ديكور', 'تصميم داخلي', 'انتيريور', 'ثلاثي الأبعاد'],
  ),
  'surveying': ProjectTypeSpec(
    key: 'surveying',
    label: 'أعمال مساحة',
    family: ProjectFamily.professional,
    hint: 'رفع مساحي وتحديد حدود الأرض ومناسيبها ومخطط الموقع',
    fields: _surveyingFields,
    trades: <String>['أعمال مساحة'],
    scopes: _designOnlyScope,
    shared: _fieldTestShared,
    keywords: <String>['مساحة', 'رفع مساحي', 'حدود', 'مناسيب', 'كروكي'],
  ),
  'soilTesting': ProjectTypeSpec(
    key: 'soilTesting',
    label: 'فحص تربة ومختبرات',
    family: ProjectFamily.professional,
    hint: 'جسات وفحص تربة قبل البناء، واختبارات الخرسانة والمواد',
    fields: _soilTestingFields,
    trades: <String>['فحص تربة و مختبرات'],
    scopes: _designOnlyScope,
    shared: _soilTestShared,
    keywords: <String>['تربة', 'جسات', 'مختبر', 'اختبار خرسانة'],
  ),
  'materialsSupply': ProjectTypeSpec(
    key: 'materialsSupply',
    label: 'توريد مواد بناء',
    family: ProjectFamily.professional,
    hint: 'توريد مواد بناء للموقع: إسمنت وحديد وبلوك وخرسانة جاهزة',
    fields: _materialsSupplyFields,
    trades: <String>['مورد مواد بناء', 'توريد خرسانة جاهزة', 'تصنيع و توريد'],
    scopes: _supplyOnlyScope,
    shared: _supplyOrderShared,
    keywords: <String>['مواد بناء', 'إسمنت', 'حديد', 'حديد تسليح', 'بلوك', 'بلك', 'طوب', 'رمل', 'خرسانة جاهزة'],
  ),
  'equipmentRental': ProjectTypeSpec(
    key: 'equipmentRental',
    label: 'تأجير معدات مع سائق',
    family: ProjectFamily.professional,
    hint: 'معدات ثقيلة مع سائقها: شيول وبوكلين ورافعة وقلاب',
    fields: _equipmentRentalFields,
    trades: <String>['تأجير معدّات ثقيلة', 'سائق معدة', 'سقالات و شدات معدنية', 'نقل مخلفات بناء'],
    scopes: _labourOnlyScope,
    shared: _equipmentShared,
    keywords: <String>['شيول', 'بوكلين', 'رافعة', 'ونش', 'كرين', 'قلاب', 'بوبكات', 'بلدوزر', 'دركتر', 'حفار', 'جريدر'],
  ),
  'scaffoldingRental': ProjectTypeSpec(
    key: 'scaffoldingRental',
    label: 'تأجير سقالات وشدات',
    family: ProjectFamily.professional,
    hint: 'سقالات وشدات معدنية للموقع، بالتركيب أو توريد فقط',
    fields: _scaffoldingRentalFields,
    trades: <String>['سقالات و شدات معدنية'],
    scopes: _rentalScopes,
    shared: _rentalShared,
    keywords: <String>['سقالة', 'سقالات', 'شدات', 'طوبار'],
  ),
  'wasteRemoval': ProjectTypeSpec(
    key: 'wasteRemoval',
    label: 'نقل مخلفات بناء',
    family: ProjectFamily.professional,
    hint: 'رفع مخلفات البناء والأتربة ونقلها إلى المرادم المعتمدة',
    fields: _wasteRemovalFields,
    trades: <String>['نقل مخلفات بناء', 'هدم و إزالة'],
    scopes: _labourOnlyScope,
    shared: _transportShared,
    keywords: <String>['مخلفات', 'أنقاض', 'ردم', 'قلاب', 'حاوية', 'حاويات', 'سكراب', 'تنظيف موقع'],
  ),
  // No longer offered (legal issue 19, the owner, 11 Dec 2026: «delete it yes»): supplying workers is an activity the labour ministry
  // licenses (Labour Law art. 39; fines from SAR 200,000 for a platform that offers it «بصورة مباشرة أو غير مباشرة»). Kept because
  // projects store the key; the server refuses a new one (0575). Its «عامل» left with it: that trade is not in `jobs` any more.
  'labourHire': ProjectTypeSpec(
    key: 'labourHire',
    label: 'توفير عمالة',
    family: ProjectFamily.professional,
    hint: 'عمال لأعمال يومية: تحميل وتنزيل ونظافة موقع ومساعدة الفنيين',
    fields: _labourHireFields,
    trades: <String>['مصنعي', 'مقاول عام'],
    scopes: _labourOnlyScope,
    shared: _labourHireShared,
    keywords: <String>['عمال', 'عامل', 'عمالة', 'يومية', 'تحميل'],
    offered: false,
  ),
  'otherProfessional': ProjectTypeSpec(
    key: 'otherProfessional',
    label: 'خدمة هندسية أو توريد آخر',
    family: ProjectFamily.professional,
    hint: 'خدمة هندسية أو توريد أو تأجير لا تجده في القائمة',
    fields: _otherTypeFields,
    trades: <String>['مقاول عام', 'أخرى'],
  ),

  // --- بنية تحتية وأعمال مدنية
  'roads': ProjectTypeSpec(
    key: 'roads',
    label: 'طرق وأسفلت وجسور',
    family: ProjectFamily.civil,
    hint: 'طرق وأسفلت ورصف وجسور وتقاطعات',
    fields: _roadsFields,
    trades: <String>['مقاول بنية تحتية', 'أسفلت و رصف', 'حفر و أساسات'],
    scopes: _executionOnly,
    shared: _civilWorksShared,
    keywords: <String>['طريق', 'أسفلت', 'سفلتة', 'جسر'],
  ),
  'utilities': ProjectTypeSpec(
    key: 'utilities',
    label: 'شبكات مياه وصرف وكهرباء',
    family: ProjectFamily.civil,
    hint: 'شبكات مياه وصرف صحي وكهرباء وتصريف أمطار لمخطط أو موقع',
    fields: _utilitiesFields,
    trades: <String>['مقاول بنية تحتية', 'سباك', 'كهربائي', 'حفر و أساسات', 'تمديد غاز'],
    scopes: _executionOnly,
    shared: _civilWorksShared,
    keywords: <String>['شبكة مياه', 'صرف صحي', 'تصريف أمطار', 'كيابل'],
  ),
  'waterWorks': ProjectTypeSpec(
    key: 'waterWorks',
    label: 'آبار وخزانات وبيارات',
    family: ProjectFamily.civil,
    hint: 'حفر آبار، وبناء خزانات أرضية وعلوية، وبيارات',
    fields: _waterWorksFields,
    trades: <String>['حفر آبار', 'حفر و أساسات', 'سباك', 'عزل خزانات', 'مقاول بنية تحتية'],
    scopes: _executionOnly,
    shared: _groundWorksShared,
    keywords: <String>['بئر', 'آبار', 'خزان أرضي', 'بيارة'],
  ),
  'marine': ProjectTypeSpec(
    key: 'marine',
    label: 'أعمال بحرية وساحلية',
    family: ProjectFamily.civil,
    hint: 'أرصفة وحواجز بحرية وأعمال ساحلية',
    fields: _marineFields,
    trades: <String>['أعمال بحرية', 'مقاول بنية تحتية', 'مقاول عام', 'لحام'],
    scopes: _executionOnly,
    shared: _civilWorksShared,
    keywords: <String>['بحر', 'رصيف بحري', 'ساحل', 'مرسى'],
  ),
  'industrialWorks': ProjectTypeSpec(
    key: 'industrialWorks',
    label: 'منشآت ومعدات صناعية',
    family: ProjectFamily.civil,
    hint: 'منشآت ومعدات المصانع وخطوط الإنتاج والخزانات الصناعية',
    fields: _industrialWorksFields,
    trades: <String>['تصنيع و توريد', 'لحام', 'ميكانيكي', 'حدادة', 'مقاول عام'],
    scopes: _executionOnly,
    shared: _civilWorksShared,
    keywords: <String>['مصنع', 'صناعي', 'خط إنتاج'],
  ),
  'otherCivil': ProjectTypeSpec(
    key: 'otherCivil',
    label: 'أعمال مدنية أخرى',
    family: ProjectFamily.civil,
    hint: 'عمل مدني لا تجده في القائمة — اشرحه في الوصف',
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
  const SpecSection({required this.title, required this.hint, required this.fields});

  final String title;

  /// The line under the heading: what this step asks and why (owner, 20 Nov 2026). Form copy only.
  final String hint;
  final List<SpecField> fields;
}

/// Every question this project must answer, grouped.
///
/// The order is deliberate: what the customer came to describe first, the
/// paperwork last. Each shared block is cut to the type's [ProjectTypeSpec.shared]: filtered, never reordered. The
/// contract step also leaves out the one question its scope already answers ([kScopesNamingTheSupplier]).
List<SpecSection> sectionsFor(ProjectTypeSpec spec, ProjectScope scope) {
  return <SpecSection>[
    SpecSection(
        title: 'تفاصيل العمل',
        hint: 'ما المطلوب تنفيذه بالضبط — هذه الإجابات هي ما يسعّر عليه المقاول',
        fields: <SpecField>[...spec.fields, ...sharedFieldsOf(spec, kProjectCommonFields)]),
    SpecSection(
        title: 'الموقع والوصول',
        hint: 'كيف يصل المقاول وعماله إلى مكان العمل، وما الذي ينتظرهم هناك',
        fields: sharedFieldsOf(spec, kSiteFields)),
    SpecSection(
        title: 'التوقيت',
        hint: 'متى تريد أن يبدأ العمل، وهل يرحَّب بزيارة قبل التسعير',
        fields: sharedFieldsOf(spec, kTimelineFields)),
    SpecSection(
        title: 'التعاقد',
        hint: 'ما الذي يشمله السعر وكيف يُدفع — يجعل العروض قابلة للمقارنة',
        fields: <SpecField>[
          for (final SpecField f in sharedFieldsOf(spec, _contractFieldsFor(scope)))
            if (!_answeredByTheScope(f, scope)) f,
        ]),
  ];
}

/// The contracts whose own words already say who supplies the materials: «توريد وتنفيذ» («المواد والتنفيذ على
/// المقاول») and «مصنعية فقط» («المواد على المالك»). Under them «توريد المواد» (`materialsBy`) is not asked again.
///
/// Pathwalk F05, 22 Nov 2026 (the owner: «fix it»): the form asked «نطاق التعاقد» on its first step and «توريد المواد»
/// on its fifth, and the second could only repeat the first or contradict it («مصنعية فقط» and then «على المقاول
/// بالكامل»). A maintenance contract names no supplier of its parts, so it still asks. The site's mirror reads this
/// list (backend/tools/generate_project_schema.mjs), so the two forms leave out the same question.
const List<ProjectScope> kScopesNamingTheSupplier = <ProjectScope>[
  ProjectScope.supplyAndInstall,
  ProjectScope.labourOnly,
];

/// Whether [scope] already answers [field] ([kScopesNamingTheSupplier]).
bool _answeredByTheScope(SpecField field, ProjectScope scope) =>
    field.key == 'materialsBy' && kScopesNamingTheSupplier.contains(scope);

/// [block] cut to the questions [spec] asks of it ([ProjectTypeSpec.shared]), in the block's own order.
List<SpecField> sharedFieldsOf(ProjectTypeSpec spec, List<SpecField> block) {
  final List<String>? keys = spec.shared;
  if (keys == null) return block;
  return <SpecField>[
    for (final SpecField f in block)
      if (keys.contains(f.key)) f,
  ];
}

/// The types the form offers in one family, in catalogue order: [typesInFamily] without the retired ones.
List<ProjectTypeSpec> offeredTypesInFamily(ProjectFamily family) => <ProjectTypeSpec>[
      for (final ProjectTypeSpec t in typesInFamily(family))
        if (t.offered) t,
    ];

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
    if (followUpHidden(field, specs)) continue;
    final String? problem = validateSpecField(field, specs[field.key], allowOther: true);
    if (problem != null) return problem;
  }

  // Checked after the loop so a field-level problem is still reported first —
  // it is the one the customer is looking at.
  return projectDeadlineProblem(specs);
}

/// Whether [field] follows a yes/no question ([SpecField.whenTrue]) not answered yes: the form does not draw it and
/// does not send it (`requestSpecsToSend`), so it is not checked either.
///
/// THE ONE PREDICATE for it. The form draws by it, `requestSpecsToSend` sends by it, and both checks skip by it: these
/// validators and `requestProblems`, which gates the stepper and the publish. That last one checked every question of
/// a step until 23 Nov 2026 (found by the site lane porting pform), so a required follow-up behind a «لا», or a stale
/// answer left there, could hold the customer on a step with nothing on screen to fix.
bool followUpHidden(SpecField field, Map<String, dynamic> specs) =>
    field.whenTrue != null && specs[field.whenTrue] != true;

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
    if (followUpHidden(field, specs)) continue;
    final String? problem = validateSpecField(field, specs[field.key], allowOther: true);
    if (problem != null) return problem;
  }
  return null;
}
