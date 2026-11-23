// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/**
 * GENERATED — do not edit by hand.
 *
 * Source: `mobile-app/lib/data/projects/project_schema.dart`
 * Regenerate: `node backend/tools/generate_project_schema.mjs`
 *
 * Edit the Dart catalogue and re-run the generator in the same session. The
 * drift test (`src/lib/__tests__/project.test.ts`) re-reads the Dart off disk
 * and fails if these two disagree — because a phone and a browser asking a
 * customer different questions about the same bathroom is the failure this
 * whole arrangement exists to prevent.
 */
import type { SpecField as BaseSpecField } from "@/lib/generated/propertySchema";

/** A question, with its form copy: the line drawn under it, and the yes/no question it follows, if any. */
export interface SpecField extends BaseSpecField {
  hint?: string;
  whenTrue?: string;
}

export type ProjectFamily = "build" | "improve" | "service" | "technical" | "professional" | "civil";
export type ProjectScope = "supplyAndInstall" | "labourOnly" | "maintenanceContract" | "supplyOnly" | "designOnly" | "supervision";
export type ProjectScopeGroup = "execution" | "supply" | "professional";

export interface ProjectTypeSpec {
  key: string;
  label: string;
  family: ProjectFamily;
  /** The line under the choice: what this service covers. */
  hint: string;
  fields: SpecField[];
  /** Seeds the trade picker; the key `onAskedServiceCreated` fans out on. */
  trades: string[];
  scopes: ProjectScope[];
  /** The shared questions this type asks, by key; null asks every one. Mirrors `ProjectTypeSpec.shared`. */
  shared: string[] | null;
  /** False for a type the form no longer offers; its projects still read. */
  offered: boolean;
  /** Other words a customer might search for this service by. */
  keywords: string[];
}

export interface SpecSection {
  title: string;
  /** The line under the heading. */
  hint: string;
  fields: SpecField[];
}

/** KEEP IN SYNC with `firestore.rules` — it can size this map, never read it. */
export const MAX_PROJECT_SPEC_ENTRIES = 50;

export const PROJECT_FAMILIES: ProjectFamily[] = [
  "build",
  "improve",
  "service",
  "technical",
  "professional",
  "civil"
];

export const PROJECT_FAMILY_LABEL: Record<ProjectFamily, string> = {
  "build": "بناء وإنشاء",
  "improve": "تشطيب وتطوير",
  "service": "خدمات وصيانة",
  "technical": "أنظمة وتقنيات",
  "professional": "هندسة وتوريد وتأجير",
  "civil": "بنية تحتية وأعمال مدنية"
};

export const PROJECT_FAMILY_HINT: Record<ProjectFamily, string> = {
  "build": "مبنى جديد أو ملحق أو هيكل، من الحفر حتى التسليم",
  "improve": "تشطيب أو تجديد عقار قائم: دهان، بلاط، جبس، حمامات، مطابخ",
  "service": "سباكة، كهرباء، تكييف، تركيب وصيانة، نظافة، نقل عفش",
  "technical": "كاميرات، إنذار حريق، شبكات وانتركم، طاقة شمسية، مصاعد",
  "professional": "تصميم وإشراف ومساحة، توريد مواد، تأجير معدات وعمالة",
  "civil": "طرق، شبكات مياه وصرف، آبار، أعمال بحرية وصناعية"
};

export const PROJECT_SCOPES: ProjectScope[] = [
  "supplyAndInstall",
  "labourOnly",
  "maintenanceContract",
  "supplyOnly",
  "designOnly",
  "supervision"
];

export const PROJECT_SCOPE_LABEL: Record<ProjectScope, string> = {
  "supplyAndInstall": "توريد وتنفيذ",
  "labourOnly": "مصنعية فقط",
  "maintenanceContract": "عقد صيانة دورية",
  "supplyOnly": "توريد فقط",
  "designOnly": "تصميم ومخططات",
  "supervision": "إشراف ومتابعة"
};

export const PROJECT_SCOPE_HINT: Record<ProjectScope, string> = {
  "supplyAndInstall": "المواد والتنفيذ على المقاول",
  "labourOnly": "التنفيذ على المقاول والمواد على المالك",
  "maintenanceContract": "زيارات دورية بعقد ممتد",
  "supplyOnly": "توريد المواد فقط بدون تنفيذ",
  "designOnly": "مخططات وتصاميم بدون تنفيذ",
  "supervision": "متابعة التنفيذ والاعتماد الفني"
};

export const PROJECT_SCOPE_GROUP: Record<ProjectScope, ProjectScopeGroup> = {
  "supplyAndInstall": "execution",
  "labourOnly": "execution",
  "maintenanceContract": "execution",
  "supplyOnly": "supply",
  "designOnly": "professional",
  "supervision": "professional"
};

/** The contracts whose own words say who supplies the materials: «توريد المواد» is not asked under them. Mirrors `kScopesNamingTheSupplier`. */
export const SCOPES_NAMING_THE_SUPPLIER: ProjectScope[] = [
  "supplyAndInstall",
  "labourOnly"
];

export const PROJECT_COMMON_FIELDS: SpecField[] = [
  {
    "key": "propertyKind",
    "label": "نوع العقار",
    "kind": "choice",
    "options": [
      "فيلا",
      "شقة",
      "دور في فيلا",
      "عمارة سكنية",
      "محل تجاري",
      "مكتب",
      "مستودع",
      "أرض فضاء",
      "استراحة",
      "مسجد",
      "منشأة أخرى"
    ],
    "required": true,
    "hint": "المكان الذي سيُنفذ فيه العمل: فيلا أو شقة أو محل أو غيرها"
  },
  {
    "key": "propertyStatus",
    "label": "حالة العقار",
    "kind": "choice",
    "options": [
      "تحت الإنشاء",
      "جديد غير مسكون",
      "مسكون حالياً",
      "مغلق",
      "قديم يحتاج ترميم"
    ],
    "required": true,
    "hint": "المكان المسكون يحتاج حماية للأثاث وأوقات عمل مناسبة"
  },
  {
    "key": "builtArea",
    "label": "المساحة المشمولة بالعمل",
    "kind": "decimal",
    "unit": "م²",
    "min": 0,
    "max": 10000000,
    "hint": "مساحة الجزء الذي يشمله العمل بالمتر المربع — التقريب يكفي"
  },
  {
    "key": "floors",
    "label": "عدد الأدوار المشمولة",
    "kind": "integer",
    "min": 0,
    "max": 60,
    "hint": "كم دورًا يشمله العمل، مع الأرضي — مثال: 2"
  },
  {
    "key": "hasDrawings",
    "label": "المخططات",
    "kind": "choice",
    "options": [
      "مخططات معتمدة جاهزة",
      "مخططات مبدئية",
      "لا توجد مخططات"
    ],
    "hint": "المخططات المعتمدة تتيح للمقاول تسعيرًا أدق"
  },
  {
    "key": "decisionMaker",
    "label": "صاحب القرار",
    "kind": "choice",
    "options": [
      "المالك",
      "وكيل المالك",
      "إدارة الشركة",
      "اتحاد ملاك"
    ],
    "hint": "من يعتمد العرض ويوقّع العقد"
  }
];

export const SITE_FIELDS: SpecField[] = [
  {
    "key": "accessRoad",
    "label": "الوصول للموقع",
    "kind": "choice",
    "options": [
      "شارع رئيسي",
      "شارع فرعي",
      "ممر ضيق",
      "طريق ترابي"
    ],
    "required": true,
    "hint": "الطريق إلى باب الموقع — يحدد حجم السيارات والمعدات"
  },
  {
    "key": "truckAccess",
    "label": "يمكن دخول شاحنة أو مضخة",
    "kind": "boolean",
    "hint": "تصل شاحنة المواد أو مضخة الخرسانة إلى باب الموقع"
  },
  {
    "key": "parking",
    "label": "موقف قريب للمعدات",
    "kind": "choice",
    "options": [
      "متوفر",
      "محدود",
      "غير متوفر"
    ],
    "hint": "مكان قريب تقف فيه سيارة الفني أو المعدات"
  },
  {
    "key": "floorLevel",
    "label": "الدور",
    "kind": "integer",
    "min": 0,
    "max": 60,
    "hint": "الدور الذي فيه العمل — اكتب 0 للدور الأرضي"
  },
  {
    "key": "hasElevator",
    "label": "يوجد مصعد",
    "kind": "boolean",
    "hint": "مصعد يصل إلى دور العمل لنقل المواد والعدة"
  },
  {
    "key": "utilitiesOnSite",
    "label": "المتوفر بالموقع",
    "kind": "multiChoice",
    "options": [
      "كهرباء",
      "ماء",
      "صرف صحي",
      "لا شيء"
    ],
    "hint": "ما يتوفر في الموقع الآن — اختر كل ما ينطبق"
  },
  {
    "key": "siteStorage",
    "label": "يوجد مكان لتخزين المواد",
    "kind": "boolean",
    "hint": "مكان آمن تبقى فيه المواد والعدة بين أيام العمل"
  },
  {
    "key": "workingHours",
    "label": "أوقات العمل المسموحة",
    "kind": "choice",
    "options": [
      "طوال اليوم",
      "نهاراً فقط",
      "ليلاً فقط",
      "عطلة نهاية الأسبوع فقط"
    ],
    "hint": "الأوقات التي يسمح فيها المبنى أو الحي بالعمل"
  },
  {
    "key": "accessNotes",
    "label": "ملاحظات على الوصول",
    "kind": "text",
    "hint": "ما يلزم معرفته للوصول — مثال: المدخل من الشارع الخلفي"
  }
];

export const TIMELINE_FIELDS: SpecField[] = [
  {
    "key": "startWindow",
    "label": "موعد البدء",
    "kind": "choice",
    "options": [
      "فوراً",
      "خلال أسبوع",
      "خلال شهر",
      "خلال ٣ أشهر",
      "غير محدد"
    ],
    "required": true,
    "hint": "متى تريد أن يبدأ العمل — يرتب المقاول جدوله عليه"
  },
  {
    "key": "durationExpectation",
    "label": "المدة المتوقعة",
    "kind": "choice",
    "options": [
      "أيام",
      "أسبوعان",
      "شهر",
      "٣ أشهر",
      "٦ أشهر",
      "أكثر من سنة",
      "حسب رأي المقاول"
    ],
    "hint": "كم تتوقع أن يستغرق العمل — أو اترك تقديره للمقاول"
  },
  {
    "key": "hardDeadline",
    "label": "موعد نهائي ملزم (إن وجد)",
    "kind": "text",
    "hint": "تاريخ يجب أن ينتهي العمل قبله — مثال: قبل رمضان"
  },
  {
    "key": "siteVisitWelcome",
    "label": "أرحّب بزيارة الموقع قبل التسعير",
    "kind": "boolean",
    "hint": "الزيارة تجعل السعر أدق وتقلل المفاجآت أثناء العمل"
  }
];

export const EXECUTION_FIELDS: SpecField[] = [
  {
    "key": "materialsBy",
    "label": "توريد المواد",
    "kind": "choice",
    "options": [
      "على المقاول بالكامل",
      "على المالك بالكامل",
      "مشترك"
    ],
    "required": true,
    "hint": "من يشتري المواد ويوصلها: المقاول أو أنت أو كلاكما"
  },
  {
    "key": "materialGrade",
    "label": "مستوى المواد المطلوب",
    "kind": "choice",
    "options": [
      "اقتصادي",
      "متوسط",
      "ممتاز",
      "حسب توصية المقاول"
    ],
    "hint": "جودة المواد وسعرها — أو اترك الاختيار لتوصية المقاول"
  },
  {
    "key": "permitStatus",
    "label": "التصاريح",
    "kind": "choice",
    "options": [
      "صادرة",
      "قيد الإصدار",
      "مطلوبة من المقاول",
      "غير مطلوبة"
    ],
    "hint": "رخصة البلدية أو تصريح الجهة المختصة إن احتاجها العمل"
  },
  {
    "key": "debrisRemoval",
    "label": "إزالة المخلفات على المقاول",
    "kind": "boolean",
    "hint": "نقل المخلفات خارج الموقع ضمن السعر"
  },
  {
    "key": "warrantyExpected",
    "label": "الضمان المطلوب",
    "kind": "choice",
    "options": [
      "بدون",
      "٦ أشهر",
      "سنة",
      "سنتان",
      "٥ سنوات"
    ],
    "hint": "مدة ضمان المقاول على عمله بعد التسليم"
  },
  {
    "key": "paymentPreference",
    "label": "طريقة الدفع المفضلة",
    "kind": "choice",
    "options": [
      "دفعات حسب المراحل",
      "٥٠٪ مقدم",
      "عند الإنجاز",
      "حسب الاتفاق"
    ],
    "hint": "كيف تفضّل الدفع — والاتفاق النهائي في العقد"
  },
  {
    "key": "contractorRequirements",
    "label": "متطلبات المقاول",
    "kind": "multiChoice",
    "options": [
      "سجل تجاري",
      "تأمينات اجتماعية",
      "شهادة سعودة",
      "تأمين ضد الأخطار",
      "لا يوجد"
    ],
    "hint": "الوثائق التي تطلبها من المقاول — اختر كل ما يلزم"
  }
];

export const SUPPLY_SCOPE_FIELDS: SpecField[] = [
  {
    "key": "deliveryToSite",
    "label": "مطلوب التوصيل للموقع",
    "kind": "boolean",
    "required": true,
    "hint": "يوصل المورّد المواد إلى موقعك، أو تستلمها من عنده"
  },
  {
    "key": "offloadingBy",
    "label": "التنزيل والتفريغ على",
    "kind": "choice",
    "options": [
      "المورّد",
      "المالك"
    ],
    "hint": "من ينزّل المواد من السيارة عند وصولها"
  },
  {
    "key": "quantitiesKnown",
    "label": "الكميات",
    "kind": "choice",
    "options": [
      "محددة بجدول كميات",
      "تقديرية",
      "يحددها المورّد بعد المعاينة"
    ],
    "required": true,
    "hint": "هل الكميات محسوبة بجدول، أم تقريبية، أم يحسبها المورّد"
  }
];

export const PROFESSIONAL_FIELDS: SpecField[] = [
  {
    "key": "deliverables",
    "label": "المطلوب تسليمه",
    "kind": "multiChoice",
    "options": [
      "مخطط معماري",
      "مخطط إنشائي",
      "مخطط كهرباء وسباكة",
      "تصميم داخلي",
      "إظهار ثلاثي الأبعاد",
      "جدول كميات",
      "تقرير فني",
      "إشراف دوري"
    ],
    "required": true,
    "hint": "ما تستلمه من المكتب في النهاية — اختر كل ما تحتاجه"
  },
  {
    "key": "authorityApproval",
    "label": "مطلوب اعتماد من الأمانة أو البلدية",
    "kind": "boolean",
    "hint": "يتولى المكتب اعتماد المخططات أو التقرير من الجهة الرسمية"
  },
  {
    "key": "visitsPerMonth",
    "label": "عدد الزيارات الشهرية المطلوبة",
    "kind": "integer",
    "min": 0,
    "max": 60,
    "hint": "كم مرة يزور المهندس الموقع في الشهر — مثال: 4"
  }
];

export const PROJECT_TYPES: Record<string, ProjectTypeSpec> = {
  "structure": {
    "key": "structure",
    "label": "بناء عظم",
    "family": "build",
    "hint": "الهيكل الخرساني من الأساسات حتى السقف، بدون تشطيب",
    "fields": [
      {
        "key": "buildingSubType",
        "label": "نوع المبنى",
        "kind": "choice",
        "options": [
          "فيلا أو قصر مستقل",
          "دوبلكس أو تاون هاوس",
          "عمارة شقق سكنية",
          "عمارة سكنية تجارية",
          "استراحة أو شاليه أو مزرعة",
          "مبنى تجاري أو مكاتب",
          "مصنع أو مستودع أو ورشة",
          "مجمع سكني (كمباوند)",
          "مدرسة أو حضانة أو معهد",
          "مستوصف أو مستشفى",
          "فندق أو شقق مخدومة",
          "قاعة أو مطعم أو منشأة ترفيهية"
        ],
        "required": true,
        "hint": "المبنى الذي يشمله العمل واستخدامه — مثال: عمارة شقق سكنية"
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "مساحة الأرض كاملة كما في الصك"
      },
      {
        "key": "structureSystem",
        "label": "نظام الإنشاء",
        "kind": "choice",
        "options": [
          "خرسانة مسلحة",
          "هيكل حديد",
          "بلوك حامل",
          "سابق الصب"
        ],
        "hint": "المادة التي يقوم عليها هيكل المبنى"
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean",
        "hint": "دور تحت مستوى الأرض"
      },
      {
        "key": "soilReportAvailable",
        "label": "يوجد تقرير فحص تربة",
        "kind": "boolean",
        "hint": "تقرير مختبر عن التربة يحدد نوع الأساسات المناسب"
      },
      {
        "key": "slabsCount",
        "label": "عدد الأسقف",
        "kind": "integer",
        "min": 0,
        "max": 60,
        "hint": "سقف لكل دور، مع سقف الملحق — مثال: أرضي وأول وملحق = 3"
      },
      {
        "key": "roofType",
        "label": "نوع السقف",
        "kind": "choice",
        "options": [
          "مصمت",
          "هوردي",
          "مفرغ",
          "حديد ومظلة"
        ],
        "hint": "هوردي: سقف خفيف ببلوك داخله · مصمت: خرسانة كاملة"
      }
    ],
    "trades": [
      "مقاول عام",
      "عظم بالمواد",
      "نجار مسلح",
      "حداد مسلح",
      "صب خرسانة و مضخات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "عظم",
      "هيكل",
      "خرسانة",
      "مسلح",
      "فلة",
      "عمارة",
      "بيت"
    ]
  },
  "turnkey": {
    "key": "turnkey",
    "label": "مبنى تسليم مفتاح",
    "family": "build",
    "hint": "مبنى كامل من الصفر حتى استلام المفتاح، بالتشطيب",
    "fields": [
      {
        "key": "buildingSubType",
        "label": "نوع المبنى",
        "kind": "choice",
        "options": [
          "فيلا أو قصر مستقل",
          "دوبلكس أو تاون هاوس",
          "عمارة شقق سكنية",
          "عمارة سكنية تجارية",
          "استراحة أو شاليه أو مزرعة",
          "مبنى تجاري أو مكاتب",
          "مصنع أو مستودع أو ورشة",
          "مجمع سكني (كمباوند)",
          "مدرسة أو حضانة أو معهد",
          "مستوصف أو مستشفى",
          "فندق أو شقق مخدومة",
          "قاعة أو مطعم أو منشأة ترفيهية"
        ],
        "required": true,
        "hint": "المبنى الذي يشمله العمل واستخدامه — مثال: عمارة شقق سكنية"
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "مساحة الأرض كاملة كما في الصك"
      },
      {
        "key": "structureSystem",
        "label": "نظام الإنشاء",
        "kind": "choice",
        "options": [
          "خرسانة مسلحة",
          "هيكل حديد",
          "بلوك حامل",
          "سابق الصب"
        ],
        "hint": "المادة التي يقوم عليها هيكل المبنى"
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean",
        "hint": "دور تحت مستوى الأرض"
      },
      {
        "key": "finishLevel",
        "label": "مستوى التشطيب",
        "kind": "choice",
        "options": [
          "اقتصادي",
          "عادي",
          "فاخر",
          "فندقي"
        ],
        "hint": "يحدد نوع المواد ودقة العمل، ومعهما السعر"
      },
      {
        "key": "unitsCount",
        "label": "عدد الوحدات",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "hint": "الشقق أو الوحدات في المبنى — اكتب 1 لفيلا واحدة"
      },
      {
        "key": "annexes",
        "label": "ملحقات مطلوبة",
        "kind": "multiChoice",
        "options": [
          "ملحق خارجي",
          "مسبح",
          "مصعد",
          "سور خارجي",
          "مظلة سيارات",
          "غرفة حارس",
          "لا يوجد"
        ],
        "hint": "ما يُبنى مع المبنى الأساسي — اختر كل ما تحتاجه"
      }
    ],
    "trades": [
      "تسليم مفتاح",
      "مقاول عام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "builtArea",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "فيلا",
      "فلة",
      "بناء بيت",
      "عمارة",
      "مقاول"
    ]
  },
  "extension": {
    "key": "extension",
    "label": "توسعة أو ملحق أو دور إضافي",
    "family": "build",
    "hint": "ملحق أو غرفة أو دور إضافي فوق مبنى قائم أو بجانبه",
    "fields": [
      {
        "key": "extensionSubType",
        "label": "الغرض من الإضافة",
        "kind": "choice",
        "options": [
          "مجلس رجال",
          "غرفة نوم أو جناح",
          "مطبخ إضافي أو خارجي",
          "صالة أو غرفة معيشة",
          "شقق للتأجير (دور استثماري)",
          "غرفة سائق أو خادمة",
          "محل أو مكتب",
          "مخزن أو غرفة خدمات",
          "مصلى",
          "مصعد أو درج"
        ],
        "hint": "استخدام الإضافة — يحدد تشطيبها وتمديداتها"
      },
      {
        "key": "structureSystem",
        "label": "نظام الإنشاء",
        "kind": "choice",
        "options": [
          "خرسانة مسلحة",
          "هيكل حديد",
          "بلوك حامل",
          "سابق الصب"
        ],
        "hint": "المادة التي يقوم عليها هيكل المبنى"
      },
      {
        "key": "extensionKind",
        "label": "نوع التوسعة",
        "kind": "choice",
        "options": [
          "دور إضافي",
          "ملحق أرضي",
          "ملحق سطح",
          "توسعة غرفة",
          "مظلة أو سور"
        ],
        "required": true,
        "hint": "أين تكون الإضافة: فوق المبنى أو بجانبه أو داخله"
      },
      {
        "key": "existingStructureChecked",
        "label": "تم فحص قدرة المبنى القائم على التحميل",
        "kind": "boolean",
        "hint": "تقرير مهندس بأن الأساسات والأعمدة تتحمل الإضافة"
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean",
        "hint": "دور تحت مستوى الأرض"
      }
    ],
    "trades": [
      "مقاول عام",
      "بناء"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "ملحق",
      "غرفة",
      "دور ثاني",
      "توسعة"
    ]
  },
  "sitework": {
    "key": "sitework",
    "label": "حفر وأساسات وأعمال موقع",
    "family": "build",
    "hint": "حفر وردم ودك وأساسات وتسوية أرض قبل البناء",
    "fields": [
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "مساحة الأرض كاملة كما في الصك"
      },
      {
        "key": "siteworkKind",
        "label": "نوع العمل",
        "kind": "multiChoice",
        "options": [
          "حفر",
          "ردم",
          "تسوية",
          "أساسات",
          "هدم مبنى قائم",
          "إزالة مخلفات",
          "رصف",
          "دك وتحسين التربة",
          "تنظيف وتجريف الأرض",
          "فحص تربة وحفر اختباري",
          "تدعيم جوانب الحفر (شورنج)",
          "حفر خنادق للخدمات",
          "كسر ونسف الصخور",
          "نزح المياه الجوفية",
          "خوازيق وأساسات عميقة"
        ],
        "required": true,
        "hint": "أعمال الأرض المطلوبة — اختر كل ما ينطبق"
      },
      {
        "key": "excavationDepthM",
        "label": "عمق الحفر التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100,
        "hint": "من سطح الأرض إلى قاع الحفر بالمتر — مثال: 3"
      },
      {
        "key": "soilReportAvailable",
        "label": "يوجد تقرير فحص تربة",
        "kind": "boolean",
        "hint": "تقرير مختبر عن التربة يحدد نوع الأساسات المناسب"
      },
      {
        "key": "rockExpected",
        "label": "يتوقع وجود صخور",
        "kind": "boolean",
        "hint": "الصخر يحتاج كسارات ويرفع سعر الحفر كثيرًا"
      }
    ],
    "trades": [
      "حفر و أساسات",
      "هدم و إزالة",
      "أسفلت و رصف",
      "نقل مخلفات بناء",
      "فحص تربة و مختبرات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "حفر",
      "ردم",
      "دك",
      "أساسات",
      "تسوية"
    ]
  },
  "steelStructure": {
    "key": "steelStructure",
    "label": "هناجر ومظلات وسواتر",
    "family": "build",
    "hint": "هناجر ومستودعات ومظلات سيارات وسواتر وبيوت شعر",
    "fields": [
      {
        "key": "steelStructureSubType",
        "label": "نوع المنشأة",
        "kind": "choice",
        "options": [
          "مظلة سيارات",
          "هنجر أو مستودع",
          "مظلة جلسات أو حوش",
          "ساتر معدني (سطح أو مكيفات)",
          "مظلة ساحة أو ممشى",
          "غرف جاهزة (ساندوتش بانل)",
          "كرفان أو كابينة جاهزة",
          "خيمة أو بيت شعر",
          "ميزانين حديد",
          "مظلة محطة وقود",
          "برج أو سارية (اتصالات)",
          "سلالم وممرات حديد"
        ],
        "hint": "ما الذي يُبنى من الحديد — يحدد التصميم والسماكات"
      },
      {
        "key": "spanM",
        "label": "البحر (المسافة بين الأعمدة)",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أكبر مسافة بلا أعمدة بالمتر — مثال: 12"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      },
      {
        "key": "coverageType",
        "label": "نوع التغطية",
        "kind": "choice",
        "options": [
          "ساندوتش بانل",
          "صاج",
          "قماش (PVC)",
          "بولي كربونيت",
          "خرسانة"
        ],
        "required": true,
        "hint": "المادة التي تغطي السقف أو الجوانب"
      },
      {
        "key": "foundationsIncluded",
        "label": "الأساسات ضمن العمل",
        "kind": "boolean",
        "hint": "قواعد خرسانية تُثبت عليها الأعمدة ضمن السعر"
      }
    ],
    "trades": [
      "هناجر و مستودعات",
      "مظلات و سواتر",
      "ساندوتش بانل",
      "حدادة",
      "بيوت شعر و خيام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "supplyOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "floorLevel",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "مظلة",
      "مظلات",
      "سواتر",
      "هنجر",
      "مستودع",
      "خيمة",
      "بيت شعر",
      "برجولة",
      "برقولة"
    ]
  },
  "externalWorks": {
    "key": "externalWorks",
    "label": "أسوار وأعمال خارجية",
    "family": "build",
    "hint": "أسوار وبوابات وأرصفة وممرات حول المبنى",
    "fields": [
      {
        "key": "externalWorksSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "سور بلك أو خرسانة",
          "سور حديد وشبك",
          "بوابات مداخل",
          "رصف إنترلوك",
          "سفلتة مداخل وساحات",
          "جدران استنادية"
        ],
        "required": true,
        "hint": "العمل المطلوب حول المبنى — يحدد المواد والمعدات"
      },
      {
        "key": "externalLengthM",
        "label": "طول السور أو الجدار",
        "kind": "decimal",
        "unit": "م",
        "min": 1,
        "max": 5000,
        "hint": "مجموع أطوال السور أو الجدار بالمتر — مثال: 120. الرصف والسفلتة تُسعَّر بالمساحة أدناه"
      },
      {
        "key": "externalHeightM",
        "label": "ارتفاع السور أو الجدار",
        "kind": "decimal",
        "unit": "م",
        "min": 0.5,
        "max": 10,
        "hint": "من الأرض إلى أعلى السور أو الجدار بالمتر — مثال: 3"
      },
      {
        "key": "externalGatesCount",
        "label": "عدد البوابات",
        "kind": "integer",
        "min": 0,
        "max": 50,
        "hint": "بوابات السيارات وأبواب المشاة المطلوب تصنيعها أو تركيبها — مثال: 2"
      }
    ],
    "trades": [
      "بناء",
      "حدادة",
      "حديد مشغول و ستانلس",
      "أسفلت و رصف",
      "مقاول عام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "سور",
      "أسوار",
      "بوابة",
      "رصيف",
      "انترلوك",
      "بردورات",
      "بردورة"
    ]
  },
  "sportsFacilities": {
    "key": "sportsFacilities",
    "label": "ملاعب ومنشآت رياضية",
    "family": "build",
    "hint": "ملاعب كرة وتنس وبادل ومنشآت رياضية",
    "fields": [
      {
        "key": "sportsFacilitiesSubType",
        "label": "نوع الملعب أو المنشأة",
        "kind": "choice",
        "options": [
          "ملعب بادل",
          "ملعب كرة قدم (عشب صناعي)",
          "ملعب كرة سلة أو طائرة أو تنس",
          "صالة رياضية مغطاة",
          "مضمار جري وأرضيات رياضية",
          "ملعب ألعاب أطفال",
          "مسبح عام أو رياضي",
          "ميدان رماية"
        ],
        "required": true,
        "hint": "لكل ملعب أرضيته ومقاساته وإنارته"
      },
      {
        "key": "sportsCourtsCount",
        "label": "عدد الملاعب",
        "kind": "integer",
        "min": 1,
        "max": 50,
        "hint": "كم ملعباً من النوع المختار — مثال: 2. للصالة أو المسبح أو المضمار اكتب 1"
      },
      {
        "key": "sportsCover",
        "label": "التغطية",
        "kind": "choice",
        "options": [
          "مكشوف",
          "مظلل",
          "صالة مغطاة"
        ],
        "hint": "في الهواء الطلق، أو تحت مظلة، أو داخل مبنى مغلق — يغيّر الهيكل والتكلفة"
      },
      {
        "key": "sportsLighting",
        "label": "إنارة ليلية",
        "kind": "boolean",
        "hint": "كشافات على أعمدة للعب بعد المغرب"
      }
    ],
    "trades": [
      "ملاعب رياضية",
      "تنسيق حدائق و عشب صناعي",
      "مظلات و سواتر",
      "إيبوكسي و أرضيات",
      "مقاول عام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "ملعب",
      "بادل",
      "تنس",
      "نجيل"
    ]
  },
  "agriWorks": {
    "key": "agriWorks",
    "label": "مشاريع زراعية وحيوانية",
    "family": "build",
    "hint": "حظائر وبيوت محمية ومزارع ومشاريع زراعية",
    "fields": [
      {
        "key": "agriWorksSubType",
        "label": "نوع المشروع",
        "kind": "choice",
        "options": [
          "بيوت محمية",
          "عنبر دواجن",
          "حظيرة أغنام أو أبقار أو إبل",
          "ري زراعي (محوري أو تنقيط)",
          "مصنع أو مبرد تمور",
          "مزرعة أسماك وأحواض",
          "مشتل أو منحل"
        ],
        "required": true,
        "hint": "المنشأة الزراعية أو الحيوانية المطلوب تنفيذها"
      },
      {
        "key": "agriUnitsCount",
        "label": "عدد البيوت أو العنابر أو الحظائر",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم بيتاً محمياً أو عنبراً أو حظيرة أو حوضاً — مثال: 4. للري تكفي المساحة أدناه (الهكتار 10000 م²)"
      },
      {
        "key": "agriWaterSource",
        "label": "مصدر المياه",
        "kind": "choice",
        "options": [
          "بئر",
          "شبكة المياه",
          "وايتات",
          "لا يوجد بعد"
        ],
        "hint": "من أين تأتي المياه للري أو للمنشأة — يحدد المضخات والخزانات"
      }
    ],
    "trades": [
      "هناجر و مستودعات",
      "ساندوتش بانل",
      "شبكات ري",
      "طاقة شمسية",
      "مقاول عام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "مزرعة",
      "حظيرة",
      "بيت محمي",
      "دواجن"
    ]
  },
  "demolition": {
    "key": "demolition",
    "label": "هدم وإزالة",
    "family": "build",
    "hint": "هدم مبنى أو جزء منه وإزالة المخلفات من الموقع",
    "fields": [
      {
        "key": "demolitionSubType",
        "label": "نوع الهدم المطلوب",
        "kind": "choice",
        "options": [
          "هدم مبنى كامل",
          "هدم دور أو ملحق",
          "هدم سور",
          "هدم جدران داخلية",
          "تكسير بلاط وأرضيات",
          "تكسير حمامات أو مطبخ",
          "إزالة جبس وتشطيبات",
          "تكسير خرسانة وقواعد",
          "فك مظلات وهناجر"
        ],
        "required": true,
        "hint": "ما الذي يُهدم أو يُكسر — يحدد المعدات والعمالة"
      },
      {
        "key": "structureSystem",
        "label": "نظام الإنشاء",
        "kind": "choice",
        "options": [
          "خرسانة مسلحة",
          "هيكل حديد",
          "بلوك حامل",
          "سابق الصب"
        ],
        "hint": "المادة التي يقوم عليها هيكل المبنى"
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean",
        "hint": "دور تحت مستوى الأرض"
      },
      {
        "key": "demolitionAdjacent",
        "label": "المبنى ملاصق لمبانٍ أخرى",
        "kind": "boolean",
        "hint": "الهدم بجوار الجيران يحتاج حذرًا ومعدات أصغر"
      },
      {
        "key": "demolitionKeepParts",
        "label": "توجد أجزاء يجب الحفاظ عليها",
        "kind": "boolean",
        "hint": "مثل جدار مشترك مع الجار أو جزء من المبنى يبقى"
      },
      {
        "key": "demolitionSalvage",
        "label": "يأخذ المقاول الحديد والمواد القابلة للبيع",
        "kind": "boolean",
        "hint": "غالبًا ينخفض سعر الهدم إن احتسب المقاول قيمتها"
      }
    ],
    "trades": [
      "هدم و إزالة",
      "نقل مخلفات بناء",
      "تأجير معدّات ثقيلة",
      "مقاول عام"
    ],
    "scopes": [
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "permitStatus",
      "debrisRemoval",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "هدم",
      "تكسير",
      "إزالة"
    ]
  },
  "otherBuild": {
    "key": "otherBuild",
    "label": "أعمال بناء أخرى",
    "family": "build",
    "hint": "عمل بناء لا تجده في القائمة — اشرحه في الوصف",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true,
        "hint": "اكتب العمل باختصار — مثال: تركيب مصعد خارجي"
      }
    ],
    "trades": [
      "مقاول عام",
      "أخرى"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract",
      "supplyOnly",
      "designOnly",
      "supervision"
    ],
    "shared": null,
    "offered": true,
    "keywords": []
  },
  "finishing": {
    "key": "finishing",
    "label": "تشطيب داخلي",
    "family": "improve",
    "hint": "تشطيب عقار كامل: لياسة وكهرباء وسباكة ودهان وأرضيات",
    "fields": [
      {
        "key": "finishingSubType",
        "label": "نشاط المكان",
        "kind": "choice",
        "options": [
          "سكني (شقة أو فيلا)",
          "مكتب أو مقر إداري",
          "محل أو معرض",
          "مطعم أو كافيه",
          "عيادة أو مركز طبي",
          "صالون أو سبا",
          "فندق أو شقق مخدومة",
          "مدرسة أو حضانة أو معهد",
          "قاعة مناسبات أو استراحة",
          "نادٍ أو صالة رياضية",
          "مسجد أو مصلى",
          "ورشة أو مستودع أو مصنع"
        ],
        "hint": "استخدام المكان بعد التشطيب — لكل نشاط مواصفاته"
      },
      {
        "key": "finishLevel",
        "label": "مستوى التشطيب",
        "kind": "choice",
        "options": [
          "اقتصادي",
          "عادي",
          "فاخر",
          "فندقي"
        ],
        "hint": "يحدد نوع المواد ودقة العمل، ومعهما السعر"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "hint": "دورات المياه المشمولة بالعمل، الكاملة منها والصغيرة"
      },
      {
        "key": "finishingWorks",
        "label": "الأعمال المطلوبة",
        "kind": "multiChoice",
        "options": [
          "لياسة ومحارة",
          "دهانات",
          "بلاط وأرضيات",
          "جبس بورد",
          "أبواب",
          "نوافذ وألمنيوم",
          "كهرباء",
          "سباكة",
          "تكييف",
          "ورق جدران"
        ],
        "required": true,
        "hint": "اختر كل الأعمال التي يشملها التشطيب"
      },
      {
        "key": "currentState",
        "label": "وضع التشطيب الحالي",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب قديم",
          "مشطب جزئياً"
        ],
        "hint": "عظم: هيكل بلا لياسة ولا تمديدات"
      }
    ],
    "trades": [
      "تشطيب",
      "مليس",
      "دهان",
      "مبلط",
      "معلم جبس"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "تشطيب",
      "تشطيبات"
    ]
  },
  "renovation": {
    "key": "renovation",
    "label": "ترميم وتجديد",
    "family": "improve",
    "hint": "تجديد عقار قديم أو متضرر وإصلاح ما تلف فيه",
    "fields": [
      {
        "key": "renovationSubType",
        "label": "نوع الترميم",
        "kind": "choice",
        "options": [
          "تجديد شامل (منزل أو شقة)",
          "تجديد جزئي (غرف محددة)",
          "إصلاح أضرار (حريق أو سيول)",
          "ترميم بيت قديم (شعبي)",
          "معالجة ملاحظات الاستلام",
          "تجهيز للبيع أو التأجير",
          "تغيير نشاط المبنى",
          "تهيئة لذوي الإعاقة",
          "ترميم مبنى تراثي أو تاريخي"
        ],
        "hint": "سبب الترميم ونطاقه العام"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "hint": "دورات المياه المشمولة بالعمل، الكاملة منها والصغيرة"
      },
      {
        "key": "renovationScope",
        "label": "نطاق الترميم",
        "kind": "multiChoice",
        "options": [
          "ترميم إنشائي",
          "معالجة تشققات",
          "معالجة رطوبة وتسربات",
          "إعادة تشطيب",
          "تغيير سباكة",
          "تغيير كهرباء",
          "واجهة خارجية"
        ],
        "required": true,
        "hint": "الأعمال المطلوبة في الترميم — اختر كل ما ينطبق"
      },
      {
        "key": "buildingAge",
        "label": "عمر المبنى",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200,
        "hint": "كم سنة مضت على بنائه تقريبًا — مثال: 20"
      },
      {
        "key": "structuralReport",
        "label": "يوجد تقرير فني سابق",
        "kind": "boolean",
        "hint": "تقرير مهندس عن حالة المبنى أو أسباب تشققاته"
      }
    ],
    "trades": [
      "ترميمات عامة",
      "تشطيب",
      "عزل مائي و حراري"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "ترميم",
      "تجديد",
      "تشققات",
      "شروخ"
    ]
  },
  "painting": {
    "key": "painting",
    "label": "دهانات",
    "family": "improve",
    "hint": "دهان جدران وأسقف وأبواب، داخلي أو خارجي",
    "fields": [
      {
        "key": "paintingSubType",
        "label": "نوع الدهان المطلوب",
        "kind": "choice",
        "options": [
          "دهان داخلي كامل",
          "دهان غرف محددة",
          "دهان واجهات خارجية",
          "دهان أسقف فقط",
          "دهان أبواب وخشب",
          "دهان حديد وأسوار",
          "دهانات ديكورية"
        ],
        "required": true,
        "hint": "أين يكون الدهان وما نوعه — يحدد المساحة والمواد"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "paintWallCondition",
        "label": "حالة الجدران",
        "kind": "choice",
        "options": [
          "جديدة لم تُدهن",
          "دهان قديم بحالة جيدة",
          "فيها تشققات أو تقشر",
          "فيها رطوبة"
        ],
        "hint": "الجدار المتشقق أو الرطب يحتاج معجونًا ومعالجة قبل الدهان"
      },
      {
        "key": "paintColorChange",
        "label": "تغيير اللون الحالي",
        "kind": "boolean",
        "hint": "اللون المختلف كثيرًا عن القديم يحتاج أوجه دهان أكثر"
      },
      {
        "key": "paintBrand",
        "label": "ماركة الدهان المفضلة",
        "kind": "choice",
        "options": [
          "جوتن",
          "الجزيرة",
          "ناشيونال",
          "حسب توصية المقاول"
        ],
        "hint": "تختلف الماركات في السعر والجودة — اتركه إن لم تحدد"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      },
      {
        "key": "scaffoldNeeded",
        "label": "يحتاج سقالات",
        "kind": "boolean",
        "hint": "للأعمال المرتفعة كالواجهات والأسقف العالية"
      }
    ],
    "trades": [
      "دهان",
      "بويجي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floorLevel",
      "hasElevator",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "دهان",
      "بوية",
      "صبغ",
      "صباغ",
      "صباغة",
      "بويات",
      "جوتن"
    ]
  },
  "tiling": {
    "key": "tiling",
    "label": "بلاط وسيراميك ورخام",
    "family": "improve",
    "hint": "تركيب أو تبديل بلاط وسيراميك وبورسلان ورخام، وجلي الرخام",
    "fields": [
      {
        "key": "tilingSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب بلاط جديد",
          "تكسير وتبديل بلاط قديم",
          "تركيب رخام أو جرانيت",
          "جلي وتلميع رخام",
          "ترميم بلاط مكسور",
          "تجديد ترويب البلاط",
          "تركيب درج ونعلات"
        ],
        "required": true,
        "hint": "تركيب جديد أو تبديل أو جلي — لكل منها سعر للمتر"
      },
      {
        "key": "tilingAreas",
        "label": "أماكن العمل",
        "kind": "multiChoice",
        "options": [
          "أرضيات الغرف والصالات",
          "حمامات",
          "مطبخ",
          "درج",
          "حوش أو سطح",
          "واجهات وأسوار"
        ],
        "hint": "اختر كل الأماكن التي يشملها التبليط"
      },
      {
        "key": "tileMaterial",
        "label": "نوع البلاط",
        "kind": "choice",
        "options": [
          "سيراميك",
          "بورسلان",
          "رخام",
          "جرانيت",
          "موزاييك",
          "حجر طبيعي"
        ],
        "hint": "الرخام والجرانيت أصعب تركيبًا من السيراميك وأعلى سعرًا"
      },
      {
        "key": "tileSize",
        "label": "مقاس البلاط",
        "kind": "choice",
        "options": [
          "صغير حتى ٣٠ سم",
          "متوسط نحو ٦٠ سم",
          "كبير ١٢٠ سم فأكثر"
        ],
        "hint": "البلاط الكبير يحتاج أرضية مستوية وتركيبًا أدق"
      }
    ],
    "trades": [
      "مبلط",
      "معلم حجر و رخام",
      "جلي و تلميع رخام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floorLevel",
      "hasElevator",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "بلاط",
      "مبلط",
      "تبليط",
      "سيراميك",
      "بورسلان",
      "رخام",
      "جلي"
    ]
  },
  "plastering": {
    "key": "plastering",
    "label": "لياسة",
    "family": "improve",
    "hint": "لياسة جدران داخلية أو خارجية قبل الدهان",
    "fields": [
      {
        "key": "plasteringSubType",
        "label": "نوع اللياسة المطلوبة",
        "kind": "choice",
        "options": [
          "لياسة داخلية",
          "لياسة خارجية",
          "داخلية وخارجية معًا",
          "لياسة أسقف",
          "لياسة أسوار",
          "ترميم لياسة متشققة",
          "لياسة جبسية"
        ],
        "required": true,
        "hint": "مكان اللياسة ونوعها — الخارجية تحتاج سقالات غالبًا"
      },
      {
        "key": "plasterFinish",
        "label": "السطح النهائي",
        "kind": "choice",
        "options": [
          "ناعم جاهز للدهان",
          "خشن لتركيب البلاط",
          "طرطشة للواجهات"
        ],
        "hint": "ما الذي سيُركب فوق اللياسة بعدها"
      },
      {
        "key": "plasterWallMaterial",
        "label": "مادة الجدران",
        "kind": "choice",
        "options": [
          "بلوك أسمنتي",
          "بلوك حراري",
          "طوب أحمر",
          "خرسانة"
        ],
        "hint": "الخرسانة الملساء تحتاج طرطشة قبل اللياسة لتتماسك"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      },
      {
        "key": "scaffoldNeeded",
        "label": "يحتاج سقالات",
        "kind": "boolean",
        "hint": "للأعمال المرتفعة كالواجهات والأسقف العالية"
      }
    ],
    "trades": [
      "مليس",
      "بناء"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floorLevel",
      "hasElevator",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "لياسة",
      "مليس",
      "محارة",
      "بياض"
    ]
  },
  "gypsum": {
    "key": "gypsum",
    "label": "جبس وأسقف وديكور",
    "family": "improve",
    "hint": "أسقف معلقة وجبس بورد وكرانيش وديكورات جدران",
    "fields": [
      {
        "key": "gypsumSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "أسقف جبس بورد",
          "أسقف جبس بلدي",
          "أسقف مستعارة للمكاتب",
          "كرانيش وزوايا",
          "ديكور جدار أو تلفزيون",
          "قواطع وجدران جبس بورد",
          "بيت ستارة",
          "صيانة جبس متضرر"
        ],
        "required": true,
        "hint": "السقف المعلق أو الديكور المطلوب — لكل نوع سعر للمتر"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "gypsumBoardType",
        "label": "نوع ألواح الجبس",
        "kind": "choice",
        "options": [
          "عادي",
          "مقاوم للرطوبة",
          "مقاوم للحريق"
        ],
        "hint": "المقاوم للرطوبة للحمامات والمطابخ"
      },
      {
        "key": "gypsumLighting",
        "label": "مع إضاءة مخفية أو سبوتات",
        "kind": "boolean",
        "hint": "فتحات الإنارة والإضاءة المخفية تُحسب مع عمل الجبس"
      },
      {
        "key": "gypsumRemoveOld",
        "label": "إزالة جبس قديم",
        "kind": "boolean",
        "hint": "فك السقف أو الديكور القديم قبل تركيب الجديد"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      }
    ],
    "trades": [
      "معلم جبس",
      "ديكورات جبس بورد"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floorLevel",
      "hasElevator",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "جبس",
      "جبسوم",
      "سقف معلق",
      "كرانيش",
      "ديكور"
    ]
  },
  "flooring": {
    "key": "flooring",
    "label": "أرضيات باركيه وإيبوكسي",
    "family": "improve",
    "hint": "باركيه وفينيل وإيبوكسي وأرضيات خشبية أو صناعية",
    "fields": [
      {
        "key": "flooringSubType",
        "label": "نوع الأرضية المطلوبة",
        "kind": "choice",
        "options": [
          "باركيه خشب طبيعي",
          "باركيه لامينيت",
          "أرضيات فينيل (SPC)",
          "إيبوكسي للمستودعات والمصانع",
          "إيبوكسي ديكوري للمنازل",
          "أرضيات مطاطية رياضية",
          "موكيت",
          "صنفرة وتلميع باركيه",
          "إصلاح أو تبديل باركيه"
        ],
        "required": true,
        "hint": "نوع الأرضية أو العمل عليها — لكل نوع مواد وسعر"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "flooringBaseCondition",
        "label": "الأرضية الحالية",
        "kind": "choice",
        "options": [
          "بلاط مستوٍ",
          "خرسانة مستوية",
          "غير مستوية تحتاج تسوية",
          "فيها رطوبة"
        ],
        "hint": "ما ستُركب فوقه الأرضية الجديدة — التسوية تضاف للسعر"
      },
      {
        "key": "flooringRemoveOld",
        "label": "إزالة أرضية قديمة",
        "kind": "boolean",
        "hint": "فك الموكيت أو الباركيه القديم قبل التركيب"
      }
    ],
    "trades": [
      "باركيه و أرضيات خشبية",
      "إيبوكسي و أرضيات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "supplyOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floorLevel",
      "hasElevator",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "باركيه",
      "فينيل",
      "إيبوكسي",
      "ايبوكسي",
      "أرضيات"
    ]
  },
  "wallpaper": {
    "key": "wallpaper",
    "label": "ورق جدران",
    "family": "improve",
    "hint": "تركيب ورق جدران أو بديل خشب أو بديل رخام",
    "fields": [
      {
        "key": "wallpaperSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "ورق جدران عادي",
          "ورق مطبوع حسب الطلب",
          "بديل الخشب",
          "بديل الرخام",
          "بديل الطوب والحجر",
          "ألواح فوم ثلاثية الأبعاد",
          "إزالة ورق جدران قديم"
        ],
        "required": true,
        "hint": "ما يُركب على الجدار — لكل نوع سعر للمتر"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "wallpaperWallsCount",
        "label": "عدد الجدران",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم جدارًا سيُغطى — مثال: 4"
      },
      {
        "key": "wallpaperWallCondition",
        "label": "حالة الجدران",
        "kind": "choice",
        "options": [
          "مدهونة وملساء",
          "عليها ورق قديم",
          "فيها رطوبة أو تشققات"
        ],
        "hint": "الجدار الأملس الجاف يُركب عليه مباشرة دون تجهيز"
      }
    ],
    "trades": [
      "ورق جدران"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "supplyOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floorLevel",
      "hasElevator",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "ورق جدران",
      "بديل خشب",
      "بديل رخام",
      "ورق حائط"
    ]
  },
  "bathroom": {
    "key": "bathroom",
    "label": "تجديد حمامات",
    "family": "improve",
    "hint": "تجديد حمام أو أكثر: أدوات صحية وبلاط وعزل",
    "fields": [
      {
        "key": "bathroomSubType",
        "label": "نوع الحمام",
        "kind": "choice",
        "options": [
          "حمام رئيسي (ماستر)",
          "حمام مجلس أو ضيوف",
          "حمام عائلي مشترك",
          "حمام خادمة أو سائق",
          "دورات مياه محل أو مكتب",
          "دورات مياه ووضوء عامة",
          "حمام لذوي الإعاقة",
          "حمام مغربي أو سبا"
        ],
        "hint": "أي حمام سيُجدد — يحدد مساحته ومستوى أطقمه"
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "required": true,
        "hint": "كم حمامًا سيُجدد — مثال: 2"
      },
      {
        "key": "stripToSlab",
        "label": "تكسير حتى الميدة",
        "kind": "boolean",
        "hint": "إزالة البلاط والتمديدات حتى الخرسانة والبدء من جديد"
      },
      {
        "key": "replumb",
        "label": "تغيير السباكة بالكامل",
        "kind": "boolean",
        "hint": "تمديدات مياه وصرف جديدة بدل القديمة"
      },
      {
        "key": "waterproofingRequired",
        "label": "مطلوب عزل مائي",
        "kind": "boolean",
        "hint": "طبقة تمنع تسرب الماء من الحمام إلى ما تحته"
      },
      {
        "key": "fixturesBy",
        "label": "الأطقم والخلاطات على",
        "kind": "choice",
        "options": [
          "المقاول",
          "المالك"
        ],
        "hint": "من يشتري المغاسل والكراسي والخلاطات"
      },
      {
        "key": "showerType",
        "label": "طريقة الاستحمام",
        "kind": "choice",
        "options": [
          "دش",
          "بانيو",
          "الاثنان"
        ],
        "hint": "ما يُركب للاستحمام: دش أو بانيو أو كلاهما"
      }
    ],
    "trades": [
      "سباك",
      "مبلط",
      "عزل مائي و حراري"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "حمام",
      "حمامات",
      "دورة مياه"
    ]
  },
  "kitchenCloset": {
    "key": "kitchenCloset",
    "label": "مطابخ وخزائن",
    "family": "improve",
    "hint": "تفصيل وتركيب مطابخ وخزائن وغرف ملابس",
    "fields": [
      {
        "key": "kitchenClosetSubType",
        "label": "نوع الوحدة بالتفصيل",
        "kind": "choice",
        "options": [
          "مطبخ رئيسي",
          "خزانة غرفة نوم (دولاب)",
          "مطبخ تحضير",
          "غرفة ملابس (دريسنج روم)",
          "مطبخ مفتوح (أمريكي)",
          "وحدة حمام (فانتي)",
          "وحدة تلفزيون أو مكتبة",
          "مطبخ خارجي (شواء)",
          "خزائن مدخل وأحذية",
          "مطبخ تجاري (مطعم أو كافيه)",
          "كاونتر ورفوف محلات"
        ],
        "hint": "أي مطبخ أو خزانة تحتاج تحديدًا"
      },
      {
        "key": "unitKind",
        "label": "المطلوب",
        "kind": "choice",
        "options": [
          "مطبخ",
          "خزانة ملابس",
          "الاثنان",
          "وحدات أخرى"
        ],
        "required": true,
        "hint": "الوحدة الأساسية في الطلب — تحدد التصميم والمواد"
      },
      {
        "key": "runLengthM",
        "label": "الطول الإجمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "مجموع أطوال الجدران التي تُركب عليها الوحدات — مثال: 6"
      },
      {
        "key": "bodyMaterial",
        "label": "مادة الهيكل",
        "kind": "choice",
        "options": [
          "خشب MDF",
          "خشب طبيعي",
          "ألمنيوم",
          "أكريليك",
          "بولي لاك",
          "استانلس"
        ],
        "hint": "مادة الخزائن وأبوابها — تحدد التحمل والشكل والسعر"
      },
      {
        "key": "counterMaterial",
        "label": "مادة السطح",
        "kind": "choice",
        "options": [
          "كوريان",
          "جرانيت",
          "رخام",
          "كوارتز",
          "خشب",
          "لا يوجد"
        ],
        "hint": "سطح العمل فوق خزائن المطبخ"
      },
      {
        "key": "appliancesIncluded",
        "label": "أجهزة ضمن العرض",
        "kind": "multiChoice",
        "options": [
          "فرن",
          "شفاط",
          "مسطح",
          "غسالة صحون",
          "ثلاجة",
          "لا يوجد"
        ],
        "hint": "الأجهزة المدمجة التي يوردها المقاول مع المطبخ"
      }
    ],
    "trades": [
      "مطابخ",
      "خزائن و غرف ملابس",
      "نجار موبليا"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "supplyOnly"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "مطبخ",
      "مطابخ",
      "خزانة",
      "دولاب",
      "غرفة ملابس"
    ]
  },
  "facade": {
    "key": "facade",
    "label": "واجهات وكلادينج",
    "family": "improve",
    "hint": "واجهات حجر أو كلادينج أو زجاج للمبنى",
    "fields": [
      {
        "key": "facadeSubType",
        "label": "نوع عمل الواجهة",
        "kind": "choice",
        "options": [
          "تكسية واجهة مبنى جديد",
          "تجديد واجهة قائمة",
          "واجهة محل أو معرض (مع لوحة)",
          "واجهة زجاجية (كيرتن وول)",
          "ترميم وتنظيف الواجهة",
          "تكسية سور ومدخل",
          "إضاءة الواجهات"
        ],
        "hint": "واجهة جديدة أو تجديد أو ترميم — يحدد طريقة العمل"
      },
      {
        "key": "facadeAreaM2",
        "label": "مساحة الواجهة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000,
        "hint": "مجموع مساحة الواجهات المطلوبة بالمتر المربع — مثال: 150"
      },
      {
        "key": "facadeMaterial",
        "label": "مادة الواجهة",
        "kind": "multiChoice",
        "options": [
          "كلادينج",
          "حجر طبيعي",
          "حجر صناعي",
          "زجاج سيكوريت",
          "ألمنيوم",
          "GRC",
          "دهان خارجي"
        ],
        "required": true,
        "hint": "اختر كل المواد التي تريدها في الواجهة"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      },
      {
        "key": "scaffoldNeeded",
        "label": "يحتاج سقالات",
        "kind": "boolean",
        "hint": "للأعمال المرتفعة كالواجهات والأسقف العالية"
      }
    ],
    "trades": [
      "كلادينج و واجهات",
      "ألمينيوم",
      "أعمال زجاج و سيكوريت",
      "معلم حجر و رخام",
      "كهربائي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "واجهة",
      "واجهات",
      "كلادينج",
      "حجر"
    ]
  },
  "landscape": {
    "key": "landscape",
    "label": "تنسيق حدائق ومسابح",
    "family": "improve",
    "hint": "تصميم وتنفيذ حدائق وعشب صناعي وشبكات ري ومسابح جديدة",
    "fields": [
      {
        "key": "landscapeSubType",
        "label": "نوع المشروع",
        "kind": "choice",
        "options": [
          "حديقة منزل (فيلا)",
          "حديقة استراحة أو مزرعة",
          "مسبح خرساني",
          "مسبح جاهز (فايبر)",
          "جلسة خارجية وفناء",
          "تنسيق مدخل وواجهة خارجية",
          "حديقة سطح (روف جاردن)",
          "حديقة داخلية أو فناء",
          "نوافير وبرك زينة",
          "حدائق مجمع أو فندق أو مدرسة",
          "ممشى وحدائق عامة"
        ],
        "hint": "المكان المطلوب تنسيقه أو تنفيذه"
      },
      {
        "key": "gardenAreaM2",
        "label": "مساحة الحديقة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000,
        "hint": "المساحة المطلوب تنسيقها بالمتر المربع — مثال: 200"
      },
      {
        "key": "landscapeElements",
        "label": "العناصر المطلوبة",
        "kind": "multiChoice",
        "options": [
          "عشب طبيعي",
          "عشب صناعي",
          "شلال",
          "مسبح",
          "جلسة خارجية",
          "إنارة",
          "نظام ري",
          "مظلة",
          "أشجار ونباتات"
        ],
        "required": true,
        "hint": "اختر كل ما تريده في الحديقة"
      },
      {
        "key": "poolSize",
        "label": "مقاس المسبح (إن وجد)",
        "kind": "text",
        "hint": "الطول والعرض والعمق بالمتر — مثال: 8 في 4 في 1.5"
      },
      {
        "key": "soilPrepNeeded",
        "label": "يحتاج تجهيز تربة",
        "kind": "boolean",
        "hint": "تبديل التربة أو تسويتها قبل الزراعة"
      }
    ],
    "trades": [
      "تنسيق حدائق و عشب صناعي",
      "شبكات ري",
      "مسابح و نوافير"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "حديقة",
      "مسبح",
      "عشب",
      "نافورة",
      "لاندسكيب"
    ]
  },
  "waterproofing": {
    "key": "waterproofing",
    "label": "عزل مائي وحراري وأسطح",
    "family": "improve",
    "hint": "عزل أسطح وحمامات وخزانات ضد الماء والحرارة",
    "fields": [
      {
        "key": "waterproofingSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "عزل مائي للسطح",
          "عزل حراري للسطح",
          "عزل خزان مياه",
          "عزل القبو والأساسات",
          "عزل حمامات ومطابخ",
          "معالجة رطوبة الجدران",
          "تغطية سطح (قرميد أو ألواح)",
          "عزل صوتي"
        ],
        "required": true,
        "hint": "المكان المطلوب عزله ونوع العزل"
      },
      {
        "key": "waterproofingLeakNow",
        "label": "يوجد تسريب الآن",
        "kind": "boolean",
        "hint": "ماء أو رطوبة تظهر الآن — يُكشف مصدرها قبل العزل"
      },
      {
        "key": "waterproofingOldLayer",
        "label": "عزل قديم يحتاج إزالة",
        "kind": "boolean",
        "hint": "طبقة عزل سابقة تُكشط قبل العزل الجديد — تزيد العمل والمخلفات"
      }
    ],
    "trades": [
      "عزل مائي و حراري",
      "عزل خزانات",
      "ترميمات عامة"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "عزل",
      "سطح",
      "فوم",
      "تسريب سطح"
    ]
  },
  "openings": {
    "key": "openings",
    "label": "أبواب ونوافذ وزجاج",
    "family": "improve",
    "hint": "أبواب ونوافذ جديدة: خشب أو ألمنيوم أو حديد أو زجاج سيكوريت",
    "fields": [
      {
        "key": "openingsSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "نوافذ ألمنيوم",
          "نوافذ UPVC",
          "أبواب داخلية",
          "أبواب مداخل وأمان",
          "زجاج سيكوريت وقواطع",
          "شتر ورول",
          "حمايات وناموسيات",
          "سقف زجاجي (سكاي لايت)"
        ],
        "required": true,
        "hint": "الأبواب أو النوافذ أو الزجاج المطلوب تركيبه"
      },
      {
        "key": "openingsCount",
        "label": "عدد الفتحات",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم باباً أو نافذة أو قطعة زجاج — مثال: 12"
      },
      {
        "key": "openingsSizes",
        "label": "المقاسات",
        "kind": "choice",
        "options": [
          "مقاسة بالمتر",
          "تقريبية",
          "يأخذها المقاول بالمعاينة"
        ],
        "hint": "إن كانت مقاسة فاكتبها في الوصف أو أرفق صورة المخطط"
      }
    ],
    "trades": [
      "ألمينيوم",
      "نجار باب و شباك",
      "أعمال زجاج و سيكوريت",
      "أبواب أوتوماتيكية و رول",
      "حدادة"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "supplyOnly"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "باب",
      "أبواب",
      "نافذة",
      "شباك",
      "شبابيك"
    ]
  },
  "otherImprove": {
    "key": "otherImprove",
    "label": "تشطيب أو تطوير آخر",
    "family": "improve",
    "hint": "عمل تشطيب أو تطوير لا تجده في القائمة — اشرحه في الوصف",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true,
        "hint": "اكتب العمل باختصار — مثال: تركيب مصعد خارجي"
      }
    ],
    "trades": [
      "مقاول عام",
      "أخرى"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract",
      "supplyOnly",
      "designOnly",
      "supervision"
    ],
    "shared": null,
    "offered": true,
    "keywords": []
  },
  "plumbing": {
    "key": "plumbing",
    "label": "سباكة",
    "family": "service",
    "hint": "إصلاح وتركيب أدوات صحية وخلاطات ومواسير مياه وصرف",
    "fields": [
      {
        "key": "plumbingSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "إصلاح تسريب مياه",
          "فتح انسداد",
          "تركيب أو تبديل خلاط",
          "إصلاح سيفون أو شطاف",
          "تركيب مغسلة أو كرسي حمام",
          "تركيب أطقم حمام كاملة",
          "تبديل مواسير",
          "تمديدات سباكة جديدة",
          "تركيب مضخة أو غطاس",
          "تركيب فلتر مياه",
          "تركيب سخان"
        ],
        "required": true,
        "hint": "العمل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "plumbingItemsCount",
        "label": "عدد القطع أو النقاط",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم خلاطًا أو قطعة أو نقطة يشملها العمل — مثال: 3"
      },
      {
        "key": "plumbingLocations",
        "label": "أماكن العمل",
        "kind": "multiChoice",
        "options": [
          "حمام",
          "مطبخ",
          "غرفة غسيل",
          "السطح أو الخزان",
          "الحوش أو الحديقة"
        ],
        "hint": "اختر كل الأماكن التي يشملها العمل"
      },
      {
        "key": "plumbingPipeRoute",
        "label": "مكان المواسير",
        "kind": "choice",
        "options": [
          "داخل الجدار أو الأرض",
          "ظاهرة",
          "لا أعرف"
        ],
        "hint": "المواسير المدفونة قد تحتاج تكسيرًا ثم إعادة بلاط"
      },
      {
        "key": "plumbingBreakingAllowed",
        "label": "التكسير مسموح إن لزم",
        "kind": "boolean",
        "hint": "إن لم يُسمح فقد يلزم كشف بالأجهزة أولًا"
      }
    ],
    "trades": [
      "سباك"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "سباك",
      "مواسير",
      "تمديد",
      "خلاط",
      "حنفية",
      "مغسلة",
      "كرسي حمام",
      "افرنجي",
      "مرحاض",
      "شطاف",
      "سيفون",
      "تسريب",
      "تهريب",
      "ماء"
    ]
  },
  "electrical": {
    "key": "electrical",
    "label": "كهرباء منزلية",
    "family": "service",
    "hint": "أعطال الكهرباء، الإنارة والأفياش، اللوحات والقواطع، والتمديدات الجديدة",
    "fields": [
      {
        "key": "electricalSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "إصلاح عطل أو انقطاع",
          "القاطع يفصل باستمرار",
          "تركيب إنارة أو ثريات",
          "تبديل أفياش ومفاتيح",
          "سبوتات وإضاءة مخفية",
          "صيانة أو تبديل لوحة القواطع",
          "تمديد خط لمكيف أو فرن",
          "تمديدات كهرباء جديدة",
          "تركيب مراوح شفط أو سقف",
          "إنارة خارجية وحديقة"
        ],
        "required": true,
        "hint": "العمل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "electricalPointsCount",
        "label": "عدد النقاط أو القطع",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "كم فيشًا أو مفتاحًا أو لمبة يشملها العمل — مثال: 6"
      },
      {
        "key": "electricalPowerState",
        "label": "الكهرباء الآن",
        "kind": "choice",
        "options": [
          "مقطوعة عن المكان كله",
          "مقطوعة عن جزء منه",
          "تعمل لكن فيها عطل",
          "تعمل بشكل طبيعي"
        ],
        "hint": "يساعد الفني على معرفة العطل وإحضار ما يلزم"
      },
      {
        "key": "electricalBurningSmell",
        "label": "توجد رائحة احتراق أو شرر",
        "kind": "boolean",
        "hint": "إن وجدت فافصل القاطع الرئيسي حتى يصل الفني"
      },
      {
        "key": "electricalCableRoute",
        "label": "طريقة تمديد الأسلاك",
        "kind": "choice",
        "options": [
          "مخفية داخل الجدار",
          "ظاهرة داخل قنوات",
          "حسب رأي الفني"
        ],
        "hint": "المخفية تحتاج تكسيرًا وترميمًا، والظاهرة أسرع وأرخص"
      }
    ],
    "trades": [
      "كهربائي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "كهربائي",
      "كهربا",
      "إنارة",
      "لمبات",
      "أفياش",
      "فيش",
      "مفاتيح",
      "قاطع",
      "قواطع",
      "طبلون",
      "فيوز",
      "ثريا"
    ]
  },
  "hvac": {
    "key": "hvac",
    "label": "تكييف وتبريد",
    "family": "service",
    "hint": "تركيب وصيانة وتنظيف المكيفات: سبليت وشباك ومركزي، وتعبئة الفريون",
    "fields": [
      {
        "key": "hvacSubType",
        "label": "نوع الخدمة المطلوبة",
        "kind": "choice",
        "options": [
          "تركيب مكيف جديد",
          "إصلاح عطل",
          "تنظيف وغسيل",
          "تعبئة فريون",
          "فك مكيف",
          "فك وتركيب في مكان آخر",
          "تمديد مواسير نحاس",
          "صيانة تكييف مركزي"
        ],
        "required": true,
        "hint": "الخدمة الأساسية — واذكر غيرها في الوصف"
      },
      {
        "key": "acUnitType",
        "label": "نوع المكيف",
        "kind": "choice",
        "options": [
          "سبليت جداري",
          "شباك",
          "دولابي",
          "مخفي (كونسيلد)",
          "مركزي",
          "كاسيت سقفي",
          "صحراوي"
        ],
        "hint": "لكل نوع طريقة تركيب وتنظيف وسعر مختلف"
      },
      {
        "key": "acUnitsCount",
        "label": "عدد المكيفات",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم مكيفًا تشمله الخدمة — مثال: 3"
      },
      {
        "key": "acCapacity",
        "label": "قدرة المكيف",
        "kind": "choice",
        "options": [
          "١٢ ألف وحدة أو أقل",
          "١٨ ألف وحدة",
          "٢٤ ألف وحدة",
          "٣٠ ألف وحدة فأكثر"
        ],
        "hint": "تجدها على ملصق المكيف — تحدد حجمه وطريقة تركيبه"
      },
      {
        "key": "acWorksNow",
        "label": "المكيف يشتغل حاليًا",
        "kind": "boolean",
        "hint": "نعم إن كان يشتغل ولو لم يبرد، ولا إن كان لا يشتغل أبدًا"
      },
      {
        "key": "acOutdoorUnitPlace",
        "label": "مكان الوحدة الخارجية",
        "kind": "choice",
        "options": [
          "السطح",
          "جدار خارجي مرتفع",
          "الحوش أو الأرض",
          "البلكونة"
        ],
        "hint": "الوحدة على جدار مرتفع تحتاج سلمًا أو حبالًا"
      }
    ],
    "trades": [
      "فني تكييف",
      "تكييف مركزي",
      "ورشة تبريد"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "مكيف",
      "مكيفات",
      "سبليت",
      "فريون",
      "تبريد",
      "دكت",
      "غسيل مكيف"
    ]
  },
  "leakDetection": {
    "key": "leakDetection",
    "label": "كشف تسربات المياه",
    "family": "service",
    "hint": "تحديد مكان تسرب الماء بالأجهزة دون تكسير، ثم إصلاحه",
    "fields": [
      {
        "key": "leakDetectionSubType",
        "label": "مكان التسرب",
        "kind": "choice",
        "options": [
          "حمامات أو مطبخ",
          "خزان أرضي",
          "خزان علوي",
          "السطح عند المطر",
          "مسبح",
          "مواسير تحت البلاط",
          "رطوبة جدران أو أسقف",
          "لا أعرف المكان"
        ],
        "required": true,
        "hint": "أين تظهر المشكلة — اختر «لا أعرف المكان» إن لم تتأكد"
      },
      {
        "key": "leakSigns",
        "label": "علامات التسرب",
        "kind": "multiChoice",
        "options": [
          "فاتورة مياه مرتفعة",
          "بقع رطوبة على الجدار",
          "تقشر الدهان",
          "ماء على الأرض",
          "العداد يدور والمحابس مغلقة",
          "الخزان يفرغ بسرعة"
        ],
        "hint": "اختر كل ما تلاحظه — يساعد الفني على اختيار الأجهزة"
      },
      {
        "key": "leakRepairWanted",
        "label": "مطلوب الإصلاح بعد الكشف",
        "kind": "boolean",
        "hint": "وإلا فالطلب كشف وتحديد لمكان التسرب فقط"
      },
      {
        "key": "leakReportWanted",
        "label": "مطلوب تقرير مكتوب بالكشف",
        "kind": "boolean",
        "hint": "يفيد عند الاعتراض على فاتورة المياه أو مع المالك"
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "hint": "دورات المياه المشمولة بالعمل، الكاملة منها والصغيرة"
      }
    ],
    "trades": [
      "كشف تسربات المياه",
      "سباك",
      "عزل مائي و حراري"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "تسرب",
      "تسربات",
      "تسريب",
      "تهريب",
      "رطوبة",
      "فاتورة المياه",
      "كشف"
    ]
  },
  "drainage": {
    "key": "drainage",
    "label": "تسليك مجاري وصرف",
    "family": "service",
    "hint": "فتح انسداد المغاسل والمراحيض والبيارات، وشفط الصرف",
    "fields": [
      {
        "key": "drainageSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "انسداد مغسلة أو مجلى",
          "انسداد كرسي حمام",
          "انسداد بالوعة أرضية",
          "انسداد الخط الرئيسي",
          "شفط بيارة",
          "تنظيف غرف التفتيش",
          "روائح صرف كريهة",
          "تصوير المواسير بالكاميرا"
        ],
        "required": true,
        "hint": "المشكلة الأساسية — واذكر غيرها في الوصف"
      },
      {
        "key": "drainagePointsCount",
        "label": "عدد النقاط المسدودة",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "hint": "كم مغسلة أو كرسيًا أو بالوعة لا تصرف — مثال: 2"
      },
      {
        "key": "drainageConnectedTo",
        "label": "الصرف متصل بـ",
        "kind": "choice",
        "options": [
          "شبكة الصرف العامة",
          "بيارة (خزان صرف)",
          "لا أعرف"
        ],
        "hint": "البيارة الممتلئة تحتاج شفطًا بالوايت قبل التسليك"
      },
      {
        "key": "drainageOverflowing",
        "label": "المياه طافحة الآن",
        "kind": "boolean",
        "hint": "الطفح يحتاج شفطًا وتنظيفًا بعد التسليك"
      },
      {
        "key": "drainageRecurring",
        "label": "المشكلة تتكرر",
        "kind": "boolean",
        "hint": "التكرار قد يعني كسرًا أو ميلًا خاطئًا في الخط"
      }
    ],
    "trades": [
      "تسليك مجاري",
      "سباك"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "مجاري",
      "انسداد",
      "بيارة",
      "شفط",
      "صرف",
      "بالوعة",
      "تسليك"
    ]
  },
  "waterHeater": {
    "key": "waterHeater",
    "label": "سخانات مياه",
    "family": "service",
    "hint": "تركيب أو إصلاح أو تبديل سخان كهربائي أو فوري أو مركزي",
    "fields": [
      {
        "key": "waterHeaterSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب سخان جديد",
          "تبديل سخان قديم",
          "السخان لا يسخن",
          "تسريب من السخان",
          "تبديل مقاومة أو ثرموستات",
          "تنظيف السخان من الترسبات",
          "نقل سخان لمكان آخر"
        ],
        "required": true,
        "hint": "العمل أو العطل الأساسي في السخان"
      },
      {
        "key": "waterHeaterKind",
        "label": "نوع السخان",
        "kind": "choice",
        "options": [
          "كهربائي بخزان",
          "فوري",
          "مركزي",
          "شمسي",
          "غاز"
        ],
        "hint": "لكل نوع قطع غيار وطريقة تركيب مختلفة"
      },
      {
        "key": "waterHeaterCapacity",
        "label": "سعة السخان",
        "kind": "choice",
        "options": [
          "٣٠ لترًا أو أقل",
          "٥٠ لترًا",
          "٨٠ لترًا",
          "١٠٠ لتر فأكثر"
        ],
        "hint": "مكتوبة على ملصق السخان — تحدد حجمه ووزنه"
      },
      {
        "key": "waterHeatersCount",
        "label": "عدد السخانات",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "hint": "كم سخانًا يشمله العمل — مثال: 2"
      },
      {
        "key": "waterHeaterPlace",
        "label": "مكان السخان",
        "kind": "choice",
        "options": [
          "داخل الحمام",
          "فوق السقف المستعار",
          "على السطح",
          "غرفة الغسيل"
        ],
        "hint": "السخان فوق السقف المستعار يحتاج فتح الجبس للوصول إليه"
      }
    ],
    "trades": [
      "سخانات مياه",
      "سباك",
      "كهربائي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "سخان",
      "سخانات",
      "ماء حار",
      "ماء ساخن"
    ]
  },
  "appliances": {
    "key": "appliances",
    "label": "صيانة أجهزة منزلية",
    "family": "service",
    "hint": "غسالات وثلاجات وأفران وغسالات صحون: إصلاح وتركيب",
    "fields": [
      {
        "key": "appliancesSubType",
        "label": "نوع الجهاز",
        "kind": "choice",
        "options": [
          "غسالة ملابس",
          "نشافة",
          "ثلاجة أو فريزر",
          "غسالة صحون",
          "فرن أو طباخ",
          "ميكرويف",
          "برادة ماء",
          "شفاط مطبخ"
        ],
        "required": true,
        "hint": "الجهاز المطلوب إصلاحه أو تركيبه — لكل جهاز فنيه"
      },
      {
        "key": "applianceService",
        "label": "المطلوب للجهاز",
        "kind": "choice",
        "options": [
          "إصلاح عطل",
          "تركيب جهاز جديد",
          "فك وتركيب",
          "صيانة وتنظيف"
        ],
        "hint": "ما يحتاجه الجهاز تحديدًا"
      },
      {
        "key": "applianceBrand",
        "label": "ماركة الجهاز",
        "kind": "choice",
        "options": [
          "سامسونج",
          "إل جي",
          "بوش",
          "ويرلبول",
          "توشيبا",
          "هيتاشي",
          "أريستون",
          "زانوسي"
        ],
        "hint": "يحضر الفني قطع الغيار المناسبة لماركتك"
      },
      {
        "key": "applianceAgeYears",
        "label": "عمر الجهاز",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 50,
        "hint": "تقريبًا — قطع الأجهزة القديمة قد لا تتوفر"
      },
      {
        "key": "applianceWorksNow",
        "label": "الجهاز يشتغل حاليًا",
        "kind": "boolean",
        "hint": "نعم إن كان يشتغل ولو بعطل، ولا إن كان لا يشتغل أبدًا"
      }
    ],
    "trades": [
      "صيانة أجهزة منزلية"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "غسالة",
      "ثلاجة",
      "فرن",
      "بوتاجاز",
      "غسالة صحون",
      "نشافة",
      "فريزر",
      "ميكرويف"
    ]
  },
  "pumpsTanks": {
    "key": "pumpsTanks",
    "label": "مضخات وخزانات مياه",
    "family": "service",
    "hint": "تركيب وإصلاح المضخات والغطاسات، وتنظيف الخزانات وعزلها",
    "fields": [
      {
        "key": "pumpsTanksSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب مضخة جديدة",
          "إصلاح مضخة لا تعمل",
          "تركيب أو إصلاح غطاس",
          "تركيب عوامة أو حساس",
          "تنظيف وتعقيم خزان",
          "عزل خزان",
          "إصلاح تسريب خزان",
          "تركيب خزان علوي",
          "تركيب مضخة ضغط"
        ],
        "required": true,
        "hint": "العمل الأساسي على المضخة أو الخزان"
      },
      {
        "key": "tankKind",
        "label": "نوع الخزان",
        "kind": "choice",
        "options": [
          "أرضي خرساني",
          "علوي فايبر جلاس",
          "علوي بلاستيك",
          "حديد أو ستانلس"
        ],
        "hint": "الخزان الأرضي يحتاج نزولًا ومعدات أكثر للتنظيف والعزل"
      },
      {
        "key": "tankCapacityM3",
        "label": "سعة الخزان",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100000,
        "hint": "المتر المكعب ألف لتر أو طن ماء تقريبًا — مثال: 20"
      },
      {
        "key": "pumpKind",
        "label": "نوع المضخة",
        "kind": "choice",
        "options": [
          "دينمو سطحي",
          "غطاس",
          "مضخة ضغط"
        ],
        "hint": "الغطاس داخل الخزان أو البئر، والسطحي خارجه"
      },
      {
        "key": "pumpPower",
        "label": "قدرة المضخة",
        "kind": "choice",
        "options": [
          "نصف حصان",
          "حصان واحد",
          "حصانان فأكثر"
        ],
        "hint": "مكتوبة على لوحة المضخة — تحدد حجم القطع والتمديد"
      },
      {
        "key": "tankLastCleaned",
        "label": "آخر تنظيف للخزان",
        "kind": "choice",
        "options": [
          "أقل من سنة",
          "من سنة إلى سنتين",
          "أكثر من سنتين",
          "لم يُنظف من قبل"
        ],
        "hint": "الخزان المهمل طويلًا يحتاج وقتًا أطول لإزالة الرواسب"
      }
    ],
    "trades": [
      "مضخات مياه",
      "تنظيف خزانات",
      "عزل خزانات",
      "سباك"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "مضخة",
      "دينمو",
      "غطاس",
      "خزان",
      "ماطور ماء"
    ]
  },
  "carpentry": {
    "key": "carpentry",
    "label": "نجارة وأقفال",
    "family": "service",
    "hint": "إصلاح وتركيب أبواب خشب وأقفال ومقابض، وتعديل الأثاث",
    "fields": [
      {
        "key": "carpentrySubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب باب خشب",
          "إصلاح أو ضبط باب",
          "تبديل قفل أو كالون",
          "فتح باب مقفل",
          "تبديل مقابض أو مفصلات",
          "إصلاح دولاب أو خزانة",
          "تفصيل رفوف خشب",
          "إصلاح أثاث خشبي",
          "نسخ مفاتيح"
        ],
        "required": true,
        "hint": "العمل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "carpentryItemsCount",
        "label": "عدد الأبواب أو القطع",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم بابًا أو قفلًا أو قطعة يشملها العمل — مثال: 3"
      },
      {
        "key": "carpentryDoorMaterial",
        "label": "مادة الباب",
        "kind": "choice",
        "options": [
          "خشب طبيعي",
          "خشب MDF",
          "خشب WPC"
        ],
        "hint": "أبواب WPC شائعة للحمامات لأنها لا تتأثر بالماء"
      },
      {
        "key": "carpentryDoorSize",
        "label": "مقاس الباب",
        "kind": "choice",
        "options": [
          "مقاس قياسي جاهز",
          "تفصيل حسب الفتحة"
        ],
        "hint": "الباب المفصّل على المقاس أعلى سعرًا وأطول مدة"
      }
    ],
    "trades": [
      "نجار باب و شباك",
      "نجار موبليا",
      "أقفال و مفاتيح"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "نجار",
      "نجارة",
      "باب",
      "قفل",
      "كالون",
      "فتح باب",
      "مفتاح",
      "مفصلات",
      "خشب"
    ]
  },
  "metalwork": {
    "key": "metalwork",
    "label": "حدادة ولحام",
    "family": "service",
    "hint": "أبواب وشبابيك حديد، درابزين، حماية نوافذ، ولحام وإصلاح",
    "fields": [
      {
        "key": "metalworkSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "باب حديد",
          "حماية نوافذ",
          "درابزين درج أو بلكونة",
          "بوابة خارجية",
          "سلم حديد",
          "شبك أو سياج سور",
          "هيكل أو رفوف حديد",
          "لحام وإصلاح"
        ],
        "required": true,
        "hint": "القطعة المطلوب تفصيلها أو تركيبها أو إصلاحها"
      },
      {
        "key": "metalKind",
        "label": "نوع المعدن",
        "kind": "choice",
        "options": [
          "حديد عادي",
          "حديد مشغول بزخرفة",
          "ستانلس ستيل"
        ],
        "hint": "الستانلس لا يصدأ وأعلى سعرًا من الحديد"
      },
      {
        "key": "metalItemsCount",
        "label": "عدد القطع",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم بابًا أو نافذة أو قطعة — مثال: 4"
      },
      {
        "key": "metalLengthM",
        "label": "الطول التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 10000,
        "hint": "طول الدرابزين أو السياج أو عرض البوابة — مثال: 6"
      },
      {
        "key": "metalPaintWanted",
        "label": "مطلوب الدهان بعد التركيب",
        "kind": "boolean",
        "hint": "طبقة مانع صدأ ثم اللون النهائي"
      }
    ],
    "trades": [
      "حدادة",
      "لحام",
      "حديد مشغول و ستانلس"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "حداد",
      "لحام",
      "حديد",
      "درابزين",
      "حماية",
      "ستانلس"
    ]
  },
  "aluminumGlass": {
    "key": "aluminumGlass",
    "label": "ألمنيوم وزجاج",
    "family": "service",
    "hint": "إصلاح وتركيب نوافذ ألمنيوم وزجاج ومرايا وأبواب سيكوريت وشاور",
    "fields": [
      {
        "key": "aluminumGlassSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "نوافذ ألمنيوم جديدة",
          "إصلاح نافذة أو سحاب",
          "تبديل زجاج مكسور",
          "باب ألمنيوم",
          "كابينة شاور زجاج",
          "مرايا",
          "أبواب أو واجهات سيكوريت",
          "ناموسيات",
          "قواطع زجاج للمكاتب"
        ],
        "required": true,
        "hint": "العمل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "glassItemsCount",
        "label": "عدد القطع",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "كم نافذة أو بابًا أو مرآة يشملها العمل — مثال: 5"
      },
      {
        "key": "glassAreaM2",
        "label": "المساحة التقريبية",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000,
        "hint": "مجموع مساحات النوافذ أو الزجاج — الطول في العرض"
      },
      {
        "key": "aluminumKind",
        "label": "نوع الألمنيوم",
        "kind": "choice",
        "options": [
          "قطاع عادي",
          "قطاع ثقيل (جامبو)",
          "معزول حراريًا"
        ],
        "hint": "المعزول حراريًا يقلل الحرارة والغبار وفاتورة التكييف"
      },
      {
        "key": "glassKind",
        "label": "نوع الزجاج",
        "kind": "choice",
        "options": [
          "عادي",
          "سيكوريت مقسّى",
          "دبل جلاس عازل",
          "عاكس أو ملون"
        ],
        "hint": "الدبل جلاس طبقتان تعزلان الحرارة والصوت"
      }
    ],
    "trades": [
      "ألمينيوم",
      "أعمال زجاج و سيكوريت"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "ألمنيوم",
      "المنيوم",
      "زجاج",
      "سيكوريت",
      "مرايا",
      "شاور",
      "سحاب"
    ]
  },
  "furnitureAssembly": {
    "key": "furnitureAssembly",
    "label": "فك وتركيب أثاث",
    "family": "service",
    "hint": "تركيب أثاث جديد أو فكه وإعادة تركيبه: غرف نوم ودواليب ومكاتب",
    "fields": [
      {
        "key": "furnitureAssemblySubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب أثاث جديد",
          "فك أثاث للنقل",
          "تركيب أثاث بعد النقل",
          "فك وإعادة تركيب",
          "تعليق رفوف أو لوحات",
          "تثبيت أثاث بالجدار"
        ],
        "required": true,
        "hint": "تركيب أو فك أو تثبيت — يحدد الوقت والعدة"
      },
      {
        "key": "furnitureItems",
        "label": "القطع المطلوبة",
        "kind": "multiChoice",
        "options": [
          "غرفة نوم كاملة",
          "دولاب ملابس",
          "سرير",
          "طاولة طعام",
          "مكتب",
          "مكتبة أو رفوف",
          "غرفة أطفال",
          "أثاث مكتبي"
        ],
        "hint": "اختر كل أنواع القطع التي يشملها العمل"
      },
      {
        "key": "furniturePiecesCount",
        "label": "عدد القطع",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "كل دولاب أو سرير أو طاولة قطعة — مثال: 5"
      },
      {
        "key": "furnitureNewInBoxes",
        "label": "الأثاث جديد في كراتينه",
        "kind": "boolean",
        "hint": "القطع الجديدة مع دليل التركيب أسرع تركيبًا"
      }
    ],
    "trades": [
      "فك و تركيب أثاث",
      "نجار موبليا"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "ايكيا",
      "أثاث",
      "دولاب",
      "سرير",
      "غرفة نوم",
      "غرف نوم",
      "تركيب غرف",
      "فك"
    ]
  },
  "curtains": {
    "key": "curtains",
    "label": "ستائر",
    "family": "service",
    "hint": "تفصيل وتركيب ستائر قماش وبلاك آوت ورول وشتر",
    "fields": [
      {
        "key": "curtainsSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تفصيل ستائر جديدة",
          "تركيب ستائر جاهزة",
          "تركيب سكك أو مجاري",
          "ستائر كهربائية بالريموت",
          "تبديل قماش قديم",
          "فك وتركيب بعد الغسيل",
          "إصلاح ستارة أو مجرى"
        ],
        "required": true,
        "hint": "تفصيل أو تركيب أو إصلاح — يحدد القماش والعمل"
      },
      {
        "key": "curtainKinds",
        "label": "نوع الستائر",
        "kind": "multiChoice",
        "options": [
          "قماش عادي",
          "بلاك آوت",
          "شيفون شفاف",
          "رول",
          "زيبرا",
          "شتر"
        ],
        "hint": "البلاك آوت يحجب الضوء كاملًا — اختر كل ما تريده"
      },
      {
        "key": "curtainWindowsCount",
        "label": "عدد النوافذ",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "كل نافذة أو فتحة تحتاج ستارة — مثال: 6"
      },
      {
        "key": "curtainTotalWidthM",
        "label": "مجموع عرض النوافذ",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 10000,
        "hint": "اجمع عرض كل النوافذ بالمتر — يُحسب القماش منه"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      }
    ],
    "trades": [
      "ستائر"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "ستارة",
      "ستائر",
      "برادي",
      "شتر",
      "رول",
      "بلاك اوت"
    ]
  },
  "satelliteTv": {
    "key": "satelliteTv",
    "label": "ستلايت وتعليق شاشات",
    "family": "service",
    "hint": "تركيب وضبط الستلايت والرسيفر، وتعليق الشاشات على الجدار",
    "fields": [
      {
        "key": "satelliteTvSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تعليق شاشة على الجدار",
          "تركيب دش جديد",
          "ضبط وتوجيه الدش",
          "برمجة رسيفر وقنوات",
          "تمديد كيابل وتوزيع",
          "دش مركزي لعمارة",
          "تركيب مسرح منزلي"
        ],
        "required": true,
        "hint": "العمل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "satelliteDevicesCount",
        "label": "عدد الشاشات أو الأجهزة",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "كم شاشة أو رسيفرًا أو دشًا يشملها العمل — مثال: 2"
      },
      {
        "key": "tvScreenSize",
        "label": "مقاس الشاشة",
        "kind": "choice",
        "options": [
          "أقل من ٥٠ بوصة",
          "من ٥٠ إلى ٦٥ بوصة",
          "أكثر من ٦٥ بوصة"
        ],
        "hint": "الشاشة الكبيرة تحتاج حاملًا أقوى وشخصين للتعليق"
      },
      {
        "key": "tvWallKind",
        "label": "نوع الجدار",
        "kind": "choice",
        "options": [
          "خرسانة أو بلوك",
          "جبس بورد",
          "رخام أو حجر"
        ],
        "hint": "جدار الجبس بورد يحتاج تثبيتًا خاصًا يتحمل الوزن"
      },
      {
        "key": "tvHideCables",
        "label": "إخفاء الأسلاك داخل الجدار",
        "kind": "boolean",
        "hint": "يحتاج قصًّا وتمديدًا داخل الجدار ويضاف للسعر"
      }
    ],
    "trades": [
      "ستلايت و شاشات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "دش",
      "ستلايت",
      "رسيفر",
      "شاشة",
      "تلفزيون",
      "تعليق"
    ]
  },
  "cleaning": {
    "key": "cleaning",
    "label": "نظافة",
    "family": "service",
    "hint": "تنظيف منازل ومكاتب، كنب وسجاد، زجاج وواجهات، وبعد التشطيب",
    "fields": [
      {
        "key": "cleaningSubType",
        "label": "نوع التنظيف المطلوب",
        "kind": "choice",
        "options": [
          "تنظيف شامل لمنزل",
          "تنظيف بعد التشطيب",
          "تنظيف عند الإخلاء أو السكن",
          "تنظيف كنب ومجالس",
          "تنظيف سجاد وموكيت",
          "تنظيف ستائر",
          "تنظيف زجاج وواجهات",
          "تنظيف مكتب أو محل",
          "تنظيف وتعقيم خزان",
          "تنظيف مطبخ وإزالة دهون"
        ],
        "required": true,
        "hint": "نوع التنظيف الأساسي — يحدد العمال والمعدات والمواد"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "hint": "دورات المياه المشمولة بالعمل، الكاملة منها والصغيرة"
      },
      {
        "key": "cleaningSofaSeats",
        "label": "عدد مقاعد الكنب",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "تنظيف الكنب يُسعّر بالمقعد — الكنبة الثلاثية 3 مقاعد"
      },
      {
        "key": "cleaningWorkersCount",
        "label": "عدد العمال المطلوب",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "hint": "اتركه فارغًا ليحدده المقاول حسب المساحة"
      },
      {
        "key": "cleaningHours",
        "label": "عدد ساعات العمل",
        "kind": "integer",
        "unit": "ساعة",
        "min": 1,
        "max": 24,
        "hint": "للتنظيف بالساعة — مثال: 4"
      }
    ],
    "trades": [
      "صيانة و نظافة",
      "تنظيف كنب و سجاد",
      "تنظيف خزانات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "تنظيف",
      "نظافة",
      "غسيل",
      "كنب",
      "سجاد",
      "موكيت",
      "تعقيم",
      "جلي"
    ]
  },
  "pestControl": {
    "key": "pestControl",
    "label": "مكافحة حشرات",
    "family": "service",
    "hint": "رش ومكافحة الصراصير والبق والنمل الأبيض والقوارض",
    "fields": [
      {
        "key": "pestControlSubType",
        "label": "المطلوب مكافحته",
        "kind": "choice",
        "options": [
          "صراصير",
          "بق الفراش",
          "نمل أبيض (أرضة)",
          "نمل عادي",
          "فئران وقوارض",
          "عقارب وثعابين",
          "ناموس وذباب",
          "رش وقائي عام"
        ],
        "required": true,
        "hint": "الحشرة الأساسية — لكل حشرة مبيد وطريقة رش مختلفة"
      },
      {
        "key": "pestSpread",
        "label": "مدى الانتشار",
        "kind": "choice",
        "options": [
          "قليل في بدايته",
          "متوسط",
          "منتشر بكثرة"
        ],
        "hint": "الانتشار الكبير يحتاج أكثر من زيارة غالبًا"
      },
      {
        "key": "pestAreas",
        "label": "أماكن الرش",
        "kind": "multiChoice",
        "options": [
          "المطبخ",
          "دورات المياه",
          "غرف النوم",
          "الحوش أو الحديقة",
          "السطح",
          "المستودع"
        ],
        "hint": "اختر كل الأماكن التي تظهر فيها الحشرات"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "pestKidsOrPets",
        "label": "يوجد أطفال أو حيوانات أليفة",
        "kind": "boolean",
        "hint": "ليُستخدم مبيد آمن ويُحدد وقت العودة إلى المكان"
      },
      {
        "key": "pestCanVacate",
        "label": "يمكن مغادرة المكان بعد الرش",
        "kind": "boolean",
        "hint": "بعض المبيدات تحتاج إخلاء المكان ساعات بعد الرش"
      }
    ],
    "trades": [
      "مكافحة حشرات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "رش",
      "مبيد",
      "مبيدات",
      "صراصير",
      "بق",
      "نمل",
      "فئران",
      "عقارب",
      "ناموس",
      "حشرات",
      "رمة"
    ]
  },
  "moving": {
    "key": "moving",
    "label": "نقل عفش",
    "family": "service",
    "hint": "نقل عفش منزل أو مكتب، مع الفك والتركيب والتغليف",
    "fields": [
      {
        "key": "movingSubType",
        "label": "نوع النقل",
        "kind": "choice",
        "options": [
          "نقل منزل داخل المدينة",
          "نقل منزل بين المدن",
          "نقل شقة صغيرة أو غرفة",
          "نقل قطع أثاث فقط",
          "نقل مكتب أو شركة",
          "نقل محل أو معرض",
          "نقل أجهزة ومعدات ثقيلة",
          "نقل إلى خارج المملكة"
        ],
        "hint": "حجم النقل ومساره — يحدد السيارات والعمال"
      },
      {
        "key": "fromCity",
        "label": "النقل من",
        "kind": "text",
        "hint": "الحي أو المدينة التي يُنقل منها العفش"
      },
      {
        "key": "toCity",
        "label": "النقل إلى",
        "kind": "text",
        "hint": "الحي أو المدينة التي يُنقل إليها العفش"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "required": true,
        "hint": "كل الغرف التي فيها عفش، مع المجالس والصالات"
      },
      {
        "key": "elevatorAtDestination",
        "label": "يوجد مصعد في الوجهة",
        "kind": "boolean",
        "hint": "مصعد في المبنى الذي يُنقل إليه العفش"
      },
      {
        "key": "applianceDisassembly",
        "label": "مطلوب فك وتركيب الأجهزة",
        "kind": "boolean",
        "hint": "فك المكيفات والغسالات وتركيبها في المكان الجديد"
      },
      {
        "key": "needPacking",
        "label": "مطلوب تغليف",
        "kind": "boolean",
        "hint": "تغليف الأثاث والأغراض بالكرتون والنايلون"
      },
      {
        "key": "needStorage",
        "label": "مطلوب تخزين مؤقت",
        "kind": "boolean",
        "hint": "حفظ العفش في مستودع مدة قبل توصيله"
      },
      {
        "key": "fragileItems",
        "label": "قطع تحتاج عناية",
        "kind": "multiChoice",
        "options": [
          "زجاج ومرايا",
          "بيانو",
          "خزنة",
          "تحف وأنتيك",
          "أجهزة كبيرة",
          "لا يوجد"
        ],
        "hint": "القطع الثقيلة أو القابلة للكسر — اختر كل ما ينطبق"
      }
    ],
    "trades": [
      "نقل عفش"
    ],
    "scopes": [
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "accessRoad",
      "truckAccess",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "عفش",
      "نقل",
      "أثاث",
      "تغليف"
    ]
  },
  "poolCare": {
    "key": "poolCare",
    "label": "صيانة المسابح",
    "family": "service",
    "hint": "تنظيف المسبح وصيانة مضخاته وفلاتره وإصلاح تسرباته",
    "fields": [
      {
        "key": "poolCareSubType",
        "label": "نوع الخدمة المطلوبة",
        "kind": "choice",
        "options": [
          "تنظيف وتعقيم",
          "معالجة ماء أخضر أو عكر",
          "صيانة المضخة أو الفلتر",
          "إصلاح تسريب",
          "تبديل رمل الفلتر",
          "ترميم بلاط أو موزاييك",
          "إصلاح الإنارة",
          "تفريغ وتعبئة المسبح"
        ],
        "required": true,
        "hint": "الخدمة الأساسية — واذكر غيرها في الوصف"
      },
      {
        "key": "poolKind",
        "label": "نوع المسبح",
        "kind": "choice",
        "options": [
          "خرساني مبلط",
          "فايبر جلاس جاهز",
          "فوق الأرض"
        ],
        "hint": "لكل نوع مواد تنظيف وإصلاح مختلفة"
      },
      {
        "key": "poolAreaM2",
        "label": "مساحة المسبح",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 10000,
        "hint": "الطول في العرض بالمتر — مثال: 32"
      },
      {
        "key": "poolPumpWorks",
        "label": "المضخة تعمل حاليًا",
        "kind": "boolean",
        "hint": "يساعد الفني على معرفة ما يحتاجه قبل الزيارة"
      },
      {
        "key": "poolVisitsPerMonth",
        "label": "عدد الزيارات في الشهر",
        "kind": "integer",
        "min": 1,
        "max": 31,
        "hint": "لعقد الصيانة الدورية — مثال: 4 زيارات"
      }
    ],
    "trades": [
      "مسابح و نوافير"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "مسبح",
      "مسابح",
      "فلتر",
      "كلور"
    ]
  },
  "gardenCare": {
    "key": "gardenCare",
    "label": "صيانة الحدائق والري",
    "family": "service",
    "hint": "قص وتقليم وتسميد، وإصلاح شبكات الري والعشب",
    "fields": [
      {
        "key": "gardenCareSubType",
        "label": "نوع الخدمة المطلوبة",
        "kind": "choice",
        "options": [
          "قص العشب وتنظيف الحديقة",
          "تقليم أشجار",
          "تكريب وتنظيف النخيل",
          "إصلاح شبكة الري",
          "تركيب مؤقت ري آلي",
          "تسميد ورش آفات",
          "زراعة نباتات وأشجار",
          "تركيب أو تبديل عشب"
        ],
        "required": true,
        "hint": "الخدمة الأساسية — واذكر غيرها في الوصف"
      },
      {
        "key": "palmTreesCount",
        "label": "عدد النخيل",
        "kind": "integer",
        "min": 0,
        "max": 10000,
        "hint": "تكريب النخل يُسعّر غالبًا بالنخلة — مثال: 5"
      },
      {
        "key": "gardenTreesCount",
        "label": "عدد الأشجار",
        "kind": "integer",
        "min": 0,
        "max": 10000,
        "hint": "الأشجار المطلوب تقليمها أو العناية بها — مثال: 10"
      },
      {
        "key": "lawnKind",
        "label": "نوع العشب",
        "kind": "choice",
        "options": [
          "عشب طبيعي",
          "عشب صناعي",
          "لا يوجد عشب"
        ],
        "hint": "الطبيعي يحتاج قصًّا وتسميدًا، والصناعي تنظيفًا وتمشيطًا"
      },
      {
        "key": "irrigationKind",
        "label": "نظام الري الحالي",
        "kind": "choice",
        "options": [
          "تنقيط",
          "رشاشات",
          "ري يدوي",
          "لا يوجد"
        ],
        "hint": "يحدد ما يحتاجه الفني لإصلاح الري أو تشغيله"
      },
      {
        "key": "gardenWasteRemoval",
        "label": "نقل المخلفات الزراعية",
        "kind": "boolean",
        "hint": "نقل الأغصان والعشب المقصوص خارج الموقع"
      }
    ],
    "trades": [
      "تنسيق حدائق و عشب صناعي",
      "شبكات ري"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "حديقة",
      "زراعة",
      "ري",
      "تقليم",
      "عشب",
      "نخل",
      "مزارع"
    ]
  },
  "maintenance": {
    "key": "maintenance",
    "label": "صيانة عامة (أكثر من عمل)",
    "family": "service",
    "hint": "عدة أعمال صيانة صغيرة في مكان واحد، أو فني صيانة عام",
    "fields": [
      {
        "key": "faultKind",
        "label": "نوع العطل",
        "kind": "choice",
        "options": [
          "سباكة",
          "كهرباء",
          "تكييف",
          "تسربات مياه",
          "مجاري",
          "أبواب ونوافذ",
          "دهانات",
          "أخرى",
          "صيانة عامة متنوعة",
          "بلاط وأرضيات",
          "جبس وأسقف معلقة",
          "نجارة وأقفال",
          "ترميمات بسيطة (جدران وتشققات)",
          "مضخات وخزانات مياه",
          "مسبح ومضخاته",
          "شبكة ري وحديقة"
        ],
        "required": true,
        "hint": "العطل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "faultUrgency",
        "label": "مدى الاستعجال",
        "kind": "choice",
        "options": [
          "طارئ - يوقف الاستخدام",
          "مزعج لكن يمكن الانتظار",
          "صيانة وقائية"
        ],
        "hint": "العطل الذي يوقف الاستخدام يُعطى الأولوية"
      },
      {
        "key": "previouslyAttempted",
        "label": "سبق محاولة إصلاحه",
        "kind": "boolean",
        "hint": "أخبر الفني إن حاول أحد إصلاحه قبله"
      },
      {
        "key": "unitsAffected",
        "label": "عدد الوحدات المتأثرة",
        "kind": "integer",
        "min": 0,
        "max": 1000,
        "hint": "كم شقة أو غرفة أو جهازًا فيه العطل — مثال: 1"
      }
    ],
    "trades": [
      "صيانة و تشغيل",
      "سباك",
      "كهربائي",
      "فني تكييف",
      "كشف تسربات المياه"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": true,
    "keywords": [
      "صيانة",
      "فني",
      "عامل صيانة",
      "صيانة عامة"
    ]
  },
  "cleaningPest": {
    "key": "cleaningPest",
    "label": "نظافة ومكافحة حشرات",
    "family": "service",
    "hint": "نظافة أو مكافحة حشرات",
    "fields": [
      {
        "key": "cleaningPestSubType",
        "label": "نوع الخدمة",
        "kind": "choice",
        "options": [
          "تنظيف وتعقيم خزانات المياه",
          "مكافحة حشرات وقوارض",
          "شفط بيارات وتسليك مجاري",
          "تنظيف بعد البناء",
          "تنظيف واجهات وزجاج",
          "تنظيف مسابح ومعالجة مياهها",
          "تنظيف مكيفات ومجاري الهواء",
          "صيانة وتقليم الحدائق"
        ],
        "required": true,
        "hint": "الخدمة الأساسية في الطلب"
      }
    ],
    "trades": [
      "مكافحة حشرات",
      "صيانة و نظافة",
      "تسليك مجاري",
      "فني تكييف"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "siteVisitWelcome",
      "materialGrade",
      "warrantyExpected"
    ],
    "offered": false,
    "keywords": []
  },
  "otherService": {
    "key": "otherService",
    "label": "خدمة أو صيانة أخرى",
    "family": "service",
    "hint": "خدمة أو صيانة لا تجدها في القائمة — اشرحها في الوصف",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true,
        "hint": "اكتب العمل باختصار — مثال: تركيب مصعد خارجي"
      }
    ],
    "trades": [
      "مقاول عام",
      "أخرى"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract",
      "supplyOnly",
      "designOnly",
      "supervision"
    ],
    "shared": null,
    "offered": true,
    "keywords": []
  },
  "cctv": {
    "key": "cctv",
    "label": "كاميرات مراقبة وأنظمة أمنية",
    "family": "technical",
    "hint": "تركيب كاميرات وتسجيل ومشاهدة من الجوال، وأجهزة إنذار السرقة",
    "fields": [
      {
        "key": "cctvSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب نظام جديد",
          "إضافة كاميرات لنظام قائم",
          "إصلاح كاميرات أو تسجيل",
          "ربط المشاهدة بالجوال",
          "تبديل جهاز التسجيل",
          "إنذار ضد السرقة",
          "نقل كاميرات لمكان آخر"
        ],
        "required": true,
        "hint": "تركيب جديد أو إضافة أو إصلاح لنظام موجود"
      },
      {
        "key": "cctvCamerasCount",
        "label": "عدد الكاميرات",
        "kind": "integer",
        "min": 1,
        "max": 2000,
        "hint": "الداخلية والخارجية معًا — مثال: 8"
      },
      {
        "key": "cctvPlacement",
        "label": "مكان الكاميرات",
        "kind": "choice",
        "options": [
          "داخلية فقط",
          "خارجية فقط",
          "داخلية وخارجية"
        ],
        "hint": "الخارجية تتحمل الشمس والغبار وأعلى سعرًا"
      },
      {
        "key": "cctvResolution",
        "label": "دقة الكاميرا",
        "kind": "choice",
        "options": [
          "٢ ميجا",
          "٤ ميجا",
          "٥ ميجا",
          "٨ ميجا فأعلى"
        ],
        "hint": "الدقة الأعلى أوضح للوجوه واللوحات وأغلى سعرًا"
      },
      {
        "key": "cctvRecordingKept",
        "label": "مدة حفظ التسجيلات",
        "kind": "choice",
        "options": [
          "أسبوع",
          "شهر",
          "٣ أشهر",
          "أكثر من ٣ أشهر"
        ],
        "hint": "تحدد سعة القرص في جهاز التسجيل"
      },
      {
        "key": "cctvMobileView",
        "label": "المشاهدة من الجوال",
        "kind": "boolean",
        "hint": "مشاهدة الكاميرات مباشرة من تطبيق على جوالك"
      }
    ],
    "trades": [
      "كاميرات مراقبة و أنظمة أمنية"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "كاميرا",
      "كاميرات",
      "مراقبة",
      "إنذار سرقة"
    ]
  },
  "fireSafety": {
    "key": "fireSafety",
    "label": "إنذار وإطفاء حريق",
    "family": "technical",
    "hint": "أنظمة إنذار ورشاشات وطفايات، ومتطلبات الدفاع المدني",
    "fields": [
      {
        "key": "fireSafetySubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "نظام إنذار حريق",
          "رشاشات إطفاء (سبرنكلر)",
          "طفايات حريق وتعبئتها",
          "صيانة نظام قائم",
          "تجهيز لشهادة الدفاع المدني",
          "إضاءة طوارئ ولوحات خروج",
          "إطفاء بالغاز (FM200)",
          "مضخات وشبكة حريق",
          "كواشف دخان منزلية"
        ],
        "required": true,
        "hint": "النظام أو العمل الأساسي — واذكر غيره في الوصف"
      },
      {
        "key": "fireSystemNow",
        "label": "النظام الحالي",
        "kind": "choice",
        "options": [
          "لا يوجد نظام",
          "يوجد نظام يعمل",
          "يوجد نظام معطل"
        ],
        "hint": "يحدد إن كان العمل تركيبًا جديدًا أم صيانة"
      },
      {
        "key": "fireDevicesCount",
        "label": "عدد الكواشف أو الرشاشات",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "hint": "اتركه فارغًا إن لم تعرف ليحسبه الفني من المخطط"
      },
      {
        "key": "fireExtinguishersCount",
        "label": "عدد الطفايات",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "hint": "للتوريد أو التعبئة — مثال: 6"
      },
      {
        "key": "fireCivilDefenseApproval",
        "label": "مطلوب اعتماد الدفاع المدني",
        "kind": "boolean",
        "hint": "تنفيذ مطابق لاشتراطات الدفاع المدني ليُعتمد عند الفحص"
      }
    ],
    "trades": [
      "أنظمة إنذار و إطفاء حريق"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "حريق",
      "إطفاء",
      "طفاية",
      "دفاع مدني",
      "رشاشات",
      "سلامة"
    ]
  },
  "networks": {
    "key": "networks",
    "label": "شبكات وإنترنت",
    "family": "technical",
    "hint": "تمديد شبكات وكابلات بيانات، وراوترات وتقوية الواي فاي",
    "fields": [
      {
        "key": "networksSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تقوية الواي فاي",
          "تمديد نقاط شبكة",
          "تركيب راوتر أو مقويات",
          "تمديد ألياف داخل المبنى",
          "تركيب كبينة شبكة",
          "سنترال وهواتف",
          "إصلاح عطل في الشبكة",
          "ربط مبانٍ لاسلكيًا"
        ],
        "required": true,
        "hint": "العمل الأساسي — واذكر بقية الأعمال في الوصف"
      },
      {
        "key": "networkPointsCount",
        "label": "عدد النقاط أو الأجهزة",
        "kind": "integer",
        "min": 1,
        "max": 5000,
        "hint": "نقاط الشبكة أو أجهزة الواي فاي المطلوبة — مثال: 10"
      },
      {
        "key": "networkCableRoute",
        "label": "طريقة التمديد",
        "kind": "choice",
        "options": [
          "مخفي داخل الجدار أو السقف",
          "ظاهر داخل قنوات",
          "لاسلكي بلا تمديد"
        ],
        "hint": "التمديد المخفي أنظف شكلًا لكنه يحتاج وقتًا أطول"
      },
      {
        "key": "networkInternetLine",
        "label": "خط الإنترنت الحالي",
        "kind": "choice",
        "options": [
          "ألياف ضوئية",
          "شريحة أو راوتر جوال",
          "لا يوجد خط بعد"
        ],
        "hint": "يحدد الأجهزة المناسبة لتوزيع الإنترنت"
      }
    ],
    "trades": [
      "شبكات و إنترنت"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "واي فاي",
      "انترنت",
      "راوتر",
      "شبكة",
      "كابل",
      "سنترال"
    ]
  },
  "intercomSmart": {
    "key": "intercomSmart",
    "label": "انتركم ومنزل ذكي",
    "family": "technical",
    "hint": "انتركم وبصمة دخول وأقفال ذكية، وتحكم ذكي بالإنارة والأجهزة",
    "fields": [
      {
        "key": "intercomSmartSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "انتركم صوت وصورة",
          "انتركم لعمارة",
          "جهاز بصمة أو حضور",
          "قفل ذكي للباب",
          "تحكم ذكي بالإنارة",
          "ستائر ذكية",
          "منزل ذكي متكامل",
          "إصلاح انتركم قائم"
        ],
        "required": true,
        "hint": "النظام الأساسي المطلوب — واذكر غيره في الوصف"
      },
      {
        "key": "intercomSmartPointsCount",
        "label": "عدد الأجهزة أو النقاط",
        "kind": "integer",
        "min": 1,
        "max": 5000,
        "hint": "شاشات الانتركم أو المفاتيح الذكية أو الأقفال — مثال: 6"
      },
      {
        "key": "intercomEntrancesCount",
        "label": "عدد المداخل",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "hint": "الأبواب التي يُركب عليها انتركم أو قفل أو بصمة"
      },
      {
        "key": "smartControlBy",
        "label": "طريقة التحكم",
        "kind": "multiChoice",
        "options": [
          "تطبيق الجوال",
          "الأوامر الصوتية",
          "شاشة تحكم جدارية"
        ],
        "hint": "اختر كل الطرق التي تريد التحكم بها"
      },
      {
        "key": "smartWiringReady",
        "label": "توجد تمديدات جاهزة",
        "kind": "boolean",
        "hint": "الأسلاك الممدودة مسبقًا تقلل التكسير والتكلفة"
      }
    ],
    "trades": [
      "انتركم و منزل ذكي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "انتركم",
      "بصمة",
      "منزل ذكي",
      "قفل ذكي",
      "سمارت"
    ]
  },
  "solar": {
    "key": "solar",
    "label": "طاقة شمسية",
    "family": "technical",
    "hint": "ألواح شمسية للكهرباء أو لتسخين الماء، مع البطاريات والربط",
    "fields": [
      {
        "key": "solarSubType",
        "label": "نوع النظام المطلوب",
        "kind": "choice",
        "options": [
          "نظام مربوط بالشبكة",
          "نظام مستقل ببطاريات",
          "نظام هجين",
          "سخان ماء شمسي",
          "إنارة شمسية خارجية",
          "مضخة ماء شمسية",
          "تنظيف وصيانة الألواح",
          "إضافة بطاريات لنظام قائم"
        ],
        "required": true,
        "hint": "المربوط يخفض الفاتورة، والمستقل يعمل بلا كهرباء عامة"
      },
      {
        "key": "solarMonthlyBill",
        "label": "متوسط فاتورة الكهرباء الشهرية",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000,
        "hint": "من فاتورتك — يحدد حجم النظام المناسب لاستهلاكك"
      },
      {
        "key": "solarCapacityKw",
        "label": "قدرة النظام المطلوبة",
        "kind": "decimal",
        "unit": "كيلوواط",
        "min": 0,
        "max": 100000,
        "hint": "اتركه فارغًا ليقترحه الفني من فاتورتك — مثال: 10"
      },
      {
        "key": "solarMountSurface",
        "label": "مكان تركيب الألواح",
        "kind": "choice",
        "options": [
          "سطح خرساني",
          "سقف هنجر أو مظلة",
          "على الأرض",
          "مظلة سيارات"
        ],
        "hint": "يحدد نوع الحوامل وطريقة التثبيت"
      },
      {
        "key": "solarBatteries",
        "label": "مطلوب بطاريات تخزين",
        "kind": "boolean",
        "hint": "لتشغيل الأجهزة ليلًا أو عند انقطاع الكهرباء"
      },
      {
        "key": "solarBackupHours",
        "label": "ساعات التشغيل من البطاريات",
        "kind": "integer",
        "unit": "ساعة",
        "min": 1,
        "max": 72,
        "hint": "كم ساعة تريد أن تعمل الأجهزة بلا شمس — مثال: 6",
        "whenTrue": "solarBatteries"
      }
    ],
    "trades": [
      "طاقة شمسية"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "ألواح",
      "شمسية",
      "بطاريات",
      "انفرتر",
      "سولار"
    ]
  },
  "elevators": {
    "key": "elevators",
    "label": "مصاعد",
    "family": "technical",
    "hint": "تركيب أو تحديث أو صيانة مصعد أو سلم كهربائي",
    "fields": [
      {
        "key": "elevatorsSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تركيب مصعد جديد",
          "إصلاح عطل",
          "تحديث مصعد قديم",
          "تجديد الكابينة والأبواب",
          "مصعد منزلي",
          "مصعد بضائع",
          "مصعد طعام",
          "سلم أو ممشى كهربائي"
        ],
        "required": true,
        "hint": "تركيب جديد أو إصلاح أو تحديث — يحدد الفنيين والقطع"
      },
      {
        "key": "elevatorCapacity",
        "label": "حمولة المصعد",
        "kind": "choice",
        "options": [
          "٤ أشخاص",
          "٦ أشخاص",
          "٨ أشخاص",
          "أكثر من ٨ أشخاص"
        ],
        "hint": "عدد الركاب في المرة الواحدة — يحدد مقاس الكابينة"
      },
      {
        "key": "elevatorShaft",
        "label": "بئر المصعد",
        "kind": "choice",
        "options": [
          "مبني وجاهز",
          "يحتاج بناء",
          "مصعد خارجي بهيكل"
        ],
        "hint": "الفتحة الرأسية التي يتحرك فيها المصعد"
      },
      {
        "key": "elevatorOrigin",
        "label": "منشأ المصعد المفضل",
        "kind": "choice",
        "options": [
          "أوروبي",
          "تركي",
          "صيني",
          "حسب توصية الشركة"
        ],
        "hint": "يختلف السعر وتوفر قطع الغيار كثيرًا بحسب المنشأ"
      },
      {
        "key": "elevatorWorksNow",
        "label": "المصعد يعمل حاليًا",
        "kind": "boolean",
        "hint": "للإصلاح — يساعد الفني على تشخيص العطل قبل الزيارة"
      }
    ],
    "trades": [
      "مصاعد"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "مصعد",
      "اصنصير",
      "سلم كهربائي"
    ]
  },
  "generators": {
    "key": "generators",
    "label": "مولدات كهرباء",
    "family": "technical",
    "hint": "توريد وتركيب وصيانة مولد كهرباء احتياطي أو للموقع",
    "fields": [
      {
        "key": "generatorsSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "توريد وتركيب مولد",
          "تأجير مولد مؤقت",
          "إصلاح عطل",
          "صيانة وتبديل زيت وفلاتر",
          "لوحة تحويل تلقائي (ATS)",
          "نقل مولد وإعادة تركيبه"
        ],
        "required": true,
        "hint": "تركيب أو تأجير أو صيانة — يحدد المعدات والسعر"
      },
      {
        "key": "generatorKva",
        "label": "قدرة المولد",
        "kind": "decimal",
        "unit": "KVA",
        "min": 0,
        "max": 100000,
        "hint": "مكتوبة على لوحة المولد — مثال: 100"
      },
      {
        "key": "generatorFuel",
        "label": "نوع الوقود",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "غاز"
        ],
        "hint": "الديزل للمولدات الكبيرة، والبنزين للصغيرة غالبًا"
      },
      {
        "key": "generatorUse",
        "label": "استخدام المولد",
        "kind": "choice",
        "options": [
          "احتياطي عند الانقطاع",
          "تشغيل دائم",
          "موقع عمل مؤقت"
        ],
        "hint": "التشغيل الدائم يحتاج مولدًا أكبر وصيانة أكثر"
      },
      {
        "key": "generatorSilent",
        "label": "مطلوب مولد صامت",
        "kind": "boolean",
        "hint": "بكاتم صوت للأحياء السكنية والمستشفيات"
      }
    ],
    "trades": [
      "مولدات كهرباء",
      "ميكانيكي",
      "كهربائي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "مولد",
      "ماطور",
      "جنريتر"
    ]
  },
  "gas": {
    "key": "gas",
    "label": "تمديدات غاز",
    "family": "technical",
    "hint": "تمديد غاز مركزي أو خط لمطبخ، وكشف التسربات وإصلاحها",
    "fields": [
      {
        "key": "gasSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تمديد غاز مركزي",
          "تمديد خط لمطبخ",
          "تركيب خزان غاز",
          "كشف تسرب غاز",
          "تبديل منظم أو صمام",
          "غاز لمطعم أو مطبخ تجاري",
          "صيانة شبكة قائمة"
        ],
        "required": true,
        "hint": "العمل الأساسي على تمديدات الغاز"
      },
      {
        "key": "gasSource",
        "label": "مصدر الغاز",
        "kind": "choice",
        "options": [
          "أسطوانات",
          "خزان أرضي",
          "خزان علوي"
        ],
        "hint": "من أين يصل الغاز إلى المطبخ أو المبنى"
      },
      {
        "key": "gasPointsCount",
        "label": "عدد نقاط الغاز",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "كل موقد أو فرن أو سخان غاز نقطة — مثال: 3"
      },
      {
        "key": "gasPipeLengthM",
        "label": "طول التمديد التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 10000,
        "hint": "المسافة من مصدر الغاز إلى المطبخ بالمتر — مثال: 15"
      },
      {
        "key": "gasSmellNow",
        "label": "توجد رائحة غاز الآن",
        "kind": "boolean",
        "hint": "إن وجدت فأغلق المحبس وافتح النوافذ ولا تشعل نارًا"
      }
    ],
    "trades": [
      "تمديد غاز"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "غاز",
      "أسطوانة",
      "خزان غاز",
      "غاز مركزي"
    ]
  },
  "automaticDoors": {
    "key": "automaticDoors",
    "label": "أبواب أوتوماتيكية وبوابات",
    "family": "technical",
    "hint": "أبواب كراج ورول شتر وبوابات بمحرك وريموت",
    "fields": [
      {
        "key": "automaticDoorsSubType",
        "label": "نوع الباب أو العمل",
        "kind": "choice",
        "options": [
          "باب كراج قلاب",
          "باب كراج سكشن",
          "رول شتر",
          "بوابة سحاب بمحرك",
          "بوابة مفصلية بمحرك",
          "باب زجاج أوتوماتيك",
          "حاجز مواقف (بارير)",
          "إصلاح محرك أو ريموت"
        ],
        "required": true,
        "hint": "الباب المطلوب تركيبه أو إصلاحه — لكل نوع محركه"
      },
      {
        "key": "autoDoorsCount",
        "label": "عدد الأبواب",
        "kind": "integer",
        "min": 1,
        "max": 200,
        "hint": "كم بابًا أو بوابة يشملها العمل — مثال: 1"
      },
      {
        "key": "autoDoorWidthM",
        "label": "عرض الباب",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100,
        "hint": "عرض الفتحة بالمتر — مثال: 5"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      },
      {
        "key": "autoDoorExisting",
        "label": "يوجد باب قائم يُركب عليه المحرك",
        "kind": "boolean",
        "hint": "تحويل الباب اليدوي إلى أوتوماتيكي أقل تكلفة غالبًا"
      }
    ],
    "trades": [
      "أبواب أوتوماتيكية و رول",
      "حدادة"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "كراج",
      "جراج",
      "باب كراج",
      "سحاب",
      "رول",
      "شتر",
      "ريموت",
      "بوابة",
      "محرك"
    ]
  },
  "coldRooms": {
    "key": "coldRooms",
    "label": "غرف تبريد وتجميد",
    "family": "technical",
    "hint": "غرف تبريد وتجميد للمحلات والمطاعم والمستودعات",
    "fields": [
      {
        "key": "coldRoomsSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "غرفة تبريد جديدة",
          "غرفة تجميد جديدة",
          "غرفة تبريد وتجميد",
          "إصلاح عطل",
          "تعبئة فريون وصيانة",
          "تبديل كمبروسر أو وحدة",
          "نقل غرفة قائمة",
          "ثلاجة عرض للمحل"
        ],
        "required": true,
        "hint": "غرفة جديدة أو إصلاح أو صيانة لغرفة قائمة"
      },
      {
        "key": "coldRoomsCount",
        "label": "عدد غرف التبريد",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "hint": "كم غرفة يشملها العمل — مثال: 1"
      },
      {
        "key": "coldRoomStores",
        "label": "ما يُحفظ في الغرفة",
        "kind": "multiChoice",
        "options": [
          "خضار وفواكه",
          "لحوم ودواجن",
          "أسماك",
          "ألبان وأجبان",
          "مجمدات وآيس كريم",
          "أدوية",
          "تمور"
        ],
        "hint": "يحدد درجة الحرارة وقوة الوحدة المطلوبة"
      },
      {
        "key": "coldRoomPlace",
        "label": "مكان الغرفة",
        "kind": "choice",
        "options": [
          "داخل مبنى",
          "خارج المبنى تحت مظلة",
          "خارج المبنى مكشوفة"
        ],
        "hint": "الغرفة المكشوفة للشمس تحتاج عزلًا وسقفًا إضافيًا"
      },
      {
        "key": "coldRoomWorksNow",
        "label": "الغرفة تعمل حاليًا",
        "kind": "boolean",
        "hint": "للإصلاح — يساعد الفني على معرفة العطل وإحضار القطع"
      }
    ],
    "trades": [
      "ورشة تبريد",
      "تكييف مركزي"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "floorLevel",
      "hasElevator",
      "utilitiesOnSite",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "warrantyExpected",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "غرفة تبريد",
      "تجميد",
      "ثلاجة محل",
      "فريزر"
    ]
  },
  "systems": {
    "key": "systems",
    "label": "تمديدات متعددة لمبنى",
    "family": "technical",
    "hint": "أكثر من نظام لمبنى واحد: كهرباء وسباكة وتكييف وأنظمة تيار خفيف",
    "fields": [
      {
        "key": "systemKind",
        "label": "نوع النظام",
        "kind": "choice",
        "options": [
          "طاقة شمسية",
          "كاميرات مراقبة",
          "إنذار وإطفاء حريق",
          "مصعد",
          "أبواب أوتوماتيكية",
          "شبكة بيانات",
          "أنظمة صوت",
          "تكييف مركزي",
          "تمديدات كهرباء وإنارة",
          "تركيب مكيفات سبليت",
          "تمديدات سباكة (مياه وصرف)",
          "لوحات توزيع وتأريض",
          "مولد كهرباء احتياطي",
          "منزل ذكي وتحكم آلي",
          "بصمة ودخول وانتركم",
          "تمديد غاز",
          "غرف تبريد وتجميد",
          "تهوية وشفط (مطابخ ومواقف)",
          "شاحن سيارات كهربائية"
        ],
        "required": true,
        "hint": "النظام الأهم في الطلب — واذكر البقية في الوصف"
      },
      {
        "key": "pointsCount",
        "label": "عدد النقاط أو الوحدات",
        "kind": "integer",
        "min": 0,
        "max": 5000,
        "hint": "كم نقطة أو جهازًا يشمله العمل — مثال: 40"
      },
      {
        "key": "loadKw",
        "label": "الحمل التقريبي",
        "kind": "decimal",
        "unit": "كيلوواط",
        "min": 0,
        "max": 10000,
        "hint": "مجموع قدرة الأجهزة إن كان معروفًا — يحدد المقاسات"
      },
      {
        "key": "existingSystem",
        "label": "يوجد نظام قائم يحتاج ربط",
        "kind": "boolean",
        "hint": "النظام الجديد يُوصل بنظام موجود في المبنى"
      },
      {
        "key": "amcWanted",
        "label": "مطلوب عقد صيانة بعد التركيب",
        "kind": "boolean",
        "hint": "زيارات صيانة دورية بعقد بعد التسليم"
      }
    ],
    "trades": [
      "كهربائي",
      "طاقة شمسية",
      "كاميرات مراقبة و أنظمة أمنية",
      "أنظمة إنذار و إطفاء حريق",
      "مصاعد"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract"
    ],
    "shared": null,
    "offered": true,
    "keywords": [
      "تمديدات",
      "كهروميكانيك",
      "أنظمة"
    ]
  },
  "otherTechnical": {
    "key": "otherTechnical",
    "label": "نظام أو تقنية أخرى",
    "family": "technical",
    "hint": "نظام أو جهاز لا تجده في القائمة — اشرحه في الوصف",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true,
        "hint": "اكتب العمل باختصار — مثال: تركيب مصعد خارجي"
      }
    ],
    "trades": [
      "مقاول عام",
      "أخرى"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract",
      "supplyOnly",
      "designOnly",
      "supervision"
    ],
    "shared": null,
    "offered": true,
    "keywords": []
  },
  "designSupervision": {
    "key": "designSupervision",
    "label": "تصميم وإشراف هندسي",
    "family": "professional",
    "hint": "مخططات معمارية وإنشائية وتصاميم، أو إشراف هندسي على التنفيذ",
    "fields": [
      {
        "key": "buildingSubType",
        "label": "نوع المبنى",
        "kind": "choice",
        "options": [
          "فيلا أو قصر مستقل",
          "دوبلكس أو تاون هاوس",
          "عمارة شقق سكنية",
          "عمارة سكنية تجارية",
          "استراحة أو شاليه أو مزرعة",
          "مبنى تجاري أو مكاتب",
          "مصنع أو مستودع أو ورشة",
          "مجمع سكني (كمباوند)",
          "مدرسة أو حضانة أو معهد",
          "مستوصف أو مستشفى",
          "فندق أو شقق مخدومة",
          "قاعة أو مطعم أو منشأة ترفيهية"
        ],
        "required": true,
        "hint": "المبنى الذي يشمله العمل واستخدامه — مثال: عمارة شقق سكنية"
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "مساحة الأرض كاملة كما في الصك"
      },
      {
        "key": "designStage",
        "label": "المرحلة الحالية",
        "kind": "choice",
        "options": [
          "فكرة مبدئية",
          "مخطط أرض جاهز",
          "مخططات تحتاج تعديل",
          "تنفيذ جارٍ"
        ],
        "required": true,
        "hint": "أين وصل مشروعك الآن"
      }
    ],
    "trades": [
      "مكاتب هندسية",
      "إشراف هندسي",
      "تصميم",
      "أعمال مساحة",
      "مهندس تصميم"
    ],
    "scopes": [
      "designOnly",
      "supervision"
    ],
    "shared": [
      "propertyStatus",
      "builtArea",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "deliverables",
      "authorityApproval",
      "visitsPerMonth"
    ],
    "offered": true,
    "keywords": [
      "مهندس",
      "مكتب هندسي",
      "مخطط",
      "مخططات",
      "تصميم",
      "رخصة بناء"
    ]
  },
  "siteSupervision": {
    "key": "siteSupervision",
    "label": "إشراف على التنفيذ",
    "family": "professional",
    "hint": "مهندس يتابع عمل المقاول في موقعك ويستلم كل مرحلة",
    "fields": [
      {
        "key": "siteSupervisionSubType",
        "label": "نوع الإشراف المطلوب",
        "kind": "choice",
        "options": [
          "إشراف كامل حتى التسليم",
          "إشراف على العظم",
          "إشراف على التشطيب",
          "استلام مراحل محددة",
          "مكتب مشرف لرخصة البناء",
          "فحص مبنى قبل الشراء",
          "تقرير فني لمشكلة قائمة"
        ],
        "required": true,
        "hint": "ما الذي يتابعه المهندس ومتى ينتهي دوره"
      },
      {
        "key": "buildingSubType",
        "label": "نوع المبنى",
        "kind": "choice",
        "options": [
          "فيلا أو قصر مستقل",
          "دوبلكس أو تاون هاوس",
          "عمارة شقق سكنية",
          "عمارة سكنية تجارية",
          "استراحة أو شاليه أو مزرعة",
          "مبنى تجاري أو مكاتب",
          "مصنع أو مستودع أو ورشة",
          "مجمع سكني (كمباوند)",
          "مدرسة أو حضانة أو معهد",
          "مستوصف أو مستشفى",
          "فندق أو شقق مخدومة",
          "قاعة أو مطعم أو منشأة ترفيهية"
        ],
        "required": true,
        "hint": "المبنى الذي يشمله العمل واستخدامه — مثال: عمارة شقق سكنية"
      },
      {
        "key": "supervisionStage",
        "label": "مرحلة المشروع الآن",
        "kind": "choice",
        "options": [
          "لم يبدأ التنفيذ",
          "الحفر والأساسات",
          "العظم",
          "التشطيب",
          "شبه مكتمل"
        ],
        "hint": "من أين يبدأ المشرف متابعة العمل"
      },
      {
        "key": "supervisionDisciplines",
        "label": "التخصصات المطلوبة",
        "kind": "multiChoice",
        "options": [
          "مدني وإنشائي",
          "معماري",
          "كهرباء",
          "ميكانيكا وتكييف",
          "سباكة"
        ],
        "hint": "اختر كل التخصصات التي يتابعها المكتب"
      },
      {
        "key": "supervisionContractorSigned",
        "label": "يوجد مقاول متعاقد معه",
        "kind": "boolean",
        "hint": "إن لم يوجد بعد يمكن للمشرف مراجعة العروض والعقد"
      },
      {
        "key": "supervisionReports",
        "label": "التقارير المطلوبة",
        "kind": "choice",
        "options": [
          "بعد كل زيارة",
          "أسبوعية",
          "شهرية"
        ],
        "hint": "كم مرة يرسل لك المشرف تقريرًا مكتوبًا عن سير العمل"
      }
    ],
    "trades": [
      "إشراف ومتابعة",
      "مهندس موقع",
      "مهندس إستشاري",
      "مهندس مكتب فني",
      "إشراف هندسي"
    ],
    "scopes": [
      "supervision"
    ],
    "shared": [
      "propertyStatus",
      "builtArea",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "deliverables",
      "authorityApproval",
      "visitsPerMonth"
    ],
    "offered": true,
    "keywords": [
      "إشراف",
      "مهندس موقع",
      "متابعة",
      "استلام"
    ]
  },
  "interiorDesign": {
    "key": "interiorDesign",
    "label": "تصميم داخلي",
    "family": "professional",
    "hint": "تصميم ديكور داخلي ومخططات توزيع وإظهار ثلاثي الأبعاد",
    "fields": [
      {
        "key": "interiorDesignSubType",
        "label": "المكان المطلوب تصميمه",
        "kind": "choice",
        "options": [
          "فيلا كاملة",
          "شقة كاملة",
          "غرف محددة",
          "مجلس أو صالة",
          "مطبخ",
          "غرفة نوم",
          "محل أو معرض",
          "مكتب أو شركة",
          "مطعم أو كافيه",
          "عيادة أو صالون"
        ],
        "required": true,
        "hint": "المساحة التي يصممها المصمم — تحدد عدد اللوحات والمدة"
      },
      {
        "key": "interiorStyle",
        "label": "الطراز المفضل",
        "kind": "choice",
        "options": [
          "مودرن",
          "كلاسيك",
          "نيو كلاسيك",
          "نجدي أو تراثي",
          "بسيط (مينيمال)",
          "حسب اقتراح المصمم"
        ],
        "hint": "الطابع العام للتصميم — ويمكنك إرفاق صور للإلهام"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "hint": "الغرف المشمولة بالعمل، دون دورات المياه والمطبخ"
      },
      {
        "key": "finishLevel",
        "label": "مستوى التشطيب",
        "kind": "choice",
        "options": [
          "اقتصادي",
          "عادي",
          "فاخر",
          "فندقي"
        ],
        "hint": "يحدد نوع المواد ودقة العمل، ومعهما السعر"
      },
      {
        "key": "interiorFurnishing",
        "label": "مطلوب اختيار الأثاث والإكسسوارات",
        "kind": "boolean",
        "hint": "يحدد المصمم القطع وألوانها وأماكن شرائها"
      }
    ],
    "trades": [
      "مصمم ديكور داخلي",
      "تصميم"
    ],
    "scopes": [
      "designOnly",
      "supervision"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "floors",
      "hasDrawings",
      "decisionMaker",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "deliverables",
      "authorityApproval",
      "visitsPerMonth"
    ],
    "offered": true,
    "keywords": [
      "ديكور",
      "تصميم داخلي",
      "انتيريور",
      "ثلاثي الأبعاد"
    ]
  },
  "surveying": {
    "key": "surveying",
    "label": "أعمال مساحة",
    "family": "professional",
    "hint": "رفع مساحي وتحديد حدود الأرض ومناسيبها ومخطط الموقع",
    "fields": [
      {
        "key": "surveyingSubType",
        "label": "نوع العمل المساحي",
        "kind": "choice",
        "options": [
          "رفع مساحي للأرض",
          "تحديد وتثبيت الحدود",
          "مناسيب وكنتور",
          "توقيع المبنى على الأرض",
          "كروكي موقع",
          "تقرير مساحي لتحديث الصك",
          "رفع مبنى قائم",
          "حساب كميات حفر وردم"
        ],
        "required": true,
        "hint": "ما الذي يقيسه المساح ويسلمه لك"
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "مساحة الأرض كاملة كما في الصك"
      },
      {
        "key": "surveyPlotsCount",
        "label": "عدد قطع الأرض",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "hint": "كم قطعة يشملها العمل — مثال: 1"
      },
      {
        "key": "surveyTerrain",
        "label": "طبيعة الأرض",
        "kind": "choice",
        "options": [
          "مستوية",
          "منحدرة",
          "جبلية أو صخرية",
          "فيها مبانٍ قائمة"
        ],
        "hint": "الأرض الوعرة أو المبنية تحتاج وقتًا أطول للرفع"
      },
      {
        "key": "surveyDeedAvailable",
        "label": "يتوفر صك الأرض",
        "kind": "boolean",
        "hint": "يطابق المساح الحدود والأطوال على ما في الصك"
      }
    ],
    "trades": [
      "أعمال مساحة"
    ],
    "scopes": [
      "designOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "accessRoad",
      "truckAccess",
      "accessNotes",
      "startWindow",
      "hardDeadline",
      "authorityApproval"
    ],
    "offered": true,
    "keywords": [
      "مساحة",
      "رفع مساحي",
      "حدود",
      "مناسيب",
      "كروكي"
    ]
  },
  "soilTesting": {
    "key": "soilTesting",
    "label": "فحص تربة ومختبرات",
    "family": "professional",
    "hint": "جسات وفحص تربة قبل البناء، واختبارات الخرسانة والمواد",
    "fields": [
      {
        "key": "soilTestingSubType",
        "label": "نوع الفحص المطلوب",
        "kind": "choice",
        "options": [
          "جسات وتقرير تربة",
          "اختبار دك التربة",
          "اختبار مكعبات الخرسانة",
          "فحص خرسانة مبنى قائم",
          "اختبار حديد التسليح",
          "اختبار مواد البناء"
        ],
        "required": true,
        "hint": "فحص قبل البناء أو أثناءه أو لمبنى قائم"
      },
      {
        "key": "buildingSubType",
        "label": "نوع المبنى",
        "kind": "choice",
        "options": [
          "فيلا أو قصر مستقل",
          "دوبلكس أو تاون هاوس",
          "عمارة شقق سكنية",
          "عمارة سكنية تجارية",
          "استراحة أو شاليه أو مزرعة",
          "مبنى تجاري أو مكاتب",
          "مصنع أو مستودع أو ورشة",
          "مجمع سكني (كمباوند)",
          "مدرسة أو حضانة أو معهد",
          "مستوصف أو مستشفى",
          "فندق أو شقق مخدومة",
          "قاعة أو مطعم أو منشأة ترفيهية"
        ],
        "required": true,
        "hint": "المبنى الذي يشمله العمل واستخدامه — مثال: عمارة شقق سكنية"
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "مساحة الأرض كاملة كما في الصك"
      },
      {
        "key": "soilPlannedFloors",
        "label": "عدد أدوار المبنى المخطط",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "hint": "يحدد عمق الجسات وعددها — مثال: 3"
      },
      {
        "key": "soilBoreholesCount",
        "label": "عدد الجسات المطلوبة",
        "kind": "integer",
        "min": 1,
        "max": 500,
        "hint": "اتركه فارغًا ليحدده المختبر حسب المساحة"
      },
      {
        "key": "labSamplesCount",
        "label": "عدد العينات",
        "kind": "integer",
        "min": 1,
        "max": 5000,
        "hint": "لاختبار المكعبات أو المواد — مثال: 6"
      }
    ],
    "trades": [
      "فحص تربة و مختبرات"
    ],
    "scopes": [
      "designOnly"
    ],
    "shared": [
      "propertyStatus",
      "accessRoad",
      "truckAccess",
      "accessNotes",
      "startWindow",
      "hardDeadline",
      "authorityApproval"
    ],
    "offered": true,
    "keywords": [
      "تربة",
      "جسات",
      "مختبر",
      "اختبار خرسانة"
    ]
  },
  "materialsSupply": {
    "key": "materialsSupply",
    "label": "توريد مواد بناء",
    "family": "professional",
    "hint": "توريد مواد بناء للموقع: إسمنت وحديد وبلوك وخرسانة جاهزة",
    "fields": [
      {
        "key": "materialsSupplySubType",
        "label": "نوع المواد",
        "kind": "choice",
        "options": [
          "خرسانة جاهزة وإسمنت",
          "حديد تسليح وصلب",
          "بلك وطوب",
          "رمل وسن وردم",
          "بلاط وسيراميك ورخام وحجر",
          "عزل ودهانات ومواد كيميائية",
          "مواسير وأدوات صحية وكهرباء",
          "أخشاب وجبس وألواح"
        ],
        "required": true,
        "hint": "المادة الأساسية في الطلب — واذكر الكميات في الوصف"
      },
      {
        "key": "materialsDeliverySchedule",
        "label": "جدول التوريد",
        "kind": "choice",
        "options": [
          "دفعة واحدة",
          "على دفعات حسب التنفيذ"
        ],
        "hint": "الكمية كلها مرة واحدة، أو على دفعات كلما تقدم العمل"
      }
    ],
    "trades": [
      "مورد مواد بناء",
      "توريد خرسانة جاهزة",
      "تصنيع و توريد"
    ],
    "scopes": [
      "supplyOnly"
    ],
    "shared": [
      "propertyKind",
      "accessRoad",
      "truckAccess",
      "accessNotes",
      "startWindow",
      "deliveryToSite",
      "offloadingBy",
      "quantitiesKnown"
    ],
    "offered": true,
    "keywords": [
      "مواد بناء",
      "إسمنت",
      "حديد",
      "حديد تسليح",
      "بلوك",
      "بلك",
      "طوب",
      "رمل",
      "خرسانة جاهزة"
    ]
  },
  "equipmentRental": {
    "key": "equipmentRental",
    "label": "تأجير معدات مع سائق",
    "family": "professional",
    "hint": "معدات ثقيلة مع سائقها: شيول وبوكلين ورافعة وقلاب",
    "fields": [
      {
        "key": "equipmentRentalSubType",
        "label": "نوع المعدة",
        "kind": "choice",
        "options": [
          "حفار أو شيول أو بوبكات",
          "رافعة أو ونش",
          "قلاب (رمل ومخلفات)",
          "وايت مياه (صهريج)",
          "سطحة أو شاحنة نقل",
          "مدحلة أو ممهد (جريدر)",
          "سقالات ومنصات رفع",
          "كرفانات وحاويات للإيجار"
        ],
        "required": true,
        "hint": "المعدة المطلوبة مع سائقها"
      },
      {
        "key": "equipmentRentalCount",
        "label": "عدد المعدات المطلوبة",
        "kind": "integer",
        "min": 1,
        "max": 50,
        "hint": "كم معدة من هذا النوع تعمل في الوقت نفسه — مثال: 2"
      },
      {
        "key": "equipmentRentalBasis",
        "label": "طريقة التأجير",
        "kind": "choice",
        "options": [
          "بالساعة",
          "باليوم",
          "بالأسبوع",
          "بالشهر",
          "مقطوعية للعمل كله"
        ],
        "required": true,
        "hint": "ما يُحسب عليه السعر — المقطوعية سعر واحد للعمل كله مهما طال"
      },
      {
        "key": "equipmentRentalLength",
        "label": "مدة التأجير",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "بعدد الساعات أو الأيام أو الأسابيع أو الأشهر حسب طريقة التأجير — مثال: 8 ساعات"
      },
      {
        "key": "equipmentFuelBy",
        "label": "الوقود على",
        "kind": "choice",
        "options": [
          "صاحب المعدة",
          "صاحب العمل"
        ],
        "hint": "من يدفع وقود المعدة طوال مدة العمل"
      }
    ],
    "trades": [
      "تأجير معدّات ثقيلة",
      "سائق معدة",
      "سقالات و شدات معدنية",
      "نقل مخلفات بناء"
    ],
    "scopes": [
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "accessRoad",
      "truckAccess",
      "parking",
      "workingHours",
      "accessNotes",
      "startWindow",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "شيول",
      "بوكلين",
      "رافعة",
      "ونش",
      "كرين",
      "قلاب",
      "بوبكات",
      "بلدوزر",
      "دركتر",
      "حفار",
      "جريدر"
    ]
  },
  "scaffoldingRental": {
    "key": "scaffoldingRental",
    "label": "تأجير سقالات وشدات",
    "family": "professional",
    "hint": "سقالات وشدات معدنية للموقع، بالتركيب أو توريد فقط",
    "fields": [
      {
        "key": "scaffoldingRentalSubType",
        "label": "المطلوب للإيجار",
        "kind": "choice",
        "options": [
          "سقالات واجهات",
          "سقالة متحركة بعجلات",
          "شدات معدنية للأسقف",
          "جكات ودعامات",
          "سقالة معلقة (جندولة)",
          "سقالات كب لوك",
          "ألواح ومماشي سقالة"
        ],
        "required": true,
        "hint": "السقالة أو الشدة المطلوبة — لكل نوع سعر إيجار"
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200,
        "hint": "أعلى نقطة يصل إليها العمل بالمتر — مثال: 6"
      },
      {
        "key": "scaffoldLengthM",
        "label": "طول الواجهة أو الجدار",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 10000,
        "hint": "الطول المطلوب تغطيته بالسقالات بالمتر — مثال: 20"
      },
      {
        "key": "scaffoldSlabAreaM2",
        "label": "مساحة السقف المطلوب شدّه",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000,
        "hint": "للشدات والجكات: مساحة السقف بالمتر المربع"
      },
      {
        "key": "scaffoldSafetyNet",
        "label": "مطلوب شبك أمان",
        "kind": "boolean",
        "hint": "شبك حول السقالة يمنع سقوط المواد على المارة"
      }
    ],
    "trades": [
      "سقالات و شدات معدنية"
    ],
    "scopes": [
      "supplyAndInstall",
      "supplyOnly"
    ],
    "shared": [
      "propertyKind",
      "accessRoad",
      "truckAccess",
      "parking",
      "floorLevel",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "paymentPreference",
      "deliveryToSite",
      "offloadingBy"
    ],
    "offered": true,
    "keywords": [
      "سقالة",
      "سقالات",
      "شدات",
      "طوبار"
    ]
  },
  "wasteRemoval": {
    "key": "wasteRemoval",
    "label": "نقل مخلفات بناء",
    "family": "professional",
    "hint": "رفع مخلفات البناء والأتربة ونقلها إلى المرادم المعتمدة",
    "fields": [
      {
        "key": "wasteRemovalSubType",
        "label": "نوع المخلفات",
        "kind": "choice",
        "options": [
          "مخلفات بناء وتكسير",
          "أتربة وردم",
          "مخلفات تشطيب وكراتين",
          "أثاث وأغراض قديمة",
          "مخلفات زراعية وأشجار",
          "سكراب حديد وخردة",
          "تنظيف أرض فضاء"
        ],
        "required": true,
        "hint": "المخلفات الأساسية — تحدد السيارة والمردم المسموح"
      },
      {
        "key": "wasteLoadsCount",
        "label": "عدد النقلات التقريبي",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "النقلة حمولة قلاب أو دينا واحدة — مثال: 3"
      },
      {
        "key": "wasteVehicle",
        "label": "السيارة المناسبة",
        "kind": "choice",
        "options": [
          "دينا",
          "قلاب",
          "حاوية تُترك بالموقع",
          "حسب الكمية"
        ],
        "hint": "الحاوية تبقى في الموقع أيامًا وتُرفع ممتلئة"
      },
      {
        "key": "wasteGathered",
        "label": "حالة المخلفات",
        "kind": "choice",
        "options": [
          "مجمعة في مكان واحد",
          "في أكياس",
          "متفرقة تحتاج تجميعًا"
        ],
        "hint": "التجميع والتعبئة يضيفان عمالًا ووقتًا"
      },
      {
        "key": "wasteManualLoading",
        "label": "يحتاج تحميلًا يدويًا من داخل المبنى",
        "kind": "boolean",
        "hint": "حمل المخلفات من الأدوار أو الغرف إلى السيارة"
      }
    ],
    "trades": [
      "نقل مخلفات بناء",
      "هدم و إزالة"
    ],
    "scopes": [
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "accessRoad",
      "truckAccess",
      "parking",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "مخلفات",
      "أنقاض",
      "ردم",
      "قلاب",
      "حاوية",
      "حاويات",
      "سكراب",
      "تنظيف موقع"
    ]
  },
  "labourHire": {
    "key": "labourHire",
    "label": "توفير عمالة",
    "family": "professional",
    "hint": "عمال لأعمال يومية: تحميل وتنزيل ونظافة موقع ومساعدة الفنيين",
    "fields": [
      {
        "key": "labourHireSubType",
        "label": "نوع العمل المطلوب",
        "kind": "choice",
        "options": [
          "تحميل وتنزيل",
          "نظافة موقع",
          "مساعدة بنّاء أو فني",
          "حفر يدوي",
          "نقل مواد داخل الموقع",
          "تكسير يدوي",
          "أعمال زراعية"
        ],
        "required": true,
        "hint": "العمل الذي سيقوم به العمال — يحدد عددهم وأجرتهم"
      },
      {
        "key": "labourWorkersCount",
        "label": "عدد العمال المطلوب",
        "kind": "integer",
        "min": 1,
        "max": 1000,
        "hint": "كم عاملًا تحتاج في اليوم — مثال: 4"
      },
      {
        "key": "labourHoursPerDay",
        "label": "ساعات العمل في اليوم",
        "kind": "integer",
        "unit": "ساعة",
        "min": 1,
        "max": 16,
        "hint": "يوم العمل المعتاد 8 ساعات"
      },
      {
        "key": "labourTransportBy",
        "label": "نقل العمال إلى الموقع على",
        "kind": "choice",
        "options": [
          "المقاول",
          "صاحب العمل"
        ],
        "hint": "من يوصل العمال من سكنهم إلى الموقع ويعيدهم"
      },
      {
        "key": "labourToolsBy",
        "label": "العدة والأدوات على",
        "kind": "choice",
        "options": [
          "المقاول",
          "صاحب العمل"
        ],
        "hint": "مثل المجارف والعربات وأدوات التكسير"
      }
    ],
    "trades": [
      "عامل",
      "مصنعي",
      "مقاول عام"
    ],
    "scopes": [
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "floorLevel",
      "hasElevator",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "paymentPreference"
    ],
    "offered": true,
    "keywords": [
      "عمال",
      "عامل",
      "عمالة",
      "يومية",
      "تحميل"
    ]
  },
  "otherProfessional": {
    "key": "otherProfessional",
    "label": "خدمة هندسية أو توريد آخر",
    "family": "professional",
    "hint": "خدمة هندسية أو توريد أو تأجير لا تجده في القائمة",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true,
        "hint": "اكتب العمل باختصار — مثال: تركيب مصعد خارجي"
      }
    ],
    "trades": [
      "مقاول عام",
      "أخرى"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract",
      "supplyOnly",
      "designOnly",
      "supervision"
    ],
    "shared": null,
    "offered": true,
    "keywords": []
  },
  "roads": {
    "key": "roads",
    "label": "طرق وأسفلت وجسور",
    "family": "civil",
    "hint": "طرق وأسفلت ورصف وجسور وتقاطعات",
    "fields": [
      {
        "key": "roadsSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "طرق داخلية وأسفلت",
          "أرصفة وجزر وبردورات",
          "ساحات مواقف سيارات",
          "طرق ترابية وزراعية",
          "علامات وإشارات وحواجز",
          "عبّارات وجسور صغيرة",
          "أنفاق",
          "سكك حديد ومدارج"
        ],
        "required": true,
        "hint": "أعمال الطرق المطلوبة — تحدد المعدات والمواد"
      },
      {
        "key": "roadsLengthM",
        "label": "الطول التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 1,
        "max": 100000,
        "hint": "طول الطريق أو الرصيف أو السكة بالمتر — مثال: 1500. للساحات تكفي المساحة أدناه"
      }
    ],
    "trades": [
      "مقاول بنية تحتية",
      "أسفلت و رصف",
      "حفر و أساسات"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "طريق",
      "أسفلت",
      "سفلتة",
      "جسر"
    ]
  },
  "utilities": {
    "key": "utilities",
    "label": "شبكات مياه وصرف وكهرباء",
    "family": "civil",
    "hint": "شبكات مياه وصرف صحي وكهرباء وتصريف أمطار لمخطط أو موقع",
    "fields": [
      {
        "key": "utilitiesSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "شبكة مياه وخطوط رئيسية",
          "شبكة صرف صحي ومناهل",
          "تصريف أمطار وسيول",
          "شبكة كهرباء جهد منخفض ومتوسط",
          "غرفة أو محطة محولات",
          "إنارة طرق وساحات",
          "شبكة اتصالات وألياف ضوئية",
          "شبكة غاز"
        ],
        "required": true,
        "hint": "الشبكة المطلوب تنفيذها أو صيانتها"
      },
      {
        "key": "utilitiesLengthM",
        "label": "طول الشبكة التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 1,
        "max": 100000,
        "hint": "مجموع أطوال الخطوط أو الكابلات بالمتر — مثال: 800"
      },
      {
        "key": "utilitiesConnections",
        "label": "عدد التوصيلات أو المناهل",
        "kind": "integer",
        "min": 0,
        "max": 5000,
        "hint": "التوصيلات إلى المباني والمناهل وغرف التفتيش — مثال: 25"
      }
    ],
    "trades": [
      "مقاول بنية تحتية",
      "سباك",
      "كهربائي",
      "حفر و أساسات",
      "تمديد غاز"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "شبكة مياه",
      "صرف صحي",
      "تصريف أمطار",
      "كيابل"
    ]
  },
  "waterWorks": {
    "key": "waterWorks",
    "label": "آبار وخزانات وبيارات",
    "family": "civil",
    "hint": "حفر آبار، وبناء خزانات أرضية وعلوية، وبيارات",
    "fields": [
      {
        "key": "waterWorksSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "حفر بئر مياه",
          "تعميق أو تنظيف بئر",
          "ردم بئر",
          "مضخات ورفع مياه",
          "خزان مياه أرضي أو علوي",
          "بيارة صرف (خزان صرف)",
          "محطة تحلية أو معالجة مياه",
          "سد أو حاجز مياه صغير"
        ],
        "required": true,
        "hint": "البئر أو الخزان أو المنشأة المائية المطلوبة"
      },
      {
        "key": "waterWorksDepthM",
        "label": "العمق التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 1,
        "max": 1500,
        "hint": "عمق البئر أو البيارة بالمتر — مثال: 250 للبئر و3 للبيارة"
      },
      {
        "key": "waterWorksCapacityM3",
        "label": "السعة التقريبية",
        "kind": "decimal",
        "unit": "م³",
        "min": 1,
        "max": 100000,
        "hint": "سعة الخزان أو البيارة بالمتر المكعب — مثال: 20"
      }
    ],
    "trades": [
      "حفر آبار",
      "حفر و أساسات",
      "سباك",
      "عزل خزانات",
      "مقاول بنية تحتية"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "propertyStatus",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "بئر",
      "آبار",
      "خزان أرضي",
      "بيارة"
    ]
  },
  "marine": {
    "key": "marine",
    "label": "أعمال بحرية وساحلية",
    "family": "civil",
    "hint": "أرصفة وحواجز بحرية وأعمال ساحلية",
    "fields": [
      {
        "key": "marineSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "رصيف بحري ومرسى",
          "مرسى قوارب (مارينا)",
          "كاسر أمواج وجدار بحري",
          "تكريك وردم بحري",
          "مأخذ ومخرج مياه البحر",
          "أعمال تحت الماء (غوص)"
        ],
        "required": true,
        "hint": "المنشأة البحرية أو العمل الساحلي المطلوب"
      },
      {
        "key": "marineLengthM",
        "label": "الطول التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 1,
        "max": 20000,
        "hint": "طول الرصيف أو الجدار البحري أو كاسر الأمواج بالمتر — مثال: 150"
      },
      {
        "key": "marineWaterDepthM",
        "label": "عمق المياه في الموقع",
        "kind": "decimal",
        "unit": "م",
        "min": 0.5,
        "max": 50,
        "hint": "عمق الماء عند الموقع إن كان معروفاً — يحدد المعدات البحرية والغوص"
      }
    ],
    "trades": [
      "أعمال بحرية",
      "مقاول بنية تحتية",
      "مقاول عام",
      "لحام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "بحر",
      "رصيف بحري",
      "ساحل",
      "مرسى"
    ]
  },
  "industrialWorks": {
    "key": "industrialWorks",
    "label": "منشآت ومعدات صناعية",
    "family": "civil",
    "hint": "منشآت ومعدات المصانع وخطوط الإنتاج والخزانات الصناعية",
    "fields": [
      {
        "key": "industrialWorksSubType",
        "label": "نوع العمل",
        "kind": "choice",
        "options": [
          "تركيب خطوط إنتاج وماكينات",
          "خزانات تخزين (حديد أو خرسانة)",
          "خطوط أنابيب صناعية",
          "سيور ومناولة ورافعات",
          "أفران ومداخن صناعية",
          "معالجة انبعاثات ونفايات",
          "منشآت نفط وغاز وبتروكيماويات",
          "محطة توليد كهرباء"
        ],
        "required": true,
        "hint": "المنشأة أو المعدة الصناعية المطلوب تنفيذها"
      },
      {
        "key": "industrialRunningDuringWork",
        "label": "المنشأة تعمل أثناء التنفيذ",
        "kind": "boolean",
        "hint": "العمل في منشأة لا تتوقف يحتاج تصاريح سلامة وتنسيقاً ويطيل المدة"
      }
    ],
    "trades": [
      "تصنيع و توريد",
      "لحام",
      "ميكانيكي",
      "حدادة",
      "مقاول عام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ],
    "shared": [
      "propertyKind",
      "builtArea",
      "hasDrawings",
      "decisionMaker",
      "accessRoad",
      "truckAccess",
      "parking",
      "utilitiesOnSite",
      "siteStorage",
      "workingHours",
      "accessNotes",
      "startWindow",
      "durationExpectation",
      "hardDeadline",
      "siteVisitWelcome",
      "materialsBy",
      "materialGrade",
      "permitStatus",
      "debrisRemoval",
      "warrantyExpected",
      "paymentPreference",
      "contractorRequirements"
    ],
    "offered": true,
    "keywords": [
      "مصنع",
      "صناعي",
      "خط إنتاج"
    ]
  },
  "otherCivil": {
    "key": "otherCivil",
    "label": "أعمال مدنية أخرى",
    "family": "civil",
    "hint": "عمل مدني لا تجده في القائمة — اشرحه في الوصف",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true,
        "hint": "اكتب العمل باختصار — مثال: تركيب مصعد خارجي"
      }
    ],
    "trades": [
      "مقاول عام",
      "أخرى"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly",
      "maintenanceContract",
      "supplyOnly",
      "designOnly",
      "supervision"
    ],
    "shared": null,
    "offered": true,
    "keywords": []
  }
};

/**
 * Reads a stored scope, degrading to the one whose questions are the superset —
 * so an unrecognised value never hides answers that were actually given.
 */
export function projectScopeFrom(value: unknown): ProjectScope {
  const raw = typeof value === "string" ? value.trim() : "";
  return (PROJECT_SCOPES as string[]).includes(raw)
    ? (raw as ProjectScope)
    : "supplyAndInstall";
}

/** One type by its stored key, or null for a legacy request or a newer build. */
export function projectTypeSpec(key: unknown): ProjectTypeSpec | null {
  return typeof key === "string" ? PROJECT_TYPES[key] ?? null : null;
}

/** The types filed under one family, in catalogue order. */
export function typesInFamily(family: ProjectFamily): ProjectTypeSpec[] {
  return Object.values(PROJECT_TYPES).filter((t) => t.family === family);
}

/** The types the form offers in one family: `typesInFamily` without the retired ones. Mirrors `offeredTypesInFamily`. */
export function offeredTypesInFamily(family: ProjectFamily): ProjectTypeSpec[] {
  return typesInFamily(family).filter((t) => t.offered);
}

/** `block` cut to the questions `spec` asks of it, in the block's own order. Mirrors `sharedFieldsOf`. */
export function sharedFieldsOf(spec: ProjectTypeSpec, block: SpecField[]): SpecField[] {
  const keys = spec.shared;
  return keys === null ? block : block.filter((f) => keys.includes(f.key));
}

/** Which contract block applies. Mirrors `_contractFieldsFor` in the Dart. */
function contractFieldsFor(scope: ProjectScope): SpecField[] {
  switch (PROJECT_SCOPE_GROUP[scope]) {
    case "execution":
      return EXECUTION_FIELDS;
    case "supply":
      return SUPPLY_SCOPE_FIELDS;
    case "professional":
      return PROFESSIONAL_FIELDS;
  }
}

/** Every question this project must answer, grouped. Mirrors `sectionsFor`. */
export function sectionsFor(
  spec: ProjectTypeSpec,
  scope: ProjectScope,
): SpecSection[] {
  return [
    { title: "تفاصيل العمل", hint: "ما المطلوب تنفيذه بالضبط — هذه الإجابات هي ما يسعّر عليه المقاول",
      fields: [...spec.fields, ...sharedFieldsOf(spec, PROJECT_COMMON_FIELDS)] },
    { title: "الموقع والوصول", hint: "كيف يصل المقاول وعماله إلى مكان العمل، وما الذي ينتظرهم هناك",
      fields: sharedFieldsOf(spec, SITE_FIELDS) },
    { title: "التوقيت", hint: "متى تريد أن يبدأ العمل، وهل يرحَّب بزيارة قبل التسعير",
      fields: sharedFieldsOf(spec, TIMELINE_FIELDS) },
    { title: "التعاقد", hint: "ما الذي يشمله السعر وكيف يُدفع — يجعل العروض قابلة للمقارنة",
      fields: sharedFieldsOf(spec, contractFieldsFor(scope)).filter((f) => !answeredByTheScope(f, scope)) },
  ];
}

/** Whether `scope` already answers `field`. Mirrors `_answeredByTheScope`. */
function answeredByTheScope(field: SpecField, scope: ProjectScope): boolean {
  return field.key === "materialsBy" && SCOPES_NAMING_THE_SUPPLIER.includes(scope);
}

/**
 * Every question, flat — `sectionsFor` flattened, exactly as the Dart defines
 * it, so the two can never disagree about what a form asks.
 */
export function fieldsFor(
  spec: ProjectTypeSpec,
  scope: ProjectScope,
): SpecField[] {
  return sectionsFor(spec, scope).flatMap((s) => s.fields);
}
