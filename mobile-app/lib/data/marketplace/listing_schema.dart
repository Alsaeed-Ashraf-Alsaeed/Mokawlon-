// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
/// The marketplace catalogue: every kind of thing that can be listed, and
/// every question each kind asks.
///
/// This file is the single source of truth for سوق المواد والمعدات, the same
/// way `properties/property_schema.dart` is for العقارات. Both publish forms
/// are *generated* from it — pick a type, get that type's questions — and
/// `webapp/src/lib/generated/listingSchema.ts` is a mirror produced by
/// `backend/tools/generate_listing_schema.mjs` and pinned by a drift test on the web
/// side. Change a key here and re-run the generator in the same session.
///
/// ## Why this exists
///
/// The feature it replaces stored ten fields and one image, and its only
/// category was a boolean called `wasLargeEquipment`. A ton of rebar and a
/// tower crane were the same kind of document. Nothing recorded quantity, the
/// unit it is sold in, condition, brand, delivery, or whether the thing is for
/// sale or for hire — and every one of those is the first question a buyer
/// asks.
///
/// ## What is stored where
///
/// The document carries the fields every listing has — title, price, city,
/// images, the offer, the quantity — and one `specs` map holding the answers
/// that only make sense for its type: an excavator's operating hours, a
/// cement's strength grade, a tile's dimensions. The map's keys are
/// [SpecField.key]s from this file.
///
/// ## Two things here are append-only, forever
///
/// [SpecField.key] and [ListingTypeSpec.key] are never renamed. Documents in
/// production store them, and renaming one orphans every answer filed under
/// it — the `AllCities` rule again. Labels may be reworded freely, and new
/// fields and types may be added freely. [SpecField.options] are stored
/// verbatim in Arabic, so they are append-only too.
library;

import '../catalogue/spec_field.dart';
import '../form_number_text.dart';

// `SpecField` and `SpecKind` are shared with the property catalogue: the two
// ask entirely different questions, but a question has one shape, and
// `SpecFieldInput` renders any of them.
export '../catalogue/spec_field.dart' show SpecField, SpecKind;

// -------------------------------------------------------------- ceilings

/// KEEP IN SYNC with `LISTING_LIMITS` (web) and `listingFieldsOk` (rules).
///
/// Ten, as properties allow. A materials seller photographing a pallet from
/// four angles is not padding; a seller with forty photos is.
const int kMaxListingImages = 10;

/// One photo, not three.
///
/// Properties ask for three because a building has an outside, an inside and a
/// street. A bag of cement has one meaningful photograph, and demanding three
/// would push honest sellers into padding the gallery with duplicates. A
/// `wanted` post is exempt entirely — it advertises a need, not a thing.
const int kMinListingImages = 1;

/// How long a listing runs before it retires itself.
///
/// Ninety, against a property's sixty. Stock moves slower than a lease, and a
/// supplier who lists a product line does not expect to re-post it every two
/// months.
const int kListingDurationDays = 90;

/// KEEP IN SYNC with the API's cap on the map (`specs`' `maxProperties`,
/// listing-routes.ts).
///
/// Sixty, not the property catalogue's forty. The worst case here is an
/// equipment rental, which composes the type's own questions with
/// [kCommonFields], [kMachineFields] and [kRentFields] and lands around
/// fifty-two. Forty would have refused every one of them at the rules boundary
/// — and refused it *after* the seller filled the form, which is the worst
/// place to find out.
const int kMaxSpecEntries = 60;

// --------------------------------------------------------------- families

/// The shelf above the group, and the reason this catalogue is two levels
/// deeper than the property one.
///
/// A bag of cement and a tower crane are both listings, and *nothing* they are
/// asked overlaps. Without this level, `kCommonFields` has to be the
/// intersection of the two — which is almost empty — and every type ends up
/// re-declaring its own unit block, which is the forty-near-copies failure the
/// catalogue exists to prevent.
///
/// So the family selects which shared block of questions applies: things
/// counted in units (طن، كيس، لوح) or things described as machines (سنة الصنع،
/// ساعات التشغيل). Persisted by `.name`.
///
/// `other` is the escape hatch, and it is last on purpose. A seller whose
/// goods are none of the four still has somewhere to file them rather than
/// abandoning the form — and «الصنف خارج نطاق مواد ومعدات البناء» is already a
/// one-tap reject reason in the moderation queue, so the cost of letting
/// something through here is one review, not a wrong board. It takes the unit
/// block, because a thing nobody has classified is still counted in something.
enum ListingFamily { materials, equipment, tools, spareParts, other }

extension ListingFamilyLabel on ListingFamily {
  String get label {
    switch (this) {
      case ListingFamily.materials:
        return 'مواد بناء';
      case ListingFamily.equipment:
        return 'معدات';
      case ListingFamily.tools:
        return 'عدد وأدوات';
      case ListingFamily.spareParts:
        return 'قطع غيار';
      case ListingFamily.other:
        return 'أخرى';
    }
  }
}

// ---------------------------------------------------------------- groups

/// The top shelf of the catalogue — the aisle a buyer walks down first.
///
/// The materials half follows SASO's own five-part building-materials
/// regulation rather than an invented scheme, so the vocabulary matches the
/// one suppliers already use on their own paperwork. The equipment half
/// follows how the Saudi rental market actually segments.
///
/// Persisted by `.name`, never by index, like every enum in this data layer.
///
/// The five `misc*` members are the per-family escape hatches, last so they
/// sit at the end of every chip row. Each holds exactly one type — «أخرى» —
/// and exists so that a seller whose goods match no group is not left picking
/// a wrong one, which is what a closed catalogue with no door gets you.
///
/// They stay OUT of the enum's comment block: `enumMembers` in
/// `backend/tools/generate_listing_schema.mjs` splits this body on commas and keeps
/// bare words, so a comma inside a comment here silently drops the member
/// after it from the site's mirror.
enum ListingGroup {
  binders,
  metals,
  masonry,
  aggregates,
  insulation,
  tiles,
  sanitary,
  electrical,
  pipes,
  openings,
  finishes,
  wood,
  buildingSystems,
  heavyEquipment,
  plantEquipment,
  liftingEquipment,
  siteEquipment,
  transport,
  shoring,
  tools,
  safety,
  spareParts,
  miscMaterials,
  miscEquipment,
  miscTools,
  miscSpareParts,
  miscGeneral,
}

extension ListingGroupInfo on ListingGroup {
  /// Which shared question block this group's types inherit.
  ListingFamily get family {
    switch (this) {
      case ListingGroup.heavyEquipment:
      case ListingGroup.liftingEquipment:
      case ListingGroup.siteEquipment:
      case ListingGroup.transport:
      case ListingGroup.shoring:
      case ListingGroup.plantEquipment:
        return ListingFamily.equipment;
      case ListingGroup.tools:
      case ListingGroup.safety:
        return ListingFamily.tools;
      case ListingGroup.spareParts:
      case ListingGroup.miscSpareParts:
        return ListingFamily.spareParts;
      case ListingGroup.miscTools:
        return ListingFamily.tools;
      case ListingGroup.miscEquipment:
        return ListingFamily.equipment;
      case ListingGroup.miscGeneral:
        return ListingFamily.other;
      default:
        return ListingFamily.materials;
    }
  }

  String get label {
    switch (this) {
      case ListingGroup.binders:
        return 'الأسمنت والروابط';
      case ListingGroup.metals:
        return 'الحديد والمعادن';
      case ListingGroup.masonry:
        return 'الطوب والبلوك والخرسانة';
      case ListingGroup.aggregates:
        return 'الرمل والحصى والردم';
      case ListingGroup.insulation:
        return 'العزل والتكسية';
      case ListingGroup.tiles:
        return 'البلاط والسيراميك والرخام';
      case ListingGroup.sanitary:
        return 'الأدوات الصحية والسباكة';
      case ListingGroup.electrical:
        return 'الكهرباء والإنارة';
      case ListingGroup.pipes:
        return 'الأنابيب وشبكات المياه';
      case ListingGroup.openings:
        return 'الأبواب والنوافذ والزجاج';
      case ListingGroup.finishes:
        return 'الدهانات والتشطيبات';
      case ListingGroup.wood:
        return 'الأخشاب والألواح';
      // The systems a building has rather than the materials it is made of:
      // a lift, a duct run, a fire panel. They were nowhere — an elevator
      // supplier had `electrical` and a `wasLargeEquipment`-shaped hole.
      case ListingGroup.buildingSystems:
        return 'أنظمة المباني';
      case ListingGroup.heavyEquipment:
        return 'المعدات الثقيلة';
      // Split out of `heavyEquipment`, which had reached ten types — the exact
      // number a group filter's `in` will carry. A crusher and a batching
      // plant are production plant, not earthmoving machines, so the split
      // falls where the market already draws it. Safe to move: the group is
      // never stored on a document, only the type key is.
      case ListingGroup.plantEquipment:
        return 'معدات الإنتاج والرصف';
      case ListingGroup.liftingEquipment:
        return 'الرافعات والمنصات';
      case ListingGroup.siteEquipment:
        return 'معدات الموقع';
      case ListingGroup.transport:
        return 'معدات النقل';
      case ListingGroup.shoring:
        return 'السقالات والشدات';
      case ListingGroup.tools:
        return 'العدد والأدوات';
      case ListingGroup.safety:
        return 'السلامة والحماية';
      case ListingGroup.spareParts:
        return 'قطع الغيار والملحقات';
      // One `return` each, never a fall-through: `getterSwitch` in the
      // generator reads the case immediately above a return, and the rest
      // reach the site's mirror as `undefined`.
      //
      // And each label is DISTINCT, not four repetitions of «أخرى». The site's
      // board writes this label into the URL and reads it back through
      // `groupFrom` in `webapp/src/app/marketplace/(board)/page.tsx`, which
      // resolves it with a `find` — so two groups sharing a label means the
      // second is unreachable from the board, and its listings are filtered as
      // the first's.
      case ListingGroup.miscMaterials:
        return 'مواد أخرى';
      case ListingGroup.miscEquipment:
        return 'معدات أخرى';
      case ListingGroup.miscTools:
        return 'عدد وأدوات أخرى';
      case ListingGroup.miscSpareParts:
        return 'قطع غيار أخرى';
      case ListingGroup.miscGeneral:
        return 'غير مصنّف';
    }
  }
}

// ----------------------------------------------------------------- offers

/// The three boards. Each is a page of its own, not a filter on one page.
///
/// That distinction is load-bearing: the group is *always* part of every board
/// query, which is what holds the composite-index count at fifteen instead of
/// forty-five. It is the same decision the property board made and for the
/// same reason.
enum ListingOfferGroup { sale, rent, wanted }

extension ListingOfferGroupLabel on ListingOfferGroup {
  String get label {
    switch (this) {
      case ListingOfferGroup.sale:
        return 'للبيع';
      case ListingOfferGroup.rent:
        return 'للإيجار';
      case ListingOfferGroup.wanted:
        return 'مطلوب';
    }
  }
}

/// What is actually being offered, within a board.
///
/// `rent` is «للإيجار», the offer of its own that replaces the four rents (goods plan §2.1; the database has had it since 0517). It is
/// APPENDED LAST, so the order of the nine before it, which the database's ordinals and the catalogue generator both count, does not
/// move: it is the tenth. The four old rents, `clearance` and `exchange` stay in the enum for the rows that carry them and no type offers
/// them any more (the form draws the modes a type has, goods plan B4). (No comment inside the enum body: the generator splits it on commas.)
enum ListingOfferType {
  sale,
  clearance,
  exchange,
  dailyRent,
  weeklyRent,
  monthlyRent,
  withOperator,
  wantedBuy,
  wantedRent,
  rent,
}

extension ListingOfferTypeInfo on ListingOfferType {
  ListingOfferGroup get group {
    switch (this) {
      case ListingOfferType.sale:
      case ListingOfferType.clearance:
      case ListingOfferType.exchange:
        return ListingOfferGroup.sale;
      case ListingOfferType.dailyRent:
      case ListingOfferType.weeklyRent:
      case ListingOfferType.monthlyRent:
      case ListingOfferType.withOperator:
      case ListingOfferType.rent:
        return ListingOfferGroup.rent;
      case ListingOfferType.wantedBuy:
      case ListingOfferType.wantedRent:
        return ListingOfferGroup.wanted;
    }
  }

  String get label {
    switch (this) {
      case ListingOfferType.sale:
        return 'للبيع';
      case ListingOfferType.clearance:
        return 'تصفية';
      case ListingOfferType.exchange:
        return 'مبادلة';
      case ListingOfferType.dailyRent:
        return 'إيجار يومي';
      case ListingOfferType.weeklyRent:
        return 'إيجار أسبوعي';
      case ListingOfferType.monthlyRent:
        return 'إيجار شهري';
      case ListingOfferType.withOperator:
        return 'إيجار مع مشغّل';
      case ListingOfferType.wantedBuy:
        return 'مطلوب للشراء';
      case ListingOfferType.wantedRent:
        return 'مطلوب للإيجار';
      case ListingOfferType.rent:
        return 'للإيجار';
    }
  }

  /// The catalogue's own word for what the price of this offer is per, read by the catalogue generator and nothing else: it becomes
  /// `listing_offer_types.price_unit_label` in the reference seed and the site's mirror. NO SCREEN DRAWS IT any more: a price is worded by
  /// [Listing.priceLabel] from the price unit the listing stores (goods plan B2), so a rent priced «لكل شهر» under a daily offer reads
  /// «ريال / شهر», not this. `rent` has none, because its period is the price unit, as migration 0517 writes it (`''`).
  String get priceUnitLabel {
    switch (this) {
      case ListingOfferType.dailyRent:
      case ListingOfferType.withOperator:
        return 'ريال / يوم';
      case ListingOfferType.weeklyRent:
        return 'ريال / أسبوع';
      case ListingOfferType.monthlyRent:
        return 'ريال / شهر';
      case ListingOfferType.rent:
        return '';
      default:
        return 'ريال';
    }
  }
}

/// Rebuilds an offer type from its stored `.name`, tolerating anything else.
///
/// A document written by a build that knew a type this one does not must not
/// crash the board; it degrades to the closest thing in its own group, exactly
/// as `propertyOfferTypeFrom` does. The rent group degrades to `rent`, the offer that names no period of its own: the first
/// type of the group in the enum is «إيجار يومي», and an offer this build does not know is not known to be by the day.
ListingOfferType listingOfferTypeFrom(Object? value, {Object? group}) {
  final String raw = (value is String ? value : '').trim();
  for (final ListingOfferType t in ListingOfferType.values) {
    if (t.name == raw) return t;
  }
  final String rawGroup = (group is String ? group : '').trim();
  for (final ListingOfferGroup g in ListingOfferGroup.values) {
    if (g.name != rawGroup) continue;
    if (g == ListingOfferGroup.rent) return ListingOfferType.rent;
    return ListingOfferType.values.firstWhere(
      (ListingOfferType t) => t.group == g,
      orElse: () => ListingOfferType.sale,
    );
  }
  return ListingOfferType.sale;
}

ListingOfferGroup listingOfferGroupFrom(Object? value) {
  final String raw = (value is String ? value : '').trim();
  for (final ListingOfferGroup g in ListingOfferGroup.values) {
    if (g.name == raw) return g;
  }
  return ListingOfferGroup.sale;
}

// ------------------------------------------------------------------ units

/// How a thing is counted when it is sold.
///
/// Stored on the document rather than in `specs`, because it is half of the
/// price: «٩٠٠ ريال» against «٩٠٠ ريال / طن» are different offers. Each type
/// declares the units that make sense for it — cement in أكياس, rebar in أطنان,
/// tiles in أمتار مربعة — so the form offers three options rather than
/// twenty-one. «ساعة» and «يوم» are here for the old rows that carry them as a
/// sale unit; no type lists them (goods plan §5.1). «ملليلتر» and «برميل» are
/// appended, so the order the database counts (its ordinals 20 and 21) holds.
const List<String> kListingUnits = <String>[
  'قطعة',
  'كيس',
  'طن',
  'كيلوجرام',
  'متر مكعب',
  'متر مربع',
  'متر طولي',
  'لوح',
  'لفة',
  'لتر',
  'جالون',
  'علبة',
  'كرتون',
  'طقم',
  'طبلية',
  'وجبة نقل',
  'ساعة',
  'يوم',
  'وحدة',
  'ملليلتر',
  'برميل',
];

// What an «أخرى» type is sold in (goods plan §5.1): the family's own, never a time word. A generic good takes every unit but the two times.
const List<String> _otherMaterialUnits = <String>[
  'قطعة',
  'كيس',
  'طن',
  'كيلوجرام',
  'متر مكعب',
  'متر مربع',
  'متر طولي',
  'لوح',
  'لفة',
  'لتر',
  'جالون',
  'علبة',
  'كرتون',
  'طقم',
  'طبلية',
  'وجبة نقل',
  'وحدة',
  'ملليلتر',
  'برميل',
];
const List<String> _otherEquipmentUnits = <String>['وحدة', 'قطعة'];
const List<String> _otherToolUnits = <String>['قطعة', 'طقم', 'كرتون', 'وحدة'];
const List<String> _otherPartUnits = <String>['قطعة', 'طقم', 'كرتون', 'وحدة', 'لتر'];

// -------------------------------------------------------- shared questions

// Declared once and reused across types so two types can never ask the same
// thing with different keys.

const SpecField _origin = SpecField(
    key: 'origin', label: 'بلد المنشأ', kind: SpecKind.text,
    hint: 'بلد الصنع أو الاستخراج لا الاستيراد، مثل تركيا أو اليابان');
const SpecField _manufactureYear = SpecField(
    key: 'manufactureYear', label: 'سنة الصنع', kind: SpecKind.integer,
    min: 1950, max: 2100,
    hint: 'من لوحة الصانع أو الاستمارة إن وُجدت، مثل 2018');
const SpecField _operatingHours = SpecField(
    key: 'operatingHours', label: 'ساعات التشغيل', kind: SpecKind.integer,
    unit: 'ساعة', min: 0, max: 200000,
    hint: 'من عداد الساعات في المعدة لا الكيلومترات، مثل 4500 ساعة');
/// «ساعات التشغيل» of a generator set (goods catalogue C4): the reading of its engine hour meter, which a buyer or a hirer of a used generator asks first. The same key, label, kind, unit and range as `_operatingHours` (the machine block of the equipment family),
/// which is what keeps the one key declared the same under a type and under the machine block (F7: `listing-detail.db.test.ts` compares kind, range and options); the hint is the generator own (the machine block says «لا الكيلومترات», a vehicle).
/// Asked of a sale and a hire only (`offers`): a wish to buy or to hire a generator is not asked an hour count, as a wish is not asked the machine block either.
const SpecField _operatingHoursGenerator = SpecField(
    key: 'operatingHours', label: 'ساعات التشغيل', kind: SpecKind.integer,
    unit: 'ساعة', min: 0, max: 200000,
    hint: 'من عداد ساعات المولد، مثل 4500 ساعة',
    offers: <String>['sale', 'rent']);
const SpecField _powerSource = SpecField(
    key: 'powerSource', label: 'مصدر الطاقة', kind: SpecKind.choice,
    options: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
    hint: 'الوقود أو الكهرباء التي يعمل بها، كما في بيانات الصانع');
const SpecField _capacityTons = SpecField(
    key: 'capacityTons', label: 'الحمولة', kind: SpecKind.decimal,
    unit: 'طن', min: 0, max: 5000,
    hint: 'أقصى وزن يحمله أو يرفعه بالطن، كما في لوحة بياناته');
const SpecField _reachMeters = SpecField(
    key: 'reachMeters', label: 'أقصى ارتفاع أو وصول', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 500,
    hint: 'ارتفاع الرفع أو مدى الذراع بالمتر، كما في كتالوج المعدة');
const SpecField _warrantyMonths = SpecField(
    key: 'warrantyMonths', label: 'مدة الضمان', kind: SpecKind.integer,
    unit: 'شهر', min: 0, max: 240,
    hint: 'ضمان العيوب منك أو من الوكيل، واتركها فارغة إن لم يكن ضمان');
const SpecField _sasoCertified = SpecField(
    key: 'sasoCertified', label: 'مطابق للمواصفة السعودية (SASO)',
    kind: SpecKind.boolean,
    hint: 'نعم إن كانت له شهادة من هيئة المواصفات السعودية');
const SpecField _batchDate = SpecField(
    key: 'batchDate', label: 'تاريخ الإنتاج أو التشغيلة', kind: SpecKind.text,
    hint: 'التاريخ المطبوع على العبوة أو الكيس كتاريخ إنتاج');
const SpecField _shelfLifeMonths = SpecField(
    key: 'shelfLifeMonths', label: 'مدة الصلاحية المتبقية',
    kind: SpecKind.integer, unit: 'شهر', min: 0, max: 240,
    hint: 'كم شهرًا بقي قبل انتهاء الصلاحية المطبوعة عليه، مثل 6');
const SpecField _colour = SpecField(
    key: 'colour', label: 'اللون', kind: SpecKind.text,
    hint: 'الغالب على المنتج، مع رقمه إن كان له رقم في كتالوج المصنّع');
const SpecField _dimensions = SpecField(
    key: 'dimensions', label: 'المقاس', kind: SpecKind.text,
    hint: 'الأبعاد مع وحدتها، مثل 120×60 سم أو 6×3 م');
// «المقاس» of a unit of masonry, which is three-dimensional (a block is 40×20×20 cm), where the shared one is a flat piece's or a cabin's. The same key, label and kind, so the seed is unchanged; only the hint differs (as with `_thicknessLayerMm`).
const SpecField _dimensionsMasonry = SpecField(
    key: 'dimensions', label: 'المقاس', kind: SpecKind.text,
    hint: 'الأبعاد الثلاثة مع وحدتها، مثل 40×20×20 سم');
const SpecField _thicknessMm = SpecField(
    key: 'thicknessMm', label: 'السماكة', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'سُمك القطعة بالمليمتر كما في بيانات المصنع، مثل 12');
// «المقاس» and «السماكة» of an interlock paver, a flat piece sold by its face and its thickness (a paver is 20×10 cm and 6 or 8 cm thick), where the masonry's «المقاس» is a three-dimensional block's and the shared «السماكة» a board's. The same keys, labels, kinds, units and
// ranges as those two, in the same place of the type's list, so the seed is unchanged; only the hints differ (as with `_dimensionsMasonry`).
const SpecField _dimensionsPaver = SpecField(
    key: 'dimensions', label: 'المقاس', kind: SpecKind.text,
    hint: 'طول القطعة وعرضها، مثل 20×10 سم');
const SpecField _thicknessPaverMm = SpecField(
    key: 'thicknessMm', label: 'السماكة', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'سُمك البلاطة بالمليمتر، مثل 60 أو 80');
// «السماكة» of three things that are not a piece: the layer a waterproofing or a fireproofing leaves once it is applied, and the wall of a pipe. The same key, a different thing measured (goods plan §9, b12).
const SpecField _thicknessLayerMm = SpecField(
    key: 'thicknessMm', label: 'السماكة', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'سُمك الطبقة المنفَّذة بالمليمتر، من بيانات المنتج، مثل 4');
const SpecField _thicknessPipeWallMm = SpecField(
    key: 'thicknessMm', label: 'السماكة', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'سُمك جدار الماسورة بالمليمتر، من بيانات المصنع، مثل 3.2');
const SpecField _gradeText = SpecField(
    key: 'gradeText', label: 'الدرجة أو الرتبة', kind: SpecKind.text,
    hint: 'الدرجة كما هي مكتوبة في شهادة المصنع أو الفاتورة');
const SpecField _diameterMm = SpecField(
    key: 'diameterMm', label: 'القطر', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'القياس الاسمي المكتوب على المنتج، مثل 25');
// «القطر», «الدرجة أو الرتبة», «السماكة» and «اللون» of the tools types whose things are not what the shared ones above were worded for (goods plan §9, B8c): a welding rod is 2.5 to 5 mm (the shared example, 25, is a bar's or a pipe's)
// and a wire 0.8 to 1.6, a cutting disc is 1 to 3 mm thick and 115 to 230 across (a bit is a few mm), a rod's grade is a class printed on its box (not a mill certificate), and a traffic cone has no paint number. The same key, label,
// kind, unit and range as the shared declaration, so the seed is unchanged; only the hint differs (as with `_dimensionsMasonry`).
const SpecField _diameterWeldMm = SpecField(
    key: 'diameterMm', label: 'القطر', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'المكتوب على علبة الإلكترود أو لفة السلك، مثل 3.2 أو 1.2');
const SpecField _gradeWeldText = SpecField(
    key: 'gradeText', label: 'الدرجة أو الرتبة', kind: SpecKind.text,
    hint: 'مكتوبة على العلبة أو الأسطوانة، مثل E7018');
const SpecField _diameterAbrasiveMm = SpecField(
    key: 'diameterMm', label: 'القطر', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'المكتوب على القرص أو اللقمة أو الريشة بالمليمتر، مثل 115');
const SpecField _thicknessAbrasiveMm = SpecField(
    key: 'thicknessMm', label: 'السماكة', kind: SpecKind.decimal,
    unit: 'مم', min: 0, max: 5000,
    hint: 'المطبوعة على القرص أو الريشة بالمليمتر، مثل 1.6');
const SpecField _colourTraffic = SpecField(
    key: 'colour', label: 'اللون', kind: SpecKind.text,
    hint: 'الغالب على القطعة، مثل برتقالي أو أحمر وأبيض');
// «مصدر الطاقة» of a demolition hammer: the chips are fuels and electricity, and a pneumatic or a hydraulic hammer (two of the hammer's own kinds) is neither, so the seller of one was told to pick «أخرى». Since goods catalogue C4 a hammer is NOT asked it
// (`kNeverAskedOfType`): its own question «طريقة التشغيل» (`hammerDrive`, declared on the type) asks what it works by, with the chips a hammer has (a cord, a battery, petrol, a compressor, a hydraulic line). The declaration is kept, so an old row's answer still shows on its
// page and an old app still sends it. The same key, label, kind and options as `_powerSource` (the power tool, the machine block's types and waterPump ask it; generatorSet has its own, `_powerSourceGenerator`; solarSystem declares it and is not asked it, `kNeverAskedOfType`), so the seed is unchanged; only the hint differs.
const SpecField _powerSourceHammer = SpecField(
    key: 'powerSource', label: 'مصدر الطاقة', kind: SpecKind.choice,
    options: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
    hint: 'الكهرباء أو الوقود، واختر أخرى للهوائية والهيدروليكية');
// «مصدر الطاقة» of a generator set: the fuel its engine burns, from the plate. «كهرباء» and «يدوي» are not fuels (a generator makes electricity and is not worked by hand), so they are retired here and never offered (goods catalogue C2). The same key, label, kind and the SAME
// six options in the same order as `_powerSource`, which is what keeps the seed unchanged and the one key declared the same under a type and under the machine block (F7: `listing-detail.db.test.ts` compares kind, range and options); the hint is the generator's own.
const SpecField _powerSourceGenerator = SpecField(
    key: 'powerSource', label: 'مصدر الطاقة', kind: SpecKind.choice,
    options: <String>['ديزل', 'بنزين', 'كهرباء', 'هجين', 'يدوي', 'أخرى'],
    retired: <String>['كهرباء', 'يدوي'],
    hint: 'الوقود الذي يشغّل محرك المولد، كما في لوحة بياناته');

/// The one question every «أخرى» type asks, and the reason the escape hatch
/// is not a hole in the catalogue: the seller names the thing in their own
/// words, so a moderator reading the queue can file it, and a buyer reading
/// the page knows what it is. Required, on every one of them.
const SpecField _otherKind = SpecField(
    key: 'otherKind', label: 'حدد الصنف', kind: SpecKind.text,
    required: true,
    hint: 'اسمه الشائع عند التجار، مع نوعه أو مقاسه أو موديله');

/// Shared because more than one type asks them, and a second inline copy is
/// how one list of options quietly becomes two lists that disagree.
const SpecField _fireRating = SpecField(
    key: 'fireRating', label: 'مقاومة الحريق', kind: SpecKind.choice,
    options: <String>['غير مصنّف', '30 دقيقة', '60 دقيقة', '90 دقيقة',
      '120 دقيقة', '180 دقيقة', '240 دقيقة', 'أخرى'],
    hint: 'المدة التي يصمد فيها أمام الحريق، كما في شهادة الاختبار');
const SpecField _glazing = SpecField(
    key: 'glazing', label: 'الزجاج', kind: SpecKind.choice,
    options: <String>['مفرد', 'دبل جلاس', 'سيكوريت', 'لامينيت', 'عاكس',
      'مقاوم للحريق', 'أخرى'],
    hint: 'طبقات الزجاج المركّب في الفتحة ومعالجته');
const SpecField _ipRating = SpecField(
    key: 'ipRating', label: 'درجة الحماية', kind: SpecKind.choice,
    options: <String>['IP20', 'IP44', 'IP54', 'IP65', 'IP66', 'IP67',
      'أخرى'],
    hint: 'رمز IP على القطعة، يبيّن حمايتها من الغبار والماء');
const SpecField _tankCapacityL = SpecField(
    key: 'tankCapacityL', label: 'السعة', kind: SpecKind.decimal,
    unit: 'لتر', min: 0, max: 1000000,
    hint: 'حجم الخزان من الداخل كما في بيانات المصنع');
const SpecField _powerWatt = SpecField(
    key: 'powerWatt', label: 'القدرة', kind: SpecKind.decimal,
    unit: 'واط', min: 0, max: 100000,
    hint: 'مكتوبة بالواط على القطعة أو العبوة');
const SpecField _areaM2 = SpecField(
    key: 'areaM2', label: 'المساحة', kind: SpecKind.decimal,
    unit: 'م²', min: 0, max: 1000000,
    hint: 'إجمالي ما يغطيه المنتج بالمتر المربع، مثل 500');
const SpecField _spanM = SpecField(
    key: 'spanM', label: 'البحر (العرض)', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 200,
    hint: 'المسافة بين الركيزتين الرئيسيتين على جانبي الهيكل، مثل 24');
/// «التركيب والفك»: who puts a hired scaffold or formwork up on the site and takes it down when the hire ends, and whether that costs extra. Asked of every type of the
/// shoring group, and only when it is HIRED (`offers`: goods plan §5.2, S21). The catalogue declares it on the type, as every question; the form asks it under a rent
/// alone (`askedFor`), so a sale or a wish never meets it.
const SpecField _installDismantle = SpecField(
    key: 'installDismantle', label: 'التركيب والفك', kind: SpecKind.choice,
    options: <String>['مشمول', 'على المستأجر', 'برسوم إضافية', 'أخرى'],
    hint: 'من يركّبها ويفكّها عند المستأجر، وهل في ذلك رسوم',
    offers: <String>['rent']);
const SpecField _installIncluded = SpecField(
    key: 'installationIncluded', label: 'السعر شامل التركيب',
    kind: SpecKind.boolean,
    hint: 'نعم إذا كان السعر يشمل تركيبه في الموقع');

const SpecField _lengthMeters = SpecField(
    key: 'lengthM', label: 'الطول', kind: SpecKind.decimal,
    unit: 'م', min: 0, max: 1000,
    hint: 'طول القطعة بالمتر، أو أقصى طول لها إن كانت تُمدّ، مثل 3');
const SpecField _compressiveStrength = SpecField(
    key: 'compressiveStrength', label: 'مقاومة الضغط', kind: SpecKind.decimal,
    unit: 'كجم/سم²', min: 0, max: 2000,
    hint: 'كما في تقرير فحص القطعة بالمختبر، مثل 70');
const SpecField _waterAbsorption = SpecField(
    key: 'waterAbsorption', label: 'امتصاص الماء', kind: SpecKind.decimal,
    unit: '٪', min: 0, max: 100,
    hint: 'نسبة وزن الماء الذي تمتصه القطعة إلى وزنها، من تقرير الفحص');
// سابر is the Saudi conformity platform; a certificate number is the thing a
// buyer of regulated materials actually checks.
const SpecField _saberCert = SpecField(
    key: 'saberCert', label: 'رقم شهادة المطابقة (سابر)', kind: SpecKind.text,
    hint: 'الرقم المكتوب على شهادة المنتج الصادرة عبر منصة سابر');
const SpecField _enginePowerHp = SpecField(
    key: 'enginePowerHp', label: 'قدرة المحرك', kind: SpecKind.decimal,
    unit: 'حصان', min: 0, max: 10000,
    hint: 'بالحصان، والكيلوواط الواحد يساوي 1.34 حصان تقريبًا');
const SpecField _operatingWeightTon = SpecField(
    key: 'operatingWeightTon', label: 'وزن التشغيل', kind: SpecKind.decimal,
    unit: 'طن', min: 0, max: 2000,
    hint: 'وزن المعدة جاهزة للعمل بالطن، كما في كتالوجها، مثل 20');
const SpecField _bucketCapacityM3 = SpecField(
    key: 'bucketCapacityM3', label: 'سعة البكت', kind: SpecKind.decimal,
    unit: 'م³', min: 0, max: 100,
    hint: 'حجم البكت بالمتر المكعب كما في الكتالوج، مثل 1.2');
const SpecField _driveType = SpecField(
    key: 'driveType', label: 'نوع الجر', kind: SpecKind.choice,
    options: <String>['عجل', 'جنزير', 'ثابت', 'مقطورة', 'أخرى'],
    hint: 'ما تسير عليه المعدة بنفسها، وثابت أو مقطورة إن كانت لا تسير');
const SpecField _cabinAc = SpecField(
    key: 'cabinAc', label: 'كابينة مكيفة', kind: SpecKind.boolean,
    hint: 'نعم إذا كانت الكابينة مغلقة ومكيّفة، لا إن كانت مكشوفة');
const SpecField _attachmentsIncluded = SpecField(
    key: 'attachmentsIncluded', label: 'الملحقات المرفقة',
    kind: SpecKind.multiChoice,
    options: <String>['بكت حفر', 'بكت تسوية', 'مطرقة هدم (بريكر)', 'كسارة',
      'شوكة', 'ريبر', 'قاطع', 'مثقاب أوجر', 'لا يوجد', 'أخرى'],
    hint: 'الملحقات التي تأتي مع المعدة، واختر كل ما ينطبق');
/// «النوع» of a crusher plant (goods catalogue C4): the type spans crushers and screens, and a buyer asks which first. The chips are in the order of the process, each the plain Arabic name with the name the crews call it, as the catalogue words a kind elsewhere («دق (إمباكت)»);
/// «محطة كسارة كاملة» is a whole line sold as one good, and the hint says so. Optional, so an old row opens with it empty and saves without answering. The first of the type's questions (`crusherScreen`), so the six it already had move up one place in the seed.
const SpecField _crusherKind = SpecField(
    key: 'crusherKind', label: 'النوع', kind: SpecKind.choice,
    options: <String>['كسارة فكية (جو)', 'كسارة مخروطية (كون)', 'كسارة صدمية (إمباكت)',
      'غربال اهتزازي (سكرين)', 'محطة كسارة كاملة', 'أخرى'],
    hint: 'بحسب طريقة التكسير، والغربال يفرز المقاسات، والمحطة خط كامل');
/// «الإنتاجية» of a crusher plant (goods catalogue C4): the key of the asphalt plant (`plantOutputTph`, the one «output per hour» key in tons), declared again for the crusher with its own hint, which names what a crusher makes. The last of the type's questions.
/// Not the pump's `outputM3PerHour` («معدل الضخ» is a rate in cubic metres).
const SpecField _crusherOutputTph = SpecField(
    key: 'plantOutputTph', label: 'الإنتاجية', kind: SpecKind.decimal,
    unit: 'طن/ساعة', min: 0, max: 2000,
    hint: 'أقصى كمية ركام تنتجها المعدة في الساعة بالطن، مثل 150');
/// «الإنتاجية» of a concrete batching plant (goods catalogue C4): a new key, not the pump's `outputM3PerHour` («معدل الضخ» is a pump's rate, not a plant's output). After its engine power.
const SpecField _batchOutputM3PerHour = SpecField(
    key: 'plantOutputM3PerHour', label: 'الإنتاجية', kind: SpecKind.decimal,
    unit: 'م³/ساعة', min: 0, max: 500,
    hint: 'أقصى كمية خرسانة تنتجها المحطة في الساعة، مثل 60');
/// «قابلية النقل» of a mixing plant: fixed in its place or moved between sites. One declaration, one hint, for the asphalt plant that has always asked it and the concrete batching plant that asks it since goods catalogue C4 (a concrete plant is fixed, mounted on a trailer or
/// modular in the same way). The options are the server's: a chip it does not list is dropped as an unknown choice.
const SpecField _plantMobility = SpecField(
    key: 'plantMobility', label: 'قابلية النقل', kind: SpecKind.choice,
    options: <String>['ثابتة', 'متنقلة', 'شبه متنقلة', 'أخرى'],
    hint: 'ثابتة تبقى في موضعها، ومتنقلة تُنقل بين المواقع');

/// Asked of every listing, in every family, under every deal type.
///
/// `brand` and `model` are NOT here, and neither are the quantity, the unit or
/// the order minimum. All five are top-level document fields — the board
/// filters and sorts on them — and the publish form has its own controls. As
/// catalogue fields as well they were asked twice, and worse: the form only
/// showed its own brand box for equipment, so a materials listing filled the
/// spec copy and left the indexed field empty, which is a brand filter that
/// silently matches nothing.
///
/// Deliberately short. Everything else hangs off the family or the offer,
/// because a question asked where it does not apply is the noise this
/// catalogue exists to remove — and a required question asked where it does
/// not apply is a form nobody can submit.
const List<SpecField> kCommonFields = <SpecField>[
  SpecField(
      key: 'condition',
      label: 'الحالة',
      kind: SpecKind.choice,
      options: <String>[
        'جديد',
        'مستعمل - ممتاز',
        'مستعمل - جيد',
        'مستعمل - يحتاج صيانة',
        'مجدّد',
        'فائض مشروع',
        'سكراب',
        'أي حالة',
      ],
      required: true,
      hint: 'فائض مشروع: جديد زاد عن مشروع، ومجدّد: مستعمل أُعيد تأهيله'),
  _origin,
  SpecField(
      key: 'sellerKind',
      label: 'صفة المعلن',
      kind: SpecKind.choice,
      options: <String>['مصنع', 'موزّع / وكيل', 'تاجر تجزئة', 'مقاول', 'فرد',
          'أخرى'],
      required: true,
      hint: 'صفتك أنت كصاحب الإعلان، لا صفة الشركة المصنّعة'),
  SpecField(
      key: 'paymentTerms',
      label: 'طريقة السداد',
      kind: SpecKind.choice,
      options: <String>[
        'كاش عند التسليم',
        'تحويل مقدم',
        'دفعة ومتبقي',
        'آجل 30 يوم',
        'آجل 60 يوم',
        'حسب الاتفاق',
        'أخرى',
      ],
      hint: 'دفعة ومتبقي: جزء مقدّم ثم الباقي، وآجل: الدفع بعد التسليم'),
];

/// Things counted in units — every family except equipment.
///
/// A tower crane has no «وزن العبوة», and asking it is exactly the noise a
/// per-type catalogue is for.
///
/// The quantity, the unit and the order minimum are NOT here. They are
/// top-level document fields — the board filters and sorts on them — and the
/// publish form has its own controls for them. Declaring them here as well
/// asked the seller for the same three numbers twice, in two sections, with
/// nothing keeping the answers in step. Found by clicking through the form
/// rather than by reading it: on screen the repetition is obvious and in the
/// source the two lists are four hundred lines apart.
const List<SpecField> kUnitFields = <SpecField>[
  SpecField(
      key: 'piecesPerUnit',
      label: 'عدد القطع في الوحدة',
      kind: SpecKind.integer,
      min: 1,
      max: 100000,
      hint: 'القطع لا العبوات، مثل 12، واتركه فارغًا لما لا يُعدّ بالقطعة'),
  SpecField(
      key: 'packageWeight',
      label: 'وزن العبوة',
      kind: SpecKind.decimal,
      unit: 'كجم',
      min: 0,
      max: 5000,
      hint: 'وزن ما في العبوة دون وزن العبوة نفسها، مثل 50'),
];

/// Things described as machines — the equipment family only.
///
/// Nothing here is `required`, on purpose: a «مطلوب حفار» listing legitimately
/// has no serial number and no year, and required-ness cannot vary by offer.
///
/// The registration fields are not decoration. SASO's مركز تنظيم المعدات
/// الثقيلة registers heavy equipment and licenses its operators, and a crane on
/// a Saudi site without a valid periodic inspection certificate is the same
/// kind of problem as a property advertisement without a REGA licence.
const List<SpecField> kMachineFields = <SpecField>[
  _manufactureYear,
  _operatingHours,
  _powerSource,
  SpecField(
      key: 'serialNumber',
      label: 'الرقم التسلسلي (الشاصي)',
      kind: SpecKind.text,
      hint: 'مختوم على هيكل المعدة أو لوحتها، وفي الاستمارة إن وُجدت'),
  SpecField(
      key: 'hercRegistered',
      label: 'مسجّلة في مركز تنظيم المعدات الثقيلة',
      kind: SpecKind.boolean,
      hint: 'نعم إن سُجّلت المعدة في المركز التابع لهيئة المواصفات'),
  SpecField(
      key: 'inspectionValidTo',
      label: 'صلاحية شهادة الفحص الدوري',
      kind: SpecKind.text,
      hint: 'تاريخ انتهاء الشهادة كما هو مكتوب عليها، لا تاريخ إصدارها'),
  SpecField(
      key: 'maintenanceStatus',
      label: 'حالة الصيانة',
      kind: SpecKind.choice,
      options: <String>[
        'صيانة دورية بالوكالة',
        'صيانة دورية بورشة',
        'تحتاج صيانة',
        'غير معروف',
        'أخرى',
      ],
      hint: 'بالوكالة عند وكيل الماركة المعتمد، وبورشة عند ورشة أخرى'),
  SpecField(
      key: 'ownershipDoc',
      label: 'إثبات الملكية',
      kind: SpecKind.choice,
      options: <String>[
        'استمارة / رخصة سير',
        'فاتورة شراء',
        'بيان جمركي',
        'عقد',
        'لا يوجد',
        'أخرى',
      ],
      hint: 'وثيقة باسم المالك، أو البيان الجمركي إن كانت مستوردة'),
];

/// Asked when the listing OFFERS something — sale and rent, never مطلوب.
///
/// A مطلوب post forced to answer «التوفر: متوفر الآن» is answering a question
/// about a thing it does not have.
const List<SpecField> kSupplyFields = <SpecField>[
  SpecField(
      key: 'availability',
      label: 'التوفر',
      kind: SpecKind.choice,
      options: <String>[
        'متوفر الآن',
        'متوفر حسب الطلب',
        'دفعة قادمة',
        'كمية محدودة',
        'أخرى',
      ],
      required: true,
      hint: 'جاهزة عندك للتسليم، أو تجهّزها بعد الطلب، أو في دفعة قادمة'),
  SpecField(
      key: 'leadTimeDays',
      label: 'مدة التوريد',
      kind: SpecKind.integer,
      unit: 'يوم',
      min: 0,
      max: 365,
      hint: 'من تأكيد الطلب حتى تسليمه للمشتري، مثل 3'),
  SpecField(
      key: 'deliveryScope',
      label: 'نطاق التوصيل',
      kind: SpecKind.choice,
      options: <String>[
        'بدون توصيل',
        'داخل المدينة',
        'داخل المنطقة',
        'جميع مناطق المملكة',
      ],
      required: true,
      hint: 'أبعد مكان توصّل إليه، وبدون توصيل إن كان الاستلام من عندك'),
  SpecField(
      key: 'deliveryIncluded',
      label: 'السعر شامل التوصيل',
      kind: SpecKind.boolean,
      hint: 'نعم إذا لم يدفع المشتري أجرة إضافية للتوصيل إلى موقعه'),
  SpecField(
      key: 'offloading',
      label: 'التنزيل والتفريغ',
      kind: SpecKind.choice,
      options: <String>['على المشتري', 'مشمول في السعر', 'مقابل رسوم إضافية',
          'أخرى'],
      hint: 'من ينزّل البضاعة عند وصولها للمشتري، وهل في ذلك رسوم'),
  _warrantyMonths,
];

/// The extra questions a hire adds.
const List<SpecField> kRentFields = <SpecField>[
  SpecField(
      key: 'withOperator',
      label: 'التأجير مع مشغّل',
      kind: SpecKind.choice,
      options: <String>['بدون مشغل', 'مع مشغل', 'الخياران متاحان', 'أخرى'],
      required: true,
      hint: 'هل يرافقها مشغّل من عندك، أم يشغّلها المستأجر بنفسه'),
  SpecField(
      key: 'minRentalPeriod',
      label: 'أقل مدة إيجار',
      kind: SpecKind.choice,
      options: <String>[
        'ساعة',
        'نصف يوم',
        'يوم',
        'أسبوع',
        'شهر',
        'ستة أشهر',
        'سنة',
        '3 أشهر',
        'مدة المشروع',
        'أخرى',
      ],
      required: true,
      retired: <String>['نصف يوم', '3 أشهر'],
      hint: 'أقصر مدة تقبل التأجير بها، ومدة المشروع: حتى ينتهي العمل'),
  SpecField(
      key: 'shiftHours',
      label: 'ساعات الوردية',
      kind: SpecKind.integer,
      unit: 'ساعة',
      min: 1,
      max: 24,
      hint: 'ساعات العمل في اليوم التي يغطيها السعر، مثل 8 أو 10'),
  SpecField(
      key: 'transportIncluded',
      label: 'النقل إلى الموقع مشمول',
      kind: SpecKind.boolean,
      hint: 'نعم إذا لم يدفع المستأجر أجرة نقل المعدة إلى موقعه'),
  SpecField(
      key: 'fuelResponsibility',
      label: 'الوقود على',
      kind: SpecKind.choice,
      options: <String>['المؤجر', 'المستأجر', 'مشمول في السعر', 'أخرى'],
      // «مشمول في السعر» is «المؤجر» said twice: the owner who pays the fuel has put it in the rent. Kept in the options (a stored answer stays valid and shown), never offered again (goods catalogue C2).
      retired: <String>['مشمول في السعر'],
      hint: 'من يدفع ثمن الوقود، وإن دفعه المؤجر فهو داخل الإيجار'),
  SpecField(
      key: 'maintenanceResponsibility',
      label: 'الصيانة والأعطال على',
      kind: SpecKind.choice,
      options: <String>['المؤجر', 'المستأجر', 'أخرى'],
      hint: 'على من تقع الصيانة الدورية وإصلاح الأعطال أثناء الإيجار'),
  SpecField(
      key: 'insuranceCover',
      label: 'التأمين',
      kind: SpecKind.choice,
      options: <String>['على المؤجر (مشمول)', 'على المستأجر', 'لا يوجد',
          'أخرى'],
      hint: 'وثيقة تأمين على المعدة لدى شركة تأمين، لا مبلغ الضمان'),
  SpecField(
      key: 'rentDeposit',
      label: 'مبلغ التأمين (الضمان)',
      kind: SpecKind.decimal,
      unit: 'ريال',
      min: 0,
      max: 10000000,
      hint: 'مبلغ تأخذه من المستأجر ضمانًا لسلامة المعدة وإعادتها'),
];

/// The extra questions a مطلوب adds.
const List<SpecField> kWantedFields = <SpecField>[
  SpecField(
      key: 'requestScope',
      label: 'نطاق الطلب',
      kind: SpecKind.choice,
      options: <String>[
        'توريد فقط',
        'توريد وتركيب',
        'تأجير',
        'تأجير بدون مشغل',
        'تأجير مع مشغل',
        'أخرى',
      ],
      required: true,
      retired: <String>['تأجير'],
      hint: 'هل تريد التوريد وحده، أم معه التركيب في موقعك'),
  SpecField(
      key: 'neededByDate',
      label: 'مطلوب قبل تاريخ',
      kind: SpecKind.text,
      hint: 'آخر يوم تقبل أن تستلم فيه ما تطلبه'),
  SpecField(
      key: 'neededDuration',
      label: 'المدة المطلوبة',
      kind: SpecKind.text,
      hint: 'كم تحتاج المعدة في الموقع، مثل 10 أيام أو 3 أشهر'),
  SpecField(
      key: 'deliveryToSite',
      label: 'مطلوب التوصيل للموقع',
      kind: SpecKind.boolean,
      hint: 'نعم إذا كنت لا تريد استلام الطلب بنفسك من المورّد'),
];

// -------------------------------------------------------------- the types

/// One kind of thing, and the questions it asks.
class ListingTypeSpec {
  const ListingTypeSpec({
    required this.key,
    required this.label,
    required this.group,
    required this.fields,
    this.units = kListingUnits,
    this.offerTypes = _rentableOffers,
  });

  /// The stored `category`. Latin, stable, never renamed.
  final String key;
  final String label;
  final ListingGroup group;
  final List<SpecField> fields;

  /// The units this type is actually sold in, so the form offers three rather
  /// than twenty-one (goods plan §5.1). Defaults to all of them for a type that
  /// has not been narrowed. The two time units, «ساعة» and «يوم», are in [kListingUnits] for the old rows that carry
  /// them and are in no type's list: a good is priced by time only when it is HIRED, and that is a period, not a unit.
  final List<String> units;

  /// The modes this type is offered in (goods plan §2.2): [_sellOffers] (sale and wanted to buy) where a bag of cement is not hired,
  /// [_rentableOffers] (and rent, and wanted to rent) where it is. A type that names none is offered [_rentableOffers]: the «أخرى» types.
  /// Never an old key (`clearance`, `exchange`, `dailyRent`, …): those are read, not offered.
  final List<ListingOfferType> offerTypes;
}

/// The offers a type that names none is offered: it is rentable, so all four (goods plan §2.2). The catalogue generator reads this list by
/// name for the same types (`backend/tools/generate_listing_schema.mjs`), so the seed's pairs and the form agree. Only the «أخرى» types name
/// none: each of the 27 had the four old rents, and each is hired by the same six periods as any other.
const List<ListingOfferType> _rentableOffers = <ListingOfferType>[
  ListingOfferType.sale,
  ListingOfferType.rent,
  ListingOfferType.wantedBuy,
  ListingOfferType.wantedRent,
];

// ------------------------------------------------- which offers apply

// A new type is justified only when it asks different questions. Otherwise it
// is an option on an existing type's `*Kind` field — which is why there is one
// `concreteBlock` with a nine-way kind rather than nine block types.

// A good is offered in the modes it HAS (goods plan §2.1, §2.2, owner 25 Nov 2026): «للبيع» and «مطلوب للشراء» for every type, and «للإيجار»
// and «مطلوب للإيجار» for every type that was hired under any of the four old rents (74 of the 146, the 27 «أخرى» included). Which period a
// rent is priced by is no longer a choice of OFFER but of PRICE: every rentable type offers the same six, so no type lists them. The old keys
// (`clearance`, `exchange`, `dailyRent`, `weeklyRent`, `monthlyRent`, `withOperator`) stay in the enum for the rows that carry them and are
// offered by no type: step 1 draws chips by mode, and an old key is folded onto its mode when it is read.

/// Consumed, installed or resold, and never hired: cement, sand, block, paint, steel, tiles, doors, a bag of anything. Sold, and wanted to buy.
const List<ListingOfferType> _sellOffers = <ListingOfferType>[
  ListingOfferType.sale,
  ListingOfferType.wantedBuy,
];

// ------------------------------------------------ shared question blocks

/// Bulk fill: sand, gravel, backfill. Sold by the load, not the piece.
const List<SpecField> _aggregateFields = <SpecField>[
  SpecField(
      key: 'aggregateKind',
      label: 'النوع',
      kind: SpecKind.choice,
      options: <String>[
        'رمل أحمر', 'رمل أبيض', 'رمل لياسة', 'رمل دوسري', 'دفان',
        'بحص زيرو', 'بحص 3/8', 'بحص 3/4', 'بيسكورس', 'صبة مخلوط',
        'ركام مغسول', 'طرطشة',
        'أخرى',
      ],
      required: true,
      hint: 'اسمها المتداول عند المقاولين، باللون أو المقاس أو الاستعمال'),
  SpecField(
      key: 'nominalSizeMm', label: 'المقاس الاسمي', kind: SpecKind.decimal,
      unit: 'مم', min: 0, max: 500,
      hint: 'أكبر حجم لحبّات المادة بالمليمتر، مثل 19 لبحص 3/4'),
  SpecField(key: 'washed', label: 'مغسول', kind: SpecKind.boolean,
      hint: 'نعم إذا غُسلت المادة من الطين والأتربة قبل البيع'),
  // Salt content is the question that decides whether it may touch concrete.
  SpecField(
      key: 'sulfateTested', label: 'مفحوص أملاح / كبريتات',
      kind: SpecKind.boolean,
      hint: 'نعم إذا فُحص محتوى الأملاح والكبريتات بمختبر'),
  SpecField(key: 'sourceQuarry', label: 'المصدر / الكسارة', kind: SpecKind.text,
      hint: 'اسم الكسارة أو المنطقة التي جُلبت منها المادة'),
  SpecField(
      key: 'truckLoadM3', label: 'حجم النقلة', kind: SpecKind.decimal,
      unit: 'م³', min: 0, max: 200,
      hint: 'حمولة الشاحنة الواحدة بالمتر المكعب، مثل 20'),
];

/// Bagged binders: cement, mortar, gypsum, tile adhesive, grout.
const List<SpecField> _bagGoodsFields = <SpecField>[
  _batchDate,
  _shelfLifeMonths,
  _sasoCertified,
  _saberCert,
  SpecField(
      key: 'palletCount', label: 'عدد الأكياس في الطبلية',
      kind: SpecKind.integer, min: 1, max: 500,
      hint: 'كما تصل من المصنع، مثل 40 كيسًا'),
  SpecField(
      key: 'storageCondition', label: 'ظروف التخزين', kind: SpecKind.choice,
      options: <String>['مستودع مغطى', 'مظلل', 'مكشوف', 'أخرى'],
      hint: 'مكان حفظ الأكياس قبل التسليم، فالرطوبة تُفسد ما فيها'),
];

// «مصمت / مفرغ» and «عازل» of a unit of masonry, declared once so that the interlock pavers (which are never asked them, `kNeverAskedOfType`) can carry the masonry's other questions in the same order without spreading the list.
const SpecField _solidHollow = SpecField(
    key: 'solidHollow', label: 'مصمت / مفرغ', kind: SpecKind.choice,
    options: <String>['مصمت', 'مفرغ فتحتين', 'مفرغ 3 فتحات', 'هوردي',
        'أخرى'],
    hint: 'عدد الفتحات الداخلية في القطعة، والمصمت بلا فتحات');
const SpecField _insulated = SpecField(
    key: 'insulated', label: 'عازل', kind: SpecKind.boolean,
    hint: 'نعم إذا كانت القطعة تحوي مادة عزل داخلها');

/// Units of masonry, asked by three types: `concreteBlock`, `redBrick` and `precastConcrete` (a kerbstone is an option of the precast piece, not a type). `interlockPavers` does not use this list: it spells its own out, and is never asked `_solidHollow` or `_insulated` (`kNeverAskedOfType`).
const List<SpecField> _masonryFields = <SpecField>[
  _dimensionsMasonry,
  _compressiveStrength,
  _waterAbsorption,
  _colour,
  _sasoCertified,
  _solidHollow,
  _insulated,
];

/// Flat surfaces: ceramic, porcelain, marble, stone, cladding.
const List<SpecField> _surfaceFields = <SpecField>[
  _dimensions,
  _thicknessMm,
  _colour,
  _waterAbsorption,
  SpecField(
      key: 'surfaceFinish', label: 'نوع السطح', kind: SpecKind.choice,
      options: <String>[
        'مطفي', 'لامع', 'مصنفر', 'مشطوف', 'خشن', 'مضاد للانزلاق', 'مصقول',
        'أخرى',
      ],
      hint: 'ملمس وجه القطعة ولمعانه'),
  SpecField(
      key: 'areaPerBox', label: 'المساحة في الصندوق', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100,
      hint: 'مكتوبة على الكرتون أو الصندوق، مثل 1.44'),
  SpecField(
      key: 'application', label: 'الاستخدام', kind: SpecKind.multiChoice,
      options: <String>[
        'أرضيات داخلية', 'جدران داخلية', 'أرضيات خارجية', 'واجهات',
        'مسابح', 'درج', 'مطابخ ودورات مياه',
        'أخرى',
      ],
      hint: 'الأماكن التي تصلح لها القطعة بحسب بيانات المنتج'),
];

/// Liquids: paint, sealant, liquid membrane, epoxy, admixture.
const List<SpecField> _liquidFields = <SpecField>[
  SpecField(
      key: 'baseType', label: 'الأساس', kind: SpecKind.choice,
      options: <String>[
        'مائي', 'زيتي', 'أكريليك', 'إيبوكسي', 'بولي يوريثين',
        'بيتوميني', 'إسمنتي', 'سيليكوني',
        'أخرى',
      ],
      hint: 'المادة التي يقوم عليها المنتج، مكتوبة على العبوة'),
  SpecField(
      key: 'packageVolumeL', label: 'حجم العبوة', kind: SpecKind.decimal,
      unit: 'لتر', min: 0, max: 10000,
      hint: 'مكتوب على العبوة باللتر، مثل 18'),
  SpecField(
      key: 'coveragePerUnit', label: 'التغطية للوحدة', kind: SpecKind.decimal,
      unit: 'م²', min: 0, max: 100000,
      hint: 'المساحة التي يغطيها بطبقة واحدة، من بيانات العبوة'),
  _colour,
  _batchDate,
  _shelfLifeMonths,
  _saberCert,
];

/// Rolled and drawn metal: rebar, mesh, sections, sheet.
const List<SpecField> _steelFields = <SpecField>[
  _gradeText,
  _diameterMm,
  _thicknessMm,
  SpecField(
      key: 'coating', label: 'المعالجة السطحية', kind: SpecKind.choice,
      options: <String>['أسود', 'مجلفن', 'مدهون', 'مطلي', 'ستانلس', 'أخرى'],
      hint: 'ما يغطي سطح المعدن لحمايته من الصدأ أو للتزيين'),
  SpecField(
      key: 'millCertificate', label: 'شهادة مصنع (Mill Cert)',
      kind: SpecKind.boolean,
      hint: 'نعم إذا توفرت شهادة المصنع بتحليل المعدن وخواصه'),
  _sasoCertified,
  _saberCert,
];

/// Earthmoving plant.
const List<SpecField> _earthmovingFields = <SpecField>[
  _enginePowerHp,
  _operatingWeightTon,
  _bucketCapacityM3,
  _driveType,
  _cabinAc,
  _attachmentsIncluded,
];

/// Lifting and handling plant.
const List<SpecField> _liftingFields = <SpecField>[
  _capacityTons,
  _reachMeters,
  _driveType,
  _cabinAc,
  SpecField(
      key: 'outriggers', label: 'أرجل استناد (جكات)', kind: SpecKind.boolean,
      hint: 'نعم إذا كان لها أرجل تمتد لتثبيتها أثناء الرفع'),
  SpecField(
      key: 'loadChart', label: 'جدول أحمال متوفر', kind: SpecKind.boolean,
      hint: 'نعم إذا كان معها جدول يبيّن الحمولة عند كل ارتفاع ومدى'),
  SpecField(
      key: 'indoorUse', label: 'صالحة للاستخدام الداخلي',
      kind: SpecKind.boolean,
      hint: 'نعم إذا كانت مصممة للعمل داخل المباني، كالكهربائية'),
];

/// Spare parts and attachments.
const List<SpecField> _partFields = <SpecField>[
  SpecField(key: 'partNumber', label: 'رقم القطعة', kind: SpecKind.text,
      hint: 'مكتوب على القطعة أو علبتها، أو في كتالوج قطع المعدة'),
  SpecField(key: 'fitsBrand', label: 'تناسب ماركة', kind: SpecKind.text,
      hint: 'ماركة المعدة التي تناسبها لا ماركة القطعة، مثل كوماتسو'),
  SpecField(key: 'fitsModel', label: 'تناسب موديل', kind: SpecKind.text,
      hint: 'موديل المعدة كما في لوحتها أو كتالوجها، مثل PC200'),
  SpecField(
      key: 'partGrade', label: 'نوع القطعة', kind: SpecKind.choice,
      options: <String>['أصلية (وكالة)', 'تجارية', 'مستعملة', 'مجدّدة',
          'أخرى'],
      // «مستعملة» and «مجدّدة» say the part's CONDITION, which «الحالة» below asks (it offers «مستعمل» and «مجدّد»): this question is who made it. Kept in the options (a stored answer stays valid and shown), never offered again (goods catalogue C2).
      retired: <String>['مستعملة', 'مجدّدة'],
      hint: 'الأصلية من الوكيل والتجارية من مصنع آخر، وحالتها تُسأل أدناه'),
  SpecField(
      key: 'testedWorking', label: 'مفحوصة وتعمل', kind: SpecKind.boolean,
      hint: 'نعم إذا جُرّبت القطعة على معدة وثبت أنها تعمل'),
];

// -------------------------------------------------------------- the map

/// Every kind of thing that can be listed.
///
/// The rule that keeps this from sprawling: **a new type is justified only
/// when it asks different questions.** Otherwise it is an option on an
/// existing type's `*Kind` field — which is why there is one `concreteBlock`
/// with a nine-way kind rather than nine block types, and one `pipesFittings`
/// covering ten materials.
const Map<String, ListingTypeSpec> kListingTypes = <String, ListingTypeSpec>{
  'cement': ListingTypeSpec(
    key: 'cement', label: 'أسمنت', group: ListingGroup.binders,
    fields: <SpecField>[
      SpecField(key: 'cementType', label: 'نوع الأسمنت', kind: SpecKind.choice,
          options: <String>['بورتلاندي عادي (OPC)', 'مقاوم للأملاح (SRC)',
            'تشطيب', 'أبيض', 'مخلوط (بوزولاني)', 'سريع التصلد', 'أسمنت آبار',
            'أخرى'],
          required: true,
          hint: 'كما هو مكتوب على الكيس أو في بيانات المصنع'),
      SpecField(key: 'strengthClass', label: 'رتبة المقاومة',
          kind: SpecKind.choice,
          options: <String>['32.5N', '32.5R', '42.5N', '42.5R', '52.5N',
              'أخرى'],
          hint: 'مكتوبة على الكيس، مثل 42.5N'),
      SpecField(key: 'packaging', label: 'التعبئة', kind: SpecKind.choice,
          options: <String>['كيس', 'سائب (بلك)', 'جامبو باج', 'أخرى'], required: true,
          hint: 'كيف يُسلَّم الطن — سائبًا في صهريج أو معبّأً في أكياس'),
      ..._bagGoodsFields,
    ],
    units: <String>['كيس', 'طبلية', 'طن'],
    offerTypes: _sellOffers,
  ),
  'readyMixConcrete': ListingTypeSpec(
    key: 'readyMixConcrete', label: 'خرسانة جاهزة', group: ListingGroup.binders,
    fields: <SpecField>[
      SpecField(key: 'concreteStrength', label: 'مقاومة الضغط (28 يوم)',
          kind: SpecKind.choice,
          options: <String>['150 كجم/سم²', '200 كجم/سم²', '250 كجم/سم²',
            '300 كجم/سم²', '350 كجم/سم²', '400 كجم/سم²', '450 كجم/سم²',
            '500 كجم/سم²', '600 كجم/سم²', 'أخرى'], required: true,
          hint: 'الرقم المحدد في مواصفة الخلطة أو مخطط المشروع'),
      SpecField(key: 'slumpCm', label: 'الهبوط (سلمب)', kind: SpecKind.decimal,
          unit: 'سم', min: 0, max: 30,
          hint: 'ليونة الخرسانة عند الصب بالسنتيمتر، مثل 10'),
      SpecField(key: 'admixtures', label: 'الإضافات', kind: SpecKind.multiChoice,
          options: <String>['ملدن', 'ملدن فائق', 'مؤخر شك', 'معجل شك',
            'ألياف', 'مقاوم للماء', 'بدون', 'أخرى'],
          hint: 'مواد تُضاف للخلطة لتحسين خصائصها، اختر كل ما ينطبق'),
      SpecField(key: 'pumpIncluded', label: 'مضخة الخرسانة مشمولة',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان السعر يشمل مضخة ترفع الخرسانة للصب'),
      SpecField(key: 'minPourM3', label: 'أقل كمية للصبة',
          kind: SpecKind.decimal, unit: 'م³', min: 0, max: 1000,
          hint: 'أقل كمية تُورَّد في الصبة الواحدة، مثل 3'),
      SpecField(key: 'cubeTestIncluded', label: 'مكعبات اختبار مع الصبة',
          kind: SpecKind.boolean,
          hint: 'نعم إذا أخذ المورّد مكعبات من الصبة وفحصها بالمختبر'),
      _sasoCertified,
    ],
    units: <String>['متر مكعب'],
    offerTypes: _sellOffers,
  ),
  'mortarPlaster': ListingTypeSpec(
    key: 'mortarPlaster', label: 'مونة ولياسة جاهزة', group: ListingGroup.binders,
    fields: <SpecField>[..._bagGoodsFields, _colour],
    units: <String>['كيس', 'طبلية', 'طن'],
    offerTypes: _sellOffers,
  ),
  'gypsumPowder': ListingTypeSpec(
    key: 'gypsumPowder', label: 'جبس ومساحيق', group: ListingGroup.binders,
    fields: <SpecField>[..._bagGoodsFields],
    units: <String>['كيس', 'طبلية', 'طن'],
    offerTypes: _sellOffers,
  ),
  'sand': ListingTypeSpec(
    key: 'sand', label: 'رمل', group: ListingGroup.aggregates,
    fields: <SpecField>[..._aggregateFields],
    units: <String>['متر مكعب', 'طن', 'وجبة نقل'],
    offerTypes: _sellOffers,
  ),
  'gravel': ListingTypeSpec(
    key: 'gravel', label: 'بحص وركام', group: ListingGroup.aggregates,
    fields: <SpecField>[..._aggregateFields],
    units: <String>['متر مكعب', 'طن', 'وجبة نقل'],
    offerTypes: _sellOffers,
  ),
  'fillSoil': ListingTypeSpec(
    key: 'fillSoil', label: 'دفان وردم', group: ListingGroup.aggregates,
    fields: <SpecField>[..._aggregateFields],
    units: <String>['متر مكعب', 'طن', 'وجبة نقل'],
    offerTypes: _sellOffers,
  ),
  'concreteBlock': ListingTypeSpec(
    key: 'concreteBlock', label: 'بلوك خرساني', group: ListingGroup.masonry,
    fields: <SpecField>[
      SpecField(key: 'blockKind', label: 'نوع البلوك', kind: SpecKind.choice,
          options: <String>['عادي', 'مصمت', 'عازل', 'بركاني', 'هوردي',
            'بخار (أوتوكليف)', 'سوبركس', 'ديكوري', 'خرساني خفيف', 'أخرى'],
          required: true,
          // «مصمت» and «هوردي» are chips of «مصمت / مفرغ» and «عازل» is the yes or no «عازل», both asked below: this question is the material and the making. Kept in the options (a stored answer stays valid and shown), never offered again (goods catalogue C2).
          retired: <String>['مصمت', 'عازل', 'هوردي'],
          hint: 'خامة البلوك وصنعه، والمصمت والعازل والهوردي تُسأل أدناه'),
      SpecField(key: 'blockSize', label: 'المقاس', kind: SpecKind.choice,
          options: <String>['10 سم', '15 سم', '20 سم', '25 سم', '30 سم',
            '40 سم', 'مقاس خاص', 'أخرى'], required: true,
          // «مقاس خاص» says there is a special size and nowhere to say which: the «المقاس» of the piece is not asked of a block any more (C1), so the size is written in «أخرى» (C2). Kept in the options (a stored answer stays valid and shown, and an old row that also
          // holds its size opens with it written in «أخرى», see openListingInForm), never offered again. No apostrophe in a comment inside a type: the catalogue generator reads this list quote by quote.
          retired: <String>['مقاس خاص'],
          hint: 'سماكة الجدار الذي يبنيه، مثل 20 للبلوك 40×20×20'),
      ..._masonryFields,
    ],
    units: <String>['قطعة', 'طبلية', 'متر مربع'],
    offerTypes: _sellOffers,
  ),
  'redBrick': ListingTypeSpec(
    key: 'redBrick', label: 'طوب أحمر', group: ListingGroup.masonry,
    fields: <SpecField>[..._masonryFields],
    units: <String>['قطعة', 'طبلية', 'متر مربع'],
    offerTypes: _sellOffers,
  ),
  'precastConcrete': ListingTypeSpec(
    key: 'precastConcrete', label: 'منتجات خرسانية سابقة الصب', group: ListingGroup.masonry,
    fields: <SpecField>[
      SpecField(key: 'precastKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['بردورات', 'مناهل وغرف تفتيش', 'بلاطات ودرج',
            'أعمدة وكمرات', 'جدران سابقة الصب', 'هوردي وبلوك أسقف',
            'مواسير خرسانية', 'مصدات ومنشآت طرق', 'خزانات وبيارات',
            'أخرى'],
          hint: 'يحدد استخدام القطعة في الموقع'),..._masonryFields],
    units: <String>['قطعة', 'طبلية', 'متر مربع'],
    offerTypes: _sellOffers,
  ),
  'interlockPavers': ListingTypeSpec(
    key: 'interlockPavers', label: 'انترلوك وبلاط رصف', group: ListingGroup.masonry,
    fields: <SpecField>[
      _dimensionsPaver, _compressiveStrength, _waterAbsorption, _colour,
      _sasoCertified, _solidHollow, _insulated, _thicknessPaverMm,
    ],
    units: <String>['متر مربع', 'قطعة', 'طبلية'],
    offerTypes: _sellOffers,
  ),
  'rebar': ListingTypeSpec(
    key: 'rebar', label: 'حديد تسليح', group: ListingGroup.metals,
    fields: <SpecField>[
      SpecField(key: 'rebarGrade', label: 'درجة الحديد', kind: SpecKind.choice,
          options: <String>['Grade 40', 'Grade 60 (ASTM A615)', 'Grade 75',
            'B500B', 'مقاوم للزلازل (Grade 60S)', 'أخرى'], required: true,
          hint: 'مختومة على السيخ نفسه وفي شهادة المصنع'),
      SpecField(key: 'rebarDiameter', label: 'القطر', kind: SpecKind.choice,
          options: <String>['8 مم', '10 مم', '12 مم', '14 مم', '16 مم',
            '18 مم', '20 مم', '22 مم', '25 مم', '28 مم', '32 مم', '40 مم',
            'أخرى'],
          required: true,
          hint: 'مقاس السيخ الاسمي كما في شهادة المصنع'),
      SpecField(key: 'rebarForm', label: 'الشكل', kind: SpecKind.choice,
          options: <String>['أسياخ 12 م', 'أسياخ 6 م', 'لفة (كويل)',
            'مقصوص ومثني جاهز', 'أخرى'], required: true,
          hint: 'كيف يُسلَّم الحديد — بطول السيخ أو لفة أو مقصوصًا جاهزًا'),
      SpecField(key: 'cutAndBendService', label: 'خدمة القص والثني متاحة',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان الحديد يُقصّ ويُثنى حسب مخطط المشتري'),
      ..._steelFields,
    ],
    units: <String>['طن', 'كيلوجرام', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'wireMesh': ListingTypeSpec(
    key: 'wireMesh', label: 'شبك حديد (حصيرة)', group: ListingGroup.metals,
    fields: <SpecField>[..._steelFields, _dimensions],
    units: <String>['قطعة', 'متر مربع', 'طبلية'],
    offerTypes: _sellOffers,
  ),
  'steelSections': ListingTypeSpec(
    key: 'steelSections', label: 'مقاطع ومسطحات حديد', group: ListingGroup.metals,
    fields: <SpecField>[..._steelFields],
    units: <String>['طن', 'كيلوجرام', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'sandwichPanel': ListingTypeSpec(
    key: 'sandwichPanel', label: 'ساندوتش بانل', group: ListingGroup.metals,
    fields: <SpecField>[
      SpecField(key: 'coreMaterial', label: 'مادة القلب', kind: SpecKind.choice,
          options: <String>['بولي يوريثين', 'بوليسترين', 'صوف صخري', 'أخرى'],
          hint: 'المادة العازلة بين وجهي اللوح المعدنيين'),
      _thicknessMm, _colour, _sasoCertified,
    ],
    units: <String>['متر مربع', 'لوح'],
    offerTypes: _sellOffers,
  ),
  'aluminiumProfile': ListingTypeSpec(
    key: 'aluminiumProfile', label: 'ألمنيوم ومقاطع', group: ListingGroup.metals,
    fields: <SpecField>[..._steelFields],
    units: <String>['متر طولي', 'قطعة', 'لفة'],
    offerTypes: _sellOffers,
  ),
  'scrapMetal': ListingTypeSpec(
    key: 'scrapMetal', label: 'سكراب وخردة معادن', group: ListingGroup.metals,
    fields: <SpecField>[
      SpecField(key: 'scrapKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['حديد خردة', 'ألمنيوم', 'نحاس', 'ستانلس',
            'رصاص', 'بطاريات', 'كابلات', 'مخلفات معدنية مختلطة',
            'أخرى'],
          hint: 'المعدن الغالب في الكمية كلها'),_gradeText],
    units: <String>['طن', 'كيلوجرام', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'waterproofing': ListingTypeSpec(
    key: 'waterproofing', label: 'عزل مائي', group: ListingGroup.insulation,
    fields: <SpecField>[
      SpecField(key: 'waterproofKind', label: 'نوع العزل', kind: SpecKind.choice,
          options: <String>['رول أسفلتي (ممبرين)', 'بيتومين سائل',
            'برايمر أسفلتي', 'إسمنتي مرن', 'بولي يوريثين', 'أكريليك',
            'إيبوكسي', 'بنتونايت', 'ووتر ستوب', 'أخرى'], required: true,
          hint: 'شكل مادة العزل وطريقة تنفيذها'),
      SpecField(key: 'application', label: 'موضع الاستخدام',
          kind: SpecKind.multiChoice,
          options: <String>['أسطح', 'دورات مياه', 'أساسات وقواعد',
            'خزانات مياه', 'مسابح', 'جدران استنادية', 'مواقف سيارات', 'أخرى'],
          hint: 'الأماكن التي يصلح لها العزل بحسب بيانات المنتج'),
      SpecField(key: 'uvResistant', label: 'مقاوم للأشعة فوق البنفسجية',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان العزل يتحمل التعرض المباشر للشمس'),
      ..._liquidFields, _thicknessLayerMm,
    ],
    units: <String>['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة', 'لفة', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'thermalInsulation': ListingTypeSpec(
    key: 'thermalInsulation', label: 'عزل حراري', group: ListingGroup.insulation,
    fields: <SpecField>[
      SpecField(key: 'insulationKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['بوليسترين (فوم)', 'بولي يوريثين رش',
            'صوف صخري', 'صوف زجاجي', 'ألواح عاكسة', 'أخرى'], required: true,
          hint: 'المادة التي يُصنع منها العزل'),
      _thicknessMm,
      SpecField(key: 'thermalConductivity', label: 'معامل التوصيل الحراري',
          kind: SpecKind.decimal, unit: 'و/م.ك', min: 0, max: 10,
          hint: 'من بيانات المنتج، وكلما قلّ الرقم زاد العزل، مثل 0.035'),
      SpecField(key: 'density', label: 'الكثافة', kind: SpecKind.decimal,
          unit: 'كجم/م³', min: 0, max: 5000,
          hint: 'وزن المتر المكعب من المادة في بيانات المنتج، مثل 30'),
      _sasoCertified,
    ],
    units: <String>['متر مربع', 'لوح', 'لفة', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'tileAdhesiveGrout': ListingTypeSpec(
    key: 'tileAdhesiveGrout', label: 'غراء بلاط وترويبة', group: ListingGroup.insulation,
    fields: <SpecField>[..._bagGoodsFields, _colour],
    units: <String>['كيس', 'طبلية', 'طن'],
    offerTypes: _sellOffers,
  ),
  'ceramicPorcelain': ListingTypeSpec(
    key: 'ceramicPorcelain', label: 'سيراميك وبورسلان', group: ListingGroup.tiles,
    fields: <SpecField>[
      SpecField(key: 'tileBody', label: 'النوع', kind: SpecKind.choice,
          options: <String>['سيراميك', 'بورسلان', 'بورسلان مزجج',
            'جرانيت صناعي', 'موزاييك', 'أخرى'], required: true,
          hint: 'مادة جسم البلاطة وطريقة تصنيعها'),
      SpecField(key: 'peiRating', label: 'مقاومة الاحتكاك (PEI)',
          kind: SpecKind.choice,
          options: <String>['PEI 1', 'PEI 2', 'PEI 3', 'PEI 4', 'PEI 5',
              'أخرى'],
          hint: 'تحمّل السطح للتآكل من 1 إلى 5 والأعلى أقوى، لا الانزلاق'),
      ..._surfaceFields,
    ],
    units: <String>['متر مربع', 'كرتون', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'marbleGranite': ListingTypeSpec(
    key: 'marbleGranite', label: 'رخام وجرانيت', group: ListingGroup.tiles,
    fields: <SpecField>[..._surfaceFields],
    units: <String>['متر مربع', 'كرتون', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'cladding': ListingTypeSpec(
    key: 'cladding', label: 'كلادينج وواجهات', group: ListingGroup.tiles,
    fields: <SpecField>[..._surfaceFields],
    units: <String>['متر مربع', 'كرتون', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'timber': ListingTypeSpec(
    key: 'timber', label: 'أخشاب', group: ListingGroup.wood,
    fields: <SpecField>[
      SpecField(key: 'timberKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['خشب أبيض', 'زان', 'موسكي', 'بلايوود',
            'MDF', 'HDF', 'كونتر', 'أخرى'], required: true,
          hint: 'الخشب الطبيعي بنوعه، أو الألواح المصنّعة'),
      _dimensions, _thicknessMm,
    ],
    units: <String>['قطعة', 'لوح', 'متر مكعب', 'طبلية'],
    offerTypes: _sellOffers,
  ),
  'gypsumBoard': ListingTypeSpec(
    key: 'gypsumBoard', label: 'جبس بورد وألواح', group: ListingGroup.wood,
    fields: <SpecField>[
      _dimensions, _thicknessMm,
      SpecField(key: 'moistureResistant', label: 'مقاوم للرطوبة',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان اللوح مخصصًا للأماكن الرطبة كالحمامات'),
      _fireRating,
    ],
    units: <String>['لوح', 'متر مربع', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'paint': ListingTypeSpec(
    key: 'paint', label: 'دهانات', group: ListingGroup.finishes,
    fields: <SpecField>[
      SpecField(key: 'paintKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['دهان داخلي', 'دهان خارجي', 'أساس (برايمر)',
            'معجون', 'دهان حديد', 'دهان خشب', 'إيبوكسي أرضيات',
            'عازل حراري عاكس', 'دهان ديكوري', 'ورنيش ولاكيه',
            'دهان خطوط ومواقف', 'أخرى'],
          hint: 'بحسب مكان الاستخدام أو السطح الذي يُدهن'),..._liquidFields],
    units: <String>['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة'],
    offerTypes: _sellOffers,
  ),
  'kitchenCabinet': ListingTypeSpec(
    key: 'kitchenCabinet', label: 'مطابخ وخزائن', group: ListingGroup.finishes,
    fields: <SpecField>[
      SpecField(key: 'cabinetKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['مطبخ خشب', 'مطبخ ألمنيوم', 'مطبخ بولي لاك',
            'مطبخ أكريليك', 'مطبخ ستانلس', 'خزائن ملابس', 'أسطح كوريان',
            'أسطح جرانيت', 'وحدات حمام', 'أخرى'],
          hint: 'بحسب خامة المطبخ أو نوع الوحدة'),_dimensions, _colour],
    units: <String>['قطعة', 'طقم'],
    offerTypes: _sellOffers,
  ),
  'floorCovering': ListingTypeSpec(
    key: 'floorCovering', label: 'باركيه وفينيل وموكيت', group: ListingGroup.finishes,
    fields: <SpecField>[
      SpecField(key: 'floorCoverKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['باركيه HDF', 'باركيه خشب طبيعي', 'فينيل SPC',
            'فينيل LVT', 'موكيت', 'عشب صناعي', 'أرضيات رياضية',
            'أرضيات مطاطية', 'أخرى'],
          hint: 'مادة الأرضية التي تُفرش'),..._surfaceFields],
    units: <String>['متر مربع', 'كرتون', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'sanitaryWare': ListingTypeSpec(
    key: 'sanitaryWare', label: 'أدوات صحية', group: ListingGroup.sanitary,
    fields: <SpecField>[
      SpecField(key: 'sanitaryKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['كرسي إفرنجي', 'كرسي عربي', 'مغسلة', 'بانيو',
            'قاعدة دش', 'بيديه', 'مبولة', 'خزان طرد', 'مقعد ومستلزمات',
            'طقم كامل', 'أخرى'],
          hint: 'القطعة الصحية الرئيسية في الإعلان'),_colour, _dimensions, _sasoCertified],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'mixersTaps': ListingTypeSpec(
    key: 'mixersTaps', label: 'خلاطات وإكسسوارات', group: ListingGroup.sanitary,
    fields: <SpecField>[
      SpecField(key: 'mixerKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['خلاط مغسلة', 'خلاط مطبخ', 'خلاط بانيو',
            'خلاط دش', 'دش مطري', 'شطاف', 'محبس زاوية', 'صفايات وسيفون',
            'إكسسوارات حمام', 'أخرى'],
          hint: 'مكان تركيب الخلاط، أو قطعة أخرى من أدوات الحمام والمطبخ'),_colour, _sasoCertified],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'waterTank': ListingTypeSpec(
    key: 'waterTank', label: 'خزانات مياه', group: ListingGroup.sanitary,
    fields: <SpecField>[
      SpecField(key: 'tankCapacityL', label: 'السعة', kind: SpecKind.decimal,
          unit: 'لتر', min: 0, max: 1000000, required: true,
          hint: 'حجم الماء الذي يتسع له الخزان، مثل 1000'),
      SpecField(key: 'tankMaterial', label: 'الخامة', kind: SpecKind.choice,
          options: <String>['بولي إيثيلين', 'فايبر جلاس', 'حديد مجلفن',
            'ستانلس', 'خرساني', 'أخرى'],
          hint: 'المادة المصنوع منها جسم الخزان'),
      _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'waterPump': ListingTypeSpec(
    key: 'waterPump', label: 'مضخات وغطاسات', group: ListingGroup.sanitary,
    fields: <SpecField>[_powerSource, _enginePowerHp],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'pipesFittings': ListingTypeSpec(
    key: 'pipesFittings', label: 'مواسير ووصلات', group: ListingGroup.pipes,
    fields: <SpecField>[
      SpecField(key: 'pipeMaterial', label: 'الخامة', kind: SpecKind.choice,
          options: <String>['UPVC', 'PPR', 'PEX', 'HDPE', 'حديد مجلفن',
            'حديد أسود', 'نحاس', 'دكتايل', 'خرسانة', 'فايبر جلاس', 'أخرى'],
          required: true,
          hint: 'المادة المصنوعة منها الماسورة'),
      _diameterMm, _thicknessPipeWallMm,
      SpecField(key: 'pressureRating', label: 'ضغط التشغيل',
          kind: SpecKind.choice,
          options: <String>['PN6', 'PN10', 'PN12.5', 'PN16', 'PN20', 'PN25',
              'أخرى'],
          hint: 'الرقم بعد PN على الماسورة، وهو ضغطها الاسمي بالبار'),
      SpecField(key: 'application', label: 'الاستخدام',
          kind: SpecKind.multiChoice,
          options: <String>['مياه شرب', 'مياه حارة', 'صرف صحي', 'ري',
            'شبكات حريق', 'تمديدات كهرباء', 'غاز', 'أخرى'],
          hint: 'الأنظمة التي تناسبها المواسير بحسب بيانات المصنع'),
      _sasoCertified, _saberCert,
    ],
    units: <String>['متر طولي', 'قطعة', 'لفة', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'valves': ListingTypeSpec(
    key: 'valves', label: 'محابس وصمامات', group: ListingGroup.pipes,
    fields: <SpecField>[
      SpecField(key: 'valveKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['محبس كروي (بول)', 'محبس بوابة (جيت)',
            'محبس فراشة', 'محبس عدم رجوع', 'محبس تخفيض ضغط',
            'محبس عوامة', 'محبس أمان', 'محبس هواء', 'عداد مياه',
            'أخرى'],
          hint: 'ما يؤديه المحبس في الشبكة'),_diameterMm, _sasoCertified],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'cablesWires': ListingTypeSpec(
    key: 'cablesWires', label: 'كابلات وأسلاك', group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'conductorSize', label: 'مقطع الموصل',
          kind: SpecKind.decimal, unit: 'مم²', min: 0, max: 2000,
          required: true,
          hint: 'مقطع العرق الواحد بالمليمتر المربع، مثل 16 لكابل 4x16'),
      SpecField(key: 'conductorMaterial', label: 'مادة الموصل',
          kind: SpecKind.choice, options: <String>['نحاس', 'ألمنيوم', 'أخرى'],
          hint: 'المعدن الذي يمرّ به التيار داخل الكابل'),
      SpecField(key: 'coresCount', label: 'عدد العروق',
          kind: SpecKind.integer, min: 1, max: 100,
          hint: 'الموصلات المعزولة داخل الغلاف، مثل 4 لكابل 4x16'),
      SpecField(key: 'voltageRating', label: 'الجهد', kind: SpecKind.choice,
          options: <String>['220 فولت', '380 فولت', '11 ك.ف', '33 ك.ف',
              'أخرى'],
          hint: 'جهد الشبكة التي يُمدّ عليها الكابل، مثل 380 فولت'),
      _sasoCertified, _saberCert,
    ],
    units: <String>['متر طولي', 'لفة'],
    offerTypes: _sellOffers,
  ),
  'distributionBoard': ListingTypeSpec(
    key: 'distributionBoard', label: 'لوحات توزيع وقواطع', group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'boardKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['لوحة توزيع منزلية', 'لوحة توزيع رئيسية',
            'قاطع مصغّر (MCB)', 'قاطع تسريب (RCD)', 'قاطع مقولب (MCCB)',
            'قاطع هوائي (ACB)', 'كونتاكتور', 'محول كهربائي',
            'مثبت جهد', 'أخرى'],
          hint: 'اللوحة أو القاطع أو القطعة الكهربائية في الإعلان'),_sasoCertified],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'lighting': ListingTypeSpec(
    key: 'lighting', label: 'إنارة وكشافات', group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'lightingKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['سبوت لايت', 'بانل / نجف مسطح', 'كشاف فيضي',
            'إنارة شوارع', 'أعمدة إنارة', 'شريط ليد', 'نجف وثريات',
            'إنارة حدائق', 'إنارة طوارئ', 'إنارة صناعية (هاي باي)',
            'أخرى'],
          hint: 'شكل الإنارة أو مكان استخدامها'),
      _powerWatt, _ipRating,
      _colour, _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'airConditioner': ListingTypeSpec(
    key: 'airConditioner', label: 'مكيفات', group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'acKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['سبليت', 'شباك', 'كاسيت', 'دولابي',
            'مركزي', 'صحراوي', 'أخرى'], required: true,
          hint: 'نوع المكيّف بحسب طريقة التركيب'),
      SpecField(key: 'capacityBtu', label: 'قدرة التبريد',
          kind: SpecKind.integer, unit: 'وحدة', min: 0, max: 500000,
          hint: 'الرقم المكتوب على الجهاز بوحدة BTU، مثل 18000'), _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'solarSystem': ListingTypeSpec(
    key: 'solarSystem', label: 'أنظمة طاقة شمسية', group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'solarKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['ألواح شمسية', 'إنفرتر', 'بطاريات تخزين',
            'منظم شحن', 'هياكل تثبيت', 'نظام متكامل (أوف جريد)',
            'نظام متصل بالشبكة (أون جريد)', 'سخان شمسي', 'إنارة شمسية',
            'أخرى'],
          hint: 'القطعة أو النظام الشمسي في الإعلان'),_powerSource],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'generatorSet': ListingTypeSpec(
    key: 'generatorSet', label: 'مولدات كهرباء', group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'powerKva', label: 'القدرة', kind: SpecKind.decimal,
          unit: 'ك.ف.أ', min: 0, max: 20000, required: true,
          hint: 'مكتوبة على لوحة المولد بالكيلوفولت أمبير، مثل 100'), _powerSourceGenerator,
      SpecField(key: 'soundProof', label: 'صامت (كاتم)', kind: SpecKind.boolean,
          hint: 'نعم إذا كان المولد داخل غطاء عازل للصوت'),
      _manufactureYear,
      _operatingHoursGenerator,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'doorWood': ListingTypeSpec(
    key: 'doorWood', label: 'أبواب خشبية', group: ListingGroup.openings,
    fields: <SpecField>[
      _dimensions, _colour, _thicknessMm,
      SpecField(key: 'installationIncluded', label: 'السعر شامل التركيب',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان السعر يشمل تركيبه في الموقع'),
    ],
    units: <String>['قطعة', 'طقم'],
    offerTypes: _sellOffers,
  ),
  'doorSteel': ListingTypeSpec(
    key: 'doorSteel', label: 'أبواب حديد وأمان', group: ListingGroup.openings,
    fields: <SpecField>[_dimensions, _colour, _thicknessMm],
    units: <String>['قطعة', 'طقم'],
    offerTypes: _sellOffers,
  ),
  'window': ListingTypeSpec(
    key: 'window', label: 'نوافذ وشبابيك', group: ListingGroup.openings,
    fields: <SpecField>[
      SpecField(key: 'frameMaterial', label: 'الخامة', kind: SpecKind.choice,
          options: <String>['ألمنيوم', 'UPVC', 'خشب', 'حديد', 'أخرى'], required: true,
          hint: 'مادة إطار النافذة، لا زجاجها'),
      _glazing,
      _dimensions, _colour,
    ],
    units: <String>['متر مربع', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'glass': ListingTypeSpec(
    key: 'glass', label: 'زجاج وألواح', group: ListingGroup.openings,
    fields: <SpecField>[
      SpecField(key: 'glassKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['زجاج عادي', 'سيكوريت (مقسّى)', 'دبل جلاس',
            'لامينيت', 'عاكس', 'مزخرف', 'مرايا', 'زجاج مقاوم للحريق',
            'بلوك زجاجي', 'أخرى'],
          hint: 'معالجة الزجاج أو استخدامه'),_thicknessMm, _colour, _dimensions],
    units: <String>['متر مربع', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'excavator': ListingTypeSpec(
    key: 'excavator', label: 'حفار / بوكلين', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[
      SpecField(key: 'excavatorClass', label: 'فئة الحفار',
          kind: SpecKind.choice,
          options: <String>['ميني (أقل من 6 طن)', 'صغير (6-15 طن)',
            'متوسط (15-30 طن)', 'كبير (30-50 طن)', 'ثقيل (أكثر من 50 طن)',
            'ذراع طويل (لونج ريتش)', 'هدم عالي (هاي ريتش)', 'عجل',
            'ذراع طويل (Long Reach)', 'هدم عالي (High Reach)', 'أخرى'],
          required: true,
          retired: <String>['ذراع طويل (Long Reach)', 'هدم عالي (High Reach)'],
          hint: 'أقرب فئة لوزن التشغيل، أو نوع خاص كالعجل والذراع الطويل'),
      ..._earthmovingFields,
      SpecField(key: 'digDepthM', label: 'عمق الحفر', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 100,
          hint: 'أقصى عمق يصل إليه الحفار، من كتالوجه، مثل 6.5'),
      SpecField(key: 'hammerLine', label: 'خط هيدروليك للمطرقة',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان في الحفار خط هيدروليك جاهز لمطرقة الهدم'),
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'wheelLoader': ListingTypeSpec(
    key: 'wheelLoader', label: 'شيول / لودر', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[..._earthmovingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'backhoeLoader': ListingTypeSpec(
    key: 'backhoeLoader', label: 'حفار خلفي (جيسبي)', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[..._earthmovingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'skidSteer': ListingTypeSpec(
    key: 'skidSteer', label: 'بوبكات', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[..._earthmovingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'bulldozer': ListingTypeSpec(
    key: 'bulldozer', label: 'بلدوزر', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[..._earthmovingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'grader': ListingTypeSpec(
    key: 'grader', label: 'جريدر', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[..._earthmovingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'roller': ListingTypeSpec(
    key: 'roller', label: 'دكاك / رولر', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[..._earthmovingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'crusherScreen': ListingTypeSpec(
    key: 'crusherScreen', label: 'كسارات وغرابيل',
    group: ListingGroup.plantEquipment,
    fields: <SpecField>[_crusherKind, ..._earthmovingFields, _crusherOutputTph],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'batchPlant': ListingTypeSpec(
    key: 'batchPlant', label: 'محطة خلط خرسانة',
    group: ListingGroup.plantEquipment,
    fields: <SpecField>[_enginePowerHp, _batchOutputM3PerHour, _plantMobility],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'mobileCrane': ListingTypeSpec(
    key: 'mobileCrane', label: 'كرين متنقل', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[..._liftingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'towerCrane': ListingTypeSpec(
    key: 'towerCrane', label: 'تاور كرين', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[
      SpecField(key: 'craneKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['أفقي الذراع (هامرهيد)',
            'مائل الذراع (لافينج)', 'ذاتي التركيب', 'داخلي التسلق',
            'أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)', 'أخرى'],
          required: true,
          retired: <String>['أفقي الذراع (Hammerhead)', 'مائل الذراع (Luffing)'],
          hint: 'بحسب شكل الذراع وطريقة تركيب البرج'),
      SpecField(key: 'jibLengthM', label: 'طول الذراع', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 120,
          hint: 'من محور البرج إلى طرف الذراع، كما في الكتالوج، مثل 50'),
      SpecField(key: 'freeStandingHeightM', label: 'ارتفاع الوقوف الحر',
          kind: SpecKind.decimal, unit: 'م', min: 0, max: 300,
          hint: 'ارتفاع البرج دون تثبيته بالمبنى بالمتر، مثل 40'),
      SpecField(key: 'erectionIncluded', label: 'التركيب والفك مشمول',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان تركيب الكرين وفكه في الموقع ضمن الاتفاق'),
      ..._liftingFields,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'forklift': ListingTypeSpec(
    key: 'forklift', label: 'رافعة شوكية', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[..._liftingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'manLift': ListingTypeSpec(
    key: 'manLift', label: 'مان لفت (بوم لفت)', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[..._liftingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'scissorLift': ListingTypeSpec(
    key: 'scissorLift', label: 'سيزر لفت', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[..._liftingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'telehandler': ListingTypeSpec(
    key: 'telehandler', label: 'تليهندر', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[..._liftingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'hoistWinch': ListingTypeSpec(
    key: 'hoistWinch', label: 'ونش رفع ومصاعد بناء', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[..._liftingFields],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'dumpTruck': ListingTypeSpec(
    key: 'dumpTruck', label: 'شاحنة قلاب', group: ListingGroup.transport,
    fields: <SpecField>[_capacityTons, _enginePowerHp],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'mixerTruck': ListingTypeSpec(
    key: 'mixerTruck', label: 'خلاطة خرسانة (ميكسر)', group: ListingGroup.transport,
    fields: <SpecField>[_capacityTons],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'concretePumpTruck': ListingTypeSpec(
    key: 'concretePumpTruck', label: 'مضخة خرسانة', group: ListingGroup.transport,
    fields: <SpecField>[
      SpecField(key: 'pumpKind', label: 'نوع المضخة', kind: SpecKind.choice,
          options: <String>['بوم (ذراع)', 'ثابتة (لاين)', 'مدمجة مع خلاطة',
            'مضخة أرضية', 'أخرى'], required: true,
          hint: 'البوم بذراع مفصلي على الشاحنة، واللاين بأنابيب على الأرض'),
      SpecField(key: 'boomLengthM', label: 'طول الذراع',
          kind: SpecKind.decimal, unit: 'م', min: 0, max: 80,
          hint: 'بالمتر والذراع ممتد بالكامل، كما في كتالوج المضخة، مثل 36'),
      SpecField(key: 'outputM3PerHour', label: 'معدل الضخ',
          kind: SpecKind.decimal, unit: 'م³/ساعة', min: 0, max: 300,
          hint: 'أقصى كمية خرسانة تضخها في الساعة بالمتر المكعب، مثل 100'),
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'waterTanker': ListingTypeSpec(
    key: 'waterTanker', label: 'وايت ماء / صهريج', group: ListingGroup.transport,
    fields: <SpecField>[_capacityTons],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'lowbedTrailer': ListingTypeSpec(
    key: 'lowbedTrailer', label: 'لوبد وتريلا', group: ListingGroup.transport,
    fields: <SpecField>[_capacityTons],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'flatbedTruck': ListingTypeSpec(
    key: 'flatbedTruck', label: 'سطحة ونش', group: ListingGroup.transport,
    fields: <SpecField>[_capacityTons],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'airCompressor': ListingTypeSpec(
    key: 'airCompressor', label: 'كمبروسر هواء', group: ListingGroup.siteEquipment,
    fields: <SpecField>[_enginePowerHp],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'concreteMixer': ListingTypeSpec(
    key: 'concreteMixer', label: 'خلاطة خرسانة (موقع)', group: ListingGroup.siteEquipment,
    fields: <SpecField>[
      SpecField(key: 'siteMixerKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['خلاطة كفة', 'خلاطة طبلة', 'خلاطة مونة ولياسة',
            'مضخة لياسة', 'مضخة خرسانة أرضية', 'أخرى'],
          hint: 'بحسب شكل الجهاز وما يخلطه أو يضخه في الموقع'),
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'weldingMachine': ListingTypeSpec(
    key: 'weldingMachine', label: 'ماكينة لحام', group: ListingGroup.siteEquipment,
    fields: <SpecField>[
      SpecField(key: 'weldingMachineKind', label: 'النوع',
          kind: SpecKind.choice,
          options: <String>['ماكينة قوس كهربائي (آرك)', 'لحام سلك (ميج)',
            'لحام أرجون (تيج)', 'لحام نقطي', 'لحام أنابيب', 'قطع بلازما',
            'قطع أكسي أسيتيلين', 'ماكينة لحام بمولد', 'MIG', 'TIG', 'أخرى'],
          retired: <String>['MIG', 'TIG'],
          hint: 'بحسب طريقة اللحام أو القطع التي تعمل بها الماكينة'),
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'lightingTower': ListingTypeSpec(
    key: 'lightingTower', label: 'برج إنارة', group: ListingGroup.siteEquipment,
    fields: <SpecField>[],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'dewateringPump': ListingTypeSpec(
    key: 'dewateringPump', label: 'طرمبة نزح مياه', group: ListingGroup.siteEquipment,
    fields: <SpecField>[],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'portableCabin': ListingTypeSpec(
    key: 'portableCabin', label: 'كرفانات ومكاتب موقع', group: ListingGroup.siteEquipment,
    fields: <SpecField>[
      SpecField(key: 'cabinKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['مكتب موقع', 'سكن عمال', 'دورات مياه متنقلة',
            'مستودع متنقل', 'حاوية مجهزة', 'عيادة أو مطبخ ميداني',
            'برج حراسة', 'أخرى'],
          hint: 'بحسب ما يُستخدم فيه الكرفان في الموقع'),_dimensions],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'surveyEquipment': ListingTypeSpec(
    key: 'surveyEquipment', label: 'أجهزة مساحة', group: ListingGroup.siteEquipment,
    fields: <SpecField>[
      SpecField(key: 'surveyKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['محطة رصد متكاملة (توتال ستيشن)', 'ميزان أوتوماتيكي',
            'ليزر خطوط', 'ليزر دوّار', 'جهاز GPS مساحي', 'أجهزة فحص خرسانة',
            'كاميرا حرارية', 'أخرى'],
          hint: 'بحسب ما يقيسه الجهاز، كالمسافات والمناسيب والحرارة'),
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'scaffoldFrame': ListingTypeSpec(
    key: 'scaffoldFrame', label: 'سقالات معدنية', group: ListingGroup.shoring,
    fields: <SpecField>[
      SpecField(key: 'systemType', label: 'النظام', kind: SpecKind.choice,
          options: <String>['فريم', 'كابلوك', 'رينجلوك',
            'أنبوب وكلبس', 'ألمنيوم', 'كابلوك (Cuplock)', 'أخرى'],
          required: true, retired: <String>['كابلوك (Cuplock)'],
          hint: 'بحسب طريقة ربط الأعمدة والعوارض ببعضها'),
      SpecField(key: 'maxHeightM', label: 'أقصى ارتفاع',
          kind: SpecKind.decimal, unit: 'م', min: 0, max: 200,
          hint: 'أعلى ارتفاع للسقالة بحسب بيانات المصنع بالمتر، مثل 12'),
      SpecField(key: 'galvanized', label: 'مجلفنة', kind: SpecKind.boolean,
          hint: 'نعم إذا كانت القطع مغطاة بطبقة زنك ضد الصدأ'),
      SpecField(key: 'installationIncluded', label: 'التركيب والفك مشمول',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان السعر يشمل تركيب السقالة وفكها في الموقع'),
      _installDismantle,
    ],
    units: <String>['قطعة', 'متر مربع', 'طقم'],
    offerTypes: _rentableOffers,
  ),
  'steelFormwork': ListingTypeSpec(
    key: 'steelFormwork', label: 'شدة معدنية', group: ListingGroup.shoring,
    fields: <SpecField>[
      SpecField(key: 'formworkKind', label: 'نوع الشدة', kind: SpecKind.choice,
          options: <String>['شدة أسقف (طبالي)', 'شدة أعمدة', 'شدة جدران',
            'شدة قواعد', 'شدة درج', 'أخرى'], required: true,
          hint: 'بحسب العنصر الإنشائي الذي تُصبّ فيه الخرسانة'),
      SpecField(key: 'installationIncluded', label: 'التركيب والفك مشمول',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان السعر يشمل تركيب الشدة وفكها في الموقع'),
      _dimensions,
      _installDismantle,
    ],
    units: <String>['قطعة', 'متر مربع', 'طقم'],
    offerTypes: _rentableOffers,
  ),
  'propJack': ListingTypeSpec(
    key: 'propJack', label: 'جاكات ودعامات', group: ListingGroup.shoring,
    fields: <SpecField>[_lengthMeters, _installDismantle],
    units: <String>['قطعة', 'طقم'],
    offerTypes: _rentableOffers,
  ),
  'powerTool': ListingTypeSpec(
    key: 'powerTool', label: 'أدوات كهربائية', group: ListingGroup.tools,
    fields: <SpecField>[
      SpecField(key: 'powerToolKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['شنيور / دريل', 'مفك كهربائي', 'صاروخ قص وتجليخ',
            'منشار دائري', 'منشار أركت', 'راوتر', 'مسدس مسامير',
            'خلاط دهان ومونة', 'مكنسة ورشة', 'هزاز خرسانة', 'أخرى'],
          hint: 'بحسب عمل الأداة، كالحفر أو القص أو الربط أو الخلط'),_powerSource],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _rentableOffers,
  ),
  'demolitionHammer': ListingTypeSpec(
    key: 'demolitionHammer', label: 'هلتي ومطارق هدم', group: ListingGroup.tools,
    fields: <SpecField>[
      SpecField(key: 'hammerKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['دريل دقاق', 'مطرقة هدم (شيبينج)',
            'مطرقة كبيرة (بريكر)', 'هوائية', 'هيدروليكية',
            'مطرقة كبيرة (Breaker)', 'أخرى'], required: true,
          retired: <String>['هوائية', 'هيدروليكية', 'مطرقة كبيرة (Breaker)'],
          hint: 'بحسب حجم الأداة وقوة ضربتها'), _powerSourceHammer,
      SpecField(key: 'hammerDrive', label: 'طريقة التشغيل', kind: SpecKind.choice,
          options: <String>['كهرباء (سلك)', 'بطارية (شحن)', 'بنزين',
            'هوائي (كمبروسر)', 'هيدروليك', 'أخرى'],
          hint: 'ما تعمل به الأداة، كما في لوحتها أو كتالوجها'),
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _rentableOffers,
  ),
  'handTool': ListingTypeSpec(
    key: 'handTool', label: 'عدد يدوية', group: ListingGroup.tools,
    fields: <SpecField>[
      SpecField(key: 'handToolKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['عدد قياس', 'مفكات ومفاتيح', 'كماشات وزرديات',
            'مطارق وأزاميل', 'عدد بناء ولياسة', 'عدد سباكة',
            'عدد كهرباء', 'عدد نجارة', 'عدد دهان', 'صناديق وحقائب عدة',
            'سلالم ومناشير يدوية', 'أخرى'],
          hint: 'بحسب الأداة كالمفك والمطرقة، أو الحرفة التي تُستعمل فيها'),
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'ladder': ListingTypeSpec(
    key: 'ladder', label: 'سلالم', group: ListingGroup.tools,
    fields: <SpecField>[_lengthMeters],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'ppe': ListingTypeSpec(
    key: 'ppe', label: 'مهمات وقاية شخصية', group: ListingGroup.safety,
    fields: <SpecField>[
      SpecField(key: 'ppeKind', label: 'النوع', kind: SpecKind.multiChoice,
          options: <String>['خوذة', 'نظارات', 'قفازات', 'أحذية سلامة',
            'سترة عاكسة', 'كمامة', 'واقي سمع', 'أخرى'],
          hint: 'المهمات التي يشملها الإعلان، واختر كل ما ينطبق'),
      _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'trafficSafety': ListingTypeSpec(
    key: 'trafficSafety', label: 'حواجز وأقماع وتنظيم مرور', group: ListingGroup.safety,
    fields: <SpecField>[_dimensions, _colourTraffic],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _rentableOffers,
  ),
  'fireExtinguisher': ListingTypeSpec(
    key: 'fireExtinguisher', label: 'طفايات ومعدات إطفاء', group: ListingGroup.safety,
    fields: <SpecField>[_sasoCertified],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'equipmentAttachment': ListingTypeSpec(
    key: 'equipmentAttachment', label: 'ملحقات ومرفقات المعدات', group: ListingGroup.spareParts,
    fields: <SpecField>[..._partFields],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _rentableOffers,
  ),
  'tyresWheels': ListingTypeSpec(
    key: 'tyresWheels', label: 'إطارات وجنوط', group: ListingGroup.spareParts,
    fields: <SpecField>[
      SpecField(key: 'tyreSize', label: 'مقاس الإطار', kind: SpecKind.text,
          required: true,
          hint: 'المكتوب على الإطار أو الجنط، مثل 17.5R25 أو 315/80R22.5'),
      SpecField(key: 'tyreKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['هوائي', 'مصمت (سوليد)', 'شبه مصمت', 'جنزير',
            'جنط فقط', 'مصمت (Solid)', 'أخرى'], required: true,
          retired: <String>['مصمت (Solid)'],
          hint: 'إطار يُنفخ أو مصمت لا يُنفخ، أو الجنط وحده، أو جنزير'),
      SpecField(key: 'treadRemaining', label: 'نسبة النقشة المتبقية',
          kind: SpecKind.decimal, unit: '٪', min: 0, max: 100,
          hint: 'عمق النقش الباقي منسوبًا إلى عمقه في الجديد، مثل 60'),
      ..._partFields,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'filtersOils': ListingTypeSpec(
    key: 'filtersOils', label: 'فلاتر وزيوت وشحوم', group: ListingGroup.spareParts,
    fields: <SpecField>[..._partFields],
    units: <String>['قطعة', 'لتر', 'جالون', 'برميل', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'engineParts': ListingTypeSpec(
    key: 'engineParts', label: 'محركات وقطع محرك', group: ListingGroup.spareParts,
    fields: <SpecField>[..._partFields],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'hydraulicParts': ListingTypeSpec(
    key: 'hydraulicParts', label: 'قطع هيدروليك', group: ListingGroup.spareParts,
    fields: <SpecField>[..._partFields],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'undercarriage': ListingTypeSpec(
    key: 'undercarriage', label: 'جنازير ومجموعة سفلية', group: ListingGroup.spareParts,
    fields: <SpecField>[..._partFields],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),

  // ------------------------------------------- the second pass at coverage
  //
  // Eighty-nine types covered the aisles a materials yard actually has, and
  // missed the ones a project needs anyway: nothing to list a lift, a duct
  // run, a fire panel, a car-park shade, a piling rig, a vacuum truck, an
  // asphalt mix, or a box of grinding discs. A seller with any of those had
  // the same two bad choices a closed catalogue always offers.

  'constructionChemicals': ListingTypeSpec(
    key: 'constructionChemicals', label: 'كيماويات ومضافات الخرسانة',
    group: ListingGroup.binders,
    fields: <SpecField>[
      SpecField(key: 'chemicalKind', label: 'نوع المادة',
          kind: SpecKind.choice,
          options: <String>['ملدن ومخفض ماء', 'ملدن فائق', 'مؤخر شك',
            'معجل شك', 'مادة معالجة (كيورنج)', 'رابط خرساني (بوندنج)',
            'جراوت غير منكمش', 'إيبوكسي تثبيت ولصق', 'مانع تسرب (سيلانت)',
            'مادة ترميم خرسانة', 'مانع صدأ حديد', 'أخرى'],
          required: true,
          hint: 'وظيفة المادة داخل الخرسانة أو في الإصلاح'),
      ..._liquidFields,
      _sasoCertified,
    ],
    units: <String>['لتر', 'ملليلتر', 'جالون', 'برميل', 'علبة', 'كيس', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'shadesCanopies': ListingTypeSpec(
    key: 'shadesCanopies', label: 'مظلات وسواتر',
    group: ListingGroup.metals,
    fields: <SpecField>[
      SpecField(key: 'shadeKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['مظلات سيارات', 'مظلات مسابح', 'مظلات مدارس',
            'سواتر خصوصية', 'برجولات', 'مظلات حدائق', 'مظلات مساجد',
            'أخرى'],
          required: true,
          hint: 'بحسب مكان الاستخدام أو شكل المظلة'),
      SpecField(key: 'shadeMaterial', label: 'الخامة', kind: SpecKind.choice,
          options: <String>['قماش PVC', 'بولي إيثيلين', 'ساندوتش بانل',
            'حديد مجلفن', 'خشب بلاستيكي (WPC)', 'ألمنيوم', 'أخرى'],
          hint: 'المادة الأساسية للمظلة أو الساتر'),
      _areaM2,
      _colour,
      _installIncluded,
    ],
    units: <String>['متر مربع', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'steelStructure': ListingTypeSpec(
    key: 'steelStructure', label: 'هناجر ومنشآت معدنية',
    group: ListingGroup.metals,
    fields: <SpecField>[
      SpecField(key: 'structureKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['هنجر', 'مستودع', 'ورشة', 'حظيرة',
            'مبنى معدني سابق التصنيع', 'برج أو صاري', 'مدرجات ومنصات',
            'أخرى'],
          required: true,
          hint: 'ما يُستخدم فيه الهيكل أو شكله العام'),
      _spanM,
      SpecField(key: 'eaveHeightM', label: 'ارتفاع الكتف',
          kind: SpecKind.decimal, unit: 'م', min: 0, max: 100,
          hint: 'من الأرض إلى التقاء الجدار بالسقف، مثل 8'),
      _areaM2,
      _gradeText,
      _installIncluded,
    ],
    units: <String>['متر مربع', 'طن', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'asphaltMix': ListingTypeSpec(
    key: 'asphaltMix', label: 'أسفلت وخلطات إسفلتية',
    group: ListingGroup.aggregates,
    fields: <SpecField>[
      SpecField(key: 'asphaltLayer', label: 'الطبقة', kind: SpecKind.choice,
          options: <String>['طبقة أساس (بيس كورس)', 'طبقة رابطة (بايندر)',
            'طبقة سطحية (ويرنق)', 'خلطة باردة', 'بريم كوت', 'تاك كوت',
            'أخرى'],
          required: true,
          hint: 'موضع الخلطة في طبقات الطريق'),
      SpecField(key: 'bitumenGrade', label: 'درجة البيتومين',
          kind: SpecKind.choice,
          options: <String>['60/70', '40/50', '80/100', 'PG 64-16',
            'PG 70-10', 'بيتومين معدّل بالمطاط', 'أخرى'],
          hint: 'الدرجة المكتوبة في مواصفة الخلطة أو شهادة المصنع'),
      SpecField(key: 'nominalSizeMm', label: 'المقاس الاسمي',
          kind: SpecKind.decimal, unit: 'مم', min: 0, max: 500,
          hint: 'أكبر حجم لحبّات الحصى في الخلطة، مثل 19'),
      SpecField(key: 'minLoadTon', label: 'أقل كمية للتوريد',
          kind: SpecKind.decimal, unit: 'طن', min: 0, max: 5000,
          hint: 'أقل حمولة تُقبل في الطلب الواحد، مثل 20'),
      _sasoCertified,
    ],
    units: <String>['طن', 'متر مكعب', 'وجبة نقل'],
    offerTypes: _sellOffers,
  ),
  'acousticInsulation': ListingTypeSpec(
    key: 'acousticInsulation', label: 'عزل صوتي',
    group: ListingGroup.insulation,
    fields: <SpecField>[
      SpecField(key: 'acousticKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['ألواح صوف صخري', 'ألواح صوف زجاجي',
            'إسفنج عازل للصوت', 'ألواح خشبية مثقبة', 'جبس بورد صوتي',
            'عازل مطاطي للأرضيات', 'أبواب ونوافذ صوتية', 'أخرى'],
          required: true,
          hint: 'المنتج المستخدم لامتصاص الصوت أو عزله'),
      SpecField(key: 'nrcRating', label: 'معامل امتصاص الصوت (NRC)',
          kind: SpecKind.decimal, min: 0, max: 1,
          hint: 'رقم بين 0 و1 من بيانات المنتج، والأعلى يمتص صوتًا أكثر'),
      _thicknessMm,
      SpecField(key: 'density', label: 'الكثافة', kind: SpecKind.decimal,
          unit: 'كجم/م³', min: 0, max: 5000,
          hint: 'وزن المتر المكعب من المادة في بيانات المنتج، مثل 30'),
      _sasoCertified,
    ],
    units: <String>['متر مربع', 'لوح', 'لفة', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'fireproofing': ListingTypeSpec(
    key: 'fireproofing', label: 'مواد مقاومة الحريق',
    group: ListingGroup.insulation,
    fields: <SpecField>[
      SpecField(key: 'fireproofKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['دهان منتفخ (إنتوماسنت)', 'رش إسمنتي',
            'ألواح حماية إنشائية', 'مانع انتشار حريق (فاير ستوب)',
            'رغوة مقاومة للحريق', 'أخرى'],
          required: true,
          hint: 'طريقة حماية العنصر من الحريق'),
      _fireRating,
      _thicknessLayerMm,
      _saberCert,
    ],
    units: <String>['لتر', 'جالون', 'علبة', 'كيس', 'متر مربع'],
    offerTypes: _sellOffers,
  ),
  'waterHeater': ListingTypeSpec(
    key: 'waterHeater', label: 'سخانات مياه',
    group: ListingGroup.sanitary,
    fields: <SpecField>[
      SpecField(key: 'heaterKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['كهربائي', 'فوري (تدفق)', 'شمسي', 'غاز',
            'مضخة حرارية', 'مركزي', 'أخرى'],
          required: true,
          hint: 'طريقة تسخين الماء في الجهاز'),
      _tankCapacityL,
      _powerWatt,
      _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'electricalConduit': ListingTypeSpec(
    key: 'electricalConduit', label: 'مواسير وعلب كهرباء',
    group: ListingGroup.electrical,
    fields: <SpecField>[
      SpecField(key: 'conduitKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['مواسير PVC', 'مواسير مرنة (فلكسبل)',
            'مواسير حديد (IMC / GRC)', 'علب وصلات', 'علب مفاتيح',
            'مجاري كابلات (تراي)', 'دكت أرضي', 'أخرى'],
          required: true,
          hint: 'المنتج الأساسي في الإعلان من مستلزمات التمديد'),
      _diameterMm,
      _colour,
      _sasoCertified,
    ],
    units: <String>['متر طولي', 'قطعة', 'لفة', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'curtainWall': ListingTypeSpec(
    key: 'curtainWall', label: 'واجهات زجاجية (كيرتن وول)',
    group: ListingGroup.openings,
    fields: <SpecField>[
      SpecField(key: 'facadeSystem', label: 'النظام', kind: SpecKind.choice,
          options: <String>['ستيك', 'يونيتايزد', 'سبايدر',
            'شبه يونيتايزد', 'ألمنيوم كومبوزيت', 'ستيك (Stick)', 'أخرى'],
          required: true, retired: <String>['ستيك (Stick)'],
          hint: 'طريقة تركيب الواجهة الزجاجية على المبنى'),
      _glazing,
      _thicknessMm,
      _colour,
      _areaM2,
      _installIncluded,
    ],
    units: <String>['متر مربع', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'automaticDoor': ListingTypeSpec(
    key: 'automaticDoor', label: 'أبواب وبوابات أوتوماتيكية',
    group: ListingGroup.openings,
    fields: <SpecField>[
      SpecField(key: 'autoDoorKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['باب انزلاقي زجاجي', 'باب دوّار',
            'بوابة انزلاقية', 'بوابة مفصلية', 'باب قطاعي (سكشنال)',
            'شتر رول أب', 'حاجز مواقف (بوم)', 'أخرى'],
          required: true,
          hint: 'شكل حركة الباب أو البوابة'),
      SpecField(key: 'motorBrand', label: 'ماركة الموتور',
          kind: SpecKind.text,
          hint: 'الشركة المكتوب اسمها على موتور الفتح والإغلاق'),
      _dimensions,
      _colour,
      _installIncluded,
    ],
    units: <String>['متر مربع', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'suspendedCeiling': ListingTypeSpec(
    key: 'suspendedCeiling', label: 'أسقف مستعارة',
    group: ListingGroup.finishes,
    fields: <SpecField>[
      SpecField(key: 'ceilingKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['ألواح جبس (تايل)', 'صوف معدني',
            'ألمنيوم كليب إن', 'شرائح ألمنيوم', 'أسقف مثقبة', 'خشب',
            'PVC', 'ستريتش', 'أخرى'],
          required: true,
          hint: 'مادة السقف المستعار وشكل ألواحه'),
      SpecField(key: 'gridIncluded', label: 'الشاسيه (الجريد) مشمول',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان السعر يشمل هيكل التعليق الذي يحمل الألواح'),
      _dimensions,
      _thicknessMm,
      _colour,
      _fireRating,
    ],
    units: <String>['لوح', 'متر مربع', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'wallCovering': ListingTypeSpec(
    key: 'wallCovering', label: 'ورق جدران وديكورات',
    group: ListingGroup.finishes,
    fields: <SpecField>[
      SpecField(key: 'wallCoverKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['ورق جدران', 'فوم لاصق', 'ألواح WPC',
            'ألواح جدارية PVC', 'حجر صناعي (ستون بوند)', 'قماش جداري',
            'ديكورات جبسية', 'أخرى'],
          required: true,
          hint: 'المادة التي يُكسى بها الجدار'),
      SpecField(key: 'rollWidthCm', label: 'عرض اللفة',
          kind: SpecKind.decimal, unit: 'سم', min: 0, max: 500,
          hint: 'مكتوب على اللفة بالسنتيمتر، مثل 53'),
      SpecField(key: 'areaPerRoll', label: 'المساحة في اللفة',
          kind: SpecKind.decimal, unit: 'م²', min: 0, max: 500,
          hint: 'مكتوبة على اللفة، مثل 5.3'),
      _colour,
      _thicknessMm,
    ],
    units: <String>['لفة', 'متر مربع'],
    offerTypes: _sellOffers,
  ),
  'elevator': ListingTypeSpec(
    key: 'elevator', label: 'مصاعد وسلالم كهربائية',
    group: ListingGroup.buildingSystems,
    fields: <SpecField>[
      SpecField(key: 'elevatorKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['مصعد ركاب', 'مصعد بضائع', 'مصعد بانورامي',
            'مصعد طعام', 'مصعد سيارات', 'مصعد منزلي', 'سلم كهربائي',
            'ممشى متحرك', 'أخرى'],
          required: true,
          hint: 'بحسب ما ينقله المصعد أو السلم الكهربائي'),
      SpecField(key: 'personCapacity', label: 'عدد الأشخاص',
          kind: SpecKind.integer, min: 1, max: 100,
          hint: 'أقصى عدد ركاب مكتوب في لوحة المصعد، مثل 8'),
      SpecField(key: 'stopsCount', label: 'عدد الوقفات',
          kind: SpecKind.integer, min: 1, max: 200,
          hint: 'عدد الأدوار التي يقف عندها المصعد، مثل 5'),
      SpecField(key: 'speedMps', label: 'السرعة', kind: SpecKind.decimal,
          unit: 'م/ث', min: 0, max: 20,
          hint: 'سرعة المصعد في بيانات المصنع، مثل 1'),
      SpecField(key: 'driveSystem', label: 'نظام الحركة',
          kind: SpecKind.choice,
          options: <String>['جر بالحبال (تراكشن)', 'هيدروليكي',
            'بدون غرفة ماكينة (MRL)', 'جر بتروس (Traction)', 'أخرى'],
          retired: <String>['جر بتروس (Traction)'],
          hint: 'طريقة تشغيل المصعد وموضع ماكينته'),
      _capacityTons,
      _installIncluded,
      _sasoCertified,
    ],
    units: <String>['وحدة'],
    offerTypes: _sellOffers,
  ),
  'hvacDuct': ListingTypeSpec(
    key: 'hvacDuct', label: 'دكت ومجاري هواء',
    group: ListingGroup.buildingSystems,
    fields: <SpecField>[
      SpecField(key: 'ductKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['دكت جلفنة', 'دكت ألمنيوم',
            'دكت معزول مسبقاً', 'دكت مرن', 'مخارج وشبكات هواء',
            'دامبرات', 'صناديق VAV', 'أخرى'],
          required: true,
          hint: 'خامة مجاري الهواء، أو ملحقاتها كالمخارج والدامبرات'),
      SpecField(key: 'gaugeMm', label: 'سماكة الصاج',
          kind: SpecKind.decimal, unit: 'مم', min: 0, max: 50,
          hint: 'قياس الصفيحة المعدنية بالمليمتر، مثل 0.8'),
      SpecField(key: 'ductInsulated', label: 'معزول', kind: SpecKind.boolean,
          hint: 'نعم إذا كان الدكت مغطى بمادة عزل حراري'),
      _dimensions,
      _sasoCertified,
    ],
    units: <String>['متر مربع', 'متر طولي', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'securitySystem': ListingTypeSpec(
    key: 'securitySystem', label: 'أنظمة مراقبة وأمن',
    group: ListingGroup.buildingSystems,
    fields: <SpecField>[
      SpecField(key: 'securityKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['كاميرات مراقبة', 'أجهزة تسجيل (DVR / NVR)',
            'أنظمة دخول (أكسس كنترول)', 'إنتركم', 'بوابات تفتيش',
            'أجهزة بصمة وحضور', 'أنظمة إنذار سرقة', 'أخرى'],
          required: true,
          hint: 'الجهاز أو النظام الأمني في الإعلان'),
      SpecField(key: 'cameraResolution', label: 'الدقة',
          kind: SpecKind.choice,
          options: <String>['2 ميجابكسل', '4 ميجابكسل', '5 ميجابكسل',
            '8 ميجابكسل (4K)', 'أخرى'],
          hint: 'دقة صورة الكاميرا بالميجابكسل، تظهر على علبتها'),
      _ipRating,
      _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'fireSystem': ListingTypeSpec(
    key: 'fireSystem', label: 'أنظمة إنذار وإطفاء الحريق',
    group: ListingGroup.buildingSystems,
    fields: <SpecField>[
      SpecField(key: 'fireSystemKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['لوحة إنذار حريق', 'كواشف دخان وحرارة',
            'أجراس وفلاشرات', 'شبكة رشاشات (سبرنكلر)',
            'صناديق ولفات خراطيم', 'مضخات حريق', 'نظام غازي (FM200)',
            'نظام إطفاء مطابخ', 'أخرى'],
          required: true,
          hint: 'مكوّن نظام الإنذار أو الإطفاء في الإعلان'),
      SpecField(key: 'approvalBody', label: 'جهة الاعتماد',
          kind: SpecKind.choice,
          options: <String>['الدفاع المدني', 'UL', 'FM', 'EN', 'أخرى'],
          hint: 'الجهة التي اعتمدت المنتج، وتجدها على الشهادة أو العلبة'),
      _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'pilingRig': ListingTypeSpec(
    key: 'pilingRig', label: 'حفارة أوتاد (بايل رج)',
    group: ListingGroup.heavyEquipment,
    fields: <SpecField>[
      SpecField(key: 'pilingKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['حفر دوراني (روتاري)', 'دق (إمباكت)',
            'اهتزازي (فايبرو)', 'ميكرو بايل', 'جدران استنادية (دياف رام)',
            'أخرى'],
          required: true,
          hint: 'بحسب طريقة حفر الوتد أو دقّه التي تعمل بها المعدة'),
      SpecField(key: 'maxPileDiameterMm', label: 'أقصى قطر وتد',
          kind: SpecKind.decimal, unit: 'مم', min: 0, max: 5000,
          hint: 'أكبر قطر وتد تنفّذه المعدة بالمليمتر، مثل 1200'),
      SpecField(key: 'maxPileDepthM', label: 'أقصى عمق',
          kind: SpecKind.decimal, unit: 'م', min: 0, max: 200,
          hint: 'أعمق وتد تنفّذه المعدة بالمتر كما في كتالوجها، مثل 40'),
      _enginePowerHp,
      _operatingWeightTon,
      _driveType,
      _cabinAc,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'asphaltPlant': ListingTypeSpec(
    key: 'asphaltPlant', label: 'محطة خلط أسفلت',
    group: ListingGroup.plantEquipment,
    fields: <SpecField>[
      SpecField(key: 'plantOutputTph', label: 'الإنتاجية',
          kind: SpecKind.decimal, unit: 'طن/ساعة', min: 0, max: 2000,
          hint: 'كمية الأسفلت التي تنتجها المحطة في الساعة، مثل 120'),
      _plantMobility,
      _enginePowerHp,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'asphaltPaver': ListingTypeSpec(
    key: 'asphaltPaver', label: 'فرادة أسفلت وكاشطة',
    group: ListingGroup.plantEquipment,
    fields: <SpecField>[
      SpecField(key: 'paverKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['فرادة أسفلت', 'كاشطة (ميلنج)', 'فرادة خرسانة',
            'موزع بيتومين', 'رشاشة تاك كوت', 'أخرى'],
          required: true,
          hint: 'بحسب ما تؤديه المعدة من فرش أو كشط أو رش'),
      SpecField(key: 'pavingWidthM', label: 'عرض الفرش',
          kind: SpecKind.decimal, unit: 'م', min: 0, max: 30,
          hint: 'أقصى عرض تفرشه المعدة بالمتر كما في كتالوجها، مثل 9'),
      _enginePowerHp,
      _operatingWeightTon,
      _driveType,
      _cabinAc,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'gantryCrane': ListingTypeSpec(
    key: 'gantryCrane', label: 'رافعة جسرية وأوناش ثابتة',
    group: ListingGroup.liftingEquipment,
    fields: <SpecField>[
      SpecField(key: 'gantryKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['كرين جسري (أوفرهيد)', 'كرين بوابي (جانتري)',
            'نصف بوابي', 'ذراع دوّار (جِب)', 'ونش سلسلة', 'أخرى'],
          required: true,
          hint: 'بحسب ما تُعلّق عليه الرافعة من جسر أو بوابة أو ذراع'),
      _spanM,
      _capacityTons,
      _reachMeters,
      _installIncluded,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'rebarMachine': ListingTypeSpec(
    key: 'rebarMachine', label: 'مكائن قص وثني حديد',
    group: ListingGroup.siteEquipment,
    fields: <SpecField>[
      SpecField(key: 'rebarMachineKind', label: 'النوع',
          kind: SpecKind.choice,
          options: <String>['قصافة حديد', 'ثنّاية حديد', 'قص وثني مدمج',
            'ماكينة كانات أوتوماتيكية', 'ماكينة لحام شبك', 'أخرى'],
          required: true,
          hint: 'بحسب ما تؤديه الماكينة من قص أو ثني أو لحام'),
      SpecField(key: 'maxBarDiameterMm', label: 'أقصى قطر سيخ',
          kind: SpecKind.decimal, unit: 'مم', min: 0, max: 100,
          hint: 'أكبر قطر سيخ تعمل عليه الماكينة بالمليمتر، مثل 32'),
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'fuelTanker': ListingTypeSpec(
    key: 'fuelTanker', label: 'صهريج وقود',
    group: ListingGroup.transport,
    fields: <SpecField>[
      SpecField(key: 'fuelKind', label: 'المحمول', kind: SpecKind.choice,
          options: <String>['ديزل', 'بنزين', 'زيوت', 'أخرى'],
          required: true,
          hint: 'ما يحمله الصهريج من وقود أو زيوت'),
      SpecField(key: 'hasPumpMeter', label: 'مزوّد بمضخة وعداد',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كان للصهريج مضخة تعبئة وعداد يقيس الكمية'),
      _tankCapacityL,
      _capacityTons,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'vacuumTruck': ListingTypeSpec(
    key: 'vacuumTruck', label: 'وايت شفط ونظافة',
    group: ListingGroup.transport,
    fields: <SpecField>[
      SpecField(key: 'vacuumKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['شفط بيارات', 'شفط ومياه (كومبو)',
            'تسليك بضغط الماء (جيتنق)', 'شفط صناعي', 'كاسحة شوارع',
            'أخرى'],
          required: true,
          hint: 'بحسب ما تؤديه الشاحنة من شفط أو تسليك أو كنس'),
      _tankCapacityL,
      _capacityTons,
    ],
    units: <String>['وحدة'],
    offerTypes: _rentableOffers,
  ),
  'timberFormwork': ListingTypeSpec(
    key: 'timberFormwork', label: 'شدة خشبية وطبالي',
    group: ListingGroup.shoring,
    fields: <SpecField>[
      SpecField(key: 'timberFormKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['طبالي جاهزة', 'ألواح كونتر',
            'عوارض خشبية (H20)', 'مربعات ولوايح', 'شدة أسقف خشبية',
            'أخرى'],
          required: true,
          hint: 'بحسب شكل القطع الخشبية وما تُستخدم فيه'),
      SpecField(key: 'reuseCycles', label: 'عدد مرات الاستخدام المتوقعة',
          kind: SpecKind.integer, min: 0, max: 500,
          hint: 'كم صبّة يُتوقع أن تصلح لها القطع قبل استبدالها، مثل 10'),
      _dimensions,
      _thicknessMm,
      _installDismantle,
    ],
    units: <String>['قطعة', 'متر مربع', 'طبلية'],
    offerTypes: _rentableOffers,
  ),
  'trenchShoring': ListingTypeSpec(
    key: 'trenchShoring', label: 'تدعيم حفريات',
    group: ListingGroup.shoring,
    fields: <SpecField>[
      SpecField(key: 'shoringKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['صناديق تدعيم (تريش بوكس)', 'ألواح شيت بايل',
            'دعامات هيدروليكية', 'أنظمة كتف (سولدير بايل)',
            'شدة جدران حفر', 'أخرى'],
          required: true,
          hint: 'بحسب طريقة تدعيم جوانب الحفرية'),
      SpecField(key: 'maxDepthM', label: 'أقصى عمق', kind: SpecKind.decimal,
          unit: 'م', min: 0, max: 100,
          hint: 'أعمق حفرية يغطيها النظام بالمتر بحسب المصنع، مثل 6'),
      _dimensions,
      _installDismantle,
    ],
    units: <String>['قطعة', 'متر مربع', 'متر طولي'],
    offerTypes: _rentableOffers,
  ),
  'weldingConsumables': ListingTypeSpec(
    key: 'weldingConsumables', label: 'مستهلكات لحام وغازات',
    group: ListingGroup.tools,
    fields: <SpecField>[
      SpecField(key: 'weldConsumableKind', label: 'النوع',
          kind: SpecKind.choice,
          options: <String>['إلكترود (بواري)', 'سلك لحام MIG',
            'سلك لحام TIG', 'فلكس', 'أسطوانة أكسجين', 'أسطوانة أسيتيلين',
            'أسطوانة أرجون', 'أسطوانة ثاني أكسيد الكربون', 'أخرى'],
          required: true,
          hint: 'ما يُستهلك في اللحام والقطع: إلكترود أو سلك أو فلكس أو غاز'),
      SpecField(key: 'cylinderFilled', label: 'الأسطوانة معبأة',
          kind: SpecKind.boolean,
          hint: 'نعم إذا كانت الأسطوانة ممتلئة بالغاز عند التسليم'),
      _diameterWeldMm,
      _gradeWeldText,
    ],
    units: <String>['كيلوجرام', 'علبة', 'كرتون', 'قطعة'],
    offerTypes: _sellOffers,
  ),
  'abrasivesBits': ListingTypeSpec(
    key: 'abrasivesBits', label: 'أقراص قص وتجليخ ولقم',
    group: ListingGroup.tools,
    fields: <SpecField>[
      SpecField(key: 'abrasiveKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['قرص قص حديد', 'قرص قص رخام وبلاط',
            'قرص تجليخ', 'قرص ألماس', 'لقمة خرسانة (شنيور)',
            'لقمة حديد وخشب', 'ريش منشار', 'ورق صنفرة', 'أخرى'],
          required: true,
          hint: 'قرص أو لقمة أو ريشة أو صنفرة، بحسب المادة التي تعمل عليها'),
      SpecField(key: 'fitsMachine', label: 'تناسب ماكينة',
          kind: SpecKind.text,
          hint: 'الماكينة التي تُستعمل بها القطعة، مثل صاروخ 4.5 بوصة'),
      _diameterAbrasiveMm,
      _thicknessAbrasiveMm,
    ],
    units: <String>['قطعة', 'علبة', 'كرتون', 'طقم'],
    offerTypes: _sellOffers,
  ),
  'fallProtection': ListingTypeSpec(
    key: 'fallProtection', label: 'معدات العمل على ارتفاع',
    group: ListingGroup.safety,
    fields: <SpecField>[
      SpecField(key: 'fallProtectionKind', label: 'النوع',
          kind: SpecKind.choice,
          options: <String>['حزام أمان كامل', 'حبل صدمة (لانيارد)',
            'خط حياة أفقي', 'خط حياة رأسي', 'نقاط تثبيت', 'شبك حماية',
            'حواجز حافة', 'أخرى'],
          required: true,
          hint: 'القطعة الرئيسية في الإعلان، كالحزام أو الحبل أو خط الحياة'),
      SpecField(key: 'safetyStandard', label: 'المواصفة',
          kind: SpecKind.choice,
          options: <String>['EN 361', 'EN 354', 'ANSI Z359', 'OSHA',
            'أخرى'],
          hint: 'المطبوعة على بطاقة القطعة أو في دليل المنتج'),
      _sasoCertified,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _rentableOffers,
  ),
  'electricalParts': ListingTypeSpec(
    key: 'electricalParts', label: 'بطاريات وكهرباء المعدات',
    group: ListingGroup.spareParts,
    fields: <SpecField>[
      SpecField(key: 'elecPartKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['بطارية', 'دينمو (ألترنيتر)', 'مارش (سلف)',
            'كمبيوتر (ECU)', 'حساسات', 'ضفيرة أسلاك', 'أخرى'],
          required: true,
          hint: 'القطعة الكهربائية أو الإلكترونية الرئيسية في الإعلان'),
      ..._partFields,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),
  'transmissionParts': ListingTypeSpec(
    key: 'transmissionParts', label: 'قطع نقل الحركة والفرامل',
    group: ListingGroup.spareParts,
    fields: <SpecField>[
      SpecField(key: 'drivePartKind', label: 'النوع', kind: SpecKind.choice,
          options: <String>['جيربوكس', 'دفرنس', 'عكس (كلتش)', 'كردان',
            'محاور (أكسل)', 'فرامل', 'أخرى'],
          required: true,
          hint: 'القطعة الرئيسية في الإعلان من نقل الحركة أو الفرامل'),
      ..._partFields,
    ],
    units: <String>['قطعة', 'طقم', 'كرتون'],
    offerTypes: _sellOffers,
  ),

  // ------------------------------------------------------------- «أخرى»
  //
  // One per group, declared last so each lands at the end of its own chip row.
  //
  // Everything above is a closed list, and a closed list with no door is a
  // form the seller abandons: the نجارة shop with a product the catalogue has
  // never heard of either picks a wrong type — which files their listing where
  // no buyer looks — or gives up. These are the door. `_otherKind` makes them
  // name the thing anyway, so nothing lands in the queue unreadable.
  //
  // Neither `units` nor `offerTypes` is narrowed here, and that is the point:
  // narrowing is what the catalogue does when it knows what the thing IS, and
  // by definition these do not. So they take all nineteen units and all nine
  // offers, and the seller says which.
  'otherBinders': ListingTypeSpec(
    key: 'otherBinders', label: 'أخرى', group: ListingGroup.binders,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherMetals': ListingTypeSpec(
    key: 'otherMetals', label: 'أخرى', group: ListingGroup.metals,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherMasonry': ListingTypeSpec(
    key: 'otherMasonry', label: 'أخرى', group: ListingGroup.masonry,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherAggregates': ListingTypeSpec(
    key: 'otherAggregates', label: 'أخرى', group: ListingGroup.aggregates,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherInsulation': ListingTypeSpec(
    key: 'otherInsulation', label: 'أخرى', group: ListingGroup.insulation,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherTiles': ListingTypeSpec(
    key: 'otherTiles', label: 'أخرى', group: ListingGroup.tiles,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherSanitary': ListingTypeSpec(
    key: 'otherSanitary', label: 'أخرى', group: ListingGroup.sanitary,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherElectrical': ListingTypeSpec(
    key: 'otherElectrical', label: 'أخرى', group: ListingGroup.electrical,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherPipes': ListingTypeSpec(
    key: 'otherPipes', label: 'أخرى', group: ListingGroup.pipes,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherOpenings': ListingTypeSpec(
    key: 'otherOpenings', label: 'أخرى', group: ListingGroup.openings,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherFinishes': ListingTypeSpec(
    key: 'otherFinishes', label: 'أخرى', group: ListingGroup.finishes,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherWood': ListingTypeSpec(
    key: 'otherWood', label: 'أخرى', group: ListingGroup.wood,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherHeavyEquipment': ListingTypeSpec(
    key: 'otherHeavyEquipment', label: 'أخرى', group: ListingGroup.heavyEquipment,
    fields: <SpecField>[_otherKind],
    units: _otherEquipmentUnits,
  ),
  'otherLiftingEquipment': ListingTypeSpec(
    key: 'otherLiftingEquipment', label: 'أخرى', group: ListingGroup.liftingEquipment,
    fields: <SpecField>[_otherKind],
    units: _otherEquipmentUnits,
  ),
  'otherSiteEquipment': ListingTypeSpec(
    key: 'otherSiteEquipment', label: 'أخرى', group: ListingGroup.siteEquipment,
    fields: <SpecField>[_otherKind],
    units: _otherEquipmentUnits,
  ),
  'otherTransport': ListingTypeSpec(
    key: 'otherTransport', label: 'أخرى', group: ListingGroup.transport,
    fields: <SpecField>[_otherKind],
    units: _otherEquipmentUnits,
  ),
  'otherShoring': ListingTypeSpec(
    key: 'otherShoring', label: 'أخرى', group: ListingGroup.shoring,
    fields: <SpecField>[_otherKind, _installDismantle],
    units: _otherEquipmentUnits,
  ),
  'otherTools': ListingTypeSpec(
    key: 'otherTools', label: 'أخرى', group: ListingGroup.tools,
    fields: <SpecField>[_otherKind],
    units: _otherToolUnits,
  ),
  'otherSafety': ListingTypeSpec(
    key: 'otherSafety', label: 'أخرى', group: ListingGroup.safety,
    fields: <SpecField>[_otherKind],
    units: _otherToolUnits,
  ),
  'otherSpareParts': ListingTypeSpec(
    key: 'otherSpareParts', label: 'أخرى', group: ListingGroup.spareParts,
    fields: <SpecField>[_otherKind],
    units: _otherPartUnits,
  ),
  'otherMiscMaterials': ListingTypeSpec(
    key: 'otherMiscMaterials', label: 'أخرى', group: ListingGroup.miscMaterials,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherMiscEquipment': ListingTypeSpec(
    key: 'otherMiscEquipment', label: 'أخرى', group: ListingGroup.miscEquipment,
    fields: <SpecField>[_otherKind],
    units: _otherEquipmentUnits,
  ),
  'otherMiscTools': ListingTypeSpec(
    key: 'otherMiscTools', label: 'أخرى', group: ListingGroup.miscTools,
    fields: <SpecField>[_otherKind],
    units: _otherToolUnits,
  ),
  'otherMiscSpareParts': ListingTypeSpec(
    key: 'otherMiscSpareParts', label: 'أخرى', group: ListingGroup.miscSpareParts,
    fields: <SpecField>[_otherKind],
    units: _otherPartUnits,
  ),
  'otherBuildingSystems': ListingTypeSpec(
    key: 'otherBuildingSystems', label: 'أخرى',
    group: ListingGroup.buildingSystems,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
  'otherPlantEquipment': ListingTypeSpec(
    key: 'otherPlantEquipment', label: 'أخرى',
    group: ListingGroup.plantEquipment,
    fields: <SpecField>[_otherKind],
    units: _otherEquipmentUnits,
  ),
  'otherMiscGeneral': ListingTypeSpec(
    key: 'otherMiscGeneral', label: 'أخرى', group: ListingGroup.miscGeneral,
    fields: <SpecField>[_otherKind],
    units: _otherMaterialUnits,
  ),
};

/// The types filed under one group, in catalogue order.
List<ListingTypeSpec> typesInGroup(ListingGroup group) => kListingTypes.values
    .where((ListingTypeSpec t) => t.group == group)
    .toList(growable: false);

/// The groups belonging to one family, in enum order.
List<ListingGroup> groupsInFamily(ListingFamily family) => ListingGroup.values
    .where((ListingGroup g) => g.family == family)
    .toList(growable: false);

/// One type by its stored key, or null when a document names a type this build
/// does not know — a listing written by a newer build must not crash an older
/// board.
ListingTypeSpec? typeSpec(Object? key) =>
    key is String ? kListingTypes[key] : null;

// ------------------------------------------------------------ composition

/// Every question a listing of this type, under this offer, must answer.
///
/// Five blocks compose, and which ones apply is decided by two axes rather
/// than one — the family (what kind of thing it is) and the offer group (what
/// is being done with it). The property catalogue needs only the second,
/// because every property is the same kind of thing.
///
/// The order is deliberate: the type's own questions first, because they are
/// what the seller came to answer, and the paperwork last.
List<SpecField> fieldsFor(ListingTypeSpec spec, ListingOfferType offer) {
  final ListingFamily family = spec.group.family;
  final ListingOfferGroup group = offer.group;
  return <SpecField>[
    ...spec.fields,
    ...kCommonFields,
    // Counted in units, or described as a machine — never both.
    if (family == ListingFamily.equipment)
      ...kMachineFields
    else
      ...kUnitFields,
    // A مطلوب post is asking, not offering.
    if (group != ListingOfferGroup.wanted) ...kSupplyFields,
    if (group == ListingOfferGroup.rent) ...kRentFields,
    if (group == ListingOfferGroup.wanted) ...kWantedFields,
  ];
}

// -------------------------------------------------------------- validation

/// The one problem with these answers, or null when they are fine.
///
/// The only check of the `specs` map that says what is wrong. The API filters
/// the map on write against the same catalogue (`filterListingSpecs`,
/// backend/core) and drops a key it does not declare without a word — so
/// this, and the reviewer reading the listing, are the whole of what a seller
/// is told. The property catalogue makes the same split.
///
/// [asked] narrows the questions to the ones a step actually asked: the publish form asks some of them in step 3 now (goods plan §5.3, §3.3), and
/// checks those there. Omitted, every question of the type and offer is checked, as it always was.
String? validateListingSpecs(
  ListingTypeSpec spec,
  ListingOfferType offer,
  Map<String, dynamic> specs, {
  Iterable<SpecField>? asked,
}) =>
    listingSpecProblems(spec, offer, specs, asked: asked).firstOrNull?.message;

/// The two answers the board INDEXES rather than prints: `conditionFromOption` and `deliveryScopeFromOption` fold them onto stored enums, and an answer with no fold is written as
/// nothing, a listing invisible to the very filter it answered. So neither is offered an «أخرى» to write in (the form draws none for them and the check refuses none), whatever
/// the owner's «add other with every select» says of the others. The SERVER refuses a written «أخرى: …» on the same two keys, on the way in and on the way out: its set is
/// `LISTING_FOLDED_KEYS` (backend/core/src/listing-detail.ts), and backend/etl/test/listing-folded-keys-pin.test.mjs reads both and fails when they differ.
const Set<String> kListingFoldedKeys = <String>{'condition', 'deliveryScope'};

/// Whether the form offers [field] an «أخرى» to write in: every choice and multi-choice of the catalogue, but the two that are [kListingFoldedKeys].
bool listingAcceptsOther(SpecField field) => !kListingFoldedKeys.contains(field.key);

/// Whether [value] is, or holds, the bare «أخرى»: chosen and nothing written after it.
bool holdsBareOther(Object? value) => value == kOtherOption || (value is List<dynamic> && value.contains(kOtherOption));

/// Whether [value] is, or holds, an «أخرى» answer, written or not.
bool holdsOtherAnswer(Object? value) => isOtherAnswer(value) || (value is List<dynamic> && value.any(isOtherAnswer));

/// The one problem with the answer to [field], or null: the shared check, with «أخرى: …» a good answer where the form offers it ([listingAcceptsOther]).
///
/// A question that LISTS a plain «أخرى» among its options (141 of the catalogue's do) has it as a good answer, so an old row that answered it is not refused when it is
/// edited. [unwrittenOther] is the seller's own pick in this form: the box under it is on screen, and a bare «أخرى» there is a half-made answer, said as the shared check says it
/// («اكتب ما تقصده في «أخرى»»), whether the question lists the word or not.
String? listingAnswerProblem(SpecField field, Object? value, {bool unwrittenOther = false}) {
  // A number the box KEPT and named (goods IN-4): a String holding a mark or a second point («4,5», «1.2.3»), and the numbers the shared check reads as something else: «10.000» in a «ريال» question (it
  // parses as 10.0 and the shared check passes it), «2.500» in a measure question (2.5), a stored 10.125 in a «ريال» question. Said by name, with the label, before the shared check, which has no
  // sentence for them («{السؤال}: أدخل رقمًا صحيحًا» for «4,5» and none at all for the other two). A String that is no number at all («abc») keeps the shared sentence.
  final NumberBoxKind? numberKind = specNumberKind(field);
  if (numberKind != null && (value is String || (value is num && numberKind == NumberBoxKind.money))) {
    final NumberTextProblem? named = readFormNumber('$value', numberKind).problem;
    if (named != null && named != NumberTextProblem.fraction) return numberBoxSentence(named, numberKind, label: field.label);
  }
  final bool other = listingAcceptsOther(field);
  final String? problem = validateSpecField(field, value, allowOther: other);
  if (problem != null) return problem;
  // A whole-number question that holds a fraction («4500.5» hours, «2018.7» as a year), said after the shared check's min and max (those words do not move). The shared check reads a number and a
  // range and never whether it is whole, so this is the goods form's own line: the server keeps a fraction in an integer question too, and the box sends the number now (it answered null before, and
  // the answer was lost without a word). A fraction is a DOUBLE, whole-valued or not (R54): «4.000» typed in the box is 4.0, and a seller who writes thousands with a dot means four thousand, so the
  // answer is refused, never read as 4. A numeric string is a number to the shared check, so one with a digit after its point is a fraction here too; «4500.» (a bare point) is whole.
  if (field.kind == SpecKind.integer) {
    final bool fraction = value is double || (value is String && RegExp(r'\.\d').hasMatch(value) && num.tryParse(value) != null);
    if (fraction) return '${field.label}: أدخل رقمًا صحيحًا بلا كسور';
  }
  if (!other || !unwrittenOther || !holdsBareOther(value)) return null;
  return validateSpecField(
    SpecField(
      key: field.key,
      label: field.label,
      kind: field.kind,
      options: <String>[for (final String o in field.options) if (o != kOtherOption) o],
      required: field.required,
    ),
    value,
    allowOther: true,
  );
}

/// Every problem with these answers, in the order the questions are asked, one per question (goods plan §8.1: the form marks them all at once and takes the
/// seller to the first). `key` is the question's own key, or `''` for a problem no single question owns (too many answers). [validateListingSpecs] is the first.
///
/// «أخرى» is a good answer when it says what it is (`أخرى: …`), on every choice but the two the board indexes ([kListingFoldedKeys]); [unwrittenOthers] are the questions whose
/// «أخرى» the seller picked in this form and has written nothing for ([listingAnswerProblem]).
List<({String key, String message})> listingSpecProblems(
  ListingTypeSpec spec,
  ListingOfferType offer,
  Map<String, dynamic> specs, {
  Iterable<SpecField>? asked,
  Set<String> unwrittenOthers = const <String>{},
}) {
  if (specs.length > kMaxSpecEntries) {
    return const <({String key, String message})>[(key: '', message: 'عدد المواصفات أكبر من المسموح')];
  }
  final List<({String key, String message})> problems = <({String key, String message})>[];
  for (final SpecField field in asked ?? fieldsFor(spec, offer)) {
    final String? problem = listingAnswerProblem(field, specs[field.key], unwrittenOther: unwrittenOthers.contains(field.key));
    if (problem != null) problems.add((key: field.key, message: problem));
  }

  // The one rule no single field can see: an order minimum above the stock is
  // a listing nobody is allowed to buy. Last, so a field-level problem is still
  // reported first — it is the one the seller is looking at.
  final num? have = _asNum(specs['quantity']);
  final num? least = _asNum(specs['minOrderQty']);
  if (have != null && least != null && least > have) {
    problems.add((key: '', message: 'أقل كمية للطلب أكبر من الكمية المتوفرة'));
  }
  return problems;
}

num? _asNum(Object? v) =>
    v is num ? v : (v == null ? null : num.tryParse(v.toString()));

// ---------------------------------------------------------- reject reasons

/// What a moderator refuses a listing for, offered as buttons in the queue.
///
/// Typed reasons are reasons nobody types; the property queue learned that and
/// this mirrors it. Append-only — a stored `reviewNote` quotes one of these.
const List<String> kListingRejectReasons = <String>[
  'الصور غير واضحة أو لا تخص المعروض',
  'الوصف ناقص أو لا يطابق الصنف',
  'السعر غير منطقي أو غير مذكور',
  'الصنف مكرر ومنشور مسبقاً',
  'الصنف خارج نطاق مواد ومعدات البناء',
  'بيانات التواصل غير صحيحة',
  'الكمية أو الوحدة غير واضحة',
  'مخالفة للأنظمة أو يتطلب ترخيصاً غير مرفق',
];
