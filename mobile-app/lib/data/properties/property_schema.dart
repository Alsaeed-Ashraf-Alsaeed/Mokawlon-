// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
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
import '../form_number_text.dart';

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

  /// The one line the form draws under the offer chips once this offer is picked: what the offer means (owner, 19 Nov
  /// 2026: «add hints below each field»). Form copy only; never stored.
  String get hint {
    switch (this) {
      case PropertyOfferType.sale:
        return 'بيع العقار كاملًا لمالك جديد';
      case PropertyOfferType.offPlanSale:
        return 'بيع وحدة قبل اكتمال بنائها — يلزم ترخيص وافي';
      case PropertyOfferType.auction:
        return 'يُباع العقار بالمزاد — السعر هو سعر الافتتاح';
      case PropertyOfferType.yearlyRent:
        return 'عقد إيجار سنوي — السعر قيمة السنة كاملة';
      case PropertyOfferType.monthlyRent:
        return 'إيجار بالشهر — السعر قيمة الشهر الواحد';
      case PropertyOfferType.dailyRent:
        return 'إيجار بالليلة — يلزم ترخيص مرفق ضيافة من وزارة السياحة';
      case PropertyOfferType.investment:
        return 'تأجير طويل لمستثمر يشغّل العقار بنفسه — السعر سنوي';
      case PropertyOfferType.keyMoney:
        return 'تتنازل عن محل مستأجر بتجهيزاته، ويكمل المشتري عقد الإيجار';
      case PropertyOfferType.wantedBuy:
        return 'تصف عقارًا تبحث عن شرائه';
      case PropertyOfferType.wantedRent:
        return 'تصف عقارًا تبحث عن استئجاره';
      case PropertyOfferType.partnership:
        return 'تبحث عن شريك في العقار أو في مشروعه';
    }
  }

  /// The line under [extraLicenceLabel]'s field: who issues the licence, and that a viewer reads a badge, never the
  /// number (owner, 13 Nov 2026). `null` exactly when [extraLicenceLabel] is.
  String? get extraLicenceHint {
    switch (this) {
      case PropertyOfferType.dailyRent:
        return 'يصدر من وزارة السياحة لكل وحدة تؤجر باليوم — يرى الزائر شارة «مرخّص من وزارة السياحة» لا الرقم';
      case PropertyOfferType.offPlanSale:
        return 'يصدر من برنامج وافي للبيع على الخارطة — يرى الزائر شارة «مرخّص من وافي» لا الرقم';
      default:
        return null;
    }
  }

  /// What the price field asks under this offer: the line under «السعر» in the form's fourth step.
  String get priceHint {
    switch (this) {
      case PropertyOfferType.sale:
      case PropertyOfferType.partnership:
        return 'السعر الإجمالي المطلوب للعقار';
      case PropertyOfferType.offPlanSale:
        return 'سعر الوحدة كما في عقد البيع على الخارطة';
      case PropertyOfferType.auction:
        return 'سعر افتتاح المزاد';
      case PropertyOfferType.yearlyRent:
        return 'قيمة الإيجار للسنة كاملة';
      case PropertyOfferType.monthlyRent:
        return 'قيمة الإيجار للشهر الواحد';
      case PropertyOfferType.dailyRent:
        return 'سعر الليلة الواحدة';
      case PropertyOfferType.investment:
        return 'قيمة الإيجار السنوية التي يدفعها المستثمر';
      case PropertyOfferType.keyMoney:
        return 'مبلغ التقبيل وحده، دون الإيجار';
      case PropertyOfferType.wantedBuy:
        return 'الميزانية التي تبحث في حدودها';
      case PropertyOfferType.wantedRent:
        return 'الإيجار الذي تبحث في حدوده';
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
//
// EACH TYPE LISTS ITS OWN QUESTIONS (owner, 19 Nov 2026: «the details we ask should be precisely details that are only
// related to this type»; plan .git/mokawlon-2a/pfields/PLAN-property-fields.md §2–§4). A question is in a type's list
// only if the thing exists for that type and someone choosing it decides by it. No block is appended blindly any
// more: «حالة العقار», «عمر العقار» and «الخدمات الواصلة» sit in the lists of the types they fit, and [kBuiltFields] and
// [kCommonFields] are empty. A key may be declared by several types with a different label, hint, range or `required`
// (`rooms` is bedrooms on a home and rooms on an office); its kind and stored option strings stay one meaning.
// Variants of one key are named for where they are used.

// `rooms` on a home means its bedrooms, as Saudi listings count them («غرف النوم»); on an office or a clinic it means its
// rooms. One key, one kind, one range, two labels: the label is the form's and the detail page's copy, the rest is what
// the server checks, and that part is the same in both.
const SpecField _rooms = SpecField(
    key: 'rooms', label: 'عدد غرف النوم', kind: SpecKind.integer,
    min: 0, max: 500, required: true,
    hint: 'غرف النوم فقط — لا تحسب الصالات والمجالس ودورات المياه والمطبخ');
const SpecField _roomsUnit = SpecField(
    key: 'rooms', label: 'عدد الغرف', kind: SpecKind.integer,
    min: 0, max: 500, required: true,
    hint: 'الغرف المغلقة داخل الوحدة، دون دورات المياه والممرات');
const SpecField _roomsUnitOptional = SpecField(
    key: 'rooms', label: 'عدد الغرف', kind: SpecKind.integer,
    min: 0, max: 500,
    hint: 'الغرف المغلقة داخل الوحدة، دون دورات المياه والممرات');
const SpecField _bedroomsOptional = SpecField(
    key: 'bedrooms', label: 'عدد غرف النوم', kind: SpecKind.integer,
    min: 0, max: 100,
    hint: 'الغرف المخصصة للمبيت فقط');
const SpecField _livingRooms = SpecField(
    key: 'livingRooms', label: 'عدد الصالات', kind: SpecKind.integer,
    min: 0, max: 50,
    hint: 'غرف الجلوس العائلية — لا تحسب المجلس');
const SpecField _majlis = SpecField(
    key: 'majlis', label: 'عدد المجالس', kind: SpecKind.integer,
    min: 0, max: 20,
    hint: 'غرف استقبال الضيوف، غالبًا قرب المدخل');
const SpecField _bathrooms = SpecField(
    key: 'bathrooms', label: 'عدد دورات المياه', kind: SpecKind.integer,
    min: 0, max: 100, required: true,
    hint: 'كل دورات المياه في العقار، الكاملة منها والصغيرة');
const SpecField _bathroomsOptional = SpecField(
    key: 'bathrooms', label: 'عدد دورات المياه', kind: SpecKind.integer,
    min: 0, max: 100,
    hint: 'كل دورات المياه في المكان، الكاملة منها والصغيرة');
const SpecField _kitchens = SpecField(
    key: 'kitchens', label: 'عدد المطابخ', kind: SpecKind.integer,
    min: 0, max: 20,
    hint: 'يشمل المطبخ الداخلي والخارجي إن وُجد');
const SpecField _kitchenInstalled = SpecField(
    key: 'kitchenInstalled', label: 'المطبخ راكب', kind: SpecKind.boolean,
    hint: 'خزائن المطبخ ومغسلته مركّبة وجاهزة للاستخدام');
const SpecField _floorNumber = SpecField(
    key: 'floorNumber', label: 'الدور', kind: SpecKind.integer,
    min: 0, max: 200, required: true,
    hint: 'الدور الذي تقع فيه الوحدة — اكتب 0 للدور الأرضي');
const SpecField _floorNumberOptional = SpecField(
    key: 'floorNumber', label: 'الدور', kind: SpecKind.integer,
    min: 0, max: 200,
    hint: 'الدور الذي تقع فيه الوحدة — اكتب 0 للدور الأرضي');
const SpecField _floorNumberOfFloor = SpecField(
    key: 'floorNumber', label: 'الدور', kind: SpecKind.integer,
    min: 0, max: 200, required: true,
    hint: 'اكتب 0 للدور الأرضي — والعلوي هو آخر دور في المبنى');
const SpecField _floors = SpecField(
    key: 'floors', label: 'عدد الأدوار', kind: SpecKind.integer,
    min: 1, max: 200, required: true,
    hint: 'أدوار المبنى فوق الأرض، دون الملحق العلوي والقبو');
const SpecField _floorsOptional = SpecField(
    key: 'floors', label: 'عدد الأدوار', kind: SpecKind.integer,
    min: 1, max: 200,
    hint: 'أدوار المبنى فوق الأرض، دون الملحق العلوي والقبو');
const SpecField _elevator = SpecField(
    key: 'elevator', label: 'مصعد', kind: SpecKind.boolean,
    hint: 'يوجد مصعد يصل إلى الوحدة');
const SpecField _privateEntrance = SpecField(
    key: 'privateEntrance', label: 'مدخل خاص', kind: SpecKind.boolean,
    hint: 'باب مستقل للوحدة لا يشاركها فيه أحد');
const SpecField _parkingCount = SpecField(
    key: 'parkingCount', label: 'عدد المواقف', kind: SpecKind.integer,
    min: 0, max: 10000,
    hint: 'مواقف السيارات المخصصة لهذا العقار وحده');
const SpecField _furnished = SpecField(
    key: 'furnished', label: 'التأثيث', kind: SpecKind.choice,
    options: <String>['غير مفروشة', 'مفروشة جزئيًا', 'مفروشة بالكامل'],
    hint: 'هل تُسلَّم الوحدة بأثاثها؟');
const SpecField _aircon = SpecField(
    key: 'aircon', label: 'التكييف', kind: SpecKind.choice,
    options: <String>['بدون', 'سبليت', 'مركزي', 'صحراوي', 'شباك'],
    hint: 'نوع التكييف المركّب الآن');
const SpecField _balcony = SpecField(
    key: 'balcony', label: 'شرفة / بلكونة', kind: SpecKind.boolean,
    hint: 'مساحة خارجية مفتوحة متصلة بالوحدة');
const SpecField _maidRoom = SpecField(
    key: 'maidRoom', label: 'غرفة خادمة', kind: SpecKind.boolean,
    hint: 'غرفة مستقلة للعاملة المنزلية');
const SpecField _driverRoom = SpecField(
    key: 'driverRoom', label: 'غرفة سائق', kind: SpecKind.boolean,
    hint: 'غرفة مستقلة للسائق، غالبًا قرب المدخل');
const SpecField _facing = SpecField(
    key: 'facing', label: 'الواجهة', kind: SpecKind.choice,
    options: <String>[
      'شمالية', 'جنوبية', 'شرقية', 'غربية',
      'شمالية شرقية', 'شمالية غربية', 'جنوبية شرقية', 'جنوبية غربية',
    ],
    hint: 'الاتجاه الذي يطل عليه مدخل العقار أو شارعه');
const SpecField _streetWidth = SpecField(
    key: 'streetWidth', label: 'عرض الشارع', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 200,
    hint: 'عرض الشارع الذي تطل عليه الواجهة بالمتر — مثال: 15');
const SpecField _streetsCount = SpecField(
    key: 'streetsCount', label: 'عدد الشوارع', kind: SpecKind.integer,
    min: 0, max: 4,
    hint: 'كم شارعًا يحيط بالعقار — شارعان أو أكثر يعني موقع زاوية');
const SpecField _separateMeter = SpecField(
    key: 'separateMeter', label: 'عداد كهرباء مستقل', kind: SpecKind.boolean,
    hint: 'للوحدة عداد كهرباء خاص بها لا تتقاسمه مع غيرها');
const SpecField _separateMetersFlats = SpecField(
    key: 'separateMeter', label: 'عدادات كهرباء مستقلة للشقق', kind: SpecKind.boolean,
    hint: 'لكل شقة في المبنى عداد كهرباء خاص بها');
const SpecField _separateMetersUnits = SpecField(
    key: 'separateMeter', label: 'عدادات كهرباء مستقلة للوحدات', kind: SpecKind.boolean,
    hint: 'لكل وحدة في المبنى عداد كهرباء خاص بها');
const SpecField _roofRights = SpecField(
    key: 'roofRights', label: 'سطح خاص', kind: SpecKind.boolean,
    hint: 'يحق لساكن الوحدة وحده استخدام السطح');
const SpecField _builtArea = SpecField(
    key: 'builtArea', label: 'مسطحات البناء', kind: SpecKind.decimal,
    unit: 'م²', min: 1, max: 10000000,
    hint: 'مجموع مساحة الأدوار المبنية كما في رخصة البناء');
const SpecField _annexesCount = SpecField(
    key: 'annexesCount', label: 'عدد الملاحق', kind: SpecKind.integer,
    min: 0, max: 50,
    hint: 'وحدات صغيرة مبنية على السطح أو في الحوش');
const SpecField _pool = SpecField(
    key: 'pool', label: 'مسبح', kind: SpecKind.boolean,
    hint: 'مسبح داخل حدود العقار');
const SpecField _heatedPool = SpecField(
    key: 'heatedPool', label: 'مسبح مدفأ', kind: SpecKind.boolean, whenTrue: 'pool',
    hint: 'يمكن تدفئة ماء المسبح في الشتاء');
const SpecField _garden = SpecField(
    key: 'garden', label: 'حديقة / حوش', kind: SpecKind.boolean,
    hint: 'مساحة مفتوحة داخل سور العقار');
const SpecField _gardenYard = SpecField(
    key: 'garden', label: 'حوش', kind: SpecKind.boolean,
    hint: 'ساحة مكشوفة داخل سور البيت');
const SpecField _basement = SpecField(
    key: 'basement', label: 'قبو', kind: SpecKind.boolean,
    hint: 'دور تحت مستوى الأرض');
const SpecField _internalStairs = SpecField(
    key: 'internalStairs', label: 'درج داخلي', kind: SpecKind.boolean,
    hint: 'درج داخل البيت يصل بين أدواره دون الخروج منه');
const SpecField _finishing = SpecField(
    key: 'finishing', label: 'التشطيب', kind: SpecKind.choice,
    options: <String>['عظم', 'تشطيب عادي', 'لوكس', 'سوبر لوكس'],
    hint: 'مستوى التشطيب الآن — عظم: هيكل بلا تشطيب');
const SpecField _buildingPermit = SpecField(
    key: 'buildingPermit', label: 'رقم رخصة البناء', kind: SpecKind.text, forWanted: false,
    hint: 'اختياري — يرى الزائر شارة «رخصة بناء» لا الرقم');
const SpecField _apartmentsCount = SpecField(
    key: 'apartmentsCount', label: 'عدد الشقق', kind: SpecKind.integer,
    min: 0, max: 5000, required: true,
    hint: 'عدد الشقق في المبنى كله');
const SpecField _apartmentsCountOptional = SpecField(
    key: 'apartmentsCount', label: 'عدد الشقق', kind: SpecKind.integer,
    min: 0, max: 5000,
    hint: 'الشقق السكنية في المبنى، إن وُجدت');
const SpecField _shopsCount = SpecField(
    key: 'shopsCount', label: 'عدد المحلات', kind: SpecKind.integer,
    min: 0, max: 5000,
    hint: 'المحلات في الدور الأرضي أو على الواجهة');
const SpecField _officesCount = SpecField(
    key: 'officesCount', label: 'عدد المكاتب', kind: SpecKind.integer,
    min: 0, max: 5000,
    hint: 'الوحدات المكتبية في المبنى كله');
const SpecField _elevatorsCount = SpecField(
    key: 'elevatorsCount', label: 'عدد المصاعد', kind: SpecKind.integer,
    min: 0, max: 100,
    hint: 'المصاعد العاملة في المبنى');
// What a building earns is a buyer's question, or an investor's: a tenant does not rent the income.
const List<String> _incomeOffers = <String>['sale', 'auction', 'investment', 'partnership'];
const SpecField _annualIncome = SpecField(
    key: 'annualIncome', label: 'الدخل السنوي', kind: SpecKind.decimal,
    unit: 'ريال', min: 0, max: 100000000000, offers: _incomeOffers, forWanted: false,
    hint: 'إجمالي ما يدرّه العقار من إيجارات في السنة الآن');
const SpecField _occupancyRate = SpecField(
    key: 'occupancyRate', label: 'نسبة الإشغال', kind: SpecKind.decimal,
    unit: '٪', min: 0, max: 100, offers: _incomeOffers, forWanted: false,
    hint: 'نسبة الوحدات المؤجرة الآن — مثال: 90');
const SpecField _ceilingHeight = SpecField(
    key: 'ceilingHeight', label: 'ارتفاع السقف', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 100,
    hint: 'من الأرض إلى السقف بالمتر — مهم للرفوف والمعدات');
const SpecField _frontageWidth = SpecField(
    key: 'frontageWidth', label: 'عرض الواجهة', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 500,
    hint: 'طول واجهة المكان على الشارع بالمتر');
const SpecField _capacity = SpecField(
    key: 'capacity', label: 'السعة (أشخاص)', kind: SpecKind.integer,
    min: 1, max: 100000,
    hint: 'أكبر عدد من الأشخاص يستوعبه المكان في وقت واحد');
const SpecField _mezzanine = SpecField(
    key: 'mezzanine', label: 'ميزانين', kind: SpecKind.boolean,
    hint: 'دور نصفي داخل المحل فوق مستوى الأرض');
const SpecField _twoSections = SpecField(
    key: 'twoSections', label: 'قسمان (رجال ونساء)', kind: SpecKind.boolean,
    hint: 'مجلسان أو قاعتان بمدخلين منفصلين');
const SpecField _municipalLicense = SpecField(
    key: 'municipalLicense', label: 'رقم الرخصة البلدية', kind: SpecKind.text, forWanted: false,
    hint: 'اختياري — يرى الزائر شارة «رخصة بلدية» لا الرقم');
const SpecField _permittedActivity = SpecField(
    key: 'permittedActivity', label: 'النشاط المسموح', kind: SpecKind.text,
    hint: 'النشاط الذي تسمح به البلدية للموقع — مثال: مطعم، صيدلية');
const SpecField _hasBathroom = SpecField(
    key: 'hasBathroom', label: 'دورة مياه', kind: SpecKind.boolean, hint: 'دورة مياه داخل المكان');
const SpecField _hasStorage = SpecField(
    key: 'hasStorage', label: 'مستودع ملحق', kind: SpecKind.boolean, hint: 'مستودع صغير ملحق بالمكان');
const SpecField _equippedKitchen = SpecField(
    key: 'equippedKitchen', label: 'مطبخ مجهز', kind: SpecKind.boolean, hint: 'مطبخ بمعداته وجاهز للتشغيل');
const SpecField _reception = SpecField(
    key: 'reception', label: 'استقبال', kind: SpecKind.boolean, hint: 'مكتب استقبال للضيوف أو المراجعين');
const SpecField _sittingAreas = SpecField(
    key: 'sittingAreas', label: 'جلسات خارجية', kind: SpecKind.boolean, hint: 'جلسات في الهواء الطلق داخل المكان');
const SpecField _power = SpecField(
    key: 'power', label: 'كهرباء / مولد', kind: SpecKind.boolean, hint: 'تتوفر كهرباء أو مولد في الموقع');
const SpecField _powerOnly = SpecField(
    key: 'power', label: 'كهرباء', kind: SpecKind.boolean, hint: 'تتوفر كهرباء في الموقع');
const SpecField _water = SpecField(
    key: 'water', label: 'ماء', kind: SpecKind.boolean, hint: 'يتوفر ماء في الموقع');
const SpecField _walled = SpecField(
    key: 'walled', label: 'مسوّرة', kind: SpecKind.boolean, hint: 'يحيط بها سور من كل الجهات');
const SpecField _well = SpecField(
    key: 'well', label: 'بئر', kind: SpecKind.boolean, hint: 'بئر ماء داخل حدود العقار');
const SpecField _deedType = SpecField(
    key: 'deedType', label: 'نوع الصك', kind: SpecKind.choice,
    options: <String>['إلكتروني', 'موحّد', 'زراعي', 'حجة استحكام', 'غير ذلك'],
    hint: 'نوع صك الملكية الحالي');
const SpecField _planNumber = SpecField(
    key: 'planNumber', label: 'رقم المخطط', kind: SpecKind.text, forWanted: false, hint: 'رقم المخطط كما في الصك');
const SpecField _approvedPlan = SpecField(
    key: 'approvedPlan', label: 'مخطط معتمد', kind: SpecKind.boolean,
    hint: 'داخل مخطط معتمد من الأمانة أو البلدية');
const SpecField _tourismLicense = SpecField(
    key: 'tourismLicense', label: 'رقم الترخيص السياحي', kind: SpecKind.text, forWanted: false,
    hint: 'اختياري — يرى الزائر شارة «مرخّص من وزارة السياحة» لا الرقم');

// Asked of a built thing; not of a plot, a bay, a camp, a farm, a bed. Required on homes and buildings (as it was),
// optional on the commercial and industrial premises the plan lists without a star.
//
// ONLY «جديد» AND «مستعمل» ARE OFFERED (pathwalk F26; owner, 23 Nov 2026: «17-fix it»). «تحت الإنشاء» and «عظم» are what the
// category row's «قيد الإنشاء» already says — «مشروع على الخارطة» and «عظم (هيكل إنشائي)» are types of their own, and those two
// types ask no condition — so an apartment or a villa that offered them asked the same question twice, in two rows, with two
// answers that could disagree. A thing that is still being built is posted under that category; a thing that is built is new
// or used. The two words stay in [SpecField.options], which are append-only and are what the server checks an answer against,
// so an advert that already holds one keeps it and draws it (the form shows a stored answer even when retired).
const SpecField _condition = SpecField(
    key: 'condition', label: 'حالة العقار', kind: SpecKind.choice,
    options: <String>['جديد', 'مستعمل', 'تحت الإنشاء', 'عظم'], retired: <String>['تحت الإنشاء', 'عظم'],
    required: true,
    hint: 'جديد: لم يُستخدم من قبل · مستعمل: سُكن أو استُخدم');
const SpecField _conditionOptional = SpecField(
    key: 'condition', label: 'حالة العقار', kind: SpecKind.choice,
    options: <String>['جديد', 'مستعمل', 'تحت الإنشاء', 'عظم'], retired: <String>['تحت الإنشاء', 'عظم'],
    hint: 'جديد: لم يُستخدم من قبل · مستعمل: سُكن أو استُخدم');
const SpecField _ageYears = SpecField(
    key: 'ageYears', label: 'عمر العقار', kind: SpecKind.integer,
    unit: 'سنة', min: 0, max: 200,
    hint: 'كم سنة مضت على اكتمال البناء — اكتب 0 إن كان جديدًا');
const SpecField _utilities = SpecField(
    key: 'utilities', label: 'الخدمات الواصلة', kind: SpecKind.multiChoice,
    options: <String>['كهرباء', 'ماء', 'صرف صحي', 'ألياف بصرية', 'غاز مركزي'],
    hint: 'الخدمات المتصلة بالعقار فعلًا اليوم');

// «الفئة» on a home for rent (owner, 19 Nov 2026, D3): who the landlord lets to. Not a buyer's question.
const SpecField _occupants = SpecField(
    key: 'allowedOccupants', label: 'الفئة', kind: SpecKind.choice,
    options: <String>['عوائل', 'عزّاب', 'الجميع'],
    offers: <String>['yearlyRent', 'monthlyRent', 'dailyRent'],
    hint: 'لمن تؤجر: عوائل أو عزّاب أو الجميع');

// A nightly rental's own prices (dailyRent only).
const SpecField _weekendPrice = SpecField(
    key: 'weekendPrice', label: 'سعر نهاية الأسبوع', kind: SpecKind.decimal,
    unit: 'ريال', min: 0, max: 10000000, offers: <String>['dailyRent'],
    hint: 'سعر الليلة يومي الخميس والجمعة، إن اختلف عن السعر العادي');
const SpecField _holidayPrice = SpecField(
    key: 'holidayPrice', label: 'سعر أيام الأعياد والإجازات', kind: SpecKind.decimal,
    unit: 'ريال', min: 0, max: 10000000, offers: <String>['dailyRent'],
    hint: 'سعر الليلة في الأعياد والإجازات الرسمية');

// A تقبيل's own questions (keyMoney only): the lease the buyer takes over, and what goes with the shop.
const List<SpecField> _keyMoneyFields = <SpecField>[
  SpecField(
      key: 'currentLeaseEnd', label: 'نهاية عقد الإيجار الحالي', kind: SpecKind.text,
      offers: <String>['keyMoney'],
      hint: 'متى ينتهي عقد المستأجر الحالي — مثال: رمضان 1448'),
  SpecField(
      key: 'currentRent', label: 'الإيجار السنوي للمالك', kind: SpecKind.decimal,
      unit: 'ريال', min: 0, max: 100000000, offers: <String>['keyMoney'],
      hint: 'ما يدفعه المستأجر الحالي للمالك في السنة'),
  SpecField(
      key: 'includesFixtures', label: 'شامل الديكور والمعدات', kind: SpecKind.boolean,
      offers: <String>['keyMoney'],
      hint: 'الديكور والتجهيزات والمعدات تنتقل مع المحل'),
];

const SpecField _parcelNumber = SpecField(
    key: 'parcelNumber', label: 'رقم القطعة', kind: SpecKind.text, forWanted: false,
    hint: 'رقم القطعة داخل المخطط كما في الصك');
const SpecField _levelled = SpecField(
    key: 'levelled', label: 'مستوية', kind: SpecKind.boolean, hint: 'الأرض مستوية لا تحتاج إلى دفن أو تسوية');
const SpecField _buildRatio = SpecField(
    key: 'buildRatio', label: 'نسبة البناء المسموحة', kind: SpecKind.decimal,
    unit: '٪', min: 0, max: 100,
    hint: 'أقصى نسبة من مساحة الأرض يُسمح بالبناء عليها');
const SpecField _allowedFloors = SpecField(
    key: 'allowedFloors', label: 'عدد الأدوار المسموح', kind: SpecKind.integer,
    min: 0, max: 200,
    hint: 'أقصى عدد أدوار تسمح به أنظمة البناء في الموقع');

// The four borders, as the deed states them. A seeker has no deed to read them from.
const List<SpecField> _landLengths = <SpecField>[
  SpecField(
      key: 'northLength', label: 'طول الحد الشمالي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000, forWanted: false,
      hint: 'طول حد الأرض من جهة الشمال بالمتر، كما في الصك'),
  SpecField(
      key: 'southLength', label: 'طول الحد الجنوبي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000, forWanted: false,
      hint: 'طول حد الأرض من جهة الجنوب بالمتر، كما في الصك'),
  SpecField(
      key: 'eastLength', label: 'طول الحد الشرقي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000, forWanted: false,
      hint: 'طول حد الأرض من جهة الشرق بالمتر، كما في الصك'),
  SpecField(
      key: 'westLength', label: 'طول الحد الغربي', kind: SpecKind.decimal,
      unit: 'م', min: 0, max: 100000, forWanted: false,
      hint: 'طول حد الأرض من جهة الغرب بالمتر، كما في الصك'),
];

// ---------------------------------------------------------------- catalogue

/// The area question of a type: its own words, and whether it must be answered. Asked at the top of «المواصفات» and
/// stored in the advert's top-level `area` (the board's area filter and sort read it), not in `specs`. A type whose
/// [PropertyTypeSpec.area] is null is not asked one: a bed, a parking bay, an advertising board.
class AreaQuestion {
  const AreaQuestion(this.label, this.hint, {this.required = false});

  /// «مساحة الأرض», «مساحة الشقة» — what is measured, in this type's words.
  final String label;
  final String hint;

  /// Land, a farm, a warehouse and a factory are sold by their area; never for a «مطلوب» ad.
  final bool required;
}

const String _deedArea = 'كما في الصك، بالمتر المربع';
const String _unitArea = 'من الداخل كما في الصك أو العقد، بالمتر المربع';
const String _placeArea = 'بالمتر المربع، كما في الصك أو العقد';

/// What a «مطلوب» ad is asked instead of its type's area question: what the seeker needs, roughly, never required.
const AreaQuestion kWantedArea = AreaQuestion('المساحة المطلوبة تقريبًا', 'بالمتر المربع — تقريبًا');

/// One property type: its Arabic name, its group, and its questions.
class PropertyTypeSpec {
  const PropertyTypeSpec({
    required this.key,
    required this.label,
    required this.group,
    required this.fields,
    required this.area,
    this.offerTypes = PropertyOfferType.values,
    this.description = '',
  });

  /// The stored `propertyType` value and the mirror's key. Stable forever.
  final String key;

  final String label;

  /// What this type is, in one line, drawn under the type chips once it is picked (owner, 19 Nov 2026: «add hints
  /// below each field»), so a publisher can tell a دور from a شقة and a غرفة from a سرير before the questions follow.
  /// Form copy only; every type in [kPropertyTypes] has one (`property_field_hints_test.dart`).
  final String description;
  final PropertyGroup group;

  /// This type's questions, in the order the form asks them. Each type lists its own: see the note above `_rooms`.
  final List<SpecField> fields;

  /// The area question, or null when the type has none. Required, not defaulted, so a type cannot forget to say.
  final AreaQuestion? area;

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

// A house on its own land: فيلا and قصر. دوبلكس and تاون هاوس list theirs below, each without what it cannot have.
const List<SpecField> _villaFields = <SpecField>[
  _floorsOptional, _rooms, _majlis, _livingRooms, _bathrooms, _kitchens,
  _builtArea, _annexesCount, _maidRoom, _driverRoom,
  _pool, _heatedPool, _garden, _basement, _internalStairs, _elevator,
  _parkingCount, _finishing, _buildingPermit,
  _streetsCount, _streetWidth, _facing, _furnished, _aircon,
  _occupants, _condition, _ageYears, _utilities,
];

// A whole building of offices, shops or both: عمارة تجارية and برج.
const List<SpecField> _commercialBuildingFields = <SpecField>[
  _floors, _officesCount, _shopsCount, _apartmentsCountOptional, _elevatorsCount,
  _parkingCount, _separateMetersUnits, _builtArea, _streetsCount, _streetWidth, _facing,
  _finishing, _annualIncome, _occupancyRate, _condition, _ageYears, _utilities,
];

// A plot to build on: سكنية، تجارية، صناعية، سكنية تجارية.
const List<SpecField> _landFields = <SpecField>[
  _facing, _streetWidth, _streetsCount, _planNumber, _parcelNumber, ..._landLengths,
  _levelled, _walled, _approvedPlan, _buildRatio, _allowedFloors, _deedType, _utilities,
];

// A place let by the day for gatherings: استراحة and شاليه.
const List<SpecField> _restHouseFields = <SpecField>[
  _capacity, _bedroomsOptional, _majlis, _bathrooms, _twoSections,
  _pool, _heatedPool,
  SpecField(key: 'playground', label: 'ملعب', kind: SpecKind.boolean, hint: 'ملعب كرة قدم أو طائرة أو ألعاب داخل المكان'),
  _sittingAreas, _kitchens, _parkingCount, _aircon,
  _occupants, _weekendPrice, _holidayPrice, _condition, _ageYears,
];

// What a warehouse and a factory share; the factory adds its licence, the workshop takes fewer.
const SpecField _doorsCount = SpecField(
    key: 'doorsCount', label: 'عدد الأبواب', kind: SpecKind.integer,
    min: 0, max: 100,
    hint: 'أبواب الدخول والتحميل في المبنى');
const SpecField _floorType = SpecField(
    key: 'floorType', label: 'نوع الأرضية', kind: SpecKind.choice,
    options: <String>['خرسانة', 'إيبوكسي', 'بلاط', 'ترابية', 'أخرى'],
    hint: 'مادة أرضية المبنى');
const SpecField _loadingYard = SpecField(
    key: 'loadingYard', label: 'ساحة تحميل', kind: SpecKind.boolean, hint: 'ساحة لوقوف الشاحنات وتحميلها');
const SpecField _officeAnnex = SpecField(
    key: 'officeAnnex', label: 'مكتب ملحق', kind: SpecKind.boolean, hint: 'مكتب إداري داخل المبنى أو ملحق به');
const SpecField _threePhasePower = SpecField(
    key: 'threePhasePower', label: 'كهرباء ثلاثية الأطوار', kind: SpecKind.boolean,
    hint: 'كهرباء صناعية لتشغيل المكائن الكبيرة');
const SpecField _powerCapacity = SpecField(
    key: 'powerCapacity', label: 'القدرة الكهربائية', kind: SpecKind.decimal,
    unit: 'ك.ف.أ', min: 0, max: 100000,
    hint: 'قدرة الكهرباء الواصلة للمبنى بالكيلو فولت أمبير');
const SpecField _coldStorage = SpecField(
    key: 'coldStorage', label: 'تبريد / تجميد', kind: SpecKind.boolean, hint: 'غرف تبريد أو تجميد للأغذية أو الأدوية');
const SpecField _highwayDistance = SpecField(
    key: 'highwayDistance', label: 'المسافة لأقرب طريق رئيسي', kind: SpecKind.decimal,
    unit: 'كم', min: 0, max: 1000,
    hint: 'المسافة بالكيلومتر إلى أقرب طريق رئيسي');

/// The catalogue itself. Keyed by [PropertyTypeSpec.key]; iteration order is
/// display order inside each group's grid.
///
/// **Append-only in both key and option strings** — stored documents point at
/// these — but labels may be reworded and fields may be added freely. A question
/// taken off a type stays in the stored answers (an edit keeps it, batch 3a); it
/// is simply no longer asked or shown.
const Map<String, PropertyTypeSpec> kPropertyTypes = <String, PropertyTypeSpec>{
  // ------------------------------------------------------------- residential
  'apartment': PropertyTypeSpec(
    description: 'وحدة سكنية داخل عمارة، تشاركها المدخل مع غيرها',
    key: 'apartment', label: 'شقة', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الشقة', _unitArea),
    fields: <SpecField>[
      _rooms, _livingRooms, _bathrooms, _kitchenInstalled, _floorNumber, _elevator, _parkingCount,
      _furnished, _aircon, _balcony, _maidRoom, _roofRights, _separateMeter, _facing,
      _occupants, _condition, _ageYears,
    ],
    offerTypes: _residentialOffers,
  ),
  'floor': PropertyTypeSpec(
    description: 'دور كامل في فيلا أو مبنى، غالبًا بمدخل خاص',
    key: 'floor', label: 'دور', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الدور', _unitArea),
    fields: <SpecField>[
      _floorNumberOfFloor, _rooms, _majlis, _livingRooms, _bathrooms, _kitchenInstalled, _privateEntrance,
      _parkingCount, _maidRoom, _driverRoom, _roofRights, _elevator, _furnished, _aircon, _separateMeter, _facing,
      _occupants, _condition, _ageYears,
    ],
    offerTypes: _residentialOffers,
  ),
  'villa': PropertyTypeSpec(
    description: 'بيت مستقل على أرضه، بدور أو أكثر',
    key: 'villa', label: 'فيلا', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: _villaFields, offerTypes: _residentialOffers,
  ),
  'duplex': PropertyTypeSpec(
    description: 'وحدة سكنية بدورين يصل بينهما درج داخلي',
    key: 'duplex', label: 'دوبلكس', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      _rooms, _majlis, _livingRooms, _bathrooms, _kitchens, _builtArea, _annexesCount, _maidRoom, _driverRoom,
      _pool, _heatedPool, _garden, _elevator, _parkingCount, _finishing, _buildingPermit,
      _streetsCount, _streetWidth, _facing, _furnished, _aircon, _occupants, _condition, _ageYears, _utilities,
    ],
    offerTypes: _residentialOffers,
  ),
  'townhouse': PropertyTypeSpec(
    description: 'بيت متلاصق مع جيرانه في صف واحد، غالبًا بدورين وحوش صغير',
    key: 'townhouse', label: 'تاون هاوس', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      _floorsOptional, _rooms, _majlis, _livingRooms, _bathrooms, _kitchens, _builtArea, _annexesCount,
      _maidRoom, _driverRoom, _garden, _internalStairs, _elevator, _parkingCount, _finishing, _buildingPermit,
      _streetsCount, _streetWidth, _facing, _furnished, _aircon, _occupants, _condition, _ageYears, _utilities,
    ],
    offerTypes: _residentialOffers,
  ),
  'traditionalHouse': PropertyTypeSpec(
    description: 'بيت قديم الطراز، غالبًا بحوش ومجالس',
    key: 'traditionalHouse', label: 'بيت شعبي',
    group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      _floorsOptional, _rooms, _majlis, _livingRooms, _bathrooms, _kitchens, _gardenYard, _annexesCount,
      _streetsCount, _streetWidth, _facing, _occupants, _condition, _ageYears, _utilities,
    ],
    offerTypes: _residentialOffers,
  ),
  'palace': PropertyTypeSpec(
    description: 'فيلا كبيرة بمساحات ومرافق واسعة',
    key: 'palace', label: 'قصر', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: _villaFields, offerTypes: _residentialOffers,
  ),
  'residentialBuilding': PropertyTypeSpec(
    description: 'مبنى كامل من الشقق السكنية',
    key: 'residentialBuilding', label: 'عمارة سكنية',
    group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      _floors, _apartmentsCount, _shopsCount, _elevatorsCount, _parkingCount, _separateMetersFlats, _builtArea,
      _streetsCount, _streetWidth, _facing, _finishing, _annualIncome, _occupancyRate,
      _condition, _ageYears, _utilities,
    ],
    offerTypes: _commercialOffers,
  ),
  'annex': PropertyTypeSpec(
    description: 'وحدة صغيرة على السطح أو في الحوش',
    key: 'annex', label: 'ملحق / روف', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الملحق', _unitArea),
    fields: <SpecField>[
      _rooms, _bathrooms, _kitchenInstalled, _privateEntrance, _roofRights, _elevator, _furnished, _aircon,
      _separateMeter, _occupants, _condition, _ageYears,
    ],
    offerTypes: _residentialOffers,
  ),
  'studio': PropertyTypeSpec(
    description: 'غرفة واحدة مع دورة مياه ومطبخ صغير',
    key: 'studio', label: 'استوديو', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الاستوديو', _unitArea),
    fields: <SpecField>[
      _bathroomsOptional, _kitchenInstalled, _floorNumberOptional, _elevator, _privateEntrance, _furnished,
      _aircon, _balcony, _separateMeter, _occupants, _condition, _ageYears,
    ],
    offerTypes: _residentialOffers,
  ),
  // A room: «الجميع» is retired from «السكن مخصص لـ», as a room is let to a family, a man or a woman (stored
  // answers keep it).
  'room': PropertyTypeSpec(
    description: 'غرفة كاملة لمستأجر داخل شقة أو بيت — لسرير في غرفة مشتركة اختر «سرير في سكن مشترك»',
    key: 'room', label: 'غرفة', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الغرفة', _unitArea),
    fields: <SpecField>[
      SpecField(
          key: 'allowedOccupants', label: 'السكن مخصص لـ', kind: SpecKind.choice,
          options: <String>['عوائل', 'عزّاب', 'عازبات', 'الجميع'], retired: <String>['الجميع'],
          required: true,
          hint: 'عوائل، أو عزّاب، أو عازبات'),
      SpecField(
          key: 'residentsCount', label: 'عدد السكان الآخرين في السكن', kind: SpecKind.integer,
          min: 0, max: 50,
          hint: 'كم شخصًا يسكن الشقة أو البيت غير المستأجر الجديد'),
      SpecField(
          key: 'privateBathroom', label: 'دورة مياه خاصة بالغرفة', kind: SpecKind.boolean,
          hint: 'دورة مياه داخل الغرفة لا يشاركها أحد'),
      _privateEntrance,
      SpecField(
          key: 'kitchenAccess', label: 'يمكن استخدام المطبخ', kind: SpecKind.boolean,
          hint: 'يحق للمستأجر الطبخ في مطبخ السكن'),
      _furnished, _aircon,
      SpecField(key: 'internet', label: 'إنترنت مشمول', kind: SpecKind.boolean, hint: 'إنترنت ضمن قيمة الإيجار'),
      SpecField(key: 'mealsIncluded', label: 'وجبات مشمولة', kind: SpecKind.boolean, hint: 'وجبات يومية ضمن قيمة الإيجار'),
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.yearlyRent,
      PropertyOfferType.monthlyRent,
      PropertyOfferType.dailyRent,
      PropertyOfferType.wantedRent,
    ],
  ),
  // A bed space has no area, as a bed has none: the area of the whole home is asked as `homeArea` (owner, 19 Nov
  // 2026: «the apartment area»). A shared room is for men or for women, so «عوائل» and «الجميع» are retired from
  // «السكن مخصص لـ» (stored answers keep them).
  'bedSpace': PropertyTypeSpec(
    description: 'سرير في غرفة يتقاسمها أكثر من شخص',
    key: 'bedSpace', label: 'سرير في سكن مشترك',
    group: PropertyGroup.residential,
    area: null,
    fields: <SpecField>[
      SpecField(
          key: 'allowedOccupants', label: 'السكن مخصص لـ', kind: SpecKind.choice,
          options: <String>['عوائل', 'عزّاب', 'عازبات', 'الجميع'], retired: <String>['عوائل', 'الجميع'],
          required: true,
          hint: 'سكن للعزّاب أو للعازبات'),
      SpecField(
          key: 'bedsInRoom', label: 'عدد الأشخاص في الغرفة',
          kind: SpecKind.integer, min: 1, max: 50, required: true,
          hint: 'كم شخصًا ينام في الغرفة نفسها، بمن فيهم المستأجر الجديد — مثال: 3'),
      SpecField(
          key: 'residentKind', label: 'نوع السكن', kind: SpecKind.choice,
          options: <String>['موظفون', 'طلاب', 'عمال', 'الجميع'],
          hint: 'من يسكن عادةً: موظفون أو طلاب أو عمال'),
      SpecField(
          key: 'residentsCount', label: 'عدد السكان في السكن كاملًا', kind: SpecKind.integer,
          min: 1, max: 200,
          hint: 'كل من يسكن الشقة أو البيت، في كل الغرف'),
      SpecField(
          key: 'homeArea', label: 'مساحة السكن كاملًا', kind: SpecKind.decimal,
          unit: 'م²', min: 1, max: 100000,
          hint: 'مساحة الشقة أو البيت كله بالمتر المربع — اختياري'),
      SpecField(
          key: 'privateBathroom', label: 'دورة مياه داخل الغرفة', kind: SpecKind.boolean,
          hint: 'دورة مياه داخل الغرفة يشاركها من فيها فقط'),
      SpecField(
          key: 'kitchenAccess', label: 'يمكن استخدام المطبخ', kind: SpecKind.boolean,
          hint: 'يحق للمستأجر الطبخ في مطبخ السكن'),
      SpecField(key: 'mealsIncluded', label: 'وجبات مشمولة', kind: SpecKind.boolean, hint: 'وجبات يومية ضمن قيمة الإيجار'),
      SpecField(key: 'internet', label: 'إنترنت مشمول', kind: SpecKind.boolean, hint: 'إنترنت ضمن قيمة الإيجار'),
      _aircon,
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.monthlyRent,
      PropertyOfferType.dailyRent,
      PropertyOfferType.yearlyRent,
      PropertyOfferType.wantedRent,
    ],
  ),
  // A hotel apartment: under a daily rent the licence of the offer itself asks for the tourism licence
  // (extraLicenceLabel), so `tourismLicense` is not asked twice.
  'hotelApartment': PropertyTypeSpec(
    description: 'شقة مفروشة بخدمات فندقية، غالبًا للإيجار اليومي',
    key: 'hotelApartment', label: 'شقة فندقية',
    group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الشقة', _unitArea),
    fields: <SpecField>[
      _roomsUnit, _bathrooms, _floorNumberOptional, _elevator, _parkingCount, _aircon, _reception,
      SpecField(key: 'housekeeping', label: 'تنظيف دوري', kind: SpecKind.boolean, hint: 'تنظيف دوري للوحدة ضمن السعر'),
      SpecField(
          key: 'tourismLicense', label: 'رقم الترخيص السياحي', kind: SpecKind.text, forWanted: false,
          offers: <String>['monthlyRent', 'yearlyRent', 'sale', 'investment', 'auction', 'partnership'],
          hint: 'اختياري — يرى الزائر شارة «مرخّص من وزارة السياحة» لا الرقم'),
      _weekendPrice, _holidayPrice, _condition, _ageYears,
    ],
    offerTypes: _leisureOffers,
  ),
  'compound': PropertyTypeSpec(
    description: 'وحدات سكنية داخل سور واحد بمرافق مشتركة',
    key: 'compound', label: 'مجمع سكني (كمباوند)',
    group: PropertyGroup.residential,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      SpecField(
          key: 'unitsCount', label: 'عدد الوحدات', kind: SpecKind.integer,
          min: 1, max: 10000, required: true,
          hint: 'عدد الوحدات كلها'),
      SpecField(
          key: 'unitTypes', label: 'أنواع الوحدات', kind: SpecKind.multiChoice,
          options: <String>['فلل', 'شقق', 'دوبلكس', 'تاون هاوس', 'استوديوهات'],
          hint: 'اختر كل أنواع الوحدات الموجودة'),
      SpecField(
          key: 'amenities', label: 'المرافق', kind: SpecKind.multiChoice,
          options: <String>[
            'مسبح', 'نادي رياضي', 'ملاعب', 'حديقة', 'أمن 24 ساعة',
            'مواقف مظللة', 'صالة مناسبات', 'مسجد', 'سوبرماركت',
          ],
          hint: 'المرافق المشتركة المتاحة للسكان'),
      _builtArea, _annualIncome, _occupancyRate, _condition, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  // Worker housing counts its rooms as `rooms`, not as `roomsCount` like a hotel: the rooms filter of the board and
  // the card count `rooms` for every type but the hotel (migration 0209, held by its test), so these rooms are
  // counted with everyone else.
  'workerHousing': PropertyTypeSpec(
    description: 'مبنى مجهز لسكن العمال بغرف وأسرّة ومرافق مشتركة',
    key: 'workerHousing', label: 'سكن عمال', group: PropertyGroup.residential,
    area: AreaQuestion('مساحة السكن', _placeArea),
    fields: <SpecField>[
      SpecField(
          key: 'capacity', label: 'عدد الأسرّة', kind: SpecKind.integer,
          min: 1, max: 100000, required: true,
          hint: 'كم سريرًا في السكن كله'),
      SpecField(
          key: 'rooms', label: 'عدد الغرف', kind: SpecKind.integer,
          min: 1, max: 10000,
          hint: 'غرف النوم في السكن كله'),
      _bathroomsOptional, _kitchens, _aircon, _municipalLicense, _condition, _ageYears,
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.yearlyRent,
      PropertyOfferType.monthlyRent,
      PropertyOfferType.sale,
      PropertyOfferType.investment,
      PropertyOfferType.wantedRent,
      PropertyOfferType.wantedBuy,
    ],
  ),

  // ----------------------------------------------------------------- leisure
  'restHouse': PropertyTypeSpec(
    description: 'مكان للجلسات والمناسبات بمسبح أو ملاعب، غالبًا يؤجر باليوم',
    key: 'restHouse', label: 'استراحة', group: PropertyGroup.leisure,
    area: AreaQuestion('مساحة الاستراحة', _placeArea),
    fields: _restHouseFields, offerTypes: _leisureOffers,
  ),
  'chalet': PropertyTypeSpec(
    description: 'وحدة ترفيهية للعائلات، غالبًا بمسبح أو على البحر',
    key: 'chalet', label: 'شاليه', group: PropertyGroup.leisure,
    area: AreaQuestion('مساحة الشاليه', _placeArea),
    fields: _restHouseFields, offerTypes: _leisureOffers,
  ),
  'camp': PropertyTypeSpec(
    description: 'موقع خيام أو بيوت شعر موسمي في البر',
    key: 'camp', label: 'مخيم', group: PropertyGroup.leisure,
    area: AreaQuestion('مساحة الموقع', _placeArea),
    fields: <SpecField>[
      _capacity,
      SpecField(
          key: 'tentsCount', label: 'عدد الخيام / الأجنحة',
          kind: SpecKind.integer, min: 0, max: 500,
          hint: 'عدد الخيام أو بيوت الشعر أو الأجنحة'),
      _power, _water, _bathroomsOptional, _sittingAreas, _occupants, _weekendPrice, _holidayPrice,
    ],
    offerTypes: _leisureOffers,
  ),
  'farm': PropertyTypeSpec(
    description: 'أرض زراعية عاملة بآبار أو نخيل أو أشجار',
    key: 'farm', label: 'مزرعة', group: PropertyGroup.leisure,
    area: AreaQuestion('مساحة المزرعة', _deedArea, required: true),
    fields: <SpecField>[
      SpecField(
          key: 'plantedArea', label: 'المساحة المزروعة', kind: SpecKind.decimal,
          unit: 'م²', min: 0, max: 10000000,
          hint: 'المساحة المزروعة فعلًا من المزرعة'),
      _well,
      SpecField(
          key: 'wellLicense', label: 'رقم رخصة البئر', kind: SpecKind.text, whenTrue: 'well', forWanted: false,
          hint: 'اختياري — يرى الزائر شارة «رخصة بئر» لا الرقم'),
      SpecField(key: 'pump', label: 'مضخة', kind: SpecKind.boolean, whenTrue: 'well', hint: 'مضخة لسحب الماء من البئر'),
      SpecField(
          key: 'palmsCount', label: 'عدد النخيل', kind: SpecKind.integer,
          min: 0, max: 1000000,
          hint: 'عدد النخيل في المزرعة'),
      SpecField(
          key: 'treesCount', label: 'عدد الأشجار', kind: SpecKind.integer,
          min: 0, max: 1000000,
          hint: 'عدد الأشجار غير النخيل'),
      _power,
      SpecField(key: 'housing', label: 'سكن داخل المزرعة', kind: SpecKind.boolean, hint: 'بيت أو استراحة أو سكن عمال داخل المزرعة'),
      _walled,
      SpecField(key: 'barns', label: 'حظائر مواشي', kind: SpecKind.boolean, hint: 'حظائر لتربية المواشي'),
      _deedType, _weekendPrice,
    ],
    offerTypes: _leisureOffers,
  ),

  // -------------------------------------------------------------- commercial
  'shop': PropertyTypeSpec(
    description: 'وحدة تجارية بواجهة على شارع أو داخل مركز',
    key: 'shop', label: 'محل تجاري', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة المحل', _unitArea),
    fields: <SpecField>[
      _frontageWidth, _streetWidth, _ceilingHeight, _mezzanine,
      SpecField(
          key: 'locationKind', label: 'موقع المحل', kind: SpecKind.choice,
          options: <String>['شارع تجاري', 'داخل مول', 'ممر تجاري', 'حي سكني'],
          hint: 'أين يقع المحل'),
      _permittedActivity, _hasBathroom, _hasStorage, _municipalLicense, _aircon,
      ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'showroom': PropertyTypeSpec(
    description: 'مساحة عرض تجارية بواجهة واسعة',
    key: 'showroom', label: 'معرض', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة المعرض', _unitArea),
    fields: <SpecField>[
      _frontageWidth, _ceilingHeight, _mezzanine, _permittedActivity, _hasBathroom, _hasStorage,
      _parkingCount, _aircon, _streetWidth, ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'office': PropertyTypeSpec(
    description: 'وحدة مكتبية في مبنى تجاري أو مركز أعمال',
    key: 'office', label: 'مكتب', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة المكتب', _unitArea),
    fields: <SpecField>[
      _floorNumberOptional, _roomsUnitOptional, _bathroomsOptional, _furnished, _elevator, _parkingCount,
      SpecField(
          key: 'sharedServices', label: 'خدمات مشتركة (استقبال، اجتماعات)',
          kind: SpecKind.boolean,
          hint: 'استقبال وقاعة اجتماعات مشتركة مع بقية المكاتب'),
      SpecField(
          key: 'businessCenter', label: 'داخل مركز أعمال',
          kind: SpecKind.boolean,
          hint: 'المكتب داخل مركز أعمال مُدار'),
      _aircon, ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'mall': PropertyTypeSpec(
    description: 'مركز تسوق كامل بمحلاته',
    key: 'mall', label: 'مركز تجاري (مول)', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      SpecField(
          key: 'unitsCount', label: 'عدد المحلات', kind: SpecKind.integer,
          min: 1, max: 10000, required: true,
          hint: 'عدد المحلات في المركز كله'),
      SpecField(
          key: 'leasableArea', label: 'المساحة القابلة للتأجير',
          kind: SpecKind.decimal, unit: 'م²', min: 0, max: 10000000,
          hint: 'مجموع مساحات المحلات القابلة للتأجير'),
      _floorsOptional, _parkingCount, _elevatorsCount,
      SpecField(
          key: 'anchorTenants', label: 'مستأجر رئيسي', kind: SpecKind.text,
          hint: 'أكبر مستأجر في المركز — مثال: سوبرماركت'),
      _annualIncome, _occupancyRate, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'commercialBuilding': PropertyTypeSpec(
    description: 'مبنى كامل من المكاتب أو المحلات',
    key: 'commercialBuilding', label: 'عمارة تجارية',
    group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: _commercialBuildingFields, offerTypes: _commercialOffers,
  ),
  'tower': PropertyTypeSpec(
    description: 'مبنى تجاري متعدد الأدوار',
    key: 'tower', label: 'برج', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: _commercialBuildingFields, offerTypes: _commercialOffers,
  ),
  'hotel': PropertyTypeSpec(
    description: 'فندق كامل بغرفه ومرافقه',
    key: 'hotel', label: 'فندق', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      SpecField(
          key: 'roomsCount', label: 'عدد الغرف', kind: SpecKind.integer,
          min: 1, max: 10000, required: true,
          hint: 'غرف النزلاء في الفندق كله'),
      SpecField(
          key: 'starRating', label: 'التصنيف', kind: SpecKind.choice,
          options: <String>['نجمة', 'نجمتان', '3 نجوم', '4 نجوم', '5 نجوم'],
          hint: 'تصنيف الفندق الرسمي من وزارة السياحة'),
      _tourismLicense, _floorsOptional, _elevatorsCount, _parkingCount,
      SpecField(key: 'restaurant', label: 'مطعم', kind: SpecKind.boolean, hint: 'مطعم داخل الفندق'),
      _annualIncome, _occupancyRate, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'restaurant': PropertyTypeSpec(
    description: 'مكان مجهز لمطعم أو مقهى',
    key: 'restaurant', label: 'مطعم / كافيه', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة المطعم', _unitArea),
    fields: <SpecField>[
      _capacity, _frontageWidth, _equippedKitchen,
      SpecField(key: 'outdoorSeating', label: 'جلسات خارجية', kind: SpecKind.boolean, hint: 'جلسات خارج المطعم أو على الرصيف'),
      _municipalLicense, _hasStorage, _parkingCount, _aircon, ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'weddingHall': PropertyTypeSpec(
    description: 'قاعة للأفراح والمناسبات',
    key: 'weddingHall', label: 'قاعة أفراح ومناسبات',
    group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة القاعة', _placeArea),
    fields: <SpecField>[
      _capacity,
      SpecField(
          key: 'hallsCount', label: 'عدد القاعات', kind: SpecKind.integer,
          min: 1, max: 50,
          hint: 'عدد القاعات المستقلة في المبنى'),
      _twoSections, _equippedKitchen, _parkingCount, _municipalLicense, _aircon,
      ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'gasStation': PropertyTypeSpec(
    description: 'محطة وقود بأرضها ومرافقها',
    key: 'gasStation', label: 'محطة وقود', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      SpecField(
          key: 'pumpsCount', label: 'عدد المضخات', kind: SpecKind.integer,
          min: 0, max: 100,
          hint: 'عدد مضخات الوقود العاملة'),
      SpecField(key: 'hasStore', label: 'سوبرماركت', kind: SpecKind.boolean, hint: 'سوبرماركت أو بقالة داخل المحطة'),
      SpecField(key: 'hasWorkshop', label: 'ورشة / مغسلة', kind: SpecKind.boolean, hint: 'ورشة صيانة أو مغسلة سيارات في المحطة'),
      _streetsCount,
      SpecField(
          key: 'operatingCompany', label: 'الشركة المشغلة', kind: SpecKind.text,
          hint: 'الشركة التي تشغّل المحطة الآن، إن وُجدت'),
      _annualIncome,
    ],
    offerTypes: _commercialOffers,
  ),
  'gym': PropertyTypeSpec(
    description: 'صالة مجهزة للتمارين الرياضية',
    key: 'gym', label: 'صالة رياضية', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الصالة', _unitArea),
    fields: <SpecField>[
      _capacity, _bathrooms,
      SpecField(key: 'equipped', label: 'مجهزة بالأجهزة', kind: SpecKind.boolean, hint: 'الأجهزة الرياضية موجودة وتبقى مع الصالة'),
      SpecField(key: 'sauna', label: 'ساونا / سباحة', kind: SpecKind.boolean, hint: 'ساونا أو مسبح داخل الصالة'),
      _parkingCount, _aircon, ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'clinic': PropertyTypeSpec(
    description: 'عيادة أو مجمع طبي مجهز',
    key: 'clinic', label: 'عيادة / مجمع طبي', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة العيادة', _unitArea),
    fields: <SpecField>[
      _roomsUnit, _bathrooms, _floorNumber, _elevator, _parkingCount,
      SpecField(
          key: 'healthLicense', label: 'رقم الترخيص الصحي',
          kind: SpecKind.text, forWanted: false,
          hint: 'اختياري — يرى الزائر شارة «ترخيص صحي» لا الرقم'),
      _reception, _aircon, ..._keyMoneyFields, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'school': PropertyTypeSpec(
    description: 'مبنى مدرسة أو حضانة',
    key: 'school', label: 'مدرسة / حضانة', group: PropertyGroup.commercial,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      SpecField(
          key: 'classroomsCount', label: 'عدد الفصول', kind: SpecKind.integer,
          min: 1, max: 500,
          hint: 'عدد الفصول الدراسية في المبنى'),
      _capacity, _floors,
      SpecField(key: 'playground', label: 'ملعب / فناء', kind: SpecKind.boolean, hint: 'فناء أو ملعب للطلاب داخل المبنى'),
      SpecField(
          key: 'educationLicense', label: 'رقم ترخيص التعليم',
          kind: SpecKind.text, forWanted: false,
          hint: 'اختياري — يرى الزائر شارة «ترخيص تعليمي» لا الرقم'),
      _parkingCount, _aircon, _conditionOptional, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),

  // -------------------------------------------------------------- industrial
  'warehouse': PropertyTypeSpec(
    description: 'مبنى للتخزين والتوزيع',
    key: 'warehouse', label: 'مستودع', group: PropertyGroup.industrial,
    area: AreaQuestion('مساحة المستودع', _placeArea, required: true),
    fields: <SpecField>[
      _ceilingHeight, _doorsCount, _floorType, _loadingYard, _officeAnnex, _threePhasePower, _powerCapacity,
      _coldStorage, _highwayDistance, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'workshop': PropertyTypeSpec(
    description: 'مكان للصيانة أو التصنيع الخفيف',
    key: 'workshop', label: 'ورشة', group: PropertyGroup.industrial,
    area: AreaQuestion('مساحة الورشة', _placeArea),
    fields: <SpecField>[
      _ceilingHeight, _doorsCount, _floorType, _threePhasePower, _powerCapacity, _officeAnnex,
      ..._keyMoneyFields, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'factory': PropertyTypeSpec(
    description: 'منشأة صناعية بمكائنها أو مجهزة لها',
    key: 'factory', label: 'مصنع', group: PropertyGroup.industrial,
    area: AreaQuestion('مساحة المصنع', _placeArea, required: true),
    fields: <SpecField>[
      _ceilingHeight, _doorsCount, _floorType, _loadingYard, _officeAnnex, _threePhasePower, _powerCapacity,
      _coldStorage,
      SpecField(
          key: 'industrialLicense', label: 'رقم الرخصة الصناعية',
          kind: SpecKind.text, forWanted: false,
          hint: 'اختياري — يرى الزائر شارة «رخصة صناعية» لا الرقم'),
      _highwayDistance, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'storageUnit': PropertyTypeSpec(
    description: 'مخزن صغير للأغراض أو البضائع',
    key: 'storageUnit', label: 'مخزن', group: PropertyGroup.industrial,
    area: AreaQuestion('مساحة المخزن', _unitArea),
    fields: <SpecField>[
      _ceilingHeight,
      SpecField(key: 'groundFloor', label: 'دور أرضي', kind: SpecKind.boolean, hint: 'المخزن في الدور الأرضي'),
      SpecField(key: 'ventilated', label: 'تهوية', kind: SpecKind.boolean, hint: 'فتحات تهوية أو شفاطات هواء'),
      _separateMeter, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),
  'shed': PropertyTypeSpec(
    description: 'مساحة مسقوفة أو مسوّرة للمواشي أو المعدات',
    key: 'shed', label: 'حظيرة / سقيفة', group: PropertyGroup.industrial,
    area: AreaQuestion('مساحة الحظيرة', _placeArea),
    fields: <SpecField>[
      _ceilingHeight,
      SpecField(key: 'covered', label: 'مسقوفة بالكامل', kind: SpecKind.boolean, hint: 'السقف يغطي المساحة كلها'),
      _walled, _water, _powerOnly, _ageYears,
    ],
    offerTypes: _commercialOffers,
  ),

  // -------------------------------------------------------------------- land
  'residentialLand': PropertyTypeSpec(
    description: 'أرض مخصصة للبناء السكني',
    key: 'residentialLand', label: 'أرض سكنية', group: PropertyGroup.land,
    area: AreaQuestion('مساحة الأرض', _deedArea, required: true),
    fields: _landFields, offerTypes: _landOffers,
  ),
  'commercialLand': PropertyTypeSpec(
    description: 'أرض مخصصة للنشاط التجاري',
    key: 'commercialLand', label: 'أرض تجارية', group: PropertyGroup.land,
    area: AreaQuestion('مساحة الأرض', _deedArea, required: true),
    fields: _landFields, offerTypes: _landOffers,
  ),
  'mixedUseLand': PropertyTypeSpec(
    description: 'أرض يُسمح فيها بالبناء السكني والتجاري معًا',
    key: 'mixedUseLand', label: 'أرض سكنية تجارية', group: PropertyGroup.land,
    area: AreaQuestion('مساحة الأرض', _deedArea, required: true),
    fields: _landFields, offerTypes: _landOffers,
  ),
  'industrialLand': PropertyTypeSpec(
    description: 'أرض في منطقة صناعية',
    key: 'industrialLand', label: 'أرض صناعية', group: PropertyGroup.land,
    area: AreaQuestion('مساحة الأرض', _deedArea, required: true),
    fields: _landFields, offerTypes: _landOffers,
  ),
  'agriculturalLand': PropertyTypeSpec(
    description: 'أرض للزراعة بصك زراعي',
    key: 'agriculturalLand', label: 'أرض زراعية', group: PropertyGroup.land,
    area: AreaQuestion('مساحة الأرض', _deedArea, required: true),
    fields: <SpecField>[
      _facing, _streetWidth, _streetsCount, _planNumber, _parcelNumber, ..._landLengths,
      _levelled, _walled, _well, _deedType, _utilities,
    ],
    offerTypes: _landOffers,
  ),
  'landBlock': PropertyTypeSpec(
    description: 'مجموعة قطع أراضٍ أو مخطط كامل',
    key: 'landBlock', label: 'مخطط / بلوك أراضٍ', group: PropertyGroup.land,
    area: AreaQuestion('المساحة الإجمالية', _deedArea, required: true),
    fields: <SpecField>[
      SpecField(
          key: 'parcelsCount', label: 'عدد القطع', kind: SpecKind.integer,
          min: 1, max: 100000, required: true,
          hint: 'عدد القطع المعروضة في المخطط'),
      _planNumber, _approvedPlan,
      SpecField(
          key: 'servicesReady', label: 'الخدمات واصلة',
          kind: SpecKind.boolean,
          hint: 'الكهرباء والماء والطرق واصلة إلى المخطط'),
      _streetsCount,
    ],
    offerTypes: _landOffers,
  ),

  // ------------------------------------------------------------------- space
  // A parking has no area: a bay is counted in cars.
  'parking': PropertyTypeSpec(
    description: 'موقف سيارات أو كراج',
    key: 'parking', label: 'موقف / كراج', group: PropertyGroup.space,
    area: null,
    fields: <SpecField>[
      SpecField(
          key: 'carsCount', label: 'عدد السيارات', kind: SpecKind.integer,
          min: 1, max: 10000, required: true,
          hint: 'كم سيارة يتسع لها الموقف'),
      SpecField(key: 'covered', label: 'مغطّى', kind: SpecKind.boolean, hint: 'للموقف مظلة أو سقف'),
      SpecField(
          key: 'entranceHeight', label: 'ارتفاع المدخل', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 20,
          hint: 'أقصى ارتفاع لمركبة تدخل الموقف، بالمتر'),
      SpecField(key: 'guarded', label: 'حراسة', kind: SpecKind.boolean, hint: 'حارس أو كاميرات مراقبة في الموقف'),
    ],
    offerTypes: _commercialOffers,
  ),
  'rooftop': PropertyTypeSpec(
    description: 'سطح مبنى يؤجر لاستخدام محدد',
    key: 'rooftop', label: 'سطح للإيجار', group: PropertyGroup.space,
    area: AreaQuestion('مساحة السطح', _placeArea),
    fields: <SpecField>[
      SpecField(
          key: 'permittedActivity', label: 'الاستخدام المسموح',
          kind: SpecKind.text,
          hint: 'ما يُسمح باستخدام السطح فيه — مثال: أبراج اتصالات، جلسات'),
      _powerOnly, _water, _privateEntrance,
    ],
    offerTypes: _commercialOffers,
  ),
  // An ad space has no area: a board is its width × height, asked among its questions.
  'adSpace': PropertyTypeSpec(
    description: 'مساحة للوحة إعلانية على مبنى أو أرض',
    key: 'adSpace', label: 'مساحة إعلانية', group: PropertyGroup.space,
    area: null,
    fields: <SpecField>[
      SpecField(
          key: 'boardWidth', label: 'عرض اللوحة', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 200,
          hint: 'عرض اللوحة الإعلانية بالمتر'),
      SpecField(
          key: 'boardHeight', label: 'ارتفاع اللوحة', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 200,
          hint: 'ارتفاع اللوحة الإعلانية بالمتر'),
      SpecField(key: 'lit', label: 'مضاءة', kind: SpecKind.boolean, hint: 'اللوحة مضاءة ليلًا'),
      SpecField(
          key: 'trafficNotes', label: 'وصف الموقع والحركة',
          kind: SpecKind.text,
          hint: 'الشارع وكثافة المرور وما يراه المارة'),
    ],
    offerTypes: _commercialOffers,
  ),

  // ------------------------------------------------------- under construction
  'offPlanProject': PropertyTypeSpec(
    description: 'مشروع عقاري يباع قبل اكتمال بنائه',
    key: 'offPlanProject', label: 'مشروع على الخارطة',
    group: PropertyGroup.underConstruction,
    area: AreaQuestion('مساحة المشروع', _deedArea),
    fields: <SpecField>[
      SpecField(
          key: 'developer', label: 'المطوّر العقاري', kind: SpecKind.text,
          required: true,
          hint: 'الشركة المطوّرة للمشروع'),
      SpecField(
          key: 'unitsCount', label: 'عدد الوحدات', kind: SpecKind.integer,
          min: 1, max: 100000,
          hint: 'عدد الوحدات كلها'),
      SpecField(
          key: 'unitTypes', label: 'أنواع الوحدات', kind: SpecKind.multiChoice,
          options: <String>['فلل', 'شقق', 'دوبلكس', 'تاون هاوس', 'أراضٍ'],
          hint: 'اختر كل أنواع الوحدات الموجودة'),
      SpecField(
          key: 'deliveryDate', label: 'تاريخ التسليم المتوقع',
          kind: SpecKind.text,
          hint: 'متى يُتوقع تسليم الوحدات — مثال: 2028'),
      SpecField(
          key: 'paymentPlan', label: 'خطة السداد', kind: SpecKind.text,
          hint: 'كيف تُدفع قيمة الوحدة — مثال: 10٪ حجز والباقي على مراحل البناء'),
    ],
    offerTypes: <PropertyOfferType>[
      PropertyOfferType.offPlanSale,
      PropertyOfferType.sale,
      PropertyOfferType.partnership,
      PropertyOfferType.wantedBuy,
    ],
  ),
  'shellStructure': PropertyTypeSpec(
    description: 'مبنى اكتمل هيكله الإنشائي دون تشطيب',
    key: 'shellStructure', label: 'عظم (هيكل إنشائي)',
    group: PropertyGroup.underConstruction,
    area: AreaQuestion('مساحة الأرض', _deedArea),
    fields: <SpecField>[
      _builtArea,
      SpecField(
          key: 'completionRatio', label: 'نسبة الإنجاز', kind: SpecKind.decimal,
          unit: '٪', min: 0, max: 100,
          hint: 'كم أُنجز من الهيكل الإنشائي — مثال: 60'),
      SpecField(
          key: 'completedFloors', label: 'الأدوار المنجزة',
          kind: SpecKind.integer, min: 0, max: 200,
          hint: 'عدد الأدوار التي اكتمل هيكلها'),
      _floorsOptional, _buildingPermit, _streetsCount, _facing,
    ],
    offerTypes: _landOffers,
  ),
};

// ------------------------------------------------------------ shared blocks

/// Questions asked of every BUILT type. Empty since 19 Nov 2026: «حالة العقار» moved into the lists of the types it fits
/// (a camp, a farm, a warehouse, a bed are built and have no condition worth asking). Kept, empty, because the
/// generator and the server's composition still read a BUILT block by name.
const List<SpecField> kBuiltFields = <SpecField>[];

/// Whether a group's types are built structures (the server's composition of [kBuiltFields] reads this).
bool isBuilt(PropertyGroup group) =>
    group != PropertyGroup.land && group != PropertyGroup.space;

/// Questions asked of every type. Empty since 19 Nov 2026 («عمر العقار» and «الخدمات الواصلة» moved into the lists of
/// the types they fit). City, price, area, photos and the licences are top-level fields, never here.
const List<SpecField> kCommonFields = <SpecField>[];

/// The rent block ([PropertyOfferGroup.rent] only), each question under the rent offers it fits. A تقبيل asks none of
/// them: the buyer takes over a lease, the shop's own questions ask about it. «يومية» is retired from «دفعات الإيجار»:
/// a yearly lease is not paid by the day (stored answers keep it).
const List<SpecField> kRentFields = <SpecField>[
  SpecField(
      key: 'paymentSchedule', label: 'دفعات الإيجار', kind: SpecKind.choice,
      options: <String>['سنوية', 'نصف سنوية', 'ربع سنوية', 'شهرية', 'يومية'],
      retired: <String>['يومية'], offers: <String>['yearlyRent', 'investment'],
      hint: 'كيف تُقسَّط قيمة الإيجار خلال مدة العقد'),
  SpecField(
      key: 'deposit', label: 'مبلغ التأمين', kind: SpecKind.decimal,
      unit: 'ريال', min: 0, max: 100000000, offers: <String>['yearlyRent', 'monthlyRent', 'dailyRent'],
      hint: 'مبلغ يُرد عند نهاية العقد إذا سُلِّم العقار سليمًا'),
  SpecField(
      key: 'billsIncluded', label: 'الإيجار شامل الفواتير',
      kind: SpecKind.boolean, offers: <String>['yearlyRent', 'monthlyRent'],
      hint: 'الكهرباء والماء ضمن قيمة الإيجار'),
  SpecField(
      key: 'availableFrom', label: 'متاح من تاريخ', kind: SpecKind.text,
      offers: <String>['yearlyRent', 'monthlyRent'],
      hint: 'أول يوم يمكن السكن فيه — مثال: فورًا، أو 1 رجب'),
  SpecField(
      key: 'minimumTermMonths', label: 'أقل مدة إيجار', kind: SpecKind.integer,
      unit: 'شهر', min: 0, max: 600, offers: <String>['monthlyRent'],
      hint: 'أقل عدد أشهر تقبل التأجير له'),
];

/// Every question the type may be asked under [offer], in display order: its own list and the blocks, less what the
/// offer does not ask ([SpecField.offers]) and, for a «مطلوب» ad, what a seeker cannot know ([SpecField.forWanted]).
/// A question that waits on another ([SpecField.whenTrue]) is still in here; [askedFields] is what the form draws.
List<SpecField> fieldsFor(PropertyTypeSpec spec, PropertyOfferType offer) {
  final bool wanted = offer.group == PropertyOfferGroup.wanted;
  return <SpecField>[
    for (final SpecField f in <SpecField>[
      ...spec.fields,
      if (isBuilt(spec.group)) ...kBuiltFields,
      ...kCommonFields,
      if (offer.group == PropertyOfferGroup.rent) ...kRentFields,
    ])
      if ((f.offers == null || f.offers!.contains(offer.name)) && (!wanted || f.forWanted)) f,
  ];
}

/// What the form asks for [spec] under [offer] given the [answers] so far: [fieldsFor], less each question whose
/// parent is not answered yes (مسبح مدفأ after مسبح = نعم). The form draws these, validates these, and sends only these;
/// the advert's page reads these too. The parent must itself be asked, earlier in the list: a stale «نعم» kept from an
/// offer that asked the parent opens nothing (`property_type_questions_test.dart` holds each parent before its child).
List<SpecField> askedFields(PropertyTypeSpec spec, PropertyOfferType offer, Map<String, dynamic> answers) {
  final Set<String> asked = <String>{};
  final List<SpecField> out = <SpecField>[];
  for (final SpecField f in fieldsFor(spec, offer)) {
    final String? parent = f.whenTrue;
    if (parent != null && !(asked.contains(parent) && answers[parent] == true)) continue;
    asked.add(f.key);
    out.add(f);
  }
  return out;
}

/// [answers] cut to the keys [askedFields] asks — what the form sends (plan §2.8: «only visible answers are sent»), so
/// an answer hidden by a change of offer, or by a parent answered no, never reaches the advert.
Map<String, dynamic> askedAnswers(PropertyTypeSpec spec, PropertyOfferType offer, Map<String, dynamic> answers) {
  final Set<String> keys = <String>{for (final SpecField f in askedFields(spec, offer, answers)) f.key};
  return <String, dynamic>{
    for (final MapEntry<String, dynamic> e in answers.entries)
      if (keys.contains(e.key)) e.key: e.value,
  };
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

/// Whether [answer], given to a licence question, holds a number: a NUMERAL of any kind (`\p{N}`: the digits of every script, and
/// the superscript, circled, parenthesized and Roman forms; review LOW-1 of pwR5-PQ), or a stored number other than 0. An answer
/// written with none («لا يوجد», «قيد الإصدار») is no licence to badge and no number to hide, so it stays as written. A number
/// SPELLED in words («سبعة آلاف») is out of reach of any rule and stays too, as it does on the server. The pattern is ONE with the
/// server's (`LICENCE_NUMERAL` in backend/core's property-detail.ts), held by a test that reads both; `unicode: true` is what makes
/// `\p{N}` a property and not the letter p.
bool licenceNumberGiven(Object? answer) =>
    (answer is num && answer != 0) || (answer is String && RegExp(r'\p{N}', unicode: true).hasMatch(answer));

/// The one problem with the answer to [field], or null: the shared check ([validateSpecField]) with «أخرى: …» a good answer, and the number boxes that KEEP what they cannot read
/// (`SpecFieldInput.sendsFraction`, which the property form passes) refused by name (pwR5-PROPNUM-A; the twin of the goods form's `listingAnswerProblem`, which is its own for its «أخرى» rules).
///
/// A number the box KEPT and named: a String holding a mark or a second point («4,5», «1.2.3»), and the numbers the shared check reads as something else: «10.000» in a «ريال» question (it
/// parses as 10.0 and the shared check passes it), a stored 10.125 in a «ريال» question. Said by name with the label, before the shared check, which has no sentence for them. A String that is no number at all
/// keeps the shared sentence. A whole-number question that holds a fraction («2.5» bathrooms) is said after it: the shared check reads a number and a range, never whether it is whole, and the server refuses a
/// fraction there (`400 spec_not_whole`). A fraction is a DOUBLE, whole-valued or not: «4.000» typed in the box is 4.0, and a seller who writes thousands with a dot means four thousand, so it is refused,
/// never read as 4. A numeric String with a digit after its point is a fraction here too; «4500.» (a bare point) is whole.
String? propertyAnswerProblem(SpecField field, Object? value) {
  final NumberBoxKind? numberKind = specNumberKind(field);
  if (numberKind != null && !specAnswerMissing(value) && (value is String || (value is num && numberKind == NumberBoxKind.money))) {
    final NumberTextProblem? named = readFormNumber('$value', numberKind).problem;
    if (named != null && named != NumberTextProblem.fraction) return numberBoxSentence(named, numberKind, label: field.label);
  }
  final String? problem = validateSpecField(field, value, allowOther: true);
  if (problem != null) return problem;
  if (field.kind == SpecKind.integer) {
    final bool fraction = value is double || (value is String && RegExp(r'\.\d').hasMatch(value) && num.tryParse(value) != null);
    if (fraction) return '${field.label}: أدخل رقمًا صحيحًا بلا كسور';
  }
  return null;
}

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
  // A «مطلوب» ad states what matters to the seeker: nothing in it is required (plan §2.7).
  final bool wanted = offer.group == PropertyOfferGroup.wanted;
  for (final SpecField field in askedFields(spec, offer, specs)) {
    if (wanted && specAnswerMissing(specs[field.key])) continue;
    // One field, one message, in `catalogue/spec_field.dart` — the marketplace
    // catalogue asks the same questions of its own answers, and two copies of
    // this switch would be two dialects of the same refusal.
    final String? problem = propertyAnswerProblem(field, specs[field.key]);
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
