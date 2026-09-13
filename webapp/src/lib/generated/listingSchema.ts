// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GENERATED — do not edit.
//
// Source:    mobile-app/lib/data/marketplace/listing_schema.dart
// Generator: backend/tools/generate_listing_schema.mjs
// Pinned by: src/lib/__tests__/listing.test.ts
//
// Edit the Dart catalogue and re-run the generator in the same session. The
// drift test re-reads the Dart off disk and fails if these two disagree.

export type SpecKind =
  | "integer"
  | "decimal"
  | "boolean"
  | "choice"
  | "multiChoice"
  | "text";

export interface SpecField {
  key: string;
  label: string;
  kind: SpecKind;
  options?: string[];
  unit?: string;
  min?: number;
  max?: number;
  required?: boolean;
}

/** materials | equipment | tools | spareParts — decides the question block. */
export type ListingFamily = "materials" | "equipment" | "tools" | "spareParts" | "other";

export type ListingOfferGroupKey = "sale" | "rent" | "wanted";

export interface ListingGroupInfo {
  key: string;
  label: string;
  family: ListingFamily;
}

export interface ListingOfferInfo {
  key: string;
  label: string;
  group: ListingOfferGroupKey;
  priceUnitLabel: string;
}

export interface ListingTypeSpec {
  key: string;
  label: string;
  group: string;
  fields: SpecField[];
  /** The units this type is actually sold in. */
  units: string[];
  offerTypes: string[];
}

export const MAX_LISTING_IMAGES = 10;
export const MIN_LISTING_IMAGES = 1;
export const LISTING_DURATION_DAYS = 90;
export const MAX_SPEC_ENTRIES = 60;

export const LISTING_FAMILY_LABEL: Record<string, string> =
  {
  "materials": "مواد بناء",
  "equipment": "معدات",
  "tools": "عدد وأدوات",
  "spareParts": "قطع غيار",
  "other": "أخرى"
};

export const OFFER_GROUP_LABEL: Record<string, string> =
  {
  "sale": "للبيع",
  "rent": "للإيجار",
  "wanted": "مطلوب"
};

export const LISTING_GROUPS: ListingGroupInfo[] =
  [
  {
    "key": "binders",
    "label": "الأسمنت والروابط",
    "family": "materials"
  },
  {
    "key": "metals",
    "label": "الحديد والمعادن",
    "family": "materials"
  },
  {
    "key": "masonry",
    "label": "الطوب والبلوك والخرسانة",
    "family": "materials"
  },
  {
    "key": "aggregates",
    "label": "الرمل والحصى والردم",
    "family": "materials"
  },
  {
    "key": "insulation",
    "label": "العزل والتكسية",
    "family": "materials"
  },
  {
    "key": "tiles",
    "label": "البلاط والسيراميك والرخام",
    "family": "materials"
  },
  {
    "key": "sanitary",
    "label": "الأدوات الصحية والسباكة",
    "family": "materials"
  },
  {
    "key": "electrical",
    "label": "الكهرباء والإنارة",
    "family": "materials"
  },
  {
    "key": "pipes",
    "label": "الأنابيب وشبكات المياه",
    "family": "materials"
  },
  {
    "key": "openings",
    "label": "الأبواب والنوافذ والزجاج",
    "family": "materials"
  },
  {
    "key": "finishes",
    "label": "الدهانات والتشطيبات",
    "family": "materials"
  },
  {
    "key": "wood",
    "label": "الأخشاب والألواح",
    "family": "materials"
  },
  {
    "key": "buildingSystems",
    "label": "أنظمة المباني",
    "family": "materials"
  },
  {
    "key": "heavyEquipment",
    "label": "المعدات الثقيلة",
    "family": "equipment"
  },
  {
    "key": "plantEquipment",
    "label": "معدات الإنتاج والرصف",
    "family": "equipment"
  },
  {
    "key": "liftingEquipment",
    "label": "الرافعات والمنصات",
    "family": "equipment"
  },
  {
    "key": "siteEquipment",
    "label": "معدات الموقع",
    "family": "equipment"
  },
  {
    "key": "transport",
    "label": "معدات النقل",
    "family": "equipment"
  },
  {
    "key": "shoring",
    "label": "السقالات والشدات",
    "family": "equipment"
  },
  {
    "key": "tools",
    "label": "العدد والأدوات",
    "family": "tools"
  },
  {
    "key": "safety",
    "label": "السلامة والحماية",
    "family": "tools"
  },
  {
    "key": "spareParts",
    "label": "قطع الغيار والملحقات",
    "family": "spareParts"
  },
  {
    "key": "miscMaterials",
    "label": "مواد أخرى",
    "family": "materials"
  },
  {
    "key": "miscEquipment",
    "label": "معدات أخرى",
    "family": "equipment"
  },
  {
    "key": "miscTools",
    "label": "عدد وأدوات أخرى",
    "family": "tools"
  },
  {
    "key": "miscSpareParts",
    "label": "قطع غيار أخرى",
    "family": "spareParts"
  },
  {
    "key": "miscGeneral",
    "label": "غير مصنّف",
    "family": "other"
  }
];

export const LISTING_OFFERS: ListingOfferInfo[] =
  [
  {
    "key": "sale",
    "label": "للبيع",
    "group": "sale",
    "priceUnitLabel": "ريال"
  },
  {
    "key": "clearance",
    "label": "تصفية",
    "group": "sale",
    "priceUnitLabel": "ريال"
  },
  {
    "key": "exchange",
    "label": "مبادلة",
    "group": "sale",
    "priceUnitLabel": "ريال"
  },
  {
    "key": "dailyRent",
    "label": "إيجار يومي",
    "group": "rent",
    "priceUnitLabel": "ريال / يوم"
  },
  {
    "key": "weeklyRent",
    "label": "إيجار أسبوعي",
    "group": "rent",
    "priceUnitLabel": "ريال / أسبوع"
  },
  {
    "key": "monthlyRent",
    "label": "إيجار شهري",
    "group": "rent",
    "priceUnitLabel": "ريال / شهر"
  },
  {
    "key": "withOperator",
    "label": "إيجار مع مشغّل",
    "group": "rent",
    "priceUnitLabel": "ريال / يوم"
  },
  {
    "key": "wantedBuy",
    "label": "مطلوب للشراء",
    "group": "wanted",
    "priceUnitLabel": "ريال"
  },
  {
    "key": "wantedRent",
    "label": "مطلوب للإيجار",
    "group": "wanted",
    "priceUnitLabel": "ريال"
  }
];

export const LISTING_UNITS: string[] =
  [
  "قطعة",
  "كيس",
  "طن",
  "كيلوجرام",
  "متر مكعب",
  "متر مربع",
  "متر طولي",
  "لوح",
  "لفة",
  "لتر",
  "جالون",
  "علبة",
  "كرتون",
  "طقم",
  "طبلية",
  "وجبة نقل",
  "ساعة",
  "يوم",
  "وحدة"
];

/** Asked of every listing, whatever it is and however it is offered. */
export const COMMON_FIELDS: SpecField[] =
  [
  {
    "key": "condition",
    "label": "الحالة",
    "kind": "choice",
    "options": [
      "جديد",
      "مستعمل - ممتاز",
      "مستعمل - جيد",
      "مستعمل - يحتاج صيانة",
      "مجدّد",
      "فائض مشروع",
      "سكراب"
    ],
    "required": true
  },
  {
    "key": "origin",
    "label": "بلد المنشأ",
    "kind": "text"
  },
  {
    "key": "sellerKind",
    "label": "صفة المعلن",
    "kind": "choice",
    "options": [
      "مصنع",
      "موزّع / وكيل",
      "تاجر تجزئة",
      "مقاول",
      "فرد",
      "أخرى"
    ],
    "required": true
  },
  {
    "key": "paymentTerms",
    "label": "طريقة السداد",
    "kind": "choice",
    "options": [
      "كاش عند التسليم",
      "تحويل مقدم",
      "دفعة ومتبقي",
      "آجل 30 يوم",
      "آجل 60 يوم",
      "حسب الاتفاق",
      "أخرى"
    ]
  }
];

/** Things counted in units — every family except equipment. */
export const UNIT_FIELDS: SpecField[] =
  [
  {
    "key": "piecesPerUnit",
    "label": "عدد القطع في الوحدة",
    "kind": "integer",
    "min": 1,
    "max": 100000
  },
  {
    "key": "packageWeight",
    "label": "وزن العبوة",
    "kind": "decimal",
    "unit": "كجم",
    "min": 0,
    "max": 5000
  }
];

/** Things described as machines — the equipment family only. */
export const MACHINE_FIELDS: SpecField[] =
  [
  {
    "key": "manufactureYear",
    "label": "سنة الصنع",
    "kind": "integer",
    "min": 1950,
    "max": 2100
  },
  {
    "key": "operatingHours",
    "label": "ساعات التشغيل",
    "kind": "integer",
    "unit": "ساعة",
    "min": 0,
    "max": 200000
  },
  {
    "key": "powerSource",
    "label": "مصدر الطاقة",
    "kind": "choice",
    "options": [
      "ديزل",
      "بنزين",
      "كهرباء",
      "هجين",
      "يدوي",
      "أخرى"
    ]
  },
  {
    "key": "serialNumber",
    "label": "الرقم التسلسلي (الشاصي)",
    "kind": "text"
  },
  {
    "key": "hercRegistered",
    "label": "مسجّلة في مركز تنظيم المعدات الثقيلة",
    "kind": "boolean"
  },
  {
    "key": "inspectionValidTo",
    "label": "صلاحية شهادة الفحص الدوري",
    "kind": "text"
  },
  {
    "key": "maintenanceStatus",
    "label": "حالة الصيانة",
    "kind": "choice",
    "options": [
      "صيانة دورية بالوكالة",
      "صيانة دورية بورشة",
      "تحتاج صيانة",
      "غير معروف",
      "أخرى"
    ]
  },
  {
    "key": "ownershipDoc",
    "label": "إثبات الملكية",
    "kind": "choice",
    "options": [
      "استمارة / رخصة سير",
      "فاتورة شراء",
      "بيان جمركي",
      "عقد",
      "لا يوجد",
      "أخرى"
    ]
  }
];

/** Asked when the listing offers something — never of a مطلوب post. */
export const SUPPLY_FIELDS: SpecField[] =
  [
  {
    "key": "availability",
    "label": "التوفر",
    "kind": "choice",
    "options": [
      "متوفر الآن",
      "متوفر حسب الطلب",
      "دفعة قادمة",
      "كمية محدودة",
      "أخرى"
    ],
    "required": true
  },
  {
    "key": "leadTimeDays",
    "label": "مدة التوريد",
    "kind": "integer",
    "unit": "يوم",
    "min": 0,
    "max": 365
  },
  {
    "key": "deliveryScope",
    "label": "نطاق التوصيل",
    "kind": "choice",
    "options": [
      "بدون توصيل",
      "داخل المدينة",
      "داخل المنطقة",
      "جميع مناطق المملكة"
    ],
    "required": true
  },
  {
    "key": "deliveryIncluded",
    "label": "السعر شامل التوصيل",
    "kind": "boolean"
  },
  {
    "key": "offloading",
    "label": "التنزيل والتفريغ",
    "kind": "choice",
    "options": [
      "على المشتري",
      "مشمول في السعر",
      "مقابل رسوم إضافية",
      "أخرى"
    ]
  },
  {
    "key": "warrantyMonths",
    "label": "مدة الضمان",
    "kind": "integer",
    "unit": "شهر",
    "min": 0,
    "max": 240
  },
  {
    "key": "vatIncluded",
    "label": "السعر شامل ضريبة القيمة المضافة",
    "kind": "boolean"
  },
  {
    "key": "hasInvoice",
    "label": "تُصدر فاتورة ضريبية",
    "kind": "boolean"
  }
];

export const RENT_FIELDS: SpecField[] =
  [
  {
    "key": "withOperator",
    "label": "التأجير مع مشغّل",
    "kind": "choice",
    "options": [
      "بدون مشغل",
      "مع مشغل",
      "الخياران متاحان",
      "أخرى"
    ],
    "required": true
  },
  {
    "key": "minRentalPeriod",
    "label": "أقل مدة إيجار",
    "kind": "choice",
    "options": [
      "ساعة",
      "نصف يوم",
      "يوم",
      "أسبوع",
      "شهر",
      "3 أشهر",
      "مدة المشروع",
      "أخرى"
    ],
    "required": true
  },
  {
    "key": "shiftHours",
    "label": "ساعات الوردية",
    "kind": "integer",
    "unit": "ساعة",
    "min": 1,
    "max": 24
  },
  {
    "key": "transportIncluded",
    "label": "النقل إلى الموقع مشمول",
    "kind": "boolean"
  },
  {
    "key": "fuelResponsibility",
    "label": "الوقود على",
    "kind": "choice",
    "options": [
      "المؤجر",
      "المستأجر",
      "مشمول في السعر",
      "أخرى"
    ]
  },
  {
    "key": "maintenanceResponsibility",
    "label": "الصيانة والأعطال على",
    "kind": "choice",
    "options": [
      "المؤجر",
      "المستأجر",
      "أخرى"
    ]
  },
  {
    "key": "insuranceCover",
    "label": "التأمين",
    "kind": "choice",
    "options": [
      "على المؤجر (مشمول)",
      "على المستأجر",
      "لا يوجد",
      "أخرى"
    ]
  },
  {
    "key": "rentDeposit",
    "label": "مبلغ التأمين (الضمان)",
    "kind": "decimal",
    "unit": "ريال",
    "min": 0,
    "max": 10000000
  }
];

export const WANTED_FIELDS: SpecField[] =
  [
  {
    "key": "requestScope",
    "label": "نطاق الطلب",
    "kind": "choice",
    "options": [
      "توريد فقط",
      "توريد وتركيب",
      "تأجير",
      "تأجير مع مشغل",
      "أخرى"
    ],
    "required": true
  },
  {
    "key": "neededByDate",
    "label": "مطلوب قبل تاريخ",
    "kind": "text"
  },
  {
    "key": "neededDuration",
    "label": "المدة المطلوبة",
    "kind": "text"
  },
  {
    "key": "deliveryToSite",
    "label": "مطلوب التوصيل للموقع",
    "kind": "boolean"
  }
];

export const LISTING_TYPES: ListingTypeSpec[] =
  [
  {
    "key": "cement",
    "label": "أسمنت",
    "group": "binders",
    "fields": [
      {
        "key": "cementType",
        "label": "نوع الأسمنت",
        "kind": "choice",
        "options": [
          "بورتلاندي عادي (OPC)",
          "مقاوم للأملاح (SRC)",
          "تشطيب",
          "أبيض",
          "مخلوط (بوزولاني)",
          "سريع التصلد",
          "أسمنت آبار",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "strengthClass",
        "label": "رتبة المقاومة",
        "kind": "choice",
        "options": [
          "32.5N",
          "32.5R",
          "42.5N",
          "42.5R",
          "52.5N",
          "أخرى"
        ]
      },
      {
        "key": "packaging",
        "label": "التعبئة",
        "kind": "choice",
        "options": [
          "كيس",
          "سائب (بلك)",
          "جامبو باج",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "palletCount",
        "label": "عدد الأكياس في الطبلية",
        "kind": "integer",
        "min": 1,
        "max": 500
      },
      {
        "key": "storageCondition",
        "label": "ظروف التخزين",
        "kind": "choice",
        "options": [
          "مستودع مغطى",
          "مظلل",
          "مكشوف",
          "أخرى"
        ]
      }
    ],
    "units": [
      "كيس",
      "طبلية",
      "طن",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "readyMixConcrete",
    "label": "خرسانة جاهزة",
    "group": "binders",
    "fields": [
      {
        "key": "concreteStrength",
        "label": "مقاومة الضغط (28 يوم)",
        "kind": "choice",
        "options": [
          "150 كجم/سم²",
          "200 كجم/سم²",
          "250 كجم/سم²",
          "300 كجم/سم²",
          "350 كجم/سم²",
          "400 كجم/سم²",
          "450 كجم/سم²",
          "500 كجم/سم²",
          "600 كجم/سم²",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "slumpCm",
        "label": "الهبوط (سلمب)",
        "kind": "decimal",
        "unit": "سم",
        "min": 0,
        "max": 30
      },
      {
        "key": "admixtures",
        "label": "الإضافات",
        "kind": "multiChoice",
        "options": [
          "ملدن",
          "ملدن فائق",
          "مؤخر شك",
          "معجل شك",
          "ألياف",
          "مقاوم للماء",
          "بدون",
          "أخرى"
        ]
      },
      {
        "key": "pumpIncluded",
        "label": "مضخة الخرسانة مشمولة",
        "kind": "boolean"
      },
      {
        "key": "minPourM3",
        "label": "أقل كمية للصبة",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 1000
      },
      {
        "key": "cubeTestIncluded",
        "label": "مكعبات اختبار مع الصبة",
        "kind": "boolean"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مكعب",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "wantedBuy"
    ]
  },
  {
    "key": "mortarPlaster",
    "label": "مونة ولياسة جاهزة",
    "group": "binders",
    "fields": [
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "palletCount",
        "label": "عدد الأكياس في الطبلية",
        "kind": "integer",
        "min": 1,
        "max": 500
      },
      {
        "key": "storageCondition",
        "label": "ظروف التخزين",
        "kind": "choice",
        "options": [
          "مستودع مغطى",
          "مظلل",
          "مكشوف",
          "أخرى"
        ]
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      }
    ],
    "units": [
      "كيس",
      "طبلية",
      "طن",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "gypsumPowder",
    "label": "جبس ومساحيق",
    "group": "binders",
    "fields": [
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "palletCount",
        "label": "عدد الأكياس في الطبلية",
        "kind": "integer",
        "min": 1,
        "max": 500
      },
      {
        "key": "storageCondition",
        "label": "ظروف التخزين",
        "kind": "choice",
        "options": [
          "مستودع مغطى",
          "مظلل",
          "مكشوف",
          "أخرى"
        ]
      }
    ],
    "units": [
      "كيس",
      "طبلية",
      "طن",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "sand",
    "label": "رمل",
    "group": "aggregates",
    "fields": [
      {
        "key": "aggregateKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "رمل أحمر",
          "رمل أبيض",
          "رمل لياسة",
          "رمل دوسري",
          "دفان",
          "بحص زيرو",
          "بحص 3/8",
          "بحص 3/4",
          "بيسكورس",
          "صبة مخلوط",
          "ركام مغسول",
          "طرطشة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "nominalSizeMm",
        "label": "المقاس الاسمي",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 500
      },
      {
        "key": "washed",
        "label": "مغسول",
        "kind": "boolean"
      },
      {
        "key": "sulfateTested",
        "label": "مفحوص أملاح / كبريتات",
        "kind": "boolean"
      },
      {
        "key": "sourceQuarry",
        "label": "المصدر / الكسارة",
        "kind": "text"
      },
      {
        "key": "truckLoadM3",
        "label": "حجم النقلة",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 200
      }
    ],
    "units": [
      "متر مكعب",
      "طن",
      "وجبة نقل",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "gravel",
    "label": "بحص وركام",
    "group": "aggregates",
    "fields": [
      {
        "key": "aggregateKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "رمل أحمر",
          "رمل أبيض",
          "رمل لياسة",
          "رمل دوسري",
          "دفان",
          "بحص زيرو",
          "بحص 3/8",
          "بحص 3/4",
          "بيسكورس",
          "صبة مخلوط",
          "ركام مغسول",
          "طرطشة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "nominalSizeMm",
        "label": "المقاس الاسمي",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 500
      },
      {
        "key": "washed",
        "label": "مغسول",
        "kind": "boolean"
      },
      {
        "key": "sulfateTested",
        "label": "مفحوص أملاح / كبريتات",
        "kind": "boolean"
      },
      {
        "key": "sourceQuarry",
        "label": "المصدر / الكسارة",
        "kind": "text"
      },
      {
        "key": "truckLoadM3",
        "label": "حجم النقلة",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 200
      }
    ],
    "units": [
      "متر مكعب",
      "طن",
      "وجبة نقل",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "fillSoil",
    "label": "دفان وردم",
    "group": "aggregates",
    "fields": [
      {
        "key": "aggregateKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "رمل أحمر",
          "رمل أبيض",
          "رمل لياسة",
          "رمل دوسري",
          "دفان",
          "بحص زيرو",
          "بحص 3/8",
          "بحص 3/4",
          "بيسكورس",
          "صبة مخلوط",
          "ركام مغسول",
          "طرطشة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "nominalSizeMm",
        "label": "المقاس الاسمي",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 500
      },
      {
        "key": "washed",
        "label": "مغسول",
        "kind": "boolean"
      },
      {
        "key": "sulfateTested",
        "label": "مفحوص أملاح / كبريتات",
        "kind": "boolean"
      },
      {
        "key": "sourceQuarry",
        "label": "المصدر / الكسارة",
        "kind": "text"
      },
      {
        "key": "truckLoadM3",
        "label": "حجم النقلة",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 200
      }
    ],
    "units": [
      "متر مكعب",
      "طن",
      "وجبة نقل",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "concreteBlock",
    "label": "بلوك خرساني",
    "group": "masonry",
    "fields": [
      {
        "key": "blockKind",
        "label": "نوع البلوك",
        "kind": "choice",
        "options": [
          "عادي",
          "مصمت",
          "عازل",
          "بركاني",
          "هوردي",
          "بخار (أوتوكليف)",
          "سوبركس",
          "ديكوري",
          "خرساني خفيف",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "blockSize",
        "label": "المقاس",
        "kind": "choice",
        "options": [
          "10 سم",
          "15 سم",
          "20 سم",
          "25 سم",
          "30 سم",
          "40 سم",
          "مقاس خاص",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "compressiveStrength",
        "label": "مقاومة الضغط",
        "kind": "decimal",
        "unit": "كجم/سم²",
        "min": 0,
        "max": 2000
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "solidHollow",
        "label": "مصمت / مفرغ",
        "kind": "choice",
        "options": [
          "مصمت",
          "مفرغ فتحتين",
          "مفرغ 3 فتحات",
          "هوردي",
          "أخرى"
        ]
      },
      {
        "key": "insulated",
        "label": "عازل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طبلية",
      "متر مربع",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "redBrick",
    "label": "طوب أحمر",
    "group": "masonry",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "compressiveStrength",
        "label": "مقاومة الضغط",
        "kind": "decimal",
        "unit": "كجم/سم²",
        "min": 0,
        "max": 2000
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "solidHollow",
        "label": "مصمت / مفرغ",
        "kind": "choice",
        "options": [
          "مصمت",
          "مفرغ فتحتين",
          "مفرغ 3 فتحات",
          "هوردي",
          "أخرى"
        ]
      },
      {
        "key": "insulated",
        "label": "عازل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طبلية",
      "متر مربع",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "precastConcrete",
    "label": "منتجات خرسانية سابقة الصب",
    "group": "masonry",
    "fields": [
      {
        "key": "precastKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "بردورات",
          "مناهل وغرف تفتيش",
          "بلاطات ودرج",
          "أعمدة وكمرات",
          "جدران سابقة الصب",
          "هوردي وبلوك أسقف",
          "مواسير خرسانية",
          "مصدات ومنشآت طرق",
          "خزانات وبيارات",
          "أخرى"
        ]
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "compressiveStrength",
        "label": "مقاومة الضغط",
        "kind": "decimal",
        "unit": "كجم/سم²",
        "min": 0,
        "max": 2000
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "solidHollow",
        "label": "مصمت / مفرغ",
        "kind": "choice",
        "options": [
          "مصمت",
          "مفرغ فتحتين",
          "مفرغ 3 فتحات",
          "هوردي",
          "أخرى"
        ]
      },
      {
        "key": "insulated",
        "label": "عازل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طبلية",
      "متر مربع",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "interlockPavers",
    "label": "انترلوك وبلاط رصف",
    "group": "masonry",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "compressiveStrength",
        "label": "مقاومة الضغط",
        "kind": "decimal",
        "unit": "كجم/سم²",
        "min": 0,
        "max": 2000
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "solidHollow",
        "label": "مصمت / مفرغ",
        "kind": "choice",
        "options": [
          "مصمت",
          "مفرغ فتحتين",
          "مفرغ 3 فتحات",
          "هوردي",
          "أخرى"
        ]
      },
      {
        "key": "insulated",
        "label": "عازل",
        "kind": "boolean"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "rebar",
    "label": "حديد تسليح",
    "group": "metals",
    "fields": [
      {
        "key": "rebarGrade",
        "label": "درجة الحديد",
        "kind": "choice",
        "options": [
          "Grade 40",
          "Grade 60 (ASTM A615)",
          "Grade 75",
          "B500B",
          "مقاوم للزلازل (Grade 60S)",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "rebarDiameter",
        "label": "القطر",
        "kind": "choice",
        "options": [
          "8 مم",
          "10 مم",
          "12 مم",
          "14 مم",
          "16 مم",
          "18 مم",
          "20 مم",
          "22 مم",
          "25 مم",
          "28 مم",
          "32 مم",
          "40 مم",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "rebarForm",
        "label": "الشكل",
        "kind": "choice",
        "options": [
          "أسياخ 12 م",
          "أسياخ 6 م",
          "لفة (كويل)",
          "مقصوص ومثني جاهز",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "cutAndBendService",
        "label": "خدمة القص والثني متاحة",
        "kind": "boolean"
      },
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "coating",
        "label": "المعالجة السطحية",
        "kind": "choice",
        "options": [
          "أسود",
          "مجلفن",
          "مدهون",
          "مطلي",
          "ستانلس",
          "أخرى"
        ]
      },
      {
        "key": "millCertificate",
        "label": "شهادة مصنع (Mill Cert)",
        "kind": "boolean"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "طن",
      "قطعة",
      "كيلوجرام",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "wireMesh",
    "label": "شبك حديد (حصيرة)",
    "group": "metals",
    "fields": [
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "coating",
        "label": "المعالجة السطحية",
        "kind": "choice",
        "options": [
          "أسود",
          "مجلفن",
          "مدهون",
          "مطلي",
          "ستانلس",
          "أخرى"
        ]
      },
      {
        "key": "millCertificate",
        "label": "شهادة مصنع (Mill Cert)",
        "kind": "boolean"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      }
    ],
    "units": [
      "قطعة",
      "طبلية",
      "متر مربع",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "steelSections",
    "label": "مقاطع ومسطحات حديد",
    "group": "metals",
    "fields": [
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "coating",
        "label": "المعالجة السطحية",
        "kind": "choice",
        "options": [
          "أسود",
          "مجلفن",
          "مدهون",
          "مطلي",
          "ستانلس",
          "أخرى"
        ]
      },
      {
        "key": "millCertificate",
        "label": "شهادة مصنع (Mill Cert)",
        "kind": "boolean"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "طن",
      "قطعة",
      "كيلوجرام",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "sandwichPanel",
    "label": "ساندوتش بانل",
    "group": "metals",
    "fields": [
      {
        "key": "coreMaterial",
        "label": "مادة القلب",
        "kind": "choice",
        "options": [
          "بولي يوريثين",
          "بوليسترين",
          "صوف صخري",
          "أخرى"
        ]
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "aluminiumProfile",
    "label": "ألمنيوم ومقاطع",
    "group": "metals",
    "fields": [
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "coating",
        "label": "المعالجة السطحية",
        "kind": "choice",
        "options": [
          "أسود",
          "مجلفن",
          "مدهون",
          "مطلي",
          "ستانلس",
          "أخرى"
        ]
      },
      {
        "key": "millCertificate",
        "label": "شهادة مصنع (Mill Cert)",
        "kind": "boolean"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "متر طولي",
      "قطعة",
      "لفة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "scrapMetal",
    "label": "سكراب وخردة معادن",
    "group": "metals",
    "fields": [
      {
        "key": "scrapKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "حديد خردة",
          "ألمنيوم",
          "نحاس",
          "ستانلس",
          "رصاص",
          "بطاريات",
          "كابلات",
          "مخلفات معدنية مختلطة",
          "أخرى"
        ]
      },
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      }
    ],
    "units": [
      "طن",
      "قطعة",
      "كيلوجرام",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "wantedBuy"
    ]
  },
  {
    "key": "waterproofing",
    "label": "عزل مائي",
    "group": "insulation",
    "fields": [
      {
        "key": "waterproofKind",
        "label": "نوع العزل",
        "kind": "choice",
        "options": [
          "رول أسفلتي (ممبرين)",
          "بيتومين سائل",
          "برايمر أسفلتي",
          "إسمنتي مرن",
          "بولي يوريثين",
          "أكريليك",
          "إيبوكسي",
          "بنتونايت",
          "ووتر ستوب",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "application",
        "label": "موضع الاستخدام",
        "kind": "multiChoice",
        "options": [
          "أسطح",
          "دورات مياه",
          "أساسات وقواعد",
          "خزانات مياه",
          "مسابح",
          "جدران استنادية",
          "مواقف سيارات",
          "أخرى"
        ]
      },
      {
        "key": "uvResistant",
        "label": "مقاوم للأشعة فوق البنفسجية",
        "kind": "boolean"
      },
      {
        "key": "baseType",
        "label": "الأساس",
        "kind": "choice",
        "options": [
          "مائي",
          "زيتي",
          "أكريليك",
          "إيبوكسي",
          "بولي يوريثين",
          "بيتوميني",
          "إسمنتي",
          "سيليكوني",
          "أخرى"
        ]
      },
      {
        "key": "packageVolumeL",
        "label": "حجم العبوة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 10000
      },
      {
        "key": "coveragePerUnit",
        "label": "التغطية للوحدة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "لتر",
      "علبة",
      "جالون",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "thermalInsulation",
    "label": "عزل حراري",
    "group": "insulation",
    "fields": [
      {
        "key": "insulationKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "بوليسترين (فوم)",
          "بولي يوريثين رش",
          "صوف صخري",
          "صوف زجاجي",
          "ألواح عاكسة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thermalConductivity",
        "label": "معامل التوصيل الحراري",
        "kind": "decimal",
        "unit": "و/م.ك",
        "min": 0,
        "max": 10
      },
      {
        "key": "density",
        "label": "الكثافة",
        "kind": "decimal",
        "unit": "كجم/م³",
        "min": 0,
        "max": 5000
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "tileAdhesiveGrout",
    "label": "غراء بلاط وترويبة",
    "group": "insulation",
    "fields": [
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "palletCount",
        "label": "عدد الأكياس في الطبلية",
        "kind": "integer",
        "min": 1,
        "max": 500
      },
      {
        "key": "storageCondition",
        "label": "ظروف التخزين",
        "kind": "choice",
        "options": [
          "مستودع مغطى",
          "مظلل",
          "مكشوف",
          "أخرى"
        ]
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      }
    ],
    "units": [
      "كيس",
      "طبلية",
      "طن",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "ceramicPorcelain",
    "label": "سيراميك وبورسلان",
    "group": "tiles",
    "fields": [
      {
        "key": "tileBody",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "سيراميك",
          "بورسلان",
          "بورسلان مزجج",
          "جرانيت صناعي",
          "موزاييك",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "peiRating",
        "label": "مقاومة الاحتكاك (PEI)",
        "kind": "choice",
        "options": [
          "PEI 1",
          "PEI 2",
          "PEI 3",
          "PEI 4",
          "PEI 5",
          "أخرى"
        ]
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "surfaceFinish",
        "label": "نوع السطح",
        "kind": "choice",
        "options": [
          "مطفي",
          "لامع",
          "مصنفر",
          "مشطوف",
          "خشن",
          "مضاد للانزلاق",
          "مصقول",
          "أخرى"
        ]
      },
      {
        "key": "areaPerBox",
        "label": "المساحة في الصندوق",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100
      },
      {
        "key": "application",
        "label": "الاستخدام",
        "kind": "multiChoice",
        "options": [
          "أرضيات داخلية",
          "جدران داخلية",
          "أرضيات خارجية",
          "واجهات",
          "مسابح",
          "درج",
          "مطابخ ودورات مياه",
          "أخرى"
        ]
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "marbleGranite",
    "label": "رخام وجرانيت",
    "group": "tiles",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "surfaceFinish",
        "label": "نوع السطح",
        "kind": "choice",
        "options": [
          "مطفي",
          "لامع",
          "مصنفر",
          "مشطوف",
          "خشن",
          "مضاد للانزلاق",
          "مصقول",
          "أخرى"
        ]
      },
      {
        "key": "areaPerBox",
        "label": "المساحة في الصندوق",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100
      },
      {
        "key": "application",
        "label": "الاستخدام",
        "kind": "multiChoice",
        "options": [
          "أرضيات داخلية",
          "جدران داخلية",
          "أرضيات خارجية",
          "واجهات",
          "مسابح",
          "درج",
          "مطابخ ودورات مياه",
          "أخرى"
        ]
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "cladding",
    "label": "كلادينج وواجهات",
    "group": "tiles",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "surfaceFinish",
        "label": "نوع السطح",
        "kind": "choice",
        "options": [
          "مطفي",
          "لامع",
          "مصنفر",
          "مشطوف",
          "خشن",
          "مضاد للانزلاق",
          "مصقول",
          "أخرى"
        ]
      },
      {
        "key": "areaPerBox",
        "label": "المساحة في الصندوق",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100
      },
      {
        "key": "application",
        "label": "الاستخدام",
        "kind": "multiChoice",
        "options": [
          "أرضيات داخلية",
          "جدران داخلية",
          "أرضيات خارجية",
          "واجهات",
          "مسابح",
          "درج",
          "مطابخ ودورات مياه",
          "أخرى"
        ]
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "timber",
    "label": "أخشاب",
    "group": "wood",
    "fields": [
      {
        "key": "timberKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "خشب أبيض",
          "زان",
          "موسكي",
          "بلايوود",
          "MDF",
          "HDF",
          "كونتر",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "طبلية",
      "متر مربع",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "gypsumBoard",
    "label": "جبس بورد وألواح",
    "group": "wood",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "moistureResistant",
        "label": "مقاوم للرطوبة",
        "kind": "boolean"
      },
      {
        "key": "fireRating",
        "label": "مقاومة الحريق",
        "kind": "choice",
        "options": [
          "غير مصنّف",
          "30 دقيقة",
          "60 دقيقة",
          "90 دقيقة",
          "120 دقيقة",
          "180 دقيقة",
          "240 دقيقة",
          "أخرى"
        ]
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "paint",
    "label": "دهانات",
    "group": "finishes",
    "fields": [
      {
        "key": "paintKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "دهان داخلي",
          "دهان خارجي",
          "أساس (برايمر)",
          "معجون",
          "دهان حديد",
          "دهان خشب",
          "إيبوكسي أرضيات",
          "عازل حراري عاكس",
          "دهان ديكوري",
          "ورنيش ولاكيه",
          "دهان خطوط ومواقف",
          "أخرى"
        ]
      },
      {
        "key": "baseType",
        "label": "الأساس",
        "kind": "choice",
        "options": [
          "مائي",
          "زيتي",
          "أكريليك",
          "إيبوكسي",
          "بولي يوريثين",
          "بيتوميني",
          "إسمنتي",
          "سيليكوني",
          "أخرى"
        ]
      },
      {
        "key": "packageVolumeL",
        "label": "حجم العبوة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 10000
      },
      {
        "key": "coveragePerUnit",
        "label": "التغطية للوحدة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "لتر",
      "علبة",
      "جالون",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "kitchenCabinet",
    "label": "مطابخ وخزائن",
    "group": "finishes",
    "fields": [
      {
        "key": "cabinetKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "مطبخ خشب",
          "مطبخ ألمنيوم",
          "مطبخ بولي لاك",
          "مطبخ أكريليك",
          "مطبخ ستانلس",
          "خزائن ملابس",
          "أسطح كوريان",
          "أسطح جرانيت",
          "وحدات حمام",
          "أخرى"
        ]
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "floorCovering",
    "label": "باركيه وفينيل وموكيت",
    "group": "finishes",
    "fields": [
      {
        "key": "floorCoverKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "باركيه HDF",
          "باركيه خشب طبيعي",
          "فينيل SPC",
          "فينيل LVT",
          "موكيت",
          "عشب صناعي",
          "أرضيات رياضية",
          "أرضيات مطاطية",
          "أخرى"
        ]
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "waterAbsorption",
        "label": "امتصاص الماء",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "surfaceFinish",
        "label": "نوع السطح",
        "kind": "choice",
        "options": [
          "مطفي",
          "لامع",
          "مصنفر",
          "مشطوف",
          "خشن",
          "مضاد للانزلاق",
          "مصقول",
          "أخرى"
        ]
      },
      {
        "key": "areaPerBox",
        "label": "المساحة في الصندوق",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100
      },
      {
        "key": "application",
        "label": "الاستخدام",
        "kind": "multiChoice",
        "options": [
          "أرضيات داخلية",
          "جدران داخلية",
          "أرضيات خارجية",
          "واجهات",
          "مسابح",
          "درج",
          "مطابخ ودورات مياه",
          "أخرى"
        ]
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "sanitaryWare",
    "label": "أدوات صحية",
    "group": "sanitary",
    "fields": [
      {
        "key": "sanitaryKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "كرسي إفرنجي",
          "كرسي عربي",
          "مغسلة",
          "بانيو",
          "قاعدة دش",
          "بيديه",
          "مبولة",
          "خزان طرد",
          "مقعد ومستلزمات",
          "طقم كامل",
          "أخرى"
        ]
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "mixersTaps",
    "label": "خلاطات وإكسسوارات",
    "group": "sanitary",
    "fields": [
      {
        "key": "mixerKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "خلاط مغسلة",
          "خلاط مطبخ",
          "خلاط بانيو",
          "خلاط دش",
          "دش مطري",
          "شطاف",
          "محبس زاوية",
          "صفايات وسيفون",
          "إكسسوارات حمام",
          "أخرى"
        ]
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "waterTank",
    "label": "خزانات مياه",
    "group": "sanitary",
    "fields": [
      {
        "key": "tankCapacityL",
        "label": "السعة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 1000000,
        "required": true
      },
      {
        "key": "tankMaterial",
        "label": "الخامة",
        "kind": "choice",
        "options": [
          "بولي إيثيلين",
          "فايبر جلاس",
          "حديد مجلفن",
          "ستانلس",
          "خرساني",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "waterPump",
    "label": "مضخات وغطاسات",
    "group": "sanitary",
    "fields": [
      {
        "key": "powerSource",
        "label": "مصدر الطاقة",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "كهرباء",
          "هجين",
          "يدوي",
          "أخرى"
        ]
      },
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "pipesFittings",
    "label": "مواسير ووصلات",
    "group": "pipes",
    "fields": [
      {
        "key": "pipeMaterial",
        "label": "الخامة",
        "kind": "choice",
        "options": [
          "UPVC",
          "PPR",
          "PEX",
          "HDPE",
          "حديد مجلفن",
          "حديد أسود",
          "نحاس",
          "دكتايل",
          "خرسانة",
          "فايبر جلاس",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "pressureRating",
        "label": "ضغط التشغيل",
        "kind": "choice",
        "options": [
          "PN6",
          "PN10",
          "PN12.5",
          "PN16",
          "PN20",
          "PN25",
          "أخرى"
        ]
      },
      {
        "key": "application",
        "label": "الاستخدام",
        "kind": "multiChoice",
        "options": [
          "مياه شرب",
          "مياه حارة",
          "صرف صحي",
          "ري",
          "شبكات حريق",
          "تمديدات كهرباء",
          "غاز",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "متر طولي",
      "قطعة",
      "لفة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "valves",
    "label": "محابس وصمامات",
    "group": "pipes",
    "fields": [
      {
        "key": "valveKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "محبس كروي (بول)",
          "محبس بوابة (جيت)",
          "محبس فراشة",
          "محبس عدم رجوع",
          "محبس تخفيض ضغط",
          "محبس عوامة",
          "محبس أمان",
          "محبس هواء",
          "عداد مياه",
          "أخرى"
        ]
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "cablesWires",
    "label": "كابلات وأسلاك",
    "group": "electrical",
    "fields": [
      {
        "key": "conductorSize",
        "label": "مقطع الموصل",
        "kind": "decimal",
        "unit": "مم²",
        "min": 0,
        "max": 2000,
        "required": true
      },
      {
        "key": "conductorMaterial",
        "label": "مادة الموصل",
        "kind": "choice",
        "options": [
          "نحاس",
          "ألمنيوم",
          "أخرى"
        ]
      },
      {
        "key": "coresCount",
        "label": "عدد العروق",
        "kind": "integer",
        "min": 1,
        "max": 100
      },
      {
        "key": "voltageRating",
        "label": "الجهد",
        "kind": "choice",
        "options": [
          "220 فولت",
          "380 فولت",
          "11 ك.ف",
          "33 ك.ف",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "متر طولي",
      "قطعة",
      "لفة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "distributionBoard",
    "label": "لوحات توزيع وقواطع",
    "group": "electrical",
    "fields": [
      {
        "key": "boardKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "لوحة توزيع منزلية",
          "لوحة توزيع رئيسية",
          "قاطع مصغّر (MCB)",
          "قاطع تسريب (RCD)",
          "قاطع مقولب (MCCB)",
          "قاطع هوائي (ACB)",
          "كونتاكتور",
          "محول كهربائي",
          "مثبت جهد",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "lighting",
    "label": "إنارة وكشافات",
    "group": "electrical",
    "fields": [
      {
        "key": "lightingKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "سبوت لايت",
          "بانل / نجف مسطح",
          "كشاف فيضي",
          "إنارة شوارع",
          "أعمدة إنارة",
          "شريط ليد",
          "نجف وثريات",
          "إنارة حدائق",
          "إنارة طوارئ",
          "إنارة صناعية (هاي باي)",
          "أخرى"
        ]
      },
      {
        "key": "powerWatt",
        "label": "القدرة",
        "kind": "decimal",
        "unit": "واط",
        "min": 0,
        "max": 100000
      },
      {
        "key": "ipRating",
        "label": "درجة الحماية",
        "kind": "choice",
        "options": [
          "IP20",
          "IP44",
          "IP54",
          "IP65",
          "IP66",
          "IP67",
          "أخرى"
        ]
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "airConditioner",
    "label": "مكيفات",
    "group": "electrical",
    "fields": [
      {
        "key": "acKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "سبليت",
          "شباك",
          "كاسيت",
          "دولابي",
          "مركزي",
          "صحراوي",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "capacityBtu",
        "label": "قدرة التبريد",
        "kind": "integer",
        "unit": "وحدة",
        "min": 0,
        "max": 500000
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "solarSystem",
    "label": "أنظمة طاقة شمسية",
    "group": "electrical",
    "fields": [
      {
        "key": "solarKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "ألواح شمسية",
          "إنفرتر",
          "بطاريات تخزين",
          "منظم شحن",
          "هياكل تثبيت",
          "نظام متكامل (أوف جريد)",
          "نظام متصل بالشبكة (أون جريد)",
          "سخان شمسي",
          "إنارة شمسية",
          "أخرى"
        ]
      },
      {
        "key": "powerSource",
        "label": "مصدر الطاقة",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "كهرباء",
          "هجين",
          "يدوي",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "generatorSet",
    "label": "مولدات كهرباء",
    "group": "electrical",
    "fields": [
      {
        "key": "powerKva",
        "label": "القدرة",
        "kind": "decimal",
        "unit": "ك.ف.أ",
        "min": 0,
        "max": 20000,
        "required": true
      },
      {
        "key": "powerSource",
        "label": "مصدر الطاقة",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "كهرباء",
          "هجين",
          "يدوي",
          "أخرى"
        ]
      },
      {
        "key": "soundProof",
        "label": "صامت (كاتم)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "doorWood",
    "label": "أبواب خشبية",
    "group": "openings",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "doorSteel",
    "label": "أبواب حديد وأمان",
    "group": "openings",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "window",
    "label": "نوافذ وشبابيك",
    "group": "openings",
    "fields": [
      {
        "key": "frameMaterial",
        "label": "الخامة",
        "kind": "choice",
        "options": [
          "ألمنيوم",
          "UPVC",
          "خشب",
          "حديد",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "glazing",
        "label": "الزجاج",
        "kind": "choice",
        "options": [
          "مفرد",
          "دبل جلاس",
          "سيكوريت",
          "لامينيت",
          "عاكس",
          "مقاوم للحريق",
          "أخرى"
        ]
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "glass",
    "label": "زجاج وألواح",
    "group": "openings",
    "fields": [
      {
        "key": "glassKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "زجاج عادي",
          "سيكوريت (مقسّى)",
          "دبل جلاس",
          "لامينيت",
          "عاكس",
          "مزخرف",
          "مرايا",
          "زجاج مقاوم للحريق",
          "بلوك زجاجي",
          "أخرى"
        ]
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "excavator",
    "label": "حفار / بوكلين",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "excavatorClass",
        "label": "فئة الحفار",
        "kind": "choice",
        "options": [
          "ميني (أقل من 6 طن)",
          "صغير (6-15 طن)",
          "متوسط (15-30 طن)",
          "كبير (30-50 طن)",
          "ثقيل (أكثر من 50 طن)",
          "ذراع طويل (Long Reach)",
          "هدم عالي (High Reach)",
          "عجل",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      },
      {
        "key": "digDepthM",
        "label": "عمق الحفر",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "hammerLine",
        "label": "خط هيدروليك للمطرقة",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "wheelLoader",
    "label": "شيول / لودر",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "backhoeLoader",
    "label": "حفار خلفي (جيسبي)",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "skidSteer",
    "label": "بوبكات",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "bulldozer",
    "label": "بلدوزر",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "grader",
    "label": "جريدر",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "roller",
    "label": "دكاك / رولر",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "crusherScreen",
    "label": "كسارات وغرابيل",
    "group": "plantEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "bucketCapacityM3",
        "label": "سعة البكت",
        "kind": "decimal",
        "unit": "م³",
        "min": 0,
        "max": 100
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "attachmentsIncluded",
        "label": "الملحقات المرفقة",
        "kind": "multiChoice",
        "options": [
          "بكت حفر",
          "بكت تسوية",
          "مطرقة هدم (بريكر)",
          "كسارة",
          "شوكة",
          "ريبر",
          "قاطع",
          "مثقاب أوجر",
          "لا يوجد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "withOperator",
      "sale",
      "wantedRent"
    ]
  },
  {
    "key": "batchPlant",
    "label": "محطة خلط خرسانة",
    "group": "plantEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "withOperator",
      "sale",
      "wantedRent"
    ]
  },
  {
    "key": "mobileCrane",
    "label": "كرين متنقل",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "towerCrane",
    "label": "تاور كرين",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "craneKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "أفقي الذراع (Hammerhead)",
          "مائل الذراع (Luffing)",
          "ذاتي التركيب",
          "داخلي التسلق",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "jibLengthM",
        "label": "طول الذراع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 120
      },
      {
        "key": "freeStandingHeightM",
        "label": "ارتفاع الوقوف الحر",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 300
      },
      {
        "key": "erectionIncluded",
        "label": "التركيب والفك مشمول",
        "kind": "boolean"
      },
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "withOperator",
      "sale",
      "wantedRent"
    ]
  },
  {
    "key": "forklift",
    "label": "رافعة شوكية",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "manLift",
    "label": "مان لفت (بوم لفت)",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "scissorLift",
    "label": "سيزر لفت",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "telehandler",
    "label": "تليهندر",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "hoistWinch",
    "label": "ونش رفع ومصاعد بناء",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      },
      {
        "key": "outriggers",
        "label": "أرجل استناد (جكات)",
        "kind": "boolean"
      },
      {
        "key": "loadChart",
        "label": "جدول أحمال متوفر",
        "kind": "boolean"
      },
      {
        "key": "indoorUse",
        "label": "صالحة للاستخدام الداخلي",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "dumpTruck",
    "label": "شاحنة قلاب",
    "group": "transport",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "mixerTruck",
    "label": "خلاطة خرسانة (ميكسر)",
    "group": "transport",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "concretePumpTruck",
    "label": "مضخة خرسانة",
    "group": "transport",
    "fields": [
      {
        "key": "pumpKind",
        "label": "نوع المضخة",
        "kind": "choice",
        "options": [
          "بوم (ذراع)",
          "ثابتة (لاين)",
          "مدمجة مع خلاطة",
          "مضخة أرضية",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "boomLengthM",
        "label": "طول الذراع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 80
      },
      {
        "key": "outputM3PerHour",
        "label": "معدل الضخ",
        "kind": "decimal",
        "unit": "م³/ساعة",
        "min": 0,
        "max": 300
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "waterTanker",
    "label": "وايت ماء / صهريج",
    "group": "transport",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "lowbedTrailer",
    "label": "لوبد وتريلا",
    "group": "transport",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "flatbedTruck",
    "label": "سطحة ونش",
    "group": "transport",
    "fields": [
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "airCompressor",
    "label": "كمبروسر هواء",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "concreteMixer",
    "label": "خلاطة خرسانة (موقع)",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "siteMixerKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "خلاطة كفة",
          "خلاطة طبلة",
          "خلاطة مونة ولياسة",
          "مضخة لياسة",
          "مضخة خرسانة أرضية",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "weldingMachine",
    "label": "ماكينة لحام",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "weldingMachineKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "ماكينة قوس كهربائي (آرك)",
          "MIG",
          "TIG",
          "لحام نقطي",
          "لحام أنابيب",
          "قطع بلازما",
          "قطع أكسي أسيتيلين",
          "ماكينة لحام بمولد",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "lightingTower",
    "label": "برج إنارة",
    "group": "siteEquipment",
    "fields": [],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "dewateringPump",
    "label": "طرمبة نزح مياه",
    "group": "siteEquipment",
    "fields": [],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "portableCabin",
    "label": "كرفانات ومكاتب موقع",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "cabinKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "مكتب موقع",
          "سكن عمال",
          "دورات مياه متنقلة",
          "مستودع متنقل",
          "حاوية مجهزة",
          "عيادة أو مطبخ ميداني",
          "برج حراسة",
          "أخرى"
        ]
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "surveyEquipment",
    "label": "أجهزة مساحة",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "surveyKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "محطة رصد متكاملة (توتال ستيشن)",
          "ميزان أوتوماتيكي",
          "ليزر خطوط",
          "ليزر دوّار",
          "جهاز GPS مساحي",
          "أجهزة فحص خرسانة",
          "كاميرا حرارية",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "scaffoldFrame",
    "label": "سقالات معدنية",
    "group": "shoring",
    "fields": [
      {
        "key": "systemType",
        "label": "النظام",
        "kind": "choice",
        "options": [
          "فريم",
          "كابلوك (Cuplock)",
          "رينجلوك",
          "أنبوب وكلبس",
          "ألمنيوم",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "maxHeightM",
        "label": "أقصى ارتفاع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "galvanized",
        "label": "مجلفنة",
        "kind": "boolean"
      },
      {
        "key": "installationIncluded",
        "label": "التركيب والفك مشمول",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "متر مربع",
      "طقم",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "steelFormwork",
    "label": "شدة معدنية",
    "group": "shoring",
    "fields": [
      {
        "key": "formworkKind",
        "label": "نوع الشدة",
        "kind": "choice",
        "options": [
          "شدة أسقف (طبالي)",
          "شدة أعمدة",
          "شدة جدران",
          "شدة قواعد",
          "شدة درج",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "installationIncluded",
        "label": "التركيب والفك مشمول",
        "kind": "boolean"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      }
    ],
    "units": [
      "قطعة",
      "متر مربع",
      "طقم",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "propJack",
    "label": "جاكات ودعامات",
    "group": "shoring",
    "fields": [
      {
        "key": "lengthM",
        "label": "الطول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 1000
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "powerTool",
    "label": "أدوات كهربائية",
    "group": "tools",
    "fields": [
      {
        "key": "powerToolKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "شنيور / دريل",
          "مفك كهربائي",
          "صاروخ قص وتجليخ",
          "منشار دائري",
          "منشار أركت",
          "راوتر",
          "مسدس مسامير",
          "خلاط دهان ومونة",
          "مكنسة ورشة",
          "هزاز خرسانة",
          "أخرى"
        ]
      },
      {
        "key": "powerSource",
        "label": "مصدر الطاقة",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "كهرباء",
          "هجين",
          "يدوي",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "dailyRent",
      "weeklyRent",
      "wantedBuy"
    ]
  },
  {
    "key": "demolitionHammer",
    "label": "هلتي ومطارق هدم",
    "group": "tools",
    "fields": [
      {
        "key": "hammerKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "دريل دقاق",
          "مطرقة هدم (شيبينج)",
          "مطرقة كبيرة (Breaker)",
          "هوائية",
          "هيدروليكية",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "powerSource",
        "label": "مصدر الطاقة",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "كهرباء",
          "هجين",
          "يدوي",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "dailyRent",
      "weeklyRent",
      "wantedBuy"
    ]
  },
  {
    "key": "handTool",
    "label": "عدد يدوية",
    "group": "tools",
    "fields": [
      {
        "key": "handToolKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "عدد قياس",
          "مفكات ومفاتيح",
          "كماشات وزرديات",
          "مطارق وأزاميل",
          "عدد بناء ولياسة",
          "عدد سباكة",
          "عدد كهرباء",
          "عدد نجارة",
          "عدد دهان",
          "صناديق وحقائب عدة",
          "سلالم ومناشير يدوية",
          "أخرى"
        ]
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "ladder",
    "label": "سلالم",
    "group": "tools",
    "fields": [
      {
        "key": "lengthM",
        "label": "الطول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 1000
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "ppe",
    "label": "مهمات وقاية شخصية",
    "group": "safety",
    "fields": [
      {
        "key": "ppeKind",
        "label": "النوع",
        "kind": "multiChoice",
        "options": [
          "خوذة",
          "نظارات",
          "قفازات",
          "أحذية سلامة",
          "سترة عاكسة",
          "كمامة",
          "واقي سمع",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "trafficSafety",
    "label": "حواجز وأقماع وتنظيم مرور",
    "group": "safety",
    "fields": [
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "dailyRent",
      "weeklyRent",
      "wantedBuy"
    ]
  },
  {
    "key": "fireExtinguisher",
    "label": "طفايات ومعدات إطفاء",
    "group": "safety",
    "fields": [
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "equipmentAttachment",
    "label": "ملحقات ومرفقات المعدات",
    "group": "spareParts",
    "fields": [
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "tyresWheels",
    "label": "إطارات وجنوط",
    "group": "spareParts",
    "fields": [
      {
        "key": "tyreSize",
        "label": "مقاس الإطار",
        "kind": "text",
        "required": true
      },
      {
        "key": "tyreKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "هوائي",
          "مصمت (Solid)",
          "شبه مصمت",
          "جنزير",
          "جنط فقط",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "treadRemaining",
        "label": "نسبة النقشة المتبقية",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "filtersOils",
    "label": "فلاتر وزيوت وشحوم",
    "group": "spareParts",
    "fields": [
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "engineParts",
    "label": "محركات وقطع محرك",
    "group": "spareParts",
    "fields": [
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "hydraulicParts",
    "label": "قطع هيدروليك",
    "group": "spareParts",
    "fields": [
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "undercarriage",
    "label": "جنازير ومجموعة سفلية",
    "group": "spareParts",
    "fields": [
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "constructionChemicals",
    "label": "كيماويات ومضافات الخرسانة",
    "group": "binders",
    "fields": [
      {
        "key": "chemicalKind",
        "label": "نوع المادة",
        "kind": "choice",
        "options": [
          "ملدن ومخفض ماء",
          "ملدن فائق",
          "مؤخر شك",
          "معجل شك",
          "مادة معالجة (كيورنج)",
          "رابط خرساني (بوندنج)",
          "جراوت غير منكمش",
          "إيبوكسي تثبيت ولصق",
          "مانع تسرب (سيلانت)",
          "مادة ترميم خرسانة",
          "مانع صدأ حديد",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "baseType",
        "label": "الأساس",
        "kind": "choice",
        "options": [
          "مائي",
          "زيتي",
          "أكريليك",
          "إيبوكسي",
          "بولي يوريثين",
          "بيتوميني",
          "إسمنتي",
          "سيليكوني",
          "أخرى"
        ]
      },
      {
        "key": "packageVolumeL",
        "label": "حجم العبوة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 10000
      },
      {
        "key": "coveragePerUnit",
        "label": "التغطية للوحدة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 100000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "batchDate",
        "label": "تاريخ الإنتاج أو التشغيلة",
        "kind": "text"
      },
      {
        "key": "shelfLifeMonths",
        "label": "مدة الصلاحية المتبقية",
        "kind": "integer",
        "unit": "شهر",
        "min": 0,
        "max": 240
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "لتر",
      "علبة",
      "جالون",
      "كيس",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "shadesCanopies",
    "label": "مظلات وسواتر",
    "group": "metals",
    "fields": [
      {
        "key": "shadeKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "مظلات سيارات",
          "مظلات مسابح",
          "مظلات مدارس",
          "سواتر خصوصية",
          "برجولات",
          "مظلات حدائق",
          "مظلات مساجد",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "shadeMaterial",
        "label": "الخامة",
        "kind": "choice",
        "options": [
          "قماش PVC",
          "بولي إيثيلين",
          "ساندوتش بانل",
          "حديد مجلفن",
          "خشب بلاستيكي (WPC)",
          "ألمنيوم",
          "أخرى"
        ]
      },
      {
        "key": "areaM2",
        "label": "المساحة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "steelStructure",
    "label": "هناجر ومنشآت معدنية",
    "group": "metals",
    "fields": [
      {
        "key": "structureKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "هنجر",
          "مستودع",
          "ورشة",
          "حظيرة",
          "مبنى معدني سابق التصنيع",
          "برج أو صاري",
          "مدرجات ومنصات",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "spanM",
        "label": "البحر (العرض)",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "eaveHeightM",
        "label": "ارتفاع الكتف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "areaM2",
        "label": "المساحة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "طن",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "asphaltMix",
    "label": "أسفلت وخلطات إسفلتية",
    "group": "aggregates",
    "fields": [
      {
        "key": "asphaltLayer",
        "label": "الطبقة",
        "kind": "choice",
        "options": [
          "طبقة أساس (بيس كورس)",
          "طبقة رابطة (بايندر)",
          "طبقة سطحية (ويرنق)",
          "خلطة باردة",
          "بريم كوت",
          "تاك كوت",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "bitumenGrade",
        "label": "درجة البيتومين",
        "kind": "choice",
        "options": [
          "60/70",
          "40/50",
          "80/100",
          "PG 64-16",
          "PG 70-10",
          "بيتومين معدّل بالمطاط",
          "أخرى"
        ]
      },
      {
        "key": "nominalSizeMm",
        "label": "المقاس الاسمي",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 500
      },
      {
        "key": "minLoadTon",
        "label": "أقل كمية للتوريد",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "طن",
      "متر مكعب",
      "وجبة نقل",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "acousticInsulation",
    "label": "عزل صوتي",
    "group": "insulation",
    "fields": [
      {
        "key": "acousticKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "ألواح صوف صخري",
          "ألواح صوف زجاجي",
          "إسفنج عازل للصوت",
          "ألواح خشبية مثقبة",
          "جبس بورد صوتي",
          "عازل مطاطي للأرضيات",
          "أبواب ونوافذ صوتية",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "nrcRating",
        "label": "معامل امتصاص الصوت (NRC)",
        "kind": "decimal",
        "min": 0,
        "max": 1
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "density",
        "label": "الكثافة",
        "kind": "decimal",
        "unit": "كجم/م³",
        "min": 0,
        "max": 5000
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "لفة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "fireproofing",
    "label": "مواد مقاومة الحريق",
    "group": "insulation",
    "fields": [
      {
        "key": "fireproofKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "دهان منتفخ (إنتوماسنت)",
          "رش إسمنتي",
          "ألواح حماية إنشائية",
          "مانع انتشار حريق (فاير ستوب)",
          "رغوة مقاومة للحريق",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "fireRating",
        "label": "مقاومة الحريق",
        "kind": "choice",
        "options": [
          "غير مصنّف",
          "30 دقيقة",
          "60 دقيقة",
          "90 دقيقة",
          "120 دقيقة",
          "180 دقيقة",
          "240 دقيقة",
          "أخرى"
        ]
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "saberCert",
        "label": "رقم شهادة المطابقة (سابر)",
        "kind": "text"
      }
    ],
    "units": [
      "لتر",
      "كيس",
      "متر مربع",
      "علبة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "waterHeater",
    "label": "سخانات مياه",
    "group": "sanitary",
    "fields": [
      {
        "key": "heaterKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "كهربائي",
          "فوري (تدفق)",
          "شمسي",
          "غاز",
          "مضخة حرارية",
          "مركزي",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "tankCapacityL",
        "label": "السعة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "powerWatt",
        "label": "القدرة",
        "kind": "decimal",
        "unit": "واط",
        "min": 0,
        "max": 100000
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "electricalConduit",
    "label": "مواسير وعلب كهرباء",
    "group": "electrical",
    "fields": [
      {
        "key": "conduitKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "مواسير PVC",
          "مواسير مرنة (فلكسبل)",
          "مواسير حديد (IMC / GRC)",
          "علب وصلات",
          "علب مفاتيح",
          "مجاري كابلات (تراي)",
          "دكت أرضي",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر طولي",
      "قطعة",
      "لفة",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "curtainWall",
    "label": "واجهات زجاجية (كيرتن وول)",
    "group": "openings",
    "fields": [
      {
        "key": "facadeSystem",
        "label": "النظام",
        "kind": "choice",
        "options": [
          "ستيك (Stick)",
          "يونيتايزد",
          "سبايدر",
          "شبه يونيتايزد",
          "ألمنيوم كومبوزيت",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "glazing",
        "label": "الزجاج",
        "kind": "choice",
        "options": [
          "مفرد",
          "دبل جلاس",
          "سيكوريت",
          "لامينيت",
          "عاكس",
          "مقاوم للحريق",
          "أخرى"
        ]
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "areaM2",
        "label": "المساحة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "automaticDoor",
    "label": "أبواب وبوابات أوتوماتيكية",
    "group": "openings",
    "fields": [
      {
        "key": "autoDoorKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "باب انزلاقي زجاجي",
          "باب دوّار",
          "بوابة انزلاقية",
          "بوابة مفصلية",
          "باب قطاعي (سكشنال)",
          "شتر رول أب",
          "حاجز مواقف (بوم)",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "motorBrand",
        "label": "ماركة الموتور",
        "kind": "text"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "متر مربع",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "suspendedCeiling",
    "label": "أسقف مستعارة",
    "group": "finishes",
    "fields": [
      {
        "key": "ceilingKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "ألواح جبس (تايل)",
          "صوف معدني",
          "ألمنيوم كليب إن",
          "شرائح ألمنيوم",
          "أسقف مثقبة",
          "خشب",
          "PVC",
          "ستريتش",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "gridIncluded",
        "label": "الشاسيه (الجريد) مشمول",
        "kind": "boolean"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "fireRating",
        "label": "مقاومة الحريق",
        "kind": "choice",
        "options": [
          "غير مصنّف",
          "30 دقيقة",
          "60 دقيقة",
          "90 دقيقة",
          "120 دقيقة",
          "180 دقيقة",
          "240 دقيقة",
          "أخرى"
        ]
      }
    ],
    "units": [
      "متر مربع",
      "كرتون",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "wallCovering",
    "label": "ورق جدران وديكورات",
    "group": "finishes",
    "fields": [
      {
        "key": "wallCoverKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "ورق جدران",
          "فوم لاصق",
          "ألواح WPC",
          "ألواح جدارية PVC",
          "حجر صناعي (ستون بوند)",
          "قماش جداري",
          "ديكورات جبسية",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "rollWidthCm",
        "label": "عرض اللفة",
        "kind": "decimal",
        "unit": "سم",
        "min": 0,
        "max": 500
      },
      {
        "key": "areaPerRoll",
        "label": "المساحة في اللفة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 500
      },
      {
        "key": "colour",
        "label": "اللون",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "لفة",
      "متر مربع",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "elevator",
    "label": "مصاعد وسلالم كهربائية",
    "group": "buildingSystems",
    "fields": [
      {
        "key": "elevatorKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "مصعد ركاب",
          "مصعد بضائع",
          "مصعد بانورامي",
          "مصعد طعام",
          "مصعد سيارات",
          "مصعد منزلي",
          "سلم كهربائي",
          "ممشى متحرك",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "personCapacity",
        "label": "عدد الأشخاص",
        "kind": "integer",
        "min": 1,
        "max": 100
      },
      {
        "key": "stopsCount",
        "label": "عدد الوقفات",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "speedMps",
        "label": "السرعة",
        "kind": "decimal",
        "unit": "م/ث",
        "min": 0,
        "max": 20
      },
      {
        "key": "driveSystem",
        "label": "نظام الحركة",
        "kind": "choice",
        "options": [
          "جر بتروس (Traction)",
          "هيدروليكي",
          "بدون غرفة ماكينة (MRL)",
          "أخرى"
        ]
      },
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "hvacDuct",
    "label": "دكت ومجاري هواء",
    "group": "buildingSystems",
    "fields": [
      {
        "key": "ductKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "دكت جلفنة",
          "دكت ألمنيوم",
          "دكت معزول مسبقاً",
          "دكت مرن",
          "مخارج وشبكات هواء",
          "دامبرات",
          "صناديق VAV",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "gaugeMm",
        "label": "سماكة الصاج",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 50
      },
      {
        "key": "ductInsulated",
        "label": "معزول",
        "kind": "boolean"
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "متر مربع",
      "متر طولي",
      "قطعة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "securitySystem",
    "label": "أنظمة مراقبة وأمن",
    "group": "buildingSystems",
    "fields": [
      {
        "key": "securityKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "كاميرات مراقبة",
          "أجهزة تسجيل (DVR / NVR)",
          "أنظمة دخول (أكسس كنترول)",
          "إنتركم",
          "بوابات تفتيش",
          "أجهزة بصمة وحضور",
          "أنظمة إنذار سرقة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "cameraResolution",
        "label": "الدقة",
        "kind": "choice",
        "options": [
          "2 ميجابكسل",
          "4 ميجابكسل",
          "5 ميجابكسل",
          "8 ميجابكسل (4K)",
          "أخرى"
        ]
      },
      {
        "key": "ipRating",
        "label": "درجة الحماية",
        "kind": "choice",
        "options": [
          "IP20",
          "IP44",
          "IP54",
          "IP65",
          "IP66",
          "IP67",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "fireSystem",
    "label": "أنظمة إنذار وإطفاء الحريق",
    "group": "buildingSystems",
    "fields": [
      {
        "key": "fireSystemKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "لوحة إنذار حريق",
          "كواشف دخان وحرارة",
          "أجراس وفلاشرات",
          "شبكة رشاشات (سبرنكلر)",
          "صناديق ولفات خراطيم",
          "مضخات حريق",
          "نظام غازي (FM200)",
          "نظام إطفاء مطابخ",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "approvalBody",
        "label": "جهة الاعتماد",
        "kind": "choice",
        "options": [
          "الدفاع المدني",
          "UL",
          "FM",
          "EN",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "pilingRig",
    "label": "حفارة أوتاد (بايل رج)",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "pilingKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "حفر دوراني (روتاري)",
          "دق (إمباكت)",
          "اهتزازي (فايبرو)",
          "ميكرو بايل",
          "جدران استنادية (دياف رام)",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "maxPileDiameterMm",
        "label": "أقصى قطر وتد",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "maxPileDepthM",
        "label": "أقصى عمق",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "withOperator",
      "sale",
      "wantedRent"
    ]
  },
  {
    "key": "asphaltPlant",
    "label": "محطة خلط أسفلت",
    "group": "plantEquipment",
    "fields": [
      {
        "key": "plantOutputTph",
        "label": "الإنتاجية",
        "kind": "decimal",
        "unit": "طن/ساعة",
        "min": 0,
        "max": 2000
      },
      {
        "key": "plantMobility",
        "label": "قابلية النقل",
        "kind": "choice",
        "options": [
          "ثابتة",
          "متنقلة",
          "شبه متنقلة",
          "أخرى"
        ]
      },
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "withOperator",
      "sale",
      "wantedRent"
    ]
  },
  {
    "key": "asphaltPaver",
    "label": "فرادة أسفلت وكاشطة",
    "group": "plantEquipment",
    "fields": [
      {
        "key": "paverKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "فرادة أسفلت",
          "كاشطة (ميلنج)",
          "فرادة خرسانة",
          "موزع بيتومين",
          "رشاشة تاك كوت",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "pavingWidthM",
        "label": "عرض الفرش",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 30
      },
      {
        "key": "enginePowerHp",
        "label": "قدرة المحرك",
        "kind": "decimal",
        "unit": "حصان",
        "min": 0,
        "max": 10000
      },
      {
        "key": "operatingWeightTon",
        "label": "وزن التشغيل",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 2000
      },
      {
        "key": "driveType",
        "label": "نوع الجر",
        "kind": "choice",
        "options": [
          "عجل",
          "جنزير",
          "ثابت",
          "مقطورة",
          "أخرى"
        ]
      },
      {
        "key": "cabinAc",
        "label": "كابينة مكيفة",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "gantryCrane",
    "label": "رافعة جسرية وأوناش ثابتة",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "gantryKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "كرين جسري (أوفرهيد)",
          "كرين بوابي (جانتري)",
          "نصف بوابي",
          "ذراع دوّار (جِب)",
          "ونش سلسلة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "spanM",
        "label": "البحر (العرض)",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      },
      {
        "key": "reachMeters",
        "label": "أقصى ارتفاع أو وصول",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "installationIncluded",
        "label": "السعر شامل التركيب",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "rebarMachine",
    "label": "مكائن قص وثني حديد",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "rebarMachineKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "قصافة حديد",
          "ثنّاية حديد",
          "قص وثني مدمج",
          "ماكينة كانات أوتوماتيكية",
          "ماكينة لحام شبك",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "maxBarDiameterMm",
        "label": "أقصى قطر سيخ",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 100
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "fuelTanker",
    "label": "صهريج وقود",
    "group": "transport",
    "fields": [
      {
        "key": "fuelKind",
        "label": "المحمول",
        "kind": "choice",
        "options": [
          "ديزل",
          "بنزين",
          "زيوت",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "hasPumpMeter",
        "label": "مزوّد بمضخة وعداد",
        "kind": "boolean"
      },
      {
        "key": "tankCapacityL",
        "label": "السعة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "vacuumTruck",
    "label": "وايت شفط ونظافة",
    "group": "transport",
    "fields": [
      {
        "key": "vacuumKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "شفط بيارات",
          "شفط ومياه (كومبو)",
          "تسليك بضغط الماء (جيتنق)",
          "شفط صناعي",
          "كاسحة شوارع",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "tankCapacityL",
        "label": "السعة",
        "kind": "decimal",
        "unit": "لتر",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "capacityTons",
        "label": "الحمولة",
        "kind": "decimal",
        "unit": "طن",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "يوم",
      "ساعة",
      "وحدة"
    ],
    "offerTypes": [
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "timberFormwork",
    "label": "شدة خشبية وطبالي",
    "group": "shoring",
    "fields": [
      {
        "key": "timberFormKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "طبالي جاهزة",
          "ألواح كونتر",
          "عوارض خشبية (H20)",
          "مربعات ولوايح",
          "شدة أسقف خشبية",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "reuseCycles",
        "label": "عدد مرات الاستخدام المتوقعة",
        "kind": "integer",
        "min": 0,
        "max": 500
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "متر مربع",
      "طبلية",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "trenchShoring",
    "label": "تدعيم حفريات",
    "group": "shoring",
    "fields": [
      {
        "key": "shoringKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "صناديق تدعيم (تريش بوكس)",
          "ألواح شيت بايل",
          "دعامات هيدروليكية",
          "أنظمة كتف (سولدير بايل)",
          "شدة جدران حفر",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "maxDepthM",
        "label": "أقصى عمق",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "dimensions",
        "label": "المقاس",
        "kind": "text"
      }
    ],
    "units": [
      "قطعة",
      "متر مربع",
      "متر طولي",
      "وحدة"
    ],
    "offerTypes": [
      "monthlyRent",
      "weeklyRent",
      "sale",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "weldingConsumables",
    "label": "مستهلكات لحام وغازات",
    "group": "tools",
    "fields": [
      {
        "key": "weldConsumableKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "إلكترود (بواري)",
          "سلك لحام MIG",
          "سلك لحام TIG",
          "فلكس",
          "أسطوانة أكسجين",
          "أسطوانة أسيتيلين",
          "أسطوانة أرجون",
          "أسطوانة ثاني أكسيد الكربون",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "cylinderFilled",
        "label": "الأسطوانة معبأة",
        "kind": "boolean"
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "gradeText",
        "label": "الدرجة أو الرتبة",
        "kind": "text"
      }
    ],
    "units": [
      "كيلوجرام",
      "قطعة",
      "كرتون",
      "علبة",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "abrasivesBits",
    "label": "أقراص قص وتجليخ ولقم",
    "group": "tools",
    "fields": [
      {
        "key": "abrasiveKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "قرص قص حديد",
          "قرص قص رخام وبلاط",
          "قرص تجليخ",
          "قرص ألماس",
          "لقمة خرسانة (شنيور)",
          "لقمة حديد وخشب",
          "ريش منشار",
          "ورق صنفرة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "fitsMachine",
        "label": "تناسب ماكينة",
        "kind": "text"
      },
      {
        "key": "diameterMm",
        "label": "القطر",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      },
      {
        "key": "thicknessMm",
        "label": "السماكة",
        "kind": "decimal",
        "unit": "مم",
        "min": 0,
        "max": 5000
      }
    ],
    "units": [
      "قطعة",
      "علبة",
      "كرتون",
      "طقم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "wantedBuy"
    ]
  },
  {
    "key": "fallProtection",
    "label": "معدات العمل على ارتفاع",
    "group": "safety",
    "fields": [
      {
        "key": "fallProtectionKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "حزام أمان كامل",
          "حبل صدمة (لانيارد)",
          "خط حياة أفقي",
          "خط حياة رأسي",
          "نقاط تثبيت",
          "شبك حماية",
          "حواجز حافة",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "safetyStandard",
        "label": "المواصفة",
        "kind": "choice",
        "options": [
          "EN 361",
          "EN 354",
          "ANSI Z359",
          "OSHA",
          "أخرى"
        ]
      },
      {
        "key": "sasoCertified",
        "label": "مطابق للمواصفة السعودية (SASO)",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "dailyRent",
      "weeklyRent",
      "wantedBuy"
    ]
  },
  {
    "key": "electricalParts",
    "label": "بطاريات وكهرباء المعدات",
    "group": "spareParts",
    "fields": [
      {
        "key": "elecPartKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "بطارية",
          "دينمو (ألترنيتر)",
          "مارش (سلف)",
          "كمبيوتر (ECU)",
          "حساسات",
          "ضفيرة أسلاك",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "transmissionParts",
    "label": "قطع نقل الحركة والفرامل",
    "group": "spareParts",
    "fields": [
      {
        "key": "drivePartKind",
        "label": "النوع",
        "kind": "choice",
        "options": [
          "جيربوكس",
          "دفرنس",
          "عكس (كلتش)",
          "كردان",
          "محاور (أكسل)",
          "فرامل",
          "أخرى"
        ],
        "required": true
      },
      {
        "key": "partNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "fitsBrand",
        "label": "تناسب ماركة",
        "kind": "text"
      },
      {
        "key": "fitsModel",
        "label": "تناسب موديل",
        "kind": "text"
      },
      {
        "key": "partGrade",
        "label": "نوع القطعة",
        "kind": "choice",
        "options": [
          "أصلية (وكالة)",
          "تجارية",
          "مستعملة",
          "مجدّدة",
          "أخرى"
        ]
      },
      {
        "key": "testedWorking",
        "label": "مفحوصة وتعمل",
        "kind": "boolean"
      }
    ],
    "units": [
      "قطعة",
      "طقم",
      "كرتون",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "wantedBuy"
    ]
  },
  {
    "key": "otherBinders",
    "label": "أخرى",
    "group": "binders",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMetals",
    "label": "أخرى",
    "group": "metals",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMasonry",
    "label": "أخرى",
    "group": "masonry",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherAggregates",
    "label": "أخرى",
    "group": "aggregates",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherInsulation",
    "label": "أخرى",
    "group": "insulation",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherTiles",
    "label": "أخرى",
    "group": "tiles",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherSanitary",
    "label": "أخرى",
    "group": "sanitary",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherElectrical",
    "label": "أخرى",
    "group": "electrical",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherPipes",
    "label": "أخرى",
    "group": "pipes",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherOpenings",
    "label": "أخرى",
    "group": "openings",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherFinishes",
    "label": "أخرى",
    "group": "finishes",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherWood",
    "label": "أخرى",
    "group": "wood",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherHeavyEquipment",
    "label": "أخرى",
    "group": "heavyEquipment",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherLiftingEquipment",
    "label": "أخرى",
    "group": "liftingEquipment",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherSiteEquipment",
    "label": "أخرى",
    "group": "siteEquipment",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherTransport",
    "label": "أخرى",
    "group": "transport",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherShoring",
    "label": "أخرى",
    "group": "shoring",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherTools",
    "label": "أخرى",
    "group": "tools",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherSafety",
    "label": "أخرى",
    "group": "safety",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherSpareParts",
    "label": "أخرى",
    "group": "spareParts",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMiscMaterials",
    "label": "أخرى",
    "group": "miscMaterials",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMiscEquipment",
    "label": "أخرى",
    "group": "miscEquipment",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMiscTools",
    "label": "أخرى",
    "group": "miscTools",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMiscSpareParts",
    "label": "أخرى",
    "group": "miscSpareParts",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherBuildingSystems",
    "label": "أخرى",
    "group": "buildingSystems",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherPlantEquipment",
    "label": "أخرى",
    "group": "plantEquipment",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  },
  {
    "key": "otherMiscGeneral",
    "label": "أخرى",
    "group": "miscGeneral",
    "fields": [
      {
        "key": "otherKind",
        "label": "حدد الصنف",
        "kind": "text",
        "required": true
      }
    ],
    "units": [
      "قطعة",
      "كيس",
      "طن",
      "كيلوجرام",
      "متر مكعب",
      "متر مربع",
      "متر طولي",
      "لوح",
      "لفة",
      "لتر",
      "جالون",
      "علبة",
      "كرتون",
      "طقم",
      "طبلية",
      "وجبة نقل",
      "ساعة",
      "يوم",
      "وحدة"
    ],
    "offerTypes": [
      "sale",
      "clearance",
      "exchange",
      "dailyRent",
      "weeklyRent",
      "monthlyRent",
      "withOperator",
      "wantedBuy",
      "wantedRent"
    ]
  }
];

export const LISTING_REJECT_REASONS: string[] =
  [
  "الصور غير واضحة أو لا تخص المعروض",
  "الوصف ناقص أو لا يطابق الصنف",
  "السعر غير منطقي أو غير مذكور",
  "الصنف مكرر ومنشور مسبقاً",
  "الصنف خارج نطاق مواد ومعدات البناء",
  "بيانات التواصل غير صحيحة",
  "الكمية أو الوحدة غير واضحة",
  "مخالفة للأنظمة أو يتطلب ترخيصاً غير مرفق"
];

// ------------------------------------------------------------------ lookup

export function typeSpec(key: string | undefined | null):
    ListingTypeSpec | undefined {
  if (!key) return undefined;
  return LISTING_TYPES.find((t) => t.key === key);
}

export function offerInfo(key: string | undefined | null):
    ListingOfferInfo | undefined {
  if (!key) return undefined;
  return LISTING_OFFERS.find((o) => o.key === key);
}

export function groupInfo(key: string | undefined | null):
    ListingGroupInfo | undefined {
  if (!key) return undefined;
  return LISTING_GROUPS.find((g) => g.key === key);
}

export function typesInGroup(group: string): ListingTypeSpec[] {
  return LISTING_TYPES.filter((t) => t.group === group);
}

export function groupsInFamily(family: ListingFamily): ListingGroupInfo[] {
  return LISTING_GROUPS.filter((g) => g.family === family);
}

/**
 * Every question this type, under this offer, must answer.
 *
 * Mirrors `fieldsFor` in the Dart catalogue exactly, and composes on two axes
 * rather than one: the family decides whether the thing is counted in units or
 * described as a machine, and the offer group decides whether it is being
 * supplied, hired, or asked for.
 */
export function fieldsFor(
  spec: ListingTypeSpec,
  offerKey: string,
): SpecField[] {
  const family = groupInfo(spec.group)?.family ?? "materials";
  const group = offerInfo(offerKey)?.group ?? "sale";
  return [
    ...spec.fields,
    ...COMMON_FIELDS,
    ...(family === "equipment" ? MACHINE_FIELDS : UNIT_FIELDS),
    ...(group !== "wanted" ? SUPPLY_FIELDS : []),
    ...(group === "rent" ? RENT_FIELDS : []),
    ...(group === "wanted" ? WANTED_FIELDS : []),
  ];
}
