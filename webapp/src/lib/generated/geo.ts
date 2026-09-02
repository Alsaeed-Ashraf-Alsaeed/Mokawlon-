/**
 * Country dial codes and the city list, GENERATED from the Flutter source.
 *
 *   countries  <- mobile-app/lib/data/countries.dart
 *   cities     <- mobile-app/lib/data.dart  (AllCities.cities)
 *
 * Do not hand-edit. `AllCities.cities` is **append-only**: accounts and
 * listings store one of these strings verbatim and every filter compares by
 * equality, so removing or respelling an entry orphans every document carrying
 * it — including the two historical tatweel spellings, which are correct as
 * they stand. Regenerate rather than tidy.
 */

export interface Country {
  /** ISO 3166-1 alpha-2, the stable identifier that gets persisted. */
  iso: string;
  /** Includes the leading `+`. */
  dialCode: string;
  nameAr: string;
  /** Emoji flag — renders with no bundled image assets. */
  flag: string;
}

export const COUNTRIES: Country[] = [
  {
    "iso": "SA",
    "dialCode": "+966",
    "nameAr": "السعودية",
    "flag": "🇸🇦"
  },
  {
    "iso": "AE",
    "dialCode": "+971",
    "nameAr": "الإمارات",
    "flag": "🇦🇪"
  },
  {
    "iso": "KW",
    "dialCode": "+965",
    "nameAr": "الكويت",
    "flag": "🇰🇼"
  },
  {
    "iso": "QA",
    "dialCode": "+974",
    "nameAr": "قطر",
    "flag": "🇶🇦"
  },
  {
    "iso": "BH",
    "dialCode": "+973",
    "nameAr": "البحرين",
    "flag": "🇧🇭"
  },
  {
    "iso": "OM",
    "dialCode": "+968",
    "nameAr": "عُمان",
    "flag": "🇴🇲"
  },
  {
    "iso": "YE",
    "dialCode": "+967",
    "nameAr": "اليمن",
    "flag": "🇾🇪"
  },
  {
    "iso": "EG",
    "dialCode": "+20",
    "nameAr": "مصر",
    "flag": "🇪🇬"
  },
  {
    "iso": "JO",
    "dialCode": "+962",
    "nameAr": "الأردن",
    "flag": "🇯🇴"
  },
  {
    "iso": "SY",
    "dialCode": "+963",
    "nameAr": "سوريا",
    "flag": "🇸🇾"
  },
  {
    "iso": "LB",
    "dialCode": "+961",
    "nameAr": "لبنان",
    "flag": "🇱🇧"
  },
  {
    "iso": "IQ",
    "dialCode": "+964",
    "nameAr": "العراق",
    "flag": "🇮🇶"
  },
  {
    "iso": "PS",
    "dialCode": "+970",
    "nameAr": "فلسطين",
    "flag": "🇵🇸"
  },
  {
    "iso": "SD",
    "dialCode": "+249",
    "nameAr": "السودان",
    "flag": "🇸🇩"
  },
  {
    "iso": "LY",
    "dialCode": "+218",
    "nameAr": "ليبيا",
    "flag": "🇱🇾"
  },
  {
    "iso": "TN",
    "dialCode": "+216",
    "nameAr": "تونس",
    "flag": "🇹🇳"
  },
  {
    "iso": "DZ",
    "dialCode": "+213",
    "nameAr": "الجزائر",
    "flag": "🇩🇿"
  },
  {
    "iso": "MA",
    "dialCode": "+212",
    "nameAr": "المغرب",
    "flag": "🇲🇦"
  },
  {
    "iso": "MR",
    "dialCode": "+222",
    "nameAr": "موريتانيا",
    "flag": "🇲🇷"
  },
  {
    "iso": "SO",
    "dialCode": "+252",
    "nameAr": "الصومال",
    "flag": "🇸🇴"
  },
  {
    "iso": "DJ",
    "dialCode": "+253",
    "nameAr": "جيبوتي",
    "flag": "🇩🇯"
  },
  {
    "iso": "KM",
    "dialCode": "+269",
    "nameAr": "جزر القمر",
    "flag": "🇰🇲"
  },
  {
    "iso": "TR",
    "dialCode": "+90",
    "nameAr": "تركيا",
    "flag": "🇹🇷"
  },
  {
    "iso": "IR",
    "dialCode": "+98",
    "nameAr": "إيران",
    "flag": "🇮🇷"
  },
  {
    "iso": "PK",
    "dialCode": "+92",
    "nameAr": "باكستان",
    "flag": "🇵🇰"
  },
  {
    "iso": "IN",
    "dialCode": "+91",
    "nameAr": "الهند",
    "flag": "🇮🇳"
  },
  {
    "iso": "BD",
    "dialCode": "+880",
    "nameAr": "بنغلاديش",
    "flag": "🇧🇩"
  },
  {
    "iso": "LK",
    "dialCode": "+94",
    "nameAr": "سريلانكا",
    "flag": "🇱🇰"
  },
  {
    "iso": "NP",
    "dialCode": "+977",
    "nameAr": "نيبال",
    "flag": "🇳🇵"
  },
  {
    "iso": "PH",
    "dialCode": "+63",
    "nameAr": "الفلبين",
    "flag": "🇵🇭"
  },
  {
    "iso": "ID",
    "dialCode": "+62",
    "nameAr": "إندونيسيا",
    "flag": "🇮🇩"
  },
  {
    "iso": "MY",
    "dialCode": "+60",
    "nameAr": "ماليزيا",
    "flag": "🇲🇾"
  },
  {
    "iso": "SG",
    "dialCode": "+65",
    "nameAr": "سنغافورة",
    "flag": "🇸🇬"
  },
  {
    "iso": "TH",
    "dialCode": "+66",
    "nameAr": "تايلاند",
    "flag": "🇹🇭"
  },
  {
    "iso": "VN",
    "dialCode": "+84",
    "nameAr": "فيتنام",
    "flag": "🇻🇳"
  },
  {
    "iso": "CN",
    "dialCode": "+86",
    "nameAr": "الصين",
    "flag": "🇨🇳"
  },
  {
    "iso": "JP",
    "dialCode": "+81",
    "nameAr": "اليابان",
    "flag": "🇯🇵"
  },
  {
    "iso": "KR",
    "dialCode": "+82",
    "nameAr": "كوريا الجنوبية",
    "flag": "🇰🇷"
  },
  {
    "iso": "AF",
    "dialCode": "+93",
    "nameAr": "أفغانستان",
    "flag": "🇦🇫"
  },
  {
    "iso": "AZ",
    "dialCode": "+994",
    "nameAr": "أذربيجان",
    "flag": "🇦🇿"
  },
  {
    "iso": "KZ",
    "dialCode": "+7",
    "nameAr": "كازاخستان",
    "flag": "🇰🇿"
  },
  {
    "iso": "UZ",
    "dialCode": "+998",
    "nameAr": "أوزبكستان",
    "flag": "🇺🇿"
  },
  {
    "iso": "TM",
    "dialCode": "+993",
    "nameAr": "تركمانستان",
    "flag": "🇹🇲"
  },
  {
    "iso": "KG",
    "dialCode": "+996",
    "nameAr": "قيرغيزستان",
    "flag": "🇰🇬"
  },
  {
    "iso": "TJ",
    "dialCode": "+992",
    "nameAr": "طاجيكستان",
    "flag": "🇹🇯"
  },
  {
    "iso": "GB",
    "dialCode": "+44",
    "nameAr": "المملكة المتحدة",
    "flag": "🇬🇧"
  },
  {
    "iso": "IE",
    "dialCode": "+353",
    "nameAr": "أيرلندا",
    "flag": "🇮🇪"
  },
  {
    "iso": "FR",
    "dialCode": "+33",
    "nameAr": "فرنسا",
    "flag": "🇫🇷"
  },
  {
    "iso": "DE",
    "dialCode": "+49",
    "nameAr": "ألمانيا",
    "flag": "🇩🇪"
  },
  {
    "iso": "IT",
    "dialCode": "+39",
    "nameAr": "إيطاليا",
    "flag": "🇮🇹"
  },
  {
    "iso": "ES",
    "dialCode": "+34",
    "nameAr": "إسبانيا",
    "flag": "🇪🇸"
  },
  {
    "iso": "PT",
    "dialCode": "+351",
    "nameAr": "البرتغال",
    "flag": "🇵🇹"
  },
  {
    "iso": "NL",
    "dialCode": "+31",
    "nameAr": "هولندا",
    "flag": "🇳🇱"
  },
  {
    "iso": "BE",
    "dialCode": "+32",
    "nameAr": "بلجيكا",
    "flag": "🇧🇪"
  },
  {
    "iso": "CH",
    "dialCode": "+41",
    "nameAr": "سويسرا",
    "flag": "🇨🇭"
  },
  {
    "iso": "AT",
    "dialCode": "+43",
    "nameAr": "النمسا",
    "flag": "🇦🇹"
  },
  {
    "iso": "SE",
    "dialCode": "+46",
    "nameAr": "السويد",
    "flag": "🇸🇪"
  },
  {
    "iso": "NO",
    "dialCode": "+47",
    "nameAr": "النرويج",
    "flag": "🇳🇴"
  },
  {
    "iso": "DK",
    "dialCode": "+45",
    "nameAr": "الدنمارك",
    "flag": "🇩🇰"
  },
  {
    "iso": "FI",
    "dialCode": "+358",
    "nameAr": "فنلندا",
    "flag": "🇫🇮"
  },
  {
    "iso": "PL",
    "dialCode": "+48",
    "nameAr": "بولندا",
    "flag": "🇵🇱"
  },
  {
    "iso": "CZ",
    "dialCode": "+420",
    "nameAr": "التشيك",
    "flag": "🇨🇿"
  },
  {
    "iso": "GR",
    "dialCode": "+30",
    "nameAr": "اليونان",
    "flag": "🇬🇷"
  },
  {
    "iso": "RO",
    "dialCode": "+40",
    "nameAr": "رومانيا",
    "flag": "🇷🇴"
  },
  {
    "iso": "UA",
    "dialCode": "+380",
    "nameAr": "أوكرانيا",
    "flag": "🇺🇦"
  },
  {
    "iso": "RU",
    "dialCode": "+7",
    "nameAr": "روسيا",
    "flag": "🇷🇺"
  },
  {
    "iso": "US",
    "dialCode": "+1",
    "nameAr": "الولايات المتحدة",
    "flag": "🇺🇸"
  },
  {
    "iso": "CA",
    "dialCode": "+1",
    "nameAr": "كندا",
    "flag": "🇨🇦"
  },
  {
    "iso": "MX",
    "dialCode": "+52",
    "nameAr": "المكسيك",
    "flag": "🇲🇽"
  },
  {
    "iso": "BR",
    "dialCode": "+55",
    "nameAr": "البرازيل",
    "flag": "🇧🇷"
  },
  {
    "iso": "AR",
    "dialCode": "+54",
    "nameAr": "الأرجنتين",
    "flag": "🇦🇷"
  },
  {
    "iso": "CL",
    "dialCode": "+56",
    "nameAr": "تشيلي",
    "flag": "🇨🇱"
  },
  {
    "iso": "CO",
    "dialCode": "+57",
    "nameAr": "كولومبيا",
    "flag": "🇨🇴"
  },
  {
    "iso": "PE",
    "dialCode": "+51",
    "nameAr": "بيرو",
    "flag": "🇵🇪"
  },
  {
    "iso": "AU",
    "dialCode": "+61",
    "nameAr": "أستراليا",
    "flag": "🇦🇺"
  },
  {
    "iso": "NZ",
    "dialCode": "+64",
    "nameAr": "نيوزيلندا",
    "flag": "🇳🇿"
  },
  {
    "iso": "ZA",
    "dialCode": "+27",
    "nameAr": "جنوب أفريقيا",
    "flag": "🇿🇦"
  },
  {
    "iso": "NG",
    "dialCode": "+234",
    "nameAr": "نيجيريا",
    "flag": "🇳🇬"
  },
  {
    "iso": "KE",
    "dialCode": "+254",
    "nameAr": "كينيا",
    "flag": "🇰🇪"
  },
  {
    "iso": "ET",
    "dialCode": "+251",
    "nameAr": "إثيوبيا",
    "flag": "🇪🇹"
  },
  {
    "iso": "GH",
    "dialCode": "+233",
    "nameAr": "غانا",
    "flag": "🇬🇭"
  },
  {
    "iso": "TZ",
    "dialCode": "+255",
    "nameAr": "تنزانيا",
    "flag": "🇹🇿"
  },
  {
    "iso": "UG",
    "dialCode": "+256",
    "nameAr": "أوغندا",
    "flag": "🇺🇬"
  },
  {
    "iso": "SN",
    "dialCode": "+221",
    "nameAr": "السنغال",
    "flag": "🇸🇳"
  },
  {
    "iso": "CI",
    "dialCode": "+225",
    "nameAr": "ساحل العاج",
    "flag": "🇨🇮"
  },
  {
    "iso": "CM",
    "dialCode": "+237",
    "nameAr": "الكاميرون",
    "flag": "🇨🇲"
  },
  {
    "iso": "ML",
    "dialCode": "+223",
    "nameAr": "مالي",
    "flag": "🇲🇱"
  },
  {
    "iso": "NE",
    "dialCode": "+227",
    "nameAr": "النيجر",
    "flag": "🇳🇪"
  },
  {
    "iso": "TD",
    "dialCode": "+235",
    "nameAr": "تشاد",
    "flag": "🇹🇩"
  },
  {
    "iso": "ER",
    "dialCode": "+291",
    "nameAr": "إريتريا",
    "flag": "🇪🇷"
  }
];

/** Gulf and wider Arab states first: the realistic audience. */
export const PREFERRED_ISO: string[] = ["SA", "AE", "KW", "QA", "BH", "OM", "YE", "EG", "JO", "SY", "LB", "IQ", "PS", "SD", "LY", "TN", "DZ", "MA", "MR", "SO", "DJ", "KM", "PK", "IN", "BD", "PH", "ID", "NP", "LK"];

/**
 * The first entry is the filter sentinel "الكل" (= all cities), not a place.
 * 439 contractor accounts carry it as their `location`, so anything treating
 * this list as places must skip index 0.
 */
export const CITIES: string[] = [
  "الكل",
  "الرياض",
  "مكـة المكرمة",
  "المدينة المنورة",
  "القصيم",
  "المنطقة الشرقية",
  "عسير",
  "تبوك",
  "حائل",
  "الحدود الشمالية",
  "جازان",
  "نجران",
  "الباحة",
  "الجـوف",
  "الدرعية",
  "الخرج",
  "الدوادمي",
  "المجمعة",
  "الزلفي",
  "شقراء",
  "وادي الدواسر",
  "الأفلاج",
  "حوطة بني تميم",
  "عفيف",
  "السليل",
  "ضرما",
  "المزاحمية",
  "رماح",
  "ثادق",
  "حريملاء",
  "الحريق",
  "الغاط",
  "مرات",
  "القويعية",
  "جدة",
  "الطائف",
  "رابغ",
  "الجموم",
  "خليص",
  "الكامل",
  "الليث",
  "القنفذة",
  "أضم",
  "بحرة",
  "تربة",
  "الخرمة",
  "رنية",
  "العرضيات",
  "ينبع",
  "العلا",
  "مهد الذهب",
  "الحناكية",
  "بدر",
  "خيبر",
  "وادي الفرع",
  "بريدة",
  "عنيزة",
  "الرس",
  "المذنب",
  "البكيرية",
  "البدائع",
  "الأسياح",
  "النبهانية",
  "عيون الجواء",
  "رياض الخبراء",
  "الشماسية",
  "الدمام",
  "الخبر",
  "الظهران",
  "الأحساء",
  "الهفوف",
  "المبرز",
  "الجبيل",
  "القطيف",
  "سيهات",
  "صفوى",
  "تاروت",
  "رأس تنورة",
  "بقيق",
  "النعيرية",
  "قرية العليا",
  "الخفجي",
  "حفر الباطن",
  "أبها",
  "خميس مشيط",
  "بيشة",
  "النماص",
  "محايل عسير",
  "ظهران الجنوب",
  "تثليث",
  "سراة عبيدة",
  "رجال ألمع",
  "أحد رفيدة",
  "المجاردة",
  "بلقرن",
  "تنومة",
  "بارق",
  "الوجه",
  "ضباء",
  "تيماء",
  "أملج",
  "حقل",
  "البدع",
  "بقعاء",
  "الغزالة",
  "الشنان",
  "موقق",
  "عرعر",
  "رفحاء",
  "طريف",
  "العويقيلة",
  "صبيا",
  "أبو عريش",
  "صامطة",
  "بيش",
  "الدرب",
  "فرسان",
  "ضمد",
  "أحد المسارحة",
  "العارضة",
  "الريث",
  "الدائر",
  "فيفاء",
  "شرورة",
  "حبونا",
  "بدر الجنوب",
  "يدمة",
  "ثار",
  "خباش",
  "بلجرشي",
  "المندق",
  "المخواة",
  "قلوة",
  "العقيق",
  "القرى",
  "سكاكا",
  "القريات",
  "دومة الجندل",
  "طبرجل"
];
