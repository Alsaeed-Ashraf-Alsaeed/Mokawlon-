/**
 * The property catalogue, GENERATED from the Flutter source.
 *
 *   node backend/tools/generate_property_schema.mjs
 *
 * Source of truth: mobile-app/lib/data/properties/property_schema.dart.
 * Do not hand-edit — the drift test in src/lib/__tests__/property.test.ts
 * compares this file against the Dart and fails when the two disagree.
 * Keys and option strings are append-only: documents store them verbatim.
 */

export type SpecKind =
  | "integer" | "decimal" | "boolean" | "choice" | "multiChoice" | "text";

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

export interface PropertyTypeSpec {
  key: string;
  label: string;
  group: string;
  fields: SpecField[];
  offerTypes: string[];
}

export interface OfferTypeInfo {
  key: string;
  label: string;
  group: "sale" | "rent" | "wanted" | "other";
  priceUnitLabel: string;
  extraLicenceLabel?: string;
}

export const MAX_PROPERTY_IMAGES = 10;
export const MIN_PROPERTY_IMAGES = 3;
export const PROPERTY_DURATION_DAYS = 60;
export const MAX_SPEC_ENTRIES = 40;

export const PROPERTY_GROUPS: { key: string; label: string }[] =
  [
  {
    "key": "residential",
    "label": "سكني"
  },
  {
    "key": "leisure",
    "label": "ترفيهي وموسمي"
  },
  {
    "key": "commercial",
    "label": "تجاري"
  },
  {
    "key": "industrial",
    "label": "صناعي ولوجستي"
  },
  {
    "key": "land",
    "label": "أراضٍ"
  },
  {
    "key": "space",
    "label": "مواقف ومساحات"
  },
  {
    "key": "underConstruction",
    "label": "قيد الإنشاء"
  }
];

export const OFFER_GROUP_LABEL: Record<string, string> =
  {
  "sale": "للبيع",
  "rent": "للإيجار",
  "wanted": "مطلوب",
  "other": "أخرى"
};

export const OFFER_TYPES: OfferTypeInfo[] =
  [
  {
    "key": "sale",
    "label": "للبيع",
    "group": "sale",
    "priceUnitLabel": "ريال"
  },
  {
    "key": "offPlanSale",
    "label": "بيع على الخارطة",
    "group": "sale",
    "priceUnitLabel": "ريال",
    "extraLicenceLabel": "رقم ترخيص البيع على الخارطة (وافي)"
  },
  {
    "key": "auction",
    "label": "مزاد",
    "group": "sale",
    "priceUnitLabel": "ريال"
  },
  {
    "key": "yearlyRent",
    "label": "إيجار سنوي",
    "group": "rent",
    "priceUnitLabel": "ريال / سنويًا"
  },
  {
    "key": "monthlyRent",
    "label": "إيجار شهري",
    "group": "rent",
    "priceUnitLabel": "ريال / شهريًا"
  },
  {
    "key": "dailyRent",
    "label": "إيجار يومي",
    "group": "rent",
    "priceUnitLabel": "ريال / يوميًا",
    "extraLicenceLabel": "رقم ترخيص مرفق الضيافة السياحي (وزارة السياحة)"
  },
  {
    "key": "investment",
    "label": "للاستثمار",
    "group": "rent",
    "priceUnitLabel": "ريال / سنويًا"
  },
  {
    "key": "keyMoney",
    "label": "تقبيل (خلو)",
    "group": "rent",
    "priceUnitLabel": "ريال (تقبيل)"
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
  },
  {
    "key": "partnership",
    "label": "مشاركة / شراكة",
    "group": "other",
    "priceUnitLabel": "ريال"
  }
];

export const COMMON_FIELDS: SpecField[] =
  [];

export const RENT_FIELDS: SpecField[] =
  [
  {
    "key": "paymentSchedule",
    "label": "دفعات الإيجار",
    "kind": "choice",
    "options": [
      "سنوية",
      "نصف سنوية",
      "ربع سنوية",
      "شهرية",
      "يومية"
    ]
  },
  {
    "key": "deposit",
    "label": "مبلغ التأمين",
    "kind": "decimal",
    "unit": "ريال",
    "min": 0,
    "max": 100000000
  },
  {
    "key": "billsIncluded",
    "label": "الإيجار شامل الفواتير",
    "kind": "boolean"
  },
  {
    "key": "availableFrom",
    "label": "متاح من تاريخ",
    "kind": "text"
  },
  {
    "key": "minimumTermMonths",
    "label": "أقل مدة إيجار",
    "kind": "integer",
    "unit": "شهر",
    "min": 0,
    "max": 600
  }
];

export const BUILT_FIELDS: SpecField[] =
  [];

export const PROPERTY_TYPES: PropertyTypeSpec[] =
  [
  {
    "key": "apartment",
    "label": "شقة",
    "group": "residential",
    "fields": [
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchenInstalled",
        "label": "المطبخ راكب",
        "kind": "boolean"
      },
      {
        "key": "floorNumber",
        "label": "الدور",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "required": true
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "balcony",
        "label": "شرفة / بلكونة",
        "kind": "boolean"
      },
      {
        "key": "maidRoom",
        "label": "غرفة خادمة",
        "kind": "boolean"
      },
      {
        "key": "roofRights",
        "label": "سطح خاص",
        "kind": "boolean"
      },
      {
        "key": "separateMeter",
        "label": "عداد كهرباء مستقل",
        "kind": "boolean"
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "floor",
    "label": "دور",
    "group": "residential",
    "fields": [
      {
        "key": "floorNumber",
        "label": "الدور",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "required": true
      },
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchenInstalled",
        "label": "المطبخ راكب",
        "kind": "boolean"
      },
      {
        "key": "privateEntrance",
        "label": "مدخل خاص",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "maidRoom",
        "label": "غرفة خادمة",
        "kind": "boolean"
      },
      {
        "key": "driverRoom",
        "label": "غرفة سائق",
        "kind": "boolean"
      },
      {
        "key": "roofRights",
        "label": "سطح خاص",
        "kind": "boolean"
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "separateMeter",
        "label": "عداد كهرباء مستقل",
        "kind": "boolean"
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "villa",
    "label": "فيلا",
    "group": "residential",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "annexesCount",
        "label": "عدد الملاحق",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "maidRoom",
        "label": "غرفة خادمة",
        "kind": "boolean"
      },
      {
        "key": "driverRoom",
        "label": "غرفة سائق",
        "kind": "boolean"
      },
      {
        "key": "pool",
        "label": "مسبح",
        "kind": "boolean"
      },
      {
        "key": "heatedPool",
        "label": "مسبح مدفأ",
        "kind": "boolean"
      },
      {
        "key": "garden",
        "label": "حديقة / حوش",
        "kind": "boolean"
      },
      {
        "key": "basement",
        "label": "قبو",
        "kind": "boolean"
      },
      {
        "key": "internalStairs",
        "label": "درج داخلي",
        "kind": "boolean"
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "buildingPermit",
        "label": "رقم رخصة البناء",
        "kind": "text"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "duplex",
    "label": "دوبلكس",
    "group": "residential",
    "fields": [
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "annexesCount",
        "label": "عدد الملاحق",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "maidRoom",
        "label": "غرفة خادمة",
        "kind": "boolean"
      },
      {
        "key": "driverRoom",
        "label": "غرفة سائق",
        "kind": "boolean"
      },
      {
        "key": "pool",
        "label": "مسبح",
        "kind": "boolean"
      },
      {
        "key": "heatedPool",
        "label": "مسبح مدفأ",
        "kind": "boolean"
      },
      {
        "key": "garden",
        "label": "حديقة / حوش",
        "kind": "boolean"
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "buildingPermit",
        "label": "رقم رخصة البناء",
        "kind": "text"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "townhouse",
    "label": "تاون هاوس",
    "group": "residential",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "annexesCount",
        "label": "عدد الملاحق",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "maidRoom",
        "label": "غرفة خادمة",
        "kind": "boolean"
      },
      {
        "key": "driverRoom",
        "label": "غرفة سائق",
        "kind": "boolean"
      },
      {
        "key": "garden",
        "label": "حديقة / حوش",
        "kind": "boolean"
      },
      {
        "key": "internalStairs",
        "label": "درج داخلي",
        "kind": "boolean"
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "buildingPermit",
        "label": "رقم رخصة البناء",
        "kind": "text"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "traditionalHouse",
    "label": "بيت شعبي",
    "group": "residential",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "garden",
        "label": "حوش",
        "kind": "boolean"
      },
      {
        "key": "annexesCount",
        "label": "عدد الملاحق",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "palace",
    "label": "قصر",
    "group": "residential",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "livingRooms",
        "label": "عدد الصالات",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "annexesCount",
        "label": "عدد الملاحق",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "maidRoom",
        "label": "غرفة خادمة",
        "kind": "boolean"
      },
      {
        "key": "driverRoom",
        "label": "غرفة سائق",
        "kind": "boolean"
      },
      {
        "key": "pool",
        "label": "مسبح",
        "kind": "boolean"
      },
      {
        "key": "heatedPool",
        "label": "مسبح مدفأ",
        "kind": "boolean"
      },
      {
        "key": "garden",
        "label": "حديقة / حوش",
        "kind": "boolean"
      },
      {
        "key": "basement",
        "label": "قبو",
        "kind": "boolean"
      },
      {
        "key": "internalStairs",
        "label": "درج داخلي",
        "kind": "boolean"
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "buildingPermit",
        "label": "رقم رخصة البناء",
        "kind": "text"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "residentialBuilding",
    "label": "عمارة سكنية",
    "group": "residential",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200,
        "required": true
      },
      {
        "key": "apartmentsCount",
        "label": "عدد الشقق",
        "kind": "integer",
        "min": 0,
        "max": 5000,
        "required": true
      },
      {
        "key": "shopsCount",
        "label": "عدد المحلات",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "elevatorsCount",
        "label": "عدد المصاعد",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "separateMeter",
        "label": "عدادات كهرباء مستقلة للشقق",
        "kind": "boolean"
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      },
      {
        "key": "occupancyRate",
        "label": "نسبة الإشغال",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "annex",
    "label": "ملحق / روف",
    "group": "residential",
    "fields": [
      {
        "key": "rooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "kitchenInstalled",
        "label": "المطبخ راكب",
        "kind": "boolean"
      },
      {
        "key": "privateEntrance",
        "label": "مدخل خاص",
        "kind": "boolean"
      },
      {
        "key": "roofRights",
        "label": "سطح خاص",
        "kind": "boolean"
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "separateMeter",
        "label": "عداد كهرباء مستقل",
        "kind": "boolean"
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "studio",
    "label": "استوديو",
    "group": "residential",
    "fields": [
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "kitchenInstalled",
        "label": "المطبخ راكب",
        "kind": "boolean"
      },
      {
        "key": "floorNumber",
        "label": "الدور",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "privateEntrance",
        "label": "مدخل خاص",
        "kind": "boolean"
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "balcony",
        "label": "شرفة / بلكونة",
        "kind": "boolean"
      },
      {
        "key": "separateMeter",
        "label": "عداد كهرباء مستقل",
        "kind": "boolean"
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "room",
    "label": "غرفة",
    "group": "residential",
    "fields": [
      {
        "key": "allowedOccupants",
        "label": "السكن مخصص لـ",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "عازبات",
          "الجميع"
        ],
        "required": true
      },
      {
        "key": "residentsCount",
        "label": "عدد السكان الآخرين في السكن",
        "kind": "integer",
        "min": 0,
        "max": 50
      },
      {
        "key": "privateBathroom",
        "label": "دورة مياه خاصة بالغرفة",
        "kind": "boolean"
      },
      {
        "key": "privateEntrance",
        "label": "مدخل خاص",
        "kind": "boolean"
      },
      {
        "key": "kitchenAccess",
        "label": "يمكن استخدام المطبخ",
        "kind": "boolean"
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "internet",
        "label": "إنترنت مشمول",
        "kind": "boolean"
      },
      {
        "key": "mealsIncluded",
        "label": "وجبات مشمولة",
        "kind": "boolean"
      }
    ],
    "offerTypes": [
      "yearlyRent",
      "monthlyRent",
      "dailyRent",
      "wantedRent"
    ]
  },
  {
    "key": "bedSpace",
    "label": "سرير في سكن مشترك",
    "group": "residential",
    "fields": [
      {
        "key": "allowedOccupants",
        "label": "السكن مخصص لـ",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "عازبات",
          "الجميع"
        ],
        "required": true
      },
      {
        "key": "bedsInRoom",
        "label": "عدد الأشخاص في الغرفة",
        "kind": "integer",
        "min": 1,
        "max": 50,
        "required": true
      },
      {
        "key": "residentKind",
        "label": "نوع السكن",
        "kind": "choice",
        "options": [
          "موظفون",
          "طلاب",
          "عمال",
          "الجميع"
        ]
      },
      {
        "key": "residentsCount",
        "label": "عدد السكان في السكن كاملًا",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "homeArea",
        "label": "مساحة السكن كاملًا",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 100000
      },
      {
        "key": "privateBathroom",
        "label": "دورة مياه داخل الغرفة",
        "kind": "boolean"
      },
      {
        "key": "kitchenAccess",
        "label": "يمكن استخدام المطبخ",
        "kind": "boolean"
      },
      {
        "key": "mealsIncluded",
        "label": "وجبات مشمولة",
        "kind": "boolean"
      },
      {
        "key": "internet",
        "label": "إنترنت مشمول",
        "kind": "boolean"
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      }
    ],
    "offerTypes": [
      "monthlyRent",
      "dailyRent",
      "yearlyRent",
      "wantedRent"
    ]
  },
  {
    "key": "hotelApartment",
    "label": "شقة فندقية",
    "group": "residential",
    "fields": [
      {
        "key": "rooms",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "floorNumber",
        "label": "الدور",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "reception",
        "label": "استقبال",
        "kind": "boolean"
      },
      {
        "key": "housekeeping",
        "label": "تنظيف دوري",
        "kind": "boolean"
      },
      {
        "key": "tourismLicense",
        "label": "رقم الترخيص السياحي",
        "kind": "text"
      },
      {
        "key": "weekendPrice",
        "label": "سعر نهاية الأسبوع",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "holidayPrice",
        "label": "سعر أيام الأعياد والإجازات",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "dailyRent",
      "monthlyRent",
      "yearlyRent",
      "sale",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "compound",
    "label": "مجمع سكني (كمباوند)",
    "group": "residential",
    "fields": [
      {
        "key": "unitsCount",
        "label": "عدد الوحدات",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "required": true
      },
      {
        "key": "unitTypes",
        "label": "أنواع الوحدات",
        "kind": "multiChoice",
        "options": [
          "فلل",
          "شقق",
          "دوبلكس",
          "تاون هاوس",
          "استوديوهات"
        ]
      },
      {
        "key": "amenities",
        "label": "المرافق",
        "kind": "multiChoice",
        "options": [
          "مسبح",
          "نادي رياضي",
          "ملاعب",
          "حديقة",
          "أمن 24 ساعة",
          "مواقف مظللة",
          "صالة مناسبات",
          "مسجد",
          "سوبرماركت"
        ]
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      },
      {
        "key": "occupancyRate",
        "label": "نسبة الإشغال",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "workerHousing",
    "label": "سكن عمال",
    "group": "residential",
    "fields": [
      {
        "key": "capacity",
        "label": "عدد الأسرّة",
        "kind": "integer",
        "min": 1,
        "max": 100000,
        "required": true
      },
      {
        "key": "rooms",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 1,
        "max": 10000
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "municipalLicense",
        "label": "رقم الرخصة البلدية",
        "kind": "text"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "yearlyRent",
      "monthlyRent",
      "sale",
      "investment",
      "wantedRent",
      "wantedBuy"
    ]
  },
  {
    "key": "restHouse",
    "label": "استراحة",
    "group": "leisure",
    "fields": [
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "bedrooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "twoSections",
        "label": "قسمان (رجال ونساء)",
        "kind": "boolean"
      },
      {
        "key": "pool",
        "label": "مسبح",
        "kind": "boolean"
      },
      {
        "key": "heatedPool",
        "label": "مسبح مدفأ",
        "kind": "boolean"
      },
      {
        "key": "playground",
        "label": "ملعب",
        "kind": "boolean"
      },
      {
        "key": "sittingAreas",
        "label": "جلسات خارجية",
        "kind": "boolean"
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "weekendPrice",
        "label": "سعر نهاية الأسبوع",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "holidayPrice",
        "label": "سعر أيام الأعياد والإجازات",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "dailyRent",
      "monthlyRent",
      "yearlyRent",
      "sale",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "chalet",
    "label": "شاليه",
    "group": "leisure",
    "fields": [
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "bedrooms",
        "label": "عدد غرف النوم",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "majlis",
        "label": "عدد المجالس",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "twoSections",
        "label": "قسمان (رجال ونساء)",
        "kind": "boolean"
      },
      {
        "key": "pool",
        "label": "مسبح",
        "kind": "boolean"
      },
      {
        "key": "heatedPool",
        "label": "مسبح مدفأ",
        "kind": "boolean"
      },
      {
        "key": "playground",
        "label": "ملعب",
        "kind": "boolean"
      },
      {
        "key": "sittingAreas",
        "label": "جلسات خارجية",
        "kind": "boolean"
      },
      {
        "key": "kitchens",
        "label": "عدد المطابخ",
        "kind": "integer",
        "min": 0,
        "max": 20
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "weekendPrice",
        "label": "سعر نهاية الأسبوع",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "holidayPrice",
        "label": "سعر أيام الأعياد والإجازات",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "dailyRent",
      "monthlyRent",
      "yearlyRent",
      "sale",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "camp",
    "label": "مخيم",
    "group": "leisure",
    "fields": [
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "tentsCount",
        "label": "عدد الخيام / الأجنحة",
        "kind": "integer",
        "min": 0,
        "max": 500
      },
      {
        "key": "power",
        "label": "كهرباء / مولد",
        "kind": "boolean"
      },
      {
        "key": "water",
        "label": "ماء",
        "kind": "boolean"
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "sittingAreas",
        "label": "جلسات خارجية",
        "kind": "boolean"
      },
      {
        "key": "allowedOccupants",
        "label": "الفئة",
        "kind": "choice",
        "options": [
          "عوائل",
          "عزّاب",
          "الجميع"
        ]
      },
      {
        "key": "weekendPrice",
        "label": "سعر نهاية الأسبوع",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "holidayPrice",
        "label": "سعر أيام الأعياد والإجازات",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      }
    ],
    "offerTypes": [
      "dailyRent",
      "monthlyRent",
      "yearlyRent",
      "sale",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "farm",
    "label": "مزرعة",
    "group": "leisure",
    "fields": [
      {
        "key": "plantedArea",
        "label": "المساحة المزروعة",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "well",
        "label": "بئر",
        "kind": "boolean"
      },
      {
        "key": "wellLicense",
        "label": "رقم رخصة البئر",
        "kind": "text"
      },
      {
        "key": "pump",
        "label": "مضخة",
        "kind": "boolean"
      },
      {
        "key": "palmsCount",
        "label": "عدد النخيل",
        "kind": "integer",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "treesCount",
        "label": "عدد الأشجار",
        "kind": "integer",
        "min": 0,
        "max": 1000000
      },
      {
        "key": "power",
        "label": "كهرباء / مولد",
        "kind": "boolean"
      },
      {
        "key": "housing",
        "label": "سكن داخل المزرعة",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "barns",
        "label": "حظائر مواشي",
        "kind": "boolean"
      },
      {
        "key": "deedType",
        "label": "نوع الصك",
        "kind": "choice",
        "options": [
          "إلكتروني",
          "موحّد",
          "زراعي",
          "حجة استحكام",
          "غير ذلك"
        ]
      },
      {
        "key": "weekendPrice",
        "label": "سعر نهاية الأسبوع",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 10000000
      }
    ],
    "offerTypes": [
      "dailyRent",
      "monthlyRent",
      "yearlyRent",
      "sale",
      "investment",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "shop",
    "label": "محل تجاري",
    "group": "commercial",
    "fields": [
      {
        "key": "frontageWidth",
        "label": "عرض الواجهة",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "mezzanine",
        "label": "ميزانين",
        "kind": "boolean"
      },
      {
        "key": "locationKind",
        "label": "موقع المحل",
        "kind": "choice",
        "options": [
          "شارع تجاري",
          "داخل مول",
          "ممر تجاري",
          "حي سكني"
        ]
      },
      {
        "key": "permittedActivity",
        "label": "النشاط المسموح",
        "kind": "text"
      },
      {
        "key": "hasBathroom",
        "label": "دورة مياه",
        "kind": "boolean"
      },
      {
        "key": "hasStorage",
        "label": "مستودع ملحق",
        "kind": "boolean"
      },
      {
        "key": "municipalLicense",
        "label": "رقم الرخصة البلدية",
        "kind": "text"
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "showroom",
    "label": "معرض",
    "group": "commercial",
    "fields": [
      {
        "key": "frontageWidth",
        "label": "عرض الواجهة",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "mezzanine",
        "label": "ميزانين",
        "kind": "boolean"
      },
      {
        "key": "permittedActivity",
        "label": "النشاط المسموح",
        "kind": "text"
      },
      {
        "key": "hasBathroom",
        "label": "دورة مياه",
        "kind": "boolean"
      },
      {
        "key": "hasStorage",
        "label": "مستودع ملحق",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "office",
    "label": "مكتب",
    "group": "commercial",
    "fields": [
      {
        "key": "floorNumber",
        "label": "الدور",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "rooms",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 500
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "furnished",
        "label": "التأثيث",
        "kind": "choice",
        "options": [
          "غير مفروشة",
          "مفروشة جزئيًا",
          "مفروشة بالكامل"
        ]
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "sharedServices",
        "label": "خدمات مشتركة (استقبال، اجتماعات)",
        "kind": "boolean"
      },
      {
        "key": "businessCenter",
        "label": "داخل مركز أعمال",
        "kind": "boolean"
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "mall",
    "label": "مركز تجاري (مول)",
    "group": "commercial",
    "fields": [
      {
        "key": "unitsCount",
        "label": "عدد المحلات",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "required": true
      },
      {
        "key": "leasableArea",
        "label": "المساحة القابلة للتأجير",
        "kind": "decimal",
        "unit": "م²",
        "min": 0,
        "max": 10000000
      },
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "elevatorsCount",
        "label": "عدد المصاعد",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "anchorTenants",
        "label": "مستأجر رئيسي",
        "kind": "text"
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      },
      {
        "key": "occupancyRate",
        "label": "نسبة الإشغال",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "commercialBuilding",
    "label": "عمارة تجارية",
    "group": "commercial",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200,
        "required": true
      },
      {
        "key": "officesCount",
        "label": "عدد المكاتب",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "shopsCount",
        "label": "عدد المحلات",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "apartmentsCount",
        "label": "عدد الشقق",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "elevatorsCount",
        "label": "عدد المصاعد",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "separateMeter",
        "label": "عدادات كهرباء مستقلة للوحدات",
        "kind": "boolean"
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      },
      {
        "key": "occupancyRate",
        "label": "نسبة الإشغال",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "tower",
    "label": "برج",
    "group": "commercial",
    "fields": [
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200,
        "required": true
      },
      {
        "key": "officesCount",
        "label": "عدد المكاتب",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "shopsCount",
        "label": "عدد المحلات",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "apartmentsCount",
        "label": "عدد الشقق",
        "kind": "integer",
        "min": 0,
        "max": 5000
      },
      {
        "key": "elevatorsCount",
        "label": "عدد المصاعد",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "separateMeter",
        "label": "عدادات كهرباء مستقلة للوحدات",
        "kind": "boolean"
      },
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "finishing",
        "label": "التشطيب",
        "kind": "choice",
        "options": [
          "عظم",
          "تشطيب عادي",
          "لوكس",
          "سوبر لوكس"
        ]
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      },
      {
        "key": "occupancyRate",
        "label": "نسبة الإشغال",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ],
        "required": true
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "hotel",
    "label": "فندق",
    "group": "commercial",
    "fields": [
      {
        "key": "roomsCount",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "required": true
      },
      {
        "key": "starRating",
        "label": "التصنيف",
        "kind": "choice",
        "options": [
          "نجمة",
          "نجمتان",
          "3 نجوم",
          "4 نجوم",
          "5 نجوم"
        ]
      },
      {
        "key": "tourismLicense",
        "label": "رقم الترخيص السياحي",
        "kind": "text"
      },
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "elevatorsCount",
        "label": "عدد المصاعد",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "restaurant",
        "label": "مطعم",
        "kind": "boolean"
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      },
      {
        "key": "occupancyRate",
        "label": "نسبة الإشغال",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "restaurant",
    "label": "مطعم / كافيه",
    "group": "commercial",
    "fields": [
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "frontageWidth",
        "label": "عرض الواجهة",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 500
      },
      {
        "key": "equippedKitchen",
        "label": "مطبخ مجهز",
        "kind": "boolean"
      },
      {
        "key": "outdoorSeating",
        "label": "جلسات خارجية",
        "kind": "boolean"
      },
      {
        "key": "municipalLicense",
        "label": "رقم الرخصة البلدية",
        "kind": "text"
      },
      {
        "key": "hasStorage",
        "label": "مستودع ملحق",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "weddingHall",
    "label": "قاعة أفراح ومناسبات",
    "group": "commercial",
    "fields": [
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "hallsCount",
        "label": "عدد القاعات",
        "kind": "integer",
        "min": 1,
        "max": 50
      },
      {
        "key": "twoSections",
        "label": "قسمان (رجال ونساء)",
        "kind": "boolean"
      },
      {
        "key": "equippedKitchen",
        "label": "مطبخ مجهز",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "municipalLicense",
        "label": "رقم الرخصة البلدية",
        "kind": "text"
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "gasStation",
    "label": "محطة وقود",
    "group": "commercial",
    "fields": [
      {
        "key": "pumpsCount",
        "label": "عدد المضخات",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "hasStore",
        "label": "سوبرماركت",
        "kind": "boolean"
      },
      {
        "key": "hasWorkshop",
        "label": "ورشة / مغسلة",
        "kind": "boolean"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "operatingCompany",
        "label": "الشركة المشغلة",
        "kind": "text"
      },
      {
        "key": "annualIncome",
        "label": "الدخل السنوي",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000000
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "gym",
    "label": "صالة رياضية",
    "group": "commercial",
    "fields": [
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "equipped",
        "label": "مجهزة بالأجهزة",
        "kind": "boolean"
      },
      {
        "key": "sauna",
        "label": "ساونا / سباحة",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "clinic",
    "label": "عيادة / مجمع طبي",
    "group": "commercial",
    "fields": [
      {
        "key": "rooms",
        "label": "عدد الغرف",
        "kind": "integer",
        "min": 0,
        "max": 500,
        "required": true
      },
      {
        "key": "bathrooms",
        "label": "عدد دورات المياه",
        "kind": "integer",
        "min": 0,
        "max": 100,
        "required": true
      },
      {
        "key": "floorNumber",
        "label": "الدور",
        "kind": "integer",
        "min": 0,
        "max": 200,
        "required": true
      },
      {
        "key": "elevator",
        "label": "مصعد",
        "kind": "boolean"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "healthLicense",
        "label": "رقم الترخيص الصحي",
        "kind": "text"
      },
      {
        "key": "reception",
        "label": "استقبال",
        "kind": "boolean"
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "school",
    "label": "مدرسة / حضانة",
    "group": "commercial",
    "fields": [
      {
        "key": "classroomsCount",
        "label": "عدد الفصول",
        "kind": "integer",
        "min": 1,
        "max": 500
      },
      {
        "key": "capacity",
        "label": "السعة (أشخاص)",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200,
        "required": true
      },
      {
        "key": "playground",
        "label": "ملعب / فناء",
        "kind": "boolean"
      },
      {
        "key": "educationLicense",
        "label": "رقم ترخيص التعليم",
        "kind": "text"
      },
      {
        "key": "parkingCount",
        "label": "عدد المواقف",
        "kind": "integer",
        "min": 0,
        "max": 10000
      },
      {
        "key": "aircon",
        "label": "التكييف",
        "kind": "choice",
        "options": [
          "بدون",
          "سبليت",
          "مركزي",
          "صحراوي",
          "شباك"
        ]
      },
      {
        "key": "condition",
        "label": "حالة العقار",
        "kind": "choice",
        "options": [
          "جديد",
          "مستعمل",
          "تحت الإنشاء",
          "عظم"
        ]
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "warehouse",
    "label": "مستودع",
    "group": "industrial",
    "fields": [
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "doorsCount",
        "label": "عدد الأبواب",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "floorType",
        "label": "نوع الأرضية",
        "kind": "choice",
        "options": [
          "خرسانة",
          "إيبوكسي",
          "بلاط",
          "ترابية",
          "أخرى"
        ]
      },
      {
        "key": "loadingYard",
        "label": "ساحة تحميل",
        "kind": "boolean"
      },
      {
        "key": "officeAnnex",
        "label": "مكتب ملحق",
        "kind": "boolean"
      },
      {
        "key": "threePhasePower",
        "label": "كهرباء ثلاثية الأطوار",
        "kind": "boolean"
      },
      {
        "key": "powerCapacity",
        "label": "القدرة الكهربائية",
        "kind": "decimal",
        "unit": "ك.ف.أ",
        "min": 0,
        "max": 100000
      },
      {
        "key": "coldStorage",
        "label": "تبريد / تجميد",
        "kind": "boolean"
      },
      {
        "key": "highwayDistance",
        "label": "المسافة لأقرب طريق رئيسي",
        "kind": "decimal",
        "unit": "كم",
        "min": 0,
        "max": 1000
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "workshop",
    "label": "ورشة",
    "group": "industrial",
    "fields": [
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "doorsCount",
        "label": "عدد الأبواب",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "floorType",
        "label": "نوع الأرضية",
        "kind": "choice",
        "options": [
          "خرسانة",
          "إيبوكسي",
          "بلاط",
          "ترابية",
          "أخرى"
        ]
      },
      {
        "key": "threePhasePower",
        "label": "كهرباء ثلاثية الأطوار",
        "kind": "boolean"
      },
      {
        "key": "powerCapacity",
        "label": "القدرة الكهربائية",
        "kind": "decimal",
        "unit": "ك.ف.أ",
        "min": 0,
        "max": 100000
      },
      {
        "key": "officeAnnex",
        "label": "مكتب ملحق",
        "kind": "boolean"
      },
      {
        "key": "currentLeaseEnd",
        "label": "نهاية عقد الإيجار الحالي",
        "kind": "text"
      },
      {
        "key": "currentRent",
        "label": "الإيجار السنوي للمالك",
        "kind": "decimal",
        "unit": "ريال",
        "min": 0,
        "max": 100000000
      },
      {
        "key": "includesFixtures",
        "label": "شامل الديكور والمعدات",
        "kind": "boolean"
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "factory",
    "label": "مصنع",
    "group": "industrial",
    "fields": [
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "doorsCount",
        "label": "عدد الأبواب",
        "kind": "integer",
        "min": 0,
        "max": 100
      },
      {
        "key": "floorType",
        "label": "نوع الأرضية",
        "kind": "choice",
        "options": [
          "خرسانة",
          "إيبوكسي",
          "بلاط",
          "ترابية",
          "أخرى"
        ]
      },
      {
        "key": "loadingYard",
        "label": "ساحة تحميل",
        "kind": "boolean"
      },
      {
        "key": "officeAnnex",
        "label": "مكتب ملحق",
        "kind": "boolean"
      },
      {
        "key": "threePhasePower",
        "label": "كهرباء ثلاثية الأطوار",
        "kind": "boolean"
      },
      {
        "key": "powerCapacity",
        "label": "القدرة الكهربائية",
        "kind": "decimal",
        "unit": "ك.ف.أ",
        "min": 0,
        "max": 100000
      },
      {
        "key": "coldStorage",
        "label": "تبريد / تجميد",
        "kind": "boolean"
      },
      {
        "key": "industrialLicense",
        "label": "رقم الرخصة الصناعية",
        "kind": "text"
      },
      {
        "key": "highwayDistance",
        "label": "المسافة لأقرب طريق رئيسي",
        "kind": "decimal",
        "unit": "كم",
        "min": 0,
        "max": 1000
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "storageUnit",
    "label": "مخزن",
    "group": "industrial",
    "fields": [
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "groundFloor",
        "label": "دور أرضي",
        "kind": "boolean"
      },
      {
        "key": "ventilated",
        "label": "تهوية",
        "kind": "boolean"
      },
      {
        "key": "separateMeter",
        "label": "عداد كهرباء مستقل",
        "kind": "boolean"
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "shed",
    "label": "حظيرة / سقيفة",
    "group": "industrial",
    "fields": [
      {
        "key": "ceilingHeight",
        "label": "ارتفاع السقف",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100
      },
      {
        "key": "covered",
        "label": "مسقوفة بالكامل",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "water",
        "label": "ماء",
        "kind": "boolean"
      },
      {
        "key": "power",
        "label": "كهرباء",
        "kind": "boolean"
      },
      {
        "key": "ageYears",
        "label": "عمر العقار",
        "kind": "integer",
        "unit": "سنة",
        "min": 0,
        "max": 200
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "residentialLand",
    "label": "أرض سكنية",
    "group": "land",
    "fields": [
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "planNumber",
        "label": "رقم المخطط",
        "kind": "text"
      },
      {
        "key": "parcelNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "northLength",
        "label": "طول الحد الشمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "southLength",
        "label": "طول الحد الجنوبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "eastLength",
        "label": "طول الحد الشرقي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "westLength",
        "label": "طول الحد الغربي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "levelled",
        "label": "مستوية",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "approvedPlan",
        "label": "مخطط معتمد",
        "kind": "boolean"
      },
      {
        "key": "buildRatio",
        "label": "نسبة البناء المسموحة",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "allowedFloors",
        "label": "عدد الأدوار المسموح",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "deedType",
        "label": "نوع الصك",
        "kind": "choice",
        "options": [
          "إلكتروني",
          "موحّد",
          "زراعي",
          "حجة استحكام",
          "غير ذلك"
        ]
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "commercialLand",
    "label": "أرض تجارية",
    "group": "land",
    "fields": [
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "planNumber",
        "label": "رقم المخطط",
        "kind": "text"
      },
      {
        "key": "parcelNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "northLength",
        "label": "طول الحد الشمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "southLength",
        "label": "طول الحد الجنوبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "eastLength",
        "label": "طول الحد الشرقي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "westLength",
        "label": "طول الحد الغربي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "levelled",
        "label": "مستوية",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "approvedPlan",
        "label": "مخطط معتمد",
        "kind": "boolean"
      },
      {
        "key": "buildRatio",
        "label": "نسبة البناء المسموحة",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "allowedFloors",
        "label": "عدد الأدوار المسموح",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "deedType",
        "label": "نوع الصك",
        "kind": "choice",
        "options": [
          "إلكتروني",
          "موحّد",
          "زراعي",
          "حجة استحكام",
          "غير ذلك"
        ]
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "mixedUseLand",
    "label": "أرض سكنية تجارية",
    "group": "land",
    "fields": [
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "planNumber",
        "label": "رقم المخطط",
        "kind": "text"
      },
      {
        "key": "parcelNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "northLength",
        "label": "طول الحد الشمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "southLength",
        "label": "طول الحد الجنوبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "eastLength",
        "label": "طول الحد الشرقي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "westLength",
        "label": "طول الحد الغربي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "levelled",
        "label": "مستوية",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "approvedPlan",
        "label": "مخطط معتمد",
        "kind": "boolean"
      },
      {
        "key": "buildRatio",
        "label": "نسبة البناء المسموحة",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "allowedFloors",
        "label": "عدد الأدوار المسموح",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "deedType",
        "label": "نوع الصك",
        "kind": "choice",
        "options": [
          "إلكتروني",
          "موحّد",
          "زراعي",
          "حجة استحكام",
          "غير ذلك"
        ]
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "industrialLand",
    "label": "أرض صناعية",
    "group": "land",
    "fields": [
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "planNumber",
        "label": "رقم المخطط",
        "kind": "text"
      },
      {
        "key": "parcelNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "northLength",
        "label": "طول الحد الشمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "southLength",
        "label": "طول الحد الجنوبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "eastLength",
        "label": "طول الحد الشرقي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "westLength",
        "label": "طول الحد الغربي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "levelled",
        "label": "مستوية",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "approvedPlan",
        "label": "مخطط معتمد",
        "kind": "boolean"
      },
      {
        "key": "buildRatio",
        "label": "نسبة البناء المسموحة",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "allowedFloors",
        "label": "عدد الأدوار المسموح",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "deedType",
        "label": "نوع الصك",
        "kind": "choice",
        "options": [
          "إلكتروني",
          "موحّد",
          "زراعي",
          "حجة استحكام",
          "غير ذلك"
        ]
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "agriculturalLand",
    "label": "أرض زراعية",
    "group": "land",
    "fields": [
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      },
      {
        "key": "streetWidth",
        "label": "عرض الشارع",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "planNumber",
        "label": "رقم المخطط",
        "kind": "text"
      },
      {
        "key": "parcelNumber",
        "label": "رقم القطعة",
        "kind": "text"
      },
      {
        "key": "northLength",
        "label": "طول الحد الشمالي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "southLength",
        "label": "طول الحد الجنوبي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "eastLength",
        "label": "طول الحد الشرقي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "westLength",
        "label": "طول الحد الغربي",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 100000
      },
      {
        "key": "levelled",
        "label": "مستوية",
        "kind": "boolean"
      },
      {
        "key": "walled",
        "label": "مسوّرة",
        "kind": "boolean"
      },
      {
        "key": "well",
        "label": "بئر",
        "kind": "boolean"
      },
      {
        "key": "deedType",
        "label": "نوع الصك",
        "kind": "choice",
        "options": [
          "إلكتروني",
          "موحّد",
          "زراعي",
          "حجة استحكام",
          "غير ذلك"
        ]
      },
      {
        "key": "utilities",
        "label": "الخدمات الواصلة",
        "kind": "multiChoice",
        "options": [
          "كهرباء",
          "ماء",
          "صرف صحي",
          "ألياف بصرية",
          "غاز مركزي"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "landBlock",
    "label": "مخطط / بلوك أراضٍ",
    "group": "land",
    "fields": [
      {
        "key": "parcelsCount",
        "label": "عدد القطع",
        "kind": "integer",
        "min": 1,
        "max": 100000,
        "required": true
      },
      {
        "key": "planNumber",
        "label": "رقم المخطط",
        "kind": "text"
      },
      {
        "key": "approvedPlan",
        "label": "مخطط معتمد",
        "kind": "boolean"
      },
      {
        "key": "servicesReady",
        "label": "الخدمات واصلة",
        "kind": "boolean"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "parking",
    "label": "موقف / كراج",
    "group": "space",
    "fields": [
      {
        "key": "carsCount",
        "label": "عدد السيارات",
        "kind": "integer",
        "min": 1,
        "max": 10000,
        "required": true
      },
      {
        "key": "covered",
        "label": "مغطّى",
        "kind": "boolean"
      },
      {
        "key": "entranceHeight",
        "label": "ارتفاع المدخل",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 20
      },
      {
        "key": "guarded",
        "label": "حراسة",
        "kind": "boolean"
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "rooftop",
    "label": "سطح للإيجار",
    "group": "space",
    "fields": [
      {
        "key": "permittedActivity",
        "label": "الاستخدام المسموح",
        "kind": "text"
      },
      {
        "key": "power",
        "label": "كهرباء",
        "kind": "boolean"
      },
      {
        "key": "water",
        "label": "ماء",
        "kind": "boolean"
      },
      {
        "key": "privateEntrance",
        "label": "مدخل خاص",
        "kind": "boolean"
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "adSpace",
    "label": "مساحة إعلانية",
    "group": "space",
    "fields": [
      {
        "key": "boardWidth",
        "label": "عرض اللوحة",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "boardHeight",
        "label": "ارتفاع اللوحة",
        "kind": "decimal",
        "unit": "م",
        "min": 0,
        "max": 200
      },
      {
        "key": "lit",
        "label": "مضاءة",
        "kind": "boolean"
      },
      {
        "key": "trafficNotes",
        "label": "وصف الموقع والحركة",
        "kind": "text"
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "monthlyRent",
      "investment",
      "keyMoney",
      "auction",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  },
  {
    "key": "offPlanProject",
    "label": "مشروع على الخارطة",
    "group": "underConstruction",
    "fields": [
      {
        "key": "developer",
        "label": "المطوّر العقاري",
        "kind": "text",
        "required": true
      },
      {
        "key": "unitsCount",
        "label": "عدد الوحدات",
        "kind": "integer",
        "min": 1,
        "max": 100000
      },
      {
        "key": "unitTypes",
        "label": "أنواع الوحدات",
        "kind": "multiChoice",
        "options": [
          "فلل",
          "شقق",
          "دوبلكس",
          "تاون هاوس",
          "أراضٍ"
        ]
      },
      {
        "key": "deliveryDate",
        "label": "تاريخ التسليم المتوقع",
        "kind": "text"
      },
      {
        "key": "paymentPlan",
        "label": "خطة السداد",
        "kind": "text"
      }
    ],
    "offerTypes": [
      "offPlanSale",
      "sale",
      "partnership",
      "wantedBuy"
    ]
  },
  {
    "key": "shellStructure",
    "label": "عظم (هيكل إنشائي)",
    "group": "underConstruction",
    "fields": [
      {
        "key": "builtArea",
        "label": "مسطحات البناء",
        "kind": "decimal",
        "unit": "م²",
        "min": 1,
        "max": 10000000
      },
      {
        "key": "completionRatio",
        "label": "نسبة الإنجاز",
        "kind": "decimal",
        "unit": "٪",
        "min": 0,
        "max": 100
      },
      {
        "key": "completedFloors",
        "label": "الأدوار المنجزة",
        "kind": "integer",
        "min": 0,
        "max": 200
      },
      {
        "key": "floors",
        "label": "عدد الأدوار",
        "kind": "integer",
        "min": 1,
        "max": 200
      },
      {
        "key": "buildingPermit",
        "label": "رقم رخصة البناء",
        "kind": "text"
      },
      {
        "key": "streetsCount",
        "label": "عدد الشوارع",
        "kind": "integer",
        "min": 0,
        "max": 4
      },
      {
        "key": "facing",
        "label": "الواجهة",
        "kind": "choice",
        "options": [
          "شمالية",
          "جنوبية",
          "شرقية",
          "غربية",
          "شمالية شرقية",
          "شمالية غربية",
          "جنوبية شرقية",
          "جنوبية غربية"
        ]
      }
    ],
    "offerTypes": [
      "sale",
      "yearlyRent",
      "investment",
      "auction",
      "offPlanSale",
      "wantedBuy",
      "wantedRent",
      "partnership"
    ]
  }
];

export const PROPERTY_REJECT_REASONS: string[] =
  [
  "رقم ترخيص الإعلان مفقود أو غير صحيح",
  "انتهت صلاحية ترخيص الإعلان",
  "بيانات الإعلان لا تطابق العقار أو الصور",
  "وسيلة التواصل لا تطابق بيانات المعلن",
  "الصور غير واضحة أو لا تخص العقار",
  "استخدام اسم أو شعار جهة أخرى دون تفويض",
  "السعر أو المساحة غير واقعية",
  "محتوى مخالف أو مكرر"
];

export function typeSpec(key: string): PropertyTypeSpec | undefined {
  return PROPERTY_TYPES.find((t) => t.key === key);
}

export function offerInfo(key: string): OfferTypeInfo | undefined {
  return OFFER_TYPES.find((o) => o.key === key);
}

/** Whether a group's types are built structures, and so have a condition. */
export function isBuilt(group: string): boolean {
  return !["land","space"].includes(group);
}

/** Every question the form asks for a type under an offer, in order. */
export function fieldsFor(spec: PropertyTypeSpec, offerKey: string): SpecField[] {
  const offer = offerInfo(offerKey);
  return [
    ...spec.fields,
    ...(isBuilt(spec.group) ? BUILT_FIELDS : []),
    ...COMMON_FIELDS,
    ...(offer?.group === "rent" ? RENT_FIELDS : []),
  ];
}
