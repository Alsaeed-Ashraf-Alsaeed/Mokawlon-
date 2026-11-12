// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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
import type { SpecField } from "@/lib/generated/propertySchema";

export type { SpecField };

export type ProjectFamily = "build" | "improve" | "service" | "civil";
export type ProjectScope = "supplyAndInstall" | "labourOnly" | "maintenanceContract" | "supplyOnly" | "designOnly" | "supervision";
export type ProjectScopeGroup = "execution" | "supply" | "professional";

export interface ProjectTypeSpec {
  key: string;
  label: string;
  family: ProjectFamily;
  fields: SpecField[];
  /** Seeds the trade picker; the key `onAskedServiceCreated` fans out on. */
  trades: string[];
  scopes: ProjectScope[];
}

export interface SpecSection {
  title: string;
  fields: SpecField[];
}

/** KEEP IN SYNC with `firestore.rules` — it can size this map, never read it. */
export const MAX_PROJECT_SPEC_ENTRIES = 50;

export const PROJECT_FAMILIES: ProjectFamily[] = [
  "build",
  "improve",
  "service",
  "civil"
];

export const PROJECT_FAMILY_LABEL: Record<ProjectFamily, string> = {
  "build": "بناء وإنشاء",
  "improve": "تشطيب وتطوير",
  "service": "خدمات وصيانة",
  "civil": "بنية تحتية وأعمال مدنية"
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
    "required": true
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
    "required": true
  },
  {
    "key": "builtArea",
    "label": "المساحة المشمولة بالعمل",
    "kind": "decimal",
    "unit": "م²",
    "min": 0,
    "max": 100000
  },
  {
    "key": "floors",
    "label": "عدد الأدوار المشمولة",
    "kind": "integer",
    "min": 0,
    "max": 60
  },
  {
    "key": "hasDrawings",
    "label": "المخططات",
    "kind": "choice",
    "options": [
      "مخططات معتمدة جاهزة",
      "مخططات مبدئية",
      "لا توجد مخططات"
    ]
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
    ]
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
    "required": true
  },
  {
    "key": "truckAccess",
    "label": "يمكن دخول شاحنة أو مضخة",
    "kind": "boolean"
  },
  {
    "key": "parking",
    "label": "موقف قريب للمعدات",
    "kind": "choice",
    "options": [
      "متوفر",
      "محدود",
      "غير متوفر"
    ]
  },
  {
    "key": "floorLevel",
    "label": "الدور",
    "kind": "integer",
    "min": 0,
    "max": 60
  },
  {
    "key": "hasElevator",
    "label": "يوجد مصعد",
    "kind": "boolean"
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
    ]
  },
  {
    "key": "siteStorage",
    "label": "يوجد مكان لتخزين المواد",
    "kind": "boolean"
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
    ]
  },
  {
    "key": "accessNotes",
    "label": "ملاحظات على الوصول",
    "kind": "text"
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
    "required": true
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
    ]
  },
  {
    "key": "hardDeadline",
    "label": "موعد نهائي ملزم (إن وجد)",
    "kind": "text"
  },
  {
    "key": "siteVisitWelcome",
    "label": "أرحّب بزيارة الموقع قبل التسعير",
    "kind": "boolean"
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
    "required": true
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
    ]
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
    ]
  },
  {
    "key": "debrisRemoval",
    "label": "إزالة المخلفات على المقاول",
    "kind": "boolean"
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
    ]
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
    ]
  },
  {
    "key": "invoiceRequired",
    "label": "مطلوب فاتورة ضريبية",
    "kind": "boolean"
  },
  {
    "key": "contractorRequirements",
    "label": "متطلبات المقاول",
    "kind": "multiChoice",
    "options": [
      "سجل تجاري",
      "شهادة زكاة",
      "تأمينات اجتماعية",
      "شهادة سعودة",
      "تأمين ضد الأخطار",
      "لا يوجد"
    ]
  }
];

export const SUPPLY_SCOPE_FIELDS: SpecField[] = [
  {
    "key": "deliveryToSite",
    "label": "مطلوب التوصيل للموقع",
    "kind": "boolean",
    "required": true
  },
  {
    "key": "offloadingBy",
    "label": "التنزيل والتفريغ على",
    "kind": "choice",
    "options": [
      "المورّد",
      "المالك"
    ]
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
    "required": true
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
    "required": true
  },
  {
    "key": "authorityApproval",
    "label": "مطلوب اعتماد من الأمانة أو البلدية",
    "kind": "boolean"
  },
  {
    "key": "visitsPerMonth",
    "label": "عدد الزيارات الشهرية المطلوبة",
    "kind": "integer",
    "min": 0,
    "max": 60
  }
];

export const PROJECT_TYPES: Record<string, ProjectTypeSpec> = {
  "structure": {
    "key": "structure",
    "label": "بناء عظم",
    "family": "build",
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
        ]
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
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
        ]
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean"
      },
      {
        "key": "soilReportAvailable",
        "label": "يوجد تقرير فحص تربة",
        "kind": "boolean"
      },
      {
        "key": "slabsCount",
        "label": "عدد الأسقف",
        "kind": "integer",
        "min": 0,
        "max": 60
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
        ]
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
    ]
  },
  "turnkey": {
    "key": "turnkey",
    "label": "مبنى تسليم مفتاح",
    "family": "build",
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
        ]
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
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
        ]
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean"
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
        ]
      },
      {
        "key": "unitsCount",
        "label": "عدد الوحدات",
        "kind": "integer",
        "min": 0,
        "max": 500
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
        ]
      }
    ],
    "trades": [
      "تسليم مفتاح",
      "مقاول عام"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ]
  },
  "extension": {
    "key": "extension",
    "label": "توسعة أو ملحق أو دور إضافي",
    "family": "build",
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
        ]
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
        ]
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
        "required": true
      },
      {
        "key": "existingStructureChecked",
        "label": "تم فحص قدرة المبنى القائم على التحميل",
        "kind": "boolean"
      },
      {
        "key": "basement",
        "label": "يوجد قبو",
        "kind": "boolean"
      }
    ],
    "trades": [
      "مقاول عام",
      "بناء"
    ],
    "scopes": [
      "supplyAndInstall",
      "labourOnly"
    ]
  },
  "sitework": {
    "key": "sitework",
    "label": "حفر وأساسات وأعمال موقع",
    "family": "build",
    "fields": [
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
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
        "required": true
      },
      {
        "key": "excavationDepthM",
        "label": "عمق الحفر التقريبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "soilReportAvailable",
        "label": "يوجد تقرير فحص تربة",
        "kind": "boolean"
      },
      {
        "key": "rockExpected",
        "label": "يتوقع وجود صخور",
        "kind": "boolean"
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
    ]
  },
  "steelStructure": {
    "key": "steelStructure",
    "label": "هناجر ومظلات وسواتر",
    "family": "build",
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
        ]
      },
      {
        "key": "spanM",
        "label": "البحر (المسافة بين الأعمدة)",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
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
        "required": true
      },
      {
        "key": "foundationsIncluded",
        "label": "الأساسات ضمن العمل",
        "kind": "boolean"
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
    ]
  },
  "externalWorks": {
    "key": "externalWorks",
    "label": "أسوار وأعمال خارجية",
    "family": "build",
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
        "required": true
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
    ]
  },
  "sportsFacilities": {
    "key": "sportsFacilities",
    "label": "ملاعب ومنشآت رياضية",
    "family": "build",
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
        "required": true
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
    ]
  },
  "agriWorks": {
    "key": "agriWorks",
    "label": "مشاريع زراعية وحيوانية",
    "family": "build",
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
        "required": true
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
    ]
  },
  "otherBuild": {
    "key": "otherBuild",
    "label": "أعمال بناء أخرى",
    "family": "build",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true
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
    ]
  },
  "finishing": {
    "key": "finishing",
    "label": "تشطيب داخلي",
    "family": "improve",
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
        ]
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
        ]
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100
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
        "required": true
      },
      {
        "key": "currentState",
        "label": "الحالة الحالية",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب قديم",
          "مشطب جزئياً"
        ]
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
    ]
  },
  "renovation": {
    "key": "renovation",
    "label": "ترميم وتجديد",
    "family": "improve",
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
        ]
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100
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
        "required": true
      },
      {
        "key": "buildingAge",
        "label": "عمر المبنى",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "structuralReport",
        "label": "يوجد تقرير فني سابق",
        "kind": "boolean"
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
    ]
  },
  "bathroom": {
    "key": "bathroom",
    "label": "تجديد حمامات",
    "family": "improve",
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
        ]
      },
      {
        "key": "bathroomCount",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 1,
        "max": 100,
        "required": true
      },
      {
        "key": "stripToSlab",
        "label": "تكسير حتى الميدة",
        "kind": "boolean"
      },
      {
        "key": "replumb",
        "label": "تغيير السباكة بالكامل",
        "kind": "boolean"
      },
      {
        "key": "waterproofingRequired",
        "label": "مطلوب عزل مائي",
        "kind": "boolean"
      },
      {
        "key": "fixturesBy",
        "label": "الأطقم والخلاطات على",
        "kind": "choice",
        "options": [
          "المقاول",
          "المالك"
        ]
      },
      {
        "key": "showerType",
        "label": "نوع الحمام",
        "kind": "choice",
        "options": [
          "دش",
          "بانيو",
          "الاثنان"
        ]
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
    ]
  },
  "kitchenCloset": {
    "key": "kitchenCloset",
    "label": "مطابخ وخزائن",
    "family": "improve",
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
        ]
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
        "required": true
      },
      {
        "key": "runLengthM",
        "label": "الطول الإجمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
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
        ]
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
        ]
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
        ]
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
    ]
  },
  "facade": {
    "key": "facade",
    "label": "واجهات وكلادينج",
    "family": "improve",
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
        ]
      },
      {
        "key": "facadeAreaM2",
        "label": "مساحة الواجهة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000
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
        "required": true
      },
      {
        "key": "heightM",
        "label": "الارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "scaffoldNeeded",
        "label": "يحتاج سقالات",
        "kind": "boolean"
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
    ]
  },
  "landscape": {
    "key": "landscape",
    "label": "تنسيق حدائق ومسابح",
    "family": "improve",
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
        ]
      },
      {
        "key": "gardenAreaM2",
        "label": "مساحة الحديقة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000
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
        "required": true
      },
      {
        "key": "poolSize",
        "label": "مقاس المسبح (إن وجد)",
        "kind": "text"
      },
      {
        "key": "soilPrepNeeded",
        "label": "يحتاج تجهيز تربة",
        "kind": "boolean"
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
    ]
  },
  "waterproofing": {
    "key": "waterproofing",
    "label": "عزل مائي وحراري وأسطح",
    "family": "improve",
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
        "required": true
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
    ]
  },
  "openings": {
    "key": "openings",
    "label": "أبواب ونوافذ وزجاج",
    "family": "improve",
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
        "required": true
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
    ]
  },
  "otherImprove": {
    "key": "otherImprove",
    "label": "تشطيب أو تطوير آخر",
    "family": "improve",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true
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
    ]
  },
  "systems": {
    "key": "systems",
    "label": "أنظمة وتمديدات",
    "family": "service",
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
        "required": true
      },
      {
        "key": "pointsCount",
        "label": "عدد النقاط أو الوحدات",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "loadKw",
        "label": "الحمل التقريبي",
        "kind": "decimal",
        "unit": "كيلوواط",
        "min": 0,
        "max": 10000
      },
      {
        "key": "existingSystem",
        "label": "يوجد نظام قائم يحتاج ربط",
        "kind": "boolean"
      },
      {
        "key": "amcWanted",
        "label": "مطلوب عقد صيانة بعد التركيب",
        "kind": "boolean"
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
    ]
  },
  "maintenance": {
    "key": "maintenance",
    "label": "صيانة وإصلاح",
    "family": "service",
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
        "required": true
      },
      {
        "key": "faultUrgency",
        "label": "مدى الاستعجال",
        "kind": "choice",
        "options": [
          "طارئ - يوقف الاستخدام",
          "مزعج لكن يمكن الانتظار",
          "صيانة وقائية"
        ]
      },
      {
        "key": "previouslyAttempted",
        "label": "سبق محاولة إصلاحه",
        "kind": "boolean"
      },
      {
        "key": "unitsAffected",
        "label": "عدد الوحدات المتأثرة",
        "kind": "integer",
        "min": 0,
        "max": 1000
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
    ]
  },
  "moving": {
    "key": "moving",
    "label": "نقل عفش",
    "family": "service",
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
        ]
      },
      {
        "key": "fromCity",
        "label": "النقل من",
        "kind": "text"
      },
      {
        "key": "toCity",
        "label": "النقل إلى",
        "kind": "text"
      },
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "required": true
      },
      {
        "key": "elevatorAtDestination",
        "label": "يوجد مصعد في الوجهة",
        "kind": "boolean"
      },
      {
        "key": "applianceDisassembly",
        "label": "مطلوب فك وتركيب الأجهزة",
        "kind": "boolean"
      },
      {
        "key": "needPacking",
        "label": "مطلوب تغليف",
        "kind": "boolean"
      },
      {
        "key": "needStorage",
        "label": "مطلوب تخزين مؤقت",
        "kind": "boolean"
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
        ]
      }
    ],
    "trades": [
      "نقل عفش"
    ],
    "scopes": [
      "labourOnly"
    ]
  },
  "designSupervision": {
    "key": "designSupervision",
    "label": "تصميم وإشراف هندسي",
    "family": "service",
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
        ]
      },
      {
        "key": "landArea",
        "label": "مساحة الأرض",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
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
        "required": true
      },
      {
        "key": "buildingType",
        "label": "نوع المبنى المطلوب تصميمه",
        "kind": "text"
      }
    ],
    "trades": [
      "مكاتب هندسية",
      "إشراف هندسي",
      "تصميم",
      "أعمال مساحة"
    ],
    "scopes": [
      "designOnly",
      "supervision"
    ]
  },
  "materialsSupply": {
    "key": "materialsSupply",
    "label": "توريد مواد بناء",
    "family": "service",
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
        "required": true
      }
    ],
    "trades": [
      "مورد مواد بناء",
      "توريد خرسانة جاهزة",
      "تصنيع و توريد"
    ],
    "scopes": [
      "supplyOnly"
    ]
  },
  "equipmentRental": {
    "key": "equipmentRental",
    "label": "تأجير معدات مع سائق",
    "family": "service",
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
        "required": true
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
    ]
  },
  "cleaningPest": {
    "key": "cleaningPest",
    "label": "نظافة ومكافحة حشرات",
    "family": "service",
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
        "required": true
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
    ]
  },
  "otherService": {
    "key": "otherService",
    "label": "خدمة أو صيانة أخرى",
    "family": "service",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true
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
    ]
  },
  "roads": {
    "key": "roads",
    "label": "طرق وأسفلت وجسور",
    "family": "civil",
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
        "required": true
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
    ]
  },
  "utilities": {
    "key": "utilities",
    "label": "شبكات مياه وصرف وكهرباء",
    "family": "civil",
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
        "required": true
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
    ]
  },
  "waterWorks": {
    "key": "waterWorks",
    "label": "آبار وخزانات وبيارات",
    "family": "civil",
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
        "required": true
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
    ]
  },
  "marine": {
    "key": "marine",
    "label": "أعمال بحرية وساحلية",
    "family": "civil",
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
        "required": true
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
    ]
  },
  "industrialWorks": {
    "key": "industrialWorks",
    "label": "منشآت ومعدات صناعية",
    "family": "civil",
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
        "required": true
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
    ]
  },
  "otherCivil": {
    "key": "otherCivil",
    "label": "أعمال مدنية أخرى",
    "family": "civil",
    "fields": [
      {
        "key": "projectTypeOther",
        "label": "نوع المشروع",
        "kind": "text",
        "required": true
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
    ]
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
    { title: "تفاصيل العمل", fields: [...spec.fields, ...PROJECT_COMMON_FIELDS] },
    { title: "الموقع والوصول", fields: SITE_FIELDS },
    { title: "التوقيت", fields: TIMELINE_FIELDS },
    { title: "التعاقد", fields: contractFieldsFor(scope) },
  ];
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
