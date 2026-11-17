// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// The property-listings catalogue: every type a listing can be, and every
/// question each type asks.
///
/// This file is the single source of truth for the عقارات section. The publish
/// form is *generated* from it — pick a type, get that type's questions — and
/// the site's `webapp/src/lib/generated/propertySchema.ts` is a hand-written
/// mirror of it, pinned by a drift test on the web side. Change a key here and
/// the mirror must change in the same session, exactly like `AllCities` and
/// `geo.ts`.
///
/// ## Why a catalogue instead of forty form pages
///
/// A "property" here spans a bed in a shared room to a mall. The questions that
/// make a villa listing useful (floors, finishing, land vs built area) are
/// noise on a land parcel, and the land parcel's questions (plan number,
/// boundary lengths) are meaningless on a villa. Hard-coding a form per type
/// would be forty near-copies that drift; one declarative list per type keeps
/// the whole taxonomy reviewable in a single file.
///
/// ## What is stored where
///
/// Answers to these questions land in the document's `specs` map — bounded to
/// [kMaxSpecEntries] keys by the API (`maxProperties`, property-routes.ts).
/// Everything a *query* touches (city, type, offer, price, area) lives as a
/// top-level field on the document instead, where the API's schema validates
/// it. See `property_model.dart`.
library;

import '../catalogue/spec_field.dart';

// Re-exported so the twelve files that import `SpecField` and `SpecKind` from
// this catalogue keep working: the declarations moved, the import path did not
// have to.
export '../catalogue/spec_field.dart'
    show SpecField, SpecKind, specAnswerMissing, validateSpecField;


// ---------------------------------------------------------------- ceilings

/// Photo ceilings, enforced by the API (property-routes.ts) as well as the picker.
///
/// Ten where a sponsored ad gets four: a property listing is documentation —
/// rooms, facade, street, deed of its condition — and Saudi listing platforms
/// converge on 8–12. Three is the floor because a listing with one dark photo
/// is what the admin queue exists to bounce; better to refuse it at the form.
/// `wanted` listings (see [PropertyOfferGroup.wanted]) advertise a need, not a
/// property, and carry no photo floor.
const int kMaxPropertyImages = 10;
const int kMinPropertyImages = 3;

/// How long an approved listing runs before it must be renewed, in days.
///
/// Sixty where a sponsored ad gets thirty: an ad is a pitch and a listing is
/// inventory — apartments do not rent in a week — but property listings also
/// go stale in a way that quietly poisons a board ("متوفر" on something sold
/// in the spring). Expiry is enforced client-side by `Property.isExpired`
/// exactly as `SponsoredAd` does it, with no scheduled function behind it.
/// Renewal resubmits through review and demands a fresh REGA licence, because
/// the licence is per-advertisement.
const int kPropertyDurationDays = 60;

/// The `specs` map ceiling the API enforces (property-routes.ts). KEEP IN SYNC.
const int kMaxSpecEntries = 40;

// ---------------------------------------------------------------- groups

/// The top shelf of the taxonomy — the tab a browser reaches for first.
///
/// Persisted by `.name`, never by index, like every enum in this data layer.
enum PropertyGroup {
  residential,
  leisure,
  commercial,
  industrial,
  land,
  space,
  underConstruction;

  String get label {
    switch (this) {
      case PropertyGroup.residential:
        return 'سكني';
      case PropertyGroup.leisure:
        return 'ترفيهي وموسمي';
      case PropertyGroup.commercial:
        return 'تجاري';
      case PropertyGroup.industrial:
        return 'صناعي ولوجستي';
      case PropertyGroup.land:
        return 'أراضٍ';
      case PropertyGroup.space:
        return 'مواقف ومساحات';
      case PropertyGroup.underConstruction:
        return 'قيد الإنشاء';
    }
  }
}

PropertyGroup propertyGroupFrom(dynamic value) {
  final String raw = (value is String ? value : '').trim();
  for (final PropertyGroup group in PropertyGroup.values) {
    if (group.name == raw) return group;
  }
  return PropertyGroup.residential;
}

// ---------------------------------------------------------------- offers

/// The board's primary tab, and the equality filter every board query carries.
///
/// Saudi listing apps are navigated offer-first — للبيع / للإيجار — and making
/// the group an always-present filter is also what kept the Firestore
/// composite-index count at six instead of sixteen (`firestore.indexes.json`).
enum PropertyOfferGroup {
  sale,
  rent,

  /// A need, not a property: "أبحث عن شقة في حي النرجس". Exempt from the photo
  /// floor and the REGA ad licence — there is no advertisement of a property
  /// to license — and the API carries the same exemption (property-write.ts).
  wanted,
  other;

  String get label {
    switch (this) {
      case PropertyOfferGroup.sale:
        return 'للبيع';
      case PropertyOfferGroup.rent:
        return 'للإيجار';
      case PropertyOfferGroup.wanted:
        return 'مطلوب';
      case PropertyOfferGroup.other:
        return 'أخرى';
    }
  }
}

PropertyOfferGroup propertyOfferGroupFrom(dynamic value) {
  final String raw = (value is String ? value : '').trim();
  for (final PropertyOfferGroup group in PropertyOfferGroup.values) {
    if (group.name == raw) return group;
  }
  return PropertyOfferGroup.sale;
}

/// Every way a property can be offered. Persisted by `.name`.
///
/// Each offer rolls up to exactly one [PropertyOfferGroup], and the API
/// derives the group from the offer (property-write.ts) so a listing cannot claim
/// `offerType: sale` under the `rent` tab to dodge that tab's rules.
enum PropertyOfferType {
  sale,
  offPlanSale,
  auction,
  yearlyRent,
  monthlyRent,
  dailyRent,
  investment,
  keyMoney,
  wantedBuy,
  wantedRent,
  partnership;

  PropertyOfferGroup get group {
    switch (this) {
      case PropertyOfferType.sale:
      case PropertyOfferType.offPlanSale:
      case PropertyOfferType.auction:
        return PropertyOfferGroup.sale;
      case PropertyOfferType.yearlyRent:
      case PropertyOfferType.monthlyRent:
      case PropertyOfferType.dailyRent:
      case PropertyOfferType.investment:
      case PropertyOfferType.keyMoney:
        return PropertyOfferGroup.rent;
      case PropertyOfferType.wantedBuy:
      case PropertyOfferType.wantedRent:
        return PropertyOfferGroup.wanted;
      case PropertyOfferType.partnership:
        return PropertyOfferGroup.other;
    }
  }

  String get label {
    switch (this) {
      case PropertyOfferType.sale:
        return 'للبيع';
      case PropertyOfferType.offPlanSale:
        return 'بيع على الخارطة';
      case PropertyOfferType.auction:
        return 'مزاد';
      case PropertyOfferType.yearlyRent:
        return 'إيجار سنوي';
      case PropertyOfferType.monthlyRent:
        return 'إيجار شهري';
      case PropertyOfferType.dailyRent:
        return 'إيجار يومي';
      case PropertyOfferType.investment:
        return 'للاستثمار';
      case PropertyOfferType.keyMoney:
        return 'تقبيل (خلو)';
      case PropertyOfferType.wantedBuy:
        return 'مطلوب للشراء';
      case PropertyOfferType.wantedRent:
        return 'مطلوب للإيجار';
      case PropertyOfferType.partnership:
        return 'مشاركة / شراكة';
    }
  }

  /// The extra licence this offer demands, beyond the REGA ad licence, or
  /// `null` when none does.
  ///
  /// Daily rental needs the Ministry of Tourism's private-hospitality permit —
  /// unlicensed daily units are barred from listing platforms outright — and
  /// off-plan sales need a وافي licence. The form makes the field required and
  /// the admin checks it; the label is the question the form asks.
  String? get extraLicenceLabel {
    switch (this) {
      case PropertyOfferType.dailyRent:
        return 'رقم ترخيص مرفق الضيافة السياحي (وزارة السياحة)';
      case PropertyOfferType.offPlanSale:
        return 'رقم ترخيص البيع على الخارطة (وافي)';
      default:
        return null;
    }
  }

  /// What a viewer reads in place of that licence's number: a badge naming who
  /// licensed it (owner, 13 Nov 2026: «any licence don't show the number just
  /// show a badge as nafath licensed fal licensed and so on»).
  String? get extraLicenceBadge {
    switch (this) {
      case PropertyOfferType.dailyRent:
        return 'مرخّص من وزارة السياحة';
      case PropertyOfferType.offPlanSale:
        return 'مرخّص من وافي';
      default:
        return null;
    }
  }

  /// What the price field means under this offer. Drawn beside the amount on
  /// the card, the detail page and the form.
  String get priceUnitLabel {
    switch (this) {
      case PropertyOfferType.yearlyRent:
      case PropertyOfferType.investment:
        return 'ريال / سنويًا';
      case PropertyOfferType.monthlyRent:
        return 'ريال / شهريًا';
      case PropertyOfferType.dailyRent:
        return 'ريال / يوميًا';
      case PropertyOfferType.keyMoney:
        return 'ريال (تقبيل)';
      default:
        return 'ريال';
    }
  }
}

PropertyOfferType propertyOfferTypeFrom(dynamic value, {dynamic group}) {
  final String raw = (value is String ? value : '').trim();
  for (final PropertyOfferType type in PropertyOfferType.values) {
    if (type.name == raw) return type;
  }
  // An unrecognised offer type used to become `sale` outright, which is the
  // one wrong answer that reads as a correct one: a listing filtered into the
  // للإيجار tab rendered a للبيع chip, because the group is derived from the
  // type. Documents written by a newer build, by a seed, or by a migration
  // that has not landed here yet all take this path.
  //
  // The stored `offerGroup` is a second, independent record of the same fact,
  // and it is the field every board query filters on — so when the type is
  // unknown, honour the group and say less rather than say the opposite.
  final String rawGroup = (group is String ? group : '').trim();
  for (final PropertyOfferGroup g in PropertyOfferGroup.values) {
    if (g.name != rawGroup) continue;
    return PropertyOfferType.values.firstWhere(
      (PropertyOfferType t) => t.group == g,
      orElse: () => PropertyOfferType.sale,
    );
  }
  return PropertyOfferType.sale;
}

// ---------------------------------------------------------------- spec fields

// `SpecKind` and `SpecField` moved to `../catalogue/spec_field.dart` when the
// marketplace grew a catalogue of its own: the two catalogues share no
// questions, but they share the shape of a question, because `SpecFieldInput`
// renders any `SpecField` and a second identical class would mean a second
// identical widget. They are re-exported above, so every file that imports
// them from here still compiles unchanged.

// Shared questions, declared once and reused across types so two types can
// never ask the same thing with different keys.

const SpecField _rooms = SpecField(
    key: 'rooms', label: 'عدد الغرف', kind: SpecKind.integer,
    min: 0, max: 500, required: true);
const SpecField _bedrooms = SpecField(
    key: 'bedrooms', label: 'عدد غرف النوم', kind: SpecKind.integer,
    min: 0, max: 100, required: true);
const SpecField _livingRooms = SpecField(
    key: 'livingRooms', label: 'عدد الصالات', kind: SpecKind.integer,
    min: 0, max: 50);
const SpecField _majlis = SpecField(
    key: 'majlis', label: 'عدد المجالس', kind: SpecKind.integer,
    min: 0, max: 20);
const SpecField _bathrooms = SpecField(
    key: 'bathrooms', label: 'عدد دورات المياه', kind: SpecKind.integer,
    min: 0, max: 100, required: true);
const SpecField _kitchens = SpecField(
    key: 'kitchens', label: 'عدد المطابخ', kind: SpecKind.integer,
    min: 0, max: 20);
const SpecField _floorNumber = SpecField(
    key: 'floorNumber', label: 'رقم الدور', kind: SpecKind.integer,
    min: 0, max: 200, required: true);
const SpecField _buildingFloors = SpecField(
    key: 'buildingFloors', label: 'عدد أدوار المبنى', kind: SpecKind.integer,
    min: 1, max: 200);
const SpecField _floors = SpecField(
    key: 'floors', label: 'عدد الأدوار', kind: SpecKind.integer,
    min: 1, max: 200, required: true);
const SpecField _elevator = SpecField(
    key: 'elevator', label: 'مصعد', kind: SpecKind.boolean);
const SpecField _privateEntrance = SpecField(
    key: 'privateEntrance', label: 'مدخل خاص', kind: SpecKind.boolean);
const SpecField _parkingCount = SpecField(
    key: 'parkingCount', label: 'عدد المواقف', kind: SpecKind.integer,
    min: 0, max: 10000);
const SpecField _furnished = SpecField(
    key: 'furnished', label: 'التأثيث', kind: SpecKind.choice,
    options: <String>['غير مفروشة', 'مفروشة جزئيًا', 'مفروشة بالكامل']);
const SpecField _aircon = SpecField(
    key: 'aircon', label: 'التكييف', kind: SpecKind.choice,
    options: <String>['بدون', 'سبليت', 'مركزي', 'صحراوي', 'شباك']);
const SpecField _balcony = SpecField(
    key: 'balcony', label: 'شرفة / بلكونة', kind: SpecKind.boolean);
const SpecField _maidRoom = SpecField(
    key: 'maidRoom', label: 'غرفة خادمة', kind: SpecKind.boolean);
const SpecField _driverRoom = SpecField(
    key: 'driverRoom', label: 'غرفة سائق', kind: SpecKind.boolean);
const SpecField _facing = SpecField(
    key: 'facing', label: 'الواجهة', kind: SpecKind.choice,
    options: <String>[
      'شمالية', 'جنوبية', 'شرقية', 'غربية',
      'شمالية شرقية', 'شمالية غربية', 'جنوبية شرقية', 'جنوبية غربية',
    ]);
const SpecField _streetWidth = SpecField(
    key: 'streetWidth', label: 'عرض الشارع', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 200);
const SpecField _streetsCount = SpecField(
    key: 'streetsCount', label: 'عدد الشوارع', kind: SpecKind.integer,
    min: 0, max: 4);
const SpecField _separateMeter = SpecField(
    key: 'separateMeter', label: 'عداد كهرباء مستقل', kind: SpecKind.boolean);
const SpecField _roofRights = SpecField(
    key: 'roofRights', label: 'حق استخدام السطح', kind: SpecKind.boolean);
const SpecField _landArea = SpecField(
    key: 'landArea', label: 'مساحة الأرض', kind: SpecKind.decimal,
    unit: 'م²', min: 1, max: 10000000);
const SpecField _builtArea = SpecField(
    key: 'builtArea', label: 'مساحة البناء', kind: SpecKind.decimal,
    unit: 'م²', min: 1, max: 10000000);
const SpecField _annexesCount = SpecField(
    key: 'annexesCount', label: 'عدد الملاحق', kind: SpecKind.integer,
    min: 0, max: 50);
const SpecField _pool = SpecField(
    key: 'pool', label: 'مسبح', kind: SpecKind.boolean);
const SpecField _garden = SpecField(
    key: 'garden', label: 'حديقة', kind: SpecKind.boolean);
const SpecField _basement = SpecField(
    key: 'basement', label: 'قبو', kind: SpecKind.boolean);
const SpecField _internalStairs = SpecField(
    key: 'internalStairs', label: 'درج داخلي', kind: SpecKind.boolean);
const SpecField _finishing = SpecField(
    key: 'finishing', label: 'التشطيب', kind: SpecKind.choice,
    options: <String>['عظم', 'تشطيب عادي', 'لوكس', 'سوبر لوكس'],
    required: true);
const SpecField _buildingPermit = SpecField(
    key: 'buildingPermit', label: 'رقم رخصة البناء', kind: SpecKind.text);
const SpecField _apartmentsCount = SpecField(
    key: 'apartmentsCount', label: 'عدد الشقق', kind: SpecKind.integer,
    min: 0, max: 5000, required: true);
const SpecField _shopsCount = SpecField(
    key: 'shopsCount', label: 'عدد المحلات', kind: SpecKind.integer,
    min: 0, max: 5000);
const SpecField _elevatorsCount = SpecField(
    key: 'elevatorsCount', label: 'عدد المصاعد', kind: SpecKind.integer,
    min: 0, max: 100);
const SpecField _annualIncome = SpecField(
    key: 'annualIncome', label: 'الدخل السنوي', kind: SpecKind.decimal,
    unit: 'ريال', min: 0, max: 100000000000);
const SpecField _occupancyRate = SpecField(
    key: 'occupancyRate', label: 'نسبة الإشغال', kind: SpecKind.decimal,
    unit: '٪', min: 0, max: 100);
const SpecField _ceilingHeight = SpecField(
    key: 'ceilingHeight', label: 'ارتفاع السقف', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 100);
const SpecField _frontageWidth = SpecField(
    key: 'frontageWidth', label: 'عرض الواجهة', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 500);
const SpecField _capacity = SpecField(
    key: 'capacity', label: 'السعة (أشخاص)', kind: SpecKind.integer,
    min: 1, max: 100000);
const SpecField _mezzanine = SpecField(
    key: 'mezzanine', label: 'ميزانين', kind: SpecKind.boolean);

// ---------------------------------------------------------------- catalogue

/// One property type: its Arabic name, its group, and its questions.
class PropertyTypeSpec {
  const PropertyTypeSpec({
    required this.key,
    required this.label,
    required this.group,
    required this.fields,
    this.offerTypes = PropertyOfferType.values,
  });

  /// The stored `propertyType` value and the mirror's key. Stable forever.
  final String key;

  final String label;
  final PropertyGroup group;

  /// The questions, asked in this order after the common block.
  final List<SpecField> fields;

  /// Which offers make sense for this type. A bed space is not sold at
  /// auction; a land parcel has no daily rent. The form only shows these.
  final List<PropertyOfferType> offerTypes;
}

/// Offers that fit anything habitable.
const List<PropertyOfferType> _residentialOffers = <PropertyOfferType>[
  PropertyOfferType.sale,
  PropertyOfferType.yearlyRent,
  PropertyOfferType.monthlyRent,
  PropertyOfferType.dailyRent,
  PropertyOfferType.investment,
  PropertyOfferType.auction,
  PropertyOfferType.wantedBuy,
  PropertyOfferType.wantedRent,
  PropertyOfferType.partnership,
];

/// Offers that fit commercial premises (adds تقبيل, drops daily rent).
const List<PropertyOfferType> _commercialOffers = <PropertyOfferType>[
  PropertyOfferType.sale,
  PropertyOfferType.yearlyRent,
  PropertyOfferType.monthlyRent,
  PropertyOfferType.investment,
  PropertyOfferType.keyMoney,
  PropertyOfferType.auction,
  PropertyOfferType.wantedBuy,
  PropertyOfferType.wantedRent,
  PropertyOfferType.partnership,
];

/// Offers that fit land.
const List<PropertyOfferType> _landOffers = <PropertyOfferType>[
  PropertyOfferType.sale,
  PropertyOfferType.yearlyRent,
  PropertyOfferType.investment,
  PropertyOfferType.auction,
  PropertyOfferType.offPlanSale,
  PropertyOfferType.wantedBuy,
  PropertyOfferType.wantedRent,
  PropertyOfferType.partnership,
];

/// Offers for short-stay leisure stock (daily first — it is the common case).
const List<PropertyOfferType> _leisureOffers = <PropertyOfferType>[
  PropertyOfferType.dailyRent,
  PropertyOfferType.monthlyRent,
  PropertyOfferType.yearlyRent,
  PropertyOfferType.sale,
  PropertyOfferType.investment,
  PropertyOfferType.auction,
  PropertyOfferType.wantedBuy,
  PropertyOfferType.wantedRent,
  PropertyOfferType.partnership,
];

// Apartment-shaped questions, shared by شقة / دور / استوديو / ملحق / شقة فندقية.
const List<SpecField> _apartmentFields = <SpecField>[
  _rooms, _livingRooms, _bathrooms, _kitchens,
  _floorNumber, _buildingFloors, _elevator, _privateEntrance, _parkingCount,
  _furnished, _aircon, _balcony, _maidRoom, _driverRoom,
  _facing, _streetWidth, _separateMeter, _roofRights,
];

// Villa-shaped questions, shared by فيلا / دوبلكس / بيت / قصر.
const List<SpecField> _villaFields = <SpecField>[
  _floors, _rooms, _majlis, _livingRooms, _bathrooms, _kitchens,
  _landArea, _builtArea, _annexesCount, _maidRoom, _driverRoom,
  _pool, _elevator, _garden, _basement, _internalStairs,
  _parkingCount, _finishing, _buildingPermit,
  _streetsCount, _streetWidth, _facing, _furnished, _aircon,
];

// Building-shaped questions, shared by عمارة سكنية / تجارية / برج.
const List<SpecField> _buildingFields = <SpecField>[
  _floors, _apartmentsCount, _shopsCount, _elevatorsCount,
  _annualIncome, _occupancyRate, _separateMeter, _parkingCount,
  _landArea, _builtArea, _streetsCount, _streetWidth, _facing, _finishing,
];

// Land-shaped questions, shared by every أرض and the block/مخطط.
const List<SpecField> _landFields = <SpecField>[
  SpecField(key: 'planNumber', label: 'رقم المخطط', kind: SpecKind.text),
  SpecField(key: 'parcelNumber', label: 'رقم القطعة', kind: SpecKind.text),
  SpecField(
      key: 'northLength', label: 'طول الحد الشمالي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000),
  SpecField(
      key: 'southLength', label: 'طول الحد الجنوبي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000),
  SpecField(
      key: 'eastLength', label: 'طول الحد الشرقي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000),
  SpecField(
      key: 'westLength', label: 'طول الحد الغربي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000),
  _streetsCount, _streetWidth, _facing,
  SpecField(key: 'levelled', label: 'مستوية', kind: SpecKind.boolean),
  SpecField(key: 'walled', label: 'مسوّرة', kind: SpecKind.boolean),
  SpecField(key: 'approvedPlan', label: 'مخطط معتمد', kind: SpecKind.boolean),
  SpecField(
      key: 'buildRatio', label: 'نسبة البناء المسموحة', kind: SpecKind.decimal,
      unit: '٪', min: 0, max: 100),
  SpecField(
      key: 'allowedFloors', label: 'عدد الأدوار المسموح', kind: SpecKind.integer,
      min: 0, max: 200),
  SpecField(
      key: 'deedType', label: 'نوع الصك', kind: SpecKind.choice,
      options: <String>['إلكتروني', 'موحّد', 'زراعي', 'حجة استحكام', 'غير ذلك']),
];

// Rest-house-shaped questions, shared by استراحة / شاليه / مخيم.
const List<SpecField> _restHouseFields = <SpecField>[
  _capacity, _bedrooms, _bathrooms,
  SpecField(key: 'heatedPool', label: 'مسبح مدفأ', kind: SpecKind.boolean),
  _pool,
  SpecField(key: 'playground', label: 'ملعب', kind: SpecKind.boolean),
  SpecField(key: 'sittingAreas', label: 'جلسات خارجية', kind: SpecKind.boolean),
  _kitchens, _parkingCount, _aircon,
  SpecField(
      key: 'weekendPrice', label: 'سعر نهاية الأسبوع', kind: SpecKind.decimal,
      unit: 'ريال', min: 0, max: 10000000),
  SpecField(
      key: 'holidayPrice', label: 'سعر أيام الأعياد والإجازات',
      kind: SpecKind.decimal, unit: 'ريال', min: 0, max: 10000000),
];

// Warehouse-shaped questions, shared by مستودع / مصنع / ورشة / حظيرة.
const List<SpecField> _industrialFields = <SpecField>[
  _ceilingHeight,
  SpecField(
      key: 'doorsCount', label: 'عدد الأبواب', kind: SpecKind.integer,
      min: 0, max: 100),
  SpecField(
      key: 'floorType', label: 'نوع الأرضية', kind: SpecKind.choice,
      options: <String>['خرسانة', 'إيبوكسي', 'بلاط', 'ترابية', 'أخرى']),
  SpecField(key: 'loadingYard', label: 'ساحة تحميل', kind: SpecKind.boolean),
  SpecField(key: 'officeAnnex', label: 'مكتب ملحق', kind: SpecKind.boolean),
  SpecField(
      key: 'threePhasePower', label: 'كهرباء ثلاثية الأطوار',
      kind: SpecKind.boolean),
  SpecField(
      key: 'powerCapacity', label: 'القدرة الكهربائية', kind: SpecKind.decimal,
      unit: 'ك.ف.أ', min: 0, max: 100000),
  SpecField(key: 'coldStorage', label: 'تبريد / تجميد', kind: SpecKind.boolean),
  SpecField(
      key: 'industrialLicense', label: 'رقم الرخصة الصناعية',
      kind: SpecKind.text),
  SpecField(
      key: 'highwayDistance', label: 'المسافة لأقرب طريق رئيسي',
      kind: SpecKind.decimal, unit: 'كم', min: 0, max: 1000),
];

/// The catalogue itself. Keyed by [PropertyTypeSpec.key]; iteration order is
/// display order inside each group's grid.
///
/// **Append-only in both key and option strings** — stored documents point at
/// these — but labels may be reworded and fields may be added freely.
const Map<String, PropertyTypeSpec> kPropertyTypes = <String, PropertyTypeSpec>{
  // ------------------------------------------------------------- residential
  'apartment': PropertyTypeSpec(
    key: 'apartment', label: 'شقة', group: PropertyGroup.residential,
    fields: _apartmentFields, offerTypes: _residentialOffers,
  ),
  'floor': PropertyTypeSpec(
    key: 'floor', label: 'دور', group: PropertyGroup.residential,
    fields: _apartmentFields, offerTypes: _residentialOffers,
  ),
  'villa': PropertyTypeSpec(
    key: 'villa', label: 'فيلا', group: PropertyGroup.residential,
    fields: _villaFields, offerTypes: _residentialOffers,
  ),
  'duplex': PropertyTypeSpec(
    key: 'duplex', label: 'دوبلكس', group: PropertyGroup.residential,
    fields: _villaFields, offerTypes: _residentialOffers,
  ),
  'traditionalHouse': PropertyTypeSpec(
    key: 'traditionalHouse', label: 'بيت شعبي',
    group: PropertyGroup.residential,
    fields: _villaFields, offerTypes: _residentialOffers,
  ),
  'palace': PropertyTypeSpec(
    key: 'palace', label: 'قصر', group: PropertyGroup.residential,
    fields: _villaFields, offerTypes: _residentialOffers,
  ),
  'residentialBuilding': PropertyTypeSpec(
    key: 'residentialBuilding', label: 'عمارة سكنية',
    group: PropertyGroup.residential,
    fields: _buildingFields, offerTypes: _commercialOffers,
  ),
  'annex': PropertyTypeSpec(
    key: 'annex', label: 'ملحق / روف', group: PropertyGroup.residential,
    fields: _apartmentFields, offerTypes: _residentialOffers,
  ),
  'studio': PropertyTypeSpec(
    key: 'studio', label: 'استوديو', group: PropertyGroup.residential,
    fields: _apartmentFields, offerTypes: _residentialOffers,
  ),
  'room': PropertyTypeSpec(
    key: 'room', label: 'غرفة', group: PropertyGroup.residential,
    fields: <SpecField>[
      SpecField(
          key: 'sharingType', label: 'نوع السكن', kind: SpecKind.choice,
          options: <String>['غرفة خاصة', 'غرفة مشتركة'], required: true),
      SpecField(
          key: 'allowedOccupants', label: 'المسموح', kind: SpecKind.choice,
          options: <String>['عوائل', 'عزّاب', 'عازبات', 'الجميع'],
          required: true),
      SpecField(
          key: 'privateBathroom', label: 'دورة مياه خاصة',
          kind: SpecKind.boolean),
      SpecField(key: 'mealsIncluded', label: 'وجبات', kind: SpecKind.boolean),
      SpecField(key: 'internet', label: 'إنترنت', kind: SpecKind.boolean),
      _furnished, _aircon, _floorNumber, _privateEntrance,
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.yearlyRent,
      PropertyOfferType.monthlyRent,
      PropertyOfferType.dailyRent,
      PropertyOfferType.wantedRent,
    ],
  ),
  'bedSpace': PropertyTypeSpec(
    key: 'bedSpace', label: 'سرير في سكن مشترك',
    group: PropertyGroup.residential,
    fields: <SpecField>[
      SpecField(
          key: 'bedsInRoom', label: 'عدد الأسرّة في الغرفة',
          kind: SpecKind.integer, min: 1, max: 50, required: true),
      SpecField(
          key: 'allowedOccupants', label: 'المسموح', kind: SpecKind.choice,
          options: <String>['عوائل', 'عزّاب', 'عازبات', 'الجميع'],
          required: true),
      SpecField(
          key: 'privateBathroom', label: 'دورة مياه خاصة',
          kind: SpecKind.boolean),
      SpecField(key: 'mealsIncluded', label: 'وجبات', kind: SpecKind.boolean),
      SpecField(key: 'internet', label: 'إنترنت', kind: SpecKind.boolean),
      _aircon,
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.monthlyRent,
      PropertyOfferType.dailyRent,
      PropertyOfferType.yearlyRent,
      PropertyOfferType.wantedRent,
    ],
  ),
  'hotelApartment': PropertyTypeSpec(
    key: 'hotelApartment', label: 'شقة فندقية',
    group: PropertyGroup.residential,
    fields: <SpecField>[
      _rooms, _bathrooms, _furnished, _aircon, _floorNumber, _elevator,
      _parkingCount,
      SpecField(
          key: 'tourismLicense', label: 'رقم الترخيص السياحي',
          kind: SpecKind.text),
      SpecField(key: 'reception', label: 'استقبال', kind: SpecKind.boolean),
      SpecField(key: 'housekeeping', label: 'تنظيف دوري', kind: SpecKind.boolean),
    ],
    offerTypes: _leisureOffers,
  ),
  'compound': PropertyTypeSpec(
    key: 'compound', label: 'مجمع سكني (كمباوند)',
    group: PropertyGroup.residential,
    fields: <SpecField>[
      SpecField(
          key: 'unitsCount', label: 'عدد الوحدات', kind: SpecKind.integer,
          min: 1, max: 10000, required: true),
      SpecField(
          key: 'unitTypes', label: 'أنواع الوحدات', kind: SpecKind.multiChoice,
          options: <String>['فلل', 'شقق', 'دوبلكس', 'تاون هاوس', 'استوديوهات']),
      SpecField(
          key: 'amenities', label: 'المرافق', kind: SpecKind.multiChoice,
          options: <String>[
            'مسبح', 'نادي رياضي', 'ملاعب', 'حديقة', 'أمن 24 ساعة',
            'مواقف مظللة', 'صالة مناسبات', 'مسجد', 'سوبرماركت',
          ]),
      _annualIncome, _occupancyRate, _landArea, _builtArea,
    ],
    offerTypes: _commercialOffers,
  ),

  // ----------------------------------------------------------------- leisure
  'restHouse': PropertyTypeSpec(
    key: 'restHouse', label: 'استراحة', group: PropertyGroup.leisure,
    fields: _restHouseFields, offerTypes: _leisureOffers,
  ),
  'chalet': PropertyTypeSpec(
    key: 'chalet', label: 'شاليه', group: PropertyGroup.leisure,
    fields: _restHouseFields, offerTypes: _leisureOffers,
  ),
  'camp': PropertyTypeSpec(
    key: 'camp', label: 'مخيم', group: PropertyGroup.leisure,
    fields: <SpecField>[
      _capacity,
      SpecField(
          key: 'tentsCount', label: 'عدد الخيام / الأجنحة',
          kind: SpecKind.integer, min: 0, max: 500),
      SpecField(key: 'power', label: 'كهرباء / مولد', kind: SpecKind.boolean),
      SpecField(key: 'water', label: 'ماء', kind: SpecKind.boolean),
      _bathrooms,
      SpecField(key: 'sittingAreas', label: 'جلسات خارجية', kind: SpecKind.boolean),
      SpecField(
          key: 'weekendPrice', label: 'سعر نهاية الأسبوع',
          kind: SpecKind.decimal, unit: 'ريال', min: 0, max: 10000000),
    ],
    offerTypes: _leisureOffers,
  ),
  'farm': PropertyTypeSpec(
    key: 'farm', label: 'مزرعة', group: PropertyGroup.leisure,
    fields: <SpecField>[
      _landArea,
      SpecField(
          key: 'plantedArea', label: 'المساحة المزروعة', kind: SpecKind.decimal,
          unit: 'م²', min: 0, max: 10000000),
      SpecField(key: 'well', label: 'بئر', kind: SpecKind.boolean),
      SpecField(
          key: 'wellLicense', label: 'رقم رخصة البئر', kind: SpecKind.text),
      SpecField(key: 'pump', label: 'مضخة', kind: SpecKind.boolean),
      SpecField(
          key: 'palmsCount', label: 'عدد النخيل', kind: SpecKind.integer,
          min: 0, max: 1000000),
      SpecField(
          key: 'treesCount', label: 'عدد الأشجار', kind: SpecKind.integer,
          min: 0, max: 1000000),
      SpecField(key: 'power', label: 'كهرباء / مولد', kind: SpecKind.boolean),
      SpecField(key: 'housing', label: 'سكن داخل المزرعة', kind: SpecKind.boolean),
      SpecField(key: 'walled', label: 'مسوّرة', kind: SpecKind.boolean),
      SpecField(key: 'barns', label: 'حظائر مواشي', kind: SpecKind.boolean),
    ],
    offerTypes: _leisureOffers,
  ),

  // -------------------------------------------------------------- commercial
  'shop': PropertyTypeSpec(
    key: 'shop', label: 'محل تجاري', group: PropertyGroup.commercial,
    fields: <SpecField>[
      _frontageWidth, _ceilingHeight, _mezzanine,
      SpecField(
          key: 'locationKind', label: 'موقع المحل', kind: SpecKind.choice,
          options: <String>['شارع تجاري', 'داخل مول', 'ممر تجاري', 'حي سكني']),
      SpecField(
          key: 'permittedActivity', label: 'النشاط المسموح',
          kind: SpecKind.text),
      SpecField(key: 'hasBathroom', label: 'دورة مياه', kind: SpecKind.boolean),
      SpecField(key: 'hasStorage', label: 'مستودع ملحق', kind: SpecKind.boolean),
      SpecField(
          key: 'municipalLicense', label: 'رقم الرخصة البلدية',
          kind: SpecKind.text),
      SpecField(
          key: 'currentLeaseEnd', label: 'نهاية عقد الإيجار الحالي',
          kind: SpecKind.text),
      _aircon,
    ],
    offerTypes: _commercialOffers,
  ),
  'showroom': PropertyTypeSpec(
    key: 'showroom', label: 'معرض', group: PropertyGroup.commercial,
    fields: <SpecField>[
      _frontageWidth, _ceilingHeight, _mezzanine,
      SpecField(
          key: 'permittedActivity', label: 'النشاط المسموح',
          kind: SpecKind.text),
      SpecField(key: 'hasBathroom', label: 'دورة مياه', kind: SpecKind.boolean),
      SpecField(key: 'hasStorage', label: 'مستودع ملحق', kind: SpecKind.boolean),
      _parkingCount, _aircon, _streetWidth,
    ],
    offerTypes: _commercialOffers,
  ),
  'office': PropertyTypeSpec(
    key: 'office', label: 'مكتب', group: PropertyGroup.commercial,
    fields: <SpecField>[
      _floorNumber, _rooms, _bathrooms, _furnished, _elevator, _parkingCount,
      SpecField(
          key: 'sharedServices', label: 'خدمات مشتركة (استقبال، اجتماعات)',
          kind: SpecKind.boolean),
      SpecField(
          key: 'businessCenter', label: 'داخل مركز أعمال',
          kind: SpecKind.boolean),
      _aircon,
    ],
    offerTypes: _commercialOffers,
  ),
  'mall': PropertyTypeSpec(
    key: 'mall', label: 'مركز تجاري (مول)', group: PropertyGroup.commercial,
    fields: <SpecField>[
      SpecField(
          key: 'unitsCount', label: 'عدد المحلات', kind: SpecKind.integer,
          min: 1, max: 10000, required: true),
      SpecField(
          key: 'leasableArea', label: 'المساحة القابلة للتأجير',
          kind: SpecKind.decimal, unit: 'م²', min: 0, max: 10000000),
      _floors, _parkingCount, _occupancyRate, _annualIncome, _elevatorsCount,
      SpecField(
          key: 'anchorTenants', label: 'مستأجر رئيسي', kind: SpecKind.text),
    ],
    offerTypes: _commercialOffers,
  ),
  'commercialBuilding': PropertyTypeSpec(
    key: 'commercialBuilding', label: 'عمارة تجارية',
    group: PropertyGroup.commercial,
    fields: _buildingFields, offerTypes: _commercialOffers,
  ),
  'tower': PropertyTypeSpec(
    key: 'tower', label: 'برج', group: PropertyGroup.commercial,
    fields: _buildingFields, offerTypes: _commercialOffers,
  ),
  'hotel': PropertyTypeSpec(
    key: 'hotel', label: 'فندق', group: PropertyGroup.commercial,
    fields: <SpecField>[
      SpecField(
          key: 'roomsCount', label: 'عدد الغرف', kind: SpecKind.integer,
          min: 1, max: 10000, required: true),
      SpecField(
          key: 'starRating', label: 'التصنيف', kind: SpecKind.choice,
          options: <String>['نجمة', 'نجمتان', '3 نجوم', '4 نجوم', '5 نجوم']),
      SpecField(
          key: 'tourismLicense', label: 'رقم الترخيص السياحي',
          kind: SpecKind.text),
      _floors, _elevatorsCount, _parkingCount, _occupancyRate, _annualIncome,
      SpecField(key: 'restaurant', label: 'مطعم', kind: SpecKind.boolean),
    ],
    offerTypes: _commercialOffers,
  ),
  'restaurant': PropertyTypeSpec(
    key: 'restaurant', label: 'مطعم / كافيه', group: PropertyGroup.commercial,
    fields: <SpecField>[
      _capacity, _frontageWidth,
      SpecField(
          key: 'equippedKitchen', label: 'مطبخ مجهز', kind: SpecKind.boolean),
      SpecField(key: 'outdoorSeating', label: 'جلسات خارجية', kind: SpecKind.boolean),
      SpecField(
          key: 'municipalLicense', label: 'رقم الرخصة البلدية',
          kind: SpecKind.text),
      SpecField(key: 'hasStorage', label: 'مستودع ملحق', kind: SpecKind.boolean),
      _parkingCount, _aircon,
    ],
    offerTypes: _commercialOffers,
  ),
  'weddingHall': PropertyTypeSpec(
    key: 'weddingHall', label: 'قاعة أفراح ومناسبات',
    group: PropertyGroup.commercial,
    fields: <SpecField>[
      _capacity,
      SpecField(
          key: 'hallsCount', label: 'عدد القاعات', kind: SpecKind.integer,
          min: 1, max: 50),
      SpecField(
          key: 'equippedKitchen', label: 'مطبخ مجهز', kind: SpecKind.boolean),
      _parkingCount,
      SpecField(
          key: 'municipalLicense', label: 'رقم الرخصة البلدية',
          kind: SpecKind.text),
      _aircon,
    ],
    offerTypes: _commercialOffers,
  ),
  'gasStation': PropertyTypeSpec(
    key: 'gasStation', label: 'محطة وقود', group: PropertyGroup.commercial,
    fields: <SpecField>[
      SpecField(
          key: 'pumpsCount', label: 'عدد المضخات', kind: SpecKind.integer,
          min: 0, max: 100),
      SpecField(key: 'hasStore', label: 'سوبرماركت', kind: SpecKind.boolean),
      SpecField(key: 'hasWorkshop', label: 'ورشة / مغسلة', kind: SpecKind.boolean),
      _annualIncome, _landArea, _streetsCount,
      SpecField(
          key: 'operatingCompany', label: 'الشركة المشغلة', kind: SpecKind.text),
    ],
    offerTypes: _commercialOffers,
  ),
  'gym': PropertyTypeSpec(
    key: 'gym', label: 'صالة رياضية', group: PropertyGroup.commercial,
    fields: <SpecField>[
      _capacity, _bathrooms,
      SpecField(key: 'equipped', label: 'مجهزة بالأجهزة', kind: SpecKind.boolean),
      SpecField(key: 'sauna', label: 'ساونا / سباحة', kind: SpecKind.boolean),
      _parkingCount, _aircon,
    ],
    offerTypes: _commercialOffers,
  ),
  'clinic': PropertyTypeSpec(
    key: 'clinic', label: 'عيادة / مجمع طبي', group: PropertyGroup.commercial,
    fields: <SpecField>[
      _rooms, _bathrooms, _floorNumber, _elevator, _parkingCount,
      SpecField(
          key: 'healthLicense', label: 'رقم الترخيص الصحي',
          kind: SpecKind.text),
      SpecField(key: 'reception', label: 'استقبال', kind: SpecKind.boolean),
      _aircon,
    ],
    offerTypes: _commercialOffers,
  ),
  'school': PropertyTypeSpec(
    key: 'school', label: 'مدرسة / حضانة', group: PropertyGroup.commercial,
    fields: <SpecField>[
      SpecField(
          key: 'classroomsCount', label: 'عدد الفصول', kind: SpecKind.integer,
          min: 1, max: 500),
      _capacity, _floors, _landArea,
      SpecField(key: 'playground', label: 'ملعب / فناء', kind: SpecKind.boolean),
      SpecField(
          key: 'educationLicense', label: 'رقم ترخيص التعليم',
          kind: SpecKind.text),
      _parkingCount, _aircon,
    ],
    offerTypes: _commercialOffers,
  ),

  // -------------------------------------------------------------- industrial
  'warehouse': PropertyTypeSpec(
    key: 'warehouse', label: 'مستودع', group: PropertyGroup.industrial,
    fields: _industrialFields, offerTypes: _commercialOffers,
  ),
  'workshop': PropertyTypeSpec(
    key: 'workshop', label: 'ورشة', group: PropertyGroup.industrial,
    fields: _industrialFields, offerTypes: _commercialOffers,
  ),
  'factory': PropertyTypeSpec(
    key: 'factory', label: 'مصنع', group: PropertyGroup.industrial,
    fields: _industrialFields, offerTypes: _commercialOffers,
  ),
  'storageUnit': PropertyTypeSpec(
    key: 'storageUnit', label: 'مخزن', group: PropertyGroup.industrial,
    fields: <SpecField>[
      _ceilingHeight,
      SpecField(key: 'groundFloor', label: 'دور أرضي', kind: SpecKind.boolean),
      SpecField(key: 'ventilated', label: 'تهوية', kind: SpecKind.boolean),
      _separateMeter,
    ],
    offerTypes: _commercialOffers,
  ),
  'shed': PropertyTypeSpec(
    key: 'shed', label: 'حظيرة / سقيفة', group: PropertyGroup.industrial,
    fields: <SpecField>[
      _ceilingHeight,
      SpecField(key: 'covered', label: 'مسقوفة بالكامل', kind: SpecKind.boolean),
      SpecField(key: 'walled', label: 'مسوّرة', kind: SpecKind.boolean),
      SpecField(key: 'water', label: 'ماء', kind: SpecKind.boolean),
      SpecField(key: 'power', label: 'كهرباء', kind: SpecKind.boolean),
    ],
    offerTypes: _commercialOffers,
  ),

  // -------------------------------------------------------------------- land
  'residentialLand': PropertyTypeSpec(
    key: 'residentialLand', label: 'أرض سكنية', group: PropertyGroup.land,
    fields: _landFields, offerTypes: _landOffers,
  ),
  'commercialLand': PropertyTypeSpec(
    key: 'commercialLand', label: 'أرض تجارية', group: PropertyGroup.land,
    fields: _landFields, offerTypes: _landOffers,
  ),
  'industrialLand': PropertyTypeSpec(
    key: 'industrialLand', label: 'أرض صناعية', group: PropertyGroup.land,
    fields: _landFields, offerTypes: _landOffers,
  ),
  'agriculturalLand': PropertyTypeSpec(
    key: 'agriculturalLand', label: 'أرض زراعية', group: PropertyGroup.land,
    fields: _landFields, offerTypes: _landOffers,
  ),
  'landBlock': PropertyTypeSpec(
    key: 'landBlock', label: 'مخطط / بلوك أراضٍ', group: PropertyGroup.land,
    fields: <SpecField>[
      SpecField(
          key: 'parcelsCount', label: 'عدد القطع', kind: SpecKind.integer,
          min: 1, max: 100000, required: true),
      SpecField(key: 'planNumber', label: 'رقم المخطط', kind: SpecKind.text),
      SpecField(key: 'approvedPlan', label: 'مخطط معتمد', kind: SpecKind.boolean),
      SpecField(
          key: 'servicesReady', label: 'الخدمات واصلة',
          kind: SpecKind.boolean),
      _streetsCount,
    ],
    offerTypes: _landOffers,
  ),

  // ------------------------------------------------------------------- space
  'parking': PropertyTypeSpec(
    key: 'parking', label: 'موقف / كراج', group: PropertyGroup.space,
    fields: <SpecField>[
      SpecField(
          key: 'carsCount', label: 'عدد السيارات', kind: SpecKind.integer,
          min: 1, max: 10000, required: true),
      SpecField(key: 'covered', label: 'مغطّى', kind: SpecKind.boolean),
      SpecField(
          key: 'entranceHeight', label: 'ارتفاع المدخل', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 20),
      SpecField(key: 'guarded', label: 'حراسة', kind: SpecKind.boolean),
    ],
    offerTypes: _commercialOffers,
  ),
  'rooftop': PropertyTypeSpec(
    key: 'rooftop', label: 'سطح للإيجار', group: PropertyGroup.space,
    fields: <SpecField>[
      SpecField(
          key: 'permittedActivity', label: 'الاستخدام المسموح',
          kind: SpecKind.text),
      SpecField(key: 'power', label: 'كهرباء', kind: SpecKind.boolean),
      SpecField(key: 'water', label: 'ماء', kind: SpecKind.boolean),
      _privateEntrance,
    ],
    offerTypes: _commercialOffers,
  ),
  'adSpace': PropertyTypeSpec(
    key: 'adSpace', label: 'مساحة إعلانية', group: PropertyGroup.space,
    fields: <SpecField>[
      SpecField(
          key: 'boardWidth', label: 'عرض اللوحة', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 200),
      SpecField(
          key: 'boardHeight', label: 'ارتفاع اللوحة', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 200),
      SpecField(key: 'lit', label: 'مضاءة', kind: SpecKind.boolean),
      SpecField(
          key: 'trafficNotes', label: 'وصف الموقع والحركة',
          kind: SpecKind.text),
    ],
    offerTypes: _commercialOffers,
  ),

  // ------------------------------------------------------- under construction
  'offPlanProject': PropertyTypeSpec(
    key: 'offPlanProject', label: 'مشروع على الخارطة',
    group: PropertyGroup.underConstruction,
    fields: <SpecField>[
      SpecField(
          key: 'developer', label: 'المطوّر العقاري', kind: SpecKind.text,
          required: true),
      SpecField(
          key: 'unitsCount', label: 'عدد الوحدات', kind: SpecKind.integer,
          min: 1, max: 100000),
      SpecField(
          key: 'unitTypes', label: 'أنواع الوحدات', kind: SpecKind.multiChoice,
          options: <String>['فلل', 'شقق', 'دوبلكس', 'تاون هاوس', 'أراضٍ']),
      SpecField(
          key: 'deliveryDate', label: 'تاريخ التسليم المتوقع',
          kind: SpecKind.text),
      SpecField(
          key: 'paymentPlan', label: 'خطة السداد', kind: SpecKind.text),
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.offPlanSale,
      PropertyOfferType.sale,
      PropertyOfferType.partnership,
      PropertyOfferType.wantedBuy,
    ],
  ),
  'shellStructure': PropertyTypeSpec(
    key: 'shellStructure', label: 'عظم (هيكل إنشائي)',
    group: PropertyGroup.underConstruction,
    fields: <SpecField>[
      SpecField(
          key: 'completionRatio', label: 'نسبة الإنجاز', kind: SpecKind.decimal,
          unit: '٪', min: 0, max: 100),
      SpecField(
          key: 'completedFloors', label: 'الأدوار المنجزة',
          kind: SpecKind.integer, min: 0, max: 200),
      _buildingPermit, _landArea, _builtArea, _floors, _streetsCount, _facing,
    ],
    offerTypes: _landOffers,
  ),
};

// -------------------------------------------------------------- common block

/// «حالة العقار», asked only of types that are BUILT.
///
/// Owner decision Q, «Buildings and units only»: جديد / مستعمل / تحت الإنشاء /
/// عظم has no true answer for a plot of land, a parking bay or an advertising
/// hoarding, and the field is `required`, so an honest seller had to pick
/// something false to submit at all. It is keyed on the group rather than on
/// the three types the decision named, because the label chosen says what DOES
/// state a condition — and `space` holds one more type nobody named, rooftop
/// (سطح للإيجار), which is no more a building than a parking bay is.
///
/// This is a FORM rule and not a constraint: `properties.specs` is jsonb with a
/// key-count cap, no migration validates it against this catalogue, and the
/// database will still accept a `condition` on a land advert. Making it refuse
/// one is separate work that nothing here begins.
const List<SpecField> kBuiltFields = <SpecField>[
  SpecField(
      key: 'condition', label: 'حالة العقار', kind: SpecKind.choice,
      options: <String>['جديد', 'مستعمل', 'تحت الإنشاء', 'عظم'],
      required: true),
];

/// Whether a group's types are built structures, and so have a condition.
bool isBuilt(PropertyGroup group) =>
    group != PropertyGroup.land && group != PropertyGroup.space;

/// The questions every type answers, asked before the per-type block.
///
/// City, price, area, photos and the licence block are *not* here — they are
/// top-level document fields with their own form steps and their own rules
/// validation. This list is only the shared tail of the `specs` map.
const List<SpecField> kCommonFields = <SpecField>[
  SpecField(
      key: 'ageYears', label: 'عمر العقار', kind: SpecKind.integer,
      unit: 'سنة', min: 0, max: 200),
  SpecField(
      key: 'utilities', label: 'الخدمات المتوفرة', kind: SpecKind.multiChoice,
      options: <String>['كهرباء', 'ماء', 'صرف صحي', 'ألياف بصرية', 'غاز مركزي']),
];

/// The extra questions rent offers add ([PropertyOfferGroup.rent] only).
const List<SpecField> kRentFields = <SpecField>[
  SpecField(
      key: 'paymentSchedule', label: 'دفعات الإيجار', kind: SpecKind.choice,
      options: <String>['سنوية', 'نصف سنوية', 'ربع سنوية', 'شهرية', 'يومية']),
  SpecField(
      key: 'deposit', label: 'مبلغ التأمين', kind: SpecKind.decimal,
      unit: 'ريال', min: 0, max: 100000000),
  SpecField(
      key: 'billsIncluded', label: 'الإيجار شامل الفواتير',
      kind: SpecKind.boolean),
  SpecField(
      key: 'availableFrom', label: 'متاح من تاريخ', kind: SpecKind.text),
  SpecField(
      key: 'minimumTermMonths', label: 'أقل مدة إيجار', kind: SpecKind.integer,
      unit: 'شهر', min: 0, max: 600),
];

/// Every question the form asks for [spec] under [offer], in display order.
List<SpecField> fieldsFor(PropertyTypeSpec spec, PropertyOfferType offer) {
  return <SpecField>[
    ...spec.fields,
    if (isBuilt(spec.group)) ...kBuiltFields,
    ...kCommonFields,
    if (offer.group == PropertyOfferGroup.rent) ...kRentFields,
  ];
}

/// The licences a type's questions hold, each one's number written as text, and the badge a viewer reads in the
/// number's place on the advert's page (owner, 13 Nov 2026: «any licence don't show the number just show a badge as
/// nafath licensed fal licensed and so on»; the same day phone found «رقم رخصة البناء» printed in the specs table).
/// Each is named for the licence, not for who issued it, so the municipality's two read apart. The tourism one reads
/// as the daily rent's own licence does ([PropertyOfferType.extraLicenceBadge]), so an advert holding both shows it
/// once. A moderator, who checks them, still reads the numbers in the specs table. A licence question added to the
/// catalogue belongs here: a test holds every question whose label names a licence to this map.
const Map<String, String> kLicenceSpecBadges = <String, String>{
  'buildingPermit': 'رخصة بناء',
  'industrialLicense': 'رخصة صناعية',
  'tourismLicense': 'مرخّص من وزارة السياحة',
  'wellLicense': 'رخصة بئر',
  'municipalLicense': 'رخصة بلدية',
  'healthLicense': 'ترخيص صحي',
  'educationLicense': 'ترخيص تعليمي',
};

/// Whether [answer], given to a licence question, holds a number: a digit, Western or Arabic-Indic (or a stored number
/// other than 0). An answer written with none («لا يوجد», «قيد الإصدار») is no licence to badge and no number to hide,
/// so it stays as written.
bool licenceNumberGiven(Object? answer) =>
    (answer is num && answer != 0) || (answer is String && RegExp(r'[0-9٠-٩۰-۹]').hasMatch(answer));

/// Validates a filled `specs` map against the catalogue, returning one Arabic
/// message — the first problem found — or `null` when the answers pass.
///
/// One message, not a list, matching `_validate()` in every form in this app.
/// This is the only check that says what is wrong: the API filters the map on
/// write against the same catalogue (`filterSpecs`, backend/core) and drops a
/// key it does not declare without a word, so what this returns null on is
/// what the admin sees in the queue.
String? validateSpecs(
  PropertyTypeSpec spec,
  PropertyOfferType offer,
  Map<String, dynamic> specs,
) {
  if (specs.length > kMaxSpecEntries) {
    return 'عدد المواصفات أكبر من المسموح';
  }
  for (final SpecField field in fieldsFor(spec, offer)) {
    // One field, one message, in `catalogue/spec_field.dart` — the marketplace
    // catalogue asks the same questions of its own answers, and two copies of
    // this switch would be two dialects of the same refusal.
    final String? problem = validateSpecField(field, specs[field.key], allowOther: true);
    if (problem != null) return problem;
  }
  return null;
}

/// The preset rejection reasons the admin queue offers, derived from Art. 7 of
/// the REGA marketing-and-advertising regulation — the prohibitions the
/// moderation step exists to catch. Free text is always available beside them.
const List<String> kPropertyRejectReasons = <String>[
  'رقم ترخيص الإعلان مفقود أو غير صحيح',
  'انتهت صلاحية ترخيص الإعلان',
  'بيانات الإعلان لا تطابق العقار أو الصور',
  'وسيلة التواصل لا تطابق بيانات المعلن',
  'الصور غير واضحة أو لا تخص العقار',
  'استخدام اسم أو شعار جهة أخرى دون تفويض',
  'السعر أو المساحة غير واقعية',
  'محتوى مخالف أو مكرر',
];

/// Types listed in display order, grouped for the picker grid.
List<PropertyTypeSpec> typesInGroup(PropertyGroup group) {
  return kPropertyTypes.values
      .where((PropertyTypeSpec t) => t.group == group)
      .toList();
}

/// How the board is ordered: by date either way (`oldest` added 17 Nov 2026, the owner's «الأقدم أولًا»), or by price
/// either way — the API's `sort`, by name.
enum PropertySort { newest, oldest, priceAsc, priceDesc }

const Map<PropertySort, String> kPropertySortLabel = <PropertySort, String>{
  PropertySort.newest: 'الأحدث',
  PropertySort.oldest: 'الأقدم',
  PropertySort.priceAsc: 'السعر: من الأقل',
  PropertySort.priceDesc: 'السعر: من الأعلى',
};
